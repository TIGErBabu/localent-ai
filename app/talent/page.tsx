import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db, findUser } from "@/lib/store";
import { categoryLabel, config, talentCategoryOptions } from "@/lib/config";
import { matchesScope, normalizeSearchText, parseScope, scopeLabel, SEARCH_SCOPES } from "@/lib/utils";
import { Empty } from "@/components/ui";

export const metadata: Metadata = {
  title: `Find local talent in ${config.metro}`,
  description: "Browse Localent talent profiles — software developers, data analysts, engineers, tradespeople and local helpers in Gainesville and beyond.",
};

export default async function TalentSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; scope?: string }>;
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
  const q = (sp.q ?? "").trim();
  const category = (sp.category ?? "").trim();
  const scope = parseScope(sp.scope);
  // Normalize so "AI Engineer", "ai-engineer" and "ai engineer" all match —
  // free-text skills, headline and custom categories are searched this way.
  const needle = normalizeSearchText(q);

  const results = db().talentProfiles.filter((p) => {
    if (category && !p.categories.includes(category)) return false;
    if (!matchesScope(p.locationLat, p.locationLng, p.locationLabel, scope)) return false;
    if (!needle) return true;
    const user = findUser(p.userId);
    const haystack = normalizeSearchText(
      [
        user?.name ?? "",
        p.headline ?? "",
        p.bio ?? "",
        p.locationLabel,
        ...p.skillsArray,
        ...p.categories,
        ...p.categories.map((c) => categoryLabel(c)),
      ].join(" "),
    );
    return haystack.includes(needle);
  });

  const sorted = [...results].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Find local talent</h1>
        <p className="mt-1 text-slate-500">
          Software developers, data analysts, engineers, tradespeople and local helpers in {config.metro} —
          and further afield when you widen the search.
        </p>
      </section>

      <form method="GET" action="/talent" className="card flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <div className="flex-1">
          <label className="label" htmlFor="talent-q">Search</label>
          <input
            id="talent-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search by name, skill or keyword…"
            className="input"
          />
        </div>
        <div className="lg:w-60">
          <label className="label" htmlFor="talent-category">Category</label>
          <select id="talent-category" name="category" defaultValue={category} className="input">
            <option value="">All categories</option>
            {talentCategoryOptions(db().talentProfiles).map((c) => (
              <option key={c.slug} value={c.slug}>{c.label}</option>
            ))}
          </select>
        </div>
        <div className="lg:w-56">
          <label className="label" htmlFor="talent-scope">Where</label>
          <select id="talent-scope" name="scope" defaultValue={scope} className="input">
            {SEARCH_SCOPES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-action">Search</button>
        {(q || category || scope !== "gainesville") && (
          <Link href="/talent" className="btn-ghost">Clear</Link>
        )}
      </form>

      <p className="text-sm text-slate-500" aria-live="polite">
        {sorted.length} talent profile{sorted.length === 1 ? "" : "s"} found
        {category ? ` in ${categoryLabel(category)}` : ""}
        {q ? ` matching “${q}”` : ""} · {scopeLabel(scope)}
      </p>

      {sorted.length === 0 ? (
        <Empty
          title="No talent matches that search"
          body="Try a broader keyword, a different category, or widen the search area — new profiles join every week."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sorted.map((p) => {
            const user = findUser(p.userId);
            return (
              <Link key={p.id} href={`/talent/${p.id}`} className="card group p-5 transition hover:border-trust">
                <h2 className="font-bold text-slate-900">{user?.name ?? "Localent talent"}</h2>
                {p.headline && <p className="mt-1 text-sm font-medium text-slate-700">{p.headline}</p>}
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
            );
          })}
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
