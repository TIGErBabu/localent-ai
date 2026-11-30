import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { adapter, db, findUser, talentProfileById } from "@/lib/store";
import { getSessionUser } from "@/lib/session";
import { categoryLabel } from "@/lib/config";
import { sendInvitationAction } from "@/app/actions";
import { AvailabilityBadge, Stars } from "@/components/ui";
import { proRating } from "@/lib/store";
import { isTestUserId } from "@/lib/verticals";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // Same freshness gate as the page body (see below): metadata reads the
  // profile before any session exists, so it must re-hydrate first.
  await adapter.ensureReady();
  const p = talentProfileById(id);
  // Phase E scrub: a test-account profile never leaks a name into metadata.
  if (!p || isTestUserId(db(), p.userId)) return { title: "Talent profile" };
  const user = findUser(p.userId);
  return { title: user ? `${user.name} — Localent talent` : "Talent profile" };
}

export default async function TalentProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ invite?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  // Freshness gate FIRST: hydrate() replaces the cache wholesale, so a
  // profile object grabbed before ensureReady() stays stale even after the
  // refresh. The old order read talentProfileById() here and only then
  // called getSessionUser() (which gates) — a just-edited profile rendered
  // stale categories, and a just-created one could 404 on a stale instance.
  await adapter.ensureReady();
  const p = talentProfileById(id);
  if (!p) notFound();
  const user = findUser(p.userId);
  const me = await getSessionUser();
  // Phase E scrub: a test-account profile is invisible to the public — the
  // owner and admins still see it.
  if (isTestUserId(db(), p.userId) && !(me && (me.role === "ADMIN" || me.id === p.userId))) {
    notFound();
  }
  const canSeeResume = !!me && (me.id === p.userId || me.role === "ADMIN");
  const rating = proRating(p.userId);
  // Phase D: an employer (CUSTOMER) with an OPEN JOB/CONTRACT post can
  // invite this talent to apply. One invite per job+talent.
  const openPosts = me?.role === "CUSTOMER"
    ? db().jobPosts.filter((j) => j.customerId === me.id && j.status === "OPEN" && (j.type === "JOB" || j.type === "CONTRACT"))
    : [];
  const invitedJobIds = new Set(
    db().talentInvitations.filter((i) => i.talentId === p.userId).map((i) => i.jobId),
  );
  const invitablePosts = openPosts.filter((j) => !invitedJobIds.has(j.id));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="card p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Localent talent</p>
          <AvailabilityBadge availability={p.availability} />
        </div>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">{user?.name ?? "Localent talent"}</h1>
        {p.headline && <p className="mt-1 text-lg font-medium text-slate-700">{p.headline}</p>}
        <p className="mt-2 text-sm text-slate-500"><Stars value={rating.avg} count={rating.count} /></p>
        {p.bio && <p className="mt-4 text-slate-600">{p.bio}</p>}

        <div className="mt-5 flex flex-wrap gap-1.5">
          {p.categories.map((c) => (
            <span key={c} className="rounded-full bg-trust-soft px-3 py-1 text-xs font-semibold text-trust">
              {categoryLabel(c)}
            </span>
          ))}
        </div>

        <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-slate-500">Based in</dt>
            <dd className="font-semibold text-slate-800">{p.locationLabel}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Experience</dt>
            <dd className="font-semibold text-slate-800">
              {p.yearsExperience} year{p.yearsExperience === 1 ? "" : "s"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Serves</dt>
            <dd className="font-semibold text-slate-800">{p.serviceRadiusMiles} mi radius</dd>
          </div>
        </dl>

        {p.skillsArray.length > 0 && (
          <div className="mt-5">
            <h2 className="font-bold text-slate-900">Skills</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {p.skillsArray.map((skill) => (
                <span key={skill} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
                  {skill}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 rounded-2xl bg-slate-50 p-4">
          <h2 className="font-bold text-slate-900">Resume</h2>
          {p.resumeFileName ? (
            canSeeResume ? (
              <p className="mt-1 text-sm text-slate-600">
                <a href={`/api/talent/resume?userId=${p.userId}`} className="font-semibold text-trust hover:underline">
                  Download {p.resumeFileName}
                </a>
                {p.resumeUploadedAt && (
                  <span className="text-slate-500"> · uploaded {new Date(p.resumeUploadedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                )}
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-500">
                Resume on file — visible only to the talent and Localent admins until job applications open.
              </p>
            )
          ) : (
            <p className="mt-1 text-sm text-slate-500">No resume uploaded yet.</p>
          )}
        </div>
      </section>

      {/* Phase D — invite to apply. Only for employers with an open
          JOB/CONTRACT post they haven't already invited this talent to. */}
      {me?.role === "CUSTOMER" && me.id !== p.userId && (
        <section className="card p-6">
          <h2 className="text-lg font-bold text-slate-900">Invite to apply</h2>
          {sp.invite === "sent" && (
            <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">Invite sent — the talent will see it on their dashboard.</p>
          )}
          {sp.invite === "error" && (
            <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">That invite could not be sent — check the post is still open and you haven&apos;t already invited this talent to it.</p>
          )}
          {invitablePosts.length > 0 ? (
            <form action={sendInvitationAction} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
              <input type="hidden" name="talentId" value={p.userId} />
              <input type="hidden" name="talentProfileId" value={p.id} />
              <div className="flex-1">
                <label className="label" htmlFor="invite-job">Invite to apply to</label>
                <select id="invite-job" name="jobId" className="input" defaultValue={invitablePosts[0].id}>
                  {invitablePosts.map((j) => (
                    <option key={j.id} value={j.id}>{j.title} ({j.type === "CONTRACT" ? "Contract" : "Job"})</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-action">Send invite</button>
            </form>
          ) : openPosts.length > 0 ? (
            <p className="mt-2 text-sm text-slate-500">You&apos;ve already invited {user?.name ?? "this talent"} to each of your open job and contract posts.</p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">
              You have no open job or contract posts to invite to yet —{" "}
              <Link href="/dashboard/customer/jobs/new" className="font-semibold text-trust hover:underline">post one</Link>{" "}
              and come back.
            </p>
          )}
          <p className="mt-2 text-xs text-slate-500">Accepting an invite creates a normal application — you still shortlist and accept as usual.</p>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        <Link href="/talent" className="btn-ghost">← Back to talent search</Link>
        {me?.id === p.userId && (
          <Link href="/dashboard/talent/profile" className="btn-trust">Edit my profile</Link>
        )}
      </div>

    </div>
  );
}
