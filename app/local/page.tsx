import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db } from "@/lib/store";
import { config, categoryLabel, roleTypeaheadOptions } from "@/lib/config";
import { VERTICAL_META, liveCategories, publicProRating, searchJobsInVertical, verticalCounts, visibleCompanyProfiles, visiblePackages, visibleTalentProfiles } from "@/lib/verticals";
import { money } from "@/lib/utils";
import PillSearch from "@/components/PillSearch";
import { CategoryIcon, Empty, Icon, JobTypeBadge, RiskBadge, Stars, TierBadge } from "@/components/ui";

export const metadata: Metadata = {
  title: `Local Services in ${config.metro} — verified pros, escrow-protected`,
  description: "Plumbing, electrical, handyman, moving and cleaning in Gainesville, FL — verified local pros, fixed-price packages, milestone escrow.",
};

export default async function LocalLandingPage() {
  await adapter.ensureReady();
  const store = db();
  const counts = verticalCounts(store, null);
  const cats = liveCategories("local");
  const gigs = searchJobsInVertical(store, "local", {}).slice(0, 4);
  // Fixes round: PillSearch typeahead suggestions — open gigs first
  // (with counts), then roles real visible talent has.
  const roleOptions = roleTypeaheadOptions(
    searchJobsInVertical(store, "local", { scope: "usa" }),
    visibleTalentProfiles(store, null),
    "local",
  );
  const featured = visibleCompanyProfiles(store, null)
    .map((profile) => ({ profile, rating: publicProRating(store, profile.userId) }))
    .sort((a, b) => b.rating.avg - a.rating.avg || b.rating.count - a.rating.count)
    .slice(0, 3);
  const pkgs = visiblePackages(store, null).filter((p) => p.active).slice(0, 3);

  return (
    <div className="space-y-14">
      {/* Hero + pill search */}
      <section className="overflow-hidden rounded-3xl bg-trust text-white">
        <div className="px-6 py-12 md:px-10 md:py-14">
          <p className="text-sm font-bold uppercase tracking-widest text-white/70">{VERTICAL_META.local.audience}</p>
          <h1 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Local pros, protected payments.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-white/85">
            Post a job, get bids from verified local pros, and pay safely through milestone
            escrow. Your money is only released when you confirm the work is done.
          </p>
          <div className="mt-8">
            <PillSearch vertical="local" roleOptions={roleOptions} />
          </div>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
            <span className="inline-flex items-center gap-1.5"><Icon name="shield" className="h-4 w-4" /> Escrow held until you confirm</span>
            <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-4 w-4" /> Verified Pros background-checked</span>
            <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4" /> No contact sharing before funding</span>
          </div>
        </div>
      </section>

      {/* Live categories */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">What do you need?</h2>
            <p className="mt-1 text-slate-500">Live in {config.metro} right now — real pros, real availability.</p>
          </div>
          <Link href="/directory" className="inline-flex items-center gap-1 text-sm font-semibold text-trust hover:underline">
            Browse all pros <Icon name="arrow" className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cats.map((c) => (
            <Link key={c.slug} href={`/services/${c.slug}`} className="card group p-5 transition hover:border-trust">
              <div className="flex items-start justify-between gap-3">
                <CategoryIcon icon={c.icon} />
                <span className="text-trust transition group-hover:translate-x-0.5" aria-hidden><Icon name="arrow" className="h-5 w-5" /></span>
              </div>
              <h3 className="mt-3 font-bold text-slate-900">{c.label}</h3>
              <p className="mt-1 text-sm text-slate-500">{c.blurb}</p>
            </Link>
          ))}
          <Link href="/packages" className="card group p-5 transition hover:border-trust">
            <div className="flex items-start justify-between gap-3">
              <CategoryIcon icon="spark" />
              <span className="text-trust transition group-hover:translate-x-0.5" aria-hidden><Icon name="arrow" className="h-5 w-5" /></span>
            </div>
            <h3 className="mt-3 font-bold text-slate-900">Fixed-price packages</h3>
            <p className="mt-1 text-sm text-slate-500">Simple, predictable jobs at one fixed price — book in one click, same escrow protection.</p>
          </Link>
        </div>
      </section>

      {/* Open gigs */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Open gigs near you</h2>
            <p className="mt-1 text-slate-500">{counts.local.openPosts} open gig{counts.local.openPosts === 1 ? "" : "s"} in {config.metro} — simple ones are open to anyone to take in one click.</p>
          </div>
          <Link href="/jobs?type=GIG" className="inline-flex items-center gap-1 text-sm font-semibold text-trust hover:underline">
            All gigs <Icon name="arrow" className="h-4 w-4" />
          </Link>
        </div>
        {gigs.length === 0 ? (
          <div className="mt-6"><Empty title="No open gigs right now" body="Post your job and Localent will alert matching pros as they join." /></div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {gigs.map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}?v=local`} className="card group p-5 transition hover:border-trust">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold text-slate-900">{j.title}</p>
                  <span className="flex shrink-0 gap-1.5"><JobTypeBadge type={j.type} /><RiskBadge riskLevel={j.riskLevel} /></span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-slate-500">{j.description}</p>
                <p className="mt-3 text-sm text-slate-600">
                  {categoryLabel(j.category)} · {j.locationLabel}
                  <br />Budget {money(j.budgetMinCents)}{j.budgetMinCents !== j.budgetMaxCents ? `–${money(j.budgetMaxCents)}` : ""}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-trust group-hover:underline">
                  View gig <Icon name="arrow" className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Featured pros + packages — the Featured block hides entirely when
          nothing is visible (no real pros yet), so the page never shows a
          heading over an empty gap. */}
      {featured.length > 0 && (
      <section>
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Featured pros in {config.metro}</h2>
        <p className="mt-1 text-slate-500">Top-rated local businesses on Localent right now.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {featured.map(({ profile, rating }) => (
            <div key={profile.id} className="card group p-5 transition hover:border-trust">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-slate-900">{profile.businessName}</h3>
                <TierBadge tier={profile.verificationTier} />
              </div>
              <div className="mt-2"><Stars value={rating.avg} count={rating.count} /></div>
              <p className="mt-2 line-clamp-3 text-sm text-slate-500">{profile.bio}</p>
              <p className="mt-3 text-sm text-slate-500">
                {profile.locationLabel} · Responds in ~{profile.responseTimeHours}h · {profile.yearsInBusiness} yrs in business
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Link href={`/pros/${profile.slug}`} className="inline-flex items-center gap-1 text-sm font-semibold text-trust group-hover:underline">
                  View storefront <Icon name="arrow" className="h-4 w-4" />
                </Link>
                {profile.website && (
                  <a href={profile.website} target="_blank" rel="noreferrer" className="text-sm font-semibold text-trust hover:underline">
                    Website ↗
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
      )}

      {pkgs.length > 0 && (
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Fixed-price packages</h2>
              <p className="mt-1 text-slate-500">Simple jobs, one price, no haggling.</p>
            </div>
            <Link href="/packages" className="inline-flex items-center gap-1 text-sm font-semibold text-trust hover:underline">
              All packages <Icon name="arrow" className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {pkgs.map((p) => (
              <Link key={p.id} href={`/packages/${p.id}`} className="card group p-5 transition hover:border-trust">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold text-slate-900">{p.title}</p>
                  <p className="shrink-0 text-2xl font-extrabold text-trust">{money(p.fixedPriceCents)}</p>
                </div>
                <p className="mt-1 text-sm font-medium text-trust">{categoryLabel(p.category)}</p>
                <p className="mt-2 line-clamp-3 text-sm text-slate-500">{p.description}</p>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-trust group-hover:underline">
                  Book now <Icon name="arrow" className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* CTA band */}
      <section className="rounded-3xl bg-trust px-6 py-10 text-center text-white md:px-10">
        <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">Got a job that needs doing?</h2>
        <p className="mx-auto mt-2 max-w-xl text-white/85">
          Post it in a few minutes and get bids from local pros — you only pay when the work is confirmed done.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/register/customer" className="btn-action">Post a job</Link>
          <Link href="/register/pro" className="btn-ghost">Join as a pro</Link>
          <Link href="/packages" className="btn-ghost">Browse packages</Link>
        </div>
      </section>
    </div>
  );
}
