// ─── Phase C core: open gigs (trust line + trust ladder) ────────────────────
// Pure store mutations (no auth, no redirects, no persistence) for a
// talent taking an open (SIMPLE) GIG post. Server actions in app/actions.ts
// are thin wrappers: they check the session/role, call takeGigInStore,
// then notify + persist + redirect. The trust ladder is computed from
// completed jobs + reviews + disputes — no stored ladder state — so the
// server-side check in takeGigInStore is the single enforcement point
// (the button state in the UI mirrors it, but never replaces it).
//
// Invariants (all enforced here, not just in the forms):
//  • Only TALENT accounts take gigs, only on OPEN GIG posts whose
//    riskLevel is SIMPLE. LICENSED gigs stay pro-bid only; a talent take
//    there is rejected server-side.
//  • Take price is the budget midpoint (same rule as Phase B's no-price
//    application accept — always inside the posted budget).
//  • Taking creates a real ACCEPTED Bid + the SAME 30/70 milestones the
//    bid/application accept paths create, via the shared
//    createAcceptedBidInStore helper (lib/phase-b.ts) — no new money
//    logic anywhere. Escrow only starts when the employer funds M1, and
//    the employer can still cancel before funding.
//  • Trust ladder (open takes ONLY — verified pros and JOB/CONTRACT
//    applications are unaffected): a new open taker is capped at $150
//    per take for their first 3 completed jobs. The cap lifts entirely
//    once they have 3 completed jobs with average rating ≥ 4.0 and no
//    open disputes. A take above the taker's current cap is rejected.
//    Completed jobs with no reviews do NOT lift the cap (no average
//    rating exists yet) — the safe reading of "average rating ≥ 4.0".

//  • Bid gate (trust line, added after Phase C live verification): a
//    LICENSED gig is verified-pro-only. The badge says "Verified pros
//    only", so the server must enforce it at bid time — an unverified
//    pro must never land a PENDING bid on a licensed gig (observed live
//    2026-11-29: a brand-new tier-NONE pro's $200 bid on an electrical
//    gig sat PENDING). SIMPLE gigs take bids from any pro, as before,
//    and JOB/CONTRACT posts are untouched — riskLevel only gates GIG bids.

import { createAcceptedBidInStore } from "./phase-b";
import type { Bid, JobPost, StoreData, User, VerificationTier } from "./types";
import { money } from "./utils";

export const TRUST_LADDER_CAP_CENTS = 15000; // $150 per take, rung 0
export const TRUST_LADDER_JOBS_REQUIRED = 3; // first 3 completed jobs
export const TRUST_LADDER_MIN_AVG_RATING = 4.0; // lift threshold

export interface LadderState {
  completedJobs: number;
  reviewCount: number;
  avgRating: number; // 0 when no reviews yet
  hasOpenDispute: boolean;
  lifted: boolean;
  /** Null once lifted — no cap. */
  capCents: number | null;
}

/** Completed open/pro jobs for a worker: ACCEPTED bid + job COMPLETED.
 * (A job only reaches COMPLETED once escrow released, so this is the
 * honest "finished work" count — SCHEDULED/IN_PROGRESS/DISPUTED don't count.) */
export function completedJobsForWorker(store: StoreData, workerId: string): JobPost[] {
  const acceptedJobIds = new Set(
    store.bids.filter((b) => b.proId === workerId && b.status === "ACCEPTED").map((b) => b.jobId),
  );
  return store.jobPosts.filter((j) => acceptedJobIds.has(j.id) && j.status === "COMPLETED");
}

/** Ladder state for a talent, computed from the store — no stored state. */
export function computeLadderState(store: StoreData, talentId: string): LadderState {
  const completedJobs = completedJobsForWorker(store, talentId).length;
  const reviews = store.reviews.filter((r) => r.proId === talentId);
  const avgRating = reviews.length
    ? reviews.reduce((s, r) => s + r.ratingValue, 0) / reviews.length
    : 0;
  // An open dispute on any job this worker was accepted for blocks the lift.
  const acceptedJobIds = new Set(
    store.bids.filter((b) => b.proId === talentId && b.status === "ACCEPTED").map((b) => b.jobId),
  );
  const hasOpenDispute = store.disputes.some(
    (d) => d.status === "OPEN" && acceptedJobIds.has(d.jobId),
  );
  const lifted =
    completedJobs >= TRUST_LADDER_JOBS_REQUIRED &&
    avgRating >= TRUST_LADDER_MIN_AVG_RATING &&
    !hasOpenDispute;
  return {
    completedJobs,
    reviewCount: reviews.length,
    avgRating,
    hasOpenDispute,
    lifted,
    capCents: lifted ? null : TRUST_LADDER_CAP_CENTS,
  };
}

/** Budget midpoint in cents — the take price, always inside the budget. */
export function budgetMidpointCents(job: JobPost): number {
  return Math.round((job.budgetMinCents + job.budgetMaxCents) / 2);
}

/** Is this post takable at all (before checking who is taking it)? */
export function canTakeGig(job: JobPost): boolean {
  return job.status === "OPEN" && job.type === "GIG" && job.riskLevel === "SIMPLE";
}

/** Bid gate for LICENSED gigs: returns the rejection reason, or null when
 * the pro may bid. The single enforcement point for both bid-submission
 * paths (submitBidAction + POST /api/jobs/[id]/bids); the bid forms in
 * the UI mirror the reason as a disabled state, but never replace it. */
export function bidGateReason(job: JobPost, tier: VerificationTier | null | undefined): string | null {
  if (job.type === "GIG" && job.riskLevel === "LICENSED" && tier !== "VERIFIED_PRO") {
    return "This gig is licensed work — complete verification to bid";
  }
  return null;
}

export type TakeEligibility =
  | { ok: true; amountCents: number; ladder: LadderState }
  | { ok: false; error: string; ladder: LadderState };

/** Full eligibility check for one talent on one gig. The UI mirrors the
 * `ok: false` reasons as a disabled button; this function is what
 * actually enforces them. */
export function takeEligibility(
  store: StoreData,
  job: JobPost,
  talent: User,
): TakeEligibility {
  const ladder = computeLadderState(store, talent.id);
  if (talent.role !== "TALENT") {
    return { ok: false, error: "only talent accounts can take an open gig", ladder };
  }
  if (job.type !== "GIG") {
    return { ok: false, error: "only gig posts can be taken — this post takes applications or bids", ladder };
  }
  if (job.status !== "OPEN") {
    return { ok: false, error: "this post is no longer open", ladder };
  }
  if (job.riskLevel !== "SIMPLE") {
    return { ok: false, error: "this gig is licensed work — verified pros only", ladder };
  }
  if (store.bids.some((b) => b.jobId === job.id && b.proId === talent.id && b.status === "ACCEPTED")) {
    return { ok: false, error: "you have already taken this gig", ladder };
  }
  const amountCents = budgetMidpointCents(job);
  if (ladder.capCents !== null && amountCents > ladder.capCents) {
    return {
      ok: false,
      error: `this gig pays ${money(amountCents)}, above your current ${money(ladder.capCents)} cap for new open takers — complete ${TRUST_LADDER_JOBS_REQUIRED - ladder.completedJobs} more job${TRUST_LADDER_JOBS_REQUIRED - ladder.completedJobs === 1 ? "" : "s"} with an average rating of ${TRUST_LADDER_MIN_AVG_RATING.toFixed(1)} or higher to lift it`,
      ladder,
    };
  }
  return { ok: true, amountCents, ladder };
}

/** Instant-take (Phase C default): the employer pre-consented by posting
 * the gig open, so taking immediately creates the ACCEPTED bid +
 * 30/70 milestones — exactly the bid/application accept flow. The
 * employer is notified, can still cancel before funding M1, and escrow
 * only starts when they fund M1, so they always control the money. */
export function takeGigInStore(
  store: StoreData,
  job: JobPost,
  talent: User,
): { ok: true; bid: Bid; totalAmountCents: number } | { ok: false; error: string } {
  const eligibility = takeEligibility(store, job, talent);
  if (!eligibility.ok) return { ok: false, error: eligibility.error };
  const bid = createAcceptedBidInStore(
    store,
    job,
    talent.id,
    eligibility.amountCents,
    `Open gig take at the budget midpoint: ${job.title}`,
  );
  return { ok: true, bid, totalAmountCents: eligibility.amountCents };
}
