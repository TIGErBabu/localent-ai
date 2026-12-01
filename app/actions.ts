"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/session";
import { issueSession, revokeAllSessions, revokeSession } from "@/lib/auth";
import { REFRESH_COOKIE } from "@/lib/cookies";
import { hashPassword, sha256Hex, verifyPassword } from "@/lib/password";
import { adapter, db, findJob, findUserByEmail, acceptedBid, milestonesForJob, notify, audit, matchProsForJob, matchTalentForJob, profileByUserId, talentProfileByUserId, directoryListingById, milestone1Funded, findApplication, findPackage, applicationsForJob, findContract, findInvitation } from "@/lib/store";
import { acceptApplicationInStore, acceptBidInStore, bookPackageInStore, canBidOnJob, createPackageInStore, parseJobType, setApplicationStatusInStore, submitApplicationInStore, validatePackageInput, JOB_TYPE_LABELS } from "@/lib/phase-b";
import { takeGigInStore, bidGateReason } from "@/lib/phase-c";
import { completeContractForJob, endContractInStore, maybeCreateContract, parseAvailability, parseContractTerms, respondInvitationInStore, sendInvitationInStore, terminateContractForJob } from "@/lib/phase-d";
import { createExternalListingInStore, createJobPostInStore, parseTalentIntake, resolveRoleCategory } from "@/lib/phase-f";
import { adminRemoveJobPostInStore, closeJobPostInStore, reopenJobPostInStore } from "@/lib/close-controls";
import { canChat, isJobCustomer, isJobPro } from "@/lib/policy";
import { computeSplit, maskContacts, milestoneShare, money, normalizeWebsite, nowIso, roundCoord, slugify, uid, GAINESVILLE_CENTER } from "@/lib/utils";
import { deleteResumeFile, uploadEvidence, uploadResume, validateEvidenceFile, validateResumeFile } from "@/lib/storage";
import { config, mergeTalentCategories, resolveRiskLevelForPost } from "@/lib/config";
import { chargeToEscrow, createConnectAccount, createConnectAccountLink, getStripe, refundPaymentIntent, resolvePayoutDestination, runBackgroundCheck, sendSms, stripeKeyKind, transferToPro } from "@/lib/adapters";
import type { User } from "@/lib/types";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const n = (fd: FormData, k: string) => Number(fd.get(k) ?? 0);
async function me(): Promise<User> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  return u;
}
function completionCode(): string { return String(Math.floor(100000 + Math.random() * 900000)); }
// Persist the adapter cache after an action mutates db() state. With the
// Prisma adapter this writes through to Postgres; with the in-memory demo
// adapter it is a no-op. A flush failure throws, so in production the action
// fails loudly instead of pretending a write landed. (Auth actions below
// don't call this directly: issueSession/revokeSession in lib/auth.ts flush
// after issuing/revoking, which covers login, logout, registration and
// password change.)
async function persist(): Promise<void> { await adapter.flush(); }
// Placeholder storage keys / payout ids for uploads and accounts that have
// no live backend object yet. Demo-flavoured only while DEMO_MODE is on.
const storageScheme = () => (config.demoMode ? "demo" : "pending");

// ─── Auth (real: scrypt password check + JWT session, lib/auth.ts) ───────────
export async function loginAction(fd: FormData) {
  // Login reads the store directly — make sure a failed boot-time hydrate
  // has been retried before trusting it (see PrismaDataAdapter.ensureReady).
  await adapter.ensureReady();
  const user = findUserByEmail(s(fd, "email"));
  if (!user || !verifyPassword(s(fd, "password"), user.passwordHash)) redirect("/login?error=1");
  // One-click demo accounts exist only while DEMO_MODE is on.
  if (user.email.endsWith("@localent.demo") && !config.demoMode) redirect("/login?error=demooff");
  await issueSession(user);
  redirect(user.role === "ADMIN" ? "/admin" : user.role === "PRO" ? "/dashboard/pro" : user.role === "TALENT" ? "/dashboard/talent" : "/dashboard/customer");
}
export async function logoutAction() {
  const raw = (await cookies()).get(REFRESH_COOKIE)?.value;
  await revokeSession(raw);
  redirect("/");
}
export async function changePasswordAction(fd: FormData) {
  const user = await me();
  const back = s(fd, "back") || (user.role === "PRO" ? "/dashboard/pro/profile" : user.role === "TALENT" ? "/dashboard/talent/profile" : "/dashboard/customer/settings");
  if (!verifyPassword(s(fd, "currentPassword"), user.passwordHash)) redirect(`${back}?pw=error`);
  const next = s(fd, "newPassword");
  if (next.length < 8) redirect(`${back}?pw=weak`);
  user.passwordHash = hashPassword(next);
  await revokeAllSessions(user.id); // every other session dies; this device re-signs below
  await issueSession(user);
  redirect(`${back}?pw=saved`);
}
export async function registerCustomerAction(fd: FormData) {
  await adapter.ensureReady(); // duplicate-email check reads the store
  const email = s(fd, "email");
  if (findUserByEmail(email)) redirect("/register/customer?error=exists");
  if (s(fd, "password").length < 8) redirect("/register/customer?error=weak");
  const user: User = { id: uid("u-cust"), email, passwordHash: hashPassword(s(fd, "password")), role: "CUSTOMER", name: s(fd, "name"), phoneNumber: s(fd, "phone") || null, phoneVerified: false, createdAt: nowIso() };
  db().users.push(user);
  await issueSession(user);
  redirect("/dashboard/customer");
}
export async function registerProAction(fd: FormData) {
  await adapter.ensureReady(); // duplicate-email check reads the store
  const email = s(fd, "email");
  if (findUserByEmail(email)) redirect("/register/pro?error=exists");
  if (s(fd, "password").length < 8) redirect("/register/pro?error=weak");
  const user: User = { id: uid("u-pro"), email, passwordHash: hashPassword(s(fd, "password")), role: "PRO", name: s(fd, "name"), phoneNumber: s(fd, "phone") || null, phoneVerified: false, createdAt: nowIso() };
  db().users.push(user);
  const business = s(fd, "business");
  let slug = slugify(business); let i = 2;
  while (db().companyProfiles.some((p) => p.slug === slug)) slug = `${slugify(business)}-${i++}`;
  db().companyProfiles.push({
    id: uid("cp"), userId: user.id, businessName: business, slug, website: normalizeWebsite(s(fd, "website")), skillsArray: [s(fd, "category") || "handyman"],
    bio: s(fd, "bio") || null, portfolioUrls: [], isVerified: false, verificationTier: "NONE",
    backgroundCheckStatus: null, licenceNumber: null, licenceTrade: null, licenceState: null,
    serviceRadiusMiles: 25, locationLat: 29.6516, locationLng: -82.3248, locationLabel: config.metro,
    responseTimeHours: 4, yearsInBusiness: 1, createdAt: nowIso(),
  });
  db().proPayoutAccounts.push({ id: uid("po"), userId: user.id, stripeAccountId: config.demoMode ? `acct_demo_${user.id}` : `acct_pending_${user.id}`, onboardingStatus: "NOT_STARTED", kycStatus: "NOT_STARTED", payoutsEnabled: false, createdAt: nowIso() });
  await issueSession(user);
  redirect("/dashboard/pro");
}

// ─── Talent accounts (Phase A) ───────────────────────────────────────────────
// Individual talent (not a business): profile + resume. Job-agnostic — the
// same shape serves a software developer, a data analyst, a mechanical
// engineer or a handyman. Applying to JOB/CONTRACT posts is Phase B
// (submitApplicationAction below).
export async function registerTalentAction(fd: FormData) {
  await adapter.ensureReady(); // duplicate-email check reads the store
  const email = s(fd, "email");
  // Preserve the intake source (?source=tech-priority / freelance-founding)
  // across an error redirect so the re-rendered page keeps both its banner
  // and its switcher highlight. Presentation only — no auth/storage change.
  const sourceSuffix = s(fd, "source") ? `&source=${encodeURIComponent(s(fd, "source"))}` : "";
  if (findUserByEmail(email)) redirect(`/register/talent?error=exists${sourceSuffix}`);
  if (s(fd, "password").length < 8) redirect(`/register/talent?error=weak${sourceSuffix}`);
  const user: User = { id: uid("u-talent"), email, passwordHash: hashPassword(s(fd, "password")), role: "TALENT", name: s(fd, "name"), phoneNumber: s(fd, "phone") || null, phoneVerified: false, createdAt: nowIso() };
  db().users.push(user);
  // Phase F: type your roles, don't tick boxes — "What do you do?"
  // (primary role) + "Roles you're looking into" (up to 4, typeahead) +
  // free-text skills land in the existing categories + skills arrays.
  // Legacy checkbox / custom-role fields still parse if sent.
  const intake = parseTalentIntake({
    primaryRole: s(fd, "primaryRole"),
    lookingInto: s(fd, "lookingInto"),
    checkedCategories: fd.getAll("categories").map(String),
    customCategories: s(fd, "customCategories"),
    skills: s(fd, "skills"),
  });
  const categories = intake.categories;
  const skills = intake.skills;
  db().talentProfiles.push({
    id: uid("tp"), userId: user.id, headline: s(fd, "headline") || null, bio: s(fd, "bio") || null,
    skillsArray: skills, categories: categories.length ? categories : ["software-developer"],
    yearsExperience: Math.max(0, n(fd, "years") || 0), availability: "AVAILABLE",
    serviceRadiusMiles: 25, locationLat: GAINESVILLE_CENTER.lat, locationLng: GAINESVILLE_CENTER.lng,
    locationLabel: config.metro, resumeStorageKey: null, resumeFileName: null, resumeUploadedAt: null, createdAt: nowIso(),
  });
  // Talents receive escrow releases exactly like pros, so they need a
  // payout account row from day one — without one the release path has no
  // destination at all (observed live 2026-11-29: a talent worker's
  // CONTRACT release failed with Stripe "No such destination" because no
  // payout row existed and the fallback was an `acct_pending_` placeholder).
  db().proPayoutAccounts.push({ id: uid("po"), userId: user.id, stripeAccountId: config.demoMode ? `acct_demo_${user.id}` : `acct_pending_${user.id}`, onboardingStatus: "NOT_STARTED", kycStatus: "NOT_STARTED", payoutsEnabled: false, createdAt: nowIso() });
  await issueSession(user);
  redirect("/dashboard/talent");
}
export async function updateTalentProfileAction(fd: FormData) {
  const user = await me();
  const p = talentProfileByUserId(user.id);
  if (!p || user.role !== "TALENT") redirect("/dashboard/talent");
  p.headline = s(fd, "headline") || null;
  p.bio = s(fd, "bio") || null;
  // Phase F: same typed intake as registration (primary role + up to 4
  // "looking into" roles + free-text skills) — one parser, both forms.
  const intake = parseTalentIntake({
    primaryRole: s(fd, "primaryRole"),
    lookingInto: s(fd, "lookingInto"),
    checkedCategories: fd.getAll("categories").map(String),
    customCategories: s(fd, "customCategories"),
    skills: s(fd, "skills"),
  });
  p.skillsArray = intake.skills;
  if (intake.categories.length) p.categories = intake.categories;
  p.yearsExperience = Math.max(0, n(fd, "years") || 0);
  // Phase D: talent-set availability — the employer search defaults to
  // AVAILABLE only, so this is the switch that takes a profile in or out
  // of default search results.
  const availability = parseAvailability(s(fd, "availability"));
  if (availability) p.availability = availability;
  const radius = n(fd, "radius");
  if ([15, 25, 50].includes(radius)) p.serviceRadiusMiles = radius;
  await persist();
  redirect("/dashboard/talent/profile?saved=1");
}
export async function uploadResumeAction(fd: FormData) {
  const user = await me();
  const p = talentProfileByUserId(user.id);
  if (!p || user.role !== "TALENT") redirect("/dashboard/talent");
  const file = fd.get("resume");
  if (!(file instanceof File) || file.size === 0) redirect("/dashboard/talent/profile?resume=empty");
  const invalid = validateResumeFile(file);
  if (invalid) redirect("/dashboard/talent/profile?resume=invalid");
  let uploaded;
  try {
    uploaded = await uploadResume(user.id, file);
  } catch (e) {
    // A failed upload must never half-update the profile: the old resume
    // stays in place and the page says so.
    console.error("[localent] uploadResume failed", e);
    redirect("/dashboard/talent/profile?resume=failed");
  }
  const oldKey = p.resumeStorageKey;
  p.resumeStorageKey = uploaded.storageKey;
  p.resumeFileName = file.name;
  p.resumeUploadedAt = nowIso();
  await persist();
  if (oldKey && oldKey !== uploaded.storageKey) await deleteResumeFile(oldKey);
  redirect("/dashboard/talent/profile?resume=saved");
}
export async function deleteResumeAction() {
  const user = await me();
  const p = talentProfileByUserId(user.id);
  if (!p || user.role !== "TALENT") redirect("/dashboard/talent");
  const oldKey = p.resumeStorageKey;
  p.resumeStorageKey = null; p.resumeFileName = null; p.resumeUploadedAt = null;
  await persist();
  if (oldKey) await deleteResumeFile(oldKey);
  redirect("/dashboard/talent/profile?resume=removed");
}

// ─── Directory claims (Phase A) ──────────────────────────────────────────────
// A directory listing is a public listing, not a member. Its owner claims
// it here; an admin reviews the claim, and on approval the listing is
// linked to the requester — who then completes pro registration and the
// existing verification pipeline to turn it into a live storefront.
export async function submitDirectoryClaimAction(fd: FormData) {
  const user = await me();
  const listing = directoryListingById(s(fd, "listingId"));
  if (!listing || listing.claimed) redirect("/directory");
  if (db().directoryClaims.some((c) => c.listingId === listing.id && c.userId === user.id && c.status === "PENDING")) {
    redirect("/directory?claim=already");
  }
  db().directoryClaims.push({ id: uid("dc"), listingId: listing.id, userId: user.id, note: s(fd, "note") || null, status: "PENDING", createdAt: nowIso(), reviewedAt: null, reviewedByAdminId: null });
  listing.claimStatus = "PENDING";
  for (const admin of db().users.filter((u) => u.role === "ADMIN")) {
    notify(admin.id, "SYSTEM", `${user.name} asked to claim the directory listing “${listing.businessName}” (${listing.category}).`, null);
  }
  await persist();
  redirect("/directory?claim=submitted");
}
export async function adminReviewClaimAction(fd: FormData) {
  const admin = await me();
  if (admin.role !== "ADMIN") redirect("/login");
  const claim = db().directoryClaims.find((c) => c.id === s(fd, "claimId"));
  const listing = claim ? directoryListingById(claim.listingId) : undefined;
  if (!claim || !listing || claim.status !== "PENDING") redirect("/admin/claims");
  const approve = s(fd, "decision") === "approve";
  claim.status = approve ? "APPROVED" : "REJECTED";
  claim.reviewedAt = nowIso();
  claim.reviewedByAdminId = admin.id;
  if (approve) {
    listing.claimed = true;
    listing.claimStatus = "CLAIMED";
    listing.claimedByUserId = claim.userId;
    listing.claimedAt = nowIso();
    audit(admin, "APPROVE_DIRECTORY_CLAIM", "DIRECTORY_LISTING", listing.id, `Listing claimed by ${claim.userId}. Owner completes pro registration/verification next.`);
    notify(claim.userId, "SYSTEM", `Good news — “${listing.businessName}” is now claimed by you on Localent. Complete your pro profile and verification to turn it into a live storefront.`, null);
  } else {
    // Back to unclaimed unless another claim is still pending review.
    listing.claimStatus = db().directoryClaims.some((c) => c.listingId === listing.id && c.status === "PENDING") ? "PENDING" : "UNCLAIMED";
    audit(admin, "REJECT_DIRECTORY_CLAIM", "DIRECTORY_LISTING", listing.id, s(fd, "note") || "Claim did not pass review.");
    notify(claim.userId, "SYSTEM", `Your claim for “${listing.businessName}” was not approved. Contact the Localent team if you think this is a mistake.`, null);
  }
  await persist();
  redirect("/admin/claims");
}

// ─── Jobs & matching ─────────────────────────────────────────────────────────
// Phase F: three separate posting forms (gig / brief / job) all submit
// here with a hidden type. The per-type rules (categories, budget vs
// salary, contract terms only on Freelance) are enforced in
// createJobPostInStore (lib/phase-f.ts) — this action only maps the form
// fields, notifies the matched workers, and redirects.
export async function postJobAction(fd: FormData) {
  const user = await me();
  if (user.role !== "CUSTOMER") redirect("/login");
  const type = parseJobType(s(fd, "type"));
  // The Tech job form's role field is a typeahead: it posts a role LABEL
  // ("Software Developer"), not a slug. Resolve it server-side — an
  // unknown role is rejected, never stored as a free-form category.
  let category = s(fd, "category");
  if (type === "JOB") {
    const resolved = resolveRoleCategory(category, "tech");
    if (!resolved) redirect("/dashboard/customer/jobs/new/tech?error=invalid");
    category = resolved;
  }
  const numOrNull = (k: string): number | null => {
    const raw = s(fd, k);
    if (!raw) return null;
    const v = Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const created = createJobPostInStore(db(), user, {
    type,
    title: s(fd, "title"),
    category,
    description: s(fd, "description"),
    budgetMinDollars: numOrNull("budgetMin"),
    budgetMaxDollars: numOrNull("budgetMax"),
    salaryMinDollars: numOrNull("salaryMin"),
    salaryMaxDollars: numOrNull("salaryMax"),
    riskLevelChoice: s(fd, "riskLevel") || null,
    locationLabel: s(fd, "locationLabel") || null,
    preferredDate: s(fd, "preferredDate") || null,
    streetAddress: s(fd, "streetAddress"),
    unit: s(fd, "unit") || null,
    zip: s(fd, "zip"),
    accessNotes: s(fd, "accessNotes") || null,
    contractTermsRaw:
      type === "CONTRACT"
        ? {
            durationWeeks: s(fd, "durationWeeks") || null,
            rateType: s(fd, "rateType") || null,
            rateAmountDollars: s(fd, "rateAmountDollars") || null,
            startDate: s(fd, "startDate") || null,
            renewal: fd.get("renewal") ? "on" : null,
          }
        : null,
    employmentType: s(fd, "employmentType") || null,
    workMode: s(fd, "workMode") || null,
    minExperienceYears: numOrNull("minExperienceYears"),
    skills: s(fd, "skills"),
  });
  if (!created.ok) {
    // Terms errors return to the brief form with its own message; every
    // other validation error returns to the form that was submitted.
    const back =
      type === "CONTRACT"
        ? "/dashboard/customer/jobs/new/freelance?error=terms"
        : type === "JOB"
          ? "/dashboard/customer/jobs/new/tech?error=invalid"
          : "/dashboard/customer/jobs/new?error=invalid";
    redirect(back);
  }
  const job = created.job;
  const jobId = job.id;
  // Blueprint 4.1 steps 2–3: match and alert nearby workers (SMS adapter is env-gated).
  // GIG/CONTRACT posts go to verified pros; JOB/CONTRACT posts go to talent.
  if (type !== "JOB") {
    for (const m of matchProsForJob(job)) {
      notify(m.profile.userId, "NEW_LEAD", `New ${job.category} lead near ${job.locationLabel}: ${job.title}`, jobId);
      const pro = db().users.find((u) => u.id === m.profile.userId);
      if (pro?.phoneNumber) await sendSms(pro.phoneNumber, `Localent: new ${job.category} lead — ${job.title}`);
    }
  }
  if (type !== "GIG") {
    for (const m of matchTalentForJob(job)) {
      notify(m.profile.userId, "NEW_LEAD", `New ${JOB_TYPE_LABELS[type]} near ${job.locationLabel}: ${job.title}`, jobId);
    }
  }
  // Phase C: SIMPLE gigs are open to anyone, so matched talent are
  // alerted too — they can take the gig in one click. LICENSED gigs
  // stay pro-only (pros were already alerted above).
  if (type === "GIG" && job.riskLevel === "SIMPLE") {
    for (const m of matchTalentForJob(job)) {
      notify(m.profile.userId, "NEW_LEAD", `New open gig near ${job.locationLabel}: ${job.title} — anyone can take it`, jobId);
    }
  }
  await persist();
  redirect(`/dashboard/customer/jobs/${jobId}`);
}

// ─── External Tech listings (Phase F, admin-curated) ─────────────────────────
// A real vacancy at a real company, added by hand — no scraping, no
// bought feeds, no invented listings. Apply redirects to the company's
// own opening; there is never an in-app application, escrow, or pay page.
export async function postExternalListingAction(fd: FormData) {
  const admin = await me();
  if (admin.role !== "ADMIN") redirect("/login");
  const numOrNull = (k: string): number | null => {
    const raw = s(fd, k);
    if (!raw) return null;
    const v = Number(raw);
    return Number.isFinite(v) ? v : null;
  };
  const created = createExternalListingInStore(db(), admin, {
    company: s(fd, "company"),
    title: s(fd, "title"),
    category: s(fd, "category"),
    description: s(fd, "description"),
    locationLabel: s(fd, "locationLabel"),
    salaryMinDollars: numOrNull("salaryMin"),
    salaryMaxDollars: numOrNull("salaryMax"),
    externalApplyUrl: s(fd, "externalApplyUrl"),
    source: s(fd, "source") || null,
    employmentType: s(fd, "employmentType") || null,
    workMode: s(fd, "workMode") || null,
    minExperienceYears: numOrNull("minExperienceYears"),
    skills: s(fd, "skills"),
  });
  if (!created.ok) redirect(`/admin/jobs?external=${encodeURIComponent(created.error)}`);
  await persist();
  redirect(`/jobs/${created.job.id}?v=tech`);
}

// ─── Close controls (poster close + reopen, admin remove) ────────────────────
// No hard delete anywhere in the app: closing/removing sets status CLOSED
// (lib/close-controls.ts). The guards live in the store functions so the
// unit suite can exercise them; the actions below only map the caller and
// the redirect. A non-owner close/reopen never lands on the job page
// (the owner-only page 404s for them) — it goes back to their dashboard.
export async function closeJobAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job) redirect("/dashboard/customer");
  const res = closeJobPostInStore(db(), job, user);
  if (!res.ok) {
    redirect(res.error === "not-owner" ? "/dashboard/customer" : `/dashboard/customer/jobs/${job.id}?error=${res.error}`);
  }
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}?closed=1`);
}

export async function reopenJobAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job) redirect("/dashboard/customer");
  const res = reopenJobPostInStore(db(), job, user);
  if (!res.ok) {
    redirect(res.error === "not-owner" ? "/dashboard/customer" : `/dashboard/customer/jobs/${job.id}?error=${res.error}`);
  }
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}?reopened=1`);
}

export async function adminRemoveJobAction(fd: FormData) {
  const admin = await me();
  if (admin.role !== "ADMIN") redirect("/login");
  const job = findJob(s(fd, "jobId"));
  if (!job) redirect("/admin/jobs");
  const prevStatus = job.status;
  const res = adminRemoveJobPostInStore(db(), job, admin);
  if (!res.ok) redirect(`/admin/jobs?error=${res.error}`);
  if (!res.alreadyClosed) {
    audit(admin, "REMOVE_JOB", "JOB_POST", job.id, `Removed “${job.title}” (was ${prevStatus}). Post closed; row kept for audit.`);
  }
  await persist();
  redirect("/admin/jobs?removed=1");
}

// ─── Bids ────────────────────────────────────────────────────────────────────
export async function submitBidAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || user.role !== "PRO" || !canBidOnJob(job)) redirect("/dashboard/pro/leads");
  // Trust-line gate: a LICENSED gig is verified-pro-only. Enforced here,
  // not just in the form — the badge says "Verified pros only".
  if (bidGateReason(job, profileByUserId(user.id)?.verificationTier)) redirect(`/dashboard/pro/jobs/${job.id}?error=verified`);
  const total = Math.round(n(fd, "totalDollars") * 100);
  if (total <= 0) redirect(`/dashboard/pro/leads?job=${job.id}&error=amount`);
  // Split is computed server-side from config rates — client numbers are ignored.
  const split = computeSplit(total, config.proCommissionBps, config.customerFeeBps);
  db().bids.push({
    id: uid("bid"), jobId: job.id, proId: user.id, totalAmountCents: total,
    proCommissionRateBps: config.proCommissionBps, proCommissionCents: split.proCommissionCents,
    customerFeeRateBps: config.customerFeeBps, customerFeeCents: split.customerFeeCents,
    netPayoutCents: split.netPayoutCents, proposalText: s(fd, "proposal"), status: "PENDING",
    expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(), createdAt: nowIso(),
  });
  notify(job.customerId, "NEW_BID", `${profileByUserId(user.id)?.businessName ?? user.name} bid ${money(total)} on “${job.title}”.`, job.id);
  await persist();
  redirect(`/dashboard/pro/jobs/${job.id}`);
}
export async function acceptBidAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  const bid = db().bids.find((b) => b.id === s(fd, "bidId"));
  if (!job || !bid || !isJobCustomer(user, job) || bid.status !== "PENDING" || job.status !== "OPEN") redirect("/dashboard/customer");
  // Single-accepted-bid invariant (partial unique index in production schema)
  // + 30/70 milestones, shared with the application-accept path (lib/phase-b.ts).
  acceptBidInStore(db(), job, bid);
  // Phase D: accepting a CONTRACT post creates the Contract (terms
  // snapshotted from the post, first-period value = accepted bid total).
  // GIG/JOB accepts return null here and change nothing.
  const contract = maybeCreateContract(db(), job, bid);
  if (contract) notify(bid.proId, "SYSTEM", `Your contract for “${job.title}” is now active. The first period is escrowed 30/70 like any other job.`, job.id);
  notify(bid.proId, "SYSTEM", `Your bid was accepted for “${job.title}”. Waiting on the customer to fund the deposit.`, job.id);
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}/pay`);
}

// ─── Applications (Phase B) ──────────────────────────────────────────────────
// Talent applies to JOB/CONTRACT posts; the employer shortlists and accepts.
// Accepting creates a real ACCEPTED Bid for the talent (lib/phase-b.ts) and
// the existing milestone/escrow flow runs unchanged from there. The resume
// is read from the talent's profile at view time — never copied into the
// application — so it stays current if the talent re-uploads.
export async function submitApplicationAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || user.role !== "TALENT") redirect("/jobs");
  const amountRaw = s(fd, "proposedDollars");
  const res = submitApplicationInStore(db(), job, user, {
    coverNote: s(fd, "coverNote"),
    proposedAmountCents: amountRaw ? Math.round(Number(amountRaw) * 100) : null,
  });
  if (!res.ok) redirect(`/jobs/${job.id}?apply=${res.error === "you have already applied to this post" ? "already" : "error"}`);
  notify(job.customerId, "NEW_BID", `${user.name} applied to “${job.title}”.`, job.id);
  await persist();
  redirect(`/jobs/${job.id}?applied=1`);
}
export async function shortlistApplicationAction(fd: FormData) {
  const user = await me();
  const app = findApplication(s(fd, "applicationId"));
  const job = app ? findJob(app.jobId) : undefined;
  if (!app || !job || !isJobCustomer(user, job)) redirect("/dashboard/customer");
  const res = setApplicationStatusInStore(db(), app, "SHORTLISTED");
  if (!res.ok) redirect(`/dashboard/customer/jobs/${job.id}?apps=error`);
  notify(app.talentId, "SYSTEM", `Good news — your application for “${job.title}” was shortlisted.`, job.id);
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}`);
}
export async function declineApplicationAction(fd: FormData) {
  const user = await me();
  const app = findApplication(s(fd, "applicationId"));
  const job = app ? findJob(app.jobId) : undefined;
  if (!app || !job || !isJobCustomer(user, job)) redirect("/dashboard/customer");
  const res = setApplicationStatusInStore(db(), app, "DECLINED");
  if (!res.ok) redirect(`/dashboard/customer/jobs/${job.id}?apps=error`);
  notify(app.talentId, "SYSTEM", `Your application for “${job.title}” was not selected this time.`, job.id);
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}`);
}
export async function acceptApplicationAction(fd: FormData) {
  const user = await me();
  const app = findApplication(s(fd, "applicationId"));
  const job = app ? findJob(app.jobId) : undefined;
  if (!app || !job || !isJobCustomer(user, job)) redirect("/dashboard/customer");
  const res = acceptApplicationInStore(db(), job, app);
  if (!res.ok) redirect(`/dashboard/customer/jobs/${job.id}?apps=error`);
  if (res.kind === "HIRED") {
    // Phase F: a hire, not an escrowed engagement — no contract, no
    // milestones, no pay page. Salary is agreed off-platform; the job
    // page shows who was hired, when, and the salary range.
    notify(app.talentId, "SYSTEM", `You were hired for “${job.title}”. The employer will reach out about salary and start date — pay is agreed directly, not through Localent escrow.`, job.id);
    await persist();
    redirect(`/jobs/${job.id}`);
  }
  // Phase D: accepting a CONTRACT application creates the Contract.
  const contract = maybeCreateContract(db(), job, res.bid);
  if (contract) notify(app.talentId, "SYSTEM", `Your contract for “${job.title}” is now active. The first period is escrowed 30/70 like any other job.`, job.id);
  notify(app.talentId, "SYSTEM", `Your application was accepted for “${job.title}”. Waiting on the employer to fund the deposit.`, job.id);
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}/pay`);
}

// ─── Invites to apply (Phase D) ──────────────────────────────────────────────
// An employer invites a talent to one of their OPEN JOB/CONTRACT posts.
// The talent accepts → a normal Application (cover note "Invited by the
// employer") → the normal shortlist/accept flow. Declining closes the
// invite and notifies the employer. No direct hire — the application
// paper trail stays intact.
export async function sendInvitationAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || user.role !== "CUSTOMER") redirect("/dashboard/customer");
  const res = sendInvitationInStore(db(), job, user, s(fd, "talentId"));
  if (!res.ok) redirect(`/talent/${s(fd, "talentProfileId")}?invite=error`);
  notify(s(fd, "talentId"), "SYSTEM", `${user.name} invited you to apply to “${job.title}”.`, job.id);
  await persist();
  redirect(`/talent/${s(fd, "talentProfileId")}?invite=sent`);
}
export async function respondInvitationAction(fd: FormData) {
  const user = await me();
  if (user.role !== "TALENT") redirect("/jobs");
  const invitation = findInvitation(s(fd, "invitationId"));
  if (!invitation) redirect("/dashboard/talent");
  const decision = s(fd, "decision") === "ACCEPTED" ? "ACCEPTED" : "DECLINED";
  const amountRaw = s(fd, "proposedDollars");
  const res = respondInvitationInStore(db(), invitation, user, decision, {
    proposedAmountCents: amountRaw ? Math.round(Number(amountRaw) * 100) : null,
    coverNote: s(fd, "coverNote"),
  });
  if (!res.ok) redirect("/dashboard/talent?invite=error");
  const job = findJob(invitation.jobId);
  if (job) {
    notify(
      invitation.employerId,
      "SYSTEM",
      decision === "ACCEPTED"
        ? `${user.name} accepted your invite and applied to “${job.title}”.`
        : `${user.name} declined your invite to “${job.title}”.`,
      job.id,
    );
  }
  await persist();
  redirect(decision === "ACCEPTED" ? `/jobs/${invitation.jobId}?applied=1` : "/dashboard/talent?invite=declined");
}

// ─── Contracts (Phase D) ─────────────────────────────────────────────────────
// Either party ends an ACTIVE contract early. The contract alone moves to
// TERMINATED — the job and any held escrow are untouched (settled via
// dispute or completion, as before), so ending early can never silently
// release or refund money.
export async function endContractAction(fd: FormData) {
  const user = await me();
  const contract = findContract(s(fd, "contractId"));
  if (!contract) redirect("/dashboard/customer");
  const res = endContractInStore(db(), contract, user);
  if (!res.ok) redirect(`/dashboard/customer/jobs/${contract.jobId}?contract=error`);
  const otherId = user.id === contract.employerId ? contract.workerId : contract.employerId;
  const job = findJob(contract.jobId);
  notify(otherId, "SYSTEM", `${user.name} ended the contract for “${job?.title ?? "your job"}” early. Held escrow is settled via dispute or completion, as before.`, contract.jobId);
  await persist();
  redirect(user.role === "PRO" ? `/dashboard/pro/jobs/${contract.jobId}` : user.role === "TALENT" ? `/jobs/${contract.jobId}` : `/dashboard/customer/jobs/${contract.jobId}`);
}

// ─── Open gigs (Phase C) ─────────────────────────────────────────────────────
// Instant-take: a talent takes a SIMPLE GIG at the budget midpoint. The
// employer pre-consented by posting it open; they are notified, can still
// cancel before funding M1, and escrow only starts when they fund M1.
// All gating (role, risk level, trust-ladder cap) lives in
// takeGigInStore (lib/phase-c.ts) — the form button mirrors it, the
// server enforces it.
export async function takeGigAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || user.role !== "TALENT") redirect("/jobs");
  const res = takeGigInStore(db(), job, user);
  if (!res.ok) {
    const code = res.error.includes("licensed work") ? "licensed"
      : res.error.includes("cap for new open takers") ? "cap"
      : res.error.includes("no longer open") ? "closed" : "error";
    redirect(`/jobs/${job.id}?take=${code}`);
  }
  notify(job.customerId, "NEW_BID", `${user.name} took your gig “${job.title}” for ${money(res.totalAmountCents)}. Fund the deposit when you're ready — escrow starts only then.`, job.id);
  notify(user.id, "SYSTEM", `You took “${job.title}” for ${money(res.totalAmountCents)}. The employer funds the deposit next; check in on site from the job page once it's funded.`, job.id);
  await persist();
  redirect(`/jobs/${job.id}?taken=1`);
}

// ─── Service packages (Phase B) ──────────────────────────────────────────────
// Pro-only in Phase B, simple predictable jobs only (allowlist in
// lib/config.ts). "Book now" creates a GIG job + auto-ACCEPTED bid at the
// fixed price (lib/phase-b.ts); the normal escrow flow runs unchanged.
export async function createPackageAction(fd: FormData) {
  const user = await me();
  if (user.role !== "PRO") redirect("/dashboard/pro");
  const res = createPackageInStore(db(), user, {
    category: s(fd, "category"), title: s(fd, "title"), description: s(fd, "description"),
    fixedPriceCents: Math.round(n(fd, "fixedPriceDollars") * 100),
  });
  if (!res.ok) redirect("/dashboard/pro/packages?error=invalid");
  await persist();
  redirect("/dashboard/pro/packages?created=1");
}
export async function updatePackageAction(fd: FormData) {
  const user = await me();
  const pkg = findPackage(s(fd, "packageId"));
  if (!pkg || pkg.ownerId !== user.id || user.role !== "PRO") redirect("/dashboard/pro/packages");
  if (s(fd, "action") === "deactivate") {
    pkg.active = false;
  } else if (s(fd, "action") === "activate") {
    if (!validatePackageInput({ category: pkg.category, title: pkg.title, description: pkg.description, fixedPriceCents: pkg.fixedPriceCents })) pkg.active = true;
  } else {
    const invalid = validatePackageInput({
      category: s(fd, "category") || pkg.category, title: s(fd, "title"), description: s(fd, "description"),
      fixedPriceCents: Math.round(n(fd, "fixedPriceDollars") * 100),
    });
    if (invalid) redirect("/dashboard/pro/packages?error=invalid");
    pkg.category = s(fd, "category") || pkg.category;
    pkg.title = s(fd, "title").trim();
    pkg.description = s(fd, "description").trim();
    pkg.fixedPriceCents = Math.round(n(fd, "fixedPriceDollars") * 100);
  }
  await persist();
  redirect("/dashboard/pro/packages?saved=1");
}
export async function bookPackageAction(fd: FormData) {
  const user = await me();
  const pkg = findPackage(s(fd, "packageId"));
  if (!pkg || user.role !== "CUSTOMER") redirect("/packages");
  const res = bookPackageInStore(db(), pkg, user, {
    streetAddress: s(fd, "streetAddress"), unit: s(fd, "unit") || null, zip: s(fd, "zip"),
    accessNotes: s(fd, "accessNotes") || null, preferredDate: s(fd, "preferredDate") || null,
  });
  if (!res.ok) redirect(`/packages/${pkg.id}?book=error`);
  notify(pkg.ownerId, "SYSTEM", `Your package “${pkg.title}” was booked for “${res.job.title}”. Waiting on the customer to fund the deposit.`, res.job.id);
  await persist();
  redirect(`/dashboard/customer/jobs/${res.job.id}/pay`);
}

// ─── Escrow (simulated Stripe test checkout in demo mode) ────────────────────
export async function fundMilestoneAction(fd: FormData) {
  const user = await me();
  const ms = db().paymentMilestones.find((m) => m.id === s(fd, "milestoneId"));
  const job = ms ? findJob(ms.jobId) : undefined;
  const bid = ms ? db().bids.find((b) => b.id === ms.bidId) : undefined;
  if (!ms || !job || !bid) {
    // Lookup miss AFTER the freshness gate in me() (getSessionUser →
    // ensureReady re-hydrates stale instances): the milestone/job/bid is
    // genuinely not in the store. Fail LOUD on the pay page, whose red
    // banner states the milestone was not funded. The old behaviour —
    // a silent redirect to the dashboard — is how two real "Pay $147 into
    // escrow" clicks vanished in production with no PaymentIntent and no
    // error: the POST had landed on a pre-acceptance instance whose
    // frozen cache held no milestone row to find.
    const jobId = s(fd, "jobId") || ms?.jobId;
    redirect(jobId ? `/dashboard/customer/jobs/${jobId}/pay?error=payment` : "/dashboard/customer");
  }
  if (!isJobCustomer(user, job) || ms.status !== "UNFUNDED") redirect("/dashboard/customer");
  // Per-milestone fee/commission shares use milestoneShare(), not an
  // independent round() per milestone: M1 is the rounded proportional
  // share and M2 is the remainder (total − M1), so the two shares sum
  // exactly to the bid totals. Rounding both independently was off by a
  // cent on the $99 package ($1.49 + $3.47 = $4.96 against a $4.95 fee),
  // so the pay page showed parts that didn't add up to the stated total.
  const mss = milestonesForJob(job.id);
  const feeShare = milestoneShare(bid.customerFeeCents, mss, ms.seq);
  const commissionShare = milestoneShare(bid.proCommissionCents, mss, ms.seq);
  const charge = await chargeToEscrow(job.id, ms.amountCents + feeShare, { milestoneId: ms.id }).catch((e) => {
    console.error("[localent] chargeToEscrow failed", e);
    return null;
  });
  // Truth-in-funding: a created-but-unconfirmed PaymentIntent holds NO money
  // (it sits "Incomplete" in Stripe). The milestone may only become HELD when
  // Stripe actually confirmed the payment — in demo mode the simulation
  // reports "succeeded"; with a live Stripe key, anything short of a
  // confirmed "succeeded" leaves the milestone UNFUNDED and tells the
  // customer why (a live key never auto-confirms: live card collection via
  // Checkout/Elements is not yet enabled).
  if (!charge || (charge.mode === "live" && charge.status !== "succeeded")) {
    const reason = charge && stripeKeyKind() === "live" ? "livecard" : "payment";
    redirect(`/dashboard/customer/jobs/${job.id}/pay?error=${reason}`);
  }
  ms.status = "HELD"; ms.paymentIntentId = charge.paymentIntentId;
  db().payments.push({ id: uid("pay"), jobId: job.id, milestoneId: ms.id, paymentIntentId: charge.paymentIntentId, transferId: null, grossCents: ms.amountCents + feeShare, customerFeeCents: feeShare, commissionCents: commissionShare, netCents: ms.amountCents - commissionShare, status: "HELD", createdAt: nowIso() });
  if (ms.seq === 1 && !job.completionCodeHash) {
    // Completion code issued to the customer at funding. The sha256 hash is
    // ALWAYS stored and is the verification source of truth. The readable
    // code is kept on the job only in DEMO_MODE (shown on the customer's job
    // page); in production there is no plaintext column, so the code is
    // delivered to the customer in a persistent in-app notification instead,
    // which they can re-read on their dashboard at any time.
    const code = completionCode();
    job.completionCodeHash = sha256Hex(code);
    job.completionCode = config.demoMode ? code : null;
    if (!config.demoMode) {
      notify(job.customerId, "SYSTEM", `Your completion code for “${job.title}” is ${code}. Give it to your pro only when the work is fully done — it releases your escrow.`, job.id);
    }
  }
  notify(bid.proId, "SYSTEM", `Deposit funded and held in escrow for “${job.title}”. The exact address is now visible to you.`, job.id);
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}`);
}
// Releases ONE held milestone to the pro. Returns true when the milestone
// is RELEASED (or was not HELD to begin with — nothing owed), false when
// the Stripe transfer itself failed. Two crash-safety rules live here:
//  1. A Stripe failure (e.g. balance_insufficient while the platform's
//     charges are still clearing) is caught and logged, NEVER thrown —
//     an unhandled StripeInvalidRequestError used to 500 the whole
//     confirm-completion POST. The milestone stays HELD and the caller
//     decides how to surface the failure; the customer/admin can retry.
//  2. On success the RELEASED state is persisted IMMEDIATELY, before the
//     caller attempts the next milestone. Without this, a later
//     milestone's failed transfer would abort the action before any
//     flush, leaving an already-paid milestone reading HELD in the DB —
//     and a retry would transfer it a second time. The HELD-only guard
//     above only protects against double payment if the RELEASED state
//     actually reached the DB.
async function releaseMilestone(msId: string, actor: User): Promise<{ ok: true } | { ok: false; reason: "payout" | "transfer" }> {
  const ms = db().paymentMilestones.find((m) => m.id === msId);
  if (!ms || ms.status !== "HELD") return { ok: true };
  const job = findJob(ms.jobId)!;
  const bid = db().bids.find((b) => b.id === ms.bidId)!;
  const acct = db().proPayoutAccounts.find((a) => a.userId === bid.proId);
  // Never hand Stripe a placeholder destination: workers who never
  // finished payout onboarding carry `acct_pending_<userId>` (or no payout
  // row at all — talents registered before payout onboarding existed), and
  // stripe.transfers.create rejects those with resource_missing ("No such
  // destination") — observed live 2026-11-29 on a talent-worked CONTRACT
  // job. Refuse BEFORE any Stripe call so the caller can name the real
  // problem (worker hasn't connected payouts) instead of the generic
  // release error; nothing is transferred and the milestone stays HELD.
  const dest = resolvePayoutDestination(acct?.stripeAccountId, bid.proId, getStripe() !== null);
  if (!dest.ok) {
    console.error("[localent] release blocked: worker has no connected payout account", { jobId: job.id, milestoneId: ms.id, workerId: bid.proId });
    return { ok: false, reason: "payout" };
  }
  let t: Awaited<ReturnType<typeof transferToPro>>;
  try {
    // Transfer the ledger's net for this milestone: escrow minus the same
    // milestoneShare() commission the funding action ledgered, so the
    // transfer and the payments row can never disagree by a cent.
    const commissionShare = milestoneShare(bid.proCommissionCents, milestonesForJob(job.id), ms.seq);
    t = await transferToPro(dest.destination, ms.amountCents - commissionShare, { jobId: job.id, milestoneId: ms.id });
  } catch (e) {
    console.error("[localent] transferToPro failed", e);
    return { ok: false, reason: "transfer" };
  }
  ms.status = "RELEASED"; ms.transferId = t.transferId;
  const pay = db().payments.find((p) => p.milestoneId === ms.id);
  if (pay) { pay.status = "RELEASED"; pay.transferId = t.transferId; }
  notify(bid.proId, "PAYOUT", `${money(ms.amountCents)} escrow released for “${job.title}” (milestone ${ms.seq}). Net of commission is on its way to your bank.`, job.id);
  await persist();
  void actor;
  return { ok: true };
}
async function refundMilestone(msId: string) {
  const ms = db().paymentMilestones.find((m) => m.id === msId);
  if (!ms || ms.status !== "HELD") return;
  if (ms.paymentIntentId) await refundPaymentIntent(ms.paymentIntentId);
  ms.status = "REFUNDED";
  const pay = db().payments.find((p) => p.milestoneId === ms.id);
  if (pay) pay.status = "REFUNDED";
}

// ─── Scheduling ──────────────────────────────────────────────────────────────
export async function scheduleAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job) redirect("/dashboard/customer");
  const bid = acceptedBid(job.id);
  const existing = db().appointments.find((a) => a.jobId === job.id);
  const isReschedule = !!existing && s(fd, "mode") === "reschedule";
  if (!isJobCustomer(user, job) && !isJobPro(user, job)) redirect("/login");
  if (existing) {
    existing.scheduledDate = s(fd, "date"); existing.windowStart = s(fd, "windowStart"); existing.windowEnd = s(fd, "windowEnd");
    existing.status = isReschedule ? "RESCHEDULED" : "CONFIRMED";
  } else if (bid) {
    db().appointments.push({ id: uid("appt"), jobId: job.id, proId: bid.proId, scheduledDate: s(fd, "date"), windowStart: s(fd, "windowStart"), windowEnd: s(fd, "windowEnd"), status: user.role === "PRO" ? "PROPOSED" : "CONFIRMED", createdAt: nowIso() });
  }
  if (job.status === "ACCEPTED") job.status = "SCHEDULED";
  const other = user.id === job.customerId ? bid?.proId : job.customerId;
  if (other) notify(other, "APPOINTMENT", `Appointment ${isReschedule ? "rescheduled" : "set"} for “${job.title}”: ${s(fd, "date")}, ${s(fd, "windowStart")}–${s(fd, "windowEnd")}.`, job.id);
  await persist();
  redirect(user.role === "PRO" ? `/dashboard/pro/jobs/${job.id}` : user.role === "TALENT" ? `/jobs/${job.id}` : `/dashboard/customer/jobs/${job.id}/schedule`);
}

// ─── Chat (API-first; masking before funding — blueprint 4.3) ────────────────
export async function sendMessageAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || !canChat(user, job)) redirect("/login");
  const raw = s(fd, "text");
  if (!raw) redirect(s(fd, "back") || "/dashboard/customer");
  const funded = milestone1Funded(job.id);
  const { text, flagged } = funded ? { text: raw, flagged: false } : maskContacts(raw);
  db().chatMessages.push({ id: uid("msg"), jobId: job.id, senderId: user.id, messageText: text, flagged, timestamp: nowIso() });
  const bid = acceptedBid(job.id);
  const others = [job.customerId, bid?.proId].filter((x): x is string => !!x && x !== user.id);
  for (const o of others) notify(o, "MESSAGE", `New message on “${job.title}”.`, job.id);
  await persist();
  revalidatePath(`/dashboard/customer/jobs/${job.id}`);
  revalidatePath(`/dashboard/pro/jobs/${job.id}`);
  redirect(s(fd, "back") || `/dashboard/customer/jobs/${job.id}`);
}

// ─── On-site work: check-in, evidence, change orders, completion ─────────────
export async function checkInAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || !isJobPro(user, job)) redirect("/dashboard/pro");
  db().jobEvidence.push({ id: uid("ev"), jobId: job.id, uploadedBy: user.id, kind: "CHECKIN", storageKey: `${storageScheme()}://evidence/${job.id}/checkin-${Date.now()}`, createdAt: nowIso() });
  if (job.status === "SCHEDULED" || job.status === "ACCEPTED") job.status = "IN_PROGRESS";
  notify(job.customerId, "SYSTEM", `Your pro checked in on site for “${job.title}”.`, job.id);
  await persist();
  // ?done=checkedin so the page can confirm the check-in visibly — before
  // this the redirect carried no signal and the button just re-appeared,
  // so the worker could not tell whether the check-in had registered
  // (observed live 2026-11-29: two clicks, no confirmation anywhere).
  redirect(user.role === "TALENT" ? `/jobs/${job.id}?done=checkedin` : `/dashboard/pro/jobs/${job.id}?done=checkedin`);
}
export async function addEvidenceAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || !isJobPro(user, job)) redirect("/dashboard/pro");
  const kind = s(fd, "kind") === "AFTER_PHOTO" ? "AFTER_PHOTO" : "BEFORE_PHOTO";
  const back = user.role === "TALENT" ? `/jobs/${job.id}` : `/dashboard/pro/jobs/${job.id}`;
  // Real upload: the old form submitted jobId + kind only, so no photo was
  // ever stored — the row carried a fake storage key and the worker saw
  // nothing change. A photo file is now required; without one the action
  // says so instead of silently recording a fake row.
  const file = fd.get("photo");
  if (!(file instanceof File) || file.size === 0) redirect(`${back}?error=photo`);
  const invalid = validateEvidenceFile(file);
  if (invalid) redirect(`${back}?error=photo`);
  let uploaded;
  try {
    uploaded = await uploadEvidence(job.id, kind, file);
  } catch (e) {
    // A failed upload must never half-record evidence: no row is pushed
    // and the page says the save failed.
    console.error("[localent] uploadEvidence failed", e);
    redirect(`${back}?error=photofailed`);
  }
  db().jobEvidence.push({ id: uid("ev"), jobId: job.id, uploadedBy: user.id, kind, storageKey: uploaded.storageKey, createdAt: nowIso() });
  await persist();
  redirect(`${back}?done=photo`);
}
export async function proposeChangeOrderAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || !isJobPro(user, job)) redirect("/dashboard/pro");
  db().changeOrders.push({ id: uid("co"), jobId: job.id, proId: user.id, description: s(fd, "description"), deltaAmountCents: Math.round(n(fd, "deltaDollars") * 100), status: "PROPOSED", approvedAt: null, createdAt: nowIso() });
  notify(job.customerId, "SYSTEM", `Change order proposed on “${job.title}”: ${money(Math.round(n(fd, "deltaDollars") * 100))}. Your approval is needed before extra work starts.`, job.id);
  await persist();
  redirect(user.role === "TALENT" ? `/jobs/${job.id}` : `/dashboard/pro/jobs/${job.id}`);
}
export async function decideChangeOrderAction(fd: FormData) {
  const user = await me();
  const co = db().changeOrders.find((c) => c.id === s(fd, "changeOrderId"));
  const job = co ? findJob(co.jobId) : undefined;
  if (!co || !job || !isJobCustomer(user, job) || co.status !== "PROPOSED") redirect("/dashboard/customer");
  const approve = s(fd, "decision") === "approve";
  co.status = approve ? "APPROVED" : "REJECTED";
  co.approvedAt = approve ? nowIso() : null;
  if (approve) {
    // Approved deltas adjust the FINAL milestone; a positive delta must be funded before extra work.
    const ms = milestonesForJob(job.id).find((m) => m.seq === 2);
    if (ms && ms.status === "UNFUNDED") ms.amountCents = Math.max(0, ms.amountCents + co.deltaAmountCents);
    else if (ms && ms.status === "HELD") ms.amountCents = Math.max(0, ms.amountCents + co.deltaAmountCents);
    notify(co.proId, "SYSTEM", `Change order approved on “${job.title}” (${money(co.deltaAmountCents)} added to the balance milestone).`, job.id);
  } else {
    notify(co.proId, "SYSTEM", `Change order declined on “${job.title}”.`, job.id);
  }
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}`);
}
export async function requestCompletionAction(fd: FormData) {
  const user = await me();
  // Fresh read FIRST, before fetching the job: forceRefresh() replaces the
  // adapter's cache wholesale, so any row fetched before it becomes an
  // orphan — mutating it afterwards silently loses the write. That is
  // exactly what happened here (observed live 2026-11-29): the code was
  // accepted, the photos were present, both milestones were HELD, the
  // completion notification landed — and the customer never got a Confirm
  // button, because `job.completionRequestedAt = nowIso()` was set on the
  // pre-refresh object and the flush diff never saw it. The refresh must
  // run while no mutations have happened yet in this request (it is skipped
  // while the cache is dirty), and every read/mutation below uses the
  // post-refresh cache.
  // The photos may have been recorded by another serverless instance
  // seconds ago, and a warm instance's snapshot can predate them (3s TTL)
  // — without this the evidence gate falsely rejects a ready job with
  // ?error=evidence (observed live 2026-11-29).
  await adapter.forceRefresh?.();
  const job = findJob(s(fd, "jobId"));
  if (!job || !isJobPro(user, job)) redirect("/dashboard/pro");
  const providedCode = s(fd, "code");
  const codeOk =
    (!!job.completionCodeHash && sha256Hex(providedCode) === job.completionCodeHash) ||
    (config.demoMode && !!job.completionCode && providedCode === job.completionCode);
  if (!codeOk) redirect(user.role === "TALENT" ? `/jobs/${job.id}?error=code` : `/dashboard/pro/jobs/${job.id}?error=code`);
  const ev = db().jobEvidence.filter((e) => e.jobId === job.id);
  if (!ev.some((e) => e.kind === "BEFORE_PHOTO") || !ev.some((e) => e.kind === "AFTER_PHOTO"))
    redirect(user.role === "TALENT" ? `/jobs/${job.id}?error=evidence` : `/dashboard/pro/jobs/${job.id}?error=evidence`);
  job.completionRequestedAt = nowIso();
  notify(job.customerId, "SYSTEM", `Your pro reports “${job.title}” complete and entered your confirmation code. Confirm to release the balance — it auto-releases after ${config.autoReleaseHours}h if you do nothing and raise no dispute.`, job.id);
  await persist();
  redirect(user.role === "TALENT" ? `/jobs/${job.id}?done=requested` : `/dashboard/pro/jobs/${job.id}?done=requested`);
}
export async function confirmCompletionAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job) {
    // Same silent-miss pattern as fundMilestoneAction: confirming
    // completion releases escrow, so a lookup miss after the freshness
    // gate must be loud (the job page renders the ?error=confirm banner),
    // never a silent bounce to the dashboard.
    redirect(`/dashboard/customer/jobs/${s(fd, "jobId")}?error=confirm`);
  }
  if (!isJobCustomer(user, job)) redirect("/dashboard/customer");
  const ms2 = milestonesForJob(job.id).find((m) => m.seq === 2);
  if (ms2 && ms2.status === "UNFUNDED") redirect(`/dashboard/customer/jobs/${job.id}/pay?next=complete`);
  // Release each milestone; releaseMilestone persists every success
  // immediately and reports Stripe failures instead of throwing. If any
  // milestone is still HELD afterwards, the job is NOT completed —
  // completion stays requested, the job page shows the truthful
  // per-milestone state under the error banner, and the customer can
  // retry (already-RELEASED milestones are skipped). A "payout" failure
  // means the worker never connected a payout account — the banner names
  // that instead of the generic release error, so the customer knows
  // exactly what to ask the worker to do.
  let allReleased = true;
  let payoutBlocked = false;
  for (const ms of milestonesForJob(job.id)) {
    const r = await releaseMilestone(ms.id, user);
    if (!r.ok) { allReleased = false; if (r.reason === "payout") payoutBlocked = true; }
  }
  if (!allReleased) {
    await persist();
    redirect(`/dashboard/customer/jobs/${job.id}?error=${payoutBlocked ? "payout" : "release"}`);
  }
  // Re-fetch before mutating: the release loop awaits Stripe + flushes, and
  // a cache refresh inside it would orphan the job object fetched at the top
  // — the same hazard that silently lost completionRequestedAt in
  // requestCompletionAction (observed live 2026-11-29). The flush inside
  // releaseMilestone skips refresh while the cache is dirty, so this is
  // belt-and-braces rather than load-bearing — but the cost of a lost
  // COMPLETED is a stuck job plus stuck escrow, so re-read from the live
  // cache. (The ?? job fallback only covers the row vanishing mid-action,
  // in which case the write below behaves exactly as before.)
  const liveJob = findJob(job.id) ?? job;
  liveJob.status = "COMPLETED";
  const appt = db().appointments.find((a) => a.jobId === liveJob.id);
  if (appt) appt.status = "DONE";
  // Phase D: a completed CONTRACT job completes its contract with it, so
  // the review flow runs on a COMPLETED contract.
  completeContractForJob(db(), liveJob);
  await persist();
  redirect(`/dashboard/customer/jobs/${job.id}/review`);
}

// ─── Disputes & reviews & reports ────────────────────────────────────────────
export async function openDisputeAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  if (!job || !(isJobCustomer(user, job) || isJobPro(user, job))) redirect("/login");
  job.status = "DISPUTED";
  db().disputes.push({ id: uid("disp"), jobId: job.id, openedBy: user.id, reason: s(fd, "reason"), status: "OPEN", resolution: null, createdAt: nowIso(), resolvedAt: null });
  await persist();
  redirect(user.role === "PRO" ? `/dashboard/pro/jobs/${job.id}` : user.role === "TALENT" ? `/jobs/${job.id}` : `/dashboard/customer/jobs/${job.id}`);
}
export async function submitReviewAction(fd: FormData) {
  const user = await me();
  const job = findJob(s(fd, "jobId"));
  const bid = job ? acceptedBid(job.id) : undefined;
  if (!job || !bid || !isJobCustomer(user, job) || job.status !== "COMPLETED") redirect("/dashboard/customer");
  if (db().reviews.some((r) => r.jobId === job.id && r.proId === bid.proId && r.customerId === user.id))
    redirect(`/dashboard/customer/jobs/${job.id}`);
  db().reviews.push({ id: uid("rev"), jobId: job.id, customerId: user.id, proId: bid.proId, ratingValue: Math.min(5, Math.max(1, n(fd, "rating") || 5)), reviewText: s(fd, "text"), createdAt: nowIso() });
  await persist();
  const slug = profileByUserId(bid.proId)?.slug;
  redirect(slug ? `/pros/${slug}` : `/dashboard/customer/jobs/${job.id}`);
}
export async function reportProfileAction(fd: FormData) {
  const user = await me();
  db().reports.push({ id: uid("rep"), reporterId: user.id, targetType: "USER", targetId: s(fd, "targetId"), reason: s(fd, "reason"), status: "OPEN", createdAt: nowIso() });
  await persist();
  redirect(`/pros/${s(fd, "slug")}?reported=1`);
}

// ─── Pro profile / availability / wallet / verification ──────────────────────
export async function updateProfileAction(fd: FormData) {
  const user = await me();
  const p = profileByUserId(user.id);
  if (!p) redirect("/dashboard/pro");
  p.businessName = s(fd, "businessName") || p.businessName;
  p.bio = s(fd, "bio") || p.bio;
  // Fixes round: website is optional and clearing is allowed — a blank
  // field removes the link from the storefront and cards.
  p.website = normalizeWebsite(s(fd, "website"));
  p.skillsArray = fd.getAll("skills").map(String).filter(Boolean);
  p.serviceRadiusMiles = n(fd, "radius") || p.serviceRadiusMiles;
  p.responseTimeHours = n(fd, "responseTime") || p.responseTimeHours;
  if (s(fd, "portfolioLabel")) p.portfolioUrls = [...p.portfolioUrls, `${storageScheme()}://portfolio/${slugify(s(fd, "portfolioLabel"))}`].slice(0, 8);
  await persist();
  redirect("/dashboard/pro/profile?saved=1");
}
export async function updateAvailabilityAction(fd: FormData) {
  const user = await me();
  db().proAvailability = db().proAvailability.filter((a) => a.proId !== user.id);
  for (let d = 0; d <= 6; d++) {
    if (fd.get(`day-${d}`)) db().proAvailability.push({ id: uid("av"), proId: user.id, weekday: d, startTime: s(fd, `start-${d}`) || "08:00", endTime: s(fd, `end-${d}`) || "17:00" });
  }
  await persist();
  redirect("/dashboard/pro/availability?saved=1");
}
export async function submitVerificationAction(fd: FormData) {
  const user = await me();
  const p = profileByUserId(user.id);
  if (!p) redirect("/dashboard/pro");
  p.licenceNumber = s(fd, "licenceNumber"); p.licenceTrade = s(fd, "licenceTrade"); p.licenceState = s(fd, "licenceState") || "FL";
  const bg = await runBackgroundCheck(user.id, { name: user.name, email: user.email });
  p.backgroundCheckStatus = bg.status;
  for (const admin of db().users.filter((u) => u.role === "ADMIN")) {
    notify(admin.id, "SYSTEM", `${p.businessName} submitted verification documents (${p.licenceTrade} licence ${p.licenceNumber}).`, null);
  }
  await persist();
  redirect("/dashboard/pro/profile?verification=submitted");
}
export async function connectPayoutsAction() {
  const user = await me();
  // Workers are pros AND talents — both receive escrow releases, so both
  // onboard to Stripe Connect through this one action. Find-or-create the
  // payout row: talents registered before payout onboarding existed (and
  // any legacy account) have no row at all, and the old code bounced those
  // straight back to the pro wallet without ever onboarding them.
  let acct = db().proPayoutAccounts.find((a) => a.userId === user.id);
  if (!acct) {
    if (user.role !== "PRO" && user.role !== "TALENT") redirect("/dashboard/customer");
    acct = { id: uid("po"), userId: user.id, stripeAccountId: config.demoMode ? `acct_demo_${user.id}` : `acct_pending_${user.id}`, onboardingStatus: "NOT_STARTED", kycStatus: "NOT_STARTED", payoutsEnabled: false, createdAt: nowIso() };
    db().proPayoutAccounts.push(acct);
  }
  // Stripe returns the worker to their own dashboard, not the pro wallet.
  const home = user.role === "TALENT" ? "/dashboard/talent" : "/dashboard/pro/wallet";
  if (getStripe()) {
    // Live path: create the worker's Connect Express account if they only have a
    // demo placeholder, then send them to Stripe-hosted onboarding. Status
    // flips back via the account.updated webhook.
    if (!acct.stripeAccountId.startsWith("acct_") || acct.stripeAccountId.startsWith("acct_demo") || acct.stripeAccountId.startsWith("acct_pending")) {
      const created = await createConnectAccount(user);
      acct.stripeAccountId = created.accountId;
      acct.onboardingStatus = "PENDING";
    }
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://localent-ai.vercel.app";
    const link = await createConnectAccountLink(acct.stripeAccountId, `${base}${home}?refresh=1`, `${base}${home}?connected=1`);
    await persist();
    redirect(link.url);
  }
  acct.onboardingStatus = "COMPLETE"; acct.kycStatus = "VERIFIED"; acct.payoutsEnabled = true;
  await persist();
  redirect(`${home}?connected=1`);
}
export async function updateSettingsAction(fd: FormData) {
  const user = await me();
  user.name = s(fd, "name") || user.name;
  user.phoneNumber = s(fd, "phone") || user.phoneNumber;
  await persist();
  redirect(user.role === "PRO" ? "/dashboard/pro" : "/dashboard/customer/settings?saved=1");
}

// ─── Admin ───────────────────────────────────────────────────────────────────
export async function adminVerifyAction(fd: FormData) {
  const admin = await me();
  if (admin.role !== "ADMIN") redirect("/login");
  const p = db().companyProfiles.find((x) => x.id === s(fd, "profileId"));
  if (!p) redirect("/admin/verifications");
  const approve = s(fd, "decision") === "approve";
  if (approve) {
    p.verificationTier = p.licenceNumber ? "VERIFIED_PRO" : "BASIC_ID";
    p.isVerified = p.verificationTier === "VERIFIED_PRO";
    p.backgroundCheckStatus = "PASSED";
    audit(admin, "VERIFY_PRO", "COMPANY_PROFILE", p.id, `Tier set to ${p.verificationTier}; background check PASSED.`);
    notify(p.userId, "SYSTEM", `Good news — your business is now ${p.verificationTier === "VERIFIED_PRO" ? "a Verified Pro" : "ID-verified (Basic)"} on Localent.`, null);
  } else {
    p.backgroundCheckStatus = "REJECTED";
    audit(admin, "REJECT_VERIFICATION", "COMPANY_PROFILE", p.id, s(fd, "note") || "Documents did not pass review.");
    notify(p.userId, "SYSTEM", "Your verification submission was not approved. Check your profile for what to resubmit.", null);
  }
  await persist();
  redirect("/admin/verifications");
}
export async function adminResolveDisputeAction(fd: FormData) {
  const admin = await me();
  if (admin.role !== "ADMIN") redirect("/login");
  const d = db().disputes.find((x) => x.id === s(fd, "disputeId"));
  const job = d ? findJob(d.jobId) : undefined;
  if (!d || !job || d.status !== "OPEN") redirect("/admin/disputes");
  // Re-fetch before mutating (see confirmCompletionAction): the release /
  // refund loops await Stripe + flush, and a cache refresh inside them
  // would orphan the dispute/job objects fetched at the top — the same
  // hazard that silently lost completionRequestedAt in
  // requestCompletionAction (observed live 2026-11-29). Re-read both rows
  // from the live cache; the ?? fallbacks only cover a row vanishing
  // mid-action, in which case the writes below behave exactly as before.
  const liveJob = findJob(job.id) ?? job;
  const liveDispute = db().disputes.find((x) => x.id === d.id) ?? d;
  const release = s(fd, "decision") === "release";
  if (release) {
    // Same crash-safety contract as confirmCompletionAction: a failed
    // Stripe transfer leaves that milestone HELD (successes are already
    // persisted by releaseMilestone), so the dispute must stay OPEN and
    // the job must not be marked COMPLETED — the admin can retry from
    // this page, which shows the real per-milestone state. A "payout"
    // failure means the worker never connected a payout account, so the
    // redirect names it (?error=payout) instead of failing silently.
    let allReleased = true;
    let payoutBlocked = false;
    for (const ms of milestonesForJob(job.id)) {
      const r = await releaseMilestone(ms.id, admin);
      if (!r.ok) { allReleased = false; if (r.reason === "payout") payoutBlocked = true; }
    }
    if (!allReleased) {
      await persist();
      redirect(payoutBlocked ? "/admin/disputes?error=payout" : "/admin/disputes");
    }
    liveJob.status = "COMPLETED";
    liveDispute.status = "RESOLVED_RELEASE";
    // Phase D: releasing a CONTRACT job completes its contract.
    completeContractForJob(db(), liveJob);
    audit(admin, "RESOLVE_DISPUTE_RELEASE", "DISPUTE", d.id, "Held escrow released to pro.");
  } else {
    for (const ms of milestonesForJob(job.id)) await refundMilestone(ms.id);
    liveJob.status = "CANCELLED";
    liveDispute.status = "RESOLVED_REFUND";
    // Phase D: refunding a CONTRACT job terminates its contract.
    terminateContractForJob(db(), liveJob);
    audit(admin, "RESOLVE_DISPUTE_REFUND", "DISPUTE", d.id, "Held escrow refunded to customer.");
  }
  liveDispute.resolution = s(fd, "note") || (release ? "Released to pro after review." : "Refunded to customer after review.");
  liveDispute.resolvedAt = nowIso();
  await persist();
  redirect("/admin/disputes");
}
export async function adminReportAction(fd: FormData) {
  const admin = await me();
  if (admin.role !== "ADMIN") redirect("/login");
  const r = db().reports.find((x) => x.id === s(fd, "reportId"));
  if (r) {
    r.status = s(fd, "decision") === "dismiss" ? "DISMISSED" : "REVIEWED";
    audit(admin, "REPORT_" + r.status, "REPORT", r.id, `Report marked ${r.status}.`);
    await persist();
  }
  redirect("/admin/reports");
}

