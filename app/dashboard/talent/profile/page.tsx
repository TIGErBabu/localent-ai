import Link from "next/link";
import { requireRole } from "@/lib/session";
import { talentProfileByUserId } from "@/lib/store";
import { allCategoriesForVertical, categoryLabel, config, type Vertical } from "@/lib/config";
import { TalentNav } from "@/components/DashNav";
import { deleteResumeAction, updateTalentProfileAction, uploadResumeAction } from "@/app/actions";
import ChangePasswordForm from "@/components/ChangePasswordForm";

// Phase E: tag pickers grouped by vertical (same set as registration).
const GROUPS: { key: Vertical; label: string }[] = [
  { key: "tech", label: "Tech roles" },
  { key: "freelance", label: "Freelance — design, product & project" },
  { key: "local", label: "Local services & general work" },
];

const RESUME_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  saved: { ok: true, text: "Resume uploaded." },
  removed: { ok: true, text: "Resume removed." },
  invalid: { ok: false, text: "Resume must be a PDF, DOC or DOCX file, 5 MB or smaller." },
  empty: { ok: false, text: "Choose a file first." },
  failed: { ok: false, text: "Upload failed — your previous resume is still in place. Try again in a moment." },
};

export default async function TalentProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; resume?: string; pw?: string }>;
}) {
  const user = await requireRole("TALENT");
  const sp = await searchParams;
  const p = talentProfileByUserId(user.id);
  if (!p) return <div><TalentNav active="profile" /><p className="card p-5">No talent profile found for this account.</p></div>;
  const resumeMsg = sp.resume ? RESUME_MESSAGES[sp.resume] : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <TalentNav active="profile" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900">Talent profile</h1>
        <Link href={`/talent/${p.id}`} className="btn-ghost text-sm">View public profile</Link>
      </div>
      {sp.saved && <p className="mt-3 rounded-xl bg-trust-soft px-4 py-3 text-sm font-semibold text-trust">Profile saved.</p>}
      {resumeMsg && (
        <p className={`mt-3 rounded-xl px-4 py-3 text-sm font-semibold ${resumeMsg.ok ? "bg-trust-soft text-trust" : "bg-red-50 text-red-700"}`}>
          {resumeMsg.text}
        </p>
      )}

      <form action={updateTalentProfileAction} className="card mt-5 space-y-4 p-6">
        <div>
          <label className="label" htmlFor="headline">Headline</label>
          <input id="headline" name="headline" className="input" defaultValue={p.headline ?? ""} placeholder="e.g. Full-stack developer — React, Node & Postgres" />
        </div>
        <div>
          <label className="label" htmlFor="bio">About you</label>
          <textarea id="bio" name="bio" rows={4} className="input" defaultValue={p.bio ?? ""} />
        </div>
        <fieldset>
          <legend className="label">Categories</legend>
          <div className="space-y-3">
            {GROUPS.map((g) => (
              <div key={g.key}>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{g.label}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {allCategoriesForVertical(g.key).map((c) => (
                    <label key={c.slug} className="flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium">
                      <input type="checkbox" name="categories" value={c.slug} defaultChecked={p.categories.includes(c.slug)} className="h-4 w-4 accent-[#1E3A8A]" /> {c.label}
                      {c.status === "intake-only" && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">Early access</span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {(() => {
              const custom = p.categories.filter((c) => !config.categories.some((x) => x.slug === c));
              if (!custom.length) return null;
              return (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Your custom roles</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {custom.map((c) => (
                      <label key={c} className="flex items-center gap-2 rounded-full border border-trust bg-trust-soft px-3 py-1.5 text-sm font-medium text-trust">
                        <input type="checkbox" name="categories" value={c} defaultChecked className="h-4 w-4 accent-[#1E3A8A]" /> {categoryLabel(c)}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
          <div className="mt-3">
            <label className="label" htmlFor="custom-categories">Add your own role (comma-separated, up to 5)</label>
            <input id="custom-categories" name="customCategories" type="text" placeholder="e.g. AI Engineer, Production Engineer" className="input" />
            <p className="mt-1 text-xs text-slate-400">Custom roles are searchable right away — no approval needed.</p>
          </div>
        </fieldset>
        <div>
          <label className="label" htmlFor="skills">Skills (comma-separated)</label>
          <input id="skills" name="skills" className="input" defaultValue={p.skillsArray.join(", ")} placeholder="e.g. TypeScript, React, PostgreSQL" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="years">Years of experience</label>
            <input id="years" name="years" type="number" min="0" max="60" className="input" defaultValue={p.yearsExperience} />
          </div>
          <div>
            <label className="label" htmlFor="radius">Service radius (miles)</label>
            <select id="radius" name="radius" className="input" defaultValue={p.serviceRadiusMiles}>
              <option value={15}>15 miles</option>
              <option value={25}>25 miles</option>
              <option value={50}>50 miles</option>
            </select>
          </div>
        </div>
        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold text-slate-700">Availability</legend>
          <p className="mb-3 text-xs text-slate-500">Employer searches show Available talent by default. Set yourself Engaged while you&apos;re busy, or Not looking when you don&apos;t want work — you&apos;ll be hidden from default searches until you switch back.</p>
          <div className="space-y-2 text-sm text-slate-700">
            <label className="flex items-start gap-2">
              <input type="radio" name="availability" value="AVAILABLE" defaultChecked={p.availability === "AVAILABLE"} className="mt-1" />
              <span><strong className="text-slate-900">Available.</strong> Show up in employer searches.</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="availability" value="ENGAGED" defaultChecked={p.availability === "ENGAGED"} className="mt-1" />
              <span><strong className="text-slate-900">Engaged.</strong> Busy right now — hidden from default searches.</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="availability" value="NOT_LOOKING" defaultChecked={p.availability === "NOT_LOOKING"} className="mt-1" />
              <span><strong className="text-slate-900">Not looking.</strong> Not taking work — hidden from employer searches.</span>
            </label>
          </div>
        </fieldset>
        <p className="text-xs text-slate-400">Location: {p.locationLabel} — set at sign-up; contact support to move it.</p>
        <button className="btn-action" type="submit">Save profile</button>
      </form>

      <section className="card mt-4 p-6">
        <h2 className="font-bold text-slate-900">Resume</h2>
        {p.resumeFileName ? (
          <p className="mt-1 text-sm text-slate-600">
            Current file: <strong className="text-slate-800">{p.resumeFileName}</strong>
            {p.resumeUploadedAt && ` · uploaded ${new Date(p.resumeUploadedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`}
            {" · "}
            <a href={`/api/talent/resume?userId=${p.userId}`} className="font-semibold text-trust hover:underline">Download</a>
          </p>
        ) : (
          <p className="mt-1 text-sm text-slate-500">No resume on file yet.</p>
        )}
        <form action={uploadResumeAction} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end" encType="multipart/form-data">
          <div className="flex-1">
            <label className="label" htmlFor="resume">Upload a new resume (PDF, DOC or DOCX, max 5 MB)</label>
            <input id="resume" name="resume" type="file" accept=".pdf,.doc,.docx" required className="input" />
          </div>
          <button className="btn-trust" type="submit">Upload resume</button>
        </form>
        {p.resumeFileName && (
          <form action={deleteResumeAction} className="mt-3">
            <button className="btn-ghost text-sm" type="submit">Remove resume</button>
          </form>
        )}
        <p className="mt-2 text-xs text-slate-400">
          Resumes are stored privately and are visible only to you and Localent admins until job
          applications open. {config.demoMode ? "Demo mode records uploads as placeholders." : "Files are stored in private Supabase storage."}
        </p>
      </section>

      <ChangePasswordForm back="/dashboard/talent/profile" pw={sp.pw} />
    </div>
  );
}
