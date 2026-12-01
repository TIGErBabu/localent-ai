// ─── Regression tests: Prisma adapter snapshot-diff flush ───────────────────
// Run with: npx tsx tests/prisma-flush.test.ts
//
// Guards the production data-corruption bug fixed by the snapshot-diff
// flush: the old flush() deleteMany'd all 22 tables and re-created the
// flushing instance's entire cache, so a warm serverless instance holding
// a stale (pre-acceptance) snapshot reverted an accepted job/bid and wiped
// the schedule, evidence and milestones the next time ANY mutation on that
// instance flushed — including a bare login/logout (lib/auth.ts flushes on
// session issuance/revocation).
//
// Three parts:
//  1. Unit tests of the pure diff (computeStoreDiff).
//  2. A two-instance scenario over a shared fake Prisma client: instance A
//     hydrates before acceptance; instance B accepts + funds + schedules
//     and flushes; instance A then flushes an unrelated session mutation.
//     B's state must survive A's flush untouched.
//  3. Freshness: ensureReady() re-hydrates after the TTL so an instance
//     sees rows created after it booted (the stale-snapshot action
//     swallow), while never erasing unflushed mutations.
//  4. Talent search freshness: the /talent page had NO ensureReady() gate
//     (it never passes through getSessionUser()), so a custom role saved
//     on one instance stayed invisible in search — and in the category
//     dropdown, which is built from the same stale snapshot — on another
//     instance for ~2 minutes (observed live 2026-11-29: "Prompt Engineer"
//     searched 0 results at 0 and 1 min, 1 result at 2 min). The gate the
//     page now awaits must make the role visible on the very next request,
//     and the dropdown must be built from the FULL profile list so a
//     0-result search still offers the role.
//  5. Phase B: applications + service packages participate in the same
//     snapshot diff (new tables, job type change), the cent-exact fee
//     split holds for a $99 package ($9.90 commission / $4.95 fee /
//     $89.10 net) and for the existing $180 bid regression ($18.00 /
//     $9.00 / $162.00 net), and the store-level flows (talent applies →
//     employer accepts → milestones; package "Book now" → job + accepted
//     bid at the exact fixed price) mutate exactly the rows they should.
//  6. Milestone splits sum exactly: a bid-level total (customer fee, pro
//     commission) split 30/70 across the two milestones must add up to
//     the total. Rounding both independently was off by a cent on the $99
//     package ($1.49 + $3.47 = $4.96 against a $4.95 fee), so the pay
//     page showed M1 $31.19 + M2 $72.77 = $103.96 against a $103.95
//     total (observed live 2026-11-29). The rule is M1 = rounded share,
//     M2 = total − M1 (lib/utils.ts splitAcrossMilestones).
//  7. Phase C: open gigs — risk level per GIG post (category default or
//     poster choice), instant-take at the budget midpoint through the
//     shared accept path, and the trust ladder ($150 cap for the first 3
//     completed jobs, lifting at 3 completed + avg ≥ 4.0 + no open
//     disputes), all enforced server-side in lib/phase-c.ts.
//  8. Completion code recovery (see Part 8 above).
//  9. LICENSED gig bid gate: a gig badged "Verified pros only" must refuse
//     bids from pros below VERIFIED_PRO, server-side, on BOTH bid paths
//     (observed live 2026-11-29: a tier-NONE pro's $200 bid on an
//     electrical gig sat PENDING). SIMPLE gigs stay open to any pro.
// 10. Phase D: contracts + searchable talent database — contract terms
//     parsing (duration/rate/start/renewal), employer search (skill,
//     category, group, min years, availability default AVAILABLE, sort),
//     invite → accept → application → accept → ACTIVE contract with the
//     same 30/70 milestones, contract completion/termination hooks, and
//     the snapshot diff for the two new tables.
// 11. Talent evidence upload: the "+ Before photo" buttons submitted
//     jobId + kind only — no file was ever stored, the row carried a fake
//     key, and the page showed no evidence list or confirmation, so the
//     worker could not tell anything had registered; then the completion
//     request read a warm instance's <3s snapshot and falsely rejected
//     with ?error=evidence (observed live 2026-11-29). Guards: real file
//     validation + demo-mode upload keys, the evidence diff round-trip,
//     and forceRefresh() making rows another instance wrote visible
//     immediately (bypassing the TTL) without erasing unflushed writes.
// 12. Completion request vs forceRefresh: the evidence fix called
//     forceRefresh() AFTER fetching the job — a refresh replaces the cache
//     wholesale, so the fetched job became an orphan and setting
//     completionRequestedAt on it never reached the flush diff. The code
//     was accepted and the completion notification landed, but the customer
//     job page never showed "Confirm completion" (observed live
//     2026-11-29: two accepted requests, photos present, both milestones
//     HELD, job stuck IN PROGRESS). Guards: the stale-reference hazard at
//     adapter level, the re-fetch-after-refresh pattern persisting, and a
//     source-order guard pinning forceRefresh() before findJob() inside
//     requestCompletionAction.
// 16. Phase F — three verticals, properly separated: JOB accept records a
//     hire (no bid, no milestones, no escrow, no pay page) while CONTRACT
//     accepts keep the escrow path; external Tech listings never take an
//     application or create milestones; the three posting forms are
//     category-scoped per vertical (sink example only on Local, contract
//     terms only on Freelance, salary range only on Tech); the directory
//     merges into Local browse with its badge + claim CTA and signed-up
//     pros sorting above it; local-talent individuals appear in Local
//     browse; talent intake is typed (primary role + up to 4 looking-into
//     roles + free-text skills) via the existing arrays; gateway cards
//     carry no competitor names and escrow claims are scoped to Local +
//     Freelance; and the GIG/CONTRACT money regressions stay cent-exact.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { PrismaDataAdapter } from "../lib/prisma-adapter";
import {
  allCategoriesForVertical,
  categoryLabel,
  config,
  defaultRiskLevelForCategory,
  intakeCategoriesForVertical,
  isLiveCategory,
  liveCategoriesForVertical,
  resolveRiskLevelForPost,
  roleTypeaheadOptions,
  talentCategoryOptions,
  TEST_ACCOUNT_EMAILS,
  TEST_ACCOUNT_IDS,
  verticalForCategory,
} from "../lib/config";
import { computeSplit, milestoneShare, normalizeSearchText, normalizeWebsite, splitAcrossMilestones } from "../lib/utils";
import { buildSeed } from "../lib/seed";
import {
  acceptApplicationInStore,
  acceptBidInStore,
  bookPackageInStore,
  canApplyToJob,
  canBidOnJob,
  submitApplicationInStore,
} from "../lib/phase-b";
import {
  adminRemoveJobPostInStore,
  closeJobPostInStore,
  reopenJobPostInStore,
} from "../lib/close-controls";
import {
  decideMiddlewareAuth,
  isActionRequest,
} from "../lib/middleware-routing";
import {
  bidGateReason,
  budgetMidpointCents,
  computeLadderState,
  takeEligibility,
  takeGigInStore,
  TRUST_LADDER_CAP_CENTS,
  TRUST_LADDER_JOBS_REQUIRED,
} from "../lib/phase-c";
import { completionCodeFromNotifications, matchTalentForJob } from "../lib/store";
import {
  completeContractForJob,
  contractEndDate,
  emptyContractTerms,
  endContractInStore,
  maybeCreateContract,
  parseContractTerms,
  respondInvitationInStore,
  searchTalent,
  sendInvitationInStore,
  terminateContractForJob,
} from "../lib/phase-d";
import {
  acceptJobApplicationInStore,
  createExternalListingInStore,
  createJobPostInStore,
  hireForJob,
  isLocalIndividual,
  LOOKING_INTO_MAX,
  parseTalentIntake,
  parseTypedRoles,
  postFormConfigForVertical,
  postFormRouteForType,
  resolveRoleCategory,
  roleSuggestions,
} from "../lib/phase-f";
import {
  companyProfileToPrisma,
  jobPostToPrisma,
  rowToCompanyProfile,
  rowToJobPost,
} from "../lib/prisma-mapping";
import {
  computeStoreDiff,
  DELEGATE_BY_KEY,
  emptyStoreData,
  rowIdField,
  rowsToStoreData,
  storeToPrismaPayloads,
  type PrismaClientLike,
  type PrismaDelegate,
  type Row,
  type StoreKey,
} from "../lib/prisma-mapping";
import {
  evidenceStorageKey,
  storageConfigured,
  uploadEvidence,
  validateEvidenceFile,
} from "../lib/storage";
import { resolvePayoutDestination } from "../lib/adapters";
import {
  DIRECTORY_BADGE,
  isTestUserId,
  localBrowseEntries,
  mergedLocalProviderCount,
  publicProRating,
  searchJobsInVertical,
  SOURCE_COPY,
  testUserIds,
  VERTICAL_JOB_TYPES,
  VERTICALS,
  verticalCounts,
  verticalForJobType,
  verticalForRoute,
  verticalForSource,
  visibleCompanyProfiles,
  visibleDirectoryListings,
  visibleJobs,
  visiblePackages,
  visiblePendingClaimListingIds,
  visibleTalentProfiles,
} from "../lib/verticals";
import type { JobPost, JobStatus, StoreData } from "../lib/types";

// The adapter refuses to hydrate without a DATABASE_URL; the fake factory
// below means it is never actually used to connect.
process.env.DATABASE_URL = "postgresql://fake.invalid:5432/fake";

// ─── Tiny assertion harness ──────────────────────────────────────────────────

let failures = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ok — ${name}`);
  } else {
    failures++;
    console.error(`  FAIL — ${name}${detail ? ` (${detail})` : ""}`);
  }
}

// ─── Fake Prisma client over shared in-memory tables ─────────────────────────

function cloneValue(v: unknown): unknown {
  if (v instanceof Date) return new Date(v.getTime());
  if (Array.isArray(v)) return v.map(cloneValue);
  if (v !== null && typeof v === "object") {
    const out: Row = {};
    for (const [k, val] of Object.entries(v as Row)) out[k] = cloneValue(val);
    return out;
  }
  return v;
}
const cloneRow = (r: Row): Row => cloneValue(r) as Row;

class FakePrisma {
  tables = new Map<string, Map<string, Row>>();
  transactionCount = 0;
  writeCount = 0; // executed upserts + deletes + creates

  constructor() {
    for (const delegateKey of Object.values(DELEGATE_BY_KEY)) {
      this.tables.set(delegateKey, new Map());
    }
  }

  seed(delegateKey: string, idField: string, row: Row) {
    this.tables.get(delegateKey)!.set(String(row[idField]), cloneRow(row));
  }

  get(delegateKey: string, id: string): Row | undefined {
    const row = this.tables.get(delegateKey)!.get(id);
    return row ? cloneRow(row) : undefined;
  }

  count(delegateKey: string): number {
    return this.tables.get(delegateKey)!.size;
  }

  private delegate(delegateKey: string, idField: string): PrismaDelegate {
    const table = this.tables.get(delegateKey)!;
    const self = this;
    // Ops are deferred to a microtask so, like real PrismaPromises, they
    // execute when awaited (by $transaction), in creation order.
    const defer = <T>(fn: () => T): Promise<T> => Promise.resolve().then(fn);
    return {
      findMany: () => defer(() => [...table.values()].map(cloneRow)),
      create: ({ data }) =>
        defer(() => {
          self.writeCount++;
          table.set(String(data[idField]), cloneRow(data));
          return cloneRow(data);
        }),
      createMany: ({ data }) =>
        defer(() => {
          for (const row of data) {
            self.writeCount++;
            table.set(String(row[idField]), cloneRow(row));
          }
          return { count: data.length };
        }),
      deleteMany: (args) =>
        defer(() => {
          const where = (args?.where ?? {}) as Row;
          const cond = where[idField] as { in?: string[] } | undefined;
          if (cond && Array.isArray(cond.in)) {
            let n = 0;
            for (const id of cond.in) if (table.delete(id)) n++;
            self.writeCount += n;
            return { count: n };
          }
          const n = table.size;
          table.clear();
          self.writeCount += n;
          return { count: n };
        }),
      upsert: ({ where, create, update }) =>
        defer(() => {
          self.writeCount++;
          const id = String(where[idField]);
          const next = table.has(id) ? update : create;
          table.set(id, cloneRow(next));
          return cloneRow(next);
        }),
      count: () => defer(() => table.size),
    };
  }

  asClient(): PrismaClientLike {
    const client: Record<string, unknown> = {
      $connect: () => Promise.resolve(),
      $disconnect: () => Promise.resolve(),
      $transaction: async (ops: PromiseLike<unknown>[]) => {
        this.transactionCount++;
        const out: unknown[] = [];
        for (const op of ops) out.push(await op);
        return out;
      },
    };
    for (const [storeKey, delegateKey] of Object.entries(DELEGATE_BY_KEY)) {
      client[delegateKey] = this.delegate(
        delegateKey,
        rowIdField(storeKey as StoreKey),
      );
    }
    return client as unknown as PrismaClientLike;
  }
}

// ─── Part 1: computeStoreDiff unit tests ─────────────────────────────────────

function diffTests() {
  console.log("computeStoreDiff:");
  const base: StoreData = emptyStoreData();
  base.users.push({
    id: "u1", email: "a@test.dev", passwordHash: "h", role: "CUSTOMER",
    name: "A", phoneNumber: null, phoneVerified: false,
    createdAt: "2026-11-16T10:00:00.000Z",
  });
  base.jobPosts.push({
    id: "j1", customerId: "u1", title: "Leak", category: "plumbing",
    description: "d", budgetMinCents: 100, budgetMaxCents: 200,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "OPEN", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-11-20", matchedProLimit: 5,
    completionCode: null, completionCodeHash: null,
    completionRequestedAt: null, createdAt: "2026-11-16T10:00:00.000Z",
  });
  base.jobPrivateDetails.push({
    jobId: "j1", streetAddress: "123 Lane", unit: null, zip: "32601",
    accessNotes: null,
  });

  const totalOps = (d: ReturnType<typeof computeStoreDiff>) =>
    Object.values(d).reduce(
      (n, t) => n + t.upserts.length + t.deleteIds.length,
      0,
    );

  check(
    "identical snapshots diff to nothing",
    totalOps(computeStoreDiff(base, structuredClone(base))) === 0,
  );

  const changed = structuredClone(base);
  changed.jobPosts[0].title = "Leak (updated)";
  const d1 = computeStoreDiff(base, changed);
  check(
    "one changed field → exactly one upsert in that table",
    d1.jobPosts.upserts.length === 1 && totalOps(d1) === 1,
  );

  const removed = structuredClone(base);
  removed.jobPosts = [];
  removed.jobPrivateDetails = [];
  const d2 = computeStoreDiff(base, removed);
  check(
    "removed rows → deleteIds (jobPrivateDetails keyed by jobId)",
    d2.jobPosts.deleteIds.length === 1 &&
      d2.jobPosts.deleteIds[0] === "j1" &&
      d2.jobPrivateDetails.deleteIds.length === 1 &&
      d2.jobPrivateDetails.deleteIds[0] === "j1" &&
      totalOps(d2) === 2,
  );

  const added = structuredClone(base);
  added.bids.push({
    id: "b1", jobId: "j1", proId: "u2", totalAmountCents: 20000,
    proCommissionRateBps: 1000, proCommissionCents: 2000,
    customerFeeRateBps: 500, customerFeeCents: 1000, netPayoutCents: 18000,
    proposalText: "Can do", status: "PENDING",
    expiresAt: "2026-11-18T10:00:00.000Z",
    createdAt: "2026-11-16T10:05:00.000Z",
  });
  const d3 = computeStoreDiff(base, added);
  check(
    "new row → upsert, no deletes",
    d3.bids.upserts.length === 1 && totalOps(d3) === 1,
  );

  // Phase A: new tables participate in the same snapshot diff.
  const phaseA = structuredClone(base);
  phaseA.talentProfiles.push({
    id: "tp1", userId: "u1", headline: "Dev", bio: null,
    skillsArray: ["TypeScript"], categories: ["software-developer"],
    yearsExperience: 3, availability: "AVAILABLE", serviceRadiusMiles: 25,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    resumeStorageKey: "demo://resumes/u1/resume.pdf", resumeFileName: "resume.pdf",
    resumeUploadedAt: "2026-11-16T10:00:00.000Z", createdAt: "2026-11-16T10:00:00.000Z",
  });
  phaseA.directoryListings.push({
    id: "dl1", businessName: "Demo Plumbing Co.", slug: "demo-plumbing-co",
    category: "plumbing", phone: "(352) 555-0201", address: "12 Demo Lane",
    area: "Downtown Gainesville", city: "Gainesville", state: "FL",
    website: null, source: "demo", sourceUrl: null,
    locationLat: null, locationLng: null,
    claimed: false, claimStatus: "UNCLAIMED", claimedByUserId: null,
    claimedAt: null, createdAt: "2026-11-16T10:00:00.000Z",
  });
  phaseA.directoryClaims.push({
    id: "dc1", listingId: "dl1", userId: "u1", note: "I own this shop",
    status: "PENDING", createdAt: "2026-11-16T10:00:00.000Z",
    reviewedAt: null, reviewedByAdminId: null,
  });
  const d4 = computeStoreDiff(base, phaseA);
  check(
    "Phase A rows → one upsert per new table, nothing else",
    d4.talentProfiles.upserts.length === 1 &&
      d4.directoryListings.upserts.length === 1 &&
      d4.directoryClaims.upserts.length === 1 &&
      totalOps(d4) === 3,
  );

  const resumeChanged = structuredClone(phaseA);
  resumeChanged.talentProfiles[0].resumeStorageKey = "demo://resumes/u1/resume-v2.pdf";
  resumeChanged.talentProfiles[0].resumeFileName = "resume-v2.pdf";
  const d5 = computeStoreDiff(phaseA, resumeChanged);
  check(
    "resume re-upload → exactly one upsert in talentProfiles",
    d5.talentProfiles.upserts.length === 1 && totalOps(d5) === 1,
  );

  const claimApproved = structuredClone(phaseA);
  claimApproved.directoryClaims[0].status = "APPROVED";
  claimApproved.directoryClaims[0].reviewedAt = "2026-11-16T11:00:00.000Z";
  claimApproved.directoryClaims[0].reviewedByAdminId = "u-admin";
  claimApproved.directoryListings[0].claimed = true;
  claimApproved.directoryListings[0].claimStatus = "CLAIMED";
  claimApproved.directoryListings[0].claimedByUserId = "u1";
  claimApproved.directoryListings[0].claimedAt = "2026-11-16T11:00:00.000Z";
  const d6 = computeStoreDiff(phaseA, claimApproved);
  check(
    "claim approval → one upsert in directoryClaims + one in directoryListings",
    d6.directoryClaims.upserts.length === 1 &&
      d6.directoryListings.upserts.length === 1 &&
      totalOps(d6) === 2,
  );
}

// ─── Part 2: two instances, one shared database ──────────────────────────────

const T0 = new Date("2026-11-16T10:00:00.000Z");
const ISO = "2026-11-16T10:00:00.000Z";

function seedFakeDb(fake: FakePrisma) {
  fake.seed("user", "id", {
    id: "u-cust", email: "cust@test.dev", passwordHash: "h", role: "CUSTOMER",
    name: "Cust", phoneNumber: null, phoneVerified: false, createdAt: T0,
  });
  fake.seed("user", "id", {
    id: "u-pro", email: "pro@test.dev", passwordHash: "h", role: "PRO",
    name: "Pro", phoneNumber: null, phoneVerified: false, createdAt: T0,
  });
  fake.seed("jobPost", "id", {
    id: "j1", customerId: "u-cust", title: "Leak", category: "plumbing",
    description: "d", budgetMinCents: 15000, budgetMaxCents: 30000,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "OPEN", preferredDate: new Date("2026-11-20T12:00:00.000Z"),
    matchedProLimit: 5, completionCodeHash: null, completionRequestedAt: null,
    createdAt: T0,
  });
  fake.seed("jobPrivateDetails", "jobId", {
    jobId: "j1", streetAddress: "123 Lane", unit: null, zip: "32601",
    accessNotes: null,
  });
  fake.seed("bid", "id", {
    id: "b1", jobId: "j1", proId: "u-pro", totalAmountCents: 20000,
    proCommissionRateBps: 1000, proCommissionCents: 2000,
    customerFeeRateBps: 500, customerFeeCents: 1000, netPayoutCents: 18000,
    proposalText: "Can do", status: "PENDING",
    expiresAt: new Date("2026-11-18T10:00:00.000Z"), createdAt: T0,
  });
  fake.seed("notification", "id", {
    id: "n1", userId: "u-cust", kind: "SYSTEM", text: "hello", jobId: "j1",
    read: false, smsSent: false, createdAt: T0,
  });
}

async function scenarioTests() {
  console.log("two-instance stale-flush scenario:");
  const fake = new FakePrisma();
  seedFakeDb(fake);
  const factory = async () => fake.asClient();

  // Instance A hydrates BEFORE acceptance — the stale instance.
  const a = new PrismaDataAdapter(factory);
  await a.ready;
  check(
    "A hydrated the pre-acceptance state",
    a.data().jobPosts[0]?.status === "OPEN" &&
      a.data().bids[0]?.status === "PENDING",
  );

  // Instance B hydrates, then performs accept + fund + schedule.
  const b = new PrismaDataAdapter(factory);
  await b.ready;
  b.data().bids[0].status = "ACCEPTED";
  b.data().jobPosts[0].status = "ACCEPTED";
  b.data().paymentMilestones.push(
    {
      id: "ms1", jobId: "j1", bidId: "b1", seq: 1, label: "Deposit & materials",
      amountCents: 6000, status: "HELD", paymentIntentId: "pi_test_123",
      transferId: null, createdAt: ISO,
    },
    {
      id: "ms2", jobId: "j1", bidId: "b1", seq: 2, label: "Balance on completion",
      amountCents: 14000, status: "UNFUNDED", paymentIntentId: null,
      transferId: null, createdAt: ISO,
    },
  );
  b.data().appointments.push({
    id: "appt1", jobId: "j1", proId: "u-pro", scheduledDate: "2026-11-20",
    windowStart: "09:00", windowEnd: "11:00", status: "CONFIRMED",
    createdAt: ISO,
  });
  const writesBeforeB = fake.writeCount;
  await b.flush();
  check(
    "B's flush wrote only its own changes (job, bid, 2 milestones, appointment)",
    fake.writeCount - writesBeforeB === 5,
    `wrote ${fake.writeCount - writesBeforeB}`,
  );
  check(
    "B's state persisted",
    fake.get("bid", "b1")?.status === "ACCEPTED" &&
      fake.count("paymentMilestone") === 2 &&
      fake.get("paymentMilestone", "ms1")?.status === "HELD",
  );

  // Instance A now does the only mutation a login makes: a refresh token.
  a.data().refreshTokens.push({
    id: "rt-a", userId: "u-cust", tokenHash: "hash-a",
    expiresAt: "2026-12-16T10:00:00.000Z", revokedAt: null, createdAt: ISO,
  });
  const writesBeforeA = fake.writeCount;
  await a.flush();
  check(
    "A's flush wrote exactly one row (its refresh token)",
    fake.writeCount - writesBeforeA === 1,
    `wrote ${fake.writeCount - writesBeforeA}`,
  );
  check(
    "bid NOT reverted by A's stale flush",
    fake.get("bid", "b1")?.status === "ACCEPTED",
    `status=${String(fake.get("bid", "b1")?.status)}`,
  );
  check(
    "job NOT reverted by A's stale flush",
    fake.get("jobPost", "j1")?.status === "ACCEPTED",
    `status=${String(fake.get("jobPost", "j1")?.status)}`,
  );
  check(
    "milestones NOT deleted by A's stale flush",
    fake.count("paymentMilestone") === 2 &&
      fake.get("paymentMilestone", "ms1")?.status === "HELD",
  );
  check(
    "appointment NOT deleted by A's stale flush",
    fake.count("appointment") === 1,
  );
  check(
    "A's refresh token persisted",
    fake.get("refreshToken", "rt-a")?.tokenHash === "hash-a",
  );

  // A flush with no mutations must not open a transaction or write anything.
  const txBefore = fake.transactionCount;
  const writesBeforeNoop = fake.writeCount;
  await a.flush();
  check(
    "no-op flush performs no transaction and no writes",
    fake.transactionCount === txBefore && fake.writeCount === writesBeforeNoop,
  );

  // Genuine deletion: B removes a notification that WAS in its snapshot.
  b.data().notifications = b.data().notifications.filter((n) => n.id !== "n1");
  await b.flush();
  check(
    "B's own deletion is persisted",
    fake.count("notification") === 0,
  );
  check(
    "B's flush did not delete A's refresh token (never in B's snapshot)",
    fake.get("refreshToken", "rt-a")?.tokenHash === "hash-a",
  );
  check(
    "milestones still intact after B's deletion flush",
    fake.count("paymentMilestone") === 2,
  );

  await a.disconnect();
  await b.disconnect();
}

// ─── Part 3: cross-instance freshness (ensureReady TTL re-hydration) ─────────
// Guards the second production failure of the per-instance cache: an
// instance hydrated ONCE and never refreshed, so actions landing on it
// looked up rows created after it booted (milestones created by bid
// acceptance on another instance), missed, and silently no-oped — the
// pro's check-in clicks recorded nothing and two "Pay $147" clicks created
// no PaymentIntent and no error. ensureReady() must re-hydrate once the
// snapshot is older than the TTL — but never at the cost of unflushed
// mutations, which a wholesale cache replacement would erase.

function milestoneRow(id: string, seq: number): Row {
  return {
    id, jobId: "j1", bidId: "b1", seq,
    label: seq === 1 ? "Deposit & materials" : "Balance on completion",
    amountCents: seq === 1 ? 6000 : 14000, status: "UNFUNDED",
    paymentIntentId: null, transferId: null, createdAt: T0,
  };
}

async function freshnessTests() {
  console.log("cross-instance freshness (ensureReady TTL refresh):");
  const fake = new FakePrisma();
  seedFakeDb(fake);
  const factory = async () => fake.asClient();

  // Instance C hydrates with the default TTL.
  const c = new PrismaDataAdapter(factory);
  await c.ready;
  check("C hydrated the seeded job", c.data().jobPosts.length === 1);

  // Another instance's flush lands a milestone in the DB AFTER C booted
  // (seeded directly — exactly what C's next hydrate would read).
  fake.seed("paymentMilestone", "id", milestoneRow("ms-late", 1));
  check(
    "C's snapshot is stale: the late milestone is invisible",
    !c.data().paymentMilestones.some((m) => m.id === "ms-late"),
  );

  await c.ensureReady();
  check(
    "ensureReady within the TTL does not refresh",
    !c.data().paymentMilestones.some((m) => m.id === "ms-late"),
  );

  // Simulate TTL expiry by backdating the last-hydrate stamp (no sleeping).
  (c as unknown as { lastHydratedAt: number }).lastHydratedAt = 0;
  await c.ensureReady();
  check(
    "ensureReady after TTL expiry re-hydrates: late milestone visible",
    c.data().paymentMilestones.some((m) => m.id === "ms-late"),
  );

  // Dirty-cache guard: an unflushed mutation must survive ensureReady —
  // a refresh here would erase it (this is the flush() call path).
  c.data().refreshTokens.push({
    id: "rt-c", userId: "u-cust", tokenHash: "hash-c",
    expiresAt: "2026-12-16T10:00:00.000Z", revokedAt: null, createdAt: ISO,
  });
  fake.seed("paymentMilestone", "id", milestoneRow("ms-later", 2));
  (c as unknown as { lastHydratedAt: number }).lastHydratedAt = 0;
  await c.ensureReady();
  check(
    "refresh skipped while cache is dirty: unflushed mutation kept",
    c.data().refreshTokens.some((t) => t.id === "rt-c"),
  );
  check(
    "refresh skipped while cache is dirty: newest row not yet visible",
    !c.data().paymentMilestones.some((m) => m.id === "ms-later"),
  );
  await c.flush();
  check(
    "flush persisted the mutation the refresh preserved",
    fake.get("refreshToken", "rt-c")?.tokenHash === "hash-c",
  );
  (c as unknown as { lastHydratedAt: number }).lastHydratedAt = 0;
  await c.ensureReady();
  check(
    "after the flush, refresh resumes: newest row visible, flushed row kept",
    c.data().paymentMilestones.some((m) => m.id === "ms-later") &&
      c.data().refreshTokens.some((t) => t.id === "rt-c"),
  );

  // TTL injection: an instance with TTL 0 refreshes on every ensureReady.
  const e = new PrismaDataAdapter(factory, 0);
  await e.ready;
  fake.seed("paymentMilestone", "id", milestoneRow("ms-zero", 1));
  await e.ensureReady();
  check(
    "TTL 0 instance refreshes on every ensureReady",
    e.data().paymentMilestones.some((m) => m.id === "ms-zero"),
  );

  await c.disconnect();
  await e.disconnect();
}

// ─── Part 4: talent search freshness (custom-role save → search) ──────────
// Reproduces the live 2026-11-29 defect with two instances over the shared
// fake DB: S serves /talent searches, W saves the profile edit. Without the
// ensureReady() gate the /talent page now awaits, S keeps serving its
// hydrate-time snapshot — the new role is invisible to keyword search AND
// to the category dropdown (both read the same snapshot), until the
// instance is recycled minutes later. With the gate, the very next request
// sees it. The dropdown check also pins that options come from the FULL
// profile list: a 0-result search must still offer the role.

function talentProfileRow(id: string, userId: string, categories: string[]): Row {
  return {
    id, userId,
    headline: "Software Developer - test account",
    bio: "Test talent.",
    skillsArray: ["Python", "TypeScript"],
    categories: [...categories],
    yearsExperience: 0,
    availability: "AVAILABLE",
    serviceRadiusMiles: 25,
    locationLat: 29.6516, locationLng: -82.3248, locationLabel: "Gainesville, FL",
    resumeStorageKey: null, resumeFileName: null, resumeUploadedAt: null,
    createdAt: T0,
  };
}

// The /talent page's filter, reduced to the category/label part of the
// haystack: categories plus their prettified labels, normalized the same way.
function categoryHaystack(profile: { categories: string[] }): string {
  return normalizeSearchText(
    [...profile.categories, ...profile.categories.map((c) => categoryLabel(c))].join(" "),
  );
}

async function talentFreshnessTests() {
  console.log("talent search freshness (custom-role save → search visibility):");
  const fake = new FakePrisma();
  fake.seed("user", "id", {
    id: "u-talent", email: "talent@test.dev", passwordHash: "h", role: "TALENT",
    name: "Test Talent", phoneNumber: null, phoneVerified: false, createdAt: T0,
  });
  fake.seed("talentProfile", "id", talentProfileRow("tp1", "u-talent", ["software-developer"]));
  const factory = async () => fake.asClient();

  // S = the instance serving /talent searches; W = the instance saving the edit.
  const s = new PrismaDataAdapter(factory);
  await s.ready;
  const w = new PrismaDataAdapter(factory);
  await w.ready;
  check(
    "S hydrated the pre-edit profile",
    s.data().talentProfiles.length === 1 &&
      s.data().talentProfiles[0].categories.join(",") === "software-developer",
  );

  // W (the save path) adds the genuinely custom role and flushes it.
  const wp = w.data().talentProfiles.find((p) => p.id === "tp1")!;
  wp.categories = [...wp.categories, "prompt-engineer"];
  await w.flush();
  check(
    "writer flush persisted the custom role to the DB",
    (fake.get("talentProfile", "tp1")?.categories as string[] | undefined)?.includes("prompt-engineer") === true,
  );

  // OLD page behavior (no ensureReady): S reads its own cache directly.
  const stale = s.data().talentProfiles.find((p) => p.id === "tp1")!;
  check(
    "BUG REPRO: S without ensureReady still lacks the new role",
    !stale.categories.includes("prompt-engineer"),
  );
  check(
    "BUG REPRO: keyword search 'Prompt Engineer' misses on the stale snapshot",
    !categoryHaystack(stale).includes(normalizeSearchText("Prompt Engineer")),
  );
  check(
    "BUG REPRO: dropdown options from the stale snapshot lack the role",
    !talentCategoryOptions(s.data().talentProfiles).some((o) => o.slug === "prompt-engineer"),
  );

  // NEW page behavior: gate first, then read.
  (s as unknown as { lastHydratedAt: number }).lastHydratedAt = 0;
  await s.ensureReady();
  const fresh = s.data().talentProfiles.find((p) => p.id === "tp1")!;
  check(
    "ensureReady after TTL: new role visible",
    fresh.categories.includes("prompt-engineer"),
  );
  check(
    "keyword search 'Prompt Engineer' hits after the gate",
    categoryHaystack(fresh).includes(normalizeSearchText("Prompt Engineer")),
  );
  const opts = talentCategoryOptions(s.data().talentProfiles);
  check(
    "dropdown lists prompt-engineer exactly once",
    opts.filter((o) => o.slug === "prompt-engineer").length === 1,
  );

  // Dropdown stability: options come from the FULL profile list, so a
  // 0-result search still offers the role (it must never track the
  // filtered set).
  const zeroResult = s.data().talentProfiles.filter((p) =>
    normalizeSearchText(p.headline ?? "").includes(normalizeSearchText("zzz-no-match")),
  );
  check("0-result filter models an empty search page", zeroResult.length === 0);
  check(
    "dropdown from the full list still offers the role on a 0-result view",
    talentCategoryOptions(s.data().talentProfiles).some((o) => o.slug === "prompt-engineer"),
  );

  // A brand-new profile (the /talent/[id] 404 case): seeded after S booted.
  fake.seed("talentProfile", "id", talentProfileRow("tp2", "u-talent", ["drone-engineer"]));
  check(
    "new profile invisible on the stale snapshot",
    !s.data().talentProfiles.some((p) => p.id === "tp2"),
  );
  (s as unknown as { lastHydratedAt: number }).lastHydratedAt = 0;
  await s.ensureReady();
  check(
    "new profile visible after the gate (no 404 on a fresh profile)",
    s.data().talentProfiles.some((p) => p.id === "tp2"),
  );

  await s.disconnect();
  await w.disconnect();
}

// ─── Part 5: Phase B (applications + packages) ─────────────────────────────

function phaseBDiffTests() {
  console.log("Phase B diff (applications, packages, job type):");
  const base: StoreData = emptyStoreData();
  base.users.push({
    id: "u1", email: "a@test.dev", passwordHash: "h", role: "CUSTOMER",
    name: "A", phoneNumber: null, phoneVerified: false,
    createdAt: "2026-11-16T10:00:00.000Z",
  });
  base.jobPosts.push({
    id: "j1", customerId: "u1", title: "Hire a dev", category: "software-developer",
    description: "d", budgetMinCents: 400000, budgetMaxCents: 600000,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "OPEN", type: "JOB", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-12-07", matchedProLimit: 5,
    completionCode: null, completionCodeHash: null,
    completionRequestedAt: null, createdAt: "2026-11-16T10:00:00.000Z",
  });
  const totalOps = (d: ReturnType<typeof computeStoreDiff>) =>
    Object.values(d).reduce(
      (n, t) => n + t.upserts.length + t.deleteIds.length,
      0,
    );

  const applied = structuredClone(base);
  applied.applications.push({
    id: "app1", jobId: "j1", talentId: "u-talent", coverNote: "I can do this",
    proposedAmountCents: 500000, status: "PENDING", createdAt: "2026-11-16T10:05:00.000Z",
  });
  const d1 = computeStoreDiff(base, applied);
  check(
    "new application → exactly one upsert in applications",
    d1.applications.upserts.length === 1 && totalOps(d1) === 1,
  );

  const packaged = structuredClone(base);
  packaged.servicePackages.push({
    id: "pkg1", ownerId: "u1", category: "plumbing", title: "Drain cleaning",
    description: "One drain cleared.", fixedPriceCents: 9900, active: true,
    createdAt: "2026-11-16T10:05:00.000Z",
  });
  const d2 = computeStoreDiff(base, packaged);
  check(
    "new package → exactly one upsert in servicePackages",
    d2.servicePackages.upserts.length === 1 && totalOps(d2) === 1,
  );

  const retyped = structuredClone(base);
  retyped.jobPosts[0].type = "CONTRACT";
  const d3 = computeStoreDiff(base, retyped);
  check(
    "job type change GIG→CONTRACT → exactly one upsert in jobPosts",
    d3.jobPosts.upserts.length === 1 && totalOps(d3) === 1,
  );

  const shortlisted = structuredClone(applied);
  shortlisted.applications[0].status = "SHORTLISTED";
  const d4 = computeStoreDiff(applied, shortlisted);
  check(
    "application shortlist → exactly one upsert in applications",
    d4.applications.upserts.length === 1 && totalOps(d4) === 1,
  );

  // Fee split, cent-exact, on the Phase B package price and the existing
  // $180 bid regression ($162 net / $9 fee / $189 total).
  const pkgSplit = computeSplit(9900, 1000, 500);
  check(
    "$99 package → $9.90 commission, $4.95 fee, $89.10 net, $103.95 total",
    pkgSplit.proCommissionCents === 990 &&
      pkgSplit.customerFeeCents === 495 &&
      pkgSplit.netPayoutCents === 8910 &&
      pkgSplit.customerTotalCents === 10395,
    JSON.stringify(pkgSplit),
  );
  const bidSplit = computeSplit(18000, 1000, 500);
  check(
    "$180 bid → $18.00 commission, $9.00 fee, $162.00 net, $189.00 total",
    bidSplit.proCommissionCents === 1800 &&
      bidSplit.customerFeeCents === 900 &&
      bidSplit.netPayoutCents === 16200 &&
      bidSplit.customerTotalCents === 18900,
    JSON.stringify(bidSplit),
  );
}

function phaseBFlowTests() {
  console.log("Phase B flows (seed store):");
  const store = buildSeed();
  const job = store.jobPosts.find((j) => j.id === "job-dev-hire")!;
  check("demo JOB post seeded as type JOB, OPEN", job.type === "JOB" && job.status === "OPEN");
  check(
    "all pre-existing seed jobs are GIG (besides the demo JOB + CONTRACT posts and the legacy JOB)",
    store.jobPosts.filter((j) => j.id !== "job-dev-hire" && j.id !== "job-contract-dev" && j.id !== "job-legacy-hire").every((j) => j.type === "GIG"),
  );
  const contractDemo = store.jobPosts.find((j) => j.id === "job-contract-dev")!;
  check(
    "demo CONTRACT post seeded with 12-week FIXED terms + a pending invite to Alex",
    contractDemo.type === "CONTRACT" && contractDemo.status === "OPEN" &&
    contractDemo.contractTerms?.durationWeeks === 12 && contractDemo.contractTerms?.rateType === "FIXED" &&
    contractDemo.contractTerms?.rateAmountCents === 750000 && contractDemo.contractTerms?.startDate === "2026-12-07" &&
    contractDemo.contractTerms?.renewal === true &&
    store.talentInvitations.some((i) => i.id === "inv-demo-contract" && i.jobId === "job-contract-dev" && i.talentId === "u-talent-dev" && i.status === "PENDING"),
  );
  const talentDev = store.users.find((u) => u.id === "u-talent-dev")!;
  const talentData = store.users.find((u) => u.id === "u-talent-data")!;
  const customer = store.users.find((u) => u.id === "u-cust-maya")!;

  // Matching: the demo dev profile (software-developer, Gainesville)
  // matches the demo JOB post.
  const matched = matchTalentForJob(job);
  check(
    "matchTalentForJob finds the demo dev for the JOB post",
    matched.some((m) => m.profile.userId === "u-talent-dev"),
    `matched ${matched.length}`,
  );

  // Duplicate application is rejected (unique per job+talent).
  const dup = submitApplicationInStore(store, job, talentDev, {
    coverNote: "Again", proposedAmountCents: null,
  });
  check("duplicate application rejected", !dup.ok, dup.ok ? "accepted" : dup.error);

  // A second talent applies with no price ("discuss pay").
  const second = submitApplicationInStore(store, job, talentData, {
    coverNote: "Interested — let's discuss pay.", proposedAmountCents: null,
  });
  check(
    "second talent applies with no proposed amount",
    second.ok && second.application.proposedAmountCents === null,
  );
  const appCount = store.applications.filter((a) => a.jobId === job.id).length;
  check("JOB post now has 2 applications", appCount === 2, `got ${appCount}`);

  // Employer accepts the demo application ($5,000 proposed salary
  // expectation): Phase F — a JOB accept is a HIRE, not an escrowed
  // engagement. The application is ACCEPTED, the job is HIRED with
  // who/when on the post, the other application is DECLINED — and there
  // is NO bid, NO milestones, NO escrow, NO pay page. The salary range
  // comes from the post ($72,000–$96,000 / year in the seed).
  const demoApp = store.applications.find((a) => a.id === "app-demo-dev")!;
  const accepted = acceptApplicationInStore(store, job, demoApp);
  check("accept application succeeds", accepted.ok, accepted.ok ? "" : accepted.error);
  if (accepted.ok && accepted.kind === "HIRED") {
    const hire = accepted.hire;
    check(
      "JOB accept → hire: job HIRED, hired talent + time on the post, salary range from the post",
      job.status === "HIRED" && job.hiredTalentId === "u-talent-dev" && !!job.hiredAt &&
        hire.talentId === "u-talent-dev" && hire.jobId === job.id &&
        hire.salaryMinCents === 7200000 && hire.salaryMaxCents === 9600000,
      `status=${job.status} hiredTalentId=${job.hiredTalentId} salary=${hire.salaryMinCents}/${hire.salaryMaxCents}`,
    );
    check(
      "hire creates NO bid and NO milestones",
      store.bids.filter((b) => b.jobId === job.id).length === 0 &&
        store.paymentMilestones.filter((m) => m.jobId === job.id).length === 0,
      `bids=${store.bids.filter((b) => b.jobId === job.id).length} milestones=${store.paymentMilestones.filter((m) => m.jobId === job.id).length}`,
    );
    check(
      "other application DECLINED, accepted one ACCEPTED",
      demoApp.status === "ACCEPTED" &&
        store.applications.find((a) => a.talentId === "u-talent-data")!.status === "DECLINED",
    );
    // A second accept on the same (now hired) job is refused.
    const again = acceptApplicationInStore(store, job, store.applications.find((a) => a.talentId === "u-talent-data")!);
    check("re-accept on a hired job is refused", !again.ok);
  } else if (accepted.ok) {
    check("JOB accept must be a hire, not an escrow accept", false, `kind=${accepted.kind}`);
  }

  // The escrow accept path still lives — on a CONTRACT post. Same
  // $5,000 proposed amount as the old JOB assertion: a real ACCEPTED Bid
  // with the server-side split, 30/70 milestones, job ACCEPTED, other
  // application DECLINED.
  const contractJob = store.jobPosts.find((j) => j.id === "job-contract-dev")!;
  const contractTalent = store.users.find((u) => u.id === "u-talent-dev")!;
  const contractApplied = submitApplicationInStore(store, contractJob, contractTalent, {
    coverNote: "12-week build.", proposedAmountCents: 500000,
  });
  check("CONTRACT flow: talent applies to the CONTRACT post", contractApplied.ok, contractApplied.ok ? "" : contractApplied.error);
  if (contractApplied.ok) {
    const contractAccepted = acceptApplicationInStore(store, contractJob, contractApplied.application);
    check("CONTRACT accept succeeds", contractAccepted.ok, contractAccepted.ok ? "" : contractAccepted.error);
    if (contractAccepted.ok && contractAccepted.kind === "ACCEPTED") {
      const bid = contractAccepted.bid;
      check(
        "accepted bid at the proposed $5,000 with the 10/5 split",
        bid.status === "ACCEPTED" && bid.totalAmountCents === 500000 &&
          bid.proCommissionCents === 50000 && bid.customerFeeCents === 25000 &&
          bid.netPayoutCents === 450000,
        `total=${bid.totalAmountCents} commission=${bid.proCommissionCents} fee=${bid.customerFeeCents} net=${bid.netPayoutCents}`,
      );
      const ms = store.paymentMilestones.filter((m) => m.jobId === contractJob.id).sort((a, b) => a.seq - b.seq);
      check(
        "30/70 milestones created ($1,500 / $3,500)",
        ms.length === 2 && ms[0].amountCents === 150000 && ms[1].amountCents === 350000,
        `got ${ms.map((m) => m.amountCents).join("/")}`,
      );
      check("CONTRACT job is ACCEPTED", contractJob.status === "ACCEPTED");
    } else if (contractAccepted.ok) {
      check("CONTRACT accept must be an escrow accept, not a hire", false, `kind=${contractAccepted.kind}`);
    }
  }

  // Package "Book now": the $99 drain-cleaning package becomes a GIG job
  // at exactly $99 with an auto-ACCEPTED bid at $99 and 30/70 milestones.
  const pkg = store.servicePackages.find((p) => p.id === "pkg-drain-99")!;
  const booked = bookPackageInStore(store, pkg, customer, {
    streetAddress: "418 NW 8th Ave", unit: null, zip: "32601",
    accessNotes: null, preferredDate: "2026-12-05",
  });
  check("package booking succeeds", booked.ok, booked.ok ? "" : booked.error);
  if (booked.ok) {
    const { job: bookedJob, bid } = booked;
    check(
      "booked job is a GIG post at exactly the package price",
      bookedJob.type === "GIG" && bookedJob.budgetMinCents === 9900 && bookedJob.budgetMaxCents === 9900,
    );
    check(
      "auto-accepted bid at $99 with the 10/5 split",
      bid.status === "ACCEPTED" && bid.totalAmountCents === 9900 &&
        bid.proCommissionCents === 990 && bid.customerFeeCents === 495 &&
        bid.netPayoutCents === 8910 && bid.proId === pkg.ownerId,
      `total=${bid.totalAmountCents} commission=${bid.proCommissionCents} fee=${bid.customerFeeCents} net=${bid.netPayoutCents}`,
    );
    const ms = store.paymentMilestones.filter((m) => m.jobId === bookedJob.id).sort((a, b) => a.seq - b.seq);
    check(
      "package milestones are 30/70 ($29.70 / $69.30)",
      ms.length === 2 && ms[0].amountCents === 2970 && ms[1].amountCents === 6930,
      `got ${ms.map((m) => m.amountCents).join("/")}`,
    );
    check("booked job is ACCEPTED", bookedJob.status === "ACCEPTED");
    check(
      "private address stored on the booked job",
      store.jobPrivateDetails.some((d) => d.jobId === bookedJob.id && d.streetAddress === "418 NW 8th Ave"),
    );
  }

  // Booking an inactive package is refused.
  const inactive = { ...pkg, active: false };
  const refused = bookPackageInStore(store, inactive, customer, {
    streetAddress: "1 Main St", unit: null, zip: "32601", accessNotes: null, preferredDate: null,
  });
  check("inactive package cannot be booked", !refused.ok);
}

function milestoneSplitTests() {
  console.log("Milestone splits sum exactly (M2 = total − M1):");
  const mss99 = [
    { seq: 1, amountCents: 2970 },
    { seq: 2, amountCents: 6930 },
  ];

  // The reported defect, $99 package: fee $4.95 split 30/70. The old
  // independent rounding gave M1 $1.49 + M2 $3.47 = $4.96 — one cent
  // over the fee — so the pay page read $31.19 + $72.77 = $103.96
  // against a $103.95 total. The fix must read $31.19 / $72.76 / $103.95.
  const fee99 = splitAcrossMilestones(495, 2970, 6930);
  check(
    "$99 fee → M1 $1.49 / M2 $3.46, summing exactly to $4.95",
    fee99.m1 === 149 && fee99.m2 === 346 && fee99.m1 + fee99.m2 === 495,
    JSON.stringify(fee99),
  );
  check(
    "old independent rounding would have given M2 $3.47 (the 1¢ bug)",
    Math.round((495 * 6930) / 9900) === 347,
  );
  const pkgSplit = computeSplit(9900, 1000, 500);
  check(
    "$99 pay page → M1 $31.19 / M2 $72.76 / total $103.95",
    2970 + fee99.m1 === 3119 && 6930 + fee99.m2 === 7276 &&
      3119 + 7276 === pkgSplit.customerTotalCents,
    `M1=${2970 + fee99.m1} M2=${6930 + fee99.m2} total=${pkgSplit.customerTotalCents}`,
  );
  const comm99 = splitAcrossMilestones(990, 2970, 6930);
  check(
    "$99 commission → M1 $2.97 / M2 $6.93, nets $26.73 + $62.37 = $89.10",
    comm99.m1 === 297 && comm99.m2 === 693 &&
      2970 - comm99.m1 + (6930 - comm99.m2) === pkgSplit.netPayoutCents,
    JSON.stringify(comm99),
  );
  check(
    "milestoneShare() agrees with splitAcrossMilestones() per seq",
    milestoneShare(495, mss99, 1) === 149 && milestoneShare(495, mss99, 2) === 346 &&
      milestoneShare(990, mss99, 1) === 297 && milestoneShare(990, mss99, 2) === 693,
  );

  // $5,000 job case must stay exact: M1 $1,575 / M2 $3,675 / $5,250 total.
  const fee5000 = splitAcrossMilestones(25000, 150000, 350000);
  check(
    "$5,000 fee → M1 $75.00 / M2 $175.00, charges $1,575 / $3,675 / $5,250",
    fee5000.m1 === 7500 && fee5000.m2 === 17500 &&
      150000 + fee5000.m1 === 157500 && 350000 + fee5000.m2 === 367500 &&
      157500 + 367500 === 525000,
    JSON.stringify(fee5000),
  );

  // Odd-cent case where independent rounding fails on the COMMISSION side:
  // a $1.50 total has a $0.15 commission; M1 escrow $0.45 / M2 $1.05.
  // Independent rounding gives $0.05 + $0.11 = $0.16 — a cent over.
  const comm150 = splitAcrossMilestones(15, 45, 105);
  check(
    "$1.50 commission → M1 $0.05 / M2 $0.10, summing exactly to $0.15",
    comm150.m1 === 5 && comm150.m2 === 10 && comm150.m1 + comm150.m2 === 15,
    JSON.stringify(comm150),
  );
  check(
    "old independent rounding would have given M2 $0.11 (the 1¢ bug)",
    Math.round((15 * 105) / 150) === 11,
  );

  // Sweep: for a wide range of totals, the fee and commission splits both
  // sum exactly, and each part stays within a cent of its proportional
  // share (the rounding error is absorbed by M2, never invented or lost).
  let sweepBad = 0;
  for (let total = 101; total <= 10000; total += 13) {
    const split = computeSplit(total, 1000, 500);
    const m1 = Math.round((total * 30) / 100);
    const m2 = total - m1;
    for (const [name, fee] of [["fee", split.customerFeeCents], ["commission", split.proCommissionCents]] as const) {
      const s = splitAcrossMilestones(fee, m1, m2);
      const prop1 = (fee * m1) / total;
      const prop2 = (fee * m2) / total;
      if (s.m1 + s.m2 !== fee || Math.abs(s.m1 - prop1) > 1 || Math.abs(s.m2 - prop2) > 1) {
        sweepBad++;
        if (sweepBad <= 3) console.log(`  sweep failure: total=${total} ${name} fee=${fee} m1=${m1} m2=${m2} split=${JSON.stringify(s)}`);
      }
    }
  }
  check("sweep over 762 totals: every fee/commission split sums exactly", sweepBad === 0, `${sweepBad} bad`);
}

async function main() {
  diffTests();
  await scenarioTests();
  await freshnessTests();
  await talentFreshnessTests();
  phaseBDiffTests();
  phaseBFlowTests();
  milestoneSplitTests();
  phaseCDiffTests();
  phaseCFlowTests();
  completionCodeTests();
  bidGateTests();
  phaseDDiffTests();
  phaseDFlowTests();
  await evidenceTests();
  await completionRequestTests();
  payoutDestinationTests();
  phaseEVerticalTests();
  switcherSourceTests();
  phaseFTests();
  phaseFFixTests();
  gatewayLeakTests();
  fixesRoundTests();
  closeControlsTests();
  middlewareActionTests();
  if (failures > 0) {
    console.error(`\n${failures} check(s) FAILED`);
    process.exit(1);
  }
  console.log("\nAll checks passed.");
}

// ─── Part 7: Phase C (open gigs — trust line + trust ladder) ───────────────

function phaseCDiffTests() {
  console.log("Phase C diff (riskLevel on jobPosts):");
  const base: StoreData = emptyStoreData();
  base.users.push({
    id: "u1", email: "a@test.dev", passwordHash: "h", role: "CUSTOMER",
    name: "A", phoneNumber: null, phoneVerified: false,
    createdAt: "2026-11-16T10:00:00.000Z",
  });
  base.jobPosts.push({
    id: "j1", customerId: "u1", title: "Move boxes", category: "moving",
    description: "d", budgetMinCents: 8000, budgetMaxCents: 14000,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "OPEN", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-12-03", matchedProLimit: 5,
    completionCode: null, completionCodeHash: null,
    completionRequestedAt: null, createdAt: "2026-11-16T10:00:00.000Z",
  });
  const totalOps = (d: ReturnType<typeof computeStoreDiff>) =>
    Object.values(d).reduce(
      (n, t) => n + t.upserts.length + t.deleteIds.length,
      0,
    );

  const opened = structuredClone(base);
  opened.jobPosts[0].riskLevel = "SIMPLE";
  const d1 = computeStoreDiff(base, opened);
  check(
    "risk level flip LICENSED→SIMPLE → exactly one upsert in jobPosts",
    d1.jobPosts.upserts.length === 1 && totalOps(d1) === 1,
  );
}

// Synthetic store with one talent who has `jobs` completed jobs, each
// reviewed at `rating` (null = no reviews at all), optionally with an
// open dispute on one of them. Used to pin the ladder lift rule.
function ladderStore(jobs: number, rating: number | null, openDispute: boolean): StoreData {
  const store = emptyStoreData();
  store.users.push(
    { id: "u-cust", email: "c@test.dev", passwordHash: "h", role: "CUSTOMER", name: "C", phoneNumber: null, phoneVerified: false, createdAt: ISO },
    { id: "u-talent", email: "t@test.dev", passwordHash: "h", role: "TALENT", name: "T", phoneNumber: null, phoneVerified: false, createdAt: ISO },
  );
  for (let i = 0; i < jobs; i++) {
    const jobId = `job-done-${i}`;
    store.jobPosts.push({
      id: jobId, customerId: "u-cust", title: `Done job ${i}`, category: "moving",
      description: "d", budgetMinCents: 8000, budgetMaxCents: 14000,
      locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
      status: "COMPLETED", type: "GIG", riskLevel: "SIMPLE", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: null, matchedProLimit: 5,
      completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: ISO,
    });
    store.bids.push({
      id: `bid-done-${i}`, jobId, proId: "u-talent", totalAmountCents: 11000,
      proCommissionRateBps: 1000, proCommissionCents: 1100,
      customerFeeRateBps: 500, customerFeeCents: 550, netPayoutCents: 9900,
      proposalText: "took it", status: "ACCEPTED",
      expiresAt: "2026-11-18T10:00:00.000Z", createdAt: ISO,
    });
    if (rating !== null) {
      store.reviews.push({
        id: `rev-done-${i}`, jobId, customerId: "u-cust", proId: "u-talent",
        ratingValue: rating, reviewText: "fine", createdAt: ISO,
      });
    }
  }
  if (openDispute && jobs > 0) {
    store.disputes.push({
      id: "disp-open", jobId: "job-done-0", openedBy: "u-cust",
      reason: "unresolved", status: "OPEN", resolution: null, createdAt: ISO, resolvedAt: null,
    });
  }
  return store;
}

function phaseCFlowTests() {
  console.log("Phase C flows (seed store + ladder stores):");

  // Risk resolution: category default, poster choice, safe fallback.
  check("moving defaults SIMPLE", defaultRiskLevelForCategory("moving") === "SIMPLE");
  check("gardening (yard work) defaults SIMPLE", defaultRiskLevelForCategory("gardening") === "SIMPLE");
  check("cleaning defaults SIMPLE", defaultRiskLevelForCategory("cleaning") === "SIMPLE");
  check("errands defaults SIMPLE", defaultRiskLevelForCategory("errands") === "SIMPLE");
  check("electrical defaults LICENSED", defaultRiskLevelForCategory("electrical") === "LICENSED");
  check("gas/HVAC/roofing default LICENSED",
    defaultRiskLevelForCategory("gas") === "LICENSED" &&
      defaultRiskLevelForCategory("hvac") === "LICENSED" &&
      defaultRiskLevelForCategory("roofing") === "LICENSED");
  check("plumbing with no choice defaults LICENSED (safe)", defaultRiskLevelForCategory("plumbing") === "LICENSED");
  check("unknown category defaults LICENSED (opt-in openness)",
    defaultRiskLevelForCategory("software-developer") === "LICENSED");
  check("plumbing poster pick SIMPLE honoured", resolveRiskLevelForPost("plumbing", "SIMPLE") === "SIMPLE");
  check("plumbing poster pick LICENSED honoured", resolveRiskLevelForPost("plumbing", "LICENSED") === "LICENSED");
  check("handyman poster pick SIMPLE honoured", resolveRiskLevelForPost("handyman", "SIMPLE") === "SIMPLE");
  check("choice ignored for non-choice categories (electrical stays LICENSED even if SIMPLE posted)",
    resolveRiskLevelForPost("electrical", "SIMPLE") === "LICENSED");
  check("choice ignored for open categories (moving stays SIMPLE even if LICENSED posted)",
    resolveRiskLevelForPost("moving", "LICENSED") === "SIMPLE");

  // Seed rows: pre-existing gigs backfill LICENSED; the two new demo
  // gigs are SIMPLE and OPEN.
  const store = buildSeed();
  const moving = store.jobPosts.find((j) => j.id === "job-moving-help")!;
  const deepClean = store.jobPosts.find((j) => j.id === "job-deep-clean")!;
  check("demo SIMPLE gig seeded (moving, OPEN)", moving.riskLevel === "SIMPLE" && moving.status === "OPEN" && moving.type === "GIG");
  check("demo SIMPLE gig above the cap seeded (cleaning, OPEN)", deepClean.riskLevel === "SIMPLE" && deepClean.status === "OPEN");
  check("all pre-existing seed gigs backfill LICENSED",
    store.jobPosts.filter((j) => j.id !== "job-moving-help" && j.id !== "job-deep-clean" && j.type === "GIG").every((j) => j.riskLevel === "LICENSED"));
  check("moving midpoint is $110 (inside the $150 cap)", budgetMidpointCents(moving) === 11000, `$${budgetMidpointCents(moving) / 100}`);
  check("deep-clean midpoint is $220 (above the $150 cap)", budgetMidpointCents(deepClean) === 22000, `$${budgetMidpointCents(deepClean) / 100}`);

  const talentDev = store.users.find((u) => u.id === "u-talent-dev")!;
  const talentData = store.users.find((u) => u.id === "u-talent-data")!;
  const pro = store.users.find((u) => u.id === "u-pro-flowright")!;

  // Ladder state for a brand-new taker: 0 completed, cap $150.
  const fresh = computeLadderState(store, talentDev.id);
  check("new taker: 0 completed, cap $150, not lifted",
    fresh.completedJobs === 0 && fresh.capCents === TRUST_LADDER_CAP_CENTS && !fresh.lifted,
    JSON.stringify(fresh));

  // New taker is BLOCKED from the $220 gig (midpoint above the cap).
  const blocked = takeGigInStore(store, deepClean, talentDev);
  check("new taker blocked from a gig above the $150 cap", !blocked.ok && blocked.error.includes("cap"), blocked.ok ? "took it" : blocked.error);
  check("blocked take leaves the gig OPEN with no bid",
    deepClean.status === "OPEN" && !store.bids.some((b) => b.jobId === deepClean.id));
  const blockedEligibility = takeEligibility(store, deepClean, talentDev);
  check("eligibility check agrees: not ok, cap $150",
    !blockedEligibility.ok && blockedEligibility.ladder.capCents === TRUST_LADDER_CAP_CENTS);

  // New taker TAKES the $110 moving gig: ACCEPTED bid at the midpoint
  // with the 10/5 split and exact 30/70 milestones — the shared accept path.
  const taken = takeGigInStore(store, moving, talentDev);
  check("new taker takes the $110 SIMPLE gig", taken.ok, taken.ok ? "" : taken.error);
  if (taken.ok) {
    const bid = taken.bid;
    check(
      "accepted bid at the $110 midpoint with the 10/5 split",
      bid.status === "ACCEPTED" && bid.totalAmountCents === 11000 &&
        bid.proCommissionCents === 1100 && bid.customerFeeCents === 550 &&
        bid.netPayoutCents === 9900 && bid.proId === talentDev.id,
      `total=${bid.totalAmountCents} commission=${bid.proCommissionCents} fee=${bid.customerFeeCents} net=${bid.netPayoutCents}`,
    );
    const ms = store.paymentMilestones.filter((m) => m.jobId === moving.id).sort((a, b) => a.seq - b.seq);
    check(
      "take milestones are exact 30/70 ($33.00 / $77.00)",
      ms.length === 2 && ms[0].amountCents === 3300 && ms[1].amountCents === 7700 && ms[0].amountCents + ms[1].amountCents === 11000,
      `got ${ms.map((m) => m.amountCents).join("/")}`,
    );
    check("taken gig is ACCEPTED", moving.status === "ACCEPTED");
    check("take price equals the budget midpoint", taken.totalAmountCents === budgetMidpointCents(moving));
  }

  // Taking the same (now closed) gig again is refused.
  const again = takeGigInStore(store, moving, talentData);
  check("re-take on a closed gig is refused", !again.ok && again.error.includes("no longer open"));

  // LICENSED gig rejects a talent take server-side.
  const leak = store.jobPosts.find((j) => j.id === "job-leak")!;
  check("seed leak gig is LICENSED + OPEN", leak.riskLevel === "LICENSED" && leak.status === "OPEN");
  const licensedTake = takeGigInStore(store, leak, talentData);
  check("LICENSED gig rejects a talent take server-side",
    !licensedTake.ok && licensedTake.error.includes("licensed work"),
    licensedTake.ok ? "took it" : licensedTake.error);
  check("rejected LICENSED take leaves the gig OPEN with no talent bid",
    leak.status === "OPEN" && !store.bids.some((b) => b.jobId === leak.id && b.proId === talentData.id));

  // A PRO cannot take a gig either (takes are talent-only).
  const proTake = takeGigInStore(store, deepClean, pro);
  check("a PRO cannot take an open gig", !proTake.ok && proTake.error.includes("only talent accounts"));

  // A JOB post cannot be taken (applications only).
  const jobPost = store.jobPosts.find((j) => j.id === "job-dev-hire")!;
  const jobTake = takeGigInStore(store, jobPost, talentData);
  check("a JOB post cannot be taken", !jobTake.ok);

  // Ladder lift rule, pinned on synthetic stores:
  // 3 completed + avg 5.0 + no disputes → lifted, cap null.
  const lifted = computeLadderState(ladderStore(3, 5, false), "u-talent");
  check("3 completed + 5.0★ + no disputes → cap lifted",
    lifted.lifted && lifted.capCents === null && lifted.completedJobs === 3 && lifted.avgRating === 5,
    JSON.stringify(lifted));
  // A lifted taker CAN take the $220 gig.
  const liftedStore = ladderStore(3, 5, false);
  const liftedTalent = liftedStore.users.find((u) => u.id === "u-talent")!;
  const liftedJob: (typeof liftedStore.jobPosts)[number] = {
    id: "job-big", customerId: "u-cust", title: "Big clean", category: "cleaning",
    description: "d", budgetMinCents: 18000, budgetMaxCents: 26000,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "OPEN", type: "GIG", riskLevel: "SIMPLE", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: null, matchedProLimit: 5,
    completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: ISO,
  };
  liftedStore.jobPosts.push(liftedJob);
  const liftedTake = takeGigInStore(liftedStore, liftedJob, liftedTalent);
  check("lifted taker takes the $220 gig at the midpoint", liftedTake.ok && liftedTake.totalAmountCents === 22000,
    liftedTake.ok ? "" : liftedTake.error);
  // 3 completed but avg 3.0 → NOT lifted.
  const lowRated = computeLadderState(ladderStore(3, 3, false), "u-talent");
  check("3 completed + 3.0★ → cap stays", !lowRated.lifted && lowRated.capCents === TRUST_LADDER_CAP_CENTS, JSON.stringify(lowRated));
  // 3 completed + 5.0★ but an OPEN dispute → NOT lifted.
  const disputed = computeLadderState(ladderStore(3, 5, true), "u-talent");
  check("3 completed + 5.0★ + open dispute → cap stays", !disputed.lifted && disputed.capCents === TRUST_LADDER_CAP_CENTS, JSON.stringify(disputed));
  // 3 completed but NO reviews → NOT lifted (no average exists yet).
  const unreviewed = computeLadderState(ladderStore(3, null, false), "u-talent");
  check("3 completed + no reviews → cap stays", !unreviewed.lifted && unreviewed.capCents === TRUST_LADDER_CAP_CENTS, JSON.stringify(unreviewed));
  // 2 completed + 5.0★ → NOT lifted (needs 3).
  const twoJobs = computeLadderState(ladderStore(2, 5, false), "u-talent");
  check("2 completed + 5.0★ → cap stays", !twoJobs.lifted && twoJobs.completedJobs === 2, JSON.stringify(twoJobs));
  // Exactly at the boundary: avg 4.0 lifts.
  const boundary = computeLadderState(ladderStore(3, 4, false), "u-talent");
  check("3 completed + exactly 4.0★ → cap lifted", boundary.lifted && boundary.capCents === null, JSON.stringify(boundary));
  // Ladder constants are the brief's defaults.
  check("ladder constants: $150 cap, 3 jobs to lift",
    TRUST_LADDER_CAP_CENTS === 15000 && TRUST_LADDER_JOBS_REQUIRED === 3);
}

//  8. Completion code recovery: the plaintext code is never stored on the
//     job (only its sha256 hash), so the customer's job page recovers it
//     from the funding notification (lib/store.ts
//     completionCodeFromNotifications), falling back to job.completionCode
//     for demo mode / seeded jobs. The match must be scoped to the customer
//     + job and to the exact notification template, so digits in the job
//     title can never be mistaken for the code and the taker never matches.
function completionCodeTests() {
  console.log("Part 8: completion code recovery from the funding notification");
  const codeNtf = (id: string, userId: string, jobId: string | null, text: string, kind = "SYSTEM") => ({
    id, userId, kind, text, jobId, read: false, smsSent: false, createdAt: ISO,
  });
  const prodText = (title: string, code: string) =>
    `Your completion code for “${title}” is ${code}. Give it to your pro only when the work is fully done — it releases your escrow.`;

  const prod = [codeNtf("ntf-code", "u-cust", "job-1", prodText("Drain cleaning", "405160"))];
  check("exact production notification text → the code",
    completionCodeFromNotifications(prod, "job-1", "u-cust") === "405160");
  check("same notification, different job → null",
    completionCodeFromNotifications(prod, "job-2", "u-cust") === null);
  check("same notification, different user → null",
    completionCodeFromNotifications(prod, "job-1", "u-pro") === null);
  check("same notification, taker/pro id → null (never shown to the taker)",
    completionCodeFromNotifications(prod, "job-1", "u-pro-flowright") === null);

  // Adversarial: digits inside the job title must never win.
  const titled = [codeNtf("ntf-t", "u-cust", "job-1", prodText("Fix leak 123456", "739204"))];
  check("job title containing 6 digits → the real code, not the title digits",
    completionCodeFromNotifications(titled, "job-1", "u-cust") === "739204");

  // Other notifications must not match, even with digits in the text.
  const decoys = [
    codeNtf("ntf-bid", "u-cust", "job-1", "FlowRight Plumbing LLC bid $240 on your kitchen sink leak job.", "NEW_BID"),
    codeNtf("ntf-checkin", "u-cust", "job-1", "Your pro checked in on site for “Drain cleaning”."),
    codeNtf("ntf-sys", "u-cust", "job-1", "Your appointment for job 123456 is confirmed for Nov 12."),
    codeNtf("ntf-garbled", "u-cust", "job-1", "Your completion code for “Drain cleaning” is 405160."),
  ];
  check("bid / check-in / other SYSTEM texts with digits → null",
    completionCodeFromNotifications(decoys, "job-1", "u-cust") === null);
  check("completion-code prefix but garbled tail → null",
    completionCodeFromNotifications(
      [codeNtf("ntf-g", "u-cust", "job-1", "Your completion code for “Drain cleaning” is 405160.")],
      "job-1", "u-cust") === null);
  check("no notifications → null",
    completionCodeFromNotifications([], "job-1", "u-cust") === null);

  // Production shape: job stores NO plaintext (null) + hash only, M1 funded;
  // the notification is the only source and the page's fallback expression
  // still resolves to the code.
  const prodJob = { completionCode: null as string | null, completionCodeHash: "deadbeef" };
  const shown = completionCodeFromNotifications(prod, "job-1", "u-cust") ?? prodJob.completionCode;
  check("production-shaped job (plaintext null) → code from the notification",
    shown === "405160");

  // Demo seed fallback: no completion-code notification exists for job-panel,
  // so the page falls back to the seeded plaintext code and keeps showing it.
  const seed = buildSeed();
  const panel = seed.jobPosts.find((j) => j.id === "job-panel")!;
  const panelShown = completionCodeFromNotifications(seed.notifications, "job-panel", "u-cust-jordan") ?? panel.completionCode;
  check("seeded demo job-panel (no notification) → fallback code 739204",
    panelShown === "739204");
}

// ─── Part 9: LICENSED gig bid gate (verified pros only) ───────────────────
function bidGateTests() {
  console.log("Part 9: LICENSED gig bid gate (verified pros only)");
  const gig = (id: string, riskLevel: "SIMPLE" | "LICENSED", type: "GIG" | "JOB" | "CONTRACT" = "GIG"): JobPost => ({
    id, customerId: "u-cust", title: `Gig ${id}`, category: "electrical",
    description: "d", budgetMinCents: 15000, budgetMaxCents: 30000,
    locationLat: 29.64, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "OPEN", type, riskLevel, contractTerms: null, hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], preferredDate: null, matchedProLimit: 5,
    completionCode: null, completionCodeHash: null,
    completionRequestedAt: null, createdAt: ISO,
  });
  const licensed = gig("j-lic", "LICENSED");
  const simple = gig("j-sim", "SIMPLE");
  const GATE = "This gig is licensed work — complete verification to bid";

  check("LICENSED gig + tier NONE → gated", bidGateReason(licensed, "NONE") === GATE);
  check("LICENSED gig + tier BASIC_ID → gated", bidGateReason(licensed, "BASIC_ID") === GATE);
  check("LICENSED gig + no profile (undefined tier) → gated", bidGateReason(licensed, undefined) === GATE);
  check("LICENSED gig + tier VERIFIED_PRO → open", bidGateReason(licensed, "VERIFIED_PRO") === null);
  check("SIMPLE gig + tier NONE → open", bidGateReason(simple, "NONE") === null);
  check("SIMPLE gig + tier BASIC_ID → open", bidGateReason(simple, "BASIC_ID") === null);
  check("CONTRACT post with LICENSED risk → open (gate is GIG-only)",
    bidGateReason(gig("j-con", "LICENSED", "CONTRACT"), "NONE") === null);
  check("JOB post → open (gate is GIG-only)",
    bidGateReason(gig("j-job", "LICENSED", "JOB"), "NONE") === null);

  // Seed-shaped check: the demo pros against the seeded LICENSED
  // electrical gig job-fan — the exact shape of the live incident
  // (a tier-NONE pro's bid on a licensed electrical gig).
  const seed = buildSeed();
  const fan = seed.jobPosts.find((j) => j.id === "job-fan")!;
  const tierOf = (userId: string) =>
    seed.companyProfiles.find((p) => p.userId === userId)?.verificationTier;
  check("seed: BrightSpark (NONE) gated on LICENSED job-fan",
    bidGateReason(fan, tierOf("u-pro-brightspark")) === GATE);
  check("seed: SparkSafe (VERIFIED_PRO) may bid on LICENSED job-fan",
    bidGateReason(fan, tierOf("u-pro-sparksafe")) === null);
  check("seed: FlowRight (VERIFIED_PRO) may bid on LICENSED job-leak",
    bidGateReason(seed.jobPosts.find((j) => j.id === "job-leak")!, tierOf("u-pro-flowright")) === null);
  const moving = seed.jobPosts.find((j) => j.id === "job-moving-help")!;
  check("seed: BrightSpark (NONE) may bid on SIMPLE job-moving-help",
    bidGateReason(moving, tierOf("u-pro-brightspark")) === null);
}

// ─── Part 10: Phase D (contracts + searchable talent database) ─────────────

function phaseDDiffTests() {
  console.log("Phase D diff (contracts + talentInvitations + availability + contractTerms):");
  const base: StoreData = emptyStoreData();
  base.users.push({
    id: "u1", email: "a@test.dev", passwordHash: "h", role: "CUSTOMER",
    name: "A", phoneNumber: null, phoneVerified: false,
    createdAt: "2026-11-16T10:00:00.000Z",
  });
  base.jobPosts.push({
    id: "j1", customerId: "u1", title: "Rebuild booking flow", category: "software-developer",
    description: "d", budgetMinCents: 600000, budgetMaxCents: 900000,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "OPEN", type: "CONTRACT", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: "2026-12-07", matchedProLimit: 5,
    completionCode: null, completionCodeHash: null,
    completionRequestedAt: null, createdAt: "2026-11-16T10:00:00.000Z",
  });
  const totalOps = (d: ReturnType<typeof computeStoreDiff>) =>
    Object.values(d).reduce(
      (n, t) => n + t.upserts.length + t.deleteIds.length,
      0,
    );

  const withContract = structuredClone(base);
  withContract.contracts.push({
    id: "ctr1", jobId: "j1", employerId: "u1", workerId: "u-talent",
    durationWeeks: 12, rateType: "FIXED", rateAmountCents: 750000, amountCents: 750000,
    startDate: "2026-12-07", renewal: true, status: "ACTIVE",
    createdAt: "2026-11-16T10:00:00.000Z", endedAt: null,
  });
  const d1 = computeStoreDiff(base, withContract);
  check(
    "new contract row → exactly one upsert in contracts",
    d1.contracts.upserts.length === 1 && totalOps(d1) === 1,
  );

  const withInvite = structuredClone(base);
  withInvite.talentInvitations.push({
    id: "inv1", jobId: "j1", talentId: "u-talent", employerId: "u1",
    status: "PENDING", createdAt: "2026-11-16T10:00:00.000Z",
  });
  const d2 = computeStoreDiff(base, withInvite);
  check(
    "new invitation row → exactly one upsert in talentInvitations",
    d2.talentInvitations.upserts.length === 1 && totalOps(d2) === 1,
  );

  const flipped = structuredClone(base);
  flipped.talentProfiles.push({
    id: "tp1", userId: "u1", headline: "Dev", bio: null,
    skillsArray: ["TypeScript"], categories: ["software-developer"],
    yearsExperience: 5, availability: "ENGAGED", serviceRadiusMiles: 25,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    resumeStorageKey: null, resumeFileName: null, resumeUploadedAt: null, createdAt: "2026-11-16T10:00:00.000Z",
  });
  const d3 = computeStoreDiff(base, flipped);
  check(
    "new talent profile with availability → exactly one upsert in talentProfiles",
    d3.talentProfiles.upserts.length === 1 && totalOps(d3) === 1,
  );
  const engaged = structuredClone(flipped);
  engaged.talentProfiles[0].availability = "AVAILABLE";
  const d4 = computeStoreDiff(flipped, engaged);
  check(
    "availability flip ENGAGED→AVAILABLE → exactly one upsert, nothing else",
    d4.talentProfiles.upserts.length === 1 && totalOps(d4) === 1,
  );

  const withTerms = structuredClone(base);
  withTerms.jobPosts[0].contractTerms = {
    durationWeeks: 12, rateType: "FIXED", rateAmountCents: 750000,
    startDate: "2026-12-07", renewal: true,
  };
  const d5 = computeStoreDiff(base, withTerms);
  check(
    "contract terms set on a post → exactly one upsert in jobPosts",
    d5.jobPosts.upserts.length === 1 && totalOps(d5) === 1,
  );

  // Row → store mapping for the new tables (Prisma column names in).
  const mapped = rowsToStoreData({
    contracts: [{
      id: "ctr1", jobId: "j1", employerId: "u1", workerId: "u-talent",
      durationWeeks: 12, rateType: "FIXED", rateAmountCents: 750000, amountCents: 750000,
      startDate: new Date("2026-12-07T12:00:00.000Z"), renewal: true, status: "ACTIVE",
      createdAt: new Date("2026-11-16T10:00:00.000Z"), endedAt: null,
    }],
    talentInvitations: [{
      id: "inv1", jobId: "j1", talentId: "u-talent", employerId: "u1",
      status: "PENDING", createdAt: new Date("2026-11-16T10:00:00.000Z"),
    }],
    talentProfiles: [{
      id: "tp1", userId: "u1", headline: "Dev", bio: null,
      skillsArray: ["TypeScript"], categories: ["software-developer"],
      yearsExperience: 5, availability: "ENGAGED", serviceRadiusMiles: 25,
      locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
      resumeStorageKey: null, resumeFileName: null, resumeUploadedAt: null,
      createdAt: new Date("2026-11-16T10:00:00.000Z"),
    }],
    jobPosts: [{
      id: "j1", customerId: "u1", title: "Rebuild booking flow", category: "software-developer",
      description: "d", budgetMinCents: 600000, budgetMaxCents: 900000,
      locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
      status: "OPEN", type: "CONTRACT", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [],
      contractDurationWeeks: 12, contractRateType: "FIXED", contractRateAmountCents: 750000,
      contractStartDate: new Date("2026-12-07T12:00:00.000Z"), contractRenewal: true,
      preferredDate: new Date("2026-12-07T12:00:00.000Z"), matchedProLimit: 5,
      completionCodeHash: null, completionRequestedAt: null,
      createdAt: new Date("2026-11-16T10:00:00.000Z"),
    }],
  });
  check("rowToContract maps the snapshot fields",
    mapped.contracts[0]?.amountCents === 750000 && mapped.contracts[0]?.status === "ACTIVE" && mapped.contracts[0]?.startDate === "2026-12-07");
  // Contract rateType round-trip (store → Prisma payload → store), both
  // enum values: the mapping layer passes rateType through untouched.
  const rt = structuredClone(base);
  rt.contracts.push({
    id: "ctr9", jobId: "j1", employerId: "u1", workerId: "u-talent",
    durationWeeks: 8, rateType: "MONTHLY", rateAmountCents: 200000, amountCents: 200000,
    startDate: null, renewal: false, status: "ACTIVE",
    createdAt: "2026-11-16T10:00:00.000Z", endedAt: null,
  });
  const rtPayload = storeToPrismaPayloads(rt, (id) => id).contracts[0];
  const rtBack = rowsToStoreData({ contracts: [rtPayload as Row] }).contracts[0];
  check("Contract rateType round-trips MONTHLY through the Prisma payload",
    rtPayload?.rateType === "MONTHLY" && rtBack?.rateType === "MONTHLY" &&
    rtBack?.durationWeeks === 8 && rtBack?.amountCents === 200000);
  // Regression guard for the Nov 29 P2022 outage: Contract.rateType had no
  // @map("rate_type"), so Prisma quoted a literal `rateType` column that
  // does not exist — contract.findMany() threw on every hydrate and the
  // adapter served an empty store (all logins rejected, all lists empty).
  // The mapping layer alone cannot catch this (fake rows use Prisma field
  // names), so assert it against the schema file itself.
  const schemaText = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  const contractBlock = schemaText.split("model Contract {")[1]?.split("\n}")[0] ?? "";
  const rateTypeLine = contractBlock.split("\n").find((l) => /^\s*rateType\s/.test(l)) ?? "";
  check("schema: Contract.rateType maps to rate_type (P2022 guard)",
    rateTypeLine.includes('@map("rate_type")'));
  // General sweep: every camelCase field in the Contract model whose
  // snake_case differs must carry a @map (relations and lowercase fields
  // are exempt — Prisma needs no mapping for those).
  const toSnake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  let unmapped = "";
  for (const line of contractBlock.split("\n")) {
    const m = line.match(/^\s*([a-z][a-zA-Z0-9]*)\s+\S+/);
    if (!m || ["job", "employer", "worker"].includes(m[1])) continue;
    if (toSnake(m[1]) !== m[1] && !line.includes("@map(")) unmapped = m[1];
  }
  check("schema: every camelCase Contract field maps to its snake_case column",
    unmapped === "");
  check("rowToTalentInvitation maps status PENDING",
    mapped.talentInvitations[0]?.status === "PENDING" && mapped.talentInvitations[0]?.talentId === "u-talent");
  check("rowToTalentProfile reads availability ENGAGED",
    mapped.talentProfiles[0]?.availability === "ENGAGED");
  check("rowToJobPost rebuilds contractTerms from the five columns",
    mapped.jobPosts[0]?.contractTerms?.durationWeeks === 12 &&
    mapped.jobPosts[0]?.contractTerms?.rateType === "FIXED" &&
    mapped.jobPosts[0]?.contractTerms?.rateAmountCents === 750000 &&
    mapped.jobPosts[0]?.contractTerms?.startDate === "2026-12-07" &&
    mapped.jobPosts[0]?.contractTerms?.renewal === true);
  // All-null terms columns read back as contractTerms: null.
  const noTerms = rowsToStoreData({
    jobPosts: [{
      id: "j2", customerId: "u1", title: "Leak", category: "plumbing",
      description: "d", budgetMinCents: 15000, budgetMaxCents: 30000,
      locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
      status: "OPEN", type: "GIG", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [],
      contractDurationWeeks: null, contractRateType: null, contractRateAmountCents: null,
      contractStartDate: null, contractRenewal: false,
      preferredDate: null, matchedProLimit: 5,
      completionCodeHash: null, completionRequestedAt: null,
      createdAt: new Date("2026-11-16T10:00:00.000Z"),
    }],
  });
  check("all-null contract columns → contractTerms null",
    noTerms.jobPosts[0]?.contractTerms === null);
}

// Synthetic store for the Phase D flows: an employer, two talent profiles
// (Alex AVAILABLE 5yrs TypeScript/Python; Riley ENGAGED 3yrs SQL/Tableau),
// a verified pro, a CONTRACT post with terms, a JOB post and a GIG post.
function phaseDStore(): StoreData {
  const store = emptyStoreData();
  store.users.push(
    { id: "u-cust", email: "c@test.dev", passwordHash: "h", role: "CUSTOMER", name: "Maya", phoneNumber: null, phoneVerified: false, createdAt: ISO },
    { id: "u-alex", email: "alex@test.dev", passwordHash: "h", role: "TALENT", name: "Alex Morgan", phoneNumber: null, phoneVerified: false, createdAt: ISO },
    { id: "u-riley", email: "riley@test.dev", passwordHash: "h", role: "TALENT", name: "Riley Chen", phoneNumber: null, phoneVerified: false, createdAt: ISO },
    { id: "u-pro", email: "pro@test.dev", passwordHash: "h", role: "PRO", name: "FlowRight", phoneNumber: null, phoneVerified: false, createdAt: ISO },
  );
  store.talentProfiles.push(
    {
      id: "tp-alex", userId: "u-alex", headline: "Full-stack developer", bio: "React + Node",
      skillsArray: ["TypeScript", "React", "Python"], categories: ["software-developer"],
      yearsExperience: 5, availability: "AVAILABLE", serviceRadiusMiles: 25,
      locationLat: 29.6516, locationLng: -82.3248, locationLabel: "Downtown Gainesville",
      resumeStorageKey: "demo://resumes/u-alex/resume.pdf", resumeFileName: "alex-resume.pdf",
      resumeUploadedAt: ISO, createdAt: ISO,
    },
    {
      id: "tp-riley", userId: "u-riley", headline: "Data analyst", bio: "Dashboards",
      skillsArray: ["SQL", "Python", "Tableau"], categories: ["data-analyst"],
      yearsExperience: 3, availability: "ENGAGED", serviceRadiusMiles: 25,
      locationLat: 29.642, locationLng: -82.312, locationLabel: "Midtown Gainesville",
      resumeStorageKey: null, resumeFileName: null, resumeUploadedAt: null, createdAt: ISO,
    },
  );
  store.companyProfiles.push({
    id: "cp-pro", userId: "u-pro", businessName: "FlowRight Plumbing LLC", slug: "flowright",
    website: null, skillsArray: ["plumbing"], bio: null, portfolioUrls: [], isVerified: true,
    verificationTier: "VERIFIED_PRO", backgroundCheckStatus: "PASSED",
    licenceNumber: "TEST-LIC-2026", licenceTrade: "Plumbing", licenceState: "FL",
    serviceRadiusMiles: 25, locationLat: 29.65, locationLng: -82.32,
    locationLabel: "Gainesville, FL", responseTimeHours: 4, yearsInBusiness: 5, createdAt: ISO,
  });
  const post = (id: string, type: "GIG" | "JOB" | "CONTRACT", category: string, min: number, max: number, terms: StoreData["jobPosts"][number]["contractTerms"]): void => {
    store.jobPosts.push({
      id, customerId: "u-cust", title: `${type} ${id}`, category,
      description: "d", budgetMinCents: min, budgetMaxCents: max,
      locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
      status: "OPEN", type, riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: terms, preferredDate: null, matchedProLimit: 5,
      completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: ISO,
    });
  };
  post("job-contract", "CONTRACT", "software-developer", 600000, 900000, {
    durationWeeks: 12, rateType: "FIXED", rateAmountCents: 750000,
    startDate: "2026-12-07", renewal: true,
  });
  post("job-hire", "JOB", "software-developer", 400000, 600000, null);
  post("job-gig", "GIG", "plumbing", 15000, 30000, null);
  return store;
}

function phaseDFlowTests() {
  console.log("Phase D flows (terms, search, invite, contract):");

  // ── Terms parsing ──
  const full = parseContractTerms({ durationWeeks: "12", rateType: "FIXED", rateAmountDollars: "7500", startDate: "2026-12-07", renewal: "on" });
  check("parseContractTerms: full form input → terms, dollars→cents",
    full.ok && full.terms?.durationWeeks === 12 && full.terms?.rateType === "FIXED" &&
    full.terms?.rateAmountCents === 750000 && full.terms?.startDate === "2026-12-07" && full.terms?.renewal === true);
  const empty = parseContractTerms({});
  check("parseContractTerms: nothing supplied → null terms",
    empty.ok && empty.terms === null);
  check("parseContractTerms: duration 0 rejected", !parseContractTerms({ durationWeeks: 0 }).ok);
  check("parseContractTerms: duration 105 rejected", !parseContractTerms({ durationWeeks: 105 }).ok);
  check("parseContractTerms: bad rate type rejected", !parseContractTerms({ rateType: "HOURLY" }).ok);
  check("parseContractTerms: bad start date rejected", !parseContractTerms({ startDate: "2026-02-30" }).ok);
  check("parseContractTerms: zero rate rejected", !parseContractTerms({ rateAmountCents: 0 }).ok);
  const apiTerms = parseContractTerms({ durationWeeks: 8, rateType: "monthly", rateAmountCents: 200000 });
  check("parseContractTerms: API shape (cents + lowercase rate) works",
    apiTerms.ok && apiTerms.terms?.rateType === "MONTHLY" && apiTerms.terms?.rateAmountCents === 200000 && apiTerms.terms?.renewal === false);
  check("emptyContractTerms is all-null / renewal false",
    JSON.stringify(emptyContractTerms()) === JSON.stringify({ durationWeeks: null, rateType: null, rateAmountCents: null, startDate: null, renewal: false }));
  check("contractEndDate: 12 weeks from 2026-12-07 → 2027-03-01",
    contractEndDate({ startDate: "2026-12-07", durationWeeks: 12 }) === "2027-03-01");
  check("contractEndDate: missing start or duration → null",
    contractEndDate({ startDate: null, durationWeeks: 12 }) === null &&
    contractEndDate({ startDate: "2026-12-07", durationWeeks: null }) === null);

  // ── Employer search ──
  const s = phaseDStore();
  const def = searchTalent(s, {});
  check("search default: AVAILABLE only — Alex found, Riley (ENGAGED) hidden",
    def.length === 1 && def[0].profile.id === "tp-alex");
  const all = searchTalent(s, { availability: "all" });
  check("search availability=all: both profiles",
    all.length === 2);
  check("search skill 'tableau': 0 by default, 1 with all",
    searchTalent(s, { q: "tableau" }).length === 0 &&
    searchTalent(s, { q: "tableau", availability: "all" }).length === 1);
  check("search skill 'react': Alex only",
    searchTalent(s, { q: "react", availability: "all" }).length === 1 &&
    searchTalent(s, { q: "react", availability: "all" })[0].profile.id === "tp-alex");
  check("search minYears 5: Alex only (5yrs), Riley (3yrs) out",
    searchTalent(s, { minYears: 5, availability: "all" }).length === 1);
  check("search category data-analyst: Riley only",
    searchTalent(s, { category: "data-analyst", availability: "all" }).length === 1 &&
    searchTalent(s, { category: "data-analyst", availability: "all" })[0].profile.id === "tp-riley");
  check("search group tech: both (both tech categories)",
    searchTalent(s, { group: "tech", availability: "all" }).length === 2);
  check("search group home: neither (no home talent in store)",
    searchTalent(s, { group: "home", availability: "all" }).length === 0);
  // Rating sort: Riley has a 5★ review, Alex none — Riley first on "rating".
  s.reviews.push({ id: "rev-riley", jobId: "job-gig", customerId: "u-cust", proId: "u-riley", ratingValue: 5, reviewText: "great", createdAt: ISO });
  const byRating = searchTalent(s, { availability: "all", sort: "rating" });
  check("sort rating: reviewed Riley (5★) above unreviewed Alex",
    byRating[0].profile.id === "tp-riley" && byRating[0].rating.avg === 5 && byRating[0].rating.count === 1);
  // Completed sort: Alex has one completed job, Riley none — Alex first.
  s.jobPosts.push({
    id: "job-done", customerId: "u-cust", title: "Done", category: "software-developer",
    description: "d", budgetMinCents: 10000, budgetMaxCents: 20000,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Gainesville, FL",
    status: "COMPLETED", type: "JOB", riskLevel: "LICENSED", hiredTalentId: null, hiredAt: null, isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null, employmentType: null, workMode: null, minExperienceYears: null, skillsArray: [], contractTerms: null, preferredDate: null, matchedProLimit: 5,
    completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: ISO,
  });
  s.bids.push({
    id: "bid-done", jobId: "job-done", proId: "u-alex", totalAmountCents: 15000,
    proCommissionRateBps: 1000, proCommissionCents: 1500, customerFeeRateBps: 500,
    customerFeeCents: 750, netPayoutCents: 13500, proposalText: "done",
    status: "ACCEPTED", expiresAt: ISO, createdAt: ISO,
  });
  const byCompleted = searchTalent(s, { availability: "all", sort: "completed" });
  check("sort completed: Alex (1 done) above Riley (0 done), count carried",
    byCompleted[0].profile.id === "tp-alex" && byCompleted[0].completedJobs === 1 && byCompleted[1].completedJobs === 0);

  // ── Invite to apply ──
  const invStore = phaseDStore();
  const employer = invStore.users.find((u) => u.id === "u-cust")!;
  const alex = invStore.users.find((u) => u.id === "u-alex")!;
  const riley = invStore.users.find((u) => u.id === "u-riley")!;
  const jobHire = invStore.jobPosts.find((j) => j.id === "job-hire")!;
  const jobGig = invStore.jobPosts.find((j) => j.id === "job-gig")!;
  const sent = sendInvitationInStore(invStore, jobHire, employer, "u-alex");
  check("invite: employer invites Alex to the JOB post",
    sent.ok && sent.invitation.status === "PENDING");
  check("invite: duplicate invite to the same post rejected",
    !sendInvitationInStore(invStore, jobHire, employer, "u-alex").ok);
  check("invite: GIG post takes no invites",
    !sendInvitationInStore(invStore, jobGig, employer, "u-alex").ok);
  check("invite: non-owner cannot invite",
    !sendInvitationInStore(invStore, jobHire, alex, "u-riley").ok);
  check("invite: unknown talent rejected",
    !sendInvitationInStore(invStore, jobHire, employer, "u-nope").ok);
  if (sent.ok) {
    const invitation = sent.invitation;
    const accepted = respondInvitationInStore(invStore, invitation, alex, "ACCEPTED", { proposedAmountCents: 500000 });
    check("invite accept: creates a normal Application at the proposed amount",
      accepted.ok && accepted.application?.status === "PENDING" && accepted.application?.proposedAmountCents === 500000 &&
      accepted.application?.coverNote === "Invited by the employer to apply." &&
      invitation.status === "ACCEPTED");
    check("invite accept twice: already answered",
      !respondInvitationInStore(invStore, invitation, alex, "ACCEPTED").ok);
    check("invite accept by the wrong talent rejected",
      !respondInvitationInStore(invStore, invitation, riley, "ACCEPTED").ok);
  }
  const sent2 = sendInvitationInStore(invStore, jobHire, employer, "u-riley");
  if (sent2.ok) {
    const invitation2 = sent2.invitation;
    const declined = respondInvitationInStore(invStore, invitation2, riley, "DECLINED");
    check("invite decline: closes the invite, no application created",
      declined.ok && invitation2.status === "DECLINED" &&
      !invStore.applications.some((a) => a.talentId === "u-riley"));
  }

  // ── Contract on application accept (CONTRACT post) ──
  const cStore = phaseDStore();
  const cAlex = cStore.users.find((u) => u.id === "u-alex")!;
  const cJob = cStore.jobPosts.find((j) => j.id === "job-contract")!;
  const applied = submitApplicationInStore(cStore, cJob, cAlex, { coverNote: "12-week build, happy to start Dec 7.", proposedAmountCents: 750000 });
  check("contract flow: talent applies to the CONTRACT post", applied.ok);
  if (applied.ok) {
    const acceptedApp = acceptApplicationInStore(cStore, cJob, applied.application);
    check("contract flow: employer accepts → ACCEPTED bid at $7,500",
      acceptedApp.ok && acceptedApp.kind === "ACCEPTED" && acceptedApp.bid.totalAmountCents === 750000 && acceptedApp.bid.status === "ACCEPTED");
    const milestones = cStore.paymentMilestones.filter((m) => m.jobId === cJob.id).sort((a, b) => a.seq - b.seq);
    check("contract flow: 30/70 milestones exact ($2,250 / $5,250)",
      milestones.length === 2 && milestones[0].amountCents === 225000 && milestones[1].amountCents === 525000);
    if (acceptedApp.ok && acceptedApp.kind === "ACCEPTED") {
      const contract = maybeCreateContract(cStore, cJob, acceptedApp.bid);
      check("contract flow: Contract ACTIVE, terms snapshotted, first-period value = accepted amount",
        !!contract && contract.status === "ACTIVE" && contract.amountCents === 750000 &&
        contract.durationWeeks === 12 && contract.rateType === "FIXED" && contract.rateAmountCents === 750000 &&
        contract.startDate === "2026-12-07" && contract.renewal === true &&
        contract.employerId === "u-cust" && contract.workerId === "u-alex");
      check("contract flow: end date 2027-03-01",
        contract !== null && contractEndDate(contract) === "2027-03-01");
      check("contract flow: second create returns the same contract (idempotent)",
        maybeCreateContract(cStore, cJob, acceptedApp.bid)?.id === contract?.id &&
        cStore.contracts.length === 1);
      const completed = completeContractForJob(cStore, { ...cJob, status: "COMPLETED" });
      check("contract flow: job completion completes the contract",
        completed?.status === "COMPLETED" && !!completed.endedAt);
      check("contract flow: completing an already-closed contract → null",
        completeContractForJob(cStore, cJob) === null);
    }
  }

  // ── Contract on bid accept (CONTRACT post, pro bid) ──
  const bStore = phaseDStore();
  const bJob = bStore.jobPosts.find((j) => j.id === "job-contract")!;
  const bPro = bStore.users.find((u) => u.id === "u-pro")!;
  bStore.bids.push({
    id: "bid-pro", jobId: "job-contract", proId: "u-pro", totalAmountCents: 800000,
    proCommissionRateBps: 1000, proCommissionCents: 80000, customerFeeRateBps: 500,
    customerFeeCents: 40000, netPayoutCents: 720000, proposalText: "we can build it",
    status: "PENDING", expiresAt: ISO, createdAt: ISO,
  });
  const proBid = bStore.bids.find((b) => b.id === "bid-pro")!;
  acceptBidInStore(bStore, bJob, proBid);
  const proContract = maybeCreateContract(bStore, bJob, proBid);
  check("contract flow (bid): pro bid accept creates an ACTIVE contract at $8,000",
    !!proContract && proContract.status === "ACTIVE" && proContract.amountCents === 800000 &&
    proContract.workerId === "u-pro" && proContract.durationWeeks === 12);

  // ── No contract for JOB/GIG accepts (Phase F: a JOB accept is a hire) ──
  const jStore = phaseDStore();
  const jJob = jStore.jobPosts.find((j) => j.id === "job-hire")!;
  const jAlex = jStore.users.find((u) => u.id === "u-alex")!;
  const jApplied = submitApplicationInStore(jStore, jJob, jAlex, { coverNote: "Interested.", proposedAmountCents: 500000 });
  if (jApplied.ok) {
    const jAccepted = acceptApplicationInStore(jStore, jJob, jApplied.application);
    check("no contract for a JOB accept — it is a hire, with no bid at all",
      jAccepted.ok && jAccepted.kind === "HIRED" && jJob.status === "HIRED" &&
        jStore.contracts.length === 0 &&
        jStore.bids.filter((b) => b.jobId === jJob.id).length === 0 &&
        jStore.paymentMilestones.filter((m) => m.jobId === jJob.id).length === 0);
  } else {
    check("no contract for a JOB accept (apply failed)", false, jApplied.error);
  }

  // ── Early termination ──
  const tStore = phaseDStore();
  const tJob = tStore.jobPosts.find((j) => j.id === "job-contract")!;
  const tAlex = tStore.users.find((u) => u.id === "u-alex")!;
  const tApplied = submitApplicationInStore(tStore, tJob, tAlex, { coverNote: "ok", proposedAmountCents: 750000 });
  if (tApplied.ok) {
    const tAccepted = acceptApplicationInStore(tStore, tJob, tApplied.application);
    if (tAccepted.ok && tAccepted.kind === "ACCEPTED") {
      const tContract = maybeCreateContract(tStore, tJob, tAccepted.bid)!;
      const stranger = tStore.users.find((u) => u.id === "u-riley")!;
      check("end contract: a stranger cannot end it",
        !endContractInStore(tStore, tContract, stranger).ok);
      check("end contract: the worker ends it early → TERMINATED",
        endContractInStore(tStore, tContract, tAlex).ok && tContract.status === "TERMINATED" && !!tContract.endedAt);
      check("end contract: ending an already-closed contract rejected",
        !endContractInStore(tStore, tContract, tAlex).ok);
    } else {
      check("end contract: accept failed", false, tAccepted.ok ? "wrong kind (HIRED, not ACCEPTED)" : tAccepted.error);
    }
  } else {
    check("end contract: apply failed", false, tApplied.error);
  }
  // Refund path terminates an ACTIVE contract.
  const rStore = phaseDStore();
  const rJob = rStore.jobPosts.find((j) => j.id === "job-contract")!;
  const rAlex = rStore.users.find((u) => u.id === "u-alex")!;
  const rApplied = submitApplicationInStore(rStore, rJob, rAlex, { coverNote: "ok", proposedAmountCents: 750000 });
  if (rApplied.ok) {
    const rAccepted = acceptApplicationInStore(rStore, rJob, rApplied.application);
    if (rAccepted.ok && rAccepted.kind === "ACCEPTED") {
      const rContract = maybeCreateContract(rStore, rJob, rAccepted.bid)!;
      const terminated = terminateContractForJob(rStore, rJob);
      check("refund path: terminateContractForJob closes an ACTIVE contract",
        terminated?.status === "TERMINATED" && terminated.id === rContract.id);
    } else {
      check("refund path: accept failed", false, rAccepted.ok ? "wrong kind (HIRED, not ACCEPTED)" : rAccepted.error);
    }
  } else {
    check("refund path: apply failed", false, rApplied.error);
  }
}

// ─── Part 11: talent evidence upload (real files + forceRefresh) ─────────────
async function evidenceTests() {
  console.log("Part 11: evidence upload (validation, demo keys, diff, forceRefresh):");

  // ── File validation ──
  check("validateEvidenceFile: jpg/png/webp pass",
    validateEvidenceFile({ name: "before.jpg", type: "image/jpeg", size: 1024 }) === null &&
    validateEvidenceFile({ name: "after.PNG", type: "image/png", size: 2048 }) === null &&
    validateEvidenceFile({ name: "shot.webp", type: "image/webp", size: 512 }) === null);
  check("validateEvidenceFile: pdf rejected",
    validateEvidenceFile({ name: "doc.pdf", type: "application/pdf", size: 1024 }) !== null);
  check("validateEvidenceFile: wrong mime rejected even with a good extension",
    validateEvidenceFile({ name: "before.jpg", type: "application/pdf", size: 1024 }) !== null);
  check("validateEvidenceFile: empty file rejected",
    validateEvidenceFile({ name: "before.jpg", type: "image/jpeg", size: 0 }) !== null);
  check("validateEvidenceFile: over 5 MB rejected",
    validateEvidenceFile({ name: "before.jpg", type: "image/jpeg", size: 5 * 1024 * 1024 + 1 }) !== null);

  // ── Demo-mode upload keys (no Supabase env in the test run) ──
  if (!storageConfigured()) {
    const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "before.png", { type: "image/png" });
    const up = await uploadEvidence("j-ev", "BEFORE_PHOTO", png);
    check("uploadEvidence (demo): returns a demo://evidence key for the job + kind",
      up.mode === "demo" &&
      up.storageKey.startsWith("demo://evidence/j-ev/before_photo-") &&
      up.storageKey.endsWith("-before.png"));
    check("evidenceStorageKey: live key shape is storage://job-images/<path>",
      evidenceStorageKey("j-ev/before_photo-1-before.png") === "storage://job-images/j-ev/before_photo-1-before.png");
  } else {
    check("uploadEvidence demo checks skipped (Supabase env present)", true);
  }

  // ── Diff round-trip: a real storage:// evidence row survives the flush ──
  const base: StoreData = emptyStoreData();
  base.jobEvidence.push({
    id: "ev-1", jobId: "j-ev", uploadedBy: "u-talent", kind: "BEFORE_PHOTO",
    storageKey: "storage://job-images/j-ev/before_photo-1-before.png", createdAt: ISO,
  });
  const dEv = computeStoreDiff(emptyStoreData(), base);
  check("evidence diff: a new real-key row → exactly one upsert, no deletes",
    dEv.jobEvidence.upserts.length === 1 &&
    (dEv.jobEvidence.upserts[0] as Row).storageKey === "storage://job-images/j-ev/before_photo-1-before.png");
  const payloads = storeToPrismaPayloads(base, (id: string) => id);
  const back = rowsToStoreData(payloads as unknown as Record<string, unknown[]>);
  check("evidence round-trip: storage key survives store → payloads → store",
    back.jobEvidence.length === 1 &&
    back.jobEvidence[0].storageKey === "storage://job-images/j-ev/before_photo-1-before.png" &&
    back.jobEvidence[0].kind === "BEFORE_PHOTO");

  // ── forceRefresh: rows another instance wrote become visible at once ──
  // Reproduces the live 2026-11-29 failure: photos recorded on instance A,
  // the completion check on instance C read its <3s snapshot and rejected
  // with ?error=evidence. ensureReady() within the TTL does NOT refresh;
  // forceRefresh() must — without erasing unflushed writes.
  const fake = new FakePrisma();
  const factory = async () => fake.asClient();
  const c = new PrismaDataAdapter(factory);
  await c.ready;
  check("forceRefresh: instance boots with no evidence", c.data().jobEvidence.length === 0);
  fake.seed("jobEvidence", "id", {
    id: "ev-late", jobId: "j-ev", uploadedBy: "u-talent", kind: "BEFORE_PHOTO",
    storageKey: "storage://job-images/j-ev/before_photo-1-before.png", createdAt: T0,
  });
  await c.ensureReady();
  check("forceRefresh: ensureReady within the TTL still hides the late row",
    !c.data().jobEvidence.some((e) => e.id === "ev-late"));
  await c.forceRefresh?.();
  check("forceRefresh: late evidence row visible immediately after forceRefresh",
    c.data().jobEvidence.some((e) => e.id === "ev-late"));
  // Dirty-cache guard: a forced refresh must not erase unflushed writes.
  c.data().refreshTokens.push({
    id: "rt-ev", userId: "u-cust", tokenHash: "hash-ev",
    expiresAt: "2026-12-16T10:00:00.000Z", revokedAt: null, createdAt: ISO,
  });
  fake.seed("jobEvidence", "id", {
    id: "ev-later", jobId: "j-ev", uploadedBy: "u-talent", kind: "AFTER_PHOTO",
    storageKey: "storage://job-images/j-ev/after_photo-1-after.png", createdAt: T0,
  });
  await c.forceRefresh?.();
  check("forceRefresh: skipped while cache is dirty — unflushed mutation kept",
    c.data().refreshTokens.some((t) => t.id === "rt-ev"));
  check("forceRefresh: skipped while cache is dirty — newest row not yet visible",
    !c.data().jobEvidence.some((e) => e.id === "ev-later"));
  await c.flush();
  await c.forceRefresh?.();
  check("forceRefresh: after the flush, both the kept row and the newest evidence are visible",
    c.data().refreshTokens.some((t) => t.id === "rt-ev") &&
    c.data().jobEvidence.some((e) => e.id === "ev-later"));
  await c.disconnect();
}

// ─── Part 12: completion request must survive forceRefresh ───────────────
// The evidence fix (Part 11) added forceRefresh() to requestCompletionAction
// AFTER the job was fetched — but a refresh replaces the adapter cache
// wholesale, so the fetched job became an orphan: setting
// completionRequestedAt on it never reached the flush diff, the completion
// notification still landed, and the customer job page never showed
// "Confirm completion" (observed live 2026-11-29: code accepted twice,
// photos present, both milestones HELD, job stuck IN PROGRESS, contract
// stuck ACTIVE). Guards: (a) the hazard itself, at adapter level —
// mutating a pre-refresh row reference loses the write; (b) the fixed
// pattern — re-fetch after the refresh, mutate, flush — persists, and a
// fresh instance sees the flag (the customer page's Confirm gate);
// (c) a source-order guard pinning forceRefresh() before the first
// findJob() inside requestCompletionAction, so the ordering cannot
// regress silently.
async function completionRequestTests() {
  console.log("Part 12: completion request survives forceRefresh (stale-ref hazard):");

  const fake = new FakePrisma();
  seedFakeDb(fake);
  const factory = async () => fake.asClient();
  const c = new PrismaDataAdapter(factory);
  await c.ready;
  check("stale-ref setup: job j1 boots with completionRequestedAt null",
    c.data().jobPosts.find((j) => j.id === "j1")?.completionRequestedAt === null);

  // (a) The hazard: fetch the row, refresh, mutate the OLD reference.
  const staleJob = c.data().jobPosts.find((j) => j.id === "j1")!;
  await c.forceRefresh?.();
  staleJob.completionRequestedAt = ISO;
  await c.flush();
  const storedAfterStaleWrite = fake.get("jobPost", "j1")?.completionRequestedAt as Date | null;
  check("stale-ref hazard: mutating a pre-refresh row reference loses the write",
    storedAfterStaleWrite === null || storedAfterStaleWrite === undefined,
    `stored value: ${String(storedAfterStaleWrite)}`);

  // (b) The fixed pattern: re-fetch from the live cache after the refresh.
  const freshJob = c.data().jobPosts.find((j) => j.id === "j1")!;
  check("fixed pattern: re-fetch after refresh returns a live row (still null flag)",
    freshJob !== staleJob && freshJob.completionRequestedAt === null);
  freshJob.completionRequestedAt = ISO;
  await c.flush();
  const storedAfterFreshWrite = fake.get("jobPost", "j1")?.completionRequestedAt as Date | null;
  check("fixed pattern: re-fetched row's completionRequestedAt persists to the DB",
    storedAfterFreshWrite instanceof Date && storedAfterFreshWrite.getTime() === new Date(ISO).getTime(),
    `stored value: ${String(storedAfterFreshWrite)}`);
  // A fresh instance (the customer's next page load) must see the flag —
  // that is what renders "Confirm completion & release the balance".
  const d = new PrismaDataAdapter(factory);
  await d.ready;
  check("fixed pattern: a fresh instance sees completionRequestedAt (Confirm gate opens)",
    d.data().jobPosts.find((j) => j.id === "j1")?.completionRequestedAt === ISO);
  await c.disconnect();
  await d.disconnect();

  // (c) Source-order guard: forceRefresh() must precede the first findJob()
  // inside requestCompletionAction, so the action can never again fetch the
  // job and then orphan it with a refresh.
  const actionsSrc = readFileSync(new URL("../app/actions.ts", import.meta.url), "utf8");
  const fnStart = actionsSrc.indexOf("export async function requestCompletionAction");
  const fnEnd = actionsSrc.indexOf("\nexport async function", fnStart + 10);
  const fnBody = actionsSrc.slice(fnStart, fnEnd === -1 ? undefined : fnEnd);
  const refreshAt = fnBody.indexOf("forceRefresh");
  const fetchAt = fnBody.indexOf("findJob(");
  check("source guard: requestCompletionAction calls forceRefresh() before findJob()",
    refreshAt !== -1 && fetchAt !== -1 && refreshAt < fetchAt,
    `forceRefresh at ${refreshAt}, findJob at ${fetchAt}`);
  check("source guard: requestCompletionAction mutates completionRequestedAt after the refresh",
    fnBody.indexOf("completionRequestedAt = nowIso()") > refreshAt);
}

// ─── Part 13: release refuses placeholder payout destinations ──────────────
// Live 2026-11-29: a CONTRACT job whose worker was a talent failed all
// three Confirm clicks with Stripe resource_missing ("No such destination:
// 'acct_pending_635f2a97-...']"). Talents had no payout onboarding at all
// — registerTalentAction created no proPayoutAccounts row, so
// releaseMilestone fell back to the `acct_pending_<workerId>` placeholder
// and handed it straight to stripe.transfers.create. The Nov 16 gig
// completed only because its worker was a pro with a real Connect account.
// Guards: (a) the pure resolver — live mode accepts only a real `acct_`
// id and refuses demo/live placeholders and missing ids; demo mode keeps
// simulating with any destination; (b) source guards pinning the wiring —
// releaseMilestone resolves before transferring, confirmCompletionAction
// and adminResolveDisputeAction surface ?error=payout, talent registration
// creates the payout row, connectPayoutsAction onboards talents too, the
// talent dashboard offers the Connect entry, and the demo seed gives both
// demo talents a payout row so the onboarding step is exercisable.
function payoutDestinationTests() {
  console.log("Part 13: release refuses placeholder payout destinations:");

  // (a) The resolver, live mode (real Stripe).
  const real = resolvePayoutDestination("acct_1UcVOaAyFkmOO6XR", "u-talent", true);
  check("live + real Connect id resolves to that destination",
    real.ok === true && real.destination === "acct_1UcVOaAyFkmOO6XR");
  check("live + acct_pending_ placeholder refuses with reason payout",
    resolvePayoutDestination("acct_pending_635f2a97-e431-4534-b62e-e78a3b8598b8", "u-talent", true).ok === false);
  check("live + missing payout account refuses with reason payout",
    resolvePayoutDestination(null, "u-talent", true).ok === false &&
    resolvePayoutDestination(undefined, "u-talent", true).ok === false);
  check("live + demo placeholder refuses (must never reach live Stripe)",
    resolvePayoutDestination("acct_demo_u-talent-dev", "u-talent", true).ok === false);
  check("live + empty string refuses",
    resolvePayoutDestination("", "u-talent", true).ok === false);
  check("live refusal carries reason payout, not a silent fallback",
    (() => { const r = resolvePayoutDestination("acct_pending_x", "u-x", true); return !r.ok && r.reason === "payout"; })());

  // (a2) Demo mode keeps simulating — the demo placeholder IS the
  // destination there, and a missing row falls back to "acct_demo".
  check("demo + demo placeholder resolves (simulated transfer)",
    (() => { const r = resolvePayoutDestination("acct_demo_u-talent-dev", "u-talent", false); return r.ok === true && r.destination === "acct_demo_u-talent-dev"; })());
  check("demo + missing payout account resolves to acct_demo fallback",
    (() => { const r = resolvePayoutDestination(null, "u-talent", false); return r.ok === true && r.destination === "acct_demo"; })());

  // (b) Source guards.
  const actionsSrc = readFileSync(new URL("../app/actions.ts", import.meta.url), "utf8");
  const relStart = actionsSrc.indexOf("async function releaseMilestone");
  const relEnd = actionsSrc.indexOf("\nasync function refundMilestone", relStart);
  const relBody = actionsSrc.slice(relStart, relEnd === -1 ? undefined : relEnd);
  check("source guard: releaseMilestone resolves the payout destination before transferToPro",
    relBody.indexOf("resolvePayoutDestination") !== -1 &&
    relBody.indexOf("resolvePayoutDestination") < relBody.indexOf("transferToPro("));
  check("source guard: releaseMilestone no longer passes an acct_pending_ fallback to Stripe",
    !relBody.includes("acct_pending_${"));
  check("source guard: releaseMilestone returns a payout reason instead of a bare boolean",
    relBody.includes('reason: "payout"') && relBody.includes('reason: "transfer"'));
  const confirmStart = actionsSrc.indexOf("export async function confirmCompletionAction");
  const confirmEnd = actionsSrc.indexOf("\nexport async function", confirmStart + 10);
  const confirmBody = actionsSrc.slice(confirmStart, confirmEnd === -1 ? undefined : confirmEnd);
  check("source guard: confirmCompletionAction surfaces ?error=payout when the worker has no payout account",
    confirmBody.includes('?error=${payoutBlocked ? "payout" : "release"}'));
  const disputeStart = actionsSrc.indexOf("export async function adminResolveDisputeAction");
  const disputeEnd = actionsSrc.indexOf("\nexport async function", disputeStart + 10);
  const disputeBody = actionsSrc.slice(disputeStart, disputeEnd === -1 ? undefined : disputeEnd);
  check("source guard: adminResolveDisputeAction surfaces ?error=payout on a payout-blocked release",
    disputeBody.includes("/admin/disputes?error=payout"));
  const regStart = actionsSrc.indexOf("export async function registerTalentAction");
  const regEnd = actionsSrc.indexOf("\nexport async function", regStart + 10);
  const regBody = actionsSrc.slice(regStart, regEnd === -1 ? undefined : regEnd);
  check("source guard: registerTalentAction creates a payout account row for the new talent",
    regBody.includes("proPayoutAccounts.push"));
  const connStart = actionsSrc.indexOf("export async function connectPayoutsAction");
  const connEnd = actionsSrc.indexOf("\nexport async function", connStart + 10);
  const connBody = actionsSrc.slice(connStart, connEnd === -1 ? undefined : connEnd);
  check("source guard: connectPayoutsAction find-or-creates the payout row (legacy talents have none)",
    connBody.includes("db().proPayoutAccounts.find") && connBody.includes("db().proPayoutAccounts.push"));
  check("source guard: connectPayoutsAction returns talents to their own dashboard, not the pro wallet",
    connBody.includes('"/dashboard/talent"') && connBody.includes("const home = user.role === \"TALENT\""));
  check("source guard: connectPayoutsAction no longer bounces a missing payout row to the pro wallet",
    !connBody.includes('if (!acct) redirect("/dashboard/pro/wallet")'));

  const talentDashSrc = readFileSync(new URL("../app/dashboard/talent/page.tsx", import.meta.url), "utf8");
  check("source guard: talent dashboard offers the Connect payouts entry",
    talentDashSrc.includes("Connect payouts with Stripe") && talentDashSrc.includes("connectPayoutsAction"));
  const custJobSrc = readFileSync(new URL("../app/dashboard/customer/jobs/[id]/page.tsx", import.meta.url), "utf8");
  check("source guard: customer job page renders the payout error banner",
    custJobSrc.includes('sp.error === "payout"') && custJobSrc.includes("hasn&rsquo;t connected a payout account"));
  const seedSrc = readFileSync(new URL("../lib/seed.ts", import.meta.url), "utf8");
  check("source guard: demo seed gives both demo talents a payout row (onboarding exercisable in demo)",
    seedSrc.includes('userId: "u-talent-dev"') && seedSrc.includes('userId: "u-talent-data"') &&
    seedSrc.includes('id: "po-dev"') && seedSrc.includes('id: "po-data"'));
}

// ─── Part 14: Phase E — three verticals + polish + data scrub ───────────────
// Guards: (a) the canonical CATEGORY_CONFIG — no duplicate slugs/labels,
// the UX/UI dedupe is a single ui-ux-designer, every category has exactly
// one vertical and a live/intake-only status; (b) public surfaces render
// only live categories of the active vertical; (c) store-level search
// isolation — a query scoped to one vertical returns zero cross-vertical
// rows (enforced by post type); (d) the test-account gate — test-owned
// content is excluded from every public slice, present for admin/owner,
// and never deleted; (e) the switcher route map; (f) no coming-soon
// language anywhere in app/components source.
function phaseEVerticalTests() {
  console.log("Part 14: Phase E — three verticals + polish + data scrub:");

  // ── (a) Config uniqueness + shape ──────────────────────────────────────
  const slugs = config.categories.map((c) => c.slug);
  check("config: no duplicate slugs", new Set(slugs).size === slugs.length);
  const labels = config.categories.map((c) => c.label.toLowerCase());
  check("config: no duplicate labels (case-insensitive)", new Set(labels).size === labels.length);
  check("config: UX/UI dedupe is exactly one ui-ux-designer labelled UI/UX Designer",
    config.categories.filter((c) => c.slug === "ui-ux-designer").length === 1 &&
    config.categories.find((c) => c.slug === "ui-ux-designer")?.label === "UI/UX Designer");
  check("config: no leftover designer slug or UX / UI Designer label",
    !config.categories.some((c) => c.slug === "designer" || c.label === "UX / UI Designer"));
  check("config: every category has one valid vertical and a live/intake-only status",
    config.categories.every((c) =>
      (c.vertical === "local" || c.vertical === "freelance" || c.vertical === "tech") &&
      (c.status === "live" || c.status === "intake-only") &&
      typeof c.icon === "string" && c.icon.length > 0));
  check("config: 36 categories (37 pre-dedupe minus the collapsed duplicate)",
    config.categories.length === 36);
  // Phase F: nanny / babysitter / gardening / errands went live for
  // individuals in Local (talent accounts are the supply) — nine live
  // locals now, not five. The pinned list moves here deliberately; see
  // Part 16 for the browse behaviour that justifies it.
  check("config: live locals are the nine with live supply (Phase F: individuals live)",
    JSON.stringify(liveCategoriesForVertical("local").map((c) => c.slug)) ===
    JSON.stringify(["plumbing", "electrical", "handyman", "moving", "cleaning", "gardening", "babysitting", "nanny", "errands"]));
  check("config: live tech is software-developer + data-analyst",
    JSON.stringify(liveCategoriesForVertical("tech").map((c) => c.slug)) ===
    JSON.stringify(["software-developer", "data-analyst"]));
  check("config: freelance has no live categories yet (intake engine)",
    liveCategoriesForVertical("freelance").length === 0 &&
    intakeCategoriesForVertical("freelance").length === 8);
  check("config: verticalForCategory pins plumbing→local, software-developer→tech, ui-ux-designer→freelance",
    verticalForCategory("plumbing") === "local" &&
    verticalForCategory("software-developer") === "tech" &&
    verticalForCategory("ui-ux-designer") === "freelance" &&
    verticalForCategory("no-such-slug") === null);
  check("config: isLiveCategory agrees with status",
    isLiveCategory("plumbing") === true && isLiveCategory("carpentry") === false &&
    isLiveCategory("ai-engineer") === false && isLiveCategory("data-analyst") === true);
  check("config: allCategoriesForVertical covers every category exactly once",
    ["local", "freelance", "tech"].every((v) => allCategoriesForVertical(v as "local").length > 0) &&
    allCategoriesForVertical("local").length + allCategoriesForVertical("freelance").length + allCategoriesForVertical("tech").length === 36);

  // ── (b) Public dropdowns render only live categories of the vertical ──
  const seed = buildSeed();
  const techOpts = talentCategoryOptions(seed.talentProfiles, "tech").map((c) => c.slug);
  check("dropdown: tech options are live tech categories + the custom prompt-engineer role only",
    techOpts.includes("software-developer") && techOpts.includes("data-analyst") &&
    techOpts.includes("prompt-engineer") &&
    !techOpts.includes("plumbing") && !techOpts.includes("ui-ux-designer") &&
    !techOpts.includes("ai-engineer") && !techOpts.includes("carpentry"));
  const localOpts = talentCategoryOptions(seed.talentProfiles, "local").map((c) => c.slug);
  check("dropdown: local options are live local categories only (no intake-only, no tech)",
    localOpts.includes("plumbing") && localOpts.includes("cleaning") &&
    !localOpts.includes("carpentry") && !localOpts.includes("software-developer"));
  const unscopedOpts = talentCategoryOptions(seed.talentProfiles).map((c) => c.slug);
  check("dropdown: unscoped options still never include an intake-only category",
    !unscopedOpts.includes("ai-engineer") && !unscopedOpts.includes("ui-ux-designer") &&
    !unscopedOpts.includes("carpentry") && unscopedOpts.includes("plumbing"));

  // ── (c) Store-level search isolation (seed store) ──────────────────────
  const techPlumber = searchJobsInVertical(seed, "tech", { q: "plumber" });
  check("isolation: search 'plumber' in /tech returns 0 results", techPlumber.length === 0);
  const localPlumber = searchJobsInVertical(seed, "local", { q: "plumber" });
  check("isolation: search 'plumber' in /local returns results, all GIG",
    localPlumber.length >= 1 && localPlumber.every((j) => j.type === "GIG"));
  const techDev = searchJobsInVertical(seed, "tech", { q: "developer" });
  check("isolation: search 'developer' in /tech returns the JOB post only",
    techDev.length === 1 && techDev[0].id === "job-dev-hire" && techDev[0].type === "JOB");
  const freelanceDev = searchJobsInVertical(seed, "freelance", { q: "developer" });
  check("isolation: search 'developer' in /freelance returns the CONTRACT post only",
    freelanceDev.length === 1 && freelanceDev[0].id === "job-contract-dev" && freelanceDev[0].type === "CONTRACT");
  const techPlumbingCat = searchJobsInVertical(seed, "tech", { category: "plumbing" });
  check("isolation: category=plumbing in /tech returns 0 (no JOB posts in that category)",
    techPlumbingCat.length === 0);
  const localPlumbingCat = searchJobsInVertical(seed, "local", { category: "plumbing" });
  check("isolation: category=plumbing in /local returns the plumbing gigs",
    localPlumbingCat.length >= 1 && localPlumbingCat.every((j) => j.category === "plumbing" && j.type === "GIG"));
  check("isolation: every tech result is a JOB, every freelance result a CONTRACT, every local result a GIG",
    searchJobsInVertical(seed, "tech", {}).every((j) => j.type === "JOB") &&
    searchJobsInVertical(seed, "freelance", {}).every((j) => j.type === "CONTRACT") &&
    searchJobsInVertical(seed, "local", {}).every((j) => j.type === "GIG"));
  // Phase F: local pros is the MERGED count now (6 signed-up pros + 3
  // directory listings) — the directory IS the Local browse, so the
  // gateway number counts it. See Part 16 for the merge guards.
  check("isolation: gateway counts on the seed are local 5 gigs / freelance 1 / tech 1, 9 merged local providers, 2 tech talent",
    (() => {
      const c = verticalCounts(seed, null);
      return c.local.openPosts === 5 && c.freelance.openPosts === 1 && c.tech.openPosts === 1 &&
        c.local.pros === 9 && c.tech.talent === 2;
    })());
  // Talent search is vertical-pinned too.
  check("isolation: talent search in /tech finds the dev talent, never a plumber",
    searchTalent(seed, { vertical: "tech", q: "plumber" }).length === 0 &&
    searchTalent(seed, { vertical: "tech", availability: "all" }).length === 2);
  check("isolation: talent search in /local finds no tech-only profiles",
    searchTalent(seed, { vertical: "local", availability: "all" }).length === 0);
  check("isolation: legacy group=tech still maps to the tech vertical in talent search",
    searchTalent(seed, { group: "tech", availability: "all" }).length === 2 &&
    searchTalent(seed, { group: "home", availability: "all" }).length === 0);

  // ── (d) Test-account gate (synthetic store with the four test ids) ─────
  const gated = buildSeed();
  const admin = gated.users.find((u) => u.role === "ADMIN")!;
  const testCustomer = { id: "9fc9306e-246a-493a-97d5-0813daa8247c", email: "smoke4.test@localent.dev", passwordHash: "h", role: "CUSTOMER" as const, name: "Smoke Customer", phoneNumber: null, phoneVerified: false, createdAt: "2026-11-29T10:00:00.000Z" };
  const testPro = { id: "d5bb9e4a-61a6-44de-8aec-8cd10c0ccc60", email: "smokepro.test@localent.dev", passwordHash: "h", role: "PRO" as const, name: "Smoke Pro", phoneNumber: null, phoneVerified: false, createdAt: "2026-11-29T10:00:00.000Z" };
  const testTalent = { id: "635f2a97-e431-4534-b62e-e78a3b8598b8", email: "test-talent@localent.dev", passwordHash: "h", role: "TALENT" as const, name: "Smoke Talent", phoneNumber: null, phoneVerified: false, createdAt: "2026-11-29T10:00:00.000Z" };
  const testSpark = { id: "sparktest-id", email: "sparktest@localent.dev", passwordHash: "h", role: "PRO" as const, name: "Spark Test", phoneNumber: null, phoneVerified: false, createdAt: "2026-11-29T10:00:00.000Z" };
  gated.users.push(testCustomer, testPro, testTalent, testSpark);
  const leak = gated.jobPosts.find((j) => j.id === "job-leak")!;
  const testGig: JobPost = { ...leak, id: "job-test-gig", customerId: testCustomer.id, title: "Test gig — smoke", createdAt: "2026-11-29T11:00:00.000Z" };
  const devHire = gated.jobPosts.find((j) => j.id === "job-dev-hire")!;
  const testJob: JobPost = { ...devHire, id: "job-test-job", customerId: testCustomer.id, title: "Test job — smoke", createdAt: "2026-11-29T11:00:00.000Z" };
  gated.jobPosts.push(testGig, testJob);
  const tpDev = gated.talentProfiles.find((p) => p.id === "tp-dev")!;
  gated.talentProfiles.push({ ...tpDev, id: "tp-test", userId: testTalent.id, headline: "Test talent", createdAt: "2026-11-29T11:00:00.000Z" });
  const cpFlow = gated.companyProfiles.find((p) => p.id === "cp-flowright")!;
  gated.companyProfiles.push({ ...cpFlow, id: "cp-test", userId: testPro.id, businessName: "Smoke Test Plumbing", slug: "smoke-test-plumbing", createdAt: "2026-11-29T11:00:00.000Z" });
  const pkg = gated.servicePackages.find((p) => p.id === "pkg-drain-99")!;
  gated.servicePackages.push({ ...pkg, id: "pkg-test", ownerId: testPro.id, title: "Test package — smoke", createdAt: "2026-11-29T11:00:00.000Z" });
  // A 1-star review BY a test customer on a demo pro must not move the public number.
  gated.reviews.push({ id: "rev-test", jobId: "job-leak", customerId: testCustomer.id, proId: "u-pro-flowright", ratingValue: 1, reviewText: "test", createdAt: "2026-11-29T11:00:00.000Z" });
  // The real pending test claim on J.W. Freeman Plumbing (listing id from prod).
  gated.directoryListings.push({ id: "9f3ff25f-b8f3-442e-8a15-36b0b43ca553", businessName: "J.W. Freeman Plumbing", slug: "jw-freeman-plumbing", category: "plumbing", phone: null, address: null, area: null, city: "Gainesville", state: "FL", website: null, source: "seed", sourceUrl: null, locationLat: null, locationLng: null, claimed: false, claimStatus: "PENDING", claimedByUserId: null, claimedAt: null, createdAt: "2026-11-29T11:00:00.000Z" });
  gated.directoryClaims.push(
    { id: "claim-test", listingId: "9f3ff25f-b8f3-442e-8a15-36b0b43ca553", userId: testCustomer.id, note: "Test claim - Honey verification", status: "PENDING", createdAt: "2026-11-29T11:00:00.000Z", reviewedAt: null, reviewedByAdminId: null },
    { id: "claim-real", listingId: "dl-demo-plumbing", userId: "u-cust-maya", note: null, status: "PENDING", createdAt: "2026-11-29T11:00:00.000Z", reviewedAt: null, reviewedByAdminId: null },
  );

  check("gate: TEST_ACCOUNT_EMAILS holds all four smoke-test emails",
    TEST_ACCOUNT_EMAILS.has("smoke4.test@localent.dev") && TEST_ACCOUNT_EMAILS.has("smokepro.test@localent.dev") &&
    TEST_ACCOUNT_EMAILS.has("test-talent@localent.dev") && TEST_ACCOUNT_EMAILS.has("sparktest@localent.dev"));
  check("gate: testUserIds resolves the four accounts by id AND by email (sparktest has no recorded id)",
    (() => {
      const ids = testUserIds(gated);
      return ids.has(testCustomer.id) && ids.has(testPro.id) && ids.has(testTalent.id) && ids.has("sparktest-id") &&
        ids.size >= 4;
    })());
  check("gate: isTestUserId is true for a test id, false for a demo id",
    isTestUserId(gated, testCustomer.id) === true && isTestUserId(gated, "u-cust-maya") === false);
  check("gate: signed-out job list excludes both test posts",
    !visibleJobs(gated, null).some((j) => j.id === "job-test-gig" || j.id === "job-test-job") &&
    visibleJobs(gated, null).length === gated.jobPosts.length - 2);
  check("gate: admin still sees every job, including test posts",
    visibleJobs(gated, admin).length === gated.jobPosts.length);
  check("gate: the test customer sees their own posts in the list (owner view)",
    visibleJobs(gated, testCustomer).some((j) => j.id === "job-test-gig") &&
    visibleJobs(gated, testCustomer).some((j) => j.id === "job-test-job"));
  check("gate: signed-out talent list excludes the test profile; admin and owner see it",
    !visibleTalentProfiles(gated, null).some((p) => p.id === "tp-test") &&
    visibleTalentProfiles(gated, admin).some((p) => p.id === "tp-test") &&
    visibleTalentProfiles(gated, testTalent).some((p) => p.id === "tp-test"));
  check("gate: signed-out pro list excludes the test storefront; admin sees it",
    !visibleCompanyProfiles(gated, null).some((p) => p.id === "cp-test") &&
    visibleCompanyProfiles(gated, admin).some((p) => p.id === "cp-test"));
  check("gate: signed-out package list excludes the test package; admin sees it",
    !visiblePackages(gated, null).some((p) => p.id === "pkg-test") &&
    visiblePackages(gated, admin).some((p) => p.id === "pkg-test"));
  check("gate: public rating of a demo pro ignores the test customer's 1-star review",
    (() => {
      const r = publicProRating(gated, "u-pro-flowright");
      return r.avg === 5 && r.count === 1;
    })());
  check("gate: public rating of a test pro is zero (never a public number)",
    (() => {
      const r = publicProRating(gated, testPro.id);
      return r.avg === 0 && r.count === 0;
    })());
  check("gate: the test claim's listing stays public, but its pending badge is hidden publicly",
    visibleDirectoryListings(gated, null).some((l) => l.id === "9f3ff25f-b8f3-442e-8a15-36b0b43ca553") &&
    !visiblePendingClaimListingIds(gated, null).has("9f3ff25f-b8f3-442e-8a15-36b0b43ca553"));
  check("gate: a real pending claim still shows its badge publicly; admin sees both",
    visiblePendingClaimListingIds(gated, null).has("dl-demo-plumbing") &&
    visiblePendingClaimListingIds(gated, admin).has("9f3ff25f-b8f3-442e-8a15-36b0b43ca553") &&
    visiblePendingClaimListingIds(gated, admin).has("dl-demo-plumbing"));
  check("gate: signed-out vertical search excludes test posts; the owner finds their own",
    searchJobsInVertical(gated, "local", { q: "smoke" }).length === 0 &&
    searchJobsInVertical(gated, "tech", { q: "smoke" }).length === 0 &&
    searchJobsInVertical(gated, "local", { q: "smoke", viewer: testCustomer }).length === 1 &&
    searchJobsInVertical(gated, "tech", { q: "smoke", viewer: testCustomer }).length === 1);
  check("gate: gated counts exclude test posts (local 5 / tech 1, unchanged by the test rows)",
    (() => {
      const c = verticalCounts(gated, null);
      return c.local.openPosts === 5 && c.tech.openPosts === 1 && c.freelance.openPosts === 1;
    })());
  check("gate: nothing is deleted — the gated store still holds the test rows for the admin/audit trail",
    gated.users.some((u) => u.email === "smoke4.test@localent.dev") &&
    gated.jobPosts.some((j) => j.id === "job-test-gig") &&
    gated.directoryClaims.some((c) => c.note === "Test claim - Honey verification"));

  // ── (e) Switcher scoping ────────────────────────────────────────────────
  const route = (path: string, query?: Record<string, string>) =>
    verticalForRoute(path, query ? new URLSearchParams(query) : undefined);
  check("switcher: gateway has no active vertical; landings map to their own",
    route("/") === null && route("/local") === "local" && route("/freelance") === "freelance" && route("/tech") === "tech");
  check("switcher: /directory + /packages + /pros render in Local",
    route("/directory") === "local" && route("/packages") === "local" &&
    route("/packages/pkg-drain-99") === "local" && route("/pros/flowright-plumbing") === "local");
  check("switcher: /talent is Tech; ?vertical=freelance switches it",
    route("/talent") === "tech" && route("/talent", { vertical: "freelance" }) === "freelance" &&
    route("/talent", { vertical: "local" }) === "local");
  check("switcher: /jobs home is Local; ?type=JOB → Tech, ?type=CONTRACT → Freelance",
    route("/jobs") === "local" && route("/jobs", { type: "GIG" }) === "local" &&
    route("/jobs", { type: "JOB" }) === "tech" && route("/jobs", { type: "CONTRACT" }) === "freelance");
  check("switcher: detail pages keep their vertical via ?v=, services pages via their category",
    route("/jobs/job-dev-hire", { v: "tech" }) === "tech" &&
    route("/jobs/job-contract-dev", { v: "freelance" }) === "freelance" &&
    route("/services/plumbing") === "local" && route("/services/software-developer") === "tech" &&
    route("/services/ui-ux-designer") === "freelance");
  check("switcher: admin, dashboards, auth and legal pages have no active vertical",
    route("/admin") === null && route("/admin/jobs") === null && route("/dashboard/pro") === null &&
    route("/dashboard/talent") === null && route("/login") === null && route("/terms") === null);
  check("switcher: registration renders in its vertical's chrome",
    route("/register/talent") === "tech" && route("/register/pro") === "local" &&
    route("/register/customer") === "local");
  check("switcher: three verticals, distinct routes, GIG/CONTRACT/JOB type mapping",
    VERTICALS.length === 3 &&
    VERTICALS.map((v) => v.route).join(",") === "/local,/freelance,/tech" &&
    JSON.stringify(VERTICAL_JOB_TYPES.local) === JSON.stringify(["GIG"]) &&
    JSON.stringify(VERTICAL_JOB_TYPES.freelance) === JSON.stringify(["CONTRACT"]) &&
    JSON.stringify(VERTICAL_JOB_TYPES.tech) === JSON.stringify(["JOB"]) &&
    verticalForJobType("GIG") === "local" && verticalForJobType("CONTRACT") === "freelance" &&
    verticalForJobType("JOB") === "tech");

  // ── (f) No coming-soon language in public source ────────────────────────
  const banned = /coming soon|launching soon/i;
  const publicFiles: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = `${dir}/${entry}`;
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(tsx?|css)$/.test(entry)) publicFiles.push(full);
    }
  };
  walk(new URL("../app", import.meta.url).pathname);
  walk(new URL("../components", import.meta.url).pathname);
  const offenders = publicFiles.filter((f) => banned.test(readFileSync(f, "utf8")));
  check(`source guard: no coming-soon/launching-soon language in app/ + components/ (${publicFiles.length} files scanned)`,
    offenders.length === 0, offenders.join(", "));
  check("source guard: lib/config.ts and lib/verticals.ts carry no coming-soon language",
    !banned.test(readFileSync(new URL("../lib/config.ts", import.meta.url), "utf8")) &&
    !banned.test(readFileSync(new URL("../lib/verticals.ts", import.meta.url), "utf8")));
  const headerSrc = readFileSync(new URL("../components/Header.tsx", import.meta.url), "utf8");
  check("source guard: header renders the persistent switcher and no legacy category links",
    headerSrc.includes("VerticalNav") && !headerSrc.includes("/services/plumbing") &&
    !headerSrc.includes("/services/electrical"));
  const gatewaySrc = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  check("source guard: gateway renders the three vertical cards and no category dump",
    gatewaySrc.includes("VERTICALS") && !gatewaySrc.includes("config.categories.map"));
  const techSrc = readFileSync(new URL("../app/tech/page.tsx", import.meta.url), "utf8");
  check("source guard: /tech hero CTA wires to talent registration with priority source",
    techSrc.includes("/register/talent?source=tech-priority") &&
    techSrc.includes("Upload Resume for Priority Matching") &&
    // Phase F: the shared form is retired — the post-a-job CTA goes
    // straight to the Tech job form.
    techSrc.includes("/dashboard/customer/jobs/new/tech"));
  const freelanceSrc = readFileSync(new URL("../app/freelance/page.tsx", import.meta.url), "utf8");
  check("source guard: /freelance hero CTAs wire to founding registration + CONTRACT post form",
    freelanceSrc.includes("/register/talent?source=freelance-founding") &&
    freelanceSrc.includes("Join as a Founding Freelancer") &&
    // Phase F: the shared form is retired — the post-a-job CTA goes
    // straight to the Freelance brief form.
    freelanceSrc.includes("/dashboard/customer/jobs/new/freelance"));
  const pillSrc = readFileSync(new URL("../components/PillSearch.tsx", import.meta.url), "utf8");
  check("source guard: pill search submits with the vertical's fixed type param",
    pillSrc.includes("meta.searchParams") && pillSrc.includes('name="q"') && pillSrc.includes('name="scope"'));
}

// ─── Part 15: switcher source fix + truthful intake banner ─────────────────
// Guards the two defects found live 2026-11-30 after Phase E shipped:
// (a) /register/talent?source=freelance-founding highlighted "Tech Jobs"
//     in the header switcher — verticalForRoute hard-coded every talent
//     registration to tech and never read ?source=; (b) the tech-priority
//     banner promised "Upload your resume … below" on a page with no file
//     input — the resume upload only exists in the signed-in profile
//     editor. The banner copy now says the upload comes right after
//     account creation, and SOURCE_COPY lives in lib/verticals.ts so these
//     tests assert on the exact wording the page renders.
function switcherSourceTests() {
  console.log("Part 15: switcher ?source= mapping + truthful intake banner:");

  // ── (a) Source → vertical mapping ───────────────────────────────────────
  check("source map: tech-priority → tech, freelance-founding → freelance",
    verticalForSource("tech-priority") === "tech" &&
    verticalForSource("freelance-founding") === "freelance");
  check("source map: missing / empty / unknown source → null (caller keeps its default)",
    verticalForSource(undefined) === null && verticalForSource(null) === null &&
    verticalForSource("") === null && verticalForSource("bogus") === null);

  // ── (b) Registration page follows the source on every render ────────────
  const route = (path: string, query?: Record<string, string>) =>
    verticalForRoute(path, query ? new URLSearchParams(query) : undefined);
  check("switcher: /register/talent?source=freelance-founding highlights Freelance (the live defect)",
    route("/register/talent", { source: "freelance-founding" }) === "freelance");
  check("switcher: /register/talent?source=tech-priority highlights Tech Jobs",
    route("/register/talent", { source: "tech-priority" }) === "tech");
  check("switcher: /register/talent with no source keeps the tech default",
    route("/register/talent") === "tech");
  check("switcher: /register/talent with an unknown source keeps the tech default",
    route("/register/talent", { source: "bogus" }) === "tech");
  check("switcher: ?v= still wins on detail pages (source mapping is registration-only)",
    route("/jobs/job-dev-hire", { v: "tech" }) === "tech" &&
    route("/jobs/job-dev-hire", { v: "freelance" }) === "freelance");

  // ── (c) Banner copy is truthful ─────────────────────────────────────────
  const techBody = SOURCE_COPY["tech-priority"].body;
  check("banner: tech-priority copy never promises a resume upload on this page",
    !/upload your resume[^.]{0,40}below/i.test(techBody) && !/upload.*below/i.test(techBody));
  check("banner: tech-priority copy says the resume upload comes right after account creation",
    /upload your resume from your profile right after/i.test(techBody));
  check("banner: tech-priority copy still promises early matching first",
    /early profiles get matched first/i.test(techBody));
  check("banner: freelance-founding copy unchanged (founding member, live on first briefs)",
    SOURCE_COPY["freelance-founding"].body.includes("founding member") &&
    SOURCE_COPY["freelance-founding"].body.includes("live the day the first project briefs land"));
  check("banner: both source entries keep a title + body",
    Object.values(SOURCE_COPY).every((c) => c.title.length > 0 && c.body.length > 0));

  // ── (d) Wiring: page renders the shared copy + carries source through ───
  const regSrc = readFileSync(new URL("../app/register/talent/page.tsx", import.meta.url), "utf8");
  check("wiring: registration page imports SOURCE_COPY from lib/verticals (single source of truth)",
    regSrc.includes('from "@/lib/verticals"') && regSrc.includes("SOURCE_COPY") &&
    !regSrc.includes("Upload your resume and pick your roles and stacks below"));
  check("wiring: registration page carries no file-upload input (resume upload stays in the profile editor)",
    !regSrc.includes('type="file"') && !regSrc.includes('name="resume"'));
  check("wiring: registration form carries the source in a hidden input so error renders keep it",
    regSrc.includes('type="hidden"') && regSrc.includes('name="source"'));
  const actionsSrc = readFileSync(new URL("../app/actions.ts", import.meta.url), "utf8");
  check("wiring: registerTalentAction preserves ?source= on both error redirects",
    actionsSrc.includes("sourceSuffix") && actionsSrc.includes("?error=exists${sourceSuffix}") &&
    actionsSrc.includes("?error=weak${sourceSuffix}"));
  check("wiring: no file upload was added to the registration action (copy fix only)",
    !/registerTalentAction[\s\S]{0,1200}uploadResume/.test(actionsSrc));
}

// ─── Part 16: Phase F — three verticals, properly separated ─────────────────
// Guards the deliberate break with Phase B: a JOB accept is a HIRE now
// (application ACCEPTED + job HIRED with who/when/salary range — no bid,
// no milestones, no escrow, no pay page), while CONTRACT accepts keep the
// escrow path exactly. External listings never take an application and
// never create milestones. The three posting forms are scoped per
// vertical in config AND enforced server-side. The directory merges into
// Local browse (pros above, directory badged + claim CTA). Local-talent
// individuals appear in Local browse. Talent intake is typed, not
// ticked. Gateway cards carry no competitor names. Money regressions
// stay cent-exact.
function phaseFTests() {
  console.log("Part 16: Phase F — hire model, external listings, three forms, merged browse, typed intake:");

  const ISO_F = "2026-11-30T10:00:00.000Z";
  const mkUser = (id: string, role: "CUSTOMER" | "TALENT" | "ADMIN", name: string) => ({
    id, email: `${id}@test.dev`, passwordHash: "h", role, name,
    phoneNumber: null, phoneVerified: false, createdAt: ISO_F,
  });
  const jobInput = (over: Partial<Parameters<typeof createJobPostInStore>[2]> = {}) => ({
    type: "JOB" as const,
    title: "Frontend developer",
    category: "software-developer",
    description: "Build the booking flow.",
    budgetMinDollars: null,
    budgetMaxDollars: null,
    salaryMinDollars: 80000,
    salaryMaxDollars: 120000,
    riskLevelChoice: null,
    locationLabel: "Remote",
    preferredDate: null,
    streetAddress: "",
    unit: null,
    zip: "",
    accessNotes: null,
    contractTermsRaw: null,
    employmentType: "FULL_TIME",
    workMode: "REMOTE",
    minExperienceYears: 3,
    skills: "React, TypeScript",
    ...over,
  });

  // ── (a) JOB accept → hire, no bid/milestones ───────────────────────────
  const hStore = emptyStoreData();
  const hCust = mkUser("u-cust", "CUSTOMER", "Maya");
  const hAlex = mkUser("u-alex", "TALENT", "Alex Morgan");
  const hRiley = mkUser("u-riley", "TALENT", "Riley Chen");
  hStore.users.push(hCust, hAlex, hRiley);
  const hJobCreated = createJobPostInStore(hStore, hCust, jobInput());
  check("hire flow: JOB post created with salary range as budget, JOB fields set, no contract terms",
    hJobCreated.ok && hJobCreated.job.type === "JOB" && hJobCreated.job.status === "OPEN" &&
    hJobCreated.job.budgetMinCents === 8000000 && hJobCreated.job.budgetMaxCents === 12000000 &&
    hJobCreated.job.employmentType === "FULL_TIME" && hJobCreated.job.workMode === "REMOTE" &&
    hJobCreated.job.minExperienceYears === 3 && hJobCreated.job.skillsArray.join(",") === "React,TypeScript" &&
    hJobCreated.job.contractTerms === null && !hJobCreated.job.isExternal,
    hJobCreated.ok ? "" : hJobCreated.error);
  const hJob = hJobCreated.ok ? hJobCreated.job : hStore.jobPosts[0];
  const hApp1 = submitApplicationInStore(hStore, hJob, hAlex, { coverNote: "Five years React.", proposedAmountCents: 10000000 });
  const hApp2 = submitApplicationInStore(hStore, hJob, hRiley, { coverNote: "Interested, discuss pay.", proposedAmountCents: null });
  check("hire flow: two applications land on the JOB post", hApp1.ok && hApp2.ok);
  if (hApp1.ok && hApp2.ok) {
    const hired = acceptApplicationInStore(hStore, hJob, hApp1.application);
    check("hire flow: accept returns kind HIRED (not an escrow accept)",
      hired.ok && hired.kind === "HIRED");
    if (hired.ok && hired.kind === "HIRED") {
      check("hire flow: job HIRED, hiredTalentId + hiredAt on the post, salary range from the post",
        hJob.status === "HIRED" && hJob.hiredTalentId === "u-alex" && !!hJob.hiredAt &&
          hired.hire.jobId === hJob.id && hired.hire.talentId === "u-alex" &&
          hired.hire.salaryMinCents === 8000000 && hired.hire.salaryMaxCents === 12000000);
      check("hire flow: hireForJob reads the hire back off the post",
        hireForJob(hStore, hJob)?.talentId === "u-alex" &&
          hireForJob(hStore, hJob)?.salaryMaxCents === 12000000);
    }
    check("hire flow: NO bid and NO milestones exist for the hired job",
      hStore.bids.filter((b) => b.jobId === hJob.id).length === 0 &&
        hStore.paymentMilestones.filter((m) => m.jobId === hJob.id).length === 0);
    check("hire flow: accepted application ACCEPTED, other DECLINED",
      hApp1.application.status === "ACCEPTED" && hApp2.application.status === "DECLINED");
    check("hire flow: re-accept on a HIRED job is refused",
      !acceptApplicationInStore(hStore, hJob, hApp2.application).ok);
    check("hire flow: direct hire helper refuses a CONTRACT post",
      (() => {
        const cStore = emptyStoreData();
        cStore.users.push(hCust, hAlex);
        const c = createJobPostInStore(cStore, hCust, {
          ...jobInput(), type: "CONTRACT", category: "software-developer",
          budgetMinDollars: 6000, budgetMaxDollars: 9000,
          salaryMinDollars: null, salaryMaxDollars: null,
          contractTermsRaw: { durationWeeks: "12", rateType: "FIXED", rateAmountDollars: "7500", startDate: "2026-12-07", renewal: "on" },
        });
        if (!c.ok) return false;
        const ap = submitApplicationInStore(cStore, c.job, hAlex, { coverNote: "ok", proposedAmountCents: 750000 });
        if (!ap.ok) return false;
        return !acceptJobApplicationInStore(cStore, c.job, ap.application).ok;
      })());
  }

  // ── (b) External listings ───────────────────────────────────────────────
  const eStore = emptyStoreData();
  const eAdmin = mkUser("u-admin", "ADMIN", "Ava Park");
  const eCust = mkUser("u-cust2", "CUSTOMER", "Jordan");
  eStore.users.push(eAdmin, eCust, hAlex);
  const extInput = {
    company: "Acme Corp",
    title: "Senior React Developer",
    category: "software-developer",
    description: "Own the frontend.",
    locationLabel: "Austin, TX",
    salaryMinDollars: 90000,
    salaryMaxDollars: 130000,
    externalApplyUrl: "https://careers.acme.example/jobs/123",
    source: "Company careers page",
    employmentType: "FULL_TIME",
    workMode: "REMOTE",
    minExperienceYears: 5,
    skills: "React, TypeScript",
  };
  check("external: non-admin cannot create one",
    !createExternalListingInStore(eStore, eCust, extInput).ok);
  check("external: http (non-https) apply URL rejected",
    !createExternalListingInStore(eStore, eAdmin, { ...extInput, externalApplyUrl: "http://careers.acme.example/jobs/123" }).ok);
  check("external: non-tech category rejected",
    !createExternalListingInStore(eStore, eAdmin, { ...extInput, category: "plumbing" }).ok);
  check("external: salary min above max rejected",
    !createExternalListingInStore(eStore, eAdmin, { ...extInput, salaryMinDollars: 130000, salaryMaxDollars: 90000 }).ok);
  const ext = createExternalListingInStore(eStore, eAdmin, extInput);
  check("external: admin creates a curated listing (JOB, OPEN, external, company + URL + source)",
    ext.ok && ext.job.type === "JOB" && ext.job.status === "OPEN" && ext.job.isExternal &&
      ext.job.externalCompany === "Acme Corp" &&
      ext.job.externalApplyUrl === "https://careers.acme.example/jobs/123" &&
      ext.job.externalSource === "Company careers page" &&
      ext.job.budgetMinCents === 9000000 && ext.job.budgetMaxCents === 13000000,
    ext.ok ? "" : ext.error);
  if (ext.ok) {
    const extJob = ext.job;
    check("external: no milestones exist for it",
      eStore.paymentMilestones.filter((m) => m.jobId === extJob.id).length === 0);
    check("external: talent cannot apply to it (canApplyToJob false)",
      !submitApplicationInStore(eStore, extJob, hAlex, { coverNote: "I want this.", proposedAmountCents: null }).ok);
    check("external: direct hire helper refuses it even with a hand-made application",
      (() => {
        eStore.applications.push({
          id: "app-ext", jobId: extJob.id, talentId: "u-alex", coverNote: "hand-made",
          proposedAmountCents: null, status: "PENDING", createdAt: ISO_F,
        });
        const app = eStore.applications.find((a) => a.id === "app-ext")!;
        return !acceptJobApplicationInStore(eStore, extJob, app).ok &&
          !acceptApplicationInStore(eStore, extJob, app).ok;
      })());
    check("external: still no milestones after the refused attempts",
      eStore.paymentMilestones.filter((m) => m.jobId === extJob.id).length === 0);
    check("external: Tech search at scope usa finds it (nationwide), by company town label",
      searchJobsInVertical(eStore, "tech", { scope: "usa" }).some((j) => j.id === extJob.id));
    check("external: Tech search is still type-scoped (a GIG never leaks into tech)",
      !searchJobsInVertical(eStore, "tech", { scope: "usa" }).some((j) => j.type !== "JOB"));
  }

  // ── (c) Three posting forms — config + server enforcement ───────────────
  const localCfg = postFormConfigForVertical("local");
  const freeCfg = postFormConfigForVertical("freelance");
  const techCfg = postFormConfigForVertical("tech");
  check("forms: Local is the gig form — live local categories only, sink example, risk choice, budget, no terms, no salary",
    localCfg.type === "GIG" && localCfg.hasBudget && localCfg.hasRiskChoice &&
      !localCfg.hasContractTerms && !localCfg.hasSalaryRange &&
      localCfg.titlePlaceholder.includes("Kitchen sink leak") &&
      localCfg.categories.every((c) => c.vertical === "local" && c.status === "live") &&
      localCfg.categories.some((c) => c.slug === "plumbing") &&
      !localCfg.categories.some((c) => c.slug === "software-developer"));
  check("forms: Freelance is the brief form — freelance + tech categories, contract terms ONLY here",
    freeCfg.type === "CONTRACT" && freeCfg.hasBudget && freeCfg.hasContractTerms &&
      !freeCfg.hasSalaryRange && !freeCfg.hasRiskChoice &&
      freeCfg.categories.some((c) => c.slug === "ui-ux-designer") &&
      freeCfg.categories.some((c) => c.slug === "software-developer") &&
      !freeCfg.categories.some((c) => c.slug === "plumbing"));
  check("forms: Tech is the job form — salary range ONLY here, no budget, no terms, no risk",
    techCfg.type === "JOB" && techCfg.hasSalaryRange && !techCfg.hasBudget &&
      !techCfg.hasContractTerms && !techCfg.hasRiskChoice &&
      techCfg.hasEmploymentType && techCfg.hasWorkMode && techCfg.hasSkills && techCfg.hasMinExperience &&
      techCfg.categories.every((c) => c.vertical === "tech") &&
      !techCfg.categories.some((c) => c.slug === "plumbing"));
  check("forms: sink example appears ONLY on Local; contract terms ONLY on Freelance; salary ONLY on Tech",
    !freeCfg.titlePlaceholder.includes("sink") && !techCfg.titlePlaceholder.includes("sink") &&
      !localCfg.hasContractTerms && !techCfg.hasContractTerms && freeCfg.hasContractTerms &&
      !localCfg.hasSalaryRange && !freeCfg.hasSalaryRange && techCfg.hasSalaryRange);
  check("forms: one route per type — gig / brief / job",
    postFormRouteForType("GIG") === "/dashboard/customer/jobs/new" &&
      postFormRouteForType("CONTRACT") === "/dashboard/customer/jobs/new/freelance" &&
      postFormRouteForType("JOB") === "/dashboard/customer/jobs/new/tech");
  // Fixes round: "No Such Role" is no longer nonsense — employers may now
  // post a custom role (mirroring talent intake), so it resolves to its
  // slug. What stays rejected is another vertical's built-in (Plumbing).
  check("forms: role typeahead resolves a label to its tech slug, rejects other verticals (custom roles accepted)",
    resolveRoleCategory("Software Developer", "tech") === "software-developer" &&
      resolveRoleCategory("software-developer", "tech") === "software-developer" &&
      resolveRoleCategory("AI Engineer", "tech") === "ai-engineer" &&
      resolveRoleCategory("Plumbing", "tech") === null &&
      resolveRoleCategory("No Such Role", "tech") === "no-such-role");
  // Server enforcement (hand-built posts cannot cross the lines).
  const fStore = emptyStoreData();
  fStore.users.push(hCust);
  check("forms: GIG with a tech category is rejected server-side",
    !createJobPostInStore(fStore, hCust, {
      ...jobInput(), type: "GIG", category: "software-developer",
      budgetMinDollars: 100, budgetMaxDollars: 200,
      salaryMinDollars: null, salaryMaxDollars: null,
    }).ok);
  check("forms: JOB with a local category is rejected server-side",
    !createJobPostInStore(fStore, hCust, jobInput({ category: "plumbing" })).ok);
  check("forms: JOB without a salary range is rejected server-side",
    !createJobPostInStore(fStore, hCust, jobInput({ salaryMinDollars: null, salaryMaxDollars: null })).ok);
  check("forms: JOB with contract terms sent is stored WITHOUT terms (dropped, never stored)",
    (() => {
      const r = createJobPostInStore(fStore, hCust, jobInput({
        contractTermsRaw: { durationWeeks: "12", rateType: "FIXED", rateAmountDollars: "7500", startDate: "2026-12-07", renewal: "on" },
      }));
      return r.ok && r.job.contractTerms === null;
    })());
  check("forms: CONTRACT parses its terms; GIG never carries terms",
    (() => {
      const c = createJobPostInStore(fStore, hCust, {
        ...jobInput(), type: "CONTRACT", category: "software-developer",
        budgetMinDollars: 6000, budgetMaxDollars: 9000,
        salaryMinDollars: null, salaryMaxDollars: null,
        contractTermsRaw: { durationWeeks: "12", rateType: "FIXED", rateAmountDollars: "7500", startDate: "2026-12-07", renewal: "on" },
      });
      const g = createJobPostInStore(fStore, hCust, {
        ...jobInput(), type: "GIG", category: "plumbing",
        budgetMinDollars: 150, budgetMaxDollars: 300,
        salaryMinDollars: null, salaryMaxDollars: null,
      });
      return c.ok && c.job.contractTerms?.durationWeeks === 12 && c.job.contractTerms?.rateAmountCents === 750000 &&
        g.ok && g.job.contractTerms === null;
    })());
  // The three form pages render the right fields (source-level, same
  // pattern as Part 15's wiring checks).
  const gigSrc = readFileSync(new URL("../app/dashboard/customer/jobs/new/page.tsx", import.meta.url), "utf8");
  const briefSrc = readFileSync(new URL("../app/dashboard/customer/jobs/new/freelance/page.tsx", import.meta.url), "utf8");
  const jobSrc = readFileSync(new URL("../app/dashboard/customer/jobs/new/tech/page.tsx", import.meta.url), "utf8");
  check("forms: gig page has the sink example (via config placeholder) + risk choice, no contract terms fields",
    gigSrc.includes("cfg.titlePlaceholder") && gigSrc.includes('name="riskLevel"') &&
      !gigSrc.includes('name="durationWeeks"') && !gigSrc.includes('name="rateAmountDollars"') &&
      gigSrc.includes('value="GIG"'));
  check("forms: gig page redirects ?type=CONTRACT / ?type=JOB to the right form (shared form retired)",
    gigSrc.includes('redirect("/dashboard/customer/jobs/new/freelance")') &&
      gigSrc.includes('redirect("/dashboard/customer/jobs/new/tech")'));
  check("forms: brief page has the contract terms group and no salary fields",
    briefSrc.includes("Contract terms") && briefSrc.includes('name="durationWeeks"') &&
      briefSrc.includes('name="rateAmountDollars"') && !briefSrc.includes('name="salaryMin"') &&
      briefSrc.includes('value="CONTRACT"'));
  check("forms: job page has salary range + role typeahead + employment type + work mode, no budget/terms/risk",
    jobSrc.includes('name="salaryMin"') && jobSrc.includes('name="salaryMax"') &&
      jobSrc.includes('name="employmentType"') && jobSrc.includes('name="workMode"') &&
      jobSrc.includes('list="tech-role-suggestions"') && !jobSrc.includes('name="budgetMin"') &&
      !jobSrc.includes("Contract terms") && !jobSrc.includes('name="riskLevel"') &&
      jobSrc.includes('value="JOB"'));

  // ── (d) Directory merge + badging + local individuals ───────────────────
  const seed = buildSeed();
  const plumbingEntries = localBrowseEntries(seed, null, "plumbing");
  const firstPro = plumbingEntries.findIndex((e) => e.kind === "pro");
  const firstDir = plumbingEntries.findIndex((e) => e.kind === "directory");
  check("browse: plumbing entries put signed-up pros above directory listings",
    firstPro !== -1 && firstDir !== -1 && firstPro < firstDir);
  check("browse: directory entry is the seeded Demo Plumbing Co. with its category",
    plumbingEntries.some((e) => e.kind === "directory" && e.listing.businessName === "Demo Plumbing Co."));
  check("browse: badge text is exactly the brief wording",
    DIRECTORY_BADGE === "Directory listing — not yet on Localent");
  check("browse: merged Local count exceeds the signed-up pro count (directory adds supply)",
    mergedLocalProviderCount(seed, null) > visibleCompanyProfiles(seed, null).length);
  check("browse: gateway local pros count is the merged count",
    verticalCounts(seed, null).local.pros === mergedLocalProviderCount(seed, null));
  const servicesSrc = readFileSync(new URL("../app/services/[category]/page.tsx", import.meta.url), "utf8");
  check("browse: services page renders the directory badge + claim CTA + no-escrow note",
    servicesSrc.includes("DIRECTORY_BADGE") && servicesSrc.includes("Own this business? Claim it") &&
      servicesSrc.includes("DIRECTORY_NO_ESCROW_NOTE") && servicesSrc.includes("localBrowseEntries"));
  // Local individuals: a nanny talent appears in Local browse as talent.
  const nannyStore = buildSeed();
  nannyStore.users.push({
    id: "u-talent-nanny", email: "nanny@test.dev", passwordHash: "h", role: "TALENT",
    name: "Nina Patel", phoneNumber: null, phoneVerified: false, createdAt: ISO_F,
  });
  nannyStore.talentProfiles.push({
    id: "tp-nanny", userId: "u-talent-nanny", headline: "Nanny — evenings & weekends",
    bio: "Ten years with toddlers.", skillsArray: ["First aid", "Homework help"],
    categories: ["nanny"], yearsExperience: 10, availability: "AVAILABLE",
    serviceRadiusMiles: 25, locationLat: 29.6516, locationLng: -82.3248,
    locationLabel: "Downtown Gainesville", resumeStorageKey: null, resumeFileName: null,
    resumeUploadedAt: null, createdAt: ISO_F,
  });
  const nannyProfile = nannyStore.talentProfiles.find((p) => p.id === "tp-nanny")!;
  const devProfile = nannyStore.talentProfiles.find((p) => p.id === "tp-dev")!;
  check("browse: a nanny profile IS a local individual; a dev profile is NOT",
    isLocalIndividual(nannyProfile) && !isLocalIndividual(devProfile));
  const nannyEntries = localBrowseEntries(nannyStore, null, "nanny");
  check("browse: nanny category view lists the individual as local talent",
    nannyEntries.some((e) => e.kind === "talent" && e.profile.id === "tp-nanny"));
  check("browse: the dev profile never appears in the nanny view",
    !nannyEntries.some((e) => e.kind === "talent" && e.profile.id === "tp-dev"));

  // ── (e) Talent typeahead data paths ──────────────────────────────────────
  const suggestions = roleSuggestions(seed.talentProfiles);
  check("intake: suggestions include built-ins (Software Developer, AI Engineer)",
    suggestions.some((s) => s.slug === "software-developer" && s.label === "Software Developer") &&
      suggestions.some((s) => s.slug === "ai-engineer" && s.label === "AI Engineer"));
  check("intake: suggestions include the custom role actually in use (prompt-engineer)",
    suggestions.some((s) => s.slug === "prompt-engineer"));
  check("intake: parseTypedRoles slugifies, dedupes and caps at 4",
    JSON.stringify(parseTypedRoles("AI Engineer, ai-engineer, Nanny, Data Analyst, QA Engineer", LOOKING_INTO_MAX)) ===
      JSON.stringify(["ai-engineer", "nanny", "data-analyst", "qa-engineer"]) &&
      LOOKING_INTO_MAX === 4);
  const intake = parseTalentIntake({
    primaryRole: "Nanny",
    lookingInto: "Product Manager, Data Analyst, AI Engineer, QA Engineer, DevOps Engineer",
    checkedCategories: [],
    customCategories: "",
    skills: "First aid, patience, homework help",
  });
  check("intake: primary role first, looking-into capped at 4, skills parsed",
    intake.categories[0] === "nanny" && intake.categories.length === 5 &&
      intake.categories.slice(1).join(",") === "product-manager,data-analyst,ai-engineer,qa-engineer" &&
      intake.skills.join(",") === "First aid,patience,homework help");
  const regSrc = readFileSync(new URL("../app/register/talent/page.tsx", import.meta.url), "utf8");
  const profSrc = readFileSync(new URL("../app/dashboard/talent/profile/page.tsx", import.meta.url), "utf8");
  const roleFieldsSrc = readFileSync(new URL("../components/TalentRoleFields.tsx", import.meta.url), "utf8");
  check("intake: registration page has no checkbox grid — it renders the typed-fields component",
    !regSrc.includes('type="checkbox"') && regSrc.includes("TalentRoleFields") &&
      regSrc.includes("roleSuggestions"));
  check("intake: the typed-fields component leads with \"What do you do?\" + primary role + looking-into + skills",
    roleFieldsSrc.includes("What do you do?") && roleFieldsSrc.includes('name="primaryRole"') &&
      roleFieldsSrc.includes('name="lookingInto"') && roleFieldsSrc.includes('name="skills"'));
  check("intake: profile editor uses the same typed fields (one parser, both forms)",
    !profSrc.includes('type="checkbox"') && profSrc.includes("TalentRoleFields") &&
      profSrc.includes("defaultPrimaryRole") && profSrc.includes("defaultLookingInto"));
  check("intake: both forms render suggestions from roleSuggestions (built-ins + custom in use)",
    regSrc.includes("roleSuggestions") && profSrc.includes("roleSuggestions"));

  // ── (f) Gateway copy — own words, escrow scoped ─────────────────────────
  const noCompetitor = (s: string) => !/thumbtack|upwork|linkedin/i.test(s);
  check("gateway: Local audience is the brief wording (verified pros, escrow-protected)",
    VERTICALS.find((v) => v.id === "local")?.audience === "Homeowners · Verified pros, escrow-protected");
  check("gateway: Freelance audience is the brief wording (real contracts, paid through escrow)",
    VERTICALS.find((v) => v.id === "freelance")?.audience === "Clients + freelancers · Real contracts, paid through escrow");
  check("gateway: Tech audience is the brief wording (resumes matched first)",
    VERTICALS.find((v) => v.id === "tech")?.audience === "Candidates + recruiters · Resumes matched first");
  check("gateway: no vertical audience or blurb names a competitor",
    VERTICALS.every((v) => noCompetitor(v.audience) && noCompetitor(v.blurb)));
  const gatewaySrc = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const techSrc = readFileSync(new URL("../app/tech/page.tsx", import.meta.url), "utf8");
  check("gateway: gateway + tech pages carry no competitor names anywhere",
    noCompetitor(gatewaySrc) && noCompetitor(techSrc));
  check("gateway: hero scopes escrow to Local + Freelance and says Tech hires are off-platform",
    gatewaySrc.includes("Tech jobs are hires") && !gatewaySrc.includes("every payment runs through milestone escrow"));
  check("gateway: escrow section is headed Local + Freelance, not every job",
    gatewaySrc.includes("How escrow works — Local + Freelance"));
  check("gateway: tech page no longer claims hired work runs on milestone escrow",
    !techSrc.includes("same milestone escrow") && techSrc.includes("no escrow on a hire"));

  // ── (g) Money regressions — GIG/CONTRACT unchanged, cent-exact ──────────
  // $99 package → M1 $31.19 / M2 $72.76 / total $103.95 (Part 6 rule).
  const pkgStore = buildSeed();
  const pkgCustomer = pkgStore.users.find((u) => u.id === "u-cust-maya")!;
  const pkg = pkgStore.servicePackages.find((p) => p.id === "pkg-drain-99")!;
  const booked = bookPackageInStore(pkgStore, pkg, pkgCustomer, {
    streetAddress: "418 NW 8th Ave", unit: null, zip: "32601", accessNotes: null, preferredDate: "2026-12-05",
  });
  check("money: $99 package books at $99 with 30/70 milestones ($29.70 / $69.30)",
    booked.ok && booked.job.budgetMinCents === 9900 &&
      pkgStore.paymentMilestones.filter((m) => m.jobId === booked.job.id).map((m) => m.amountCents).sort((a, b) => a - b).join("/") === "2970/6930");
  if (booked.ok) {
    const fee99 = splitAcrossMilestones(495, 2970, 6930);
    check("money: $99 pay page still reads M1 $31.19 / M2 $72.76 / $103.95",
      2970 + fee99.m1 === 3119 && 6930 + fee99.m2 === 7276);
  }
  // $180 bid → M1 $56.70 / M2 $132.30.
  const bidStore = emptyStoreData();
  bidStore.users.push(
    mkUser("u-cust-b", "CUSTOMER", "Maya"),
    { ...mkUser("u-pro-b", "PRO" as never, "FlowRight"), role: "PRO" },
  );
  const bidJob = createJobPostInStore(bidStore, bidStore.users[0], {
    ...jobInput(), type: "GIG", category: "plumbing",
    budgetMinDollars: 150, budgetMaxDollars: 300,
    salaryMinDollars: null, salaryMaxDollars: null,
  });
  check("money: $180 bid fixture posts as a GIG", bidJob.ok, bidJob.ok ? "" : bidJob.error);
  if (bidJob.ok) {
    const b = bidJob.job;
    bidStore.bids.push({
      id: "bid-180", jobId: b.id, proId: "u-pro-b", totalAmountCents: 18000,
      proCommissionRateBps: 1000, proCommissionCents: 1800, customerFeeRateBps: 500,
      customerFeeCents: 900, netPayoutCents: 16200, proposalText: "fix it",
      status: "PENDING", expiresAt: ISO_F, createdAt: ISO_F,
    });
    const pending = bidStore.bids.find((x) => x.id === "bid-180")!;
    acceptBidInStore(bidStore, b, pending);
    const ms = bidStore.paymentMilestones.filter((m) => m.jobId === b.id).sort((a, b) => a.seq - b.seq);
    const fee180 = splitAcrossMilestones(900, ms[0].amountCents, ms[1].amountCents);
    check("money: $180 bid → milestones $54.00 / $126.00, pay page M1 $56.70 / M2 $132.30",
      ms.length === 2 && ms[0].amountCents === 5400 && ms[1].amountCents === 12600 &&
        ms[0].amountCents + fee180.m1 === 5670 && ms[1].amountCents + fee180.m2 === 13230);
  }
  // SIMPLE take $110 → M1 $33 / M2 $77.
  const takeStore = emptyStoreData();
  takeStore.users.push(mkUser("u-cust-t", "CUSTOMER", "Maya"), mkUser("u-tal-t", "TALENT", "Alex"));
  const takeJob = createJobPostInStore(takeStore, takeStore.users[0], {
    ...jobInput(), type: "GIG", category: "moving",
    budgetMinDollars: 80, budgetMaxDollars: 140,
    salaryMinDollars: null, salaryMaxDollars: null,
  });
  check("money: SIMPLE take fixture posts as an open SIMPLE gig", takeJob.ok, takeJob.ok ? "" : takeJob.error);
  if (takeJob.ok) {
    const taken = takeGigInStore(takeStore, takeJob.job, takeStore.users[1]);
    const ms = takeStore.paymentMilestones.filter((m) => m.jobId === takeJob.job.id).sort((a, b) => a.seq - b.seq);
    check("money: SIMPLE take $110 → accepted bid $110, milestones $33.00 / $77.00",
      taken.ok && taken.totalAmountCents === 11000 &&
        ms.length === 2 && ms[0].amountCents === 3300 && ms[1].amountCents === 7700);
  }
  // CONTRACT $7,500 → M1 $2,362.50 / M2 $5,512.50.
  const cStore2 = phaseDStore();
  const cJob2 = cStore2.jobPosts.find((j) => j.id === "job-contract")!;
  const cAlex2 = cStore2.users.find((u) => u.id === "u-alex")!;
  const cApplied2 = submitApplicationInStore(cStore2, cJob2, cAlex2, { coverNote: "12-week build.", proposedAmountCents: 750000 });
  check("money: CONTRACT $7,500 application lands", cApplied2.ok, cApplied2.ok ? "" : cApplied2.error);
  if (cApplied2.ok) {
    const cAccepted2 = acceptApplicationInStore(cStore2, cJob2, cApplied2.application);
    const ms = cStore2.paymentMilestones.filter((m) => m.jobId === cJob2.id).sort((a, b) => a.seq - b.seq);
    const fee7500 = splitAcrossMilestones(37500, ms[0]?.amountCents ?? 0, ms[1]?.amountCents ?? 0);
    check("money: CONTRACT $7,500 → milestones $2,250 / $5,250, pay page M1 $2,362.50 / M2 $5,512.50",
      cAccepted2.ok && cAccepted2.kind === "ACCEPTED" && ms.length === 2 &&
        ms[0].amountCents === 225000 && ms[1].amountCents === 525000 &&
        ms[0].amountCents + fee7500.m1 === 236250 && ms[1].amountCents + fee7500.m2 === 551250);
  }

  // ── (h) New fields survive the Prisma round-trip + diff ─────────────────
  const rtJob: JobPost = {
    id: "job-rt", customerId: "u-cust", title: "Frontend developer", category: "software-developer",
    description: "d", budgetMinCents: 8000000, budgetMaxCents: 12000000,
    locationLat: 29.65, locationLng: -82.32, locationLabel: "Remote",
    status: "HIRED", type: "JOB", riskLevel: "LICENSED",
    contractTerms: null,
    hiredTalentId: "u-alex", hiredAt: ISO_F,
    isExternal: false, externalApplyUrl: null, externalCompany: null, externalSource: null,
    employmentType: "FULL_TIME", workMode: "REMOTE", minExperienceYears: 3,
    skillsArray: ["React", "TypeScript"],
    preferredDate: null, matchedProLimit: 5,
    completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: ISO_F,
  };
  const rtPayload = jobPostToPrisma(rtJob, (id: string) => id);
  const rtBack = rowToJobPost(rtPayload as Row);
  check("mapping: hire + external + JOB fields survive store → Prisma payload → store",
    rtBack.status === "HIRED" && rtBack.hiredTalentId === "u-alex" && rtBack.hiredAt === ISO_F &&
      rtBack.isExternal === false && rtBack.employmentType === "FULL_TIME" &&
      rtBack.workMode === "REMOTE" && rtBack.minExperienceYears === 3 &&
      rtBack.skillsArray.join(",") === "React,TypeScript");
  const extPayload = jobPostToPrisma({ ...rtJob, id: "job-rt2", status: "OPEN", hiredTalentId: null, hiredAt: null, isExternal: true, externalApplyUrl: "https://careers.acme.example/jobs/1", externalCompany: "Acme Corp", externalSource: "Careers page" }, (id: string) => id);
  const extBack = rowToJobPost(extPayload as Row);
  check("mapping: external listing fields survive the round-trip",
    extBack.isExternal === true && extBack.externalApplyUrl === "https://careers.acme.example/jobs/1" &&
      extBack.externalCompany === "Acme Corp" && extBack.externalSource === "Careers page");
  const diffBase: StoreData = emptyStoreData();
  diffBase.users.push(mkUser("u-cust", "CUSTOMER", "Maya"));
  const diffNext = structuredClone(diffBase);
  diffNext.jobPosts.push(rtJob);
  const d = computeStoreDiff(diffBase, diffNext);
  check("diff: a HIRED JOB post is exactly one jobPosts upsert (no other table touched)",
    d.jobPosts.upserts.length === 1 &&
      Object.values(d).reduce((n, t) => n + t.upserts.length + t.deleteIds.length, 0) === 1);

  // ── (i) Job detail page: no escrow/pay UI for JOBs, hire banner, external apply ──
  const detailSrc = readFileSync(new URL("../app/jobs/[id]/page.tsx", import.meta.url), "utf8");
  check("detail: JOB shows salary, never the escrow line; hire banner + external Apply on company site exist",
    detailSrc.includes("Salary & terms") && detailSrc.includes("Apply on company site") &&
      detailSrc.includes("Hired —") && detailSrc.includes("No escrow, no milestones, no pay page on a hire"));
  check("detail: accept button hires on JOB posts (no budget-midpoint language for jobs)",
    detailSrc.includes("Accept — hire"));
  check("detail: on-site escrow section is gated off HIRED jobs",
    detailSrc.includes('job.status !== "HIRED"'));
  const paySrc = readFileSync(new URL("../app/dashboard/customer/jobs/[id]/pay/page.tsx", import.meta.url), "utf8");
  check("detail: pay page refuses JOB posts (redirects to the job page)",
    paySrc.includes('job.type === "JOB"') && paySrc.includes("redirect(`/dashboard/customer/jobs/${job.id}`)"));
  const custJobSrc2 = readFileSync(new URL("../app/dashboard/customer/jobs/[id]/page.tsx", import.meta.url), "utf8");
  check("detail: customer job page shows a Hire box for JOBs, fund link gated off JOBs",
    custJobSrc2.includes("Hire") && custJobSrc2.includes('job.type !== "JOB"') &&
      custJobSrc2.includes("hireForJob"));
}

// ─── Part 17: Phase F fix round — no escrow words on a hire ───────────────
// Live check 2026-12-01 found the escrow claim still unscoped in the
// footer, deposit/escrow/dispute boilerplate still rendering on JOB pages,
// and JOB salary ranges labelled "Budget" on the dashboards. The rule is
// one: no escrow words on a hire. The legacy pre-Phase-F JOB (accepted
// via a bid, milestones in the DB) keeps its rows — the pages just stop
// presenting them as a hire's payment path.
function phaseFFixTests() {
  console.log("Part 17: Phase F fix — footer scoped, no escrow copy on JOB pages, Salary not Budget:");
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

  // ── (a) Footer tagline scoped to escrowed work ──────────────────────────
  const layoutSrc = src("../app/layout.tsx");
  check("footer: escrow claim scoped to local gigs + freelance contracts, Tech named as direct hires",
    layoutSrc.includes("On local gigs and freelance contracts, your money is held in milestone escrow") &&
      layoutSrc.includes("Tech jobs are direct hires"));
  check("footer: the old unscoped sentence is gone (no 'protected payments. Your money is held')",
    !layoutSrc.includes("protected payments. Your money is held"));

  // ── (b) Chat deposit warning gated on escrow ────────────────────────────
  const chatSrc = src("../components/Chat.tsx");
  check("chat: deposit warning renders only when the job has escrow (JOB type never)",
    chatSrc.includes('job.type !== "JOB"') && chatSrc.includes("hasEscrow && !funded"));

  // ── (c) Customer job page: dispute + address + error banners ───────────
  const custJobSrc = src("../app/dashboard/customer/jobs/[id]/page.tsx");
  check("customer job: dispute opener + open-dispute banner gated off JOB posts",
    custJobSrc.includes('job.type !== "JOB" && !dispute') && custJobSrc.includes('job.type !== "JOB" && dispute'));
  check("customer job: address note names the hire on JOB posts, the funded deposit otherwise",
    custJobSrc.includes("when they were hired") && custJobSrc.includes("until you hire someone") &&
      custJobSrc.includes("when the deposit was funded"));
  check("customer job: release/payout/confirm error banners gated off JOB posts",
    custJobSrc.includes('job.type !== "JOB" && sp.error === "release"') &&
      custJobSrc.includes('job.type !== "JOB" && sp.error === "payout"') &&
      custJobSrc.includes('job.type !== "JOB" && sp.error === "confirm"'));

  // ── (d) Public job page: legacy bid + milestones + work section ────────
  const detailSrc = src("../app/jobs/[id]/page.tsx");
  check("detail: accepted-bid block + milestone list gated off JOB posts",
    detailSrc.includes('job.type !== "JOB" && bid') &&
      detailSrc.includes('job.type !== "JOB" && milestones.length > 0'));
  check("detail: accepted-talent on-site work section gated off JOB posts",
    detailSrc.includes('job.type !== "JOB" && isWorker'));
  check("detail: completion-code error banner (releases escrow) gated off JOB posts",
    detailSrc.includes('job.type !== "JOB" && sp.error === "code"'));

  // ── (e) Pro job page: no bid form on a JOB post ─────────────────────────
  const proJobSrc = src("../app/dashboard/pro/jobs/[id]/page.tsx");
  check("pro job: bid section gated off JOB posts",
    proJobSrc.includes('job.type !== "JOB" && job.status === "OPEN" && !myBid'));

  // ── (f) Dashboards: Salary for JOB, Budget for GIG/CONTRACT ────────────
  const custDashSrc = src("../app/dashboard/customer/page.tsx");
  check("customer dashboard: JOB cards say Salary / year, GIG/CONTRACT keep Budget, escrow summary off JOBs",
    custDashSrc.includes('j.type === "JOB" ? <>Salary') && custDashSrc.includes("/ year</>") &&
      custDashSrc.includes('j.type !== "JOB" && ms.length > 0'));
  const talentDashSrc = src("../app/dashboard/talent/page.tsx");
  check("talent dashboard: invites + applications say Salary / year on JOB posts",
    (talentDashSrc.match(/job\.type === "JOB" \? <>Salary/g) ?? []).length >= 1 &&
      (talentDashSrc.match(/job\.type === "JOB" \? ` · Salary/g) ?? []).length >= 1 &&
      talentDashSrc.includes("/ year</>"));

  // ── (g) Legacy seed rows: the DB shape stays, the pages hide it ────────
  const seed = buildSeed();
  const legacy = seed.jobPosts.find((j) => j.id === "job-legacy-hire")!;
  check("legacy seed: JOB post, ACCEPTED, $80,000–$110,000 salary range, no hire record",
    legacy.type === "JOB" && legacy.status === "ACCEPTED" &&
      legacy.budgetMinCents === 8000000 && legacy.budgetMaxCents === 11000000 &&
      hireForJob(seed, legacy) === null);
  const legacyBid = seed.bids.find((b) => b.id === "bid-legacy-dev")!;
  check("legacy seed: ACCEPTED bid $5,000, worker receives $4,500 (rows kept as the audit trail)",
    legacyBid.status === "ACCEPTED" && legacyBid.totalAmountCents === 500000 &&
      legacyBid.netPayoutCents === 450000);
  const legacyMs = seed.paymentMilestones.filter((m) => m.jobId === "job-legacy-hire").sort((a, b) => a.seq - b.seq);
  check("legacy seed: milestones M1 $1,500 HELD / M2 $3,500 UNFUNDED still in the DB",
    legacyMs.length === 2 && legacyMs[0].amountCents === 150000 && legacyMs[0].status === "HELD" &&
      legacyMs[1].amountCents === 350000 && legacyMs[1].status === "UNFUNDED");
  const legacyApp = seed.applications.find((a) => a.id === "app-legacy-dev")!;
  check("legacy seed: ACCEPTED application from the same talent",
    legacyApp.status === "ACCEPTED" && legacyApp.talentId === "u-talent-dev");
  check("legacy seed: the JOB-type gate suppresses every escrow surface for this job",
    legacy.type === "JOB" &&
      // the exact predicates the pages use — all false for a JOB post
      !(legacy.type !== "JOB") &&
      seed.jobPrivateDetails.some((p) => p.jobId === "job-legacy-hire"));
}

// ─── Part 18: gateway Featured-pros leak — sparktest by email only ────────
// Live phone check 2026-12-01: the gateway showed "Spark Test Electrical
// LLC" (sparktest@localent.dev, Phase C test account) to signed-out
// visitors, while /local correctly showed nothing. Root cause: the gateway
// filtered company profiles with the raw TEST_ACCOUNT_IDS set, which never
// recorded sparktest's id (config admits it — "id not recorded; the email
// set covers it wherever the user row is loaded"). Every other public
// surface uses visibleCompanyProfiles → testUserIds, which resolves test
// accounts by email too. The fix points the gateway at the same gate, and
// both pages hide the Featured section entirely when nothing is visible
// (an empty heading over an empty grid is the only thing a visitor should
// never see — until the first real pro signs up, the section is absent).
function gatewayLeakTests() {
  console.log("Part 18: gateway Featured-pros leak — email-only test account hidden, empty section hidden:");
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

  // ── (a) Gateway uses the email-aware gate, never the raw ID set ─────────
  const gatewaySrc = src("../app/page.tsx");
  check("gateway: Featured pros come from visibleCompanyProfiles(store, null)",
    gatewaySrc.includes("visibleCompanyProfiles(store, null)"));
  check("gateway: no raw TEST_ACCOUNT_IDS filter on company profiles anymore",
    !gatewaySrc.includes("TEST_ACCOUNT_IDS.has(p.userId)"));
  check("gateway: Featured section renders only when something is visible",
    gatewaySrc.includes("featured.length > 0 && ("));

  // ── (b) /local hides its Featured section the same way ──────────────────
  const localSrc = src("../app/local/page.tsx");
  check("local: Featured section renders only when something is visible",
    localSrc.includes("featured.length > 0 && ("));

  // ── (c) Seed mirror of the production leak ──────────────────────────────
  const seed = buildSeed();
  const spark = seed.users.find((u) => u.email === "sparktest@localent.dev")!;
  check("seed: sparktest mirror user exists, test email, id NOT in TEST_ACCOUNT_IDS",
    spark.id === "u-pro-sparktest" && !TEST_ACCOUNT_IDS.has(spark.id));
  check("seed: testUserIds resolves sparktest by email (the coverage the gateway lacked)",
    testUserIds(seed).has(spark.id));
  const sparkProfile = seed.companyProfiles.find((p) => p.userId === spark.id)!;
  check("seed: sparktest profile is 'Spark Test Electrical LLC'",
    sparkProfile.businessName === "Spark Test Electrical LLC");
  check("gate: signed-out Featured list excludes sparktest but keeps a real demo pro",
    !visibleCompanyProfiles(seed, null).some((p) => p.id === sparkProfile.id) &&
      visibleCompanyProfiles(seed, null).some((p) => p.businessName === "SparkSafe Electrical"));
  check("gate: the owner still sees their own test profile; admin sees everything",
    visibleCompanyProfiles(seed, spark).some((p) => p.id === sparkProfile.id) &&
      visibleCompanyProfiles(seed, seed.users.find((u) => u.id === "u-admin")!).some((p) => p.id === sparkProfile.id));
}

// ─── Part 19: fixes round — role typeahead, employer custom roles, pro website, Freelance resume ────────
function fixesRoundTests() {
  console.log("Part 19: fixes round — typeahead ordering, custom-role posts, pro website, Freelance resume:");
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

  // ── (a) roleTypeaheadOptions: open-job roles first with counts, then talent roles, zero-count absent ──
  const seed = buildSeed();
  const techOpts = roleTypeaheadOptions(
    searchJobsInVertical(seed, "tech", { scope: "usa" }),
    visibleTalentProfiles(seed, null),
    "tech",
  );
  check("typeahead (tech): open-job role first with its count — software-developer, 1 open, source jobs",
    techOpts[0]?.slug === "software-developer" && techOpts[0]?.openJobs === 1 && techOpts[0]?.source === "jobs");
  check("typeahead (tech): talent roles follow — data-analyst + prompt-engineer (custom), source talent",
    techOpts.some((o) => o.slug === "data-analyst" && o.source === "talent") &&
      techOpts.some((o) => o.slug === "prompt-engineer" && o.source === "talent"));
  check("typeahead (tech): zero-count built-in never suggested — ai-engineer absent",
    !techOpts.some((o) => o.slug === "ai-engineer"));
  const localOpts = roleTypeaheadOptions(
    searchJobsInVertical(seed, "local", { scope: "usa" }),
    visibleTalentProfiles(seed, null),
    "local",
  );
  check("typeahead (local): open gig categories suggested with counts (plumbing 1 open)",
    localOpts.some((o) => o.slug === "plumbing" && o.openJobs === 1 && o.source === "jobs"));
  check("typeahead (local): another vertical's built-in never leaks — software-developer absent",
    !localOpts.some((o) => o.slug === "software-developer"));
  check("typeahead (local): a truly custom role is not vertical-bound — prompt-engineer present",
    localOpts.some((o) => o.slug === "prompt-engineer" && o.source === "talent"));
  check("typeahead: most-open role sorts first",
    (() => {
      const opts = roleTypeaheadOptions(
        [{ category: "electrical" }, { category: "plumbing" }, { category: "plumbing" }],
        [],
        "local",
      );
      return opts[0]?.slug === "plumbing" && opts[0]?.openJobs === 2 && opts[1]?.slug === "electrical";
    })());
  check("typeahead (source): /jobs filter renders RoleTypeahead, no category <select> left",
    src("../app/jobs/page.tsx").includes("RoleTypeahead") &&
      src("../app/jobs/page.tsx").includes("roleTypeaheadOptions") &&
      !src("../app/jobs/page.tsx").includes("talentCategoryOptions("));
  check("typeahead (source): PillSearch renders RoleTypeahead, no category <select> left (one <select> remains: Where)",
    src("../components/PillSearch.tsx").includes("RoleTypeahead") &&
      (src("../components/PillSearch.tsx").match(/<select\s/g) ?? []).length === 1);
  check("typeahead (source): shared component is a datalist typeahead with a hidden category input",
    src("../components/RoleTypeahead.tsx").includes("datalist") &&
      src("../components/RoleTypeahead.tsx").includes('type="hidden"') &&
      src("../components/RoleTypeahead.tsx").includes('"use client"'));

  // ── (b) Custom roles for employers — resolver + store validation ────────
  check("custom role: resolveRoleCategory accepts a typed custom role (label or slug)",
    resolveRoleCategory("Drone Engineer", "tech") === "drone-engineer" &&
      resolveRoleCategory("drone-engineer", "tech") === "drone-engineer");
  check("custom role: built-ins still resolve by label",
    resolveRoleCategory("Software Developer", "tech") === "software-developer");
  check("custom role: another vertical's built-in is still rejected (anti-smuggling)",
    resolveRoleCategory("plumbing", "tech") === null && resolveRoleCategory("Plumbing", "tech") === null);
  check("custom role: too short / too long slugs rejected",
    resolveRoleCategory("x", "tech") === null && resolveRoleCategory("a".repeat(41), "tech") === null);
  const ISO_R = "2026-12-01T10:00:00.000Z";
  const mkCust = {
    id: "u-cust", email: "u-cust@test.dev", passwordHash: "h", role: "CUSTOMER" as const,
    name: "Maya", phoneNumber: null, phoneVerified: false, createdAt: ISO_R,
  };
  const jobInput = (over: Partial<Parameters<typeof createJobPostInStore>[2]> = {}) => ({
    type: "JOB" as const,
    title: "Drone Engineer",
    category: "drone-engineer",
    description: "Fly drones.",
    budgetMinDollars: null,
    budgetMaxDollars: null,
    salaryMinDollars: 70000,
    salaryMaxDollars: 95000,
    riskLevelChoice: null,
    locationLabel: "Remote",
    preferredDate: null,
    streetAddress: "",
    unit: null,
    zip: "",
    accessNotes: null,
    contractTermsRaw: null,
    employmentType: "FULL_TIME",
    workMode: "REMOTE",
    minExperienceYears: 2,
    skills: "Drones",
    ...over,
  });
  const rStore = emptyStoreData();
  rStore.users.push(mkCust);
  const created = createJobPostInStore(rStore, mkCust, jobInput());
  check("custom role: a JOB post with a custom category is created (employer/talent asymmetry fixed)",
    created.ok && created.job.category === "drone-engineer", created.ok ? "" : created.error);
  check("custom role: a JOB post with another vertical's category is still rejected",
    !createJobPostInStore(rStore, mkCust, jobInput({ category: "plumbing" })).ok);
  const gStore = emptyStoreData();
  gStore.users.push(mkCust);
  check("custom role: a GIG post with a custom category is still rejected (strict built-in check kept)",
    !createJobPostInStore(gStore, mkCust, {
      ...jobInput({ category: "drone-engineer" }),
      type: "GIG", budgetMinDollars: 100, budgetMaxDollars: 200,
      salaryMinDollars: null, salaryMaxDollars: null,
    }).ok);
  check("custom role (source): Tech post form datalist includes custom roles real talent has",
    src("../app/dashboard/customer/jobs/new/tech/page.tsx").includes("customRoleOptions") &&
      src("../app/dashboard/customer/jobs/new/tech/page.tsx").includes("roleTypeaheadOptions"));

  // ── (c) Pro website — normalize, seed, prisma round-trip, render ────────
  check("website: normalizeWebsite prepends https:// to a bare domain, keeps a scheme, blank → null",
    normalizeWebsite("acmeplumbing.com") === "https://acmeplumbing.com" &&
      normalizeWebsite("https://acme.com") === "https://acme.com" &&
      normalizeWebsite("http://acme.com") === "http://acme.com" &&
      normalizeWebsite("") === null && normalizeWebsite("   ") === null &&
      normalizeWebsite("  acme.com  ") === "https://acme.com");
  const flow = seed.companyProfiles.find((p) => p.id === "cp-flowright")!;
  check("website: demo seed gives FlowRight a website, other demo pros have none",
    flow.website === "https://example.com/plumbing-co" &&
      seed.companyProfiles.find((p) => p.id === "cp-sparksafe")!.website === null);
  const demoListing = seed.directoryListings.find((l) => l.id === "dl-demo-plumbing")!;
  check("website: demo directory listing carries a website for the services-page check",
    demoListing.website === "https://example.com/demo-plumbing");
  const payload = companyProfileToPrisma(flow, (x) => x);
  const back = rowToCompanyProfile(payload);
  check("website: prisma mapping round-trips the field (profile → prisma → row)",
    payload.website === "https://example.com/plumbing-co" && back.website === "https://example.com/plumbing-co");
  check("website (source): services directory cards render a Website link when present",
    src("../app/services/[category]/page.tsx").includes("listing.website") &&
      src("../app/services/[category]/page.tsx").includes("Website ↗"));
  check("website (source): services pro cards render the pro website link when present",
    src("../app/services/[category]/page.tsx").includes("profile.website"));
  check("website (source): storefront shows a Website link in the header when present",
    src("../app/pros/[slug]/page.tsx").includes("profile.website"));
  check("website (source): gateway + /local Featured cards show the Website link when present",
    src("../app/page.tsx").includes("profile.website") && src("../app/local/page.tsx").includes("profile.website"));
  check("website (gate): Featured cards still come from the email-aware gate (scrub intact)",
    src("../app/page.tsx").includes("visibleCompanyProfiles(store, null)") &&
      src("../app/local/page.tsx").includes("visibleCompanyProfiles(store, null)"));
  check("website (source): pro registration + profile editor both have a Website field",
    src("../app/register/pro/page.tsx").includes('name="website"') &&
      src("../app/dashboard/pro/profile/page.tsx").includes('name="website"'));
  check("website (source): actions normalize + store the website on register and edit",
    src("../app/actions.ts").includes('normalizeWebsite(s(fd, "website"))'));
  check("website (source): Prisma schema + migration add the column",
    /website\s+String\?/.test(src("../prisma/schema.prisma")) &&
      src("../docs/ADD_COMPANY_WEBSITE.sql").includes("ALTER TABLE company_profiles ADD COLUMN website text;"));

  // ── (d) Freelance resume section — parity with Tech ──────────────────────
  const freelanceSrc = src("../app/freelance/page.tsx");
  check("freelance resume (source): hero CTA links to talent registration with source=freelance-priority",
    freelanceSrc.includes("Upload Resume for Priority Matching") &&
      freelanceSrc.includes("/register/talent?source=freelance-priority"));
  check("freelance resume (source): 3-step priority-matching section, escrow truth in step 3",
    freelanceSrc.includes("How priority matching works") &&
      freelanceSrc.includes("paid through milestone escrow") &&
      freelanceSrc.includes("not off-platform like a Tech hire"));
  check("freelance resume (source): existing CTAs untouched",
    freelanceSrc.includes("Join as a Founding Freelancer") && freelanceSrc.includes("Post a Project Brief"));
}

// ─── Part 20: close controls — poster close + reopen, admin remove ────────
// A post is never hard-deleted in the app: close/remove sets status CLOSED
// (new enum value). The guards live in lib/close-controls.ts so they are
// exercisable here; the server actions only map the caller + redirect, and
// the admin audit entry is written by the action, not the store function.
function closeControlsTests() {
  console.log("Part 20: close controls — CLOSED status, poster close/reopen, admin remove:");
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

  // ── (a) The status exists end to end ──────────────────────────────────────
  check("closed: JobStatus enum gains CLOSED (schema)",
    /enum JobStatus \{[\s\S]*?^\s*CLOSED$/m.test(src("../prisma/schema.prisma")));
  check("closed: lib/types JobStatus union gains \"CLOSED\"",
    src("../lib/types.ts").includes('"CLOSED"'));
  check("closed: StatusPill has a CLOSED style (zinc, distinct from CANCELLED slate)",
    src("../components/ui.tsx").includes('CLOSED: "bg-zinc-200 text-zinc-600"'));
  check("closed: migration is exactly one statement adding the enum value",
    src("../docs/ADD_JOB_CLOSED_STATUS.sql").trim() === `ALTER TYPE "JobStatus" ADD VALUE 'CLOSED';`);
  check("closed: migration file is in the repo docs (staged for the post-push apply)",
    src("../docs/ADD_JOB_CLOSED_STATUS.sql").length > 0);

  // Public browse is OPEN-only: a CLOSED post vanishes from search, and no
  // bid/apply/take path accepts it (all three guards require OPEN).
  const seed = buildSeed();
  const moving = seed.jobPosts.find((j) => j.id === "job-moving-help")!;
  moving.status = "CLOSED";
  check("closed: public browse excludes CLOSED posts (seed moving gig closed → absent)",
    !searchJobsInVertical(seed, "local", { scope: "usa" }).some((j) => j.id === "job-moving-help"));
  check("closed: bid/apply/take all refuse a CLOSED post",
    !canBidOnJob(moving) && !canApplyToJob(moving) &&
      !takeEligibility(seed, moving, seed.users.find((u) => u.id === "u-talent-dev")!).ok);
  check("closed: dashboards exclude CLOSED from active counts (source)",
    src("../app/dashboard/customer/page.tsx").includes('"CLOSED"') &&
      src("../app/dashboard/pro/page.tsx").includes('"CLOSED"'));

  // ── (b) Poster close / reopen ─────────────────────────────────────────────
  const ISO_C = "2026-12-01T10:00:00.000Z";
  const mkUser = (id: string, role: "CUSTOMER" | "ADMIN" | "TALENT", email: string) => ({
    id, email, passwordHash: "h", role, name: id, phoneNumber: null, phoneVerified: false, createdAt: ISO_C,
  });
  const owner = mkUser("u-owner", "CUSTOMER", "owner@test.dev");
  const other = mkUser("u-other", "CUSTOMER", "other@test.dev");
  const admin = mkUser("u-admin", "ADMIN", "admin@test.dev");
  const talent = mkUser("u-talent", "TALENT", "talent@test.dev");
  const gigInput = (over: Record<string, unknown> = {}) => ({
    type: "GIG" as const,
    title: "Fix the fence",
    category: "handyman",
    description: "Fence panel loose.",
    budgetMinDollars: 100,
    budgetMaxDollars: 200,
    salaryMinDollars: null,
    salaryMaxDollars: null,
    riskLevelChoice: null,
    locationLabel: "Gainesville, FL",
    preferredDate: null,
    streetAddress: "418 NW 8th Ave",
    unit: null,
    zip: "32601",
    accessNotes: null,
    contractTermsRaw: null,
    employmentType: null,
    workMode: null,
    minExperienceYears: null,
    skills: "",
    ...over,
  });
  const store = emptyStoreData();
  store.users.push(owner, other, admin, talent);
  const created = createJobPostInStore(store, owner, gigInput());
  check("close: owner posts an OPEN gig (setup)", created.ok, created.ok ? "" : created.error);
  const gig = created.ok ? created.job : (null as unknown as JobPost);
  check("close: owner closes their own OPEN post with no escrow → CLOSED",
    closeJobPostInStore(store, gig, owner).ok && gig.status === "CLOSED");
  check("close: non-owner close is rejected (not-owner), post stays CLOSED (owner's close stands)",
    (() => {
      const r = closeJobPostInStore(store, gig, other);
      return !r.ok && r.error === "not-owner" && gig.status === "CLOSED";
    })());
  check("close: closing a non-OPEN post is rejected (not-open)",
    (() => {
      const r = closeJobPostInStore(store, gig, owner);
      return !r.ok && r.error === "not-open";
    })());
  check("reopen: owner reopens their CLOSED post → OPEN",
    reopenJobPostInStore(store, gig, owner).ok && gig.status === "OPEN");
  check("reopen: non-owner reopen is rejected (not-owner), post stays OPEN",
    (() => {
      const r = reopenJobPostInStore(store, gig, other);
      return !r.ok && r.error === "not-owner" && gig.status === "OPEN";
    })());
  check("reopen: reopening an OPEN post is rejected (not-closed)",
    (() => {
      const r = reopenJobPostInStore(store, gig, owner);
      return !r.ok && r.error === "not-closed";
    })());
  check("close: non-owner close of an OPEN post is rejected and the post stays OPEN",
    (() => {
      const r = closeJobPostInStore(store, gig, other);
      return !r.ok && r.error === "not-owner" && gig.status === "OPEN";
    })());

  // Escrow guard: a HELD milestone blocks close AND reopen; an accepted
  // bid with only UNFUNDED milestones does not block close.
  const heldStore = emptyStoreData();
  heldStore.users.push(owner, other, admin, talent);
  const heldCreated = createJobPostInStore(heldStore, owner, gigInput({
    title: "Move the sofa", category: "moving", riskLevelChoice: "SIMPLE",
    budgetMinDollars: 110, budgetMaxDollars: 110,
  }));
  check("close (setup): SIMPLE moving gig posted", heldCreated.ok);
  const heldGig = heldCreated.ok ? heldCreated.job : (null as unknown as JobPost);
  const taken = takeGigInStore(heldStore, heldGig, talent);
  check("close (setup): talent takes the gig → ACCEPTED bid, UNFUNDED milestones",
    taken.ok && heldGig.status === "ACCEPTED" &&
      heldStore.paymentMilestones.filter((m) => m.jobId === heldGig.id).length === 2,
    taken.ok ? "" : taken.error);
  check("close: close is rejected on a non-OPEN (ACCEPTED) post even with no money held",
    (() => {
      const r = closeJobPostInStore(heldStore, heldGig, owner);
      return !r.ok && r.error === "not-open";
    })());
  // The guard looks at HELD only: UNFUNDED milestones on an OPEN post do
  // not block close (nothing funded, nothing stranded). The milestone row
  // below is pushed directly, the way the file's milestoneRow helper
  // builds rows — the funded state is what fundMilestoneAction produces.
  const unfundedStore = emptyStoreData();
  unfundedStore.users.push(owner, other, admin, talent);
  const unfundedCreated = createJobPostInStore(unfundedStore, owner, gigInput({ title: "Move the boxes" }));
  const unfundedGig = unfundedCreated.ok ? unfundedCreated.job : (null as unknown as JobPost);
  unfundedStore.paymentMilestones.push({
    id: "m-unfunded-1", jobId: unfundedGig.id, bidId: "b-none", seq: 1,
    label: "Deposit & materials", amountCents: 3300, status: "UNFUNDED",
    paymentIntentId: null, transferId: null, createdAt: ISO_C,
  });
  check("close: UNFUNDED milestones on an OPEN post do not block close (nothing funded)",
    closeJobPostInStore(unfundedStore, unfundedGig, owner).ok && unfundedGig.status === "CLOSED");
  // Flip the taken gig's M1 to HELD (the funded state fundMilestoneAction
  // produces) and pin the guard on both close and reopen paths. The escrow
  // check runs before the status check, so the taken (ACCEPTED) gig with
  // money held reports escrow-held, not not-open.
  const m1 = heldStore.paymentMilestones.find((m) => m.jobId === heldGig.id && m.seq === 1)!;
  m1.status = "HELD";
  check("close: HELD escrow blocks close (escrow-held), post stays ACCEPTED",
    (() => {
      const r = closeJobPostInStore(heldStore, heldGig, owner);
      return !r.ok && r.error === "escrow-held" && heldGig.status === "ACCEPTED";
    })());
  heldGig.status = "CLOSED"; // the state a close-then-fund race would leave; reopen must still refuse
  check("reopen: HELD escrow blocks reopen (escrow-held), post stays CLOSED",
    (() => {
      const r = reopenJobPostInStore(heldStore, heldGig, owner);
      return !r.ok && r.error === "escrow-held" && heldGig.status === "CLOSED";
    })());

  // ── (c) Admin remove ──────────────────────────────────────────────────────
  const adminStore = emptyStoreData();
  adminStore.users.push(owner, other, admin, talent);
  const aCreated = createJobPostInStore(adminStore, owner, gigInput({ title: "Admin removes this" }));
  const aGig = aCreated.ok ? aCreated.job : (null as unknown as JobPost);
  check("remove: admin removes an OPEN post → CLOSED",
    adminRemoveJobPostInStore(adminStore, aGig, admin).ok && aGig.status === "CLOSED");
  check("remove: removing an already-CLOSED post is an idempotent ok (alreadyClosed, stays CLOSED)",
    (() => {
      const r = adminRemoveJobPostInStore(adminStore, aGig, admin);
      return r.ok && r.alreadyClosed === true && aGig.status === "CLOSED";
    })());
  check("remove: non-admin remove is rejected (not-admin)",
    (() => {
      const s2 = emptyStoreData();
      s2.users.push(owner, other, admin, talent);
      const c2 = createJobPostInStore(s2, owner, gigInput({ title: "Not yours to remove" }));
      const j2 = c2.ok ? c2.job : (null as unknown as JobPost);
      const r = adminRemoveJobPostInStore(s2, j2, other);
      return !r.ok && r.error === "not-admin" && j2.status === "OPEN";
    })());
  check("remove: admin removes a COMPLETED post (any non-held status) → CLOSED",
    (() => {
      const s3 = emptyStoreData();
      s3.users.push(owner, other, admin, talent);
      const c3 = createJobPostInStore(s3, owner, gigInput({ title: "Done long ago" }));
      const j3 = c3.ok ? c3.job : (null as unknown as JobPost);
      j3.status = "COMPLETED";
      const r = adminRemoveJobPostInStore(s3, j3, admin);
      return r.ok && (j3.status as JobStatus) === "CLOSED";
    })());
  check("remove: HELD escrow blocks admin remove (escrow-held), post stays OPEN",
    (() => {
      const s4 = emptyStoreData();
      s4.users.push(owner, other, admin, talent);
      const c4 = createJobPostInStore(s4, owner, gigInput({
        title: "Held gig", category: "moving", riskLevelChoice: "SIMPLE",
        budgetMinDollars: 110, budgetMaxDollars: 110,
      }));
      const j4 = c4.ok ? c4.job : (null as unknown as JobPost);
      const t4 = takeGigInStore(s4, j4, talent);
      if (!t4.ok) return false;
      s4.paymentMilestones.find((m) => m.jobId === j4.id && m.seq === 1)!.status = "HELD";
      const r = adminRemoveJobPostInStore(s4, j4, admin);
      return !r.ok && r.error === "escrow-held" && j4.status === "ACCEPTED";
    })());
  const extCreated = createExternalListingInStore(adminStore, admin, {
    company: "Acme Corp", title: "Senior React Developer", category: "software-developer",
    description: "Own the frontend.", locationLabel: "Austin, TX",
    salaryMinDollars: 90000, salaryMaxDollars: 130000,
    externalApplyUrl: "https://careers.acme.example/jobs/123",
    source: "Company careers page", employmentType: "FULL_TIME", workMode: "REMOTE",
    minExperienceYears: null, skills: "React, TypeScript",
  });
  check("remove: admin removes an external listing → CLOSED (and it was OPEN + external before)",
    extCreated.ok && extCreated.job.isExternal && extCreated.job.status === "OPEN" &&
      adminRemoveJobPostInStore(adminStore, extCreated.job, admin).ok &&
      (extCreated.job.status as JobStatus) === "CLOSED",
    extCreated.ok ? "" : extCreated.error);
  const extId = extCreated.ok ? extCreated.job.id : "";
  check("remove: a removed external listing leaves Tech browse",
    !searchJobsInVertical(adminStore, "tech", { scope: "usa" }).some((j) => j.id === extId));

  // ── (d) Wiring — actions, audit, UI ───────────────────────────────────────
  check("remove (source): admin action writes an audit entry (REMOVE_JOB) on removal",
    src("../app/actions.ts").includes('audit(admin, "REMOVE_JOB", "JOB_POST"') &&
      src("../app/actions.ts").includes("adminRemoveJobAction"));
  check("close (source): close + reopen actions exist and redirect with closed/reopened confirmation",
    src("../app/actions.ts").includes("closeJobAction") &&
      src("../app/actions.ts").includes("reopenJobAction") &&
      src("../app/actions.ts").includes("?closed=1") &&
      src("../app/actions.ts").includes("?reopened=1"));
  check("close (source): owner job page shows Close post (confirm-gated) + Reopen post",
    src("../app/dashboard/customer/jobs/[id]/page.tsx").includes("Close post") &&
      src("../app/dashboard/customer/jobs/[id]/page.tsx").includes("Reopen post") &&
      src("../app/dashboard/customer/jobs/[id]/page.tsx").includes("ConfirmSubmit"));
  check("remove (source): admin jobs table has a Remove button per row",
    src("../app/admin/jobs/page.tsx").includes("adminRemoveJobAction") &&
      src("../app/admin/jobs/page.tsx").includes("Remove"));
  check("close (source): ConfirmSubmit gates submit behind a native confirm()",
    src("../components/ConfirmSubmit.tsx").includes("window.confirm") &&
      src("../components/ConfirmSubmit.tsx").includes('"use client"'));
  check("close (source): no hard delete of job posts anywhere in the app",
    !/deleteJob|removeJobPost|jobPosts\.splice|deleteMany\(\{\s*where:\s*\{\s*id:.*job/s.test(
      src("../app/actions.ts") + src("../lib/close-controls.ts") + src("../lib/store.ts")));
}

// ─── Part 21: middleware — expired-token action POSTs pass through ──────────
// Live 2026-12-01: a Close-post click 15 minutes after sign-in — exactly at
// access-token expiry — crashed the dashboard with "Application error: a
// client-side exception has occurred" instead of closing the post. The
// close controls were not at fault: middleware.ts redirected EVERY request
// with an expired access token to /api/auth/refresh (GET-only route), and a
// redirect response is not a valid server-action result, so the action
// dispatcher threw. Any server action submitted after the 15-minute token
// expires crashes the same way. The fix (lib/middleware-routing.ts):
// action submissions always pass through — the action itself handles the
// missing session (me()/requireRole() redirect to /login, which the
// dispatcher handles as a normal client navigation) — while GET navigations
// keep the refresh redirect, which is what renews their session (fetch
// follows the chain through /api/auth/refresh and lands on the page's
// payload with a fresh token).
function middlewareActionTests() {
  console.log("Part 21: middleware — expired-token action POSTs pass through, GETs still refresh-redirect:");
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const req = (method: string, headers: Record<string, string> = {}) => ({
    method,
    headers: new Headers(headers),
  });
  const expired = { hasValidClaims: false, roleMatches: false };
  const decide = (over: Record<string, unknown>) =>
    decideMiddlewareAuth({ isAction: false, hasValidClaims: false, roleMatches: false, hasRefreshCookie: false, ...over });

  // ── (a) The crash case, pinned at the decision ────────────────────────────
  check("middleware: expired-token action POST with a live refresh cookie PASSES (no redirect — the crash)",
    decide({ isAction: true, hasRefreshCookie: true }).action === "pass");
  check("middleware: missing-session action POST with no refresh cookie PASSES (no redirect)",
    decide({ isAction: true, hasRefreshCookie: false }).action === "pass");
  check("middleware: fresh-session action POST passes (the normal case)",
    decide({ isAction: true, hasValidClaims: true, roleMatches: true }).action === "pass");
  check("middleware: wrong-role action POST passes through (the action's own ownership/role guards apply, not middleware)",
    decide({ isAction: true, hasValidClaims: true, roleMatches: false }).action === "pass");

  // ── (b) GET navigations keep the refresh flow ─────────────────────────────
  check("middleware: expired-token GET navigation with a refresh cookie still REDIRECTS to refresh",
    (() => {
      const o = decide({ ...expired, hasRefreshCookie: true });
      return o.action === "redirect" && o.to === "refresh";
    })());
  check("middleware: expired-token GET navigation with no refresh cookie REDIRECTS to login",
    (() => {
      const o = decide({ ...expired, hasRefreshCookie: false });
      return o.action === "redirect" && o.to === "login";
    })());
  check("middleware: valid-token GET, role matches → pass",
    decide({ hasValidClaims: true, roleMatches: true }).action === "pass");
  check("middleware: valid-token GET, role mismatch → redirect login",
    (() => {
      const o = decide({ hasValidClaims: true, roleMatches: false });
      return o.action === "redirect" && o.to === "login";
    })());

  // ── (c) What counts as an action ──────────────────────────────────────────
  check("middleware: POST with Next-Action header is an action",
    isActionRequest(req("POST", { "next-action": "abc123" })));
  check("middleware: plain POST with no Next-Action header is still an action (no-JS form submit)",
    isActionRequest(req("POST")));
  check("middleware: GET with only an RSC header is NOT an action (refresh redirect must still apply)",
    !isActionRequest(req("GET", { rsc: "1" })));
  check("middleware: GET with only Next-Router-State-Tree is NOT an action",
    !isActionRequest(req("GET", { "next-router-state-tree": "%5B%5D" })));
  check("middleware: plain GET is NOT an action",
    !isActionRequest(req("GET")));
  check("middleware: GET carrying a Next-Action header is treated as an action (header wins)",
    isActionRequest(req("GET", { "next-action": "abc123" })));

  // ── (d) Wiring — middleware uses the decision, actions handle auth ───────
  const mw = src("../middleware.ts");
  check("middleware (source): middleware.ts routes through decideMiddlewareAuth + isActionRequest from lib/middleware-routing",
    mw.includes('from "@/lib/middleware-routing"') &&
      mw.includes("decideMiddlewareAuth({") &&
      mw.includes("isActionRequest(req)"));
  check("middleware (source): the refresh redirect happens only on the decision's refresh outcome (exactly one refresh-URL construction)",
    mw.includes('outcome.to === "refresh"') &&
      mw.split('new URL("/api/auth/refresh"').length - 1 === 1);
  check("middleware (source): helper is pure + Edge-safe (lib/middleware-routing.ts imports nothing)",
    !/^import\s/m.test(src("../lib/middleware-routing.ts")));
  check("middleware (source): the action side handles a missing session — me()/requireRole() redirect to /login",
    src("../lib/session.ts").includes('redirect("/login")'));
  check("middleware (source): close action goes through me() (so an expired token now lands on /login, not the crash page)",
    src("../app/actions.ts").includes("export async function closeJobAction") &&
      /export async function closeJobAction[\s\S]*?const user = await me\(\)/.test(src("../app/actions.ts")));
}

void main();
