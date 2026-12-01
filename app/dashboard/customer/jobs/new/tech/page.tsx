import { requireRole } from "@/lib/session";
import { postJobAction } from "@/app/actions";
import { CustomerNav } from "@/components/DashNav";
import { POST_FORM_CONFIGS } from "@/lib/phase-f";
import { adapter, db } from "@/lib/store";
import { roleTypeaheadOptions } from "@/lib/config";
import { searchJobsInVertical, visibleTalentProfiles } from "@/lib/verticals";

// Phase F: the Tech job form — one of three separate posting pages. A
// job is a hire, not escrowed work, so this form has a SALARY range
// (annual min/max) instead of a budget, and NO contract terms, NO risk
// level, NO gig language. Role is a typeahead over the tech roles
// (label in, category slug out — resolved server-side); location is free
// text plus a work mode, so a role can be remote or anywhere in the USA.
export default async function NewJobPostPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const viewer = await requireRole("CUSTOMER");
  const sp = await searchParams;
  const cfg = POST_FORM_CONFIGS.tech;
  // Fixes round: the role typeahead suggests the 15 built-in tech roles
  // AND the custom roles real talent actually has (same source as the
  // browse typeahead) — an employer can now post the role a talent typed.
  await adapter.ensureReady();
  const store = db();
  const customRoleOptions = roleTypeaheadOptions(
    searchJobsInVertical(store, "tech", { scope: "usa" }),
    visibleTalentProfiles(store, viewer),
    "tech",
  ).filter((s) => s.source === "talent" && !cfg.categories.some((c) => c.slug === s.slug));
  return (
    <div className="mx-auto max-w-2xl">
      <CustomerNav active="new" />
      <h1 className="text-2xl font-extrabold text-slate-900">Post a job</h1>
      <p className="mt-1 text-sm text-slate-500">{cfg.intro} Posting in Tech Jobs.</p>
      {sp.error === "invalid" && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That job didn&apos;t check out — check the salary range and role and try again.</p>
      )}
      <form action={postJobAction} className="card mt-6 space-y-4 p-6">
        <input type="hidden" name="type" value="JOB" />
        <div><label className="label" htmlFor="title">{cfg.titleLabel}</label><input id="title" name="title" required className="input" placeholder={cfg.titlePlaceholder} /></div>
        <div>
          <label className="label" htmlFor="category">Role</label>
          <input id="category" name="category" required className="input" list="tech-role-suggestions" placeholder="e.g. Software Developer" autoComplete="off" />
          <datalist id="tech-role-suggestions">
            {cfg.categories.map((c) => <option key={c.slug} value={c.label} />)}
            {customRoleOptions.map((s) => <option key={s.slug} value={s.label} />)}
          </datalist>
          <p className="mt-1 text-xs text-slate-500">Start typing a role — suggestions are the tech roles on Localent, plus roles real talent already has. The role you pick is what talent search matches on — you can also type a role nobody has listed yet.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="employmentType">Employment type</label>
            <select id="employmentType" name="employmentType" className="input" defaultValue="FULL_TIME">
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
            </select></div>
          <div><label className="label" htmlFor="workMode">Work mode</label>
            <select id="workMode" name="workMode" className="input" defaultValue="HYBRID">
              <option value="REMOTE">Remote</option>
              <option value="ONSITE">On-site</option>
              <option value="HYBRID">Hybrid</option>
            </select></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="salaryMin">Salary min ($ / year)</label><input id="salaryMin" name="salaryMin" type="number" min="1" required className="input" placeholder="80000" /></div>
          <div><label className="label" htmlFor="salaryMax">Salary max ($ / year)</label><input id="salaryMax" name="salaryMax" type="number" min="1" required className="input" placeholder="120000" /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="locationLabel">Location</label><input id="locationLabel" name="locationLabel" className="input" placeholder="e.g. Remote, or Austin, TX" /></div>
          <div><label className="label" htmlFor="minExperienceYears">Minimum experience (years)</label><input id="minExperienceYears" name="minExperienceYears" type="number" min="0" max="60" className="input" placeholder="3" /></div>
        </div>
        <div><label className="label" htmlFor="skills">Required skills (comma-separated)</label><input id="skills" name="skills" className="input" placeholder="e.g. React, TypeScript, PostgreSQL" /></div>
        <div><label className="label" htmlFor="description">{cfg.descriptionLabel}</label><textarea id="description" name="description" required rows={4} className="input" placeholder={cfg.descriptionPlaceholder} /></div>
        <p className="text-xs text-slate-500">Talent applies with their profile and resume. When you accept someone, they are hired — salary is agreed with them directly and paid off-platform. There is no escrow and no pay page on a hire.</p>
        <button type="submit" className="btn-action w-full">{cfg.submitLabel}</button>
      </form>
    </div>
  );
}
