import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db, findUser } from "@/lib/store";
import { getSessionUser } from "@/lib/session";
import { categoryLabel, config, talentCategoryOptions } from "@/lib/config";
import { parseScope, scopeLabel, SEARCH_SCOPES } from "@/lib/utils";
import { searchTalent, type TalentSort } from "@/lib/phase-d";
import { isVertical, VERTICAL_META, visibleTalentProfiles, type Vertical } from "@/lib/verticals";
import { AvailabilityBadge, Empty, Stars } from "@/components/ui";

export const metadata: Metadata = {
  title: `Find local talent in ${config.metro}`,
  description: "Browse Localent talent profiles — software developers, data analysts, engineers, tradespeople and local helpers in Gainesville and beyond.",
};

const SORT_OPTIONS: { value: TalentSort; label: string }[] = [
  { value: "rating", label: "Highest rated" },
  { value: "completed", label: "Most jobs done" },
  { value: "newest", label: "Newest" },
];

export default async function TalentSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; group?: string; vertical?: string; scope?: string; minYears?: string; availability?: string; sort?: string }>;
}) {
  const sp = await searchParams;
  // Freshness gate: this page is public (no session), so unlike every other
  // read path it never passed through getSessionUser()'s ensureReady() —
  // a warm serverless instance served its pre-save snapshot for ~2 minutes
  // after a talent saved a new custom role (observed live: "Prompt
  // Engineer" searched 0 results at 0 and 1 min, 1 result at 2 min).
  // Re-hydrate past the TTL before trusting db() — the same pattern the
  // jobs pages got in ea0c6f6. For the in-memory adapter this is a no-op.
  await adapter.ensureReady();
  const store = db();
  const viewer = await getSessionUser();
  const q = (sp.q ?? "").trim();
  const category = (sp.category ?? "").trim();
  // Phase E: /talent is the Tech home; ?vertical= switches verticals
  // (freelance/local talent). Legacy ?group= maps onto it.
  const group = (sp.group ?? "").trim();
  const vertical: Vertical = isVertical(sp.vertical)
    ? sp.vertical
    : group === "freelance"
      ? "freelance"
      : group === "home" || group === "general"
        ? "local"
        : "tech";
  const scope = parseScope(sp.scope);
  const minYears = Math.max(0, Number(sp.minYears ?? 0) || 0);
  // Phase D: the employer search defaults to AVAILABLE talent only.
  // "all" shows ENGAGED / NOT_LOOKING profiles too.
  const availability = sp.availability === "all" ? "all" : "available";
  const sort: TalentSort = sp.sort === "completed" || sp.sort === "newest" ? sp.sort : "rating";
  // Normalize so "AI Engineer", "ai-engineer" and "ai engineer" all match —
  // free-text skills, headline and custom categories are searched this way.
  // The store passed in is the GATED slice: test-account profiles never
  // reach a public search.
  const gatedStore = { ...store, talentProfiles: visibleTalentProfiles(store, viewer) };
  const results = searchTalent(gatedStore, { q, category, vertical, scope, minYears, availability, sort });

  const hasFilters = Boolean(q || category || scope !== "gainesville" || minYears || availability === "all" || sort !== "rating");
  const verticalLink = (v: Vertical, label: string) => (
    <Link
      key={v}
      href={v === "tech" ? "/talent" : `/talent?vertical=${v}`}
      aria-current={vertical === v ? "page" : undefined}
      className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold ${vertical === v ? "bg-trust text-white" : "border border-slate-300 bg-white text-slate-600 hover:border-trust hover:text-trust"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Find {VERTICAL_META[vertical].shortLabel === "Tech" ? "tech talent" : VERTICAL_META[vertical].shortLabel === "Freelance" ? "freelancers" : "local talent"}</h1>
        <p className="mt-1 text-slate-500">
          {vertical === "tech" && (
            <>Software developers, data analysts, engineers and AI talent in {config.metro} — and further afield when you widen the search. Search shows available talent by default.</>
          )}
          {vertical === "freelance" && (
            <>Founding freelancers — designers, product and project people, QA and DevOps — joining Localent Freelance in early access. Search shows available talent by default.</>
          )}
          {vertical === "local" && (
            <>Tradespeople and local helpers in {config.metro} — and further afield when you widen the search. Search shows available talent by default.</>
          )}
        </p>
      </section>

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Browse by vertical">
        {verticalLink("tech", "Tech talent")}
        {verticalLink("freelance", "Freelancers")}
        {verticalLink("local", "Local talent")}
      </nav>

      <form method="GET" action="/talent" className="card flex flex-col gap-3 p-4 lg:flex-row lg:items-end lg:flex-wrap">
        {vertical !== "tech" && <input type="hidden" name="vertical" value={vertical} />}
        <div className="flex-1">
          <label className="label" htmlFor="talent-q">Skills or keyword</label>
          <input
            id="talent-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search by name, skill or keyword…"
            className="input"
          />
        </div>
        <div className="lg:w-56">
          <label className="label" htmlFor="talent-category">Category</label>
          <select id="talent-category" name="category" defaultValue={category} className="input">
            <option value="">All categories</option>
            {talentCategoryOptions(gatedStore.talentProfiles, vertical).map((c) => (
              <option key={c.slug} value={c.slug}>{c.label}</option>
            ))}
          </select>
        </div>
        <div className="lg:w-48">
          <label className="label" htmlFor="talent-scope">Where</label>
          <select id="talent-scope" name="scope" defaultValue={scope} className="input">
            {SEARCH_SCOPES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <div className="lg:w-36">
          <label className="label" htmlFor="talent-min-years">Min. experience</label>
          <select id="talent-min-years" name="minYears" defaultValue={minYears ? String(minYears) : ""} className="input">
            <option value="">Any</option>
            <option value="1">1+ years</option>
            <option value="3">3+ years</option>
            <option value="5">5+ years</option>
            <option value="10">10+ years</option>
          </select>
        </div>
        <div className="lg:w-44">
          <label className="label" htmlFor="talent-availability">Availability</label>
          <select id="talent-availability" name="availability" defaultValue={availability} className="input">
            <option value="available">Available only</option>
            <option value="all">Show all</option>
          </select>
        </div>
        <div className="lg:w-44">
          <label className="label" htmlFor="talent-sort">Sort by</label>
          <select id="talent-sort" name="sort" defaultValue={sort} className="input">
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-action">Search</button>
        {hasFilters && (
          <Link href={vertical === "tech" ? "/talent" : `/talent?vertical=${vertical}`} className="btn-ghost">Clear</Link>
        )}
      </form>

      <p className="text-sm text-slate-500" aria-live="polite">
        {results.length} talent profile{results.length === 1 ? "" : "s"} found in {VERTICAL_META[vertical].label}
        {category ? ` in ${categoryLabel(category)}` : ""}
        {q ? ` matching “${q}”` : ""}
        {minYears ? ` · ${minYears}+ years` : ""}
        {availability === "all" ? " · all availability" : " · available now"}
        {` · ${scopeLabel(scope)}`}
      </p>

      {results.length === 0 ? (
        <Empty
          title="No talent matches that search"
          body="Try a broader keyword, a different category, or widen the search area — new profiles join every week."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {results.map(({ profile: p, user, rating, completedJobs }) => (
            <Link key={p.id} href={`/talent/${p.id}?v=${vertical}`} className="card group p-5 transition hover:border-trust">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-bold text-slate-900">{user?.name ?? "Localent talent"}</h2>
                <AvailabilityBadge availability={p.availability} />
              </div>
              {p.headline && <p className="mt-1 text-sm font-medium text-slate-700">{p.headline}</p>}
              <p className="mt-2 text-sm text-slate-500">
                <Stars value={rating.avg} count={rating.count} />
                {completedJobs > 0 && <span> · {completedJobs} job{completedJobs === 1 ? "" : "s"} done</span>}
              </p>
              {p.bio && <p className="mt-2 line-clamp-2 text-sm text-slate-500">{p.bio}</p>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {p.categories.map((c) => (
                  <span key={c} className="rounded-full bg-trust-soft px-2.5 py-0.5 text-xs font-semibold text-trust">
                    {categoryLabel(c)}
                  </span>
                ))}
                {p.skillsArray.slice(0, 6).map((skill) => (
                  <span key={skill} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {skill}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-sm text-slate-500">
                {p.locationLabel} · {p.yearsExperience} yr{p.yearsExperience === 1 ? "" : "s"} experience · Serves {p.serviceRadiusMiles} mi radius
                {p.resumeFileName ? " · Resume on file" : ""}
              </p>
              <span className="mt-3 inline-block text-sm font-semibold text-trust group-hover:underline">
                View profile →
              </span>
            </Link>
          ))}
        </div>
      )}

      <section className="rounded-3xl bg-trust px-6 py-8 text-center text-white">
        <h2 className="text-xl font-extrabold tracking-tight">Are you local talent?</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-white/85">
          Create your free profile — headline, skills and resume — and be found by employers and customers
          across Gainesville and North Central Florida.
        </p>
        <Link href="/register/talent" className="btn-action mt-4">Create a talent profile</Link>
      </section>
    </div>
  );
}
