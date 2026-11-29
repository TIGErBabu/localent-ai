import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { adapter, findJob, findUser, acceptedBid, applicationsForJob, applicationForJobTalent, bidsForJob, milestonesForJob, talentProfileByUserId, milestone1Funded } from "@/lib/store";
import { canApplyToJob, canBidOnJob } from "@/lib/phase-b";
import { canChat, canSeeAddress, isJobCustomer, isJobPro } from "@/lib/policy";
import { categoryLabel } from "@/lib/config";
import { money, fmtDate } from "@/lib/utils";
import { Empty, JobTypeBadge, StatusPill } from "@/components/ui";
import Chat from "@/components/Chat";
import { acceptApplicationAction, declineApplicationAction, shortlistApplicationAction, submitApplicationAction, checkInAction, addEvidenceAction, requestCompletionAction } from "@/app/actions";

export default async function JobDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ applied?: string; apply?: string; error?: string; done?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  // Public page: gate freshness explicitly (getSessionUser skips its gate
  // when there is no session cookie at all).
  await adapter.ensureReady();
  const user = await getSessionUser();
  const job = findJob(id);
  if (!job) notFound();

  const isOwner = !!user && isJobCustomer(user, job);
  const isWorker = !!user && isJobPro(user, job);
  const bid = acceptedBid(job.id);
  const bids = bidsForJob(job.id);
  const apps = applicationsForJob(job.id);
  const myApp = user?.role === "TALENT" ? applicationForJobTalent(job.id, user.id) : undefined;
  const myProfile = user?.role === "TALENT" ? talentProfileByUserId(user.id) : undefined;
  const milestones = milestonesForJob(job.id);
  const funded = milestone1Funded(job.id);
  const canApply = canApplyToJob(job);
  const canBid = canBidOnJob(job);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/jobs" className="text-sm font-semibold text-trust">← All jobs</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">{job.title}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {categoryLabel(job.category)} · {job.locationLabel} · Posted {fmtDate(job.createdAt)}
              {job.preferredDate ? ` · Preferred ${fmtDate(job.preferredDate)}` : ""}
            </p>
          </div>
          <span className="flex gap-1.5"><JobTypeBadge type={job.type} /><StatusPill status={job.status} /></span>
        </div>
      </div>

      {sp.applied === "1" && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Application sent — the employer can see your profile and resume. We&rsquo;ll notify you if you&rsquo;re shortlisted or accepted.</p>}
      {sp.apply === "already" && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">You&rsquo;ve already applied to this post — your application is below.</p>}
      {sp.apply === "error" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That application couldn&rsquo;t be sent. Check the form and try again.</p>}
      {sp.error === "code" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That completion code didn&rsquo;t match. Ask the customer for the code again — it only releases escrow when it matches.</p>}
      {sp.error === "evidence" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Add a before photo and an after photo before requesting completion.</p>}
      {sp.done === "requested" && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Completion requested — the customer confirms and the balance is released.</p>}

      <p className="card p-5 text-slate-700">{job.description}</p>

      <section className="card p-5">
        <h2 className="font-bold text-slate-900">Budget &amp; terms</h2>
        <p className="mt-2 text-sm text-slate-600">
          Budget {money(job.budgetMinCents)}{job.budgetMinCents !== job.budgetMaxCents ? `–${money(job.budgetMaxCents)}` : ""}
          {job.type === "JOB" && " · Employment-style post — talent applies with their profile and resume."}
          {job.type === "CONTRACT" && " · Multi-week / retainer-style — pros bid and talent may apply."}
          {job.type === "GIG" && " · One-off task — verified pros bid."}
          <br />Paid through milestone escrow: 30% deposit, then the balance on completion. Your money is only released when the work is confirmed done.
        </p>
        {bid && (
          <p className="mt-2 text-sm text-slate-600">
            Accepted: {money(bid.totalAmountCents)} — worker receives {money(bid.netPayoutCents)} after the {bid.proCommissionRateBps / 100}% commission. Service fee: {money(bid.customerFeeCents)}.
          </p>
        )}
        {milestones.length > 0 && (
          <ul className="mt-3 space-y-2">
            {milestones.map((m) => (
              <li key={m.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2 text-sm">
                <span className="font-semibold text-slate-800">{m.seq}. {m.label}</span>
                <span><span className="font-bold text-trust">{money(m.amountCents)}</span> · <span className="text-xs font-bold text-slate-500">{m.status}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Talent: apply ─────────────────────────────────────────────── */}
      {canApply && !isOwner && !isWorker && (
        <section className="card p-5" id="apply">
          <h2 className="font-bold text-slate-900">Apply for this {job.type === "JOB" ? "job" : "contract"}</h2>
          {!user ? (
            <p className="mt-2 text-sm text-slate-600">
              <Link href="/login" className="font-semibold text-trust">Log in</Link> as talent to apply — or{" "}
              <Link href="/register/talent" className="font-semibold text-trust">create a free talent profile</Link> first.
            </p>
          ) : user.role !== "TALENT" ? (
            <p className="mt-2 text-sm text-slate-600">This post takes applications from talent accounts. Pros bid on gigs and contracts instead — see <Link href="/dashboard/pro/leads" className="font-semibold text-trust">your leads</Link>.</p>
          ) : myApp ? (
            <div className="mt-2 text-sm text-slate-600">
              <p>Your application is <span className="font-bold text-slate-900">{myApp.status}</span>.</p>
              <p className="mt-1 line-clamp-3">“{myApp.coverNote}”</p>
              {myApp.proposedAmountCents !== null && <p className="mt-1">Proposed amount: <span className="font-semibold">{money(myApp.proposedAmountCents)}</span></p>}
            </div>
          ) : (
            <form action={submitApplicationAction} className="mt-3 space-y-3">
              <input type="hidden" name="jobId" value={job.id} />
              <div>
                <label className="label" htmlFor="coverNote">Cover note</label>
                <textarea id="coverNote" name="coverNote" required rows={4} className="input" placeholder="Why you're a fit — relevant experience, when you can start, anything the employer should know…" />
              </div>
              <div>
                <label className="label" htmlFor="proposedDollars">Proposed amount ($) — optional</label>
                <input id="proposedDollars" name="proposedDollars" type="number" min="1" step="1" className="input" placeholder="Leave blank to discuss pay" />
                <p className="mt-1 text-xs text-slate-500">Leave it blank if you&rsquo;d rather discuss pay — “interested, discuss pay” is a valid application.</p>
              </div>
              <p className="text-sm text-slate-600">
                Your profile and resume go with the application automatically:{" "}
                {myProfile?.resumeFileName ? <span className="font-semibold">{myProfile.resumeFileName} on file</span> : <span className="font-semibold text-amber-700">no resume on file — upload one from your profile to strengthen your application.</span>}
              </p>
              <button type="submit" className="btn-action">Send application</button>
            </form>
          )}
        </section>
      )}

      {/* ── Pro: bid ──────────────────────────────────────────────────── */}
      {canBid && user?.role === "PRO" && !isWorker && (
        <section className="card p-5">
          <h2 className="font-bold text-slate-900">Bid on this {job.type === "CONTRACT" ? "contract" : "gig"}</h2>
          <p className="mt-2 text-sm text-slate-600">
            {bids.some((b) => b.proId === user.id)
              ? "You&rsquo;ve already bid on this post — see it in your leads."
              : "Submit your price from your leads page, where this post appears matched to your skills and radius."}
          </p>
          <Link href="/dashboard/pro/leads" className="btn-action mt-3 inline-block">Go to your leads</Link>
        </section>
      )}
      {canBid && !user && (
        <section className="card p-5">
          <h2 className="font-bold text-slate-900">Bid on this {job.type === "CONTRACT" ? "contract" : "gig"}</h2>
          <p className="mt-2 text-sm text-slate-600"><Link href="/login" className="font-semibold text-trust">Log in</Link> as a pro to bid.</p>
        </section>
      )}

      {/* ── Employer: applications ────────────────────────────────────── */}
      {isOwner && (
        <section className="card p-5" id="applications">
          <h2 className="font-bold text-slate-900">Applications ({apps.length})</h2>
          {apps.length === 0 ? (
            <div className="mt-2"><Empty title={canApply ? "No applications yet" : "This post takes bids, not applications"} body={canApply ? "Matched talent has been alerted. New applications appear here as they arrive." : "Compare bids from your dashboard job page."} /></div>
          ) : (
            <ul className="mt-3 space-y-4">
              {apps.map((a) => {
                const talent = findUser(a.talentId);
                const profile = talentProfileByUserId(a.talentId);
                return (
                  <li key={a.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{talent?.name ?? "Talent"}</p>
                        {profile?.headline && <p className="text-sm font-medium text-slate-700">{profile.headline}</p>}
                        <p className="mt-1 text-sm text-slate-500">
                          {profile ? `${profile.locationLabel} · ${profile.yearsExperience} yr${profile.yearsExperience === 1 ? "" : "s"} experience` : ""}
                          {profile?.resumeFileName ? ` · Resume: ${profile.resumeFileName}` : " · No resume on file"}
                        </p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">{a.status}</span>
                    </div>
                    <p className="mt-2 text-sm text-slate-600">“{a.coverNote}”</p>
                    {a.proposedAmountCents !== null && <p className="mt-1 text-sm">Proposed amount: <span className="font-semibold">{money(a.proposedAmountCents)}</span></p>}
                    {profile && <Link href={`/talent/${profile.id}`} className="mt-1 inline-block text-sm font-semibold text-trust">View full profile →</Link>}
                    {job.status === "OPEN" && (a.status === "PENDING" || a.status === "SHORTLISTED") && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {a.status === "PENDING" && (
                          <form action={shortlistApplicationAction}>
                            <input type="hidden" name="applicationId" value={a.id} />
                            <button className="btn-ghost px-3 py-1.5 text-sm" type="submit">Shortlist</button>
                          </form>
                        )}
                        <form action={acceptApplicationAction}>
                          <input type="hidden" name="applicationId" value={a.id} />
                          <button className="btn-action px-3 py-1.5 text-sm" type="submit">Accept{a.proposedAmountCents === null ? " (budget midpoint)" : ` — ${money(a.proposedAmountCents)}`}</button>
                        </form>
                        <form action={declineApplicationAction}>
                          <input type="hidden" name="applicationId" value={a.id} />
                          <button className="btn-ghost px-3 py-1.5 text-sm" type="submit">Decline</button>
                        </form>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <Link href={`/dashboard/customer/jobs/${job.id}`} className="mt-4 inline-block text-sm font-semibold text-trust">Manage this post in your dashboard →</Link>
        </section>
      )}

      {/* ── Accepted talent: on-site work ─────────────────────────────── */}
      {isWorker && user?.role === "TALENT" && (
        <section className="card p-5">
          <h2 className="font-bold text-slate-900">Your work on this job</h2>
          <p className="mt-1 text-sm text-slate-500">You were accepted for this post. Check in on site, add before/after photos, then enter the customer&rsquo;s completion code to request release.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={checkInAction}>
              <input type="hidden" name="jobId" value={job.id} />
              <button className="btn-action px-3 py-1.5 text-sm" type="submit">Check in on site</button>
            </form>
            <form action={addEvidenceAction}>
              <input type="hidden" name="jobId" value={job.id} />
              <input type="hidden" name="kind" value="BEFORE_PHOTO" />
              <button className="btn-ghost px-3 py-1.5 text-sm" type="submit">+ Before photo</button>
            </form>
            <form action={addEvidenceAction}>
              <input type="hidden" name="jobId" value={job.id} />
              <input type="hidden" name="kind" value="AFTER_PHOTO" />
              <button className="btn-ghost px-3 py-1.5 text-sm" type="submit">+ After photo</button>
            </form>
          </div>
          {funded && job.status !== "COMPLETED" && (
            <form action={requestCompletionAction} className="mt-3 flex gap-2">
              <input type="hidden" name="jobId" value={job.id} />
              <input name="code" required className="input" placeholder="Completion code from the customer" aria-label="Completion code" />
              <button className="btn-action whitespace-nowrap" type="submit">Request completion</button>
            </form>
          )}
          {user && canSeeAddress(user, job) && (
            <p className="mt-3 text-sm text-slate-600">Exact address is visible to you now that the deposit is funded — see your dashboard job page for details.</p>
          )}
        </section>
      )}

      {isWorker && user?.role === "PRO" && (
        <section className="card p-5">
          <h2 className="font-bold text-slate-900">You&rsquo;re the accepted pro on this job</h2>
          <Link href={`/dashboard/pro/jobs/${job.id}`} className="btn-action mt-3 inline-block">Open your job workspace →</Link>
        </section>
      )}

      {user && canChat(user, job) && (
        <Chat job={job} viewerId={user.id} funded={funded} back={`/jobs/${job.id}`} />
      )}
      {isOwner && (
        <p className="text-sm text-slate-500">
          <Link href={`/dashboard/customer/jobs/${job.id}`} className="font-semibold text-trust">Open the dashboard view</Link> for escrow, scheduling and reviews.
        </p>
      )}
    </div>
  );
}
