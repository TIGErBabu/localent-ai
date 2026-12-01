// Launch + platform config. Values come from env (see .env.example) with the
// blueprint v2 section 7 defaults adopted by the business on 2026-11-10.
function intEnv(name: string, fallback: number): number {
  const v = process.env[name];
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

export type Vertical = "local" | "freelance" | "tech";
export type CategoryStatus = "live" | "intake-only";

export interface Category {
  slug: string;
  label: string;
  blurb: string;
  /** Key into the hand-rolled SVG icon set (components/ui.tsx `Icon`). */
  icon: string;
  /** The ONE vertical a category belongs to — a category never appears in
   * another vertical's browse, search or dropdown (Phase E isolation). */
  vertical: Vertical;
  /** "live" = has live supply and renders on public browse/search/dropdown
   * surfaces. "intake-only" = no live supply yet; appears ONLY inside
   * intake-form tag pickers (talent registration / profile), never as a
   * browse card. There is no coming-soon state anywhere public. */
  status: CategoryStatus;
}

// ─── Production data scrub (Phase E) ────────────────────────────────────────
// Smoke-test accounts, created during live verification. Their content is
// GATED from every public surface (see lib/verticals.ts) — never deleted:
// FK chains + escrow-held Stripe test PaymentIntents make deletion unsafe.
// Admin pages and owner views still show everything.
export const TEST_ACCOUNT_EMAILS: ReadonlySet<string> = new Set([
  "smoke4.test@localent.dev",
  "smokepro.test@localent.dev",
  "test-talent@localent.dev",
  "sparktest@localent.dev",
]);
export const TEST_ACCOUNT_IDS: ReadonlySet<string> = new Set([
  "9fc9306e-246a-493a-97d5-0813daa8247c", // smoke4.test (customer)
  "d5bb9e4a-61a6-44de-8aec-8cd10c0ccc60", // smokepro.test (pro)
  "635f2a97-e431-4534-b62e-e78a3b8598b8", // test-talent (talent)
  // sparktest@localent.dev (pro, verification IN_REVIEW) — id not recorded;
  // the email set above covers it wherever the user row is loaded.
]);

export const config = {
  // DEMO MODE: env flag DEMO_MODE, default true until Supabase lands and the
  // company flips it off (DEMO_MODE=false). Gates the one-click demo logins and
  // the readable completion code; real JWT auth works in both modes.
  demoMode: process.env.DEMO_MODE ? process.env.DEMO_MODE !== "false" : true,
  // Which DataAdapter implementation lib/store.ts serves.
  dataAdapter: process.env.DATA_ADAPTER ?? "memory",
  metro: "Gainesville, FL",
  proCommissionBps: intEnv("PLATFORM_PRO_COMMISSION_BPS", 1000), // 10%
  customerFeeBps: intEnv("PLATFORM_CUSTOMER_FEE_BPS", 500), // 5%
  autoReleaseHours: intEnv("AUTO_RELEASE_HOURS", 72),
  matchedProLimit: intEnv("MATCHED_PRO_LIMIT", 5),
  milestoneDepositPct: 30, // milestone 1 = 30% deposit/materials, milestone 2 = balance
  // Phase E canonical config: one entry per category, one vertical each,
  // live status = live supply on the ground. "UX / UI Designer" and
  // "UI / UX Designer" collapse to the single canonical ui-ux-designer
  // (label "UI/UX Designer") — a duplicate is impossible by construction
  // (single source of truth; Part 14 asserts slug/label uniqueness).
  categories: [
    // Local Services — live supply today (verified pros + open SIMPLE gigs).
    { slug: "plumbing", label: "Plumbing", blurb: "Leaks, water heaters, drains, repipes and emergency repairs.", icon: "droplet", vertical: "local", status: "live" },
    { slug: "electrical", label: "Electrical", blurb: "Panels, ceiling fans, lighting, EV chargers and safety fixes.", icon: "bolt", vertical: "local", status: "live" },
    { slug: "handyman", label: "Handyman", blurb: "Drywall, decks, doors, mounting and the whole odd-job list.", icon: "hammer", vertical: "local", status: "live" },
    { slug: "moving", label: "Moving Help", blurb: "Loading, unloading and local moves.", icon: "box", vertical: "local", status: "live" },
    { slug: "cleaning", label: "Cleaning", blurb: "Deep cleans, move-out cleans and recurring service.", icon: "spark", vertical: "local", status: "live" },
    // Local Services — intake-only (no live supply; tag pickers only).
    { slug: "carpentry", label: "Carpentry", blurb: "Custom shelving, trim, framing and repairs.", icon: "layers", vertical: "local", status: "intake-only" },
    // Phase F: nanny / babysitter / gardening / errands are LIVE for
    // individuals in Local — talent accounts (not companies) are the
    // supply, and they appear in Local browse as local talent. They were
    // intake-only until Phase F; the Local gig form's live-only list now
    // includes them, and their gigs default SIMPLE (open to anyone —
    // see OPEN_RISK_CATEGORIES) so a talent can take one in one click.
    { slug: "gardening", label: "Gardening", blurb: "Yard cleanup, irrigation and landscaping help.", icon: "leaf", vertical: "local", status: "live" },
    { slug: "babysitting", label: "Babysitter", blurb: "Childcare by the hour, evenings and weekends.", icon: "heart", vertical: "local", status: "live" },
    { slug: "nanny", label: "Nanny", blurb: "Regular childcare for families.", icon: "heart", vertical: "local", status: "live" },
    { slug: "tutoring", label: "Tutor", blurb: "School subjects, test prep and language help.", icon: "book", vertical: "local", status: "intake-only" },
    { slug: "errands", label: "Errands", blurb: "Pickups, deliveries and day-to-day errands.", icon: "clock", vertical: "local", status: "live" },
    // Tech Jobs — live supply today (open JOB post + talent profiles).
    { slug: "software-developer", label: "Software Developer", blurb: "Web, mobile and backend development.", icon: "code", vertical: "tech", status: "live" },
    { slug: "data-analyst", label: "Data Analyst", blurb: "Dashboards, reporting and data analysis.", icon: "chart", vertical: "tech", status: "live" },
    // Tech Jobs — intake-only (talent tags; no open JOB posts yet).
    { slug: "data-engineer", label: "Data Engineer", blurb: "Pipelines, warehouses and data infrastructure.", icon: "database", vertical: "tech", status: "intake-only" },
    { slug: "data-scientist", label: "Data Scientist", blurb: "Models, experiments and insight from data.", icon: "chart", vertical: "tech", status: "intake-only" },
    { slug: "ai-engineer", label: "AI Engineer", blurb: "LLM apps, agents, RAG and applied AI.", icon: "cpu", vertical: "tech", status: "intake-only" },
    { slug: "ml-engineer", label: "ML Engineer", blurb: "Training, evaluating and shipping models.", icon: "cpu", vertical: "tech", status: "intake-only" },
    { slug: "mechanical-engineer", label: "Mechanical Engineer", blurb: "Design, CAD and mechanical systems.", icon: "gear", vertical: "tech", status: "intake-only" },
    { slug: "electrical-engineer", label: "Electrical Engineer", blurb: "Circuits, embedded systems and power design.", icon: "bolt", vertical: "tech", status: "intake-only" },
    { slug: "civil-engineer", label: "Civil Engineer", blurb: "Structures, site work and infrastructure.", icon: "building", vertical: "tech", status: "intake-only" },
    { slug: "production-engineer", label: "Production Engineer", blurb: "Manufacturing lines, throughput and quality.", icon: "gear", vertical: "tech", status: "intake-only" },
    { slug: "manufacturing-engineer", label: "Manufacturing Engineer", blurb: "Processes, tooling and production systems.", icon: "gear", vertical: "tech", status: "intake-only" },
    { slug: "systems-engineer", label: "Systems Engineer", blurb: "Requirements, integration and system design.", icon: "layers", vertical: "tech", status: "intake-only" },
    { slug: "network-engineer", label: "Network Engineer", blurb: "Networks, routing and connectivity.", icon: "globe", vertical: "tech", status: "intake-only" },
    { slug: "embedded-engineer", label: "Embedded Engineer", blurb: "Firmware, microcontrollers and IoT devices.", icon: "cpu", vertical: "tech", status: "intake-only" },
    { slug: "robotics-engineer", label: "Robotics Engineer", blurb: "Robots, automation and control systems.", icon: "gear", vertical: "tech", status: "intake-only" },
    { slug: "cloud-architect", label: "Cloud Architect", blurb: "Cloud infrastructure, architecture and migration.", icon: "cloud", vertical: "tech", status: "intake-only" },
    { slug: "cybersecurity-analyst", label: "Cybersecurity Analyst", blurb: "Security monitoring, audits and hardening.", icon: "shield", vertical: "tech", status: "intake-only" },
    // Freelance — intake-only for now (early-access intake engine; open
    // CONTRACT posts are listed type-scoped, not category-scoped). Design,
    // product, project and ops roles live here, not in Tech: freelance is
    // the contract vertical, Tech is the employment vertical.
    { slug: "ui-ux-designer", label: "UI/UX Designer", blurb: "Interfaces, flows and user research.", icon: "pen", vertical: "freelance", status: "intake-only" },
    { slug: "product-designer", label: "Product Designer", blurb: "End-to-end product and experience design.", icon: "pen", vertical: "freelance", status: "intake-only" },
    { slug: "product-manager", label: "Product Manager", blurb: "Roadmaps, requirements and delivery.", icon: "layers", vertical: "freelance", status: "intake-only" },
    { slug: "project-manager", label: "Project Manager", blurb: "Plans, coordination and delivery.", icon: "briefcase", vertical: "freelance", status: "intake-only" },
    { slug: "business-analyst", label: "Business Analyst", blurb: "Requirements, analysis and stakeholder work.", icon: "chart", vertical: "freelance", status: "intake-only" },
    { slug: "operations-manager", label: "Operations Manager", blurb: "Day-to-day operations and process improvement.", icon: "gear", vertical: "freelance", status: "intake-only" },
    { slug: "qa-engineer", label: "QA Engineer", blurb: "Testing, automation and quality assurance.", icon: "check", vertical: "freelance", status: "intake-only" },
    { slug: "devops-engineer", label: "DevOps Engineer", blurb: "CI/CD, cloud and infrastructure.", icon: "cloud", vertical: "freelance", status: "intake-only" },
  ] as Category[],
};

import { slugify } from "./utils";

export function categoryLabel(slug: string): string {
  const known = config.categories.find((c) => c.slug === slug)?.label;
  if (known) return known;
  // Custom (user-added) roles are stored as slugs with no config entry —
  // prettify them instead of showing the raw slug ("ai-engineer" → "AI Engineer").
  const ACRONYMS = new Set(["ai", "ml", "ui", "ux", "qa", "ci", "cd", "ev", "hvac", "api", "sql", "aws", "iot", "ar", "vr"]);
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}
export function categoryBySlug(slug: string): Category | undefined {
  return config.categories.find((c) => c.slug === slug);
}

// ─── Phase E: vertical-scoped category access ───────────────────────────────
// Public browse/search/dropdown surfaces render ONLY live categories of the
// active vertical. Intake-only categories appear ONLY in intake-form tag
// pickers (see intakeCategoriesForVertical).
export function verticalForCategory(slug: string): Vertical | null {
  return categoryBySlug(slug)?.vertical ?? null;
}
export function isLiveCategory(slug: string): boolean {
  return categoryBySlug(slug)?.status === "live";
}
export function liveCategoriesForVertical(vertical: Vertical): Category[] {
  return config.categories.filter((c) => c.vertical === vertical && c.status === "live");
}
export function intakeCategoriesForVertical(vertical: Vertical): Category[] {
  return config.categories.filter((c) => c.vertical === vertical && c.status === "intake-only");
}
export function allCategoriesForVertical(vertical: Vertical): Category[] {
  return config.categories.filter((c) => c.vertical === vertical);
}
/** Live categories of a vertical — the browse/search/dropdown set. */
export function liveCategories(vertical: Vertical): Category[] {
  return config.categories.filter((c) => c.vertical === vertical && c.status === "live");
}

// ─── Open talent categories (Phase A fix, Nov 29) ───────────────────────────
// Tech roles are effectively unlimited, so the built-in list can never be
// complete. Talent may add their own role: it is normalized to a slug and
// stored in the profile's categories TEXT[] exactly like a built-in —
// filterable and searchable immediately, no admin pre-approval.
export function parseCustomCategories(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const slug = slugify(part.trim());
    if (slug.length < 2 || slug.length > 40) continue;
    if (out.includes(slug)) continue;
    out.push(slug);
    if (out.length >= 5) break; // at most 5 custom roles per save
  }
  return out;
}
export function mergeTalentCategories(checked: string[], customRaw: string): string[] {
  const known = checked.filter((c) => config.categories.some((x) => x.slug === c));
  const merged = [...known];
  for (const slug of parseCustomCategories(customRaw)) {
    if (!merged.includes(slug)) merged.push(slug);
  }
  return merged;
}
// ─── Fixes round: role typeahead suggestions ─────────────────────────────
// The /jobs filter and the PillSearch bars are typeaheads now, not
// dropdowns — a 15-item dropdown hides the roles that actually have
// something behind them. Suggestions come only from live supply, in this
// order: (1) roles/categories with OPEN jobs in the vertical, most open
// first, with the count; (2) roles real VISIBLE talent profiles have
// (same-vertical built-ins + truly custom roles only — a built-in slug of
// another vertical never leaks across). Nothing with zero behind it is
// ever suggested; free text that matches no role is still submittable —
// it resolves to a slug that matches nothing, so the search shows the
// honest empty state instead of silently clearing the filter.
// Callers pass the vertical's open posts (already type-scoped) and the
// viewer's visible talent profiles.
export interface RoleTypeaheadSuggestion {
  slug: string;
  label: string;
  openJobs: number;
  source: "jobs" | "talent";
}
export function roleTypeaheadOptions(
  posts: { category: string }[],
  profiles: { categories: string[] }[],
  vertical: Vertical,
): RoleTypeaheadSuggestion[] {
  const counts = new Map<string, number>();
  for (const p of posts) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  const out: RoleTypeaheadSuggestion[] = [];
  const seen = new Set<string>();
  for (const [slug, n] of [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || categoryLabel(a[0]).localeCompare(categoryLabel(b[0])),
  )) {
    out.push({ slug, label: categoryLabel(slug), openJobs: n, source: "jobs" });
    seen.add(slug);
  }
  const talent = new Set<string>();
  for (const p of profiles) {
    for (const s of p.categories) {
      if (seen.has(s)) continue;
      const builtIn = config.categories.find((x) => x.slug === s);
      if (builtIn && builtIn.vertical !== vertical) continue;
      talent.add(s);
    }
  }
  for (const s of [...talent].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)))) {
    out.push({ slug: s, label: categoryLabel(s), openJobs: 0, source: "talent" });
    seen.add(s);
  }
  return out;
}

// Filter options for /talent and /jobs: ONLY live categories of the given
// vertical (public surfaces never show intake-only categories), plus each
// custom role actually used by a profile, once, sorted by label. With no
// vertical given, all live categories across verticals (used by admin /
// owner contexts, never by a public vertical page).
export function talentCategoryOptions(
  profiles: { categories: string[] }[],
  vertical?: Vertical,
): { slug: string; label: string }[] {
  const seen = new Set<string>();
  const out: { slug: string; label: string }[] = [];
  for (const c of config.categories) {
    if (c.status !== "live") continue;
    if (vertical && c.vertical !== vertical) continue;
    seen.add(c.slug);
    out.push({ slug: c.slug, label: c.label });
  }
  const custom = new Set<string>();
  // Truly custom roles only: a built-in slug from ANOTHER vertical is not
  // a custom role and must never leak into this vertical's dropdown.
  for (const p of profiles) {
    for (const s of p.categories) {
      if (!seen.has(s) && !config.categories.some((x) => x.slug === s)) custom.add(s);
    }
  }
  for (const s of [...custom].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)))) {
    out.push({ slug: s, label: categoryLabel(s) });
  }
  return out;
}

// ─── Risk level on GIG posts (Phase C) ──────────────────────────────────────
// The trust line, decided Nov 29: low-risk work is open to anyone,
// licensed/risky work stays verified-pro-only. The level lives on the
// post, not just the category — the boss's own example is a clogged
// bathroom (plumbing) a non-pro can take, while plumbing inside walls
// stays pro-only. So:
//  • OPEN categories default SIMPLE: moving, yard work (gardening),
//    cleaning, chores, errands — worst case a sloppy job.
//  • LICENSED categories default LICENSED: electrical, gas, HVAC, roofing.
//  • CHOICE categories (plumbing, handyman): the poster picks at post
//    time — "Simple fix (open to anyone)" vs "Licensed work (verified
//    pros only)". With no choice given (e.g. the API), LICENSED — the
//    safe default, matching every pre-Phase-C gig.
//  • Anything else (tech roles, unknown slugs): LICENSED. Openness is
//    opt-in, never accidental. Enforced server-side in lib/phase-c.ts.
import type { RiskLevel } from "./types";
export const OPEN_RISK_CATEGORIES: string[] = ["moving", "gardening", "cleaning", "errands", "chores", "nanny", "babysitting"];
export const LICENSED_RISK_CATEGORIES: string[] = ["electrical", "gas", "hvac", "roofing"];
export const RISK_CHOICE_CATEGORIES: string[] = ["plumbing", "handyman"];
export function isRiskChoiceCategory(slug: string): boolean {
  return RISK_CHOICE_CATEGORIES.includes(slug);
}
export function defaultRiskLevelForCategory(slug: string): RiskLevel {
  if (OPEN_RISK_CATEGORIES.includes(slug)) return "SIMPLE";
  if (LICENSED_RISK_CATEGORIES.includes(slug)) return "LICENSED";
  if (RISK_CHOICE_CATEGORIES.includes(slug)) return "LICENSED";
  return "LICENSED";
}
export function parseRiskLevel(raw: string | undefined | null): RiskLevel | null {
  return raw === "SIMPLE" || raw === "LICENSED" ? raw : null;
}
/** Resolve the risk level for a new post: choice categories honour the
 * poster's pick; every other category follows the category. */
export function resolveRiskLevelForPost(category: string, rawChoice: string | undefined | null): RiskLevel {
  if (isRiskChoiceCategory(category)) return parseRiskLevel(rawChoice) ?? "LICENSED";
  return defaultRiskLevelForCategory(category);
}
export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  SIMPLE: "Open to anyone",
  LICENSED: "Verified pros only",
};

// ─── Fixed-price packages (Phase B) ─────────────────────────────────────────
// Packages are for SIMPLE, PREDICTABLE jobs only — a customer books at a
// fixed price sight unseen, so the work must be scopeable from a title.
// Licensed or risky work (electrical, panels, gas, HVAC, roofing) is
// excluded: those stay as quoted GIG posts with a pro bid. Keep this list
// small and obvious; widening it is a deliberate product call, not a
// drive-by edit. Enforced server-side in lib/phase-b.ts (and in the
// package actions), not just in the form.
export const SERVICE_PACKAGE_CATEGORIES: { slug: string; examples: string }[] = [
  { slug: "plumbing", examples: "Drain cleaning, faucet swap, toilet flapper" },
  { slug: "cleaning", examples: "Move-out clean, deep clean (per room)" },
  { slug: "handyman", examples: "TV mounting, picture hanging, furniture assembly" },
];
export function isPackageCategory(slug: string): boolean {
  return SERVICE_PACKAGE_CATEGORIES.some((c) => c.slug === slug);
}
