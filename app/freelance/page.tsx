import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db } from "@/lib/store";
import { config, categoryLabel, roleTypeaheadOptions } from "@/lib/config";
import { VERTICAL_META, searchJobsInVertical, verticalCounts, visibleTalentProfiles } from "@/lib/verticals";
import { money } from "@/lib/utils";
import PillSearch from "@/components/PillSearch";
import { Empty, Icon, JobTypeBadge } from "@/components/ui";

// Phase F Freelance landing — early-access intake engine. Hero CTAs wire to
// the existing talent registration ("Founding Freelancer") and the new
// Freelance brief form ("Post a Project Brief").
export const metadata: Metadata = {
  title: `Freelance contracts in ${config.metro} — join as a founding freelancer`,
  description: "Multi-week freelance contracts in Gainesville and beyond — design, product, project and ops work, paid through milestone escrow.",
};

export default async function FreelanceLandingPage() {
  await adapter.ensureReady();
  const store = db();
  const counts = verticalCounts(store, null);
  const contracts = searchJobsInVertical(store, "freelance", {}).slice(0, 4);
  // Fixes round: PillSearch typeahead suggestions — open contracts first
  // (with counts), then roles real visible talent has.
  const roleOptions = roleTypeaheadOptions(
    searchJobsInVertical(store, "freelance", { scope: "usa" }),
    visibleTalentProfiles(store, null),
    "freelance",
  );

  return (
    <div className="space-y-14">
      {/* Hero + pill search */}
      <section className="overflow-hidden rounded-3xl bg-trust text-white">
        <div className="px-6 py-12 md:px-10 md:py-14">
          <p className="text-sm font-bold uppercase tracking-widest text-white/70">{VERTICAL_META.freelance.audience}</p>
          <h1 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Freelance work, without the race to the bottom.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-white/85">
            Localent Freelance is opening in {config.metro}. Founding freelancers get in first —
            your profile is live the day clients start posting briefs, and every contract is
            paid through milestone escrow.
          </p>
          <div className="mt-8">
            <PillSearch vertical="freelance" roleOptions={roleOptions} />
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register/talent?source=freelance-founding" className="btn-action">
              Join as a Founding Freelancer
            </Link>
            <Link href="/register/talent?source=freelance-priority" className="btn-ghost !border-white/40 !bg-white/10 !text-white hover:!border-white">
              Upload Resume for Priority Matching
            </Link>
            <Link href="/dashboard/customer/jobs/new/freelance" className="btn-ghost !border-white/40 !bg-white/10 !text-white hover:!border-white">
              Post a Project Brief
            </Link>
          </div>
          <p className="mt-4 text-sm text-white/70">
            Early access — {counts.freelance.openPosts} open contract{counts.freelance.openPosts === 1 ? "" : "s"} already
            posted. Founding members keep their early profile badge as the marketplace grows.
          </p>
        </div>
      </section>

      {/* Open contracts */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Open contracts</h2>
            <p className="mt-1 text-slate-500">Multi-week projects — pros bid, talent applies, a real contract is signed on acceptance.</p>
          </div>
          <Link href="/jobs?type=CONTRACT" className="inline-flex items-center gap-1 text-sm font-semibold text-trust hover:underline">
            All contracts <Icon name="arrow" className="h-4 w-4" />
          </Link>
        </div>
        {contracts.length === 0 ? (
          <div className="mt-6">
            <Empty
              title="No open contracts yet — be first in line"
              body="Clients are joining now. Join as a founding freelancer and your profile is live the moment the first briefs land."
            />
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {contracts.map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}?v=freelance`} className="card group p-5 transition hover:border-trust">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold text-slate-900">{j.title}</p>
                  <span className="flex shrink-0 gap-1.5"><JobTypeBadge type={j.type} /></span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-slate-500">{j.description}</p>
                <p className="mt-3 text-sm text-slate-600">
                  {categoryLabel(j.category)} · {j.locationLabel}
                  <br />Budget {money(j.budgetMinCents)}{j.budgetMinCents !== j.budgetMaxCents ? `–${money(j.budgetMaxCents)}` : ""} · Pros bid, talent applies — contract on acceptance
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-trust group-hover:underline">
                  View brief <Icon name="arrow" className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* How priority matching works — same resume engine as Tech, adapted
          for Freelance: a contract is paid through milestone escrow, unlike
          a Tech hire, which is off-platform salary. */}
      <section className="card p-6 md:p-8">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">How priority matching works</h2>
        <p className="mt-1 text-slate-500">
          No spray-and-pray applications. Your profile carries your roles, skills and resume — clients
          search by skill and invite you to apply.
        </p>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">1</span>
            <h3 className="mt-3 font-bold text-slate-900">Upload your resume</h3>
            <p className="mt-1 text-sm text-slate-500">
              Create your talent profile, pick your roles and stacks, and upload your resume. It stays
              private until you apply to a brief.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">2</span>
            <h3 className="mt-3 font-bold text-slate-900">Get matched first</h3>
            <p className="mt-1 text-sm text-slate-500">
              Early-access profiles are matched first when a new brief opens in your stack — and clients
              can invite you directly.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">3</span>
            <h3 className="mt-3 font-bold text-slate-900">Apply, get hired</h3>
            <p className="mt-1 text-sm text-slate-500">
              Apply with your resume on file. When you&apos;re picked, a contract is signed and the first
              period is paid through milestone escrow — 30% up front, the balance on completion. Freelance
              pay runs through Localent, not off-platform like a Tech hire.
            </p>
          </li>
        </ol>
      </section>

      {/* How contracts work */}
      <section className="card p-6 md:p-8">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">How a freelance contract works</h2>
        <p className="mt-1 text-slate-500">
          A brief becomes a contract — terms agreed up front, money escrowed 30/70, renewal as a new period.
        </p>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">1</span>
            <h3 className="mt-3 font-bold text-slate-900">Post a brief — or join as a freelancer</h3>
            <p className="mt-1 text-sm text-slate-500">
              Clients describe the project, duration and rate. Freelancers build a profile with roles,
              skills and a resume.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">2</span>
            <h3 className="mt-3 font-bold text-slate-900">Bid or apply, agree terms</h3>
            <p className="mt-1 text-sm text-slate-500">
              Pros bid a fixed price, talent applies with a note. The client picks one — duration, rate
              and start date are agreed before acceptance.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">3</span>
            <h3 className="mt-3 font-bold text-slate-900">Contract + escrow</h3>
            <p className="mt-1 text-sm text-slate-500">
              Acceptance creates the contract and escrows the first period 30/70. Renewal funds a new
              period the same way — no invoicing, no chasing.
            </p>
          </li>
        </ol>
      </section>

      {/* Client band */}
      <section className="rounded-3xl bg-trust-soft px-6 py-10 text-center md:px-10">
        <h2 className="text-2xl font-extrabold tracking-tight text-trust md:text-3xl">Have a project that needs doing?</h2>
        <p className="mx-auto mt-2 max-w-xl text-slate-600">
          Post a project brief — duration, rate and start date are all optional up front. Matched
          pros and talent are alerted the moment it goes live.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard/customer/jobs/new/freelance" className="btn-trust">Post a Project Brief</Link>
          <Link href="/register/talent?source=freelance-founding" className="btn-ghost">Join as a Founding Freelancer</Link>
        </div>
      </section>
    </div>
  );
}
