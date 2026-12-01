import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { postJobAction } from "@/app/actions";
import { CustomerNav } from "@/components/DashNav";
import { POST_FORM_CONFIGS } from "@/lib/phase-f";

// Phase F: this page IS the Local gig form — one of three separate
// posting pages (gig / project brief / job). The old shared form with a
// type picker is retired: ?type=CONTRACT / ?type=JOB redirect to their
// own forms, so no link lands on a dead or wrong form. Contract terms
// live ONLY on the Freelance brief form; salary lives ONLY on the Tech
// job form. This form keeps the gig shape: "What needs doing?" + the
// sink example, Local-live categories only, budget min/max, the risk
// choice, address and appointment.
export default async function NewGigPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; type?: string }>;
}) {
  await requireRole("CUSTOMER");
  const sp = await searchParams;
  if (sp.type === "CONTRACT") redirect("/dashboard/customer/jobs/new/freelance");
  if (sp.type === "JOB") redirect("/dashboard/customer/jobs/new/tech");
  const cfg = POST_FORM_CONFIGS.local;
  return (
    <div className="mx-auto max-w-2xl">
      <CustomerNav active="new" />
      <h1 className="text-2xl font-extrabold text-slate-900">Post a gig</h1>
      <p className="mt-1 text-sm text-slate-500">{cfg.intro} Posting in Local Services.</p>
      {sp.error === "invalid" && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That post didn&apos;t check out — check the budget and category and try again.</p>
      )}
      <form action={postJobAction} className="card mt-6 space-y-4 p-6">
        <input type="hidden" name="type" value="GIG" />
        <div><label className="label" htmlFor="title">{cfg.titleLabel}</label><input id="title" name="title" required className="input" placeholder={cfg.titlePlaceholder} /></div>
        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold text-slate-700">Who can take this gig?</legend>
          <p className="mb-3 text-xs text-slate-500">For plumbing and handyman gigs, you choose. For other categories the level follows the category — moving, yard work, cleaning, nanny and babysitting, chores and errands are open to anyone; electrical, gas, HVAC and roofing stay verified-pro-only. Non-gig posts ignore this.</p>
          <div className="space-y-2 text-sm text-slate-700">
            <label className="flex items-start gap-2">
              <input type="radio" name="riskLevel" value="SIMPLE" className="mt-1" />
              <span><strong className="text-slate-900">Simple fix — open to anyone.</strong> Any talent account can take it in one click at the budget midpoint. New takers are capped at $150 until they earn 3 completed jobs at 4.0★+.</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="riskLevel" value="LICENSED" defaultChecked className="mt-1" />
              <span><strong className="text-slate-900">Licensed work — verified pros only.</strong> The safe default: only verified pros bid, as before.</span>
            </label>
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="category">Category</label>
            <select id="category" name="category" className="input">
              {cfg.categories.map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
            </select></div>
          <div><label className="label" htmlFor="preferredDate">Preferred date</label><input id="preferredDate" name="preferredDate" type="date" className="input" /></div>
        </div>
        <div><label className="label" htmlFor="description">{cfg.descriptionLabel}</label><textarea id="description" name="description" required rows={4} className="input" placeholder={cfg.descriptionPlaceholder} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="budgetMin">Budget min ($)</label><input id="budgetMin" name="budgetMin" type="number" min="10" required className="input" placeholder="150" /></div>
          <div><label className="label" htmlFor="budgetMax">Budget max ($)</label><input id="budgetMax" name="budgetMax" type="number" min="10" required className="input" placeholder="300" /></div>
        </div>
        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold text-slate-700">Exact address — private 🔒</legend>
          <p className="mb-3 text-xs text-slate-500">Only the pro you hire sees this, and only after your deposit is funded and held in escrow. Listings show an approximate area only.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="streetAddress">Street address</label><input id="streetAddress" name="streetAddress" required className="input" /></div>
            <div><label className="label" htmlFor="unit">Unit (optional)</label><input id="unit" name="unit" className="input" /></div>
            <div><label className="label" htmlFor="zip">ZIP</label><input id="zip" name="zip" required className="input" /></div>
            <div><label className="label" htmlFor="accessNotes">Access notes</label><input id="accessNotes" name="accessNotes" className="input" placeholder="Gate code, pets, parking…" /></div>
          </div>
        </fieldset>
        <p className="text-xs text-slate-500">Paid through milestone escrow: 30% deposit, then the balance on completion. Your money is only released when you confirm the work is done.</p>
        <button type="submit" className="btn-action w-full">{cfg.submitLabel}</button>
      </form>
    </div>
  );
}
