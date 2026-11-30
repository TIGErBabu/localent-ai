import type { CompanyProfile, JobPost, Notification, StoreData, TalentProfile, User } from "./types";
import { buildSeed } from "./seed";
import { config } from "./config";
import { haversineMiles, inBoundingBox, uid } from "./utils";

// ─── Data adapter interface ──────────────────────────────────────────────────
// Production implementation: PrismaClient against Supabase Postgres
// (prisma/schema.prisma). Demo implementation below: a typed in-memory store
// seeded from lib/seed.ts with identical shapes, so every route and workflow
// runs end-to-end with no external accounts.
export interface DataAdapter {
  data(): StoreData;
  // Persist any mutations made through data(). Callers MUST await this after
  // mutating (server actions do — see app/actions.ts). The Prisma adapter
  // writes the cache through to Postgres; the in-memory adapter has nothing
  // to persist, so its flush is a no-op.
  flush(): Promise<void>;
  // Guarantee the cache actually reflects the backing store before a
  // read-critical path trusts data(). The Prisma adapter retries hydration
  // if the boot-time attempt failed (a failed hydrate otherwise leaves the
  // instance serving an empty store for its whole lifetime) and re-hydrates
  // when its snapshot is older than a short TTL, so a warm serverless
  // instance neither serves frozen state nor swallows actions for rows
  // created after it booted (the refresh is skipped while the cache holds
  // unflushed mutations — see lib/prisma-adapter.ts). The in-memory
  // adapter is seeded synchronously at construction, so this is a no-op.
  ensureReady(): Promise<void>;
  // Force a fresh read from the backing store, bypassing the TTL.
  // Read-critical gates that must see rows another instance wrote seconds
  // ago use this: a warm instance's <3s snapshot can otherwise falsely
  // reject a ready job — the completion-evidence gate in
  // requestCompletionAction (observed live 2026-11-29: photos recorded on
  // one instance, the completion check on another read its stale snapshot
  // and rejected with ?error=evidence). The Prisma adapter re-hydrates
  // unconditionally unless the cache holds unflushed mutations (a
  // wholesale replacement would erase those writes); the in-memory
  // adapter is always current, so it need not implement this.
  // WARNING: a refresh REPLACES the cache wholesale — every object fetched
  // before the call becomes an orphan, and mutating one afterwards
  // silently loses the write (the flush diff never sees it). Call this
  // BEFORE fetching any row the action intends to mutate, and re-fetch
  // after it. Violating this lost `completionRequestedAt` in
  // requestCompletionAction (observed live 2026-11-29): the code was
  // accepted and the completion notification landed, but the customer job
  // page never showed "Confirm completion" because the flag was set on
  // the pre-refresh job object.
  forceRefresh?(): Promise<void>;
}

class InMemoryAdapter implements DataAdapter {
  private store: StoreData;
  constructor() { this.store = buildSeed(); }
  data(): StoreData { return this.store; }
  async flush(): Promise<void> { /* in-memory store: nothing to persist */ }
  async ensureReady(): Promise<void> { /* seeded at construction: always ready */ }
}

// Adapter selection is env-driven: DATA_ADAPTER=memory (default) serves the
// seeded in-memory store; DATA_ADAPTER=prisma serves lib/prisma-adapter.ts
// (hydrates from Postgres once DATABASE_URL + `prisma generate` exist).
import { PrismaDataAdapter } from "./prisma-adapter";
function createAdapter(): DataAdapter {
  return config.dataAdapter === "prisma" ? new PrismaDataAdapter() : new InMemoryAdapter();
}

const g = globalThis as unknown as { __localentAdapter?: DataAdapter };
if (!g.__localentAdapter) g.__localentAdapter = createAdapter();
export const adapter: DataAdapter = g.__localentAdapter;
export function db(): StoreData { return adapter.data(); }

// ─── Lookups ─────────────────────────────────────────────────────────────────
export const findUser = (id: string) => db().users.find((u) => u.id === id);
export const findUserByEmail = (email: string) => db().users.find((u) => u.email.toLowerCase() === email.toLowerCase());
export const profileByUserId = (userId: string) => db().companyProfiles.find((p) => p.userId === userId);
export const profileBySlug = (slug: string) => db().companyProfiles.find((p) => p.slug === slug);
export const talentProfileByUserId = (userId: string) => db().talentProfiles.find((p) => p.userId === userId);
export const talentProfileById = (id: string) => db().talentProfiles.find((p) => p.id === id);
export const directoryListingBySlug = (slug: string) => db().directoryListings.find((l) => l.slug === slug);
export const directoryListingById = (id: string) => db().directoryListings.find((l) => l.id === id);
export const findJob = (id: string) => db().jobPosts.find((j) => j.id === id);
export const findApplication = (id: string) => db().applications.find((a) => a.id === id);
export const applicationsForJob = (jobId: string) => db().applications.filter((a) => a.jobId === jobId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
export const applicationForJobTalent = (jobId: string, talentId: string) => db().applications.find((a) => a.jobId === jobId && a.talentId === talentId);
export const applicationsForTalent = (talentId: string) => db().applications.filter((a) => a.talentId === talentId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const findPackage = (id: string) => db().servicePackages.find((p) => p.id === id);
export const activePackages = () => db().servicePackages.filter((p) => p.active).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const packagesForOwner = (ownerId: string) => db().servicePackages.filter((p) => p.ownerId === ownerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
// Phase D — contracts + invites.
export const findContract = (id: string) => db().contracts.find((c) => c.id === id);
export const contractForJobId = (jobId: string) => db().contracts.find((c) => c.jobId === jobId);
export const contractsForUser = (userId: string) =>
  db().contracts.filter((c) => c.employerId === userId || c.workerId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const findInvitation = (id: string) => db().talentInvitations.find((i) => i.id === id);
export const invitationsForJob = (jobId: string) => db().talentInvitations.filter((i) => i.jobId === jobId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
export const invitationsForTalent = (talentId: string) =>
  db().talentInvitations.filter((i) => i.talentId === talentId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const privateDetails = (jobId: string) => db().jobPrivateDetails.find((d) => d.jobId === jobId);
export const bidsForJob = (jobId: string) => db().bids.filter((b) => b.jobId === jobId);
export const acceptedBid = (jobId: string) => db().bids.find((b) => b.jobId === jobId && b.status === "ACCEPTED");
export const milestonesForJob = (jobId: string) => db().paymentMilestones.filter((m) => m.jobId === jobId).sort((a, b) => a.seq - b.seq);
export const messagesForJob = (jobId: string) => db().chatMessages.filter((m) => m.jobId === jobId).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
export const appointmentForJob = (jobId: string) => db().appointments.find((a) => a.jobId === jobId);
export const proName = (proId: string) => profileByUserId(proId)?.businessName ?? findUser(proId)?.name ?? "Localent Pro";

export function proRating(proId: string): { avg: number; count: number } {
  const rs = db().reviews.filter((r) => r.proId === proId);
  if (!rs.length) return { avg: 0, count: 0 };
  return { avg: rs.reduce((s, r) => s + r.ratingValue, 0) / rs.length, count: rs.length };
}

// Milestone 1 funded = the trust gate for the whole platform (blueprint 4.2/4.3).
export function milestone1Funded(jobId: string): boolean {
  const m = db().paymentMilestones.find((x) => x.jobId === jobId && x.seq === 1);
  return !!m && (m.status === "HELD" || m.status === "RELEASED");
}
export function escrowHeldCents(jobId: string): number {
  return db().paymentMilestones.filter((m) => m.jobId === jobId && m.status === "HELD").reduce((s, m) => s + m.amountCents, 0);
}

// Blueprint 4.1 matching: skills match + bounding-box radius pre-filter +
// haversine rank, limited to config.matchedProLimit.
export interface MatchedPro { profile: CompanyProfile; distanceMiles: number }
export function matchProsForJob(job: JobPost): MatchedPro[] {
  return db().companyProfiles
    .filter((p) => p.skillsArray.includes(job.category))
    .filter((p) => inBoundingBox(p.locationLat, p.locationLng, job.locationLat, job.locationLng, p.serviceRadiusMiles))
    .map((p) => ({ profile: p, distanceMiles: haversineMiles(job.locationLat, job.locationLng, p.locationLat, p.locationLng) }))
    .filter((m) => m.distanceMiles <= m.profile.serviceRadiusMiles)
    .sort((a, b) => a.distanceMiles - b.distanceMiles || proRating(b.profile.userId).avg - proRating(a.profile.userId).avg)
    .slice(0, job.matchedProLimit ?? config.matchedProLimit);
}

// Phase B — same matching shape as matchProsForJob, for talent profiles on
// JOB/CONTRACT posts: category tag + bounding-box radius pre-filter +
// haversine rank, limited to matchedProLimit. Talent has no reviews yet,
// so ties break on experience.
export interface MatchedTalent { profile: TalentProfile; distanceMiles: number }
export function matchTalentForJob(job: JobPost): MatchedTalent[] {
  return db().talentProfiles
    .filter((p) => p.categories.includes(job.category))
    .filter((p) => inBoundingBox(p.locationLat, p.locationLng, job.locationLat, job.locationLng, p.serviceRadiusMiles))
    .map((p) => ({ profile: p, distanceMiles: haversineMiles(job.locationLat, job.locationLng, p.locationLat, p.locationLng) }))
    .filter((m) => m.distanceMiles <= m.profile.serviceRadiusMiles)
    .sort((a, b) => a.distanceMiles - b.distanceMiles || b.profile.yearsExperience - a.profile.yearsExperience)
    .slice(0, job.matchedProLimit ?? config.matchedProLimit);
}

export function notify(userId: string, kind: string, text: string, jobId: string | null) {
  db().notifications.push({
    id: uid("ntf"), userId, kind, text, jobId,
    read: false, smsSent: false, createdAt: new Date().toISOString(),
  });
}

// ─── Completion code recovery (production) ───────────────────────────────────
// The plaintext code is never stored on the job — only its sha256 hash
// (Nov 16 design, the verification source of truth). The one place the
// readable code survives is the funding notification sent to the customer at
// M1 funding (app/actions.ts fundMilestoneAction, production only — demo
// mode keeps the code on the job instead and sends no notification).
// Recover it from that notification so the customer's job page can show it
// again if they missed the alert. Returns null when no matching
// notification exists (e.g. a job funded before the notification existed) —
// callers fall back to job.completionCode, which is set in demo mode and on
// seeded demo jobs.
export function completionCodeFromNotifications(
  notifications: Notification[],
  jobId: string,
  customerId: string,
): string | null {
  const ntf = notifications.find(
    (n) =>
      n.jobId === jobId &&
      n.userId === customerId &&
      n.kind === "SYSTEM" &&
      n.text.startsWith("Your completion code for "),
  );
  if (!ntf) return null;
  // The code sits between "is " and ". Give it to your pro…" — match the
  // whole fixed tail so digits inside the job title can never be mistaken
  // for the code.
  const m = ntf.text.match(
    /is (\d{6})\. Give it to your pro only when the work is fully done — it releases your escrow\./,
  );
  return m ? m[1] : null;
}
export function audit(admin: User, action: string, targetType: string, targetId: string, detail: string) {
  db().adminAuditLogs.push({
    id: uid("audit"), adminId: admin.id, action,
    targetType, targetId, detail, createdAt: new Date().toISOString(),
  });
}
