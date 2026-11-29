import Link from "next/link";
import { requireRole } from "@/lib/session";
import { db, findUser } from "@/lib/store";
import { fmtDateTime } from "@/lib/utils";
import { AdminNav } from "@/components/DashNav";
import { adminReviewClaimAction } from "@/app/actions";
import { Empty } from "@/components/ui";

export default async function AdminClaimsPage() {
  await requireRole("ADMIN");
  const data = db();
  const pending = data.directoryClaims.filter((c) => c.status === "PENDING");
  const decided = data.directoryClaims
    .filter((c) => c.status !== "PENDING")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const claimRow = (c: (typeof data.directoryClaims)[number]) => {
    const listing = data.directoryListings.find((l) => l.id === c.listingId);
    const requester = findUser(c.userId);
    return { c, listing, requester };
  };

  return (
    <div className="mx-auto">
      <AdminNav active="claims" />
      <h1 className="text-2xl font-extrabold text-slate-900">Directory claims</h1>
      <p className="mt-1 text-sm text-slate-500">
        Business owners asking to claim a public directory listing. Approving links the listing to the
        requester — they then complete pro registration and verification to turn it into a live
        storefront. {pending.length} pending.
      </p>

      <h2 className="mt-6 text-lg font-bold text-slate-900">Pending review</h2>
      {pending.length === 0 ? (
        <div className="mt-3">
          <Empty title="No pending claims" body="New claim requests from business owners will appear here." />
        </div>
      ) : (
        <div className="mt-3 grid gap-4">
          {pending.map((c) => {
            const { listing, requester } = claimRow(c);
            return (
              <article key={c.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">{listing?.businessName ?? "Unknown listing"}</h3>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {listing?.category} · {[listing?.area, listing?.address, listing ? `${listing.city}, ${listing.state}` : ""].filter(Boolean).join(" · ")}
                      {listing?.phone ? ` · ${listing.phone}` : ""}
                    </p>
                    <p className="mt-2 text-sm text-slate-600">
                      Requested by <strong className="text-slate-800">{requester?.name ?? c.userId}</strong>
                      {requester ? ` (${requester.email}, ${requester.role})` : ""} · {fmtDateTime(c.createdAt)}
                    </p>
                    {c.note && <p className="mt-1 text-sm text-slate-600">Note: “{c.note}”</p>}
                  </div>
                  <div className="flex gap-2">
                    <form action={adminReviewClaimAction}>
                      <input type="hidden" name="claimId" value={c.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <button type="submit" className="btn-trust text-sm">Approve claim</button>
                    </form>
                    <form action={adminReviewClaimAction}>
                      <input type="hidden" name="claimId" value={c.id} />
                      <input type="hidden" name="decision" value="reject" />
                      <button type="submit" className="btn-ghost text-sm">Reject</button>
                    </form>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {decided.length > 0 && (
        <>
          <h2 className="mt-8 text-lg font-bold text-slate-900">Decided</h2>
          <div className="card mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 font-bold">Business</th>
                  <th className="px-4 py-3 font-bold">Requested by</th>
                  <th className="px-4 py-3 font-bold">Decision</th>
                  <th className="px-4 py-3 font-bold">Reviewed</th>
                </tr>
              </thead>
              <tbody>
                {decided.map((c) => {
                  const { listing, requester } = claimRow(c);
                  return (
                    <tr key={c.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-4 py-3 font-semibold text-slate-800">{listing?.businessName ?? c.listingId}</td>
                      <td className="px-4 py-3 text-slate-600">{requester?.name ?? c.userId}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${c.status === "APPROVED" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{c.reviewedAt ? fmtDateTime(c.reviewedAt) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="mt-4 text-sm text-slate-500">
        <Link href="/directory" className="font-semibold text-trust hover:underline">View the public directory →</Link>
      </p>
    </div>
  );
}
