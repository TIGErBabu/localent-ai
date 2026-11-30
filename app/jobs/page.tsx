import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db } from "@/lib/store";
import { categoryLabel, config, talentCategoryOptions } from "@/lib/config";
import { matchesScope, normalizeSearchText, parseScope, scopeLabel, SEARCH_SCOPES } from "@/lib/utils";
import { money } from "@/lib/utils";
import { Empty, JobTypeBadge, RiskBadge, StatusPill } from "@/components/ui";
import { JOB_TYPES } from "@/lib/phase-b";
import { groupCategorySlugs } from "@/lib/phase-d";
import type { JobType } from "@/lib/types";

export const metadata: Metadata = {
  title: `Browse jobs in ${config.metro}`,
  description: "Open gigs, contracts and jobs on Localent — one-off home tasks for verified pros, contract work, and employment-style posts talent can apply to.",
};

export default async function JobsBrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; category?: string; group?: string; scope?: string }>;
}) {
  const sp = await searchParams;
  // Public page, no session — gate freshness like /talent (see that page).
  await adapter.ensureReady();
  const q = (sp.q ?? "").trim();
  const type = (JOB_TYPES as string[]).includes(sp.type ?? "") ? (sp.type as JobType) : "";
  const category = (sp.category ?? "").trim();
  // Phase D: group view — "Software & tech" surfaces tech-category posts.
  const group = (sp.group ?? "").trim();
  const groupSlugs = group ? new Set(groupCategorySlugs(group)) : null;
  const scope = parseScope(sp.scope);
  const needle = normalizeSearchText(q);

  const results = db().jobPosts.filter((j) => {
    if (j.status !== "OPEN") return false;
    if (type && j.type !== type) return false;
    if (category && j.category !== category) return false;
    if (groupSlugs && !groupSlugs.has(j.category)) return false;
    if (!matchesScope(j.locationLat, j.locationLng, j.locationLabel, scope)) return false;
    if (!needle) return true;
    const haystack = normalizeSearchText(
      [j.title, j.description, j.locationLabel, j.category, categoryLabel(j.category)].join(" "),
    );
    return haystack.includes(needle);
  });
  const sorted = [...results].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Browse jobs</h1>
        <p className="mt-1 text-slate-500">
          Gigs go to verified pros — and simple, low-risk gigs are open to anyone to take in one click.
          Contracts go to pros and talent, and employment-style jobs to talent — every post runs on the
          same milestone escrow, so pay is protected either way.
        </p>
      </section>

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Browse by group">
        {[
          ["", "All posts"],
          ["tech", "Software & tech"],
          ["home", "Home services"],
          ["general", "General work"],
        ].map(([g, label]) => (
          <Link
            key={g || "all"}
            href={g ? `/jobs?group=${g}` : "/jobs"}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${group === g ? "bg-trust text-white" : "border border-slate-300 bg-white text-slate-600 hover:border-trust hover:text-trust"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <form method="GET" action="/jobs" className="card flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        {group && <input type="hidden" name="group" value={group} />}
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
        <div className="lg:w-44">
          <label className="label" htmlFor="jobs-type">Type</label>
          <select id="jobs-type" name="type" defaultValue={type} className="input">
            <option value="">All types</option>
            <option value="GIG">Gig</option>
            <option value="CONTRACT">Contract</option>
            <option value="JOB">Job</option>
          </select>
        </div>
        <div className="lg:w-60">
          <label className="label" htmlFor="jobs-category">Category</label>
          <select id="jobs-category" name="category" defaultValue={category} className="input">
            <option value="">All categories</option>
            {talentCategoryOptions(db().talentProfiles).map((c) => (
              <option key={c.slug} value={c.slug}>{c.label}</option>
            ))}
          </select>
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
        {(q || type || category || group || scope !== "gainesville") && (
          <Link href="/jobs" className="btn-ghost">Clear</Link>
        )}
      </form>

      <p className="text-sm text-slate-500" aria-live="polite">
        {sorted.length} open post{sorted.length === 1 ? "" : "s"}
        {group === "tech" ? " in Software & tech" : ""}
        {type ? ` · ${type === "GIG" ? "Gig" : type === "CONTRACT" ? "Contract" : "Job"}` : ""}
        {category ? ` in ${categoryLabel(category)}` : ""}
        {q ? ` matching “${q}”` : ""} · {scopeLabel(scope)}
      </p>

      {sorted.length === 0 ? (
        <Empty
          title="No open posts match that search"
          body="Try a broader keyword, a different type or category, or widen the search area."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sorted.map((j) => (
            <Link key={j.id} href={`/jobs/${j.id}`} className="card group p-5 transition hover:border-trust">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold text-slate-900">{j.title}</p>
                <span className="flex shrink-0 gap-1.5"><JobTypeBadge type={j.type} />{j.type === "GIG" && <RiskBadge riskLevel={j.riskLevel} />}<StatusPill status={j.status} /></span>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-slate-500">{j.description}</p>
              <p className="mt-3 text-sm text-slate-600">
                {categoryLabel(j.category)} · {j.locationLabel}
                <br />Budget {money(j.budgetMinCents)}{j.budgetMinCents !== j.budgetMaxCents ? `–${money(j.budgetMaxCents)}` : ""}
                {j.type === "JOB" && " · Talent applies with resume"}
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
          Post a gig, a contract or a job — matched pros and talent are alerted instantly, and
          milestone escrow holds the money until the work is confirmed done.
        </p>
        <Link href="/dashboard/customer/jobs/new" className="btn-action mt-4">Post a job</Link>
      </section>
    </div>
  );
}
