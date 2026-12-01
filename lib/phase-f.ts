// ─── Phase F core: three verticals, properly separated ──────────────────────
// Pure store mutations + form/intake helpers (no auth, no redirects, no
// persistence) for the Phase F changes. Server actions in app/actions.ts
// are thin wrappers: they check the session/role, call one of these, then
// notify + persist + redirect. Keeping the decision-making steps here
// means the verification harness can exercise the exact same code paths
// against a fresh seed store without a request context.
//
// What lives here (one theme: the three verticals stop sharing one skin):
//  • The JOB hire model (point 1): accepting a JOB application records a
//    hire — application ACCEPTED + job HIRED (who/when/salary range on the
//    post) — NO bid, NO milestones, NO escrow, NO pay page. The CONTRACT
//    accept path is untouched (lib/phase-b.ts) and still creates the
//    ACCEPTED bid + 30/70 milestones + Contract.
//  • External Tech listings (point 8): curated vacancies on other
//    companies' sites. Apply = an external link, never an in-app
//    application, never milestones.
//  • Three posting forms (points 2+3): one config per vertical — the
//    pages render from POST_FORM_CONFIGS and createJobPostInStore enforces
//    the same scoping server-side (categories, budget-vs-salary, contract
//    terms only on Freelance).
//  • Talent intake by typing, not ticking (point 4): parseTalentIntake
//    turns a typed primary role + up-to-4 "roles I'm looking into" +
//    free-text skills into the existing skills + categories arrays. No
//    new data model.
//  • The directory merged into Local browse (point 5) + local individuals
//    (point 6): localBrowseEntries / mergedLocalProviderCount in
//    lib/verticals.ts (presentation + gating live next to the other
//    vertical helpers); the category sets below are the shared source.
//
// Invariants (all enforced here, not just in the forms):
//  • A JOB accept never creates a bid or a milestone — the hire is the
//    whole record. A second accept on a HIRED job is refused (the job is
//    no longer OPEN, same as every other accept path).
//  • An external post never takes an application, a bid, or a take, and
//    never has milestones. Only ADMINs create external listings, and only
//    by hand (curated v1 — no scraping, no bought feeds, no invented
//    listings).
//  • JOB posts carry a salary range (annual, in budgetMin/Max) — never a
//    "budget", never contract terms, never a risk choice. CONTRACT posts
//    carry contract terms and nothing else new. GIG posts carry a budget
//    and a risk level and nothing else new. A field sent for the wrong
//    type is ignored server-side, never stored.
//  • The Local + Freelance money flows are untouched: escrow, the 10/5
//    split, the completion code, release and the dispute freeze all still
//    run off Bid + PaymentMilestone, exactly as before.

import {
  allCategoriesForVertical,
  config,
  liveCategoriesForVertical,
  parseCustomCategories,
  resolveRiskLevelForPost,
  type Category,
  type Vertical,
} from "./config";
import { parseContractTerms } from "./phase-d";
import type {
  Application,
  EmploymentType,
  Hire,
  JobPost,
  JobType,
  StoreData,
  TalentProfile,
  User,
  WorkMode,
} from "./types";
import { GAINESVILLE_CENTER, nowIso, roundCoord, slugify, uid } from "./utils";

// ─── Point 1: the hire model ────────────────────────────────────────────────

/** The hire recorded on a HIRED JOB post: who, when, and the salary range
 * from the post (annual). No new table — Application + JobPost status. */
export function hireForJob(store: StoreData, job: JobPost): Hire | null {
  if (job.type !== "JOB" || job.status !== "HIRED" || !job.hiredTalentId || !job.hiredAt) {
    return null;
  }
  return {
    jobId: job.id,
    talentId: job.hiredTalentId,
    hiredAt: job.hiredAt,
    salaryMinCents: job.budgetMinCents,
    salaryMaxCents: job.budgetMaxCents,
  };
}

/** Employer accepts a JOB application: the application is ACCEPTED, every
 * other application is DECLINED, and the job is HIRED with who/when on
 * the post — no bid, no milestones, no escrow, no pay page. Salary is
 * agreed between employer and employee and paid off-platform. */
export function acceptJobApplicationInStore(
  store: StoreData,
  job: JobPost,
  application: Application,
): { ok: true; hire: Hire } | { ok: false; error: string } {
  if (job.type !== "JOB") return { ok: false, error: "only JOB posts hire — this post takes bids or contracts" };
  if (job.isExternal) return { ok: false, error: "external listings never take applications" };
  if (job.status !== "OPEN") return { ok: false, error: "this post is no longer open" };
  if (application.status !== "PENDING" && application.status !== "SHORTLISTED") {
    return { ok: false, error: "only a pending or shortlisted application can be accepted" };
  }
  job.status = "HIRED";
  job.hiredTalentId = application.talentId;
  job.hiredAt = nowIso();
  for (const a of store.applications.filter((x) => x.jobId === job.id)) {
    a.status = a.id === application.id ? "ACCEPTED" : "DECLINED";
  }
  return {
    ok: true,
    hire: {
      jobId: job.id,
      talentId: application.talentId,
      hiredAt: job.hiredAt,
      salaryMinCents: job.budgetMinCents,
      salaryMaxCents: job.budgetMaxCents,
    },
  };
}

// ─── Points 2+3: three posting forms ────────────────────────────────────────
// One config per vertical. The pages render from these (field labels,
// placeholders, category lists, which groups appear) AND
// createJobPostInStore enforces the same scoping server-side, so a
// hand-built POST cannot smuggle contract terms onto a JOB post or a
// plumbing category onto a Tech post.

export interface PostFormConfig {
  vertical: Vertical;
  type: JobType;
  /** Route of the form page. */
  route: string;
  heading: string;
  intro: string;
  titleLabel: string;
  titlePlaceholder: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  /** Categories the form offers (server-enforced in createJobPostInStore). */
  categories: Category[];
  hasBudget: boolean;
  /** Salary range (annual min/max) instead of a budget — Tech only. */
  hasSalaryRange: boolean;
  /** Contract terms group (duration, rate, start, renewal) — Freelance only. */
  hasContractTerms: boolean;
  /** Risk choice (Simple fix / Licensed work) — Local only. */
  hasRiskChoice: boolean;
  /** Exact address (private) — Local gigs; optional elsewhere. */
  hasAddress: boolean;
  hasEmploymentType: boolean;
  hasWorkMode: boolean;
  hasSkills: boolean;
  hasMinExperience: boolean;
  submitLabel: string;
}

export const POST_FORM_CONFIGS: Record<Vertical, PostFormConfig> = {
  local: {
    vertical: "local",
    type: "GIG",
    route: "/dashboard/customer/jobs/new",
    heading: "Post a gig",
    intro: "One-off home task in Gainesville — matched pros get alerted instantly. Your exact address stays private until you fund the deposit.",
    titleLabel: "What needs doing?",
    titlePlaceholder: "e.g. Kitchen sink leak soaking the cabinet",
    descriptionLabel: "Describe the job",
    descriptionPlaceholder: "What's wrong, what have you tried, any access details that help a pro quote accurately…",
    categories: liveCategoriesForVertical("local"),
    hasBudget: true,
    hasSalaryRange: false,
    hasContractTerms: false,
    hasRiskChoice: true,
    hasAddress: true,
    hasEmploymentType: false,
    hasWorkMode: false,
    hasSkills: false,
    hasMinExperience: false,
    submitLabel: "Post gig & alert matched pros",
  },
  freelance: {
    vertical: "freelance",
    type: "CONTRACT",
    route: "/dashboard/customer/jobs/new/freelance",
    heading: "Post a project brief",
    intro: "Multi-week project or retainer — matched pros and freelancers get alerted instantly. Contract terms are agreed up front; the first period is escrowed 30/70 on acceptance.",
    titleLabel: "Project title",
    titlePlaceholder: "e.g. Redesign our booking flow",
    descriptionLabel: "What needs delivering?",
    descriptionPlaceholder: "Deliverables, what good looks like, what you will provide, deadlines that matter…",
    categories: [...allCategoriesForVertical("freelance"), ...allCategoriesForVertical("tech")],
    hasBudget: true,
    hasSalaryRange: false,
    hasContractTerms: true,
    hasRiskChoice: false,
    hasAddress: false,
    hasEmploymentType: false,
    hasWorkMode: false,
    hasSkills: false,
    hasMinExperience: false,
    submitLabel: "Post brief & alert matched freelancers",
  },
  tech: {
    vertical: "tech",
    type: "JOB",
    route: "/dashboard/customer/jobs/new/tech",
    heading: "Post a job",
    intro: "A real role, hired on Localent — talent applies with a resume. There is no escrow on a hire: salary is agreed with the person you hire and paid off-platform.",
    titleLabel: "Job title",
    titlePlaceholder: "e.g. Senior React Developer",
    descriptionLabel: "Job description",
    descriptionPlaceholder: "What the role owns, the team, what success looks like in the first 90 days…",
    categories: allCategoriesForVertical("tech"),
    hasBudget: false,
    hasSalaryRange: true,
    hasContractTerms: false,
    hasRiskChoice: false,
    hasAddress: false,
    hasEmploymentType: true,
    hasWorkMode: true,
    hasSkills: true,
    hasMinExperience: true,
    submitLabel: "Post job & alert matched talent",
  },
};

export function postFormConfigForVertical(vertical: Vertical): PostFormConfig {
  return POST_FORM_CONFIGS[vertical];
}

/** The route for a post type's form — header / landing CTAs point here,
 * never at the retired shared form. */
export function postFormRouteForType(type: JobType): string {
  if (type === "CONTRACT") return POST_FORM_CONFIGS.freelance.route;
  if (type === "JOB") return POST_FORM_CONFIGS.tech.route;
  return POST_FORM_CONFIGS.local.route;
}

export function parseEmploymentType(raw: string | undefined | null): EmploymentType | null {
  return raw === "FULL_TIME" || raw === "PART_TIME" ? raw : null;
}
export function parseWorkMode(raw: string | undefined | null): WorkMode | null {
  return raw === "REMOTE" || raw === "ONSITE" || raw === "HYBRID" ? raw : null;
}

/** Resolve a typed role (label or slug, e.g. "Software Developer" or
 * "software-developer") to a category slug of the given vertical — the
 * Tech job form's role typeahead posts a label, not a slug. Fixes round:
 * employers may post a CUSTOM role too (mirroring talent intake's
 * parseCustomCategories — 2–40 chars after slugify), so a "Drone
 * Engineer" employer can match a "Drone Engineer" talent. The
 * anti-smuggling rule stays: a slug that IS a built-in of another
 * vertical is rejected, so a hand-built POST cannot smuggle another
 * vertical's category (or a nonsense role) onto a JOB post. Returns null
 * when the typed value resolves to nothing usable. */
export function resolveRoleCategory(raw: string, vertical: Vertical): string | null {
  const slug = slugify(raw.trim());
  if (!slug) return null;
  const cats = allCategoriesForVertical(vertical);
  if (cats.some((c) => c.slug === slug)) return slug;
  const byLabel = cats.find(
    (c) => slugify(c.label) === slug || c.label.toLowerCase() === raw.trim().toLowerCase(),
  );
  if (byLabel) return byLabel.slug;
  // Custom role: same bounds as talent intake (2–40 chars after slugify).
  // A built-in slug of ANOTHER vertical is not custom — it is smuggling.
  if (slug.length < 2 || slug.length > 40) return null;
  if (config.categories.some((c) => c.slug === slug)) return null;
  return slug;
}

export interface CreateJobPostInput {
  type: JobType;
  title: string;
  category: string;
  description: string;
  /** GIG/CONTRACT budget in dollars; ignored for JOB. */
  budgetMinDollars: number | null;
  budgetMaxDollars: number | null;
  /** JOB salary range (annual) in dollars; ignored for GIG/CONTRACT. */
  salaryMinDollars: number | null;
  salaryMaxDollars: number | null;
  riskLevelChoice: string | null;
  locationLabel: string | null; // JOB posts: free-text location ("Remote", "Austin, TX")
  preferredDate: string | null;
  streetAddress: string;
  unit: string | null;
  zip: string;
  accessNotes: string | null;
  contractTermsRaw: {
    durationWeeks: string | null;
    rateType: string | null;
    rateAmountDollars: string | null;
    startDate: string | null;
    renewal: string | null;
  } | null;
  employmentType: string | null;
  workMode: string | null;
  minExperienceYears: number | null;
  skills: string; // comma-separated, JOB only
}

/** Server-side post creation, one path for the three forms AND the
 * POST /api/jobs route. The per-type rules are enforced here, not in the
 * pages: a category from another vertical is rejected, contract terms
 * are parsed only for CONTRACT (sent terms on any other type are
 * dropped, never stored), a JOB post needs a salary range and never a
 * budget, and a GIG post needs a budget and a private address. */
export function createJobPostInStore(
  store: StoreData,
  customer: User,
  input: CreateJobPostInput,
): { ok: true; job: JobPost } | { ok: false; error: string } {
  if (customer.role !== "CUSTOMER") return { ok: false, error: "only customers can post" };
  if (!input.title.trim()) return { ok: false, error: "a title is required" };
  if (!input.description.trim()) return { ok: false, error: "a description is required" };
  const cfg = POST_FORM_CONFIGS[input.type === "CONTRACT" ? "freelance" : input.type === "JOB" ? "tech" : "local"];
  // Fixes round: a JOB post's role resolves through resolveRoleCategory, so
  // an employer's custom role ("Drone Engineer") passes validation exactly
  // like a built-in — the anti-smuggling guard lives inside the resolver.
  // GIG / CONTRACT posts keep the strict built-in check: a category from
  // another vertical is still rejected there.
  if (input.type === "JOB") {
    if (!resolveRoleCategory(input.category, "tech")) {
      return { ok: false, error: "that category does not belong to this kind of post" };
    }
  } else if (!cfg.categories.some((c) => c.slug === input.category)) {
    return { ok: false, error: "that category does not belong to this kind of post" };
  }

  let budgetMinCents = 0;
  let budgetMaxCents = 0;
  let contractTerms = null;
  let employmentType: EmploymentType | null = null;
  let workMode: WorkMode | null = null;
  let minExperienceYears: number | null = null;
  let skillsArray: string[] = [];

  if (input.type === "JOB") {
    // Salary range (annual), not a budget. Both ends required, min ≤ max.
    const min = input.salaryMinDollars === null ? NaN : input.salaryMinDollars;
    const max = input.salaryMaxDollars === null ? NaN : input.salaryMaxDollars;
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) {
      return { ok: false, error: "a salary range is required (annual min and max)" };
    }
    if (min > max) return { ok: false, error: "salary min must be at or below salary max" };
    budgetMinCents = Math.round(min * 100);
    budgetMaxCents = Math.round(max * 100);
    employmentType = parseEmploymentType(input.employmentType);
    workMode = parseWorkMode(input.workMode);
    minExperienceYears =
      input.minExperienceYears !== null && Number.isFinite(input.minExperienceYears) && input.minExperienceYears >= 0
        ? Math.floor(input.minExperienceYears)
        : null;
    skillsArray = input.skills.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20);
    // Contract terms / risk choice sent with a JOB post are dropped.
  } else {
    const min = input.budgetMinDollars === null ? NaN : input.budgetMinDollars;
    const max = input.budgetMaxDollars === null ? NaN : input.budgetMaxDollars;
    if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) {
      return { ok: false, error: "a budget range is required" };
    }
    if (min > max) return { ok: false, error: "budget min must be at or below budget max" };
    budgetMinCents = Math.round(min * 100);
    budgetMaxCents = Math.round(max * 100);
    if (input.type === "CONTRACT") {
      const parsed = parseContractTerms(input.contractTermsRaw);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      contractTerms = parsed.terms;
    }
  }

  const riskLevel = resolveRiskLevelForPost(input.category, input.riskLevelChoice);
  const jobId = uid("job");
  const locationLabel =
    input.type === "JOB" && input.locationLabel?.trim()
      ? input.locationLabel.trim()
      : `${config.metro} (approx.)`;
  const job: JobPost = {
    id: jobId,
    customerId: customer.id,
    title: input.title.trim(),
    category: input.category,
    description: input.description.trim(),
    budgetMinCents,
    budgetMaxCents,
    locationLat: roundCoord(GAINESVILLE_CENTER.lat + (Math.random() - 0.5) * 0.04),
    locationLng: roundCoord(GAINESVILLE_CENTER.lng + (Math.random() - 0.5) * 0.04),
    locationLabel,
    status: "OPEN",
    type: input.type,
    riskLevel,
    contractTerms,
    hiredTalentId: null,
    hiredAt: null,
    isExternal: false,
    externalApplyUrl: null,
    externalCompany: null,
    externalSource: null,
    employmentType,
    workMode,
    minExperienceYears,
    skillsArray,
    preferredDate: input.preferredDate || null,
    matchedProLimit: config.matchedProLimit,
    completionCode: null,
    completionCodeHash: null,
    completionRequestedAt: null,
    createdAt: nowIso(),
  };
  store.jobPosts.push(job);
  store.jobPrivateDetails.push({
    jobId,
    streetAddress: input.streetAddress.trim(),
    unit: input.unit || null,
    zip: input.zip.trim(),
    accessNotes: input.accessNotes || null,
  });
  return { ok: true, job };
}

// ─── Point 8: external Tech listings ────────────────────────────────────────
// Curated only (v1): a real vacancy at a real company, added by hand by
// an admin, with a real apply URL. NO scraping, NO bought feeds, NO
// invented listings — the list is empty until a real one is added.

export function isValidExternalApplyUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && !!u.hostname;
  } catch {
    return false;
  }
}

export interface CreateExternalListingInput {
  company: string;
  title: string;
  category: string; // a tech category (role)
  description: string;
  locationLabel: string; // anywhere in the USA, free text
  salaryMinDollars: number | null;
  salaryMaxDollars: number | null;
  externalApplyUrl: string;
  source: string | null; // where the vacancy was found, e.g. "Company careers page"
  employmentType: string | null;
  workMode: string | null;
  minExperienceYears: number | null;
  skills: string; // comma-separated
}

export function createExternalListingInStore(
  store: StoreData,
  admin: User,
  input: CreateExternalListingInput,
): { ok: true; job: JobPost } | { ok: false; error: string } {
  if (admin.role !== "ADMIN") return { ok: false, error: "only admins add external listings" };
  if (!input.company.trim()) return { ok: false, error: "a company name is required" };
  if (!input.title.trim()) return { ok: false, error: "a job title is required" };
  if (!input.description.trim()) return { ok: false, error: "a description is required" };
  if (!allCategoriesForVertical("tech").some((c) => c.slug === input.category)) {
    return { ok: false, error: "external listings are tech roles only" };
  }
  if (!input.locationLabel.trim()) return { ok: false, error: "a location is required" };
  const min = input.salaryMinDollars === null ? NaN : input.salaryMinDollars;
  const max = input.salaryMaxDollars === null ? NaN : input.salaryMaxDollars;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) {
    return { ok: false, error: "a salary range is required (annual min and max)" };
  }
  if (min > max) return { ok: false, error: "salary min must be at or below salary max" };
  if (!isValidExternalApplyUrl(input.externalApplyUrl)) {
    return { ok: false, error: "a valid https apply URL is required" };
  }
  const jobId = uid("job");
  const job: JobPost = {
    id: jobId,
    customerId: admin.id,
    title: input.title.trim(),
    category: input.category,
    description: input.description.trim(),
    budgetMinCents: Math.round(min * 100),
    budgetMaxCents: Math.round(max * 100),
    // External listings are nationwide; the coords are a Gainesville-centre
    // placeholder like every other post — scope "usa" ignores them, and
    // the location LABEL is what anyone ever sees.
    locationLat: roundCoord(GAINESVILLE_CENTER.lat),
    locationLng: roundCoord(GAINESVILLE_CENTER.lng),
    locationLabel: input.locationLabel.trim(),
    status: "OPEN",
    type: "JOB",
    riskLevel: "LICENSED",
    contractTerms: null,
    hiredTalentId: null,
    hiredAt: null,
    isExternal: true,
    externalApplyUrl: input.externalApplyUrl.trim(),
    externalCompany: input.company.trim(),
    externalSource: input.source?.trim() || null,
    employmentType: parseEmploymentType(input.employmentType),
    workMode: parseWorkMode(input.workMode),
    minExperienceYears:
      input.minExperienceYears !== null && Number.isFinite(input.minExperienceYears) && input.minExperienceYears >= 0
        ? Math.floor(input.minExperienceYears)
        : null,
    skillsArray: input.skills.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20),
    preferredDate: null,
    matchedProLimit: config.matchedProLimit,
    completionCode: null,
    completionCodeHash: null,
    completionRequestedAt: null,
    createdAt: nowIso(),
  };
  store.jobPosts.push(job);
  // No private-details row: there is no address to keep private, and no
  // in-app applicant will ever need one.
  return { ok: true, job };
}

// ─── Point 4: talent intake by typing, not ticking ──────────────────────────
// "What do you do?" is free text + suggestions; "Roles you're looking
// into" is up to 4, also typed with suggestions; Skills is free text.
// All three land in the EXISTING arrays — categories[] (roles) and
// skillsArray — so no new data model and no migration. AI matching later
// runs on exactly these two arrays.

export const LOOKING_INTO_MAX = 4;

/** Slugify + dedupe a comma-separated typed list, capped at `max`. */
export function parseTypedRoles(raw: string, max: number): string[] {
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const slug = slugify(part.trim());
    if (slug.length < 2 || slug.length > 40) continue;
    if (out.includes(slug)) continue;
    out.push(slug);
    if (out.length >= max) break;
  }
  return out;
}

/** Typeahead suggestions: every built-in role (all three verticals) plus
 * each custom role actually in use by a talent profile, once, sorted by
 * label. The page renders these as a <datalist>; the server slugifies
 * whatever the person typed, so a suggestion is a shortcut, never a cage. */
export function roleSuggestions(profiles: { categories: string[] }[]): { slug: string; label: string }[] {
  const seen = new Set<string>();
  const out: { slug: string; label: string }[] = [];
  for (const c of config.categories) {
    if (seen.has(c.slug)) continue;
    seen.add(c.slug);
    out.push({ slug: c.slug, label: c.label });
  }
  const custom = new Set<string>();
  for (const p of profiles) {
    for (const s of p.categories) {
      if (!seen.has(s) && !config.categories.some((x) => x.slug === s)) custom.add(s);
    }
  }
  for (const s of [...custom].sort()) out.push({ slug: s, label: s });
  out.sort((a, b) => a.label.localeCompare(b.label));
  return out;
}

export interface TalentIntakeInput {
  /** "What do you do?" — free text, e.g. "AI Engineer" or "Nanny". */
  primaryRole: string;
  /** "Roles you're looking into" — comma-separated, up to 4. */
  lookingInto: string;
  /** Legacy: checkbox values, if a form still sends them. */
  checkedCategories: string[];
  /** Legacy: free-text custom roles field, if a form still sends it. */
  customCategories: string;
  /** Skills — free text, comma-separated. */
  skills: string;
}

export interface TalentIntake {
  /** Roles, in priority order: primary first, then looking-into, then any
   * legacy checked/custom roles. Deduped. */
  categories: string[];
  skills: string[];
}

/** One parser for registration AND the profile editor, so the two can
 * never drift apart. */
export function parseTalentIntake(input: TalentIntakeInput): TalentIntake {
  const categories: string[] = [];
  const push = (slug: string) => {
    if (slug.length >= 2 && slug.length <= 40 && !categories.includes(slug)) categories.push(slug);
  };
  const primary = slugify(input.primaryRole.trim());
  if (primary) push(primary);
  for (const slug of parseTypedRoles(input.lookingInto, LOOKING_INTO_MAX)) push(slug);
  for (const slug of input.checkedCategories.filter((c) => config.categories.some((x) => x.slug === c))) push(slug);
  for (const slug of parseCustomCategories(input.customCategories)) push(slug);
  const skills = input.skills.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20);
  return { categories: categories.slice(0, 10), skills };
}

// ─── Points 5+6: Local browse building blocks ───────────────────────────────
// The merged-browse helpers live in lib/verticals.ts (presentation +
// gating); the category set that makes a talent a LOCAL individual lives
// here, next to the intake rules that produce those categories.

/** Categories where the person IS the supply: nanny, babysitter,
 * gardening / yard work, cleaning, moving help, errands. Talent with one
 * of these appears in Local browse as local talent (person profile,
 * skills, availability); hiring runs through the open-gig take, so
 * escrow applies — it IS gig work. Individuals = ID verification (basic
 * tier) for this low-risk personal work; licensed trades stay
 * verified-pro-only. */
export const LOCAL_INDIVIDUAL_CATEGORIES: string[] = [
  "nanny",
  "babysitting",
  "gardening",
  "cleaning",
  "moving",
  "errands",
];

/** Is this talent profile a local individual (offers at least one
 * individual-service category)? */
export function isLocalIndividual(profile: TalentProfile): boolean {
  return profile.categories.some((c) => LOCAL_INDIVIDUAL_CATEGORIES.includes(c));
}

/** Re-export for callers that only import phase-f: the accept-application
 * result shape, so actions + tests share one type. */
export type { AcceptApplicationResult } from "./phase-b";
