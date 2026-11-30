// Launch + platform config. Values come from env (see .env.example) with the
// blueprint v2 section 7 defaults adopted by the business on 2026-11-10.
function intEnv(name: string, fallback: number): number {
  const v = process.env[name];
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

export interface Category {
  slug: string;
  label: string;
  blurb: string;
  icon: string;
  launch: boolean;
  // Phase A: categories are also talent-profile tags, so they are grouped —
  // home services, tech roles, and general local work. `launch` still means
  // "live in the home-services marketplace"; talent profiles may use any group.
  group: "home" | "tech" | "general";
}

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
  categories: [
    { slug: "plumbing", label: "Plumbing", blurb: "Leaks, water heaters, drains, repipes and emergency repairs.", icon: "🔧", launch: true, group: "home" },
    { slug: "electrical", label: "Electrical", blurb: "Panels, ceiling fans, lighting, EV chargers and safety fixes.", icon: "⚡", launch: true, group: "home" },
    { slug: "handyman", label: "Handyman", blurb: "Drywall, decks, doors, mounting and the whole odd-job list.", icon: "🛠️", launch: true, group: "home" },
    { slug: "carpentry", label: "Carpentry", blurb: "Custom shelving, trim, framing and repairs.", icon: "🪚", launch: false, group: "home" },
    { slug: "gardening", label: "Gardening", blurb: "Yard cleanup, irrigation and landscaping help.", icon: "🌿", launch: false, group: "home" },
    { slug: "cleaning", label: "Cleaning", blurb: "Deep cleans, move-out cleans and recurring service.", icon: "🧹", launch: false, group: "home" },
    // Phase A tech roles: talent profiles are job-agnostic, so software and
    // other tech talent can register from day one (job posts for these roles
    // land in Phase B; employer search in Phase D).
    { slug: "software-developer", label: "Software Developer", blurb: "Web, mobile and backend development.", icon: "💻", launch: false, group: "tech" },
    { slug: "data-analyst", label: "Data Analyst", blurb: "Dashboards, reporting and data analysis.", icon: "📊", launch: false, group: "tech" },
    { slug: "data-engineer", label: "Data Engineer", blurb: "Pipelines, warehouses and data infrastructure.", icon: "🗄️", launch: false, group: "tech" },
    { slug: "data-scientist", label: "Data Scientist", blurb: "Models, experiments and insight from data.", icon: "🔬", launch: false, group: "tech" },
    { slug: "ai-engineer", label: "AI Engineer", blurb: "LLM apps, agents, RAG and applied AI.", icon: "🤖", launch: false, group: "tech" },
    { slug: "ml-engineer", label: "ML Engineer", blurb: "Training, evaluating and shipping models.", icon: "🧠", launch: false, group: "tech" },
    { slug: "mechanical-engineer", label: "Mechanical Engineer", blurb: "Design, CAD and mechanical systems.", icon: "⚙️", launch: false, group: "tech" },
    { slug: "electrical-engineer", label: "Electrical Engineer", blurb: "Circuits, embedded systems and power design.", icon: "🔌", launch: false, group: "tech" },
    { slug: "civil-engineer", label: "Civil Engineer", blurb: "Structures, site work and infrastructure.", icon: "🏗️", launch: false, group: "tech" },
    { slug: "production-engineer", label: "Production Engineer", blurb: "Manufacturing lines, throughput and quality.", icon: "🏭", launch: false, group: "tech" },
    { slug: "manufacturing-engineer", label: "Manufacturing Engineer", blurb: "Processes, tooling and production systems.", icon: "🔩", launch: false, group: "tech" },
    { slug: "systems-engineer", label: "Systems Engineer", blurb: "Requirements, integration and system design.", icon: "🛰️", launch: false, group: "tech" },
    { slug: "network-engineer", label: "Network Engineer", blurb: "Networks, routing and connectivity.", icon: "🌐", launch: false, group: "tech" },
    { slug: "embedded-engineer", label: "Embedded Engineer", blurb: "Firmware, microcontrollers and IoT devices.", icon: "🔌", launch: false, group: "tech" },
    { slug: "robotics-engineer", label: "Robotics Engineer", blurb: "Robots, automation and control systems.", icon: "🦾", launch: false, group: "tech" },
    { slug: "cloud-architect", label: "Cloud Architect", blurb: "Cloud infrastructure, architecture and migration.", icon: "☁️", launch: false, group: "tech" },
    { slug: "cybersecurity-analyst", label: "Cybersecurity Analyst", blurb: "Security monitoring, audits and hardening.", icon: "🛡️", launch: false, group: "tech" },
    { slug: "project-manager", label: "Project Manager", blurb: "Plans, coordination and delivery.", icon: "📋", launch: false, group: "tech" },
    { slug: "operations-manager", label: "Operations Manager", blurb: "Day-to-day operations and process improvement.", icon: "⚙️", launch: false, group: "tech" },
    { slug: "business-analyst", label: "Business Analyst", blurb: "Requirements, analysis and stakeholder work.", icon: "📈", launch: false, group: "tech" },
    { slug: "designer", label: "UX / UI Designer", blurb: "Product, web and mobile interface design.", icon: "🎨", launch: false, group: "tech" },
    { slug: "product-designer", label: "Product Designer", blurb: "End-to-end product and experience design.", icon: "✏️", launch: false, group: "tech" },
    { slug: "ui-ux-designer", label: "UI / UX Designer", blurb: "Interfaces, flows and user research.", icon: "🖌️", launch: false, group: "tech" },
    { slug: "product-manager", label: "Product Manager", blurb: "Roadmaps, requirements and delivery.", icon: "🗂️", launch: false, group: "tech" },
    { slug: "qa-engineer", label: "QA Engineer", blurb: "Testing, automation and quality assurance.", icon: "🧪", launch: false, group: "tech" },
    { slug: "devops-engineer", label: "DevOps Engineer", blurb: "CI/CD, cloud and infrastructure.", icon: "☁️", launch: false, group: "tech" },
    // General local work (scope doc Nov 24: students, chores, babysitters, nannies).
    { slug: "moving", label: "Moving Help", blurb: "Loading, unloading and local moves.", icon: "📦", launch: false, group: "general" },
    { slug: "babysitting", label: "Babysitter", blurb: "Childcare by the hour, evenings and weekends.", icon: "🧒", launch: false, group: "general" },
    { slug: "nanny", label: "Nanny", blurb: "Regular childcare for families.", icon: "👶", launch: false, group: "general" },
    { slug: "tutoring", label: "Tutor", blurb: "School subjects, test prep and language help.", icon: "📚", launch: false, group: "general" },
    { slug: "errands", label: "Errands", blurb: "Pickups, deliveries and day-to-day errands.", icon: "🏃", launch: false, group: "general" },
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
// Filter options for /talent: every built-in category (config order) plus
// each custom role actually used by a profile, once, sorted by label.
export function talentCategoryOptions(profiles: { categories: string[] }[]): { slug: string; label: string }[] {
  const seen = new Set<string>();
  const out: { slug: string; label: string }[] = [];
  for (const c of config.categories) {
    seen.add(c.slug);
    out.push({ slug: c.slug, label: c.label });
  }
  const custom = new Set<string>();
  for (const p of profiles) for (const s of p.categories) if (!seen.has(s)) custom.add(s);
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
export const OPEN_RISK_CATEGORIES: string[] = ["moving", "gardening", "cleaning", "errands", "chores"];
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
