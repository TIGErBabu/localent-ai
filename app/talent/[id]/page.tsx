import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { adapter, db, findUser, talentProfileById } from "@/lib/store";
import { getSessionUser } from "@/lib/session";
import { categoryLabel } from "@/lib/config";
import { Empty } from "@/components/ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  // Same freshness gate as the page body (see below): metadata reads the
  // profile before any session exists, so it must re-hydrate first.
  await adapter.ensureReady();
  const p = talentProfileById(id);
  const user = p ? findUser(p.userId) : undefined;
  return { title: user ? `${user.name} — Localent talent` : "Talent profile" };
}

export default async function TalentProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
  const canSeeResume = !!me && (me.id === p.userId || me.role === "ADMIN");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="card p-6 md:p-8">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Localent talent</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">{user?.name ?? "Localent talent"}</h1>
        {p.headline && <p className="mt-1 text-lg font-medium text-slate-700">{p.headline}</p>}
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

      <div className="flex flex-wrap gap-3">
        <Link href="/talent" className="btn-ghost">← Back to talent search</Link>
        {me?.id === p.userId && (
          <Link href="/dashboard/talent/profile" className="btn-trust">Edit my profile</Link>
        )}
      </div>

      {db().talentProfiles.length <= 1 && (
        <Empty
          title="Job applications open soon"
          body="Employers will be able to post jobs and invite talent to apply in the next phase. For now, profiles and resumes are the foundation."
        />
      )}
    </div>
  );
}
