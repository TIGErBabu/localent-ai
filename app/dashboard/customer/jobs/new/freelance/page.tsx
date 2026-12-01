import { requireRole } from "@/lib/session";
import { postJobAction } from "@/app/actions";
import { CustomerNav } from "@/components/DashNav";
import { POST_FORM_CONFIGS } from "@/lib/phase-f";

// Phase F: the Freelance brief form — one of three separate posting
// pages. The contract terms group lives ONLY here (duration, rate type,
// rate amount, start date, renewal): it never appears on a gig or a job
// post. Categories span freelance + tech roles (a developer on a 12-week
// contract is freelance work). Budget min/max, as on a gig — a brief is
// still escrowed 30/70 on acceptance.
export default async function NewBriefPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireRole("CUSTOMER");
  const sp = await searchParams;
  const cfg = POST_FORM_CONFIGS.freelance;
  return (
    <div className="mx-auto max-w-2xl">
      <CustomerNav active="new" />
      <h1 className="text-2xl font-extrabold text-slate-900">Post a project brief</h1>
      <p className="mt-1 text-sm text-slate-500">{cfg.intro} Posting in Freelance.</p>
      {sp.error === "terms" && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Those contract terms didn&apos;t check out — duration is 1–104 weeks, the rate must be a positive amount, and the start date a valid date. Fix them and post again.</p>
      )}
      {sp.error === "invalid" && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That brief didn&apos;t check out — check the budget and category and try again.</p>
      )}
      <form action={postJobAction} className="card mt-6 space-y-4 p-6">
        <input type="hidden" name="type" value="CONTRACT" />
        <div><label className="label" htmlFor="title">{cfg.titleLabel}</label><input id="title" name="title" required className="input" placeholder={cfg.titlePlaceholder} /></div>
        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold text-slate-700">Contract terms</legend>
          <p className="mb-3 text-xs text-slate-500">All of it is optional: leave anything blank and agree it with the worker before accepting. The accepted amount is escrowed 30/70 like any other post; a renewal is a new period funded the same way.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="durationWeeks">Duration (weeks)</label><input id="durationWeeks" name="durationWeeks" type="number" min="1" max="104" className="input" placeholder="12" /></div>
            <div><label className="label" htmlFor="rateType">Rate type</label>
              <select id="rateType" name="rateType" className="input" defaultValue="">
                <option value="">No rate set</option>
                <option value="FIXED">Fixed project price</option>
                <option value="MONTHLY">Monthly retainer</option>
              </select></div>
            <div><label className="label" htmlFor="rateAmountDollars">Rate amount ($)</label><input id="rateAmountDollars" name="rateAmountDollars" type="number" min="1" step="0.01" className="input" placeholder="7500" /></div>
            <div><label className="label" htmlFor="startDate">Start date</label><input id="startDate" name="startDate" type="date" className="input" /></div>
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="renewal" value="on" className="mt-1" />
            <span><strong className="text-slate-900">Renewal possible.</strong> When this period ends, a new period can be funded the same way.</span>
          </label>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="category">Category</label>
            <select id="category" name="category" className="input">
              {cfg.categories.map((c) => <option key={c.slug} value={c.slug}>{c.label}{c.status === "intake-only" ? " (Early access)" : ""}</option>)}
            </select></div>
          <div><label className="label" htmlFor="preferredDate">Preferred date</label><input id="preferredDate" name="preferredDate" type="date" className="input" /></div>
        </div>
        <div><label className="label" htmlFor="description">{cfg.descriptionLabel}</label><textarea id="description" name="description" required rows={4} className="input" placeholder={cfg.descriptionPlaceholder} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="budgetMin">Budget min ($)</label><input id="budgetMin" name="budgetMin" type="number" min="10" required className="input" placeholder="2000" /></div>
          <div><label className="label" htmlFor="budgetMax">Budget max ($)</label><input id="budgetMax" name="budgetMax" type="number" min="10" required className="input" placeholder="5000" /></div>
        </div>
        <p className="text-xs text-slate-500">Acceptance creates a real contract and escrows the first period 30/70. Renewal funds a new period the same way — no invoicing, no chasing.</p>
        <button type="submit" className="btn-action w-full">{cfg.submitLabel}</button>
      </form>
    </div>
  );
}
