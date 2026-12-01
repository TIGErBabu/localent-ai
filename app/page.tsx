import Link from "next/link";
import { adapter, db } from "@/lib/store";
import { config } from "@/lib/config";
import { VERTICALS, publicProRating, verticalCounts, visibleCompanyProfiles } from "@/lib/verticals";
import { CategoryIcon, Icon, Stars, TierBadge } from "@/components/ui";

// Phase E gateway: three vertical cards + the persistent switcher (in the
// header). No category dump, no coming-soon cards anywhere. Featured pros are
// gated — test-account content never appears on a public surface. The gate
// is visibleCompanyProfiles (email-aware: TEST_ACCOUNT_EMAILS covers test
// accounts whose id was never recorded, e.g. sparktest) — never the raw
// TEST_ACCOUNT_IDS set, which leaked sparktest until this fix.
export default async function HomePage() {
  await adapter.ensureReady();
  const store = db();
  const counts = verticalCounts(store, null);
  const featured = visibleCompanyProfiles(store, null)
    .map((profile) => ({ profile, rating: publicProRating(store, profile.userId) }))
    .sort((a, b) => b.rating.avg - a.rating.avg || b.rating.count - a.rating.count)
    .slice(0, 3);

  const proFeePct = config.proCommissionBps / 100;
  const customerFeePct = config.customerFeeBps / 100;

  return (
    <div className="space-y-14">
      {/* Hero */}
      <section className="overflow-hidden rounded-3xl bg-trust text-white">
        <div className="px-6 py-12 md:px-10 md:py-16">
          <p className="text-sm font-bold uppercase tracking-widest text-white/70">
            Now serving {config.metro}
          </p>
          <h1 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
            One marketplace, three ways to work.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-white/85">
            Hire a verified local pro, bring in a freelancer for a project, or find your next
            tech role — Local gigs and freelance contracts run through milestone escrow,
            released only when the work is confirmed done. Tech jobs are hires: salary is
            agreed with the employer and paid off-platform.
          </p>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
            <span className="inline-flex items-center gap-1.5"><Icon name="shield" className="h-4 w-4" /> Escrow held until you confirm</span>
            <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-4 w-4" /> Verified Pros background-checked</span>
            <span className="inline-flex items-center gap-1.5"><Icon name="pin" className="h-4 w-4" /> No contact sharing before funding</span>
          </div>
        </div>
      </section>

      {/* The three verticals */}
      <section>
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Where to?</h2>
        <p className="mt-1 text-slate-500">Pick the room you came for — each one is its own marketplace.</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {VERTICALS.map((v) => {
            const c = counts[v.id];
            const stat =
              v.id === "local"
                ? `${c.openPosts} open gig${c.openPosts === 1 ? "" : "s"} · ${c.pros} pros · ${c.packages} fixed-price package${c.packages === 1 ? "" : "s"}`
                : v.id === "freelance"
                  ? `${c.openPosts} open contract${c.openPosts === 1 ? "" : "s"} · early access — founding freelancers joining now`
                  : `${c.openPosts} open job${c.openPosts === 1 ? "" : "s"} · ${c.talent} talent profile${c.talent === 1 ? "" : "s"} with resumes on file`;
            const icon = v.id === "local" ? "home" : v.id === "freelance" ? "briefcase" : "code";
            return (
              <Link key={v.id} href={v.route} className="card group flex flex-col p-6 transition hover:border-trust">
                <CategoryIcon icon={icon} />
                <h3 className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">{v.label}</h3>
                <p className="mt-1 text-xs font-bold uppercase tracking-wide text-slate-400">{v.audience}</p>
                <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-500">{v.blurb}</p>
                <p className="mt-4 text-sm font-semibold text-trust">{stat}</p>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-trust group-hover:underline">
                  Enter {v.label} <Icon name="arrow" className="h-4 w-4" />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* How escrow works — Local Services + Freelance only. Tech jobs are
          hires: there is no escrow on a salary. */}
      <section className="card p-6 md:p-8">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">How escrow works — Local + Freelance</h2>
        <p className="mt-1 text-slate-500">
          Every Local gig and Freelance contract runs on milestones: a {config.milestoneDepositPct}% deposit to start, then the balance on
          completion. Funds are held safely in between — never paid straight to the pro upfront.
          Tech jobs work differently: accepting an application hires the person, and salary is
          agreed directly, off-platform.
        </p>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">1</span>
            <h3 className="mt-3 font-bold text-slate-900">Post job</h3>
            <p className="mt-1 text-sm text-slate-500">
              Describe the work and your budget. Nearby pros with matching skills are alerted and bid with a
              flat, all-in price — the split is always shown before you accept.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">2</span>
            <h3 className="mt-3 font-bold text-slate-900">Fund milestone escrow</h3>
            <p className="mt-1 text-sm text-slate-500">
              Accept a bid and fund the deposit milestone. Only then is your exact address shared, and contact
              details unmask so you can coordinate on the day.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">3</span>
            <h3 className="mt-3 font-bold text-slate-900">Confirm &amp; release</h3>
            <p className="mt-1 text-sm text-slate-500">
              The pro checks in on site and shares before/after photos. You share your confirmation code and
              approve — or the balance auto-releases after {config.autoReleaseHours} hours if you raise no dispute.
            </p>
          </li>
        </ol>
      </section>

      {/* Featured pros — hidden entirely when nothing is visible (no real
          pros yet), so the page never shows a heading over an empty gap. */}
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
              <div className="mt-2">
                <Stars value={rating.avg} count={rating.count} />
              </div>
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

      {/* Trust */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="card p-5">
          <h3 className="font-bold text-slate-900">Verified, not just listed</h3>
          <p className="mt-1 text-sm text-slate-500">
            Verified Pros pass a background check and a licence review for their trade. ID-checked pros have
            confirmed their identity while verification is in progress — every tier is labelled on their profile.
          </p>
        </div>
        <div className="card p-5">
          <h3 className="font-bold text-slate-900">Transparent fees</h3>
          <p className="mt-1 text-sm text-slate-500">
            Pros pay a {proFeePct}% commission and customers a {customerFeePct}% service fee, calculated on the
            accepted bid and shown in full before you fund anything. No hidden mark-ups, no off-platform payments.
          </p>
        </div>
        <div className="card p-5">
          <h3 className="font-bold text-slate-900">Protected if it goes wrong</h3>
          <p className="mt-1 text-sm text-slate-500">
            Phone numbers and emails stay masked until escrow is funded. If the work isn&apos;t right, open a
            dispute and the held balance stays held until Localent reviews it.
          </p>
        </div>
      </section>

      {/* CTA band */}
      <section className="rounded-3xl bg-trust px-6 py-10 text-center text-white md:px-10">
        <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">Got a job that needs doing?</h2>
        <p className="mx-auto mt-2 max-w-xl text-white/85">
          Post it in a few minutes and get bids from local pros — on gigs and contracts, you only pay when the work is confirmed done.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/register/customer" className="btn-action">Post a job</Link>
          <Link href="/register/pro" className="btn-ghost">Join as a pro</Link>
          <Link href="/register/talent" className="btn-ghost">Join as talent</Link>
          <Link href="/talent" className="btn-ghost">Find local talent</Link>
        </div>
      </section>
    </div>
  );
}
