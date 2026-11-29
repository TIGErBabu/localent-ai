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
    { slug: "mechanical-engineer", label: "Mechanical Engineer", blurb: "Design, CAD and mechanical systems.", icon: "⚙️", launch: false, group: "tech" },
    { slug: "electrical-engineer", label: "Electrical Engineer", blurb: "Circuits, embedded systems and power design.", icon: "🔌", launch: false, group: "tech" },
    { slug: "civil-engineer", label: "Civil Engineer", blurb: "Structures, site work and infrastructure.", icon: "🏗️", launch: false, group: "tech" },
    { slug: "designer", label: "UX / UI Designer", blurb: "Product, web and mobile interface design.", icon: "🎨", launch: false, group: "tech" },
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

export function categoryLabel(slug: string): string {
  return config.categories.find((c) => c.slug === slug)?.label ?? slug;
}
export function categoryBySlug(slug: string): Category | undefined {
  return config.categories.find((c) => c.slug === slug);
}
