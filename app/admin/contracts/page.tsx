import Link from "next/link";
import { db, findUser } from "@/lib/store";
import { contractEndDate } from "@/lib/phase-d";
import { money, fmtDate } from "@/lib/utils";
import { ContractStatusPill, Empty } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { AdminNav } from "@/components/DashNav";

// Phase D — admin view of every contract: terms snapshot, escrowed
// first-period value, status, and end date. Contracts are created on
// CONTRACT acceptance and complete/terminate with the job; admins don't
// edit them here (ending early is the two parties' call).
export default async function AdminContractsPage() {
  const admin = await requireRole("ADMIN");
  const data = db();

  const contracts = [...data.contracts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="mx-auto">
      <AdminNav active="contracts" />
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Contracts</h1>
        <p className="mt-1 text-sm text-slate-500">
          Signed in as {admin.name}. All {contracts.length} contracts on Localent — created when a CONTRACT post is accepted, escrowed 30/70 on the first-period value like any other post.
        </p>
      </div>

      {contracts.length === 0 ? (
        <Empty title="No contracts yet" body="Contracts appear here when a CONTRACT post is accepted — by bid or by application." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-bold">Post</th>
                <th className="px-4 py-3 font-bold">Employer</th>
                <th className="px-4 py-3 font-bold">Worker</th>
                <th className="px-4 py-3 font-bold">Terms</th>
                <th className="px-4 py-3 font-bold">First-period value</th>
                <th className="px-4 py-3 font-bold">End date</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Created</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => {
                const job = data.jobPosts.find((j) => j.id === c.jobId);
                const employer = findUser(c.employerId);
                const worker = findUser(c.workerId);
                return (
                  <tr key={c.id} className="border-b border-slate-100 align-top">
                    <td className="px-4 py-3">
                      {job ? (
                        <Link href={`/jobs/${job.id}`} className="font-semibold text-trust hover:underline">{job.title}</Link>
                      ) : (
                        <span className="text-slate-500">Post removed</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{employer?.name ?? "—"}</td>
                    <td className="px-4 py-3">{worker?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {c.durationWeeks !== null ? `${c.durationWeeks} weeks · ` : ""}
                      {c.rateType ? `${c.rateType === "FIXED" ? "Fixed" : "Monthly"} · ` : ""}
                      {c.rateAmountCents !== null ? `${money(c.rateAmountCents)}${c.rateType === "MONTHLY" ? " / mo" : ""} · ` : ""}
                      {c.renewal ? "renewal" : "no renewal"}
                    </td>
                    <td className="px-4 py-3 font-semibold">{money(c.amountCents)}</td>
                    <td className="px-4 py-3">{contractEndDate(c) ?? "—"}</td>
                    <td className="px-4 py-3"><ContractStatusPill status={c.status} /></td>
                    <td className="px-4 py-3 text-slate-500">{fmtDate(c.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
