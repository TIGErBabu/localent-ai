// ─── Phase E: the three verticals — routing, gating, scoped search ──────────
// Routing + presentation only. NOTHING here touches Stripe, escrow, payouts
// or the database schema. All helpers are pure over the passed StoreData
// (plus an optional viewer) so the flush tests can exercise them against
// synthetic stores, and the pages can exercise them against the live store.
//
// The three verticals:
//  • local — Local Services: GIG posts, directory, packages.
//  • freelance — Freelance: CONTRACT posts, founding freelancers.
//  • tech — Tech Jobs: JOB posts, talent search, resumes.
// (Phase F: the gateway cards use Localent's own words for each room —
// no competitor names anywhere on the public site. The comparison
// framing stays in the boss pitch / one-pager, not on the site.)
//
// Isolation rule: a search, dropdown or featured list scoped to one vertical
// NEVER returns another vertical's rows. Enforced by type (GIG/CONTRACT/JOB)
// AND by category (each category belongs to exactly one vertical).
//
// Scrub rule: content owned by the TEST_ACCOUNT_* identities in lib/config.ts
// is gated from every PUBLIC surface. Admins see everything; owners see
// their own rows. Nothing is deleted (FK chains + escrow-held Stripe test
// PaymentIntents make deletion unsafe).

import { categoryLabel, config, liveCategoriesForVertical, TEST_ACCOUNT_EMAILS, TEST_ACCOUNT_IDS, verticalForCategory, type Category, type Vertical } from "./config";
import { isLocalIndividual, LOCAL_INDIVIDUAL_CATEGORIES } from "./phase-f";
import { matchesScope, normalizeSearchText, type SearchScope } from "./utils";
import type { CompanyProfile, DirectoryListing, JobPost, JobType, StoreData, TalentProfile, User } from "./types";

export type { Vertical };

// ─── Vertical metadata ───────────────────────────────────────────────────────

export interface VerticalMeta {
  id: Vertical;
  label: string;
  shortLabel: string;
  route: string;
  audience: string;
  blurb: string;
  /** Placeholder for the [what] field of the pill search. */
  searchPlaceholder: string;
  /** CTA label on the pill search button. */
  searchCta: string;
  /** Where the pill search submits (GET). */
  searchAction: string;
  /** Fixed query params the pill search carries (type scoping). */
  searchParams: Record<string, string>;
  /** Browse destination for the header "Browse" link. */
  browseHref: string;
  browseLabel: string;
}

export const VERTICALS: VerticalMeta[] = [
  {
    id: "local",
    label: "Local Services",
    shortLabel: "Local",
    route: "/local",
    audience: "Homeowners · Verified pros, escrow-protected",
    blurb: "Verified local pros for your home — plumbing, electrical, handyman, moving and cleaning — with milestone escrow on every job.",
    searchPlaceholder: "What do you need done? e.g. leaking sink",
    searchCta: "Find a pro",
    searchAction: "/jobs",
    searchParams: { type: "GIG" },
    browseHref: "/directory",
    browseLabel: "Find a pro",
  },
  {
    id: "freelance",
    label: "Freelance",
    shortLabel: "Freelance",
    route: "/freelance",
    audience: "Clients + freelancers · Real contracts, paid through escrow",
    blurb: "Contract work with people you can actually reach — multi-week projects, fixed prices, and the same escrow protection as every Localent job.",
    searchPlaceholder: "What project do you need? e.g. redesign our booking flow",
    searchCta: "Find freelancers",
    searchAction: "/jobs",
    searchParams: { type: "CONTRACT" },
    browseHref: "/jobs?type=CONTRACT",
    browseLabel: "Browse contracts",
  },
  {
    id: "tech",
    label: "Tech Jobs",
    shortLabel: "Tech",
    route: "/tech",
    audience: "Candidates + recruiters · Resumes matched first",
    blurb: "Tech roles in Gainesville and beyond — software, data, AI and engineering — with resumes on file and employers searching by skill. Hires are agreed directly; there is no escrow on a salary.",
    searchPlaceholder: "Role or skill? e.g. React developer",
    searchCta: "Find jobs",
    searchAction: "/jobs",
    searchParams: { type: "JOB" },
    browseHref: "/talent",
    browseLabel: "Find talent",
  },
];

export const VERTICAL_META: Record<Vertical, VerticalMeta> = {
  local: VERTICALS[0],
  freelance: VERTICALS[1],
  tech: VERTICALS[2],
};

/** Job types that live in each vertical. */
export const VERTICAL_JOB_TYPES: Record<Vertical, JobType[]> = {
  local: ["GIG"],
  freelance: ["CONTRACT"],
  tech: ["JOB"],
};

export function verticalForJobType(type: JobType | string | null | undefined): Vertical {
  if (type === "CONTRACT") return "freelance";
  if (type === "JOB") return "tech";
  return "local";
}

export function isVertical(v: string | null | undefined): v is Vertical {
  return v === "local" || v === "freelance" || v === "tech";
}

// ─── Registration ?source= → vertical ───────────────────────────────────────
// The /tech and /freelance landings link into talent registration with
// ?source=tech-priority / ?source=freelance-founding, and the header
// switcher must highlight THAT vertical — not the registration page's
// default (tech). Observed live 2026-11-30: ?source=freelance-founding
// rendered with "Tech Jobs" highlighted. Unknown/missing source keeps
// the default: registration without a source is a tech-jobs entry point.
export const SOURCE_VERTICALS: Record<string, Vertical> = {
  "tech-priority": "tech",
  "freelance-founding": "freelance",
};

export function verticalForSource(source: string | null | undefined): Vertical | null {
  if (!source) return null;
  return SOURCE_VERTICALS[source] ?? null;
}

/** Early-access banner copy for talent registration (?source=…). Lives here
 * (not in the page) so the flush tests can assert on the exact wording:
 * the tech-priority banner must NEVER promise a resume upload on the
 * registration page itself — there is no file input there; the upload
 * happens in the signed-in profile editor right after account creation
 * (observed live 2026-11-30: the banner said "Upload your resume …
 * below" with no upload on the page). */
export const SOURCE_COPY: Record<string, { title: string; body: string }> = {
  "tech-priority": {
    title: "Early access — priority matching",
    body: "You are joining Tech Jobs before it opens widely. Pick your roles and stacks below to create your account — then upload your resume from your profile right after, and early profiles get matched first when employers start hiring in Gainesville.",
  },
  "freelance-founding": {
    title: "Founding Freelancer — early access",
    body: "You are joining Freelance as a founding member. Set up your profile now and you will be live the day the first project briefs land — founding members keep their early profile badge as the marketplace grows.",
  },
};

// ─── Route → vertical ────────────────────────────────────────────────────────
// Pure: pathname + query params in, vertical (or null for the gateway /
// admin / auth / dashboard chrome, where no vertical is active) out.
// Detail pages (/jobs/[id] etc.) carry ?v=<vertical> on links from a
// vertical-scoped list so the switcher keeps that vertical's chrome;
// a direct visit without ?v= falls back to the route's home vertical.
export function verticalForRoute(
  pathname: string,
  search?: URLSearchParams | Record<string, string | undefined>,
): Vertical | null {
  const get = (k: string): string | undefined =>
    search instanceof URLSearchParams ? search.get(k) ?? undefined : search?.[k];
  const vParam = get("v");
  if (isVertical(vParam)) return vParam;
  const p = pathname.replace(/\/$/, "") || "/";
  if (p === "/") return null;
  if (p === "/local") return "local";
  if (p === "/freelance") return "freelance";
  if (p === "/tech") return "tech";
  if (p === "/directory" || p.startsWith("/directory/")) return "local";
  if (p === "/packages" || p.startsWith("/packages/")) return "local";
  if (p === "/pros" || p.startsWith("/pros/")) return "local";
  if (p.startsWith("/services/")) {
    const slug = decodeURIComponent(p.split("/")[2] ?? "");
    return verticalForCategory(slug) ?? "local";
  }
  if (p === "/talent" || p.startsWith("/talent/")) {
    const v = get("vertical");
    return isVertical(v) ? v : "tech";
  }
  if (p === "/jobs" || p.startsWith("/jobs/")) {
    return verticalForJobType(get("type"));
  }
  if (p.startsWith("/register/talent")) return verticalForSource(get("source")) ?? "tech";
  if (p.startsWith("/register/pro") || p.startsWith("/register/customer")) return "local";
  // Dashboards, admin, auth, legal, account pages: no vertical chrome.
  return null;
}

// ─── Test-account gating ─────────────────────────────────────────────────────

export function testUserIds(store: StoreData): Set<string> {
  const ids = new Set<string>(TEST_ACCOUNT_IDS);
  for (const u of store.users) {
    if (TEST_ACCOUNT_EMAILS.has(u.email.toLowerCase())) ids.add(u.id);
  }
  return ids;
}

export function isTestUserId(store: StoreData, userId: string | null | undefined): boolean {
  if (!userId) return false;
  return testUserIds(store).has(userId);
}

export function isTestUser(user: User | null | undefined): boolean {
  if (!user) return false;
  return (
    TEST_ACCOUNT_IDS.has(user.id) ||
    TEST_ACCOUNT_EMAILS.has(user.email.toLowerCase())
  );
}

/** A viewer who may see everything: an admin, or nobody (signed-out). */
function isAdmin(viewer: User | null | undefined): boolean {
  return viewer?.role === "ADMIN";
}

// ─── Public-visible slices (gated) ───────────────────────────────────────────
// Admins see everything. Owners see their own rows. Everyone else sees
// only non-test-owned rows. Pass viewer = the session user (or null).
export function visibleJobs(store: StoreData, viewer: User | null | undefined): JobPost[] {
  if (isAdmin(viewer)) return store.jobPosts;
  const testIds = testUserIds(store);
  return store.jobPosts.filter(
    (j) => !testIds.has(j.customerId) || (viewer && j.customerId === viewer.id),
  );
}

export function visibleTalentProfiles(
  store: StoreData,
  viewer: User | null | undefined,
): TalentProfile[] {
  if (isAdmin(viewer)) return store.talentProfiles;
  const testIds = testUserIds(store);
  return store.talentProfiles.filter(
    (p) => !testIds.has(p.userId) || (viewer && p.userId === viewer.id),
  );
}

export function visibleCompanyProfiles(
  store: StoreData,
  viewer: User | null | undefined,
): StoreData["companyProfiles"] {
  if (isAdmin(viewer)) return store.companyProfiles;
  const testIds = testUserIds(store);
  return store.companyProfiles.filter(
    (p) => !testIds.has(p.userId) || (viewer && p.userId === viewer.id),
  );
}

export function visiblePackages(
  store: StoreData,
  viewer: User | null | undefined,
): StoreData["servicePackages"] {
  if (isAdmin(viewer)) return store.servicePackages;
  const testIds = testUserIds(store);
  return store.servicePackages.filter(
    (p) => !testIds.has(p.ownerId) || (viewer && p.ownerId === viewer.id),
  );
}

export function visibleDirectoryListings(
  store: StoreData,
  viewer: User | null | undefined,
): StoreData["directoryListings"] {
  // Listings are real public businesses, not test-owned rows — a test claim
  // on one must not hide the business itself. The claim badge is gated
  // separately (visiblePendingClaimListingIds). Only a listing actually
  // claimed BY a test account (claimedByUserId) is hidden publicly.
  if (isAdmin(viewer)) return store.directoryListings;
  const testIds = testUserIds(store);
  return store.directoryListings.filter(
    (l) => !l.claimedByUserId || !testIds.has(l.claimedByUserId),
  );
}

/** Listing ids whose PENDING claim badge may be shown publicly: only claims
 * filed by non-test users (plus the viewer's own / admin's view of all). */
export function visiblePendingClaimListingIds(
  store: StoreData,
  viewer: User | null | undefined,
): Set<string> {
  if (isAdmin(viewer)) {
    return new Set(store.directoryClaims.filter((c) => c.status === "PENDING").map((c) => c.listingId));
  }
  const testIds = testUserIds(store);
  return new Set(
    store.directoryClaims
      .filter((c) => c.status === "PENDING" && (!testIds.has(c.userId) || (viewer && c.userId === viewer.id)))
      .map((c) => c.listingId),
  );
}

/** Public rating for a pro: reviews from test customers (or of a test pro)
 * never move a public number. Owner/admin views use lib/store proRating. */
export function publicProRating(
  store: StoreData,
  proId: string,
): { avg: number; count: number } {
  const testIds = testUserIds(store);
  if (testIds.has(proId)) return { avg: 0, count: 0 };
  const rs = store.reviews.filter((r) => r.proId === proId && !testIds.has(r.customerId));
  if (!rs.length) return { avg: 0, count: 0 };
  return { avg: rs.reduce((s, r) => s + r.ratingValue, 0) / rs.length, count: rs.length };
}

// ─── Vertical-scoped job search ──────────────────────────────────────────────
// The single enforcement point for isolation: the post TYPE is pinned to
// the vertical (GIG → Local, CONTRACT → Freelance, JOB → Tech), so a query
// scoped to one vertical can never return another vertical's rows. The
// category filter only narrows within that type-scoped set — it never
// widens it, and a category from another vertical simply matches nothing
// in this vertical's set (e.g. category=plumbing in Tech finds no JOB
// posts). CONTRACT posts legitimately span tech categories (a developer
// on a 12-week contract), so the category is NOT hard-blocked by vertical.
//
// Keyword matching is lightly stemmed ("plumber" finds "plumbing",
// "cleaner" finds "cleaning", "developer" finds "development") so a
// plain-English search behaves the way a visitor expects.
export interface VerticalJobSearch {
  q?: string;
  category?: string;
  scope?: SearchScope;
  viewer?: User | null;
}

/** Strip one trailing inflection (ing/er/ers/es/s) when ≥3 letters remain. */
function stemWord(w: string): string {
  for (const suf of ["ing", "ers", "er", "es", "s"]) {
    if (w.endsWith(suf) && w.length - suf.length >= 3) return w.slice(0, -suf.length);
  }
  return w;
}
export function stemText(t: string): string {
  return normalizeSearchText(t)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(stemWord)
    .join(" ");
}

export function searchJobsInVertical(
  store: StoreData,
  vertical: Vertical,
  opts: VerticalJobSearch,
): JobPost[] {
  const category = (opts.category ?? "").trim();
  const allowedTypes = new Set(VERTICAL_JOB_TYPES[vertical]);
  const needle = stemText(opts.q ?? "");
  // Phase F: Tech search defaults to All of USA (direct posts + external
  // listings are nationwide); Local and Freelance stay Gainesville-first.
  const scope = opts.scope ?? (vertical === "tech" ? "usa" : "gainesville");
  const results = visibleJobs(store, opts.viewer ?? null).filter((j) => {
    if (j.status !== "OPEN") return false;
    if (!allowedTypes.has(j.type)) return false;
    if (category && j.category !== category) return false;
    if (!matchesScope(j.locationLat, j.locationLng, j.locationLabel, scope)) return false;
    if (!needle) return true;
    const haystack = stemText(
      [j.title, j.description, j.locationLabel, j.category, categoryLabel(j.category)].join(" "),
    );
    return haystack.includes(needle);
  });
  return [...results].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Whether a talent profile belongs in a vertical's search. Built-in
 * categories pin the profile to their vertical; a profile with ONLY custom
 * roles is unclassifiable and shows everywhere rather than nowhere. */
export function talentProfileMatchesVertical(p: TalentProfile, vertical: Vertical): boolean {
  const known = p.categories.map((c) => verticalForCategory(c)).filter((v): v is Vertical => v !== null);
  if (known.length === 0) return true;
  return known.includes(vertical);
}

// ─── Phase F: the directory IS the Local browse ─────────────────────────────
// Local category views merge three kinds of supply into one list, in
// this order: signed-up pros (verified badge, rating order), local
// talent individuals (person profile, available first), then directory
// businesses. A directory listing is NOT a verified pro — it carries the
// badge below and no escrow claim; escrow starts only after the business
// claims the listing and completes verification. /directory stays the
// full directory list; this merge is for the Local browse views.
export const DIRECTORY_BADGE = "Directory listing — not yet on Localent";
export const DIRECTORY_NO_ESCROW_NOTE =
  "Not a verified Localent pro yet — escrow starts only after this business claims the listing and completes verification.";

export type LocalBrowseEntry =
  | { kind: "pro"; profile: CompanyProfile; rating: { avg: number; count: number } }
  | { kind: "talent"; profile: TalentProfile; user: User | undefined }
  | { kind: "directory"; listing: DirectoryListing };

export function localBrowseEntries(
  store: StoreData,
  viewer: User | null | undefined,
  category?: string,
): LocalBrowseEntry[] {
  const cat = (category ?? "").trim();
  const pros = visibleCompanyProfiles(store, viewer)
    .filter((p) => !cat || p.skillsArray.includes(cat))
    .map((profile) => ({ kind: "pro" as const, profile, rating: publicProRating(store, profile.userId) }))
    .sort((a, b) => b.rating.avg - a.rating.avg || b.rating.count - a.rating.count);
  const talent: LocalBrowseEntry[] = visibleTalentProfiles(store, viewer)
    .filter((p) => isLocalIndividual(p))
    .filter((p) => !cat || p.categories.includes(cat))
    .filter((p) => !cat || LOCAL_INDIVIDUAL_CATEGORIES.includes(cat))
    .map((profile) => ({
      kind: "talent" as const,
      profile,
      user: store.users.find((u) => u.id === profile.userId),
    }))
    .sort((a, b) =>
      (a.profile.availability === "AVAILABLE" ? 0 : 1) - (b.profile.availability === "AVAILABLE" ? 0 : 1) ||
      b.profile.yearsExperience - a.profile.yearsExperience,
    );
  const directory: LocalBrowseEntry[] = visibleDirectoryListings(store, viewer)
    .filter((l) => !cat || l.category === cat)
    .map((listing) => ({ kind: "directory" as const, listing }))
    .sort((a, b) => a.listing.businessName.localeCompare(b.listing.businessName));
  return [...pros, ...talent, ...directory];
}

/** Merged Local provider count for gateway/landing stats: signed-up pros
 * + local-talent individuals + directory businesses. A directory listing
 * claimed by someone who is already a signed-up pro counts once (the
 * pro), not twice. This is the number that stops Local looking empty. */
export function mergedLocalProviderCount(store: StoreData, viewer: User | null | undefined): number {
  const pros = visibleCompanyProfiles(store, viewer);
  const proUserIds = new Set(pros.map((p) => p.userId));
  const talent = visibleTalentProfiles(store, viewer).filter((p) => isLocalIndividual(p));
  const directory = visibleDirectoryListings(store, viewer).filter(
    (l) => !l.claimedByUserId || !proUserIds.has(l.claimedByUserId),
  );
  return pros.length + talent.length + directory.length;
}

// ─── Gateway / landing counts (gated) ────────────────────────────────────────

export interface VerticalCounts {
  openPosts: number;
  pros: number;
  talent: number;
  packages: number;
}

export function verticalCounts(store: StoreData, viewer: User | null | undefined): Record<Vertical, VerticalCounts> {
  const jobs = visibleJobs(store, viewer);
  const talent = visibleTalentProfiles(store, viewer);
  const packages = visiblePackages(store, viewer);
  const countJobs = (v: Vertical) =>
    jobs.filter((j) => j.status === "OPEN" && VERTICAL_JOB_TYPES[v].includes(j.type)).length;
  return {
    local: {
      openPosts: countJobs("local"),
      // Phase F: the merged set — signed-up pros + local-talent
      // individuals + directory businesses (see mergedLocalProviderCount).
      pros: mergedLocalProviderCount(store, viewer),
      talent: talent.filter((p) => talentProfileMatchesVertical(p, "local")).length,
      packages: packages.filter((p) => p.active).length,
    },
    freelance: {
      openPosts: countJobs("freelance"),
      pros: 0,
      talent: talent.filter((p) => talentProfileMatchesVertical(p, "freelance")).length,
      packages: 0,
    },
    tech: {
      openPosts: countJobs("tech"),
      pros: 0,
      talent: talent.filter((p) => talentProfileMatchesVertical(p, "tech")).length,
      packages: 0,
    },
  };
}

/** Live categories of a vertical, for browse cards / dropdowns. */
export function liveCategories(vertical: Vertical): Category[] {
  return liveCategoriesForVertical(vertical);
}
