import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { adapter, db, findJob, findUser, acceptedBid, applicationsForJob, applicationForJobTalent, bidsForJob, milestonesForJob, talentProfileByUserId, milestone1Funded, proRating, profileByUserId, contractForJobId } from "@/lib/store";
import { canApplyToJob, canBidOnJob } from "@/lib/phase-b";
import { budgetMidpointCents, takeEligibility } from "@/lib/phase-c";
import { canChat, canSeeAddress, isJobCustomer, isJobPro } from "@/lib/policy";
import { isTestUserId } from "@/lib/verticals";
import { categoryLabel } from "@/lib/config";
import { money, fmtDate, fmtDateTime } from "@/lib/utils";
import { Empty, ContractBox, JobTypeBadge, RiskBadge, Stars, StatusPill, TierBadge } from "@/components/ui";
import { EMPLOYMENT_TYPE_LABELS, RATE_TYPE_LABELS, WORK_MODE_LABELS } from "@/lib/types";
import { hireForJob } from "@/lib/phase-f";
import Chat from "@/components/Chat";
import { acceptApplicationAction, declineApplicationAction, shortlistApplicationAction, submitApplicationAction, takeGigAction, checkInAction, addEvidenceAction, requestCompletionAction } from "@/app/actions";

export default async function JobDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ applied?: string; apply?: string; error?: string; done?: string; taken?: string; take?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  // Public page: gate freshness explicitly (getSessionUser skips its gate
  // when there is no session cookie at all).
  await adapter.ensureReady();
  const user = await getSessionUser();
  const job = findJob(id);
  if (!job) notFound();
  // Phase E scrub: a test-account post is invisible to the public — the
  // poster, the accepted worker and admins still see it (owner views).
  if (isTestUserId(db(), job.customerId) && !(user && (user.role === "ADMIN" || isJobCustomer(user, job) || isJobPro(user, job)))) {
    notFound();
  }

  const isOwner = !!user && isJobCustomer(user, job);
  const isWorker = !!user && isJobPro(user, job);
  const bid = acceptedBid(job.id);
  const bids = bidsForJob(job.id);
  const apps = applicationsForJob(job.id);
  const myApp = user?.role === "TALENT" ? applicationForJobTalent(job.id, user.id) : undefined;
  const myProfile = user?.role === "TALENT" ? talentProfileByUserId(user.id) : undefined;
  const milestones = milestonesForJob(job.id);
  const funded = milestone1Funded(job.id);
  // On-site evidence for the accepted worker's section below.
  const evidence = db().jobEvidence.filter((e) => e.jobId === job.id);
  const hasBefore = evidence.some((e) => e.kind === "BEFORE_PHOTO");
  const hasAfter = evidence.some((e) => e.kind === "AFTER_PHOTO");
  const checkedIn = evidence.find((e) => e.kind === "CHECKIN");
  const canApply = canApplyToJob(job);
  const canBid = canBidOnJob(job);
  // Phase C: open-gig take eligibility for this viewer (talent only).
  // The server action re-checks this — the button state here is display only.
  const take = user?.role === "TALENT" ? takeEligibility(db(), job, user) : null;
  const takeLadder = take?.ladder ?? null;
  const takeAmount = job.type === "GIG" ? budgetMidpointCents(job) : 0;
  const workerUser = bid ? findUser(bid.proId) : undefined;
  const workerProfile = bid ? profileByUserId(bid.proId) : undefined;
  const workerRating = bid ? proRating(bid.proId) : { avg: 0, count: 0 };
  // Phase D: the contract (if this post was accepted as a CONTRACT) and
  // which applications came from an employer invite.
  const contract = contractForJobId(job.id);
  // Phase F: the hire (if this JOB post was accepted) — who, when, and
  // the salary range from the post. No bid, no milestones, no escrow.
  const hire = hireForJob(db(), job);
  const hiredTalentUser = hire ? findUser(hire.talentId) : undefined;
  const invitedTalentIds = new Set(
    db().talentInvitations.filter((i) => i.jobId === job.id && i.status === "ACCEPTED").map((i) => i.talentId),
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/jobs?type=${job.type}`} className="text-sm font-semibold text-trust">← All {job.type === "GIG" ? "gigs" : job.type === "CONTRACT" ? "contracts" : "jobs"}</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">{job.title}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {categoryLabel(job.category)} · {job.locationLabel} · Posted {fmtDate(job.createdAt)}
              {job.preferredDate ? ` · Preferred ${fmtDate(job.preferredDate)}` : ""}
            </p>
          </div>
          <span className="flex gap-1.5"><JobTypeBadge type={job.type} />{job.type === "GIG" && <RiskBadge riskLevel={job.riskLevel} />}<StatusPill status={job.status} /></span>
        </div>
      </div>

      {sp.applied === "1" && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Application sent — the employer can see your profile and resume. We&rsquo;ll notify you if you&rsquo;re shortlisted or accepted.</p>}
      {sp.apply === "already" && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">You&rsquo;ve already applied to this post — your application is below.</p>}
      {sp.apply === "error" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That application couldn&rsquo;t be sent. Check the form and try again.</p>}
      {job.type !== "JOB" && sp.error === "code" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That completion code didn&rsquo;t match. Ask the customer for the code again — it only releases escrow when it matches.</p>}
      {sp.error === "evidence" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Add a before photo and an after photo before requesting completion.</p>}
      {sp.error === "photo" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Choose a photo to upload (JPG, PNG or WebP, 5 MB max).</p>}
      {sp.error === "photofailed" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">The photo couldn&rsquo;t be saved — try again.</p>}
      {sp.done === "checkedin" && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Checked in on site — the customer has been notified.</p>}
      {sp.done === "photo" && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Photo added — it now counts toward completion.</p>}
      {sp.done === "requested" && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Completion requested — the customer confirms and the balance is released.</p>}
      {sp.taken === "1" && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">You took this gig at {money(takeAmount)}. The employer has been notified — they fund the deposit next, and you can check in on site once it&rsquo;s funded.</p>}
      {sp.take === "cap" && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">This gig pays more than your current new-taker cap ($150). Complete 3 jobs with an average rating of 4.0 or higher and the cap lifts — see your trust ladder on your dashboard.</p>}
      {sp.take === "licensed" && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">This gig is licensed work — verified pros only, so talent accounts can&rsquo;t take it.</p>}
      {sp.take === "closed" && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">This post is no longer open — someone already took it or it was closed.</p>}
      {sp.take === "error" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That take couldn&rsquo;t go through. Check the reason on this page and try again.</p>}

      <p className="card p-5 text-slate-700">{job.description}</p>

      {/* Phase F: a hire, recorded on the post — who, when, salary range. */}
      {hire && (
        <section className="card border-emerald-200 bg-emerald-50 p-5">
          <h2 className="font-bold text-emerald-900">Hired — {hiredTalentUser?.name ?? "talent"}</h2>
          <p className="mt-1 text-sm text-emerald-800">
            Hired on {fmtDate(hire.hiredAt)} · Salary range {money(hire.salaryMinCents)}–{money(hire.salaryMaxCents)} / year, agreed directly and paid off-platform.
            There is no escrow and no pay page on a hire.
          </p>
        </section>
      )}

      {/* Phase F: external vacancy — Apply leaves Localent for the
          company's own opening. No in-app application, no escrow, no
          milestones — ever. */}
      {job.isExternal && (
        <section className="card border-violet-200 bg-violet-50 p-5">
          <h2 className="font-bold text-violet-900">External vacancy{job.externalCompany ? ` — ${job.externalCompany}` : ""}</h2>
          <p className="mt-1 text-sm text-violet-800">
            This role is posted on the company&apos;s own site. Applying takes you there — Localent doesn&apos;t
            take an application, hold money, or track the hire.
            {job.externalSource ? ` Listed from: ${job.externalSource}.` : ""}
          </p>
          {job.externalApplyUrl && (
            <a href={job.externalApplyUrl} target="_blank" rel="noopener noreferrer" className="btn-action mt-3 inline-block">
              Apply on company site ↗
            </a>
          )}
        </section>
      )}

      <section className="card p-5">
        <h2 className="font-bold text-slate-900">{job.type === "JOB" ? "Salary & terms" : "Budget & terms"}</h2>
        <p className="mt-2 text-sm text-slate-600">
          {job.type === "JOB" ? (
            <>
              Salary {money(job.budgetMinCents)}{job.budgetMinCents !== job.budgetMaxCents ? `–${money(job.budgetMaxCents)}` : ""} / year
              {job.employmentType ? ` · ${EMPLOYMENT_TYPE_LABELS[job.employmentType]}` : ""}
              {job.workMode ? ` · ${WORK_MODE_LABELS[job.workMode]}` : ""}
              {job.minExperienceYears !== null ? ` · ${job.minExperienceYears}+ yr${job.minExperienceYears === 1 ? "" : "s"} experience` : ""}
              {job.skillsArray.length > 0 ? ` · Skills: ${job.skillsArray.join(", ")}` : ""}
              {" · "}Employment-style post — talent applies with their profile and resume.
              <br />A hire is agreed directly: salary is settled with the person hired and paid off-platform. No escrow, no milestones, no pay page on a hire.
            </>
          ) : (
            <>
              Budget {money(job.budgetMinCents)}{job.budgetMinCents !== job.budgetMaxCents ? `–${money(job.budgetMaxCents)}` : ""}
              {job.type === "CONTRACT" && " · Multi-week / retainer-style — pros bid and talent may apply."}
              {job.type === "GIG" && job.riskLevel === "SIMPLE" && " · One-off task — open to anyone, take it at the budget midpoint."}
              {job.type === "GIG" && job.riskLevel === "LICENSED" && " · One-off task — verified pros bid."}
              <br />Paid through milestone escrow: 30% deposit, then the balance on completion. Your money is only released when the work is confirmed done.
            </>
          )}
        </p>
        {/* Phase D: contract terms on the post, when the poster set them. */}
        {job.type === "CONTRACT" && job.contractTerms && (
          <p className="mt-2 text-sm text-slate-600">
            <span className="font-semibold text-slate-800">Contract terms:</span>{" "}
            {job.contractTerms.durationWeeks !== null && `${job.contractTerms.durationWeeks} weeks · `}
            {job.contractTerms.rateType && `${RATE_TYPE_LABELS[job.contractTerms.rateType]} · `}
            {job.contractTerms.rateAmountCents !== null && `${money(job.contractTerms.rateAmountCents)}${job.contractTerms.rateType === "MONTHLY" ? " / month" : ""} · `}
            {job.contractTerms.startDate && `starts ${job.contractTerms.startDate} · `}
            {job.contractTerms.renewal ? "renewal possible" : "no renewal"}
          </p>
        )}
        {/* Phase F fix: a JOB page must never present escrow milestone UI —
            the legacy pre-Phase-F JOBs keep their bid + milestones in the
            DB, but the page stops showing them as a hire's payment path. */}
        {job.type !== "JOB" && bid && (
          <p className="mt-2 text-sm text-slate-600">
            Accepted: {money(bid.totalAmountCents)} — worker receives {money(bid.netPayoutCents)} after the {bid.proCommissionRateBps / 100}% commission. Service fee: {money(bid.customerFeeCents)}.
            <br />Taken by <span className="font-semibold text-slate-800">{workerUser?.name ?? "Localent worker"}</span>{" "}
            {workerProfile ? <TierBadge tier={workerProfile.verificationTier} /> : <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">Community member</span>}{" "}
            <Stars value={workerRating.avg} count={workerRating.count} />
          </p>
        )}
        {job.type !== "JOB" && milestones.length > 0 && (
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

      {/* Phase D: the contract, once this post is accepted as a CONTRACT.
          Owner and worker only — it names the escrowed first-period value. */}
      {contract && (isOwner || isWorker) && (
        <ContractBox contract={contract} showEnd={contract.status === "ACTIVE"} />
      )}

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
                <label className="label" htmlFor="proposedDollars">{job.type === "JOB" ? "Expected salary ($ / year) — optional" : "Proposed amount ($) — optional"}</label>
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

      {/* ── Talent: take an open gig (pros use the bid section below) ──── */}
      {job.type === "GIG" && job.status === "OPEN" && !isOwner && !isWorker && user?.role !== "PRO" && (
        <section className="card p-5" id="take">
          <h2 className="font-bold text-slate-900">Take this gig</h2>
          {!user ? (
            <p className="mt-2 text-sm text-slate-600">
              {job.riskLevel === "SIMPLE" ? (
                <><Link href="/login" className="font-semibold text-trust">Log in</Link> as talent to take this gig in one click — or <Link href="/register/talent" className="font-semibold text-trust">create a free talent profile</Link> first.</>
              ) : (
                <>This gig is licensed work — <Link href="/login" className="font-semibold text-trust">log in</Link> as a verified pro to bid on it.</>
              )}
            </p>
          ) : user.role !== "TALENT" ? (
            <p className="mt-2 text-sm text-slate-600">
              {job.riskLevel === "SIMPLE"
                ? "This gig is open to anyone with a talent account. Pros can also bid on it from their leads page."
                : "This gig is licensed work — verified pros bid on it from their leads page."}
            </p>
          ) : job.riskLevel === "LICENSED" ? (
            <div className="mt-2">
              <p className="text-sm text-slate-600">This gig is licensed work — <strong className="text-slate-800">verified pros only</strong>. Talent accounts can&rsquo;t take it, but you can browse other open gigs.</p>
              <button className="btn-ghost mt-3 cursor-not-allowed opacity-50" type="button" disabled>Take this job — verified pros only</button>
            </div>
          ) : take?.ok ? (
            <div className="mt-2">
              <p className="text-sm text-slate-600">
                Open to anyone — taking it now books you at the budget midpoint of <strong className="text-slate-800">{money(takeAmount)}</strong>. The employer is notified and funds the 30% deposit next; escrow starts only then, and they can still cancel before funding.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your trust ladder: {take.ladder.completedJobs} completed job{take.ladder.completedJobs === 1 ? "" : "s"}
                {take.ladder.reviewCount > 0 ? ` · ${take.ladder.avgRating.toFixed(1)}★ from ${take.ladder.reviewCount} review${take.ladder.reviewCount === 1 ? "" : "s"}` : " · no reviews yet"}
                {take.ladder.capCents !== null ? ` · current cap ${money(take.ladder.capCents)} (lifts at 3 completed jobs, 4.0★+, no open disputes)` : " · cap lifted — no limit on takes"}.
              </p>
              <form action={takeGigAction} className="mt-3">
                <input type="hidden" name="jobId" value={job.id} />
                <button type="submit" className="btn-action">Take this job — {money(takeAmount)}</button>
              </form>
            </div>
          ) : (
            <div className="mt-2">
              <p className="text-sm text-slate-600">{take?.error ?? "You can’t take this gig right now."}</p>
              <p className="mt-1 text-xs text-slate-500">
                Your trust ladder: {takeLadder?.completedJobs ?? 0} completed job{(takeLadder?.completedJobs ?? 0) === 1 ? "" : "s"}
                {takeLadder?.reviewCount ? ` · ${takeLadder.avgRating.toFixed(1)}★ from ${takeLadder.reviewCount} review${takeLadder.reviewCount === 1 ? "" : "s"}` : " · no reviews yet"}
                {takeLadder && takeLadder.capCents !== null ? ` · current cap ${money(takeLadder.capCents)} (lifts at 3 completed jobs, 4.0★+, no open disputes)` : " · cap lifted — no limit on takes"}.
              </p>
              <button className="btn-ghost mt-3 cursor-not-allowed opacity-50" type="button" disabled title={take?.error}>Take this job — {money(takeAmount)}</button>
            </div>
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
                      {invitedTalentIds.has(a.talentId) && (
                        <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">Invited</span>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-slate-600">“{a.coverNote}”</p>
                    {a.proposedAmountCents !== null && <p className="mt-1 text-sm">{job.type === "JOB" ? "Expected salary: " : "Proposed amount: "}<span className="font-semibold">{money(a.proposedAmountCents)}{job.type === "JOB" ? " / year" : ""}</span></p>}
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
                          <button className="btn-action px-3 py-1.5 text-sm" type="submit">{job.type === "JOB" ? `Accept — hire ${talent?.name?.split(" ")[0] ?? "talent"}` : `Accept${a.proposedAmountCents === null ? " (budget midpoint)" : ` — ${money(a.proposedAmountCents)}`}`}</button>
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

      {/* ── Accepted talent: on-site work (escrowed gigs/contracts only — a
          hire has no check-in, photos or completion code; the salary is
          agreed directly). Phase F fix: gated off JOB posts entirely, so
          the legacy pre-Phase-F JOBs (accepted via a bid, milestones in
          the DB) never show escrow machinery to their talent either. ── */}
      {job.type !== "JOB" && isWorker && user?.role === "TALENT" && job.status !== "HIRED" && (
        <section className="card p-5">
          <h2 className="font-bold text-slate-900">Your work on this job</h2>
          <p className="mt-1 text-sm text-slate-500">You were accepted for this post. Check in on site, add before/after photos, then enter the customer&rsquo;s completion code to request release.</p>
          {checkedIn ? (
            <p className="mt-3 text-sm font-semibold text-trust">✓ Checked in on site {fmtDateTime(checkedIn.createdAt)}</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <form action={checkInAction}>
                <input type="hidden" name="jobId" value={job.id} />
                <button className="btn-action px-3 py-1.5 text-sm" type="submit">Check in on site</button>
              </form>
            </div>
          )}
          <div className="mt-3 space-y-3">
            <form action={addEvidenceAction} encType="multipart/form-data" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="jobId" value={job.id} />
              <input type="hidden" name="kind" value="BEFORE_PHOTO" />
              <div>
                <label className="label" htmlFor="beforePhoto">Before photo</label>
                <input id="beforePhoto" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required className="input" />
              </div>
              <button className="btn-ghost px-3 py-1.5 text-sm" type="submit">Upload before photo</button>
              {hasBefore && <span className="pb-1.5 text-sm font-semibold text-trust">✓ Before photo added</span>}
            </form>
            <form action={addEvidenceAction} encType="multipart/form-data" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="jobId" value={job.id} />
              <input type="hidden" name="kind" value="AFTER_PHOTO" />
              <div>
                <label className="label" htmlFor="afterPhoto">After photo</label>
                <input id="afterPhoto" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required className="input" />
              </div>
              <button className="btn-ghost px-3 py-1.5 text-sm" type="submit">Upload after photo</button>
              {hasAfter && <span className="pb-1.5 text-sm font-semibold text-trust">✓ After photo added</span>}
            </form>
          </div>
          <ul className="mt-3 space-y-1 text-sm text-slate-600">
            {evidence.map((e) => <li key={e.id}>{e.kind === "CHECKIN" ? "📍" : "📷"} {e.kind.replace(/_/g, " ")} — {fmtDateTime(e.createdAt)}</li>)}
            {evidence.length === 0 && <li>No check-ins or photos yet.</li>}
          </ul>
          {funded && job.status !== "COMPLETED" && (
            <form action={requestCompletionAction} className="mt-3 flex gap-2">
              <input type="hidden" name="jobId" value={job.id} />
              <input name="code" required className="input" placeholder="Completion code from the customer" aria-label="Completion code" />
              <button className="btn-action whitespace-nowrap" type="submit">Request completion</button>
            </form>
          )}
          {funded && job.status !== "COMPLETED" && (!hasBefore || !hasAfter) && (
            <p className="mt-2 text-xs text-slate-500">Completion needs a BEFORE and an AFTER photo first.</p>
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

      {/* ── Hired talent: no escrow machinery — salary and start are
          agreed directly with the employer (chat below is unmasked once
          hired, so contact details can be shared). ──────────── */}
      {isWorker && user?.role === "TALENT" && job.status === "HIRED" && (
        <section className="card border-emerald-200 bg-emerald-50 p-5">
          <h2 className="font-bold text-emerald-900">You were hired for this role</h2>
          <p className="mt-1 text-sm text-emerald-800">
            Salary range {money(job.budgetMinCents)}–{money(job.budgetMaxCents)} / year — agree the final
            number and start date with the employer in the chat below. There is no escrow, no
            completion code and no pay page on a hire.
          </p>
        </section>
      )}

      {user && canChat(user, job) && (
        // Phase F: a hire unmasks contact details like a funded deposit
        // does — the hire IS the trust event (identity known, application
        // accepted), and no deposit will ever fund on a HIRED job.
        <Chat job={job} viewerId={user.id} funded={funded || job.status === "HIRED"} back={`/jobs/${job.id}`} />
      )}
      {isOwner && (
        <p className="text-sm text-slate-500">
          <Link href={`/dashboard/customer/jobs/${job.id}`} className="font-semibold text-trust">Open the dashboard view</Link> {job.type === "JOB" ? "for the hire, applications and messages." : "for escrow, scheduling and reviews."}
        </p>
      )}
    </div>
  );
}
