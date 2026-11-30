import Link from "next/link";
import type { Metadata } from "next";
import { registerTalentAction } from "@/app/actions";
import { allCategoriesForVertical, config, type Vertical } from "@/lib/config";

export const metadata: Metadata = { title: "Join as talent" };

// Phase E: tag pickers are grouped by vertical. Live categories first;
// intake-only categories are offered too, marked Early access — they are
// the intake tags for verticals with no live supply yet.
const GROUPS: { key: Vertical; label: string }[] = [
  { key: "tech", label: "Tech roles" },
  { key: "freelance", label: "Freelance — design, product & project" },
  { key: "local", label: "Local services & general work" },
];

const SOURCE_COPY: Record<string, { title: string; body: string }> = {
  "tech-priority": {
    title: "Early access — priority matching",
    body: "You are joining Tech Jobs before it opens widely. Upload your resume and pick your roles and stacks below — early profiles get matched first when employers start hiring in Gainesville.",
  },
  "freelance-founding": {
    title: "Founding Freelancer — early access",
    body: "You are joining Freelance as a founding member. Set up your profile now and you will be live the day the first project briefs land — founding members keep their early profile badge as the marketplace grows.",
  },
};

export default async function RegisterTalentPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; source?: string }>;
}) {
  const sp = await searchParams;
  const sourceCopy = sp.source ? SOURCE_COPY[sp.source] : undefined;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <section className="card p-6 md:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Join Localent as talent</h1>
        <p className="mt-1 text-sm text-slate-500">
          Create your talent profile — headline, skills and resume — so employers and customers in{" "}
          {config.metro} can find you. Software developers, data analysts, engineers, designers,
          tradespeople and local helpers are all welcome. Your profile is searchable from the day
          you create it.
        </p>

        {sourceCopy && (
          <div className="mt-4 rounded-xl bg-trust-soft px-4 py-3" role="status">
            <p className="text-sm font-bold text-trust">{sourceCopy.title}</p>
            <p className="mt-1 text-sm text-slate-600">{sourceCopy.body}</p>
          </div>
        )}

        {sp.error === "exists" && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
            An account with that email already exists. Try{" "}
            <Link href="/login" className="underline">logging in</Link> instead.
          </p>
        )}
        {sp.error === "weak" && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
            Please choose a password of at least 8 characters.
          </p>
        )}

        <form action={registerTalentAction} className="mt-6 space-y-4">
          <div>
            <label className="label" htmlFor="talent-name">Your name</label>
            <input id="talent-name" name="name" type="text" required autoComplete="name" placeholder="e.g. Alex Morgan" className="input" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="talent-email">Email</label>
              <input id="talent-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="talent-phone">Phone</label>
              <input id="talent-phone" name="phone" type="tel" autoComplete="tel" placeholder="(352) 555-0100" className="input" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="talent-password">Password</label>
            <input id="talent-password" name="password" type="password" required autoComplete="new-password" placeholder="Choose a password" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="talent-headline">Headline</label>
            <input id="talent-headline" name="headline" type="text" placeholder="e.g. Full-stack developer — React, Node & Postgres" className="input" />
          </div>
          <fieldset>
            <legend className="label">What do you do? (pick all that apply)</legend>
            <p className="mb-3 text-xs text-slate-500">Roles marked Early access are intake tags for verticals still opening — pick them and you will be matched first when that work goes live.</p>
            <div className="space-y-3">
              {GROUPS.map((g) => (
                <div key={g.key}>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{g.label}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {allCategoriesForVertical(g.key).map((c) => (
                      <label key={c.slug} className="flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium">
                        <input type="checkbox" name="categories" value={c.slug} className="h-4 w-4 accent-[#1E3A8A]" /> {c.label}
                        {c.status === "intake-only" && (
                          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">Early access</span>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </fieldset>
          <div>
            <label className="label" htmlFor="talent-custom-categories">Don&apos;t see your role? Add your own (comma-separated, up to 5)</label>
            <input id="talent-custom-categories" name="customCategories" type="text" placeholder="e.g. AI Engineer, Production Engineer" className="input" />
            <p className="mt-1 text-xs text-slate-400">Custom roles are searchable right away — no approval needed. Roles are effectively unlimited, so add whatever describes you.</p>
          </div>
          <div>
            <label className="label" htmlFor="talent-skills">Skills (comma-separated)</label>
            <input id="talent-skills" name="skills" type="text" placeholder="e.g. TypeScript, React, PostgreSQL" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="talent-years">Years of experience</label>
            <input id="talent-years" name="years" type="number" min="0" max="60" defaultValue={0} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="talent-bio">About you</label>
            <textarea
              id="talent-bio"
              name="bio"
              rows={4}
              placeholder="What you do best, what kind of work you want, how you like to work…"
              className="input"
            />
          </div>
          <button type="submit" className="btn-action w-full">Create talent account</button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-500">
          Already on Localent?{" "}
          <Link href="/login" className="font-semibold text-trust hover:underline">Log in</Link>
          {" · A business instead? "}
          <Link href="/register/pro" className="font-semibold text-trust hover:underline">Join as a pro</Link>
        </p>
      </section>

      <section className="card p-6">
        <h2 className="font-bold text-slate-900">How talent profiles work</h2>
        <ul className="mt-3 space-y-3 text-sm text-slate-600">
          <li>
            <span className="font-semibold text-slate-800">Your profile is public — </span>
            headline, skills and categories are searchable from the talent directory.
          </li>
          <li>
            <span className="font-semibold text-slate-800">Your resume stays private — </span>
            only you (and Localent admins) can download it until you apply to a post.
          </li>
          <li>
            <span className="font-semibold text-slate-800">No fees to join — </span>
            the platform only earns when paid work completes through escrow.
          </li>
        </ul>
        {config.demoMode && (
          <p className="mt-3 text-xs text-slate-400">
            Demo notice: this site runs on fictional demo data, and resume uploads in the demo are
            recorded as placeholders.
          </p>
        )}
      </section>
    </div>
  );
}
