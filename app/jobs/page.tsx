import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db } from "@/lib/store";
import { getSessionUser } from "@/lib/session";
import { categoryLabel, config, roleTypeaheadOptions } from "@/lib/config";
import { parseScope, scopeLabel, SEARCH_SCOPES } from "@/lib/utils";
import { money } from "@/lib/utils";
import { Empty, JobTypeBadge, RiskBadge, StatusPill } from "@/components/ui";
import RoleTypeahead from "@/components/RoleTypeahead";
import { JOB_TYPES } from "@/lib/phase-b";
import { searchJobsInVertical, VERTICAL_META, verticalForJobType, visibleTalentProfiles, type Vertical } from "@/lib/verticals";
import { postFormRouteForType } from "@/lib/phase-f";
import type { JobType } from "@/lib/types";

export const metadata: Metadata = {
  title: `Browse jobs in ${config.metro}`,
  description: "Open gigs, contracts and jobs on Localent — one-off home tasks for verified pros, contract work, and employment-style posts talent can apply to.",
};

// Phase E: /jobs is vertical-scoped. The ?type= param picks the vertical
// (GIG → Local, CONTRACT → Freelance, JOB → Tech); with no type it renders
// the Local home view. A search in one vertical never returns another
// vertical's posts — enforced in lib/verticals.ts searchJobsInVertical.
// Legacy ?group=tech|home|general still maps onto a type.
const TYPE_TABS: { type: JobType; label: string; vertical: Vertical }[] = [
  { type: "GIG", label: "Gigs · Local", vertical: "local" },
  { type: "CONTRACT", label: "Contracts · Freelance", vertical: "freelance" },
  { type: "JOB", label: "Jobs · Tech", vertical: "tech" },
];

export default async function JobsBrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; category?: string; group?: string; scope?: string }>;
}) {
  const sp = await searchParams;
  // Public page, no session — gate freshness like /talent (see that page).
  await adapter.ensureReady();
  const store = db();
  const viewer = await getSessionUser();
  const q = (sp.q ?? "").trim();
  const group = (sp.group ?? "").trim();
  const type: JobType = (JOB_TYPES as string[]).includes(sp.type ?? "")
    ? (sp.type as JobType)
    : group === "tech"
      ? "JOB"
      : group === "freelance"
        ? "CONTRACT"
        : "GIG";
  const vertical = verticalForJobType(type);
  const category = (sp.category ?? "").trim();
  // Phase F: Tech search defaults to All of USA (direct posts + external
  // listings are nationwide); Local and Freelance stay Gainesville-first.
  const defaultScope = vertical === "tech" ? "usa" : "gainesville";
  const scope = sp.scope ? parseScope(sp.scope) : defaultScope;

  const sorted = searchJobsInVertical(store, vertical, { q, category, scope, viewer });
  const meta = VERTICAL_META[vertical];
  // Fixes round: the category filter is a typeahead, not a dropdown.
  // Suggestions come from ALL open posts in the vertical (scope-free, so
  // the count is the vertical's open jobs) + the viewer's visible talent
  // profiles — roles with nothing behind them are never suggested.
  const roleOptions = roleTypeaheadOptions(
    searchJobsInVertical(store, vertical, { scope: "usa", viewer }),
    visibleTalentProfiles(store, viewer),
    vertical,
  );

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Browse {meta.shortLabel === "Local" ? "gigs" : meta.shortLabel === "Freelance" ? "contracts" : "jobs"}</h1>
        <p className="mt-1 text-slate-500">
          {vertical === "local" &&
            "Gigs go to verified pros — and simple, low-risk gigs are open to anyone to take in one click. Every post runs on the same milestone escrow, so pay is protected either way."}
          {vertical === "freelance" &&
            "Multi-week contracts — pros bid, talent applies, and a real contract is signed on acceptance, escrowed 30/70 like any other post."}
          {vertical === "tech" &&
            "Employment-style posts — talent applies with a resume on file. Employers search by skill and invite the people they like. A hire is agreed directly — no escrow on a salary. External vacancies redirect to the company's own opening."}
        </p>
      </section>

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Browse by type">
        {TYPE_TABS.map((t) => (
          <Link
            key={t.type}
            href={`/jobs?type=${t.type}`}
            aria-current={type === t.type ? "page" : undefined}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${type === t.type ? "bg-trust text-white" : "border border-slate-300 bg-white text-slate-600 hover:border-trust hover:text-trust"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <form method="GET" action="/jobs" className="card flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <input type="hidden" name="type" value={type} />
        <div className="flex-1">
          <label className="label" htmlFor="jobs-q">Search</label>
          <input
            id="jobs-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search by title or keyword…"
            className="input"
          />
        </div>
        <div className="lg:w-60">
          <label className="label" htmlFor="jobs-category">Category</label>
          <RoleTypeahead
            id="jobs-category"
            name="category"
            defaultSlug={category}
            defaultLabel={category ? categoryLabel(category) : ""}
            suggestions={roleOptions}
            placeholder="All categories — type to filter"
          />
        </div>
        <div className="lg:w-56">
          <label className="label" htmlFor="jobs-scope">Where</label>
          <select id="jobs-scope" name="scope" defaultValue={scope} className="input">
            {SEARCH_SCOPES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-action">Search</button>
        {(q || category || scope !== defaultScope) && (
          <Link href={`/jobs?type=${type}`} className="btn-ghost">Clear</Link>
        )}
      </form>

      <p className="text-sm text-slate-500" aria-live="polite">
        {sorted.length} open post{sorted.length === 1 ? "" : "s"} in {meta.label}
        {category ? ` in ${categoryLabel(category)}` : ""}
        {q ? ` matching “${q}”` : ""} · {scopeLabel(scope)}
      </p>

      {sorted.length === 0 ? (
        <Empty
          title="No open posts match that search"
          body="Try a broader keyword, a different category, or widen the search area."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sorted.map((j) => (
            <Link key={j.id} href={`/jobs/${j.id}?v=${vertical}`} className="card group p-5 transition hover:border-trust">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold text-slate-900">{j.title}</p>
                <span className="flex shrink-0 gap-1.5"><JobTypeBadge type={j.type} />{j.type === "GIG" && <RiskBadge riskLevel={j.riskLevel} />}{j.isExternal && <span className="inline-flex rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-bold text-violet-800">External</span>}<StatusPill status={j.status} /></span>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-slate-500">{j.description}</p>
              <p className="mt-3 text-sm text-slate-600">
                {j.isExternal && j.externalCompany ? `${j.externalCompany} · ` : ""}{categoryLabel(j.category)} · {j.locationLabel}
                <br />{j.type === "JOB" ? <>Salary {money(j.budgetMinCents)}{j.budgetMinCents !== j.budgetMaxCents ? `–${money(j.budgetMaxCents)}` : ""} / yr</> : <>Budget {money(j.budgetMinCents)}{j.budgetMinCents !== j.budgetMaxCents ? `–${money(j.budgetMaxCents)}` : ""}</>}
                {j.type === "JOB" && !j.isExternal && " · Talent applies with resume"}
                {j.isExternal && " · External vacancy — Apply on company site"}
                {j.type === "CONTRACT" && " · Pros bid, talent applies — contract on acceptance"}
                {j.type === "GIG" && j.riskLevel === "SIMPLE" && " · Open to anyone — take it in one click"}
                {j.type === "GIG" && j.riskLevel === "LICENSED" && " · Verified pros bid"}
              </p>
              <span className="mt-3 inline-block text-sm font-semibold text-trust group-hover:underline">
                View post →
              </span>
            </Link>
          ))}
        </div>
      )}

      <section className="rounded-3xl bg-trust px-6 py-8 text-center text-white">
        <h2 className="text-xl font-extrabold tracking-tight">Hiring or need something done?</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-white/85">
          Post a gig, a contract or a job — matched pros and talent are alerted instantly{type === "JOB" ? ", and a hire is agreed directly with the person you choose" : ", and milestone escrow holds the money until the work is confirmed done"}.
        </p>
        <Link href={postFormRouteForType(type)} className="btn-action mt-4">Post a {type === "GIG" ? "gig" : type === "CONTRACT" ? "contract" : "job"}</Link>
      </section>
    </div>
  );
}
