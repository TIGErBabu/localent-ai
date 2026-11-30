import type { AvailabilityStatus, Contract, ContractStatus, JobStatus, JobType, RiskLevel, VerificationTier } from "@/lib/types";
import { AVAILABILITY_LABELS, RATE_TYPE_LABELS } from "@/lib/types";
import { contractEndDate } from "@/lib/phase-d";
import { money } from "@/lib/utils";
import { endContractAction } from "@/app/actions";

export function Stars({ value, count }: { value: number; count?: number }) {
  if (!count) return <span className="text-sm text-slate-500">New on Localent</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className="text-action-dark" aria-hidden>★</span>
      <span className="font-semibold text-slate-900">{value.toFixed(1)}</span>
      <span className="text-slate-500">({count} review{count === 1 ? "" : "s"})</span>
    </span>
  );
}
export function TierBadge({ tier }: { tier: VerificationTier }) {
  if (tier === "VERIFIED_PRO") return <span className="inline-flex items-center gap-1 rounded-full bg-trust px-2.5 py-0.5 text-xs font-bold text-white">✓ Verified Pro</span>;
  if (tier === "BASIC_ID") return <span className="inline-flex items-center gap-1 rounded-full bg-trust-soft px-2.5 py-0.5 text-xs font-bold text-trust">ID checked</span>;
  return <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">Verification pending</span>;
}
const STATUS_STYLES: Record<JobStatus, string> = {
  OPEN: "bg-emerald-100 text-emerald-800",
  ACCEPTED: "bg-sky-100 text-sky-800",
  SCHEDULED: "bg-indigo-100 text-indigo-800",
  IN_PROGRESS: "bg-amber-100 text-amber-800",
  COMPLETED: "bg-trust-soft text-trust",
  DISPUTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-200 text-slate-600",
};
export function StatusPill({ status }: { status: JobStatus }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[status]}`}>{status.replace(/_/g, " ")}</span>;
}
// Phase B: what kind of post this is — Gig (one-off, pro bids), Contract
// (multi-week; pros bid, talent may apply), Job (employment-style; talent
// applies). The poster is always the CUSTOMER role; a Job post is an
// employer post.
const JOB_TYPE_STYLES: Record<JobType, string> = {
  GIG: "bg-slate-100 text-slate-600",
  CONTRACT: "bg-indigo-100 text-indigo-800",
  JOB: "bg-amber-100 text-amber-800",
};
export function JobTypeBadge({ type }: { type: JobType }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${JOB_TYPE_STYLES[type]}`}>{type === "GIG" ? "Gig" : type === "CONTRACT" ? "Contract" : "Job"}</span>;
}
// Phase C: who can take a GIG post — open to anyone (SIMPLE) or verified
// pros only (LICENSED). Shown on GIG posts only; other post types don't
// use the risk level.
export function RiskBadge({ riskLevel }: { riskLevel: RiskLevel }) {
  return riskLevel === "SIMPLE" ? (
    <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">Open to anyone</span>
  ) : (
    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">Verified pros only</span>
  );
}
// Phase D: talent availability — talent-set; the employer search defaults
// to AVAILABLE only.
const AVAILABILITY_STYLES: Record<AvailabilityStatus, string> = {
  AVAILABLE: "bg-emerald-100 text-emerald-800",
  ENGAGED: "bg-amber-100 text-amber-800",
  NOT_LOOKING: "bg-slate-200 text-slate-600",
};
export function AvailabilityBadge({ availability }: { availability: AvailabilityStatus }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${AVAILABILITY_STYLES[availability]}`}>{AVAILABILITY_LABELS[availability]}</span>;
}
// Phase D: contract lifecycle.
const CONTRACT_STATUS_STYLES: Record<ContractStatus, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800",
  COMPLETED: "bg-trust-soft text-trust",
  TERMINATED: "bg-slate-200 text-slate-600",
};
export function ContractStatusPill({ status }: { status: ContractStatus }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${CONTRACT_STATUS_STYLES[status]}`}>{status}</span>;
}
// Phase D: one contract, rendered the same everywhere it appears
// (customer job page, worker job page, dashboards). Terms are the snapshot
// taken at acceptance; amountCents is the escrowed first-period value.
export function ContractBox({ contract, showEnd }: { contract: Contract; showEnd?: boolean }) {
  const endDate = contractEndDate(contract);
  return (
    <section className="card p-5" aria-label="Contract">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Contract</h2>
        <ContractStatusPill status={contract.status} />
      </div>
      <dl className="mt-3 space-y-1.5 text-sm text-slate-700">
        <div className="flex justify-between gap-4"><dt className="text-slate-500">First-period value (escrowed 30/70)</dt><dd className="font-semibold text-slate-900">{money(contract.amountCents)}</dd></div>
        {contract.durationWeeks !== null && <div className="flex justify-between gap-4"><dt className="text-slate-500">Duration</dt><dd className="font-semibold text-slate-900">{contract.durationWeeks} week{contract.durationWeeks === 1 ? "" : "s"}</dd></div>}
        {contract.rateType && <div className="flex justify-between gap-4"><dt className="text-slate-500">Rate type</dt><dd className="font-semibold text-slate-900">{RATE_TYPE_LABELS[contract.rateType]}</dd></div>}
        {contract.rateAmountCents !== null && <div className="flex justify-between gap-4"><dt className="text-slate-500">Agreed rate</dt><dd className="font-semibold text-slate-900">{money(contract.rateAmountCents)}{contract.rateType === "MONTHLY" ? " / month" : ""}</dd></div>}
        {contract.startDate && <div className="flex justify-between gap-4"><dt className="text-slate-500">Start date</dt><dd className="font-semibold text-slate-900">{contract.startDate}</dd></div>}
        {endDate && <div className="flex justify-between gap-4"><dt className="text-slate-500">End date</dt><dd className="font-semibold text-slate-900">{endDate}</dd></div>}
        <div className="flex justify-between gap-4"><dt className="text-slate-500">Renewal</dt><dd className="font-semibold text-slate-900">{contract.renewal ? "Yes — a new period is funded the same way" : "No"}</dd></div>
      </dl>
      {contract.status === "ACTIVE" && showEnd && (
        <form action={endContractAction} className="mt-4 border-t border-slate-200 pt-4">
          <input type="hidden" name="contractId" value={contract.id} />
          <p className="text-xs text-slate-500">Ending early stops the contract. Held escrow is settled via dispute or completion, as before — ending early never releases or refunds money by itself.</p>
          <button type="submit" className="btn-ghost mt-2">End contract early</button>
        </form>
      )}
      {contract.status === "COMPLETED" && (
        <p className="mt-3 text-sm text-slate-500">Completed{contract.endedAt ? ` ${contract.endedAt.slice(0, 10)}` : ""} — the normal completion and review flow ran on this contract.</p>
      )}
      {contract.status === "TERMINATED" && (
        <p className="mt-3 text-sm text-slate-500">Ended early{contract.endedAt ? ` ${contract.endedAt.slice(0, 10)}` : ""}.</p>
      )}
    </section>
  );
}
export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="card p-8 text-center">
      <p className="font-semibold text-slate-800">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{body}</p>
    </div>
  );
}
