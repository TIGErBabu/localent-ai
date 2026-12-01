import type { StoreData } from "./types";

// ALL seed data is fictional. Demo accounts use the password "demo", stored as a
// real scrypt hash (Node crypto, fixed demo salt — see lib/password.ts). The word
// "demo" is shown on the login page only while DEMO_MODE is on.
const DEMO_PW_HASH = "scrypt:6c6f63616c656e742d64656d6f2d73616c74:4bd8d75ce0bca46d0eac5d5ed4c6b9c0e96137d945ca31e0ef41a668fbe3fd02eda63d49378794e1f6f5f272e46bf9e5ac309548446fec2aac0e04d10cd5f646";
const T = "2026-11-08T14:00:00.000Z";

export function buildSeed(): StoreData {
  return {
    users: [
      { id: "u-admin", email: "admin@localent.demo", passwordHash: DEMO_PW_HASH, role: "ADMIN", name: "Ava Park (Admin)", phoneNumber: "+13525550100", phoneVerified: true, createdAt: T },
      { id: "u-cust-maya", email: "maya@localent.demo", passwordHash: DEMO_PW_HASH, role: "CUSTOMER", name: "Maya Chen", phoneNumber: "+13525550111", phoneVerified: true, createdAt: T },
      { id: "u-cust-jordan", email: "jordan@localent.demo", passwordHash: DEMO_PW_HASH, role: "CUSTOMER", name: "Jordan Alvarez", phoneNumber: "+13525550112", phoneVerified: true, createdAt: T },
      { id: "u-cust-priya", email: "priya@localent.demo", passwordHash: DEMO_PW_HASH, role: "CUSTOMER", name: "Priya Nair", phoneNumber: "+13525550113", phoneVerified: false, createdAt: T },
      { id: "u-pro-flowright", email: "flowright@localent.demo", passwordHash: DEMO_PW_HASH, role: "PRO", name: "Marcus Reed", phoneNumber: "+13525550201", phoneVerified: true, createdAt: T },
      { id: "u-pro-sparksafe", email: "sparksafe@localent.demo", passwordHash: DEMO_PW_HASH, role: "PRO", name: "Dana Whitfield", phoneNumber: "+13525550202", phoneVerified: true, createdAt: T },
      { id: "u-pro-handyworks", email: "handyworks@localent.demo", passwordHash: DEMO_PW_HASH, role: "PRO", name: "Sam Okafor", phoneNumber: "+13525550203", phoneVerified: true, createdAt: T },
      { id: "u-pro-pipepros", email: "pipepros@localent.demo", passwordHash: DEMO_PW_HASH, role: "PRO", name: "Luis Delgado", phoneNumber: "+13525550204", phoneVerified: true, createdAt: T },
      { id: "u-pro-fixit", email: "fixit@localent.demo", passwordHash: DEMO_PW_HASH, role: "PRO", name: "Erin Walsh", phoneNumber: "+13525550205", phoneVerified: true, createdAt: T },
      { id: "u-pro-brightspark", email: "brightspark@localent.demo", passwordHash: DEMO_PW_HASH, role: "PRO", name: "Tom Becker", phoneNumber: "+13525550206", phoneVerified: false, createdAt: T },
      // Phase C test-account mirror: the production sparktest@localent.dev
      // pro (verification IN_REVIEW) whose id was never recorded in
      // TEST_ACCOUNT_IDS — only TEST_ACCOUNT_EMAILS covers it. The demo
      // gateway must hide this profile from signed-out visitors.
      { id: "u-pro-sparktest", email: "sparktest@localent.dev", passwordHash: DEMO_PW_HASH, role: "PRO", name: "Spark Test", phoneNumber: "+13525550207", phoneVerified: false, createdAt: T },
      // Phase A talent accounts (individuals, not businesses).
      { id: "u-talent-dev", email: "dev@localent.demo", passwordHash: DEMO_PW_HASH, role: "TALENT", name: "Alex Morgan", phoneNumber: "+13525550301", phoneVerified: true, createdAt: T },
      { id: "u-talent-data", email: "data@localent.demo", passwordHash: DEMO_PW_HASH, role: "TALENT", name: "Riley Chen", phoneNumber: "+13525550302", phoneVerified: true, createdAt: T },
    ],
    companyProfiles: [
      { id: "cp-flowright", userId: "u-pro-flowright", businessName: "FlowRight Plumbing LLC", slug: "flowright-plumbing", website: "https://example.com/plumbing-co", skillsArray: ["plumbing"], bio: "Family-run plumbing crew serving Gainesville for over a decade. Upfront flat pricing, shoe covers on, and we leave the cabinet drier than we found it.", portfolioUrls: ["demo://portfolio/flowright-1", "demo://portfolio/flowright-2", "demo://portfolio/flowright-3"], isVerified: true, verificationTier: "VERIFIED_PRO", backgroundCheckStatus: "PASSED", licenceNumber: "FL-CFC-1428901", licenceTrade: "Plumbing", licenceState: "FL", serviceRadiusMiles: 30, locationLat: 29.653, locationLng: -82.331, locationLabel: "Downtown Gainesville", responseTimeHours: 2, yearsInBusiness: 11, createdAt: T },
      { id: "cp-sparksafe", userId: "u-pro-sparksafe", businessName: "SparkSafe Electrical", slug: "sparksafe-electrical", website: null, skillsArray: ["electrical"], bio: "Licensed electricians for panels, fans, lighting and EV chargers. Permits pulled when required, every job tested and labeled before we leave.", portfolioUrls: ["demo://portfolio/sparksafe-1", "demo://portfolio/sparksafe-2"], isVerified: true, verificationTier: "VERIFIED_PRO", backgroundCheckStatus: "PASSED", licenceNumber: "FL-EC-13007812", licenceTrade: "Electrical", licenceState: "FL", serviceRadiusMiles: 25, locationLat: 29.642, locationLng: -82.312, locationLabel: "Midtown Gainesville", responseTimeHours: 3, yearsInBusiness: 8, createdAt: T },
      { id: "cp-handyworks", userId: "u-pro-handyworks", businessName: "HandyWorks Co.", slug: "handyworks-co", website: null, skillsArray: ["handyman"], bio: "One call for the whole odd-job list: drywall, doors, mounting, minor carpentry and repairs done right the first time.", portfolioUrls: ["demo://portfolio/handyworks-1", "demo://portfolio/handyworks-2"], isVerified: false, verificationTier: "BASIC_ID", backgroundCheckStatus: null, licenceNumber: null, licenceTrade: null, licenceState: null, serviceRadiusMiles: 20, locationLat: 29.661, locationLng: -82.342, locationLabel: "Northwest Gainesville", responseTimeHours: 5, yearsInBusiness: 4, createdAt: T },
      { id: "cp-pipepros", userId: "u-pro-pipepros", businessName: "Gainesville Pipe Pros", slug: "gainesville-pipe-pros", website: null, skillsArray: ["plumbing"], bio: "Fast-response plumbing for leaks and water heaters. Same-day slots most weeks, honest assessments before any work starts.", portfolioUrls: ["demo://portfolio/pipepros-1"], isVerified: false, verificationTier: "BASIC_ID", backgroundCheckStatus: null, licenceNumber: null, licenceTrade: null, licenceState: null, serviceRadiusMiles: 25, locationLat: 29.635, locationLng: -82.361, locationLabel: "Southwest Gainesville", responseTimeHours: 4, yearsInBusiness: 6, createdAt: T },
      { id: "cp-fixit", userId: "u-pro-fixit", businessName: "FixIt Fast Handyman", slug: "fixit-fast-handyman", website: null, skillsArray: ["handyman"], bio: "Background-checked handyman team for repairs big and small. Photo updates as we work, tidy finish guaranteed.", portfolioUrls: ["demo://portfolio/fixit-1", "demo://portfolio/fixit-2", "demo://portfolio/fixit-3"], isVerified: true, verificationTier: "VERIFIED_PRO", backgroundCheckStatus: "PASSED", licenceNumber: "FL-HM-22140", licenceTrade: "Handyman", licenceState: "FL", serviceRadiusMiles: 35, locationLat: 29.672, locationLng: -82.301, locationLabel: "East Gainesville", responseTimeHours: 1, yearsInBusiness: 9, createdAt: T },
      { id: "cp-brightspark", userId: "u-pro-brightspark", businessName: "BrightSpark Home Services", slug: "brightspark-home-services", website: null, skillsArray: ["electrical", "handyman"], bio: "New to Localent — electrical and handyman services across the Gainesville metro. Verification in progress.", portfolioUrls: ["demo://portfolio/brightspark-1"], isVerified: false, verificationTier: "NONE", backgroundCheckStatus: "IN_REVIEW", licenceNumber: "FL-EC-13009931", licenceTrade: "Electrical", licenceState: "FL", serviceRadiusMiles: 20, locationLat: 29.621, locationLng: -82.295, locationLabel: "South Gainesville", responseTimeHours: 6, yearsInBusiness: 2, createdAt: T },
      // Mirror of the production sparktest profile (see the user row above):
      // a test account by email only. Signed-out Featured pros must never
      // show "Spark Test Electrical LLC" on any page.
      { id: "cp-sparktest", userId: "u-pro-sparktest", businessName: "Spark Test Electrical LLC", slug: "spark-test-electrical", website: null, skillsArray: ["electrical"], bio: "Test electrical pro account created for Phase C verification.", portfolioUrls: [], isVerified: false, verificationTier: "NONE", backgroundCheckStatus: "IN_REVIEW", licenceNumber: null, licenceTrade: "Electrical", licenceState: "FL", serviceRadiusMiles: 20, locationLat: 29.642, locationLng: -82.312, locationLabel: "Gainesville, FL", responseTimeHours: 4, yearsInBusiness: 1, createdAt: T },
    ],
    talentProfiles: [
      { id: "tp-dev", userId: "u-talent-dev", headline: "Full-stack developer — React, Node & Postgres", bio: "Five years shipping web apps for local businesses and startups. I like small teams, clear specs and code that stays readable after I leave.", skillsArray: ["TypeScript", "React", "Node.js", "PostgreSQL", "LLM fine-tuning"], categories: ["software-developer", "prompt-engineer"], yearsExperience: 5, availability: "AVAILABLE", serviceRadiusMiles: 25, locationLat: 29.6516, locationLng: -82.3248, locationLabel: "Downtown Gainesville", resumeStorageKey: "demo://resumes/u-talent-dev/resume.pdf", resumeFileName: "alex-morgan-resume.pdf", resumeUploadedAt: T, createdAt: T },
      { id: "tp-data", userId: "u-talent-data", headline: "Data analyst — dashboards & reporting", bio: "I turn messy spreadsheets into dashboards people actually use. SQL, Python and Tableau, with a soft spot for small-business reporting.", skillsArray: ["SQL", "Python", "Tableau", "Excel"], categories: ["data-analyst"], yearsExperience: 3, availability: "ENGAGED", serviceRadiusMiles: 25, locationLat: 29.642, locationLng: -82.312, locationLabel: "Midtown Gainesville", resumeStorageKey: null, resumeFileName: null, resumeUploadedAt: null, createdAt: T },
    ],
    // Demo directory rows are fictional placeholders (source "demo") so the
    // directory + claim flow can be exercised in demo mode. REAL listings
    // come from docs/SEED_DIRECTORY_GAINESVILLE.sql — never from this file.
    directoryListings: [
      { id: "dl-demo-plumbing", businessName: "Demo Plumbing Co.", slug: "demo-plumbing-co", category: "plumbing", phone: "(352) 555-0201", address: "12 Demo Lane", area: "Downtown Gainesville", city: "Gainesville", state: "FL", website: "https://example.com/demo-plumbing", source: "demo", sourceUrl: null, locationLat: null, locationLng: null, claimed: false, claimStatus: "UNCLAIMED", claimedByUserId: null, claimedAt: null, createdAt: T },
      { id: "dl-demo-electrical", businessName: "Demo Electric LLC", slug: "demo-electric-llc", category: "electrical", phone: "(352) 555-0202", address: "34 Demo Ave", area: "Midtown Gainesville", city: "Gainesville", state: "FL", website: null, source: "demo", sourceUrl: null, locationLat: null, locationLng: null, claimed: false, claimStatus: "UNCLAIMED", claimedByUserId: null, claimedAt: null, createdAt: T },
      { id: "dl-demo-handyman", businessName: "Demo Handy Helpers", slug: "demo-handy-helpers", category: "handyman", phone: "(352) 555-0203", address: "56 Demo St", area: "Northwest Gainesville", city: "Gainesville", state: "FL", website: null, source: "demo", sourceUrl: null, locationLat: null, locationLng: null, claimed: false, claimStatus: "UNCLAIMED", claimedByUserId: null, claimedAt: null, createdAt: T },
    ],
    directoryClaims: [],
    // Phase B demo rows: one employer JOB post, one talent application
    // against it (resume lives on the talent profile, tp-dev), and one
    // fixed-price package. Demo-mode only — never seeded to production.
    applications: [
      { id: "app-demo-dev", jobId: "job-dev-hire", talentId: "u-talent-dev", coverNote: "Five years shipping React + Node apps for local businesses — happy to start with a two-week trial sprint and show you the code as I go.", proposedAmountCents: 500000, status: "PENDING", createdAt: "2026-11-29T10:00:00.000Z" },
      // Phase F fix: a LEGACY job — accepted before Phase F turned JOB
      // accepts into hires, so it still carries the old escrow shape (an
      // ACCEPTED bid + HELD/UNFUNDED milestones in the DB). The pages must
      // stop presenting that escrow UI on a JOB post; the rows stay as the
      // audit trail. Demo-mode only — never seeded to production.
      { id: "app-legacy-dev", jobId: "job-legacy-hire", talentId: "u-talent-dev", coverNote: "Four years building Node + Postgres services for local shops — happy to own the API layer end to end.", proposedAmountCents: 500000, status: "ACCEPTED", createdAt: "2026-11-29T09:10:00.000Z" },
    ],
    servicePackages: [
      { id: "pkg-drain-99", ownerId: "u-pro-flowright", category: "plumbing", title: "Drain cleaning — fixed price", description: "One slow or clogged household drain cleared with a professional auger, trap cleaned and tested, work area left tidy. Excludes main sewer lines and broken pipes.", fixedPriceCents: 9900, active: true, createdAt: "2026-11-29T09:00:00.000Z" },
    ],
    // Phase D demo rows: no contracts yet (one is created when the demo
    // CONTRACT post is accepted), and one PENDING invite from Maya to
    // Alex on the demo CONTRACT post. Demo-mode only.
    contracts: [],
    talentInvitations: [
      { id: "inv-demo-contract", jobId: "job-contract-dev", talentId: "u-talent-dev", employerId: "u-cust-maya", status: "PENDING", createdAt: "2026-11-29T10:00:00.000Z" },
    ],
    jobPosts: [
      { id: "job-leak", customerId: "u-cust-maya", title: "Kitchen sink leak soaking the cabinet", category: "plumbing", description: "Steady drip from the P-trap under the kitchen sink. Cabinet floor is damp and starting to smell musty. Shut-off valve works. Need it found and fixed properly, not just tightened.", budgetMinCents: 15000, budgetMaxCents: 30000, locationLat: 29.65, locationLng: -82.33, locationLabel: "Downtown Gainesville (approx.)", status: "OPEN", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-13", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-09T15:20:00.000Z" },
      { id: "job-panel", customerId: "u-cust-jordan", title: "Breaker panel upgrade to 200A", category: "electrical", description: "Old 100A panel trips when the AC and oven run together. Upgrade to 200A service, labeled breakers, permit coordination included in quote please.", budgetMinCents: 60000, budgetMaxCents: 90000, locationLat: 29.64, locationLng: -82.32, locationLabel: "Midtown Gainesville (approx.)", status: "IN_PROGRESS", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-12", matchedProLimit: 5, completionCode: "739204", completionCodeHash: "80d9a677b8516b7dce80e7a8b4f099b3a0e2d788dabd508a710953988685aee7", completionRequestedAt: null, createdAt: "2026-11-05T10:00:00.000Z" },
      { id: "job-drywall", customerId: "u-cust-priya", title: "Drywall patch and paint after a door-knob hole", category: "handyman", description: "Bedroom door knob punched a hole in the drywall. Patch, texture-match and paint the section. Paint provided.", budgetMinCents: 20000, budgetMaxCents: 40000, locationLat: 29.67, locationLng: -82.31, locationLabel: "East Gainesville (approx.)", status: "COMPLETED", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-02", matchedProLimit: 5, completionCode: "512880", completionCodeHash: "0bab2395019278671ecede23f3bb6c2cb87985cd23e401ebd95f27db03e1f969", completionRequestedAt: "2026-11-03T16:00:00.000Z", createdAt: "2026-10-30T09:12:00.000Z" },
      { id: "job-waterheater", customerId: "u-cust-maya", title: "Water heater replacement — still leaking", category: "plumbing", description: "40-gallon gas water heater replaced last week, but a slow drip continues at the base and the floor stays wet. Need this resolved under the original job.", budgetMinCents: 80000, budgetMaxCents: 110000, locationLat: 29.65, locationLng: -82.33, locationLabel: "Downtown Gainesville (approx.)", status: "DISPUTED", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-06", matchedProLimit: 5, completionCode: "905317", completionCodeHash: "59412484b4ff98ef62d3d1abfb45e95afc65758a33290150732efa65e5063a33", completionRequestedAt: null, createdAt: "2026-11-01T11:40:00.000Z" },
      { id: "job-fan", customerId: "u-cust-jordan", title: "Ceiling fan and dimmer install in living room", category: "electrical", description: "Replace an old ceiling fan with a new fan/light combo (already purchased) and swap the wall switch for a dimmer. 9-ft ceiling, existing wiring.", budgetMinCents: 12000, budgetMaxCents: 25000, locationLat: 29.64, locationLng: -82.32, locationLabel: "Midtown Gainesville (approx.)", status: "OPEN", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-15", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-10T08:30:00.000Z" },
      { id: "job-deck", customerId: "u-cust-priya", title: "Replace six rotten deck boards", category: "handyman", description: "Six pressure-treated deck boards are soft and need replacing, plus a loose railing section tightened. Deck is ground-level, easy access from the yard.", budgetMinCents: 30000, budgetMaxCents: 55000, locationLat: 29.67, locationLng: -82.31, locationLabel: "East Gainesville (approx.)", status: "OPEN", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-16", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-10T09:45:00.000Z" },
      { id: "job-tv", customerId: "u-cust-maya", title: "Mount 65-inch TV and hide the cables", category: "handyman", description: "Mount a 65-inch TV on a living-room stud wall, fit a tilt bracket (provided) and run cables in-wall so nothing dangles.", budgetMinCents: 12000, budgetMaxCents: 22000, locationLat: 29.65, locationLng: -82.33, locationLabel: "Downtown Gainesville (approx.)", status: "SCHEDULED", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-14", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-08T13:05:00.000Z" },
      { id: "job-dev-hire", customerId: "u-cust-jordan", title: "Frontend developer — part-time, 3 months", category: "software-developer", description: "Local shop needs a frontend developer to rebuild our booking flow in React + TypeScript. Part-time (20h/week), remote-friendly with a weekly on-site in Gainesville. 3-month contract, extension likely. Show us one shipped app in your application.", budgetMinCents: 7200000, budgetMaxCents: 9600000, locationLat: 29.64, locationLng: -82.32, locationLabel: "Midtown Gainesville (approx.)", status: "OPEN", type: "JOB", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: "PART_TIME", workMode: "HYBRID", minExperienceYears: 3, skillsArray: ["React", "TypeScript"], contractTerms: null, preferredDate: "2026-12-07", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-29T09:30:00.000Z" },
      // Phase F fix: LEGACY job — accepted pre-Phase-F via a bid + 30/70
      // milestones (M1 $1,500 HELD / M2 $3,500 UNFUNDED, mirroring the
      // production Phase B JOB). No hire record: the hire model did not
      // exist when it was accepted. Demo-mode only.
      { id: "job-legacy-hire", customerId: "u-cust-jordan", title: "Backend developer — full-time", category: "software-developer", description: "Local shop needs a backend developer to own our Node + Postgres API layer: endpoints, auth, background jobs and the odd migration. Full-time, remote-friendly with a weekly on-site in Gainesville.", budgetMinCents: 8000000, budgetMaxCents: 11000000, locationLat: 29.64, locationLng: -82.32, locationLabel: "Midtown Gainesville (approx.)", status: "ACCEPTED", type: "JOB", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: "FULL_TIME", workMode: "REMOTE", minExperienceYears: 4, skillsArray: ["Node.js", "PostgreSQL"], contractTerms: null, preferredDate: "2026-12-01", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-29T09:00:00.000Z" },
      // Phase C demo gigs: one SIMPLE open gig a new talent can take
      // (midpoint $110, inside the $150 ladder cap) and one SIMPLE gig
      // priced above the cap (midpoint $220 — a new taker is blocked).
      // Demo-mode only — never seeded to production.
      { id: "job-moving-help", customerId: "u-cust-maya", title: "Help loading a moving truck — 2 hours", category: "moving", description: "Two strong hands to load boxes and a couch into a rented truck. Everything is packed and stacked by the door; no stairs, driveway access. Gloves provided.", budgetMinCents: 8000, budgetMaxCents: 14000, locationLat: 29.65, locationLng: -82.33, locationLabel: "Downtown Gainesville (approx.)", status: "OPEN", type: "GIG", riskLevel: "SIMPLE", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-12-03", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-29T10:00:00.000Z" },
      { id: "job-deep-clean", customerId: "u-cust-jordan", title: "Deep clean a 3-bed house before new tenants", category: "cleaning", description: "Full deep clean of a 3-bed, 2-bath house: kitchen, bathrooms, floors, windows inside. Supplies provided on site. Previous tenants moved out yesterday.", budgetMinCents: 18000, budgetMaxCents: 26000, locationLat: 29.64, locationLng: -82.32, locationLabel: "Midtown Gainesville (approx.)", status: "OPEN", type: "GIG", riskLevel: "SIMPLE", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-12-04", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-29T10:00:00.000Z" },
      // Phase D demo CONTRACT post: 12-week fixed-price build with a
      // monthly-style rate on the terms, plus a pending invite from Maya
      // to Alex (u-talent-dev) — the invite → apply → accept → contract
      // flow the harness exercises. Demo-mode only.
      { id: "job-contract-dev", customerId: "u-cust-maya", title: "Rebuild our booking flow — 12-week contract", category: "software-developer", description: "Local shop needs a developer to rebuild our booking flow in React + TypeScript over 12 weeks, part-time (20h/week), remote-friendly with a weekly on-site in Gainesville. Fixed project price, renewal possible if the work goes well.", budgetMinCents: 600000, budgetMaxCents: 900000, locationLat: 29.65, locationLng: -82.33, locationLabel: "Downtown Gainesville (approx.)", status: "OPEN", type: "CONTRACT", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: { durationWeeks: 12, rateType: "FIXED", rateAmountCents: 750000, startDate: "2026-12-07", renewal: true }, preferredDate: "2026-12-07", matchedProLimit: 5, completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: "2026-11-29T10:00:00.000Z" },
    ],
    jobPrivateDetails: [
      { jobId: "job-leak", streetAddress: "418 NW 8th Ave", unit: null, zip: "32601", accessNotes: "Side gate unlocked; dog is friendly." },
      { jobId: "job-panel", streetAddress: "1022 NE 12th St", unit: null, zip: "32601", accessNotes: "Panel is in the garage, right wall." },
      { jobId: "job-drywall", streetAddress: "77 SE 41st Ter", unit: "Unit B", zip: "32641", accessNotes: null },
      { jobId: "job-waterheater", streetAddress: "418 NW 8th Ave", unit: null, zip: "32601", accessNotes: "Heater is in the laundry closet." },
      { jobId: "job-fan", streetAddress: "1022 NE 12th St", unit: null, zip: "32601", accessNotes: null },
      { jobId: "job-deck", streetAddress: "77 SE 41st Ter", unit: "Unit B", zip: "32641", accessNotes: "Boards stacked by the shed." },
      { jobId: "job-tv", streetAddress: "418 NW 8th Ave", unit: null, zip: "32601", accessNotes: null },
      { jobId: "job-dev-hire", streetAddress: "1022 NE 12th St", unit: null, zip: "32601", accessNotes: "Weekly on-site: front office, ring the bell." },
      { jobId: "job-legacy-hire", streetAddress: "1022 NE 12th St", unit: null, zip: "32601", accessNotes: "Weekly on-site: front office, ring the bell." },
      { jobId: "job-moving-help", streetAddress: "418 NW 8th Ave", unit: null, zip: "32601", accessNotes: "Park in the driveway; truck arrives at 9 AM." },
      { jobId: "job-deep-clean", streetAddress: "1022 NE 12th St", unit: null, zip: "32601", accessNotes: "Key in the lockbox by the front door." },
      { jobId: "job-contract-dev", streetAddress: "418 NW 8th Ave", unit: null, zip: "32601", accessNotes: "Weekly on-site: front office, ring the bell." },
    ],
    appointments: [
      { id: "appt-panel", jobId: "job-panel", proId: "u-pro-sparksafe", scheduledDate: "2026-11-12", windowStart: "08:00", windowEnd: "11:00", status: "CONFIRMED", createdAt: "2026-11-06T09:00:00.000Z" },
      { id: "appt-tv", jobId: "job-tv", proId: "u-pro-handyworks", scheduledDate: "2026-11-14", windowStart: "13:00", windowEnd: "16:00", status: "PROPOSED", createdAt: "2026-11-09T10:15:00.000Z" },
      { id: "appt-drywall", jobId: "job-drywall", proId: "u-pro-fixit", scheduledDate: "2026-11-02", windowStart: "09:00", windowEnd: "12:00", status: "DONE", createdAt: "2026-10-31T09:00:00.000Z" },
    ],
    proAvailability: [
      ...["u-pro-flowright", "u-pro-sparksafe", "u-pro-handyworks", "u-pro-pipepros", "u-pro-fixit", "u-pro-brightspark"].flatMap((proId) =>
        [1, 2, 3, 4, 5].map((weekday) => ({ id: `av-${proId}-${weekday}`, proId, weekday, startTime: "08:00", endTime: "17:00" }))
      ),
      { id: "av-flowright-sat", proId: "u-pro-flowright", weekday: 6, startTime: "09:00", endTime: "13:00" },
    ],
    bids: [
      { id: "bid-leak-flowright", jobId: "job-leak", proId: "u-pro-flowright", totalAmountCents: 24000, proCommissionRateBps: 1000, proCommissionCents: 2400, customerFeeRateBps: 500, customerFeeCents: 1200, netPayoutCents: 21600, proposalText: "We will replace the P-trap and supply lines, reseal the basket strainer and test under pressure. Flat price, parts included, 12-month workmanship warranty.", status: "PENDING", expiresAt: "2026-11-13T15:20:00.000Z", createdAt: "2026-11-09T17:02:00.000Z" },
      { id: "bid-leak-pipepros", jobId: "job-leak", proId: "u-pro-pipepros", totalAmountCents: 21500, proCommissionRateBps: 1000, proCommissionCents: 2150, customerFeeRateBps: 500, customerFeeCents: 1075, netPayoutCents: 19350, proposalText: "Same-day slot available. Full trap assembly replacement and a cabinet dry-out check. 6-month warranty on parts and labor.", status: "PENDING", expiresAt: "2026-11-13T19:40:00.000Z", createdAt: "2026-11-09T19:40:00.000Z" },
      { id: "bid-panel-sparksafe", jobId: "job-panel", proId: "u-pro-sparksafe", totalAmountCents: 68000, proCommissionRateBps: 1000, proCommissionCents: 6800, customerFeeRateBps: 500, customerFeeCents: 3400, netPayoutCents: 61200, proposalText: "200A panel swap with permit, utility coordination and labeled breakers. One full day on site.", status: "ACCEPTED", expiresAt: "2026-11-08T10:00:00.000Z", createdAt: "2026-11-05T12:30:00.000Z" },
      { id: "bid-drywall-fixit", jobId: "job-drywall", proId: "u-pro-fixit", totalAmountCents: 32000, proCommissionRateBps: 1000, proCommissionCents: 3200, customerFeeRateBps: 500, customerFeeCents: 1600, netPayoutCents: 28800, proposalText: "Patch, texture-match and two coats of your paint. Done in one visit.", status: "ACCEPTED", expiresAt: "2026-11-01T09:00:00.000Z", createdAt: "2026-10-30T11:00:00.000Z" },
      { id: "bid-heater-flowright", jobId: "job-waterheater", proId: "u-pro-flowright", totalAmountCents: 95000, proCommissionRateBps: 1000, proCommissionCents: 9500, customerFeeRateBps: 500, customerFeeCents: 4750, netPayoutCents: 85500, proposalText: "Remove and replace the 40-gal gas heater, new expansion tank and drip pan, haul-away included.", status: "ACCEPTED", expiresAt: "2026-11-03T10:00:00.000Z", createdAt: "2026-11-01T13:15:00.000Z" },
      { id: "bid-deck-handyworks", jobId: "job-deck", proId: "u-pro-handyworks", totalAmountCents: 45000, proCommissionRateBps: 1000, proCommissionCents: 4500, customerFeeRateBps: 500, customerFeeCents: 2250, netPayoutCents: 40500, proposalText: "Six boards replaced with matching pressure-treated lumber, railing re-secured, all screws stainless. Half-day job.", status: "PENDING", expiresAt: "2026-11-14T09:45:00.000Z", createdAt: "2026-11-10T11:20:00.000Z" },
      { id: "bid-tv-handyworks", jobId: "job-tv", proId: "u-pro-handyworks", totalAmountCents: 18500, proCommissionRateBps: 1000, proCommissionCents: 1850, customerFeeRateBps: 500, customerFeeCents: 925, netPayoutCents: 16650, proposalText: "Stud-mounted tilt bracket, in-wall cable kit, level-checked and dust-sheeted. About 90 minutes.", status: "ACCEPTED", expiresAt: "2026-11-10T13:05:00.000Z", createdAt: "2026-11-08T15:44:00.000Z" },
      // Phase F fix: the legacy JOB's old escrow accept — $5,000 total,
      // worker receives $4,500 after the 10% commission. Rows stay; the
      // pages stop showing them on a JOB post.
      { id: "bid-legacy-dev", jobId: "job-legacy-hire", proId: "u-talent-dev", totalAmountCents: 500000, proCommissionRateBps: 1000, proCommissionCents: 50000, customerFeeRateBps: 500, customerFeeCents: 25000, netPayoutCents: 450000, proposalText: "Four years building Node + Postgres services for local shops — happy to own the API layer end to end.", status: "ACCEPTED", expiresAt: "2026-12-05T10:00:00.000Z", createdAt: "2026-11-29T09:15:00.000Z" },
    ],
    chatMessages: [
      { id: "msg-1", jobId: "job-leak", senderId: "u-cust-maya", messageText: "Hi! The drip is about a bowl of water a day. Is this something you can usually fix in one visit?", flagged: false, timestamp: "2026-11-09T16:05:00.000Z" },
      { id: "msg-2", jobId: "job-leak", senderId: "u-pro-flowright", messageText: "Almost always, yes. If the trap itself is cracked we replace the whole assembly — my bid covers that either way.", flagged: false, timestamp: "2026-11-09T17:05:00.000Z" },
      { id: "msg-3", jobId: "job-panel", senderId: "u-cust-jordan", messageText: "My number is [phone hidden until escrow is funded] if you need to reach me on the day.", flagged: true, timestamp: "2026-11-05T13:10:00.000Z" },
      { id: "msg-4", jobId: "job-panel", senderId: "u-pro-sparksafe", messageText: "Deposit received on my side — see you in the 8–11 window. I will check in through the app when I arrive.", flagged: false, timestamp: "2026-11-07T09:22:00.000Z" },
      { id: "msg-5", jobId: "job-waterheater", senderId: "u-cust-maya", messageText: "There is still water at the base this morning. I have opened a dispute so the remaining payment stays held until we sort this out.", flagged: false, timestamp: "2026-11-09T08:12:00.000Z" },
      { id: "msg-6", jobId: "job-waterheater", senderId: "u-pro-flowright", messageText: "Understood — I want to come back and inspect it. The drip may be condensation on the new tank, but I will confirm on site.", flagged: false, timestamp: "2026-11-09T09:03:00.000Z" },
    ],
    reviews: [
      { id: "rev-1", jobId: "job-drywall", customerId: "u-cust-priya", proId: "u-pro-fixit", ratingValue: 5, reviewText: "Erin's patch is invisible — texture match is perfect and the room was left cleaner than before. Worth every cent.", createdAt: "2026-11-04T10:30:00.000Z" },
      { id: "rev-2", jobId: "job-panel", customerId: "u-cust-jordan", proId: "u-pro-flowright", ratingValue: 5, reviewText: "Fixed a slow drain during a kitchen job last spring. On time, explained everything, zero surprises on price.", createdAt: "2026-05-18T10:30:00.000Z" },
    ],
    paymentMilestones: [
      { id: "ms-panel-1", jobId: "job-panel", bidId: "bid-panel-sparksafe", seq: 1, label: "Deposit & materials", amountCents: 20400, status: "HELD", paymentIntentId: "pi_demo_panel_1", transferId: null, createdAt: "2026-11-06T09:05:00.000Z" },
      { id: "ms-panel-2", jobId: "job-panel", bidId: "bid-panel-sparksafe", seq: 2, label: "Balance on completion", amountCents: 47600, status: "UNFUNDED", paymentIntentId: null, transferId: null, createdAt: "2026-11-06T09:05:00.000Z" },
      { id: "ms-drywall-1", jobId: "job-drywall", bidId: "bid-drywall-fixit", seq: 1, label: "Deposit & materials", amountCents: 9600, status: "RELEASED", paymentIntentId: "pi_demo_drywall_1", transferId: "tr_demo_drywall_1", createdAt: "2026-10-31T09:05:00.000Z" },
      { id: "ms-drywall-2", jobId: "job-drywall", bidId: "bid-drywall-fixit", seq: 2, label: "Balance on completion", amountCents: 22400, status: "RELEASED", paymentIntentId: "pi_demo_drywall_2", transferId: "tr_demo_drywall_2", createdAt: "2026-10-31T09:05:00.000Z" },
      { id: "ms-heater-1", jobId: "job-waterheater", bidId: "bid-heater-flowright", seq: 1, label: "Deposit & materials", amountCents: 28500, status: "HELD", paymentIntentId: "pi_demo_heater_1", transferId: null, createdAt: "2026-11-02T09:05:00.000Z" },
      { id: "ms-heater-2", jobId: "job-waterheater", bidId: "bid-heater-flowright", seq: 2, label: "Balance on completion", amountCents: 66500, status: "UNFUNDED", paymentIntentId: null, transferId: null, createdAt: "2026-11-02T09:05:00.000Z" },
      { id: "ms-tv-1", jobId: "job-tv", bidId: "bid-tv-handyworks", seq: 1, label: "Deposit & materials", amountCents: 5550, status: "UNFUNDED", paymentIntentId: null, transferId: null, createdAt: "2026-11-09T10:15:00.000Z" },
      { id: "ms-tv-2", jobId: "job-tv", bidId: "bid-tv-handyworks", seq: 2, label: "Balance on completion", amountCents: 12950, status: "UNFUNDED", paymentIntentId: null, transferId: null, createdAt: "2026-11-09T10:15:00.000Z" },
      // Phase F fix: the legacy JOB's old milestones — M1 $1,500 HELD /
      // M2 $3,500 UNFUNDED on the $5,000 accept. Rows stay; no JOB page
      // renders them.
      { id: "ms-legacy-1", jobId: "job-legacy-hire", bidId: "bid-legacy-dev", seq: 1, label: "Deposit & materials", amountCents: 150000, status: "HELD", paymentIntentId: "pi_demo_legacy_1", transferId: null, createdAt: "2026-11-29T09:20:00.000Z" },
      { id: "ms-legacy-2", jobId: "job-legacy-hire", bidId: "bid-legacy-dev", seq: 2, label: "Balance on completion", amountCents: 350000, status: "UNFUNDED", paymentIntentId: null, transferId: null, createdAt: "2026-11-29T09:20:00.000Z" },
    ],
    changeOrders: [
      { id: "co-panel-1", jobId: "job-panel", proId: "u-pro-sparksafe", description: "Add a whole-home surge protector at the new panel while it is open.", deltaAmountCents: 8500, status: "PROPOSED", approvedAt: null, createdAt: "2026-11-10T07:50:00.000Z" },
    ],
    jobEvidence: [
      { id: "ev-panel-checkin", jobId: "job-panel", uploadedBy: "u-pro-sparksafe", kind: "CHECKIN", storageKey: "demo://evidence/job-panel/checkin", createdAt: "2026-11-10T08:02:00.000Z" },
      { id: "ev-panel-before", jobId: "job-panel", uploadedBy: "u-pro-sparksafe", kind: "BEFORE_PHOTO", storageKey: "demo://evidence/job-panel/before-1", createdAt: "2026-11-10T08:05:00.000Z" },
      { id: "ev-drywall-before", jobId: "job-drywall", uploadedBy: "u-pro-fixit", kind: "BEFORE_PHOTO", storageKey: "demo://evidence/job-drywall/before-1", createdAt: "2026-11-02T09:10:00.000Z" },
      { id: "ev-drywall-after", jobId: "job-drywall", uploadedBy: "u-pro-fixit", kind: "AFTER_PHOTO", storageKey: "demo://evidence/job-drywall/after-1", createdAt: "2026-11-02T15:40:00.000Z" },
    ],
    payments: [
      { id: "pay-panel-1", jobId: "job-panel", milestoneId: "ms-panel-1", paymentIntentId: "pi_demo_panel_1", transferId: null, grossCents: 21420, customerFeeCents: 1020, commissionCents: 2040, netCents: 18360, status: "HELD", createdAt: "2026-11-06T09:05:00.000Z" },
      { id: "pay-drywall-1", jobId: "job-drywall", milestoneId: "ms-drywall-1", paymentIntentId: "pi_demo_drywall_1", transferId: "tr_demo_drywall_1", grossCents: 10080, customerFeeCents: 480, commissionCents: 960, netCents: 8640, status: "RELEASED", createdAt: "2026-10-31T09:05:00.000Z" },
      { id: "pay-drywall-2", jobId: "job-drywall", milestoneId: "ms-drywall-2", paymentIntentId: "pi_demo_drywall_2", transferId: "tr_demo_drywall_2", grossCents: 23520, customerFeeCents: 1120, commissionCents: 2240, netCents: 20160, status: "RELEASED", createdAt: "2026-11-03T16:05:00.000Z" },
      { id: "pay-heater-1", jobId: "job-waterheater", milestoneId: "ms-heater-1", paymentIntentId: "pi_demo_heater_1", transferId: null, grossCents: 29925, customerFeeCents: 1425, commissionCents: 2850, netCents: 25650, status: "HELD", createdAt: "2026-11-02T09:05:00.000Z" },
    ],
    proPayoutAccounts: [
      { id: "po-flowright", userId: "u-pro-flowright", stripeAccountId: "acct_demo_flowright", onboardingStatus: "COMPLETE", kycStatus: "VERIFIED", payoutsEnabled: true, createdAt: T },
      { id: "po-sparksafe", userId: "u-pro-sparksafe", stripeAccountId: "acct_demo_sparksafe", onboardingStatus: "COMPLETE", kycStatus: "VERIFIED", payoutsEnabled: true, createdAt: T },
      { id: "po-fixit", userId: "u-pro-fixit", stripeAccountId: "acct_demo_fixit", onboardingStatus: "COMPLETE", kycStatus: "VERIFIED", payoutsEnabled: true, createdAt: T },
      { id: "po-handyworks", userId: "u-pro-handyworks", stripeAccountId: "acct_demo_handyworks", onboardingStatus: "PENDING", kycStatus: "PENDING", payoutsEnabled: false, createdAt: T },
      { id: "po-pipepros", userId: "u-pro-pipepros", stripeAccountId: "acct_demo_pipepros", onboardingStatus: "PENDING", kycStatus: "PENDING", payoutsEnabled: false, createdAt: T },
      { id: "po-brightspark", userId: "u-pro-brightspark", stripeAccountId: "acct_demo_brightspark", onboardingStatus: "NOT_STARTED", kycStatus: "NOT_STARTED", payoutsEnabled: false, createdAt: T },
      // Talents receive escrow releases too, so they carry payout rows just
      // like pros — NOT_STARTED here so the demo talent dashboard can
      // exercise the Connect-payouts onboarding step.
      { id: "po-dev", userId: "u-talent-dev", stripeAccountId: "acct_demo_u-talent-dev", onboardingStatus: "NOT_STARTED", kycStatus: "NOT_STARTED", payoutsEnabled: false, createdAt: T },
      { id: "po-data", userId: "u-talent-data", stripeAccountId: "acct_demo_u-talent-data", onboardingStatus: "NOT_STARTED", kycStatus: "NOT_STARTED", payoutsEnabled: false, createdAt: T },
    ],
    disputes: [
      { id: "disp-heater", jobId: "job-waterheater", openedBy: "u-cust-maya", reason: "Water heater replaced but a slow drip continues at the base; floor still wet. Customer asks for a return visit before the balance is released.", status: "OPEN", resolution: null, createdAt: "2026-11-09T08:10:00.000Z", resolvedAt: null },
    ],
    reports: [
      { id: "rep-1", reporterId: "u-cust-jordan", targetType: "MESSAGE", targetId: "msg-3", reason: "I shared my phone number before I understood the masking rule — please confirm it was hidden.", status: "OPEN", createdAt: "2026-11-06T08:00:00.000Z" },
    ],
    notifications: [
      { id: "ntf-1", userId: "u-pro-flowright", kind: "NEW_LEAD", text: "New plumbing lead near Downtown Gainesville: Kitchen sink leak soaking the cabinet.", jobId: "job-leak", read: false, smsSent: false, createdAt: "2026-11-09T15:21:00.000Z" },
      { id: "ntf-2", userId: "u-pro-pipepros", kind: "NEW_LEAD", text: "New plumbing lead near Downtown Gainesville: Kitchen sink leak soaking the cabinet.", jobId: "job-leak", read: false, smsSent: false, createdAt: "2026-11-09T15:21:00.000Z" },
      { id: "ntf-3", userId: "u-cust-maya", kind: "NEW_BID", text: "FlowRight Plumbing LLC bid $240 on your kitchen sink leak job.", jobId: "job-leak", read: false, smsSent: false, createdAt: "2026-11-09T17:02:00.000Z" },
      { id: "ntf-4", userId: "u-cust-maya", kind: "NEW_BID", text: "Gainesville Pipe Pros bid $215 on your kitchen sink leak job.", jobId: "job-leak", read: false, smsSent: false, createdAt: "2026-11-09T19:40:00.000Z" },
      { id: "ntf-5", userId: "u-pro-sparksafe", kind: "APPOINTMENT", text: "Panel upgrade appointment confirmed for Nov 12, 08:00–11:00.", jobId: "job-panel", read: true, smsSent: false, createdAt: "2026-11-06T09:00:00.000Z" },
    ],
    refreshTokens: [],
    adminAuditLogs: [
      { id: "audit-1", adminId: "u-admin", action: "VERIFY_PRO", targetType: "COMPANY_PROFILE", targetId: "cp-flowright", detail: "Tier set to VERIFIED_PRO after licence + background check review.", createdAt: "2026-10-20T10:00:00.000Z" },
    ],
  };
}
