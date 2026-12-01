// ─── Close controls: poster close + reopen, admin remove (soft, audited) ───
// A post is never hard-deleted in the app. Closing or removing sets status
// to CLOSED: the post leaves public browse (searchJobsInVertical is
// OPEN-only, and bid/apply/take all require OPEN) while the row stays for
// audit. Close/remove are blocked while any milestone is HELD — closing
// must never strand escrow; those cases keep using the existing dispute
// path. The admin audit entry is written by the server action
// (app/actions.ts adminRemoveJobAction, same audit() helper as dispute
// resolution), not here, so this module stays pure and unit-testable
// against an in-memory store.
import type { JobPost, StoreData, User } from "@/lib/types";

export type CloseResult = { ok: true } | { ok: false; error: string };

function heldMilestones(store: StoreData, jobId: string) {
  return store.paymentMilestones.filter((m) => m.jobId === jobId && m.status === "HELD");
}

// The poster closes their own OPEN post. Guard order is deliberate:
// the escrow check runs BEFORE the status check, because a post with
// money held must report "escrow-held" (the actionable reason) rather
// than "not-open". An accepted bid with no funded money is fine (its
// milestones are still UNFUNDED and become inert); a HELD milestone
// means money is in escrow and blocks the close.
export function closeJobPostInStore(store: StoreData, job: JobPost, user: User): CloseResult {
  if (job.customerId !== user.id) return { ok: false, error: "not-owner" };
  if (heldMilestones(store, job.id).length > 0) return { ok: false, error: "escrow-held" };
  if (job.status !== "OPEN") return { ok: false, error: "not-open" };
  job.status = "CLOSED";
  return { ok: true };
}

// Cheap insurance against a mistaken click: the owner can reopen a closed
// post. This is also the only path back for a post an admin removed — the
// removal stays in the admin audit log either way.
export function reopenJobPostInStore(store: StoreData, job: JobPost, user: User): CloseResult {
  if (job.customerId !== user.id) return { ok: false, error: "not-owner" };
  if (job.status !== "CLOSED") return { ok: false, error: "not-closed" };
  if (heldMilestones(store, job.id).length > 0) return { ok: false, error: "escrow-held" };
  job.status = "OPEN";
  return { ok: true };
}

// An admin removes ANY post — own or others', any type including external
// listings. Same escrow guard as close: HELD milestones mean the admin
// must resolve via disputes first. Idempotent on an already-CLOSED post
// (reports alreadyClosed so the action skips a duplicate audit entry).
export function adminRemoveJobPostInStore(
  store: StoreData,
  job: JobPost,
  admin: User,
): CloseResult & { alreadyClosed?: boolean } {
  if (admin.role !== "ADMIN") return { ok: false, error: "not-admin" };
  if (heldMilestones(store, job.id).length > 0) return { ok: false, error: "escrow-held" };
  if (job.status === "CLOSED") return { ok: true, alreadyClosed: true };
  job.status = "CLOSED";
  return { ok: true };
}
