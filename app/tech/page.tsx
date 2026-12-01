import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db } from "@/lib/store";
import { config, categoryLabel, roleTypeaheadOptions } from "@/lib/config";
import { VERTICAL_META, searchJobsInVertical, verticalCounts, visibleTalentProfiles } from "@/lib/verticals";
import { money } from "@/lib/utils";
import PillSearch from "@/components/PillSearch";
import { Empty, Icon, JobTypeBadge } from "@/components/ui";

// Phase F Tech landing — early-access intake engine, not an empty directory.
// Hero CTA wires to the existing talent registration + resume upload;
// recruiter CTA wires to the new Tech job form (a hire, not escrowed
// work). Open jobs include curated external vacancies from real companies
// across the USA — Apply on those redirects to the company's own opening.
export const metadata: Metadata = {
  title: `Tech Jobs in ${config.metro} — upload your resume, get matched first`,
  description: "Tech roles in Gainesville and beyond — software, data, AI and engineering. Upload your resume for priority matching, or post a job as an employer.",
};

export default async function TechLandingPage() {
  await adapter.ensureReady();
  const store = db();
  const counts = verticalCounts(store, null);
  const jobs = searchJobsInVertical(store, "tech", {}).slice(0, 4);
  // Fixes round: PillSearch typeahead suggestions — open tech jobs first
  // (with counts), then roles real visible talent has.
  const roleOptions = roleTypeaheadOptions(
    searchJobsInVertical(store, "tech", { scope: "usa" }),
    visibleTalentProfiles(store, null),
    "tech",
  );

  return (
    <div className="space-y-14">
      {/* Hero + pill search */}
      <section className="overflow-hidden rounded-3xl bg-trust text-white">
        <div className="px-6 py-12 md:px-10 md:py-14">
          <p className="text-sm font-bold uppercase tracking-widest text-white/70">{VERTICAL_META.tech.audience}</p>
          <h1 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Tech jobs, minus the black hole.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-white/85">
            Localent Tech is opening in {config.metro}. Upload your resume now for priority
            matching — early profiles get seen first when employers start hiring here.
          </p>
          <div className="mt-8">
            <PillSearch vertical="tech" roleOptions={roleOptions} />
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register/talent?source=tech-priority" className="btn-action">
              Upload Resume for Priority Matching
            </Link>
            <Link href="/dashboard/customer/jobs/new/tech" className="btn-ghost !border-white/40 !bg-white/10 !text-white hover:!border-white">
              Post a job
            </Link>
          </div>
          <p className="mt-4 text-sm text-white/70">
            Early access — {counts.tech.talent} talent profile{counts.tech.talent === 1 ? "" : "s"} already
            in, {counts.tech.openPosts} open job{counts.tech.openPosts === 1 ? "" : "s"} posted. Your resume
            stays private until you apply.
          </p>
        </div>
      </section>

      {/* Open jobs */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Open tech jobs</h2>
            <p className="mt-1 text-slate-500">Employment-style posts — talent applies with a resume. External vacancies from real companies across the USA are marked — Apply takes you to the company&apos;s own opening.</p>
          </div>
          <Link href="/jobs?type=JOB" className="inline-flex items-center gap-1 text-sm font-semibold text-trust hover:underline">
            All tech jobs <Icon name="arrow" className="h-4 w-4" />
          </Link>
        </div>
        {jobs.length === 0 ? (
          <div className="mt-6">
            <Empty
              title="No open tech jobs yet — be first in line"
              body="Employers are joining now. Upload your resume today and we will match you the moment a role in your stack opens."
            />
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {jobs.map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}?v=tech`} className="card group p-5 transition hover:border-trust">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold text-slate-900">{j.title}</p>
                  <span className="flex shrink-0 gap-1.5"><JobTypeBadge type={j.type} /></span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-slate-500">{j.description}</p>
                <p className="mt-3 text-sm text-slate-600">
                  {j.isExternal && j.externalCompany ? `${j.externalCompany} · ` : ""}{categoryLabel(j.category)} · {j.locationLabel}
                  <br />Salary {money(j.budgetMinCents)}{j.budgetMinCents !== j.budgetMaxCents ? `–${money(j.budgetMaxCents)}` : ""} / yr
                  {j.isExternal ? " · External vacancy — Apply on company site" : " · Talent applies with resume"}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-trust group-hover:underline">
                  View job <Icon name="arrow" className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* How priority matching works */}
      <section className="card p-6 md:p-8">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">How priority matching works</h2>
        <p className="mt-1 text-slate-500">
          No spray-and-pray applications. Your profile carries your roles, skills and resume — employers
          search by skill and invite you to apply.
        </p>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">1</span>
            <h3 className="mt-3 font-bold text-slate-900">Upload your resume</h3>
            <p className="mt-1 text-sm text-slate-500">
              Create your talent profile, pick your roles and stacks, and upload your resume. It stays
              private until you apply to a post.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">2</span>
            <h3 className="mt-3 font-bold text-slate-900">Get matched first</h3>
            <p className="mt-1 text-sm text-slate-500">
              Early-access profiles are matched first when a new job opens in your stack — and employers
              can invite you directly.
            </p>
          </li>
          <li>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-trust font-extrabold text-white">3</span>
            <h3 className="mt-3 font-bold text-slate-900">Apply, get hired</h3>
            <p className="mt-1 text-sm text-slate-500">
              Apply with your resume on file. When you&apos;re hired, salary is agreed with the
              employer and paid off-platform — there is no escrow on a hire.
            </p>
          </li>
        </ol>
      </section>

      {/* Recruiter band */}
      <section className="rounded-3xl bg-trust-soft px-6 py-10 text-center md:px-10">
        <h2 className="text-2xl font-extrabold tracking-tight text-trust md:text-3xl">Hiring tech talent?</h2>
        <p className="mx-auto mt-2 max-w-xl text-slate-600">
          Post a job and matched talent are alerted instantly. Search the talent directory by skill,
          invite the ones you like, and hire directly — no escrow on a salary.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard/customer/jobs/new/tech" className="btn-trust">Post a job</Link>
          <Link href="/talent" className="btn-ghost">Search talent by skill</Link>
        </div>
      </section>
    </div>
  );
}
