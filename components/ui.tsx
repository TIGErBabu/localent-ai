import type { AvailabilityStatus, Contract, ContractStatus, JobStatus, JobType, RiskLevel, VerificationTier } from "@/lib/types";
import { AVAILABILITY_LABELS, RATE_TYPE_LABELS } from "@/lib/types";
import { contractEndDate } from "@/lib/phase-d";
import { money } from "@/lib/utils";
import { endContractAction } from "@/app/actions";

// ─── Phase E: one hand-rolled vector icon set ───────────────────────────────
// No icon library is installed; every icon is a 24×24 stroke primitive
// from this single set, so iconography is consistent everywhere. No emoji,
// no mixed glyph styles.
const ICON_PATHS: Record<string, React.ReactNode> = {
  droplet: <path d="M12 3c3.2 4.2 6 7.2 6 10.2a6 6 0 1 1-12 0C6 10.2 8.8 7.2 12 3Z" />,
  bolt: <polygon points="13 2 4.5 13.5 11 13.5 9.5 22 19 10 12.5 10" />,
  hammer: (
    <>
      <rect x="10.5" y="2.5" width="11" height="5" rx="1.5" transform="rotate(45 16 5)" />
      <line x1="9" y1="9" x2="3.5" y2="20.5" />
    </>
  ),
  layers: (
    <>
      <polygon points="12 3 21 8 12 13 3 8" />
      <polyline points="3 12.5 12 17.5 21 12.5" />
      <polyline points="3 16.5 12 21.5 21 16.5" />
    </>
  ),
  leaf: (
    <>
      <path d="M5 19C13 19 19 13 19 5 11 5 5 11 5 19Z" />
      <line x1="5" y1="19" x2="9.5" y2="14.5" />
    </>
  ),
  spark: <polygon points="12 2 14.2 9.8 22 12 14.2 14.2 12 22 9.8 14.2 2 12 9.8 9.8" />,
  box: (
    <>
      <rect x="3.5" y="7.5" width="17" height="13" rx="1.5" />
      <polyline points="3.5 7.5 12 12.5 20.5 7.5" />
      <line x1="12" y1="12.5" x2="12" y2="20.5" />
    </>
  ),
  heart: <path d="M12 20.5S3.5 15.5 3.5 9.6A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.5 2.9c0 5.9-8.5 10.9-8.5 10.9Z" />,
  book: (
    <>
      <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17.5H6.5A2.5 2.5 0 0 0 4 22Z" />
      <path d="M4 19.5V4.5" />
      <line x1="8" y1="7" x2="16" y2="7" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <polyline points="12 7 12 12 15.5 14" />
    </>
  ),
  code: (
    <>
      <polyline points="8 6 3 12 8 18" />
      <polyline points="16 6 21 12 16 18" />
    </>
  ),
  chart: (
    <>
      <line x1="4" y1="20" x2="20" y2="20" />
      <rect x="6" y="11" width="3.5" height="9" rx="0.5" />
      <rect x="11" y="6" width="3.5" height="14" rx="0.5" />
      <rect x="16" y="13" width="3.5" height="7" rx="0.5" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5V18.5c0 1.7 3.6 3 8 3s8-1.3 8-3V5.5" />
      <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>
  ),
  cpu: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="10" y="10" width="4" height="4" />
      <line x1="9" y1="2.5" x2="9" y2="6" />
      <line x1="15" y1="2.5" x2="15" y2="6" />
      <line x1="9" y1="18" x2="9" y2="21.5" />
      <line x1="15" y1="18" x2="15" y2="21.5" />
      <line x1="2.5" y1="9" x2="6" y2="9" />
      <line x1="2.5" y1="15" x2="6" y2="15" />
      <line x1="18" y1="9" x2="21.5" y2="9" />
      <line x1="18" y1="15" x2="21.5" y2="15" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <circle cx="12" cy="12" r="7.5" strokeDasharray="2.6 2.35" />
    </>
  ),
  building: (
    <>
      <rect x="4.5" y="3" width="15" height="18" rx="1" />
      <line x1="9" y1="21" x2="15" y2="21" />
      <line x1="9" y1="7.5" x2="10.5" y2="7.5" />
      <line x1="13.5" y1="7.5" x2="15" y2="7.5" />
      <line x1="9" y1="11.5" x2="10.5" y2="11.5" />
      <line x1="13.5" y1="11.5" x2="15" y2="11.5" />
      <line x1="9" y1="15.5" x2="10.5" y2="15.5" />
      <line x1="13.5" y1="15.5" x2="15" y2="15.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <ellipse cx="12" cy="12" rx="3.8" ry="8.5" />
      <line x1="3.5" y1="12" x2="20.5" y2="12" />
    </>
  ),
  cloud: <path d="M7 18.5a4 4 0 0 1-.4-7.98 5.2 5.2 0 0 1 10.1-1.3A3.6 3.6 0 0 1 17.5 18.5Z" />,
  shield: (
    <>
      <path d="M12 2.5 20 5.5v6c0 5-3.4 8.8-8 10.5C7.4 20.3 4 16.5 4 11.5v-6Z" />
      <polyline points="8.5 11.8 11.2 14.5 15.8 9.5" />
    </>
  ),
  pen: (
    <>
      <polygon points="4 20 5 15.5 16.5 4 20 7.5 8.5 19" />
      <line x1="13.5" y1="7" x2="17" y2="10.5" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="8" width="18" height="12.5" rx="2" />
      <path d="M9 8V6.5A2.5 2.5 0 0 1 11.5 4h1A2.5 2.5 0 0 1 15 6.5V8" />
      <line x1="3" y1="13" x2="21" y2="13" />
    </>
  ),
  check: <polyline points="4.5 12.5 9.5 17.5 19.5 6.5" />,
  star: <polygon points="12 2.8 14.9 8.7 21.4 9.6 16.6 14.2 17.8 20.7 12 17.6 6.2 20.7 7.4 14.2 2.6 9.6 9.1 8.7" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <line x1="16" y1="16" x2="21" y2="21" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21.5S5 15.8 5 10.5a7 7 0 1 1 14 0c0 5.3-7 11-7 11Z" />
      <circle cx="12" cy="10.5" r="2.5" />
    </>
  ),
  home: (
    <>
      <polygon points="3.5 11 12 3.5 20.5 11" />
      <path d="M6 9.5V20.5h12V9.5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 20a5.5 5.5 0 0 1 11 0" />
      <circle cx="17" cy="9.5" r="2.6" />
      <path d="M15.5 14.6a4.6 4.6 0 0 1 5 4.4" />
    </>
  ),
  arrow: (
    <>
      <line x1="4" y1="12" x2="19" y2="12" />
      <polyline points="13 6 19 12 13 18" />
    </>
  ),
};

export function Icon({ name, className }: { name: string; className?: string }) {
  const paths = ICON_PATHS[name] ?? ICON_PATHS.layers;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className ?? "h-5 w-5"}
    >
      {paths}
    </svg>
  );
}

/** Category icon: the category's configured icon key, in a tinted tile. */
export function CategoryIcon({ icon, className }: { icon: string; className?: string }) {
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-trust-soft text-trust">
      <Icon name={icon} className={className ?? "h-6 w-6"} />
    </span>
  );
}

export function Stars({ value, count }: { value: number; count?: number }) {
  if (!count) return <span className="text-sm text-slate-500">New on Localent</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <Icon name="star" className="h-4 w-4 fill-action text-action" />
      <span className="font-semibold text-slate-900">{value.toFixed(1)}</span>
      <span className="text-slate-500">({count} review{count === 1 ? "" : "s"})</span>
    </span>
  );
}
export function TierBadge({ tier }: { tier: VerificationTier }) {
  if (tier === "VERIFIED_PRO") return <span className="inline-flex items-center gap-1 rounded-full bg-trust px-2.5 py-0.5 text-xs font-bold text-white"><Icon name="check" className="h-3.5 w-3.5" /> Verified Pro</span>;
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
  // Close controls: poster-closed or admin-removed. Zinc, not slate,
  // so a closed post reads differently from a cancelled (dispute) one.
  CLOSED: "bg-zinc-200 text-zinc-600",
  // Phase F: a JOB post whose application was accepted — a hire, not an
  // escrowed engagement. No pay page, no milestones.
  HIRED: "bg-emerald-100 text-emerald-800",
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
