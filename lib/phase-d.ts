// ─── Phase D core: contracts + searchable talent database ───────────────────
// Pure store mutations (no auth, no redirects, no persistence) for the
// employer talent search, invite-to-apply, and contracts. Server actions in
// app/actions.ts are thin wrappers: they check the session/role, call one
// of these, then notify + persist + redirect. Keeping the logic here means
// the verification harness can exercise the exact same code paths against
// a fresh seed store without a request context.
//
// Invariants (all enforced here, not just in the forms):
//  • Contract terms live on CONTRACT posts only. GIG/JOB posts carry
//    contractTerms = null. Terms are all optional — a poster may leave
//    duration / rate / start open and agree them with the worker before
//    acceptance; the Contract snapshots whatever the post held at accept.
//  • Accepting a CONTRACT post (bid or application) creates exactly one
//    Contract, status ACTIVE, whose escrowed first-period value IS the
//    accepted bid total. The money path is unchanged: the same 30/70
//    milestones, the same splitAcrossMilestones rule, the same completion
//    code / release / dispute flow. No new money machinery, no invoicing,
//    no hourly billing.
//  • The contract is created by maybeCreateContract(), called from the
//    action layer right after a successful accept (acceptBidAction /
//    acceptApplicationAction) — the accept paths in lib/phase-b.ts are
//    shared by GIG takes and package bookings, so the CONTRACT-only hook
//    lives at the action layer rather than inside them.
//  • A contract moves to COMPLETED when its job completes
//    (completeContractForJob, called from confirmCompletionAction and the
//    admin release path), or to TERMINATED when either party ends it
//    early (endContractInStore) or a dispute refunds it
//    (terminateContractForJob). Ending early touches the contract only —
//    held escrow is still settled via dispute or completion, as before.
//  • Invite-to-apply: an employer invites a talent to one of their OPEN
//    JOB/CONTRACT posts. One invite per job+talent. Accepting creates a
//    normal Application (cover note "Invited by the employer") and the
//    normal shortlist/accept flow runs from there; declining closes the
//    invite. No direct hire — the application paper trail stays intact.
//  • Employer search defaults to AVAILABLE talent only; ENGAGED and
//    NOT_LOOKING profiles appear only when the employer toggles "show
//    all". Availability is talent-set, never inferred from active jobs
//    (a talent can be busy off-platform and still look free, or free
//    between platform jobs).

import { categoryLabel, config, type Vertical } from "./config";
import { submitApplicationInStore } from "./phase-b";
import { completedJobsForWorker } from "./phase-c";
import type {
  Application,
  AvailabilityStatus,
  Bid,
  Contract,
  ContractTerms,
  JobPost,
  RateType,
  StoreData,
  TalentInvitation,
  TalentProfile,
  User,
} from "./types";
import { matchesScope, normalizeSearchText, nowIso, uid } from "./utils";
import type { SearchScope } from "./utils";

// ─── Contract terms: parsing + validation ───────────────────────────────────

export function emptyContractTerms(): ContractTerms {
  return { durationWeeks: null, rateType: null, rateAmountCents: null, startDate: null, renewal: false };
}

function toInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && Number.isInteger(n) ? n : NaN;
}

function isDateOnly(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function todayDateOnly(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Parse contract terms from a post form (strings) or the /api/jobs JSON
 * body (numbers). Accepts rateAmountDollars (form) or rateAmountCents
 * (API). Returns terms: null when NOTHING was supplied (a CONTRACT post
 * with no terms yet — allowed; they can be agreed before acceptance).
 */
export function parseContractTerms(
  input: Record<string, unknown> | null | undefined,
): { ok: true; terms: ContractTerms | null } | { ok: false; error: string } {
  if (!input) return { ok: true, terms: null };
  const rawDuration = input.durationWeeks ?? input.duration ?? null;
  const rawRateType = input.rateType ?? null;
  const rawRateCents = input.rateAmountCents ?? null;
  const rawRateDollars = input.rateAmountDollars ?? input.rateAmount ?? null;
  const rawStart = input.startDate ?? null;
  const rawRenewal = input.renewal ?? null;
  const anySupplied =
    rawDuration !== null && rawDuration !== "" ||
    (typeof rawRateType === "string" && rawRateType.trim() !== "") ||
    rawRateCents !== null && rawRateCents !== "" ||
    rawRateDollars !== null && rawRateDollars !== "" ||
    (typeof rawStart === "string" && rawStart.trim() !== "") ||
    rawRenewal === true || rawRenewal === "on" || rawRenewal === "true";
  if (!anySupplied) return { ok: true, terms: null };

  const terms = emptyContractTerms();
  if (rawDuration !== null && rawDuration !== "") {
    const weeks = toInt(rawDuration);
    if (weeks === null || Number.isNaN(weeks) || weeks < 1 || weeks > 104) {
      return { ok: false, error: "contract duration must be 1–104 weeks" };
    }
    terms.durationWeeks = weeks;
  }
  if (typeof rawRateType === "string" && rawRateType.trim() !== "") {
    const rt = rawRateType.trim().toUpperCase();
    if (rt !== "FIXED" && rt !== "MONTHLY") {
      return { ok: false, error: "contract rate type must be fixed or monthly" };
    }
    terms.rateType = rt as RateType;
  }
  if (rawRateCents !== null && rawRateCents !== "") {
    const cents = toInt(rawRateCents);
    if (cents === null || Number.isNaN(cents) || cents <= 0 || cents > 100_000_000) {
      return { ok: false, error: "contract rate must be a positive amount" };
    }
    terms.rateAmountCents = cents;
  } else if (rawRateDollars !== null && rawRateDollars !== "") {
    const dollars = Number(String(rawRateDollars).replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(dollars) || dollars <= 0 || dollars > 1_000_000) {
      return { ok: false, error: "contract rate must be a positive amount" };
    }
    terms.rateAmountCents = Math.round(dollars * 100);
  }
  if (typeof rawStart === "string" && rawStart.trim() !== "") {
    const s = rawStart.trim();
    if (!isDateOnly(s)) return { ok: false, error: "contract start date must be a valid date" };
    terms.startDate = s;
  }
  terms.renewal = rawRenewal === true || rawRenewal === "on" || rawRenewal === "true" || rawRenewal === 1;
  return { ok: true, terms };
}

/** End date of a contract: startDate + durationWeeks, or null when the
 *  terms don't pin both down. */
export function contractEndDate(
  c: Pick<Contract, "startDate" | "durationWeeks">,
): string | null {
  if (!c.startDate || !c.durationWeeks) return null;
  const d = new Date(`${c.startDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + c.durationWeeks * 7);
  return d.toISOString().slice(0, 10);
}

export function parseAvailability(raw: string | undefined): AvailabilityStatus | null {
  if (!raw) return null;
  const v = raw.trim().toUpperCase();
  if (v === "AVAILABLE" || v === "ENGAGED" || v === "NOT_LOOKING") return v as AvailabilityStatus;
  return null;
}

// ─── Employer talent search ─────────────────────────────────────────────────

export type TalentSort = "rating" | "completed" | "newest";

export interface TalentSearchParams {
  q?: string;
  category?: string;
  /** Legacy group name ("tech" | "home" | "general") — mapped to a vertical.
   * Prefer `vertical` for new callers. */
  group?: string;
  /** Phase E: pin the search to one vertical. A profile matches when any
   * of its built-in categories belongs to that vertical; a profile with
   * only custom roles is unclassifiable and matches everywhere. */
  vertical?: string;
  scope?: SearchScope;
  minYears?: number;
  /** Default "available": only AVAILABLE profiles. "all" shows every status. */
  availability?: "available" | "all";
  sort?: TalentSort;
}

export interface TalentSearchResult {
  profile: TalentProfile;
  user: User | undefined;
  rating: { avg: number; count: number };
  completedJobs: number;
}

/** Vertical for a slug ("local" | "freelance" | "tech"), or null for an
 * unknown slug. (Phase E: replaces the old home/tech/general grouping —
 * each category belongs to exactly one vertical.) */
export function categoryGroup(slug: string): string | null {
  return config.categories.find((c) => c.slug === slug)?.vertical ?? null;
}

/** Slugs in one vertical — used by the group filter on /talent and /jobs.
 * Legacy group names map on: "tech" → tech, "home" | "general" → local. */
export function groupCategorySlugs(group: string): string[] {
  const vertical = group === "tech" ? "tech" : group === "freelance" ? "freelance" : "local";
  return config.categories.filter((c) => c.vertical === vertical).map((c) => c.slug);
}

export function searchTalent(store: StoreData, params: TalentSearchParams): TalentSearchResult[] {
  const needle = normalizeSearchText(params.q ?? "");
  const category = (params.category ?? "").trim();
  const group = (params.group ?? "").trim();
  const groupSlugs = group ? new Set(groupCategorySlugs(group)) : null;
  // Phase E vertical pin: explicit `vertical` wins; legacy `group` maps
  // onto it. The profile-level vertical check below enforces isolation —
  // a category from another vertical simply matches no profile in this
  // vertical's set (a profile only counts when one of its built-in
  // categories belongs to the vertical).
  const vertical =
    params.vertical === "local" || params.vertical === "freelance" || params.vertical === "tech"
      ? params.vertical
      : group === "tech"
        ? "tech"
        : group === "freelance"
          ? "freelance"
          : group
            ? "local"
            : null;
  const scope = params.scope ?? "gainesville";
  const minYears = params.minYears ?? 0;
  const availability = params.availability ?? "available";
  const sort = params.sort ?? "rating";

  const results: TalentSearchResult[] = [];
  for (const p of store.talentProfiles) {
    if (availability === "available" && p.availability !== "AVAILABLE") continue;
    if (category && !p.categories.includes(category)) continue;
    if (groupSlugs && !p.categories.some((c) => groupSlugs.has(c))) continue;
    if (vertical) {
      const known = p.categories
        .map((c) => config.categories.find((x) => x.slug === c)?.vertical ?? null)
        .filter((v): v is Vertical => v !== null);
      // Profiles with only custom roles are unclassifiable: they match
      // every vertical rather than none.
      if (known.length > 0 && !known.includes(vertical)) continue;
    }
    if (p.yearsExperience < minYears) continue;
    if (!matchesScope(p.locationLat, p.locationLng, p.locationLabel, scope)) continue;
    if (needle) {
      // NOTE: the rating and the user below are read from the PASSED store,
      // not from lib/store.ts's global db() — this function must stay pure
      // over its argument (the harness runs it against synthetic stores).
      const user = store.users.find((u) => u.id === p.userId);
      const haystack = normalizeSearchText(
        [
          user?.name ?? "",
          p.headline ?? "",
          p.bio ?? "",
          p.locationLabel,
          ...p.skillsArray,
          ...p.categories,
          ...p.categories.map((c) => categoryLabel(c)),
        ].join(" "),
      );
      if (!haystack.includes(needle)) continue;
    }
    // Rating from the passed store (same math as lib/store.ts proRating,
    // which reads the global db — see the note above).
    const rs = store.reviews.filter((r) => r.proId === p.userId);
    const rating = rs.length
      ? { avg: rs.reduce((s, r) => s + r.ratingValue, 0) / rs.length, count: rs.length }
      : { avg: 0, count: 0 };
    results.push({
      profile: p,
      user: store.users.find((u) => u.id === p.userId),
      rating,
      completedJobs: completedJobsForWorker(store, p.userId).length,
    });
  }

  const sorted = [...results];
  if (sort === "rating") {
    sorted.sort(
      (a, b) =>
        b.rating.avg - a.rating.avg ||
        b.rating.count - a.rating.count ||
        b.completedJobs - a.completedJobs ||
        b.profile.createdAt.localeCompare(a.profile.createdAt),
    );
  } else if (sort === "completed") {
    sorted.sort(
      (a, b) =>
        b.completedJobs - a.completedJobs ||
        b.rating.avg - a.rating.avg ||
        b.profile.createdAt.localeCompare(a.profile.createdAt),
    );
  } else {
    sorted.sort((a, b) => b.profile.createdAt.localeCompare(a.profile.createdAt));
  }
  return sorted;
}

// ─── Invite to apply ────────────────────────────────────────────────────────

export function sendInvitationInStore(
  store: StoreData,
  job: JobPost,
  employer: User,
  talentId: string,
): { ok: true; invitation: TalentInvitation } | { ok: false; error: string } {
  if (employer.id !== job.customerId) return { ok: false, error: "only the poster can invite talent to this post" };
  if (job.status !== "OPEN") return { ok: false, error: "this post is no longer open" };
  if (job.type !== "JOB" && job.type !== "CONTRACT") {
    return { ok: false, error: "invites are only for job and contract posts" };
  }
  const talent = store.users.find((u) => u.id === talentId);
  if (!talent || talent.role !== "TALENT") return { ok: false, error: "that talent account does not exist" };
  if (!store.talentProfiles.some((p) => p.userId === talentId)) return { ok: false, error: "that talent has no profile yet" };
  if (store.talentInvitations.some((i) => i.jobId === job.id && i.talentId === talentId)) {
    return { ok: false, error: "you have already invited this talent to this post" };
  }
  const invitation: TalentInvitation = {
    id: uid("inv"),
    jobId: job.id,
    talentId,
    employerId: employer.id,
    status: "PENDING",
    createdAt: nowIso(),
  };
  store.talentInvitations.push(invitation);
  return { ok: true, invitation };
}

export function respondInvitationInStore(
  store: StoreData,
  invitation: TalentInvitation,
  talent: User,
  decision: "ACCEPTED" | "DECLINED",
  opts?: { proposedAmountCents?: number | null; coverNote?: string },
): { ok: true; application?: Application } | { ok: false; error: string } {
  if (invitation.talentId !== talent.id) return { ok: false, error: "this invitation is not for you" };
  if (invitation.status !== "PENDING") return { ok: false, error: "this invitation was already answered" };
  const job = store.jobPosts.find((j) => j.id === invitation.jobId);
  if (!job) return { ok: false, error: "that post no longer exists" };
  if (decision === "DECLINED") {
    invitation.status = "DECLINED";
    return { ok: true };
  }
  // Accept → a normal Application, so the employer's shortlist/accept flow
  // (and its paper trail) runs unchanged. The talent may name a price and
  // a note, or take the defaults.
  const res = submitApplicationInStore(store, job, talent, {
    coverNote: opts?.coverNote?.trim() ? opts.coverNote.trim() : "Invited by the employer to apply.",
    proposedAmountCents: opts?.proposedAmountCents ?? null,
  });
  if (!res.ok) return res;
  invitation.status = "ACCEPTED";
  return { ok: true, application: res.application };
}

// ─── Contracts ──────────────────────────────────────────────────────────────

export function contractForJob(store: StoreData, jobId: string): Contract | undefined {
  return store.contracts.find((c) => c.jobId === jobId);
}

/**
 * Create the Contract for a CONTRACT acceptance. Idempotent — a second
 * call for the same job returns the existing contract. Returns null for
 * non-CONTRACT jobs (GIG/JOB accepts never create one).
 */
export function maybeCreateContract(
  store: StoreData,
  job: JobPost,
  bid: Bid,
): Contract | null {
  if (job.type !== "CONTRACT") return null;
  const existing = contractForJob(store, job.id);
  if (existing) return existing;
  const terms = job.contractTerms ?? emptyContractTerms();
  const contract: Contract = {
    id: uid("ctr"),
    jobId: job.id,
    employerId: job.customerId,
    workerId: bid.proId,
    durationWeeks: terms.durationWeeks,
    rateType: terms.rateType,
    rateAmountCents: terms.rateAmountCents,
    amountCents: bid.totalAmountCents,
    startDate: terms.startDate ?? todayDateOnly(),
    renewal: terms.renewal,
    status: "ACTIVE",
    createdAt: nowIso(),
    endedAt: null,
  };
  store.contracts.push(contract);
  return contract;
}

/** Job completed (normal completion or admin release) → its ACTIVE
 *  contract completes with it, so the review flow runs on a COMPLETED
 *  contract. Returns the contract, or null when there is none / it was
 *  already closed. */
export function completeContractForJob(store: StoreData, job: JobPost): Contract | null {
  const contract = contractForJob(store, job.id);
  if (!contract || contract.status !== "ACTIVE") return null;
  contract.status = "COMPLETED";
  contract.endedAt = nowIso();
  return contract;
}

/** Job cancelled / dispute refunded → its ACTIVE contract terminates.
 *  Held escrow is settled by the refund itself, not by this. */
export function terminateContractForJob(store: StoreData, job: JobPost): Contract | null {
  const contract = contractForJob(store, job.id);
  if (!contract || contract.status !== "ACTIVE") return null;
  contract.status = "TERMINATED";
  contract.endedAt = nowIso();
  return contract;
}

/**
 * Either party ends a contract early. The contract alone moves to
 * TERMINATED — the job and any held escrow are untouched (settled via
 * dispute or completion, as before), so ending early can never silently
 * release or refund money.
 */
export function endContractInStore(
  store: StoreData,
  contract: Contract,
  actor: User,
): { ok: true } | { ok: false; error: string } {
  if (actor.id !== contract.employerId && actor.id !== contract.workerId) {
    return { ok: false, error: "only the employer or the worker can end this contract" };
  }
  if (contract.status !== "ACTIVE") return { ok: false, error: "this contract is already closed" };
  contract.status = "TERMINATED";
  contract.endedAt = nowIso();
  return { ok: true };
}
