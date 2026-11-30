import { requireRole } from "@/lib/session";
import { allCategoriesForVertical, config } from "@/lib/config";
import { postJobAction } from "@/app/actions";
import { CustomerNav } from "@/components/DashNav";
import { verticalForJobType, VERTICAL_META } from "@/lib/verticals";
import type { JobType } from "@/lib/types";

export default async function NewJobPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; type?: string }>;
}) {
  await requireRole("CUSTOMER");
  const sp = await searchParams;
  // Phase E: landing CTAs preselect the type (?type=JOB from /tech,
  // ?type=CONTRACT from /freelance). The category picker then shows that
  // vertical's categories — live ones first, intake-only marked Early
  // access. CONTRACT posts span freelance + tech roles (a developer on a
  // 12-week contract is freelance work), so the contract picker offers
  // both verticals' categories; GIG/JOB pickers stay inside their own.
  const type: JobType = sp.type === "CONTRACT" ? "CONTRACT" : sp.type === "JOB" ? "JOB" : "GIG";
  const vertical = verticalForJobType(type);
  const categories =
    type === "CONTRACT"
      ? [...allCategoriesForVertical("freelance"), ...allCategoriesForVertical("tech")]
      : allCategoriesForVertical(vertical);
  return (
    <div className="mx-auto max-w-2xl">
      <CustomerNav active="new" />
      <h1 className="text-2xl font-extrabold text-slate-900">Post a {type === "GIG" ? "gig" : type === "CONTRACT" ? "contract" : "job"}</h1>
      <p className="mt-1 text-sm text-slate-500">Matched pros and talent within your area get alerted instantly. Your exact address stays private until you fund the deposit. Posting in {VERTICAL_META[vertical].label}.</p>
      {sp.error === "terms" && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Those contract terms didn&apos;t check out — duration is 1–104 weeks, the rate must be a positive amount, and the start date a valid date. Fix them and post again.</p>
      )}
      <form action={postJobAction} className="card mt-6 space-y-4 p-6">
        <div><label className="label" htmlFor="title">What needs doing?</label><input id="title" name="title" required className="input" placeholder="e.g. Kitchen sink leak soaking the cabinet" /></div>
        <div>
          <label className="label" htmlFor="type">What kind of post is this?</label>
          <select id="type" name="type" className="input" defaultValue={type}>
            <option value="GIG">Gig — one-off home task (verified pros bid)</option>
            <option value="CONTRACT">Contract — multi-week / retainer (pros bid, talent may apply)</option>
            <option value="JOB">Job — employment-style post (talent applies with resume)</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">Gig = one-off task · Contract = multi-week or retainer · Job = employment-style. Every type runs on the same milestone escrow.</p>
        </div>
        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold text-slate-700">Contract terms — contracts only</legend>
          <p className="mb-3 text-xs text-slate-500">Fill this in only for a Contract post — it&apos;s ignored for gigs and jobs. All of it is optional: leave anything blank and agree it with the worker before accepting. The accepted amount is escrowed 30/70 like any other post; a renewal is a new period funded the same way.</p>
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
        <fieldset className="rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold text-slate-700">Who can take this gig?</legend>
          <p className="mb-3 text-xs text-slate-500">For plumbing and handyman gigs, you choose. For other categories the level follows the category — moving, yard work, cleaning, chores and errands are open to anyone; electrical, gas, HVAC and roofing stay verified-pro-only. Non-gig posts ignore this.</p>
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
              {categories.map((c) => <option key={c.slug} value={c.slug}>{c.label}{c.status === "intake-only" ? " (Early access)" : ""}</option>)}
            </select></div>
          <div><label className="label" htmlFor="preferredDate">Preferred date</label><input id="preferredDate" name="preferredDate" type="date" className="input" /></div>
        </div>
        <div><label className="label" htmlFor="description">Describe the job</label><textarea id="description" name="description" required rows={4} className="input" placeholder="What's wrong, what have you tried, any access details that help a pro quote accurately…" /></div>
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
        <button type="submit" className="btn-action w-full">Post job &amp; alert matched pros &amp; talent</button>
      </form>
    </div>
  );
}
