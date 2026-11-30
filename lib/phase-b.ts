// ─── Phase B core mutations ──────────────────────────────────────────────────
// Pure store mutations (no auth, no redirects, no persistence) for job
// applications and fixed-price package bookings. Server actions in
// app/actions.ts are thin wrappers: they check the session/role, call one
// of these, then notify + persist + redirect. Keeping the money-affecting
// steps here means the verification harness can exercise the exact same
// code paths (including the cent-exact fee split) against a fresh seed
// store without a request context.
//
// Invariants (all enforced here, not just in the forms):
//  • Applications are talent-only, one per job+talent, only on OPEN
//    JOB/CONTRACT posts. GIG posts take pro bids, never applications.
//  • Accepting an application creates a real ACCEPTED Bid for the talent
//    (server-side split from the proposed amount — or the budget midpoint
//    when the application named no price, so the number is always inside
//    the posted budget) and the SAME 30/70 milestones acceptBid creates.
//    No new money logic anywhere: escrow, completion code, reviews,
//    dispute freeze all run off the Bid afterwards.
//  • Package booking creates a GIG JobPost at exactly the package price
//    plus an auto-ACCEPTED Bid from the package owner at that price, with
//    the same split and milestones. Booking an inactive package, or a
//    package whose category left the allowlist, is rejected.
//  • Package categories are allowlisted (lib/config.ts
//    SERVICE_PACKAGE_CATEGORIES): simple, predictable jobs only.

import { config, defaultRiskLevelForCategory, isPackageCategory } from "./config";
import type {
  Application,
  Bid,
  JobPost,
  JobType,
  RiskLevel,
  ServicePackage,
  StoreData,
  User,
} from "./types";
import { computeSplit, nowIso, roundCoord, splitAcrossMilestones, uid, GAINESVILLE_CENTER } from "./utils";

export const JOB_TYPES: JobType[] = ["GIG", "CONTRACT", "JOB"];
export const JOB_TYPE_LABELS: Record<JobType, string> = {
  GIG: "Gig — one-off task",
  CONTRACT: "Contract — multi-week / retainer",
  JOB: "Job — employment-style",
};

export function parseJobType(raw: string | undefined | null): JobType {
  return (JOB_TYPES as string[]).includes(raw ?? "") ? (raw as JobType) : "GIG";
}

/** Which post types a role answers: talent applies, pros bid. */
export function canApplyToJob(job: JobPost): boolean {
  return job.status === "OPEN" && (job.type === "JOB" || job.type === "CONTRACT");
}
export function canBidOnJob(job: JobPost): boolean {
  return job.status === "OPEN" && (job.type === "GIG" || job.type === "CONTRACT");
}

function newMilestones(store: StoreData, job: JobPost, bid: Bid): void {
  // M1 is the rounded 30% share, M2 the remainder (total − M1) — via
  // splitAcrossMilestones, so the two parts always sum exactly to the bid.
  const split = splitAcrossMilestones(
    bid.totalAmountCents,
    Math.round((bid.totalAmountCents * config.milestoneDepositPct) / 100),
    bid.totalAmountCents - Math.round((bid.totalAmountCents * config.milestoneDepositPct) / 100),
  );
  store.paymentMilestones.push(
    { id: uid("ms"), jobId: job.id, bidId: bid.id, seq: 1, label: "Deposit & materials", amountCents: split.m1, status: "UNFUNDED", paymentIntentId: null, transferId: null, createdAt: nowIso() },
    { id: uid("ms"), jobId: job.id, bidId: bid.id, seq: 2, label: "Balance on completion", amountCents: split.m2, status: "UNFUNDED", paymentIntentId: null, transferId: null, createdAt: nowIso() },
  );
}

function newAcceptedBid(store: StoreData, job: JobPost, workerId: string, totalAmountCents: number, proposalText: string): Bid {
  const split = computeSplit(totalAmountCents, config.proCommissionBps, config.customerFeeBps);
  const bid: Bid = {
    id: uid("bid"), jobId: job.id, proId: workerId, totalAmountCents,
    proCommissionRateBps: config.proCommissionBps, proCommissionCents: split.proCommissionCents,
    customerFeeRateBps: config.customerFeeBps, customerFeeCents: split.customerFeeCents,
    netPayoutCents: split.netPayoutCents, proposalText, status: "ACCEPTED",
    expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(), createdAt: nowIso(),
  };
  store.bids.push(bid);
  return bid;
}

/** Accept a PENDING bid the way acceptBidAction always has: single accepted
 * bid, job ACCEPTED, 30/70 milestones. Shared by the bid and application
 * accept paths so the two can never drift apart. */
export function acceptBidInStore(store: StoreData, job: JobPost, bid: Bid): void {
  for (const b of store.bids.filter((x) => x.jobId === job.id)) {
    b.status = b.id === bid.id ? "ACCEPTED" : "REJECTED";
  }
  job.status = "ACCEPTED";
  newMilestones(store, job, bid);
}

/** Create an ACCEPTED bid for a worker at a server-side amount (split from
 * config rates) and run the shared accept flow — single source of truth
 * for every path that lands an accepted worker on a job: bid accept,
 * application accept, package booking, and the Phase C open-gig take. */
export function createAcceptedBidInStore(
  store: StoreData,
  job: JobPost,
  workerId: string,
  totalAmountCents: number,
  proposalText: string,
): Bid {
  const bid = newAcceptedBid(store, job, workerId, totalAmountCents, proposalText);
  acceptBidInStore(store, job, bid);
  return bid;
}

// ─── Applications ────────────────────────────────────────────────────────────

export function submitApplicationInStore(
  store: StoreData,
  job: JobPost,
  talent: User,
  input: { coverNote: string; proposedAmountCents: number | null },
): { ok: true; application: Application } | { ok: false; error: string } {
  if (talent.role !== "TALENT") return { ok: false, error: "only talent accounts can apply" };
  if (!canApplyToJob(job)) return { ok: false, error: "this post does not take applications" };
  if (!input.coverNote.trim()) return { ok: false, error: "a cover note is required" };
  if (input.proposedAmountCents !== null && input.proposedAmountCents <= 0) {
    return { ok: false, error: "proposed amount must be positive" };
  }
  if (store.applications.some((a) => a.jobId === job.id && a.talentId === talent.id)) {
    return { ok: false, error: "you have already applied to this post" };
  }
  const application: Application = {
    id: uid("app"), jobId: job.id, talentId: talent.id,
    coverNote: input.coverNote.trim(), proposedAmountCents: input.proposedAmountCents,
    status: "PENDING", createdAt: nowIso(),
  };
  store.applications.push(application);
  return { ok: true, application };
}

export function setApplicationStatusInStore(
  store: StoreData,
  application: Application,
  status: "SHORTLISTED" | "DECLINED",
): { ok: true } | { ok: false; error: string } {
  if (application.status !== "PENDING" && application.status !== "SHORTLISTED") {
    return { ok: false, error: "only a pending or shortlisted application can change status" };
  }
  application.status = status;
  return { ok: true };
}

/** Employer accepts an application: a real ACCEPTED Bid is created for the
 * talent (proposed amount, or the budget midpoint when none was named),
 * every other application is DECLINED, and the job moves to ACCEPTED with
 * 30/70 milestones — exactly the bid-accept flow. Returns the bid so the
 * caller can notify the talent. */
export function acceptApplicationInStore(
  store: StoreData,
  job: JobPost,
  application: Application,
): { ok: true; bid: Bid; totalAmountCents: number } | { ok: false; error: string } {
  if (job.status !== "OPEN") return { ok: false, error: "this post is no longer open" };
  if (application.status !== "PENDING" && application.status !== "SHORTLISTED") {
    return { ok: false, error: "only a pending or shortlisted application can be accepted" };
  }
  const totalAmountCents =
    application.proposedAmountCents ?? Math.round((job.budgetMinCents + job.budgetMaxCents) / 2);
  if (totalAmountCents <= 0) return { ok: false, error: "no agreed amount for this application" };
  const bid = createAcceptedBidInStore(store, job, application.talentId, totalAmountCents, application.coverNote);
  for (const a of store.applications.filter((x) => x.jobId === job.id)) {
    a.status = a.id === application.id ? "ACCEPTED" : "DECLINED";
  }
  return { ok: true, bid, totalAmountCents };
}

// ─── Service packages ────────────────────────────────────────────────────────

export function validatePackageInput(input: {
  category: string; title: string; description: string; fixedPriceCents: number;
}): string | null {
  if (!isPackageCategory(input.category)) {
    return "packages are only for simple, predictable jobs (plumbing, cleaning, handyman)";
  }
  if (!input.title.trim()) return "a title is required";
  if (!input.description.trim()) return "a description is required";
  if (!Number.isFinite(input.fixedPriceCents) || input.fixedPriceCents <= 0) {
    return "fixed price must be a positive amount";
  }
  return null;
}

export function createPackageInStore(
  store: StoreData,
  owner: User,
  input: { category: string; title: string; description: string; fixedPriceCents: number },
): { ok: true; pkg: ServicePackage } | { ok: false; error: string } {
  if (owner.role !== "PRO") return { ok: false, error: "only pros can publish packages" };
  const invalid = validatePackageInput(input);
  if (invalid) return { ok: false, error: invalid };
  const pkg: ServicePackage = {
    id: uid("pkg"), ownerId: owner.id, category: input.category,
    title: input.title.trim(), description: input.description.trim(),
    fixedPriceCents: input.fixedPriceCents, active: true, createdAt: nowIso(),
  };
  store.servicePackages.push(pkg);
  return { ok: true, pkg };
}

/** "Book now": the package becomes a GIG JobPost at exactly the fixed
 * price, with an auto-ACCEPTED Bid from the package owner at that price
 * and 30/70 milestones — then the normal escrow/completion flow runs
 * unchanged. The customer supplies the private address details, as on a
 * normal job post. */
export function bookPackageInStore(
  store: StoreData,
  pkg: ServicePackage,
  customer: User,
  input: { streetAddress: string; unit: string | null; zip: string; accessNotes: string | null; preferredDate: string | null },
): { ok: true; job: JobPost; bid: Bid } | { ok: false; error: string } {
  if (customer.role !== "CUSTOMER") return { ok: false, error: "only customers can book a package" };
  if (!pkg.active) return { ok: false, error: "this package is no longer available" };
  if (!isPackageCategory(pkg.category)) return { ok: false, error: "this package's category is no longer bookable" };
  if (!input.streetAddress.trim() || !input.zip.trim()) {
    return { ok: false, error: "street address and ZIP are required" };
  }
  const jobId = uid("job");
  const job: JobPost = {
    id: jobId, customerId: customer.id, title: pkg.title, category: pkg.category,
    description: `${pkg.description}\n\nBooked as a fixed-price package.`,
    budgetMinCents: pkg.fixedPriceCents, budgetMaxCents: pkg.fixedPriceCents,
    locationLat: roundCoord(GAINESVILLE_CENTER.lat + (Math.random() - 0.5) * 0.04),
    locationLng: roundCoord(GAINESVILLE_CENTER.lng + (Math.random() - 0.5) * 0.04),
    locationLabel: `${config.metro} (approx.)`, status: "OPEN", type: "GIG",
    // Package jobs are ACCEPTED the moment they are created (the owner is
    // already the worker), so the risk level is inert here — still set it
    // from the category so the row is honest.
    riskLevel: defaultRiskLevelForCategory(pkg.category),
    // Package bookings are always GIG posts — no contract terms.
    contractTerms: null,
    preferredDate: input.preferredDate, matchedProLimit: config.matchedProLimit,
    completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: nowIso(),
  };
  store.jobPosts.push(job);
  store.jobPrivateDetails.push({
    jobId, streetAddress: input.streetAddress.trim(), unit: input.unit, zip: input.zip.trim(),
    accessNotes: input.accessNotes,
  });
  const bid = createAcceptedBidInStore(store, job, pkg.ownerId, pkg.fixedPriceCents, `Fixed-price package: ${pkg.title}`);
  return { ok: true, job, bid };
}
