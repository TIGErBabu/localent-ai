import Link from "next/link";
import type { Metadata } from "next";
import { registerTalentAction } from "@/app/actions";
import { adapter, db } from "@/lib/store";
import { config } from "@/lib/config";
import { roleSuggestions } from "@/lib/phase-f";
import { SOURCE_COPY } from "@/lib/verticals";
import TalentRoleFields from "@/components/TalentRoleFields";

export const metadata: Metadata = { title: "Join as talent" };

// Phase F: type your roles, don't tick boxes. The form leads with "What
// do you do?" (free text + suggestions), Skills free text is promoted,
// and "Roles you're looking into" takes up to 4 typed roles — all in
// components/TalentRoleFields, backed by the built-ins + custom roles
// already in use (lib/phase-f.ts roleSuggestions).
export default async function RegisterTalentPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; source?: string }>;
}) {
  const sp = await searchParams;
  const sourceCopy = sp.source ? SOURCE_COPY[sp.source] : undefined;
  await adapter.ensureReady();
  const suggestions = roleSuggestions(db().talentProfiles);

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
          {/* Carry the intake source through the submit so an error
              redirect (duplicate email / weak password) re-renders this
              page with the same banner AND the same switcher highlight. */}
          {sp.source && <input type="hidden" name="source" value={sp.source} />}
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
          <TalentRoleFields suggestions={suggestions} idPrefix="register-talent" />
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
            the platform only earns on paid gig and contract work completed through escrow.
            Being hired for a Tech job costs you nothing.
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
