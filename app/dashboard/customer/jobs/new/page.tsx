import { requireRole } from "@/lib/session";
import { config } from "@/lib/config";
import { postJobAction } from "@/app/actions";
import { CustomerNav } from "@/components/DashNav";

export default async function NewJobPage() {
  await requireRole("CUSTOMER");
  return (
    <div className="mx-auto max-w-2xl">
      <CustomerNav active="new" />
      <h1 className="text-2xl font-extrabold text-slate-900">Post a job</h1>
      <p className="mt-1 text-sm text-slate-500">Matched pros and talent within your area get alerted instantly. Your exact address stays private until you fund the deposit.</p>
      <form action={postJobAction} className="card mt-6 space-y-4 p-6">
        <div><label className="label" htmlFor="title">What needs doing?</label><input id="title" name="title" required className="input" placeholder="e.g. Kitchen sink leak soaking the cabinet" /></div>
        <div>
          <label className="label" htmlFor="type">What kind of post is this?</label>
          <select id="type" name="type" className="input" defaultValue="GIG">
            <option value="GIG">Gig — one-off home task (verified pros bid)</option>
            <option value="CONTRACT">Contract — multi-week / retainer (pros bid, talent may apply)</option>
            <option value="JOB">Job — employment-style post (talent applies with resume)</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">Gigs go to verified pros. Jobs go to talent accounts. Contracts go to both. Every type runs on the same milestone escrow.</p>
        </div>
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
              {config.categories.map((c) => <option key={c.slug} value={c.slug}>{c.label}{c.launch ? "" : c.group === "tech" ? " (talent role)" : " (coming soon)"}</option>)}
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
