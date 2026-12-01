import type { JobPost, User } from "./types";
import { acceptedBid, applicationsForJob, bidsForJob, milestone1Funded } from "./store";

// Blueprint 4.3 resource policies — enforced server-side in pages AND actions.
export function isJobCustomer(user: User, job: JobPost): boolean { return user.role === "CUSTOMER" && job.customerId === user.id; }
// The accepted worker for a job: the pro who won a GIG/CONTRACT bid, or
// the talent whose application was accepted on a JOB/CONTRACT post.
// (Acceptance always creates a real ACCEPTED Bid — lib/phase-b.ts — so
// the accepted bid is the single source of truth for both paths, EXCEPT
// a Phase F hire: a HIRED job has no bid, so the hired talent is the
// worker there.)
export function isJobPro(user: User, job: JobPost): boolean {
  if (job.status === "HIRED" && job.hiredTalentId === user.id) return true;
  const bid = acceptedBid(job.id);
  return (user.role === "PRO" || user.role === "TALENT") && bid?.proId === user.id;
}
export function hasBidOnJob(user: User, job: JobPost): boolean {
  return user.role === "PRO" && bidsForJob(job.id).some((b) => b.proId === user.id);
}
export function hasApplicationOnJob(user: User, job: JobPost): boolean {
  return user.role === "TALENT" && applicationsForJob(job.id).some((a) => a.talentId === user.id);
}
export function canViewJob(user: User, job: JobPost): boolean {
  if (user.role === "ADMIN") return true;
  if (isJobCustomer(user, job) || isJobPro(user, job) || hasBidOnJob(user, job) || hasApplicationOnJob(user, job)) return true;
  // Pros browsing leads may view OPEN jobs in the public (approximate) form only.
  if (user.role === "PRO" && job.status === "OPEN" && job.type !== "JOB") return true;
  // Talent browsing job posts may view OPEN posts that take applications.
  if (user.role === "TALENT" && job.status === "OPEN" && (job.type === "JOB" || job.type === "CONTRACT")) return true;
  // Phase C: talent may also view OPEN gigs that are open to anyone, so
  // they can read the post and take it. LICENSED gigs stay pro-only.
  if (user.role === "TALENT" && job.status === "OPEN" && job.type === "GIG" && job.riskLevel === "SIMPLE") return true;
  return false;
}
export function canChat(user: User, job: JobPost): boolean {
  return isJobCustomer(user, job) || isJobPro(user, job) || hasBidOnJob(user, job) || hasApplicationOnJob(user, job);
}
// Exact address + real contact details: only the job's customer (their own home)
// and the ACCEPTED pro, and only once milestone 1 is funded (blueprint 4.3).
export function canSeeAddress(user: User, job: JobPost): boolean {
  if (isJobCustomer(user, job)) return true;
  return isJobPro(user, job) && milestone1Funded(job.id);
}
