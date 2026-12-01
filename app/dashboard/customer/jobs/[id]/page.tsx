import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/session";
import { db, findJob, acceptedBid, bidsForJob, milestonesForJob, appointmentForJob, privateDetails, proName, milestone1Funded, applicationsForJob, findUser, talentProfileByUserId, proRating, completionCodeFromNotifications, contractForJobId, invitationsForJob } from "@/lib/store";
import { money, fmtDate, fmtDateTime } from "@/lib/utils";
import { config } from "@/lib/config";
import { hireForJob } from "@/lib/phase-f";
import { RATE_TYPE_LABELS } from "@/lib/types";
import { StatusPill, TierBadge, JobTypeBadge, RiskBadge, Stars, ContractBox } from "@/components/ui";
import { CustomerNav } from "@/components/DashNav";
import Chat from "@/components/Chat";
import { decideChangeOrderAction, confirmCompletionAction, openDisputeAction, closeJobAction, reopenJobAction } from "@/app/actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";

export default async function CustomerJobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; closed?: string; reopened?: string }> }) {
  const user = await requireRole("CUSTOMER");
  const { id } = await params;
  const sp = await searchParams;
  const job = findJob(id);
  if (!job || job.customerId !== user.id) notFound();
  const bid = acceptedBid(job.id);
  const bids = bidsForJob(job.id);
  const apps = applicationsForJob(job.id);
  const milestones = milestonesForJob(job.id);
  // Close controls: the Close button only renders when close is actually
  // allowed (OPEN + no held escrow); held escrow keeps the dispute path.
  const heldEscrow = milestones.some((m) => m.status === "HELD");
  const appt = appointmentForJob(job.id);
  const priv = privateDetails(job.id);
  const funded = milestone1Funded(job.id);
  // The code is recoverable from the funding notification in production
  // (the job never stores plaintext); demo mode / seeded jobs keep it on
  // the job instead. This page is customer-only (requireRole + customerId
  // check above), so the code is never shown to the taker/pro.
  const code = completionCodeFromNotifications(db().notifications, job.id, user.id) ?? job.completionCode;
  const changeOrders = db().changeOrders.filter((c) => c.jobId === job.id);
  const evidence = db().jobEvidence.filter((e) => e.jobId === job.id);
  const proProfile = bid ? db().companyProfiles.find((p) => p.userId === bid.proId) : undefined;
  const dispute = db().disputes.find((d) => d.jobId === job.id && d.status === "OPEN");
  // Phase D: the contract (once accepted as a CONTRACT) and any pending
  // invites the employer sent on this post.
  const contract = contractForJobId(job.id);
  const pendingInvites = invitationsForJob(job.id).filter((i) => i.status === "PENDING");
  // Phase F: a JOB post is a hire, not escrowed work.
  const hire = hireForJob(db(), job);
  const hiredTalent = hire ? findUser(hire.talentId) : undefined;
  const invitedTalentIds = new Set(
    db().talentInvitations.filter((i) => i.jobId === job.id && i.status === "ACCEPTED").map((i) => i.talentId),
  );

  return (
    <div>
      <CustomerNav active="overview" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{job.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{job.locationLabel} · Posted {fmtDate(job.createdAt)} · Preferred {fmtDate(job.preferredDate)}</p>
        </div>
        <span className="flex gap-1.5"><JobTypeBadge type={job.type} />{job.type === "GIG" && <RiskBadge riskLevel={job.riskLevel} />}<StatusPill status={job.status} /></span>
      </div>
      {/* Phase F fix: release/payout/confirm error banners describe escrow
          mechanics — they must never render on a JOB post, which has no
          escrow to release. */}
      {job.type !== "JOB" && sp.error === "confirm" && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">We couldn&rsquo;t load this job to confirm completion, so <strong>nothing was released</strong>. Please reload the page and try again.</p>}
      {job.type !== "JOB" && sp.error === "release" && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">The release couldn&rsquo;t be completed — any milestone still shown as <strong>HELD</strong> below is still in escrow. This can happen while payments are still clearing. Check the milestone statuses below and try confirming again.</p>}
      {job.type !== "JOB" && sp.error === "payout" && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Your worker hasn&rsquo;t connected a payout account yet, so the escrow <strong>couldn&rsquo;t be released</strong> — nothing was sent and the money is still safely held. Ask them to connect payouts from their dashboard, then try confirming again.</p>}
      {sp.closed === "1" && <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Post closed — it no longer appears in public browse. You can reopen it below.</p>}
      {sp.reopened === "1" && <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Post reopened — it&rsquo;s live in public browse again.</p>}
      {sp.error === "escrow-held" && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">This post can&rsquo;t be closed while escrow is held. Resolve it through completion or a dispute first.</p>}
      {sp.error === "not-open" && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">This post is no longer open, so it can&rsquo;t be closed.</p>}
      {sp.error === "not-closed" && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">This post isn&rsquo;t closed, so it can&rsquo;t be reopened.</p>}
      {job.status === "CLOSED" && <p className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-medium text-zinc-700">This post is closed — it no longer appears in public browse. Reopen it below if that was a mistake.</p>}
      <p className="card mt-4 p-5 text-slate-700">{job.description}</p>

      <div className="mt-4 flex flex-wrap gap-2">
        {job.status === "OPEN" && bids.length > 0 && <Link href={`/dashboard/customer/jobs/${job.id}/bids`} className="btn-action">Compare {bids.filter((b) => b.status === "PENDING").length} bid(s)</Link>}
        {job.status === "OPEN" && apps.length > 0 && <Link href={`/jobs/${job.id}#applications`} className="btn-action">Review {apps.filter((a) => a.status === "PENDING").length} application(s)</Link>}
        {job.type !== "JOB" && milestones.some((m) => m.status === "UNFUNDED") && job.status !== "CANCELLED" && job.status !== "CLOSED" && <Link href={`/dashboard/customer/jobs/${job.id}/pay`} className="btn-action">Fund escrow milestone</Link>}
        <Link href={`/dashboard/customer/jobs/${job.id}/schedule`} className="btn-ghost">Scheduling</Link>
        {job.status === "OPEN" && !heldEscrow && (
          <ConfirmSubmit action={closeJobAction} message={`Close “${job.title}”? It will leave public browse immediately. You can reopen it later.`} buttonLabel="Close post" buttonClassName="btn-ghost text-red-700" hidden={{ jobId: job.id }} />
        )}
        {heldEscrow && (
          <span className="self-center text-sm text-slate-500">Escrow is held — close this post via completion or a dispute.</span>
        )}
        {job.status === "CLOSED" && (
          <form action={reopenJobAction}>
            <input type="hidden" name="jobId" value={job.id} />
            <button className="btn-ghost" type="submit">Reopen post</button>
          </form>
        )}
        {job.status === "COMPLETED" && <Link href={`/dashboard/customer/jobs/${job.id}/review`} className="btn-trust">Leave a verified review</Link>}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {job.type === "JOB" ? (
          <section className="card p-5">
            <h3 className="font-bold text-slate-900">Hire</h3>
            {hire && hiredTalent ? (
              <div className="mt-2 text-sm text-slate-600">
                <p><span className="font-semibold text-slate-800">{hiredTalent.name}</span> was hired on {fmtDate(hire.hiredAt)}.</p>
                <p className="mt-1">Salary range: <span className="font-semibold text-slate-800">{money(hire.salaryMinCents)}–{money(hire.salaryMaxCents)} / year</span> — agreed directly with them and paid off-platform. There is no escrow and no pay page on a hire.</p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">This is a hire, not escrowed work. Accept an application below and the person is hired — salary is agreed with them directly and paid off-platform. No bid, no milestones, no pay page.</p>
            )}
          </section>
        ) : (
        <section className="card p-5">
          <h3 className="font-bold text-slate-900">Escrow &amp; milestones</h3>
          {milestones.length === 0 && <p className="mt-2 text-sm text-slate-500">No escrow yet — accept a bid and milestones are created automatically (30% deposit, then balance).</p>}
          <ul className="mt-3 space-y-3">
            {milestones.map((m) => (
              <li key={m.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                <div><p className="font-semibold text-slate-800">{m.seq}. {m.label}</p><p className="text-xs text-slate-500">{m.paymentIntentId ?? "Not funded yet"}</p></div>
                <div className="text-right"><p className="font-bold text-trust">{money(m.amountCents)}</p><p className="text-xs font-bold text-slate-500">{m.status}</p></div>
              </li>
            ))}
          </ul>
          {bid && (
            <p className="mt-3 text-sm text-slate-600">
              Accepted bid {money(bid.totalAmountCents)} from <span className="font-semibold">{proName(bid.proId)}</span>
              {proProfile ? <> <TierBadge tier={proProfile.verificationTier} /></> : (
                <> <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">Community member</span>{" "}
                <Stars value={proRating(bid.proId).avg} count={proRating(bid.proId).count} /></>
              )}
              <br />Worker receives {money(bid.netPayoutCents)} after the {bid.proCommissionRateBps / 100}% platform commission. Your service fee: {money(bid.customerFeeCents)} total, charged proportionally per milestone.
            </p>
          )}
          {funded && code && job.status !== "COMPLETED" && (
            <div className="mt-4 rounded-xl border-2 border-dashed border-trust/40 bg-trust-soft p-4">
              <p className="text-sm font-bold text-trust">Your completion confirmation code</p>
              <p className="mt-1 text-3xl font-extrabold tracking-[0.3em] text-trust">{code}</p>
              <p className="mt-1 text-xs text-slate-600">Give this to your pro on site when the work is done. They enter it to request completion; you still confirm here before the balance is released. If you do nothing and raise no dispute, the balance auto-releases after {config.autoReleaseHours} hours.</p>
            </div>
          )}
          {job.completionRequestedAt && job.status !== "COMPLETED" && (
            <form action={confirmCompletionAction} className="mt-4">
              <input type="hidden" name="jobId" value={job.id} />
              <button className="btn-action w-full" type="submit">✓ Confirm completion &amp; release the balance</button>
              <p className="mt-1 text-center text-xs text-slate-500">Requested {fmtDateTime(job.completionRequestedAt)}. Confirming releases all held escrow to your pro.</p>
            </form>
          )}
        </section>
        )}

        <div className="space-y-4">
          {apps.length > 0 && (
            <section className="card p-5">
              <h3 className="font-bold text-slate-900">Applications ({apps.length})</h3>
              <ul className="mt-3 space-y-2">
                {apps.map((a) => {
                  const talent = findUser(a.talentId);
                  const profile = talentProfileByUserId(a.talentId);
                  return (
                    <li key={a.id} className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
                      <p className="font-semibold text-slate-800">{talent?.name ?? "Talent"} · <span className="text-slate-500">{a.status}</span>
                        {invitedTalentIds.has(a.talentId) && <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800">Invited</span>}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-slate-600">“{a.coverNote}”</p>
                      <p className="mt-1 text-slate-500">
                        {a.proposedAmountCents !== null ? `${money(a.proposedAmountCents)}${job.type === "JOB" ? " / year expected · " : " proposed · "}` : job.type === "JOB" ? "Salary to discuss · " : "Pay to discuss · "}
                        {profile?.resumeFileName ? `Resume: ${profile.resumeFileName}` : "No resume on file"}
                      </p>
                    </li>
                  );
                })}
              </ul>
              {job.status === "OPEN" && <Link href={`/jobs/${job.id}#applications`} className="btn-ghost mt-3 text-sm">Shortlist or accept →</Link>}
            </section>
          )}

          {pendingInvites.length > 0 && (
            <section className="card p-5">
              <h3 className="font-bold text-slate-900">Invites waiting ({pendingInvites.length})</h3>
              <ul className="mt-3 space-y-2">
                {pendingInvites.map((i) => {
                  const talent = findUser(i.talentId);
                  return (
                    <li key={i.id} className="rounded-xl bg-slate-50 px-4 py-3 text-sm">
                      <p className="font-semibold text-slate-800">{talent?.name ?? "Talent"}</p>
                      <p className="mt-0.5 text-slate-500">Invited {fmtDate(i.createdAt)} — waiting for them to accept and apply.</p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {job.type === "CONTRACT" && job.contractTerms && (
            <section className="card p-5">
              <h3 className="font-bold text-slate-900">Contract terms</h3>
              <p className="mt-2 text-sm text-slate-600">
                {job.contractTerms.durationWeeks !== null && `${job.contractTerms.durationWeeks} weeks · `}
                {job.contractTerms.rateType && `${RATE_TYPE_LABELS[job.contractTerms.rateType]} · `}
                {job.contractTerms.rateAmountCents !== null && `${money(job.contractTerms.rateAmountCents)}${job.contractTerms.rateType === "MONTHLY" ? " / month" : ""} · `}
                {job.contractTerms.startDate && `starts ${job.contractTerms.startDate} · `}
                {job.contractTerms.renewal ? "renewal possible" : "no renewal"}
              </p>
            </section>
          )}

          {contract && <ContractBox contract={contract} showEnd={contract.status === "ACTIVE"} />}

          <section className="card p-5">
            <h3 className="font-bold text-slate-900">Appointment</h3>
            {appt ? (
              <p className="mt-2 text-sm text-slate-600">{fmtDate(appt.scheduledDate)} · {appt.windowStart}–{appt.windowEnd} · <span className="font-bold">{appt.status}</span></p>
            ) : <p className="mt-2 text-sm text-slate-500">Not scheduled yet.</p>}
            <Link href={`/dashboard/customer/jobs/${job.id}/schedule`} className="btn-ghost mt-3 text-sm">Manage scheduling</Link>
            {priv && (
              <p className="mt-4 text-sm text-slate-600"><span className="font-semibold">Your address (private):</span> {priv.streetAddress}{priv.unit ? `, ${priv.unit}` : ""}, {priv.zip}
                {/* Phase F fix: a hire has no deposit — the address note
                    names the hire instead of a funded deposit. */}
                <br /><span className="text-xs text-slate-500">{job.type === "JOB" ? (hire && hiredTalent ? `Shared with ${hiredTalent.name} when they were hired.` : "Not shared with anyone until you hire someone.") : (funded ? "Shared with your pro when the deposit was funded." : "Not shared with anyone until your deposit is funded.")}</span></p>
            )}
          </section>

          {changeOrders.length > 0 && (
            <section className="card p-5">
              <h3 className="font-bold text-slate-900">Change orders</h3>
              <ul className="mt-3 space-y-3">
                {changeOrders.map((c) => (
                  <li key={c.id} className="rounded-xl bg-slate-50 px-4 py-3">
                    <p className="text-sm text-slate-700">{c.description}</p>
                    <p className="mt-1 text-sm font-bold text-trust">{c.deltaAmountCents >= 0 ? "+" : ""}{money(c.deltaAmountCents)} · {c.status}</p>
                    {c.status === "PROPOSED" && (
                      <form action={decideChangeOrderAction} className="mt-2 flex gap-2">
                        <input type="hidden" name="changeOrderId" value={c.id} />
                        <button name="decision" value="approve" className="btn-action px-3 py-1.5 text-sm" type="submit">Approve</button>
                        <button name="decision" value="reject" className="btn-ghost px-3 py-1.5 text-sm" type="submit">Decline</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {evidence.length > 0 && (
            <section className="card p-5">
              <h3 className="font-bold text-slate-900">Job evidence</h3>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-600">
                {evidence.map((e) => <li key={e.id}>📷 {e.kind.replace(/_/g, " ")} — {fmtDateTime(e.createdAt)}</li>)}
              </ul>
            </section>
          )}

          {/* Phase F fix: a dispute freezes held escrow — a hire has none to
              freeze, so the dispute opener (and its banner) never render on
              a JOB post. Hires have no escrow-dispute path; a hire complaint
              is a new feature, not this section. */}
          {job.type !== "JOB" && !dispute && job.status !== "COMPLETED" && job.status !== "CANCELLED" && job.status !== "CLOSED" && (
            <section className="card border-red-200 p-5">
              <h3 className="font-bold text-red-800">Something wrong?</h3>
              <p className="mt-1 text-sm text-slate-600">Opening a dispute freezes all held escrow while our team reviews the job, chat and evidence.</p>
              <form action={openDisputeAction} className="mt-3 space-y-2">
                <input type="hidden" name="jobId" value={job.id} />
                <input name="reason" required className="input" placeholder="Briefly, what happened?" />
                <button className="btn-ghost text-sm" type="submit">Open a dispute</button>
              </form>
            </section>
          )}
          {job.type !== "JOB" && dispute && <section className="card border-red-200 bg-red-50 p-5 text-sm text-red-800"><strong>Dispute open:</strong> {dispute.reason} — held escrow is frozen pending admin review.</section>}
        </div>
      </div>

      <div className="mt-4"><Chat job={job} viewerId={user.id} funded={funded} back={`/dashboard/customer/jobs/${job.id}`} /></div>
    </div>
  );
}
