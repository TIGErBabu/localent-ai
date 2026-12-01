import { db, findUser, milestonesForJob, acceptedBid, proName } from "@/lib/store";
import { money, fmtDate } from "@/lib/utils";
import { StatusPill, Empty } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { AdminNav } from "@/components/DashNav";
import { postExternalListingAction, adminRemoveJobAction } from "@/app/actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import { allCategoriesForVertical } from "@/lib/config";

export default async function AdminJobsPage({
  searchParams,
}: {
  searchParams: Promise<{ external?: string; removed?: string; error?: string }>;
}) {
  const admin = await requireRole("ADMIN");
  const sp = await searchParams;
  const data = db();

  const jobs = [...data.jobPosts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="mx-auto">
      <AdminNav active="jobs" />
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Jobs</h1>
        <p className="mt-1 text-sm text-slate-500">
          Signed in as {admin.name}. All {jobs.length} jobs posted on Localent, with accepted pros and escrow held.
        </p>
        {sp.removed === "1" && <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Post removed — closed and hidden from public browse. The row is kept for audit.</p>}
        {sp.error === "escrow-held" && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That post can&rsquo;t be removed while escrow is held — resolve it via disputes first.</p>}
      </div>

      {/* Phase F: external Tech listings — curated only. A real vacancy at
          a real company, added by hand, with a real apply URL. NO
          scraping, NO bought feeds, NO invented listings — the list stays
          empty until a real one is added here. Apply redirects to the
          company's own opening; there is never an in-app application,
          escrow, or milestones on an external post. */}
      <section className="card mb-6 p-5">
        <h2 className="font-bold text-slate-900">Add an external Tech listing (curated)</h2>
        <p className="mt-1 text-sm text-slate-500">
          Real vacancies only — company, role, location anywhere in the USA, salary range, and the
          company&apos;s actual apply URL. Nothing here is scraped or bought.
        </p>
        {sp.external && (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{sp.external}</p>
        )}
        <form action={postExternalListingAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="ext-company">Company</label><input id="ext-company" name="company" required className="input" placeholder="e.g. Acme Corp" /></div>
          <div><label className="label" htmlFor="ext-title">Job title</label><input id="ext-title" name="title" required className="input" placeholder="e.g. Senior React Developer" /></div>
          <div><label className="label" htmlFor="ext-category">Role</label>
            <select id="ext-category" name="category" className="input">
              {allCategoriesForVertical("tech").map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
            </select></div>
          <div><label className="label" htmlFor="ext-location">Location (anywhere in the USA)</label><input id="ext-location" name="locationLabel" required className="input" placeholder="e.g. Austin, TX — or Remote (US)" /></div>
          <div><label className="label" htmlFor="ext-salary-min">Salary min ($ / year)</label><input id="ext-salary-min" name="salaryMin" type="number" min="1" required className="input" placeholder="90000" /></div>
          <div><label className="label" htmlFor="ext-salary-max">Salary max ($ / year)</label><input id="ext-salary-max" name="salaryMax" type="number" min="1" required className="input" placeholder="130000" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="ext-url">Apply URL (https, the company&apos;s actual opening)</label><input id="ext-url" name="externalApplyUrl" type="url" required className="input" placeholder="https://careers.example.com/jobs/123" /></div>
          <div><label className="label" htmlFor="ext-source">Source (where it was found)</label><input id="ext-source" name="source" className="input" placeholder="e.g. Company careers page" /></div>
          <div><label className="label" htmlFor="ext-skills">Required skills (comma-separated)</label><input id="ext-skills" name="skills" className="input" placeholder="e.g. React, TypeScript" /></div>
          <div><label className="label" htmlFor="ext-employment">Employment type</label>
            <select id="ext-employment" name="employmentType" className="input" defaultValue="FULL_TIME">
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
            </select></div>
          <div><label className="label" htmlFor="ext-mode">Work mode</label>
            <select id="ext-mode" name="workMode" className="input" defaultValue="REMOTE">
              <option value="REMOTE">Remote</option>
              <option value="ONSITE">On-site</option>
              <option value="HYBRID">Hybrid</option>
            </select></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="ext-description">Description</label><textarea id="ext-description" name="description" required rows={3} className="input" placeholder="What the role owns, the team, what success looks like…" /></div>
          <div className="sm:col-span-2"><button type="submit" className="btn-action">Add external listing</button></div>
        </form>
      </section>

      {jobs.length === 0 ? (
        <Empty title="No jobs yet" body="Jobs posted by customers will appear here." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 font-bold">Title</th>
                <th className="px-4 py-3 font-bold">Category</th>
                <th className="px-4 py-3 font-bold">Customer</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Budget</th>
                <th className="px-4 py-3 font-bold">Accepted pro</th>
                <th className="px-4 py-3 font-bold">Escrow held</th>
                <th className="px-4 py-3 font-bold">Created</th>
                <th className="px-4 py-3 font-bold">Remove</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const bid = acceptedBid(job.id);
                const escrowHeldCents = milestonesForJob(job.id)
                  .filter((m) => m.status === "HELD")
                  .reduce((s, m) => s + m.amountCents, 0);
                return (
                  <tr key={job.id} className="border-b border-slate-100 align-top last:border-0">
                    <td className="max-w-xs px-4 py-3 font-semibold text-slate-800">
                      {job.title}
                      {job.isExternal && <span className="ml-2 inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">External{job.externalCompany ? ` — ${job.externalCompany}` : ""}</span>}
                      {job.status === "HIRED" && <span className="ml-2 inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">Hired</span>}
                      <span className="block text-xs font-normal text-slate-500">{job.locationLabel}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{job.category}</td>
                    <td className="px-4 py-3 text-slate-600">{findUser(job.customerId)?.name ?? job.customerId}</td>
                    <td className="px-4 py-3">
                      <StatusPill status={job.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {money(job.budgetMinCents)} – {money(job.budgetMaxCents)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {bid ? (
                        <>
                          {proName(bid.proId)}
                          <span className="block text-xs text-slate-500">{money(bid.totalAmountCents)} bid</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-800">
                      {escrowHeldCents > 0 ? money(escrowHeldCents) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(job.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {/* Close controls: soft remove only — sets CLOSED and
                          writes an audit entry; never a hard delete, never
                          strands held escrow (the action rejects it). */}
                      {job.status === "CLOSED" ? (
                        <span className="text-xs font-semibold text-zinc-500">Removed</span>
                      ) : (
                        <ConfirmSubmit
                          action={adminRemoveJobAction}
                          message={`Remove “${job.title}”? It will be closed and hidden from public browse. The row is kept for audit.`}
                          buttonLabel="Remove"
                          buttonClassName="btn-ghost px-3 py-1.5 text-sm text-red-700"
                          hidden={{ jobId: job.id }}
                        />
                      )}
                    </td>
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
