import Link from "next/link";
import { requireRole } from "@/lib/session";
import { applicationsForTalent, contractsForUser, db, findJob, invitationsForTalent, talentProfileByUserId, proRating } from "@/lib/store";
import { computeLadderState, TRUST_LADDER_CAP_CENTS, TRUST_LADDER_JOBS_REQUIRED, TRUST_LADDER_MIN_AVG_RATING } from "@/lib/phase-c";
import { categoryLabel } from "@/lib/config";
import { config } from "@/lib/config";
import { money } from "@/lib/utils";
import { TalentNav } from "@/components/DashNav";
import { AvailabilityBadge, ContractBox, Empty, JobTypeBadge, StatusPill, Stars } from "@/components/ui";
import { connectPayoutsAction, respondInvitationAction } from "@/app/actions";

export default async function TalentDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; connected?: string }>;
}) {
  const user = await requireRole("TALENT");
  const sp = await searchParams;
  const p = talentProfileByUserId(user.id);
  const acct = db().proPayoutAccounts.find((a) => a.userId === user.id);
  const unread = db().notifications.filter((x) => x.userId === user.id && !x.read);
  const myApplications = applicationsForTalent(user.id);
  // Phase D: pending invites to apply, and contracts where I'm the worker.
  const myInvites = invitationsForTalent(user.id).filter((i) => i.status === "PENDING");
  const myContracts = contractsForUser(user.id).filter((c) => c.workerId === user.id);
  // Phase C: gigs this talent took — ACCEPTED bids on GIG posts.
  const myGigs = db().bids
    .filter((b) => b.proId === user.id && b.status === "ACCEPTED")
    .map((b) => ({ bid: b, job: findJob(b.jobId) }))
    .filter((x): x is { bid: typeof x.bid; job: NonNullable<typeof x.job> } => !!x.job && x.job.type === "GIG")
    .sort((a, b) => b.job.createdAt.localeCompare(a.job.createdAt));
  const ladder = computeLadderState(db(), user.id);
  const rating = proRating(user.id);

  return (
    <div className="mx-auto max-w-3xl">
      <TalentNav active="overview" />
      <h1 className="text-2xl font-extrabold text-slate-900">Welcome, {user.name.split(" ")[0]}</h1>
      <p className="mt-1 text-sm text-slate-500">
        Your talent profile is live in the Localent directory. Browse open jobs and contracts, apply
        with your profile and resume, and track every application here.
      </p>

      {unread.length > 0 && (
        <section className="card mt-5 p-5">
          <h2 className="font-bold text-slate-900">Notifications ({unread.length} unread)</h2>
          <ul className="mt-2 space-y-2 text-sm text-slate-600">
            {unread.slice(0, 5).map((n) => (
              <li key={n.id} className="rounded-lg bg-slate-50 px-3 py-2">{n.text}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Phase D — invites to apply. Accepting creates a normal
          application; declining closes the invite and notifies the employer. */}
      {myInvites.length > 0 && (
        <section className="card mt-5 p-6">
          <h2 className="font-bold text-slate-900">Invites to apply ({myInvites.length})</h2>
          {sp.invite === "error" && (
            <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">That invite couldn&apos;t be answered — it may have been withdrawn or the post closed.</p>
          )}
          <ul className="mt-3 space-y-4">
            {myInvites.map((inv) => {
              const job = findJob(inv.jobId);
              if (!job) return null;
              return (
                <li key={inv.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link href={`/jobs/${job.id}`} className="font-semibold text-slate-900 hover:text-trust">{job.title}</Link>
                    <span className="flex gap-1.5"><JobTypeBadge type={job.type} /><StatusPill status={job.status} /></span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {/* Phase F fix: an invite to a JOB post carries a salary range, not a budget. */}
                    {categoryLabel(job.category)} · {job.type === "JOB" ? <>Salary {money(job.budgetMinCents)}–{money(job.budgetMaxCents)} / year</> : <>Budget {money(job.budgetMinCents)}–{money(job.budgetMaxCents)}</>}
                    {job.type === "CONTRACT" && job.contractTerms?.durationWeeks ? ` · ${job.contractTerms.durationWeeks} weeks` : ""}
                  </p>
                  <div className="mt-3 flex flex-col gap-3">
                    <form action={respondInvitationAction} className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3 sm:flex-row sm:items-end">
                      <input type="hidden" name="invitationId" value={inv.id} />
                      <input type="hidden" name="decision" value="ACCEPTED" />
                      <div className="flex-1">
                        <label className="label" htmlFor={`inv-amount-${inv.id}`}>Proposed amount ($) — optional</label>
                        <input id={`inv-amount-${inv.id}`} name="proposedDollars" type="number" min="1" step="0.01" className="input" placeholder="Leave blank to discuss pay" />
                      </div>
                      <div className="flex-1">
                        <label className="label" htmlFor={`inv-note-${inv.id}`}>Cover note — optional</label>
                        <input id={`inv-note-${inv.id}`} name="coverNote" className="input" placeholder="A line about why you're a fit" />
                      </div>
                      <button type="submit" className="btn-action whitespace-nowrap">Accept &amp; apply</button>
                    </form>
                    <form action={respondInvitationAction}>
                      <input type="hidden" name="invitationId" value={inv.id} />
                      <input type="hidden" name="decision" value="DECLINED" />
                      <button type="submit" className="btn-ghost text-sm">Decline</button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Phase D — my contracts. */}
      {myContracts.length > 0 && (
        <section className="mt-5 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">My contracts ({myContracts.length})</h2>
          {myContracts.map((c) => (
            <ContractBox key={c.id} contract={c} showEnd={c.status === "ACTIVE"} />
          ))}
        </section>
      )}

      {!p ? (
        <div className="mt-5">
          <Empty title="No talent profile yet" body="Your account was created without a profile — contact support and we will set it up." />
        </div>
      ) : (
        <section className="card mt-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">{user.name}</h2>
              {p.headline && <p className="mt-0.5 text-sm font-medium text-slate-700">{p.headline}</p>}
              <p className="mt-1 text-sm text-slate-500">
                {p.locationLabel} · {p.yearsExperience} yr{p.yearsExperience === 1 ? "" : "s"} experience
              </p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <AvailabilityBadge availability={p.availability} />
              <Link href={`/talent/${p.id}`} className="btn-ghost text-sm">View public profile</Link>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {p.availability === "AVAILABLE"
              ? "You show up in employer searches by default."
              : p.availability === "ENGAGED"
                ? "You are hidden from default employer searches while Engaged — change it on your profile page when you're free again."
                : "You are hidden from employer searches while Not looking — change it on your profile page when you want work again."}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {p.categories.map((c) => (
              <span key={c} className="rounded-full bg-trust-soft px-2.5 py-0.5 text-xs font-semibold text-trust">
                {categoryLabel(c)}
              </span>
            ))}
            {p.skillsArray.map((skill) => (
              <span key={skill} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {skill}
              </span>
            ))}
          </div>
          <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm">
            <span className="font-bold text-slate-900">Resume: </span>
            {p.resumeFileName ? (
              <span className="text-slate-600">
                {p.resumeFileName} on file
                {p.resumeUploadedAt && ` · uploaded ${new Date(p.resumeUploadedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`}
              </span>
            ) : (
              <span className="text-slate-500">No resume yet — upload one from your profile page.</span>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/dashboard/talent/profile" className="btn-trust text-sm">Edit profile & resume</Link>
            <Link href="/talent" className="btn-ghost text-sm">Browse other talent</Link>
          </div>
        </section>
      )}

      <section className="card mt-4 p-6">
        <h2 className="font-bold text-slate-900">Payouts</h2>
        {sp.connected && (
          <p className="mt-2 rounded-xl bg-trust-soft px-3 py-2 text-sm font-semibold text-trust">
            Payouts connected{config.demoMode ? " (demo)" : ""}. Escrow releases from your jobs and contracts can now reach your bank account.
          </p>
        )}
        {acct ? (
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Account</dt><dd className="font-semibold">{acct.stripeAccountId}</dd></div>
            <div><dt className="text-slate-500">Onboarding</dt><dd className="font-semibold">{acct.onboardingStatus}</dd></div>
            <div><dt className="text-slate-500">Payouts</dt><dd className="font-semibold">{acct.payoutsEnabled ? "Enabled" : "Not enabled yet"}</dd></div>
          </dl>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No payout account yet — connect one so escrow releases from your jobs and contracts can reach your bank.</p>
        )}
        {(!acct || !acct.payoutsEnabled) && (
          <form action={connectPayoutsAction} className="mt-4"><button className="btn-action" type="submit">Connect payouts with Stripe{config.demoMode ? " (demo)" : ""}</button></form>
        )}
        <p className="mt-2 text-sm text-slate-500">
          Powered by Stripe Connect. {config.demoMode ? "Demo mode simulates onboarding and transfers — no real bank account is touched." : "Onboarding and payouts run through Stripe — escrow releases go straight to your bank account."}
        </p>
      </section>

      <section className="card mt-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="font-bold text-slate-900">My gigs ({myGigs.length})</h2>
          <Link href="/jobs?type=GIG" className="btn-trust text-sm">Browse open gigs</Link>
        </div>
        <p className="mt-2 text-sm text-slate-500">
          <strong className="text-slate-800">Trust ladder:</strong>{" "}
          {ladder.lifted ? (
            <>Cap lifted — {ladder.completedJobs} completed jobs, {ladder.avgRating.toFixed(1)}★ average, no open disputes. No limit on takes.</>
          ) : (
            <>New open takers are capped at {money(TRUST_LADDER_CAP_CENTS)} per gig until {TRUST_LADDER_JOBS_REQUIRED} completed jobs with an average rating of {TRUST_LADDER_MIN_AVG_RATING.toFixed(1)} or higher and no open disputes. You have {ladder.completedJobs} completed job{ladder.completedJobs === 1 ? "" : "s"}{rating.count > 0 ? ` and a ${rating.avg.toFixed(1)}★ average from ${rating.count} review${rating.count === 1 ? "" : "s"}` : " and no reviews yet"}{ladder.hasOpenDispute ? " — an open dispute is also blocking the lift" : ""}.</>
          )}
        </p>
        {myGigs.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No gigs taken yet — simple, low-risk gigs marked “Open to anyone” can be taken in one click at the budget midpoint.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {myGigs.map(({ bid, job }) => (
              <li key={bid.id} className="rounded-xl bg-slate-50 px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link href={`/jobs/${job.id}`} className="font-semibold text-slate-900 hover:text-trust">{job.title}</Link>
                  <span className="flex gap-1.5"><JobTypeBadge type={job.type} /><StatusPill status={job.status} /></span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  Took it for <span className="font-bold text-slate-800">{money(bid.totalAmountCents)}</span>
                  {` · You receive ${money(bid.netPayoutCents)} after commission`}
                  {job.status === "COMPLETED" ? " · Done — ask the customer for a review if they haven't left one" : ""}
                </p>
                <p className="mt-1 text-sm"><Stars value={rating.avg} count={rating.count} /></p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card mt-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="font-bold text-slate-900">My applications ({myApplications.length})</h2>
          <Link href="/jobs" className="btn-trust text-sm">Browse open jobs</Link>
        </div>
        {myApplications.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No applications yet — employers post jobs and contracts every week. Your resume goes with each application automatically.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {myApplications.map((a) => {
              const job = findJob(a.jobId);
              if (!job) return null;
              return (
                <li key={a.id} className="rounded-xl bg-slate-50 px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link href={`/jobs/${job.id}`} className="font-semibold text-slate-900 hover:text-trust">{job.title}</Link>
                    <span className="flex gap-1.5"><JobTypeBadge type={job.type} /><StatusPill status={job.status} /></span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    Application: <span className="font-bold text-slate-800">{a.status}</span>
                    {a.proposedAmountCents !== null ? ` · Proposed ${money(a.proposedAmountCents)}` : " · Pay to discuss"}
                    {/* Phase F fix: an application to a JOB post carries a salary range, not a budget. */}
                    {job.type === "JOB" ? ` · Salary ${money(job.budgetMinCents)}–${money(job.budgetMaxCents)} / year` : ` · Budget ${money(job.budgetMinCents)}–${money(job.budgetMaxCents)}`}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-500">“{a.coverNote}”</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card mt-4 p-6">
        <h2 className="font-bold text-slate-900">What&apos;s next</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600">
          <li>• <strong className="text-slate-800">Phase B — job posts &amp; applications (live):</strong> employers post jobs and you apply with your profile and resume.</li>
          <li>• <strong className="text-slate-800">Phase C — open gigs (live):</strong> take low-risk local tasks in one click, with escrow protecting every payment and the trust ladder lifting your cap as you earn reviews.</li>
          <li>• <strong className="text-slate-800">Phase D — contracts &amp; talent search (live):</strong> employers search the full talent database by skill and location, invite you to apply, and contract work runs on the same escrow — set your availability on your profile page.</li>
        </ul>
      </section>
    </div>
  );
}
