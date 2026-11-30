import Link from "next/link";
import { requireRole } from "@/lib/session";
import { applicationsForTalent, db, findJob, talentProfileByUserId, proRating } from "@/lib/store";
import { computeLadderState, TRUST_LADDER_CAP_CENTS, TRUST_LADDER_JOBS_REQUIRED, TRUST_LADDER_MIN_AVG_RATING } from "@/lib/phase-c";
import { categoryLabel } from "@/lib/config";
import { money } from "@/lib/utils";
import { TalentNav } from "@/components/DashNav";
import { Empty, JobTypeBadge, StatusPill, Stars } from "@/components/ui";

export default async function TalentDashboardPage() {
  const user = await requireRole("TALENT");
  const p = talentProfileByUserId(user.id);
  const unread = db().notifications.filter((x) => x.userId === user.id && !x.read);
  const myApplications = applicationsForTalent(user.id);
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
            <Link href={`/talent/${p.id}`} className="btn-ghost text-sm">View public profile</Link>
          </div>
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
                    {` · Budget ${money(job.budgetMinCents)}–${money(job.budgetMaxCents)}`}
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
          <li>• <strong className="text-slate-800">Phase D — contracts &amp; talent search:</strong> employers search the full talent database by skill and location.</li>
        </ul>
      </section>
    </div>
  );
}
