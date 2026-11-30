import Link from "next/link";
import type { Metadata } from "next";
import { db, findUser, proRating } from "@/lib/store";
import { getSessionUser } from "@/lib/session";
import { submitDirectoryClaimAction } from "@/app/actions";
import { categoryLabel, config, liveCategories } from "@/lib/config";
import { matchesScope, parseScope, scopeLabel, SEARCH_SCOPES } from "@/lib/utils";
import { publicProRating, visibleCompanyProfiles, visibleDirectoryListings, visiblePendingClaimListingIds } from "@/lib/verticals";
import { Empty, Stars, TierBadge } from "@/components/ui";

export const metadata: Metadata = {
  title: `Find a pro in ${config.metro}`,
  description: "Browse verified local pros on Localent — plumbing, electrical and handyman services with escrow-protected payments.",
};

export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; scope?: string; claim?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const category = (sp.category ?? "").trim();
  const scope = parseScope(sp.scope);
  const needle = q.toLowerCase();
  const me = await getSessionUser();
  const store = db();

  // Phase E: public surface — test-account pros never appear here (admins
  // and owners still see their own rows). Ratings are the public numbers.
  const ratingFor = (userId: string) =>
    me && (me.role === "ADMIN" || me.id === userId) ? proRating(userId) : publicProRating(store, userId);
  const results = visibleCompanyProfiles(store, me).filter((p) => {
    if (category && !p.skillsArray.includes(category)) return false;
    if (!matchesScope(p.locationLat, p.locationLng, p.locationLabel, scope)) return false;
    if (!needle) return true;
    const haystack = [
      p.businessName,
      p.bio ?? "",
      p.locationLabel,
      ...p.skillsArray,
      ...p.skillsArray.map((s) => categoryLabel(s)),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });

  const sorted = [...results]
    .map((profile) => ({ profile, rating: ratingFor(profile.userId) }))
    .sort((a, b) => b.rating.avg - a.rating.avg || b.rating.count - a.rating.count);

  // Phase A directory: public business listings (NOT member accounts).
  // A listing becomes a member only when its owner claims it and completes
  // pro registration + verification. Listings themselves are real public
  // businesses — a test claim on one never hides the business; only the
  // "claim pending" badge is gated to non-test claims.
  const listings = visibleDirectoryListings(store, me).filter((l) => {
    if (category && l.category !== category) return false;
    if (!matchesScope(l.locationLat, l.locationLng, l.city, scope)) return false;
    if (!needle) return true;
    const haystack = [l.businessName, l.area ?? "", l.address ?? "", l.city, categoryLabel(l.category)]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
  const sortedListings = [...listings].sort((a, b) =>
    a.claimed === b.claimed ? a.businessName.localeCompare(b.businessName) : a.claimed ? 1 : -1,
  );
  const myPendingClaims = new Set(
    me ? db().directoryClaims.filter((c) => c.userId === me.id && c.status === "PENDING").map((c) => c.listingId) : [],
  );
  // Public "claim pending" badge: only non-test claims (or the viewer's own).
  const publicPendingClaims = visiblePendingClaimListingIds(store, me);

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Find a pro in {config.metro}</h1>
        <p className="mt-1 text-slate-500">
          Every pro below takes Localent escrow payments — your money is held until the work is confirmed done.
        </p>
      </section>

      <form method="GET" action="/directory" className="card flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <div className="flex-1">
          <label className="label" htmlFor="dir-q">Search</label>
          <input
            id="dir-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search by business, service or keyword…"
            className="input"
          />
        </div>
        <div className="lg:w-52">
          <label className="label" htmlFor="dir-category">Category</label>
          <select id="dir-category" name="category" defaultValue={category} className="input">
            <option value="">All categories</option>
            {liveCategories("local").map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="lg:w-52">
          <label className="label" htmlFor="dir-scope">Where</label>
          <select id="dir-scope" name="scope" defaultValue={scope} className="input">
            {SEARCH_SCOPES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-action">Search</button>
        {(q || category || scope !== "gainesville") && (
          <Link href="/directory" className="btn-ghost">Clear</Link>
        )}
      </form>

      {sp.claim === "submitted" && (
        <p className="rounded-xl bg-trust-soft px-4 py-3 text-sm font-semibold text-trust" role="status">
          Claim submitted — our team reviews it and will confirm by notification.
        </p>
      )}
      {sp.claim === "already" && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800" role="status">
          You already have a claim pending for that business.
        </p>
      )}

      <p className="text-sm text-slate-500" aria-live="polite">
        {sorted.length} pro{sorted.length === 1 ? "" : "s"} on Localent
        {category ? ` in ${categoryLabel(category)}` : ""}
        {q ? ` matching “${q}”` : ""} · {scopeLabel(scope)}
      </p>

      {sorted.length === 0 ? (
        <Empty
          title="No pros match that search"
          body="Try a broader keyword or a different category — or post your job and Localent will alert matching pros as they join."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sorted.map(({ profile, rating }) => (
            <Link key={profile.id} href={`/pros/${profile.slug}`} className="card group p-5 transition hover:border-trust">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold text-slate-900">{profile.businessName}</h2>
                <TierBadge tier={profile.verificationTier} />
              </div>
              <div className="mt-2">
                <Stars value={rating.avg} count={rating.count} />
              </div>
              {profile.bio && <p className="mt-2 line-clamp-2 text-sm text-slate-500">{profile.bio}</p>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {profile.skillsArray.map((skill) => (
                  <span key={skill} className="rounded-full bg-trust-soft px-2.5 py-0.5 text-xs font-semibold text-trust">
                    {categoryLabel(skill)}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-sm text-slate-500">
                {profile.locationLabel} · Responds in ~{profile.responseTimeHours}h · {profile.yearsInBusiness} yrs in business ·
                Serves {profile.serviceRadiusMiles} mi radius
              </p>
              <span className="mt-3 inline-block text-sm font-semibold text-trust group-hover:underline">
                View storefront →
              </span>
            </Link>
          ))}
        </div>
      )}

      <section>
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900">Gainesville business directory</h2>
        <p className="mt-1 text-sm text-slate-500">
          Local businesses listed from public listings — not Localent members yet. Own one of these
          businesses? Claim it to turn it into a verified Localent storefront.
        </p>
        {sortedListings.length === 0 ? (
          <div className="mt-4">
            <Empty
              title="No directory listings match that search"
              body="Try a broader keyword or widen the search area."
            />
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {sortedListings.map((l) => (
              <article key={l.id} className="card p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-slate-900">{l.businessName}</h3>
                  <span className="rounded-full bg-trust-soft px-2.5 py-0.5 text-xs font-semibold text-trust">
                    {categoryLabel(l.category)}
                  </span>
                  {l.claimed ? (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">Claimed on Localent</span>
                  ) : publicPendingClaims.has(l.id) ? (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">Claim pending review</span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-500">Directory listing</span>
                  )}
                </div>
                <p className="mt-2 text-sm text-slate-500">
                  {[l.area, l.address, `${l.city}, ${l.state}`].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-2 flex flex-wrap gap-3 text-sm">
                  {l.phone && <a href={`tel:${l.phone.replace(/[^0-9+]/g, "")}`} className="font-semibold text-trust hover:underline">{l.phone}</a>}
                  {l.website && (
                    <a href={l.website} target="_blank" rel="noreferrer" className="font-semibold text-trust hover:underline">
                      Website ↗
                    </a>
                  )}
                </div>
                {!l.claimed && !publicPendingClaims.has(l.id) && !myPendingClaims.has(l.id) && (
                  me ? (
                    <form action={submitDirectoryClaimAction} className="mt-3 flex gap-2">
                      <input type="hidden" name="listingId" value={l.id} />
                      <input name="note" className="input flex-1" placeholder="Optional: how should we verify you? (e.g. owner, office manager)" aria-label="Claim note" />
                      <button type="submit" className="btn-trust whitespace-nowrap text-sm">Claim this business</button>
                    </form>
                  ) : (
                    <p className="mt-3 text-sm text-slate-500">
                      Own this business?{" "}
                      <Link href="/login" className="font-semibold text-trust hover:underline">Log in</Link>
                      {" "}to claim it.
                    </p>
                  )
                )}
              </article>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">
          Directory entries come from public business listings. No reviews or job history are shown for
          them — those only exist for businesses that join Localent and complete verification.
        </p>
      </section>

      <section className="rounded-3xl bg-trust px-6 py-8 text-center text-white">
        <h2 className="text-xl font-extrabold tracking-tight">Can&apos;t find the right fit?</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-white/85">
          Post your job and Localent matches it to nearby pros with the right skills automatically.
        </p>
        <Link href="/register/customer" className="btn-action mt-4">Post a job</Link>
      </section>
    </div>
  );
}
