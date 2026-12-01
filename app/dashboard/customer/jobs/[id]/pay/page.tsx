import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { findJob, acceptedBid, milestonesForJob, proName } from "@/lib/store";
import { milestoneShare, money } from "@/lib/utils";
import { config } from "@/lib/config";
import { CustomerNav } from "@/components/DashNav";
import { fundMilestoneAction } from "@/app/actions";

export default async function CustomerPayPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ next?: string; error?: string }> }) {
  const user = await requireRole("CUSTOMER");
  const { id } = await params;
  const sp = await searchParams;
  const job = findJob(id);
  if (!job || job.customerId !== user.id) notFound();
  // Phase F: a JOB post is a hire, not escrowed work — there is no pay
  // page for it. Accepting an application hires the person; salary is
  // agreed directly and paid off-platform.
  if (job.type === "JOB") redirect(`/dashboard/customer/jobs/${job.id}`);
  const bid = acceptedBid(job.id);
  const milestones = milestonesForJob(job.id);
  return (
    <div className="mx-auto max-w-2xl">
      <CustomerNav active="overview" />
      <Link href={`/dashboard/customer/jobs/${job.id}`} className="text-sm font-semibold text-trust">← Back to job</Link>
      <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Fund escrow — {job.title}</h1>
      <p className="mt-1 text-sm text-slate-500">Your payment is held by Localent (via Stripe) and only released to {bid ? proName(bid.proId) : "your pro"} when the work is confirmed complete. Funding the deposit unlocks your exact address for your pro.</p>
      {sp.next === "complete" && <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">Fund the balance milestone first — then you can confirm completion and release it.</p>}
      {sp.error === "payment" && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Your payment could not be completed, so this milestone was <strong>not funded</strong> and no money is being held. Please try again.</p>}
      {sp.error === "livecard" && <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Live card payments are not yet enabled on this deployment, so this milestone was <strong>not funded</strong> and no money is being held.</p>}
      {config.demoMode ? (
        <div className="mt-3 rounded-xl border border-action/50 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>DEMO checkout:</strong> this is a simulated Stripe test checkout. No card is charged and no real money moves. In production this step is Stripe-hosted — card details never touch Localent servers.
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-action/50 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>Secure checkout:</strong> payments are processed securely by Stripe — card details never touch Localent servers. Test mode — no real money moves.
        </div>
      )}
      <div className="mt-6 space-y-4">
        {milestones.map((m) => {
          // Fee shares use milestoneShare() (M2 = total − M1), so the two
          // milestone fees sum exactly to the bid fee — independent
          // rounding was off by a cent on the $99 package ($1.49 + $3.47
          // = $4.96 against a $4.95 fee).
          const feeShare = bid ? milestoneShare(bid.customerFeeCents, milestones, m.seq) : 0;
          const total = m.amountCents + feeShare;
          return (
            <section key={m.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="font-bold text-slate-900">Milestone {m.seq} — {m.label}</h3><p className="text-sm text-slate-500">Status: <strong>{m.status}</strong>{m.paymentIntentId ? ` · ${m.paymentIntentId}` : ""}</p></div>
                <p className="text-xl font-extrabold text-trust">{money(total)}</p>
              </div>
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">Into escrow for your pro</dt><dd className="font-semibold">{money(m.amountCents)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Localent service fee (this milestone)</dt><dd className="font-semibold">{money(feeShare)}</dd></div>
              </dl>
              {m.status === "UNFUNDED" ? (
                <form action={fundMilestoneAction} className="mt-4 space-y-3">
                  <input type="hidden" name="milestoneId" value={m.id} />
                  <input type="hidden" name="jobId" value={job.id} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input className="input" defaultValue="4242 4242 4242 4242" aria-label="Test card number" readOnly />
                    <div className="grid grid-cols-2 gap-3"><input className="input" defaultValue="12 / 34" aria-label="Expiry" readOnly /><input className="input" defaultValue="424" aria-label="CVC" readOnly /></div>
                  </div>
                  <button className="btn-action w-full" type="submit">Pay {money(total)} into escrow{config.demoMode ? " (demo)" : ""}</button>
                </form>
              ) : <p className="mt-3 rounded-lg bg-trust-soft px-3 py-2 text-sm font-semibold text-trust">✓ {m.status === "HELD" ? "Held safely in escrow" : m.status}</p>}
            </section>
          );
        })}
        {milestones.length === 0 && <p className="card p-5 text-sm text-slate-500">No milestones yet — accept a bid first and they will be created automatically.</p>}
      </div>
    </div>
  );
}
