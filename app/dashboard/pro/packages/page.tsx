import Link from "next/link";
import { requireRole } from "@/lib/session";
import { packagesForOwner } from "@/lib/store";
import { categoryLabel, SERVICE_PACKAGE_CATEGORIES } from "@/lib/config";
import { money } from "@/lib/utils";
import { ProNav } from "@/components/DashNav";
import { Empty } from "@/components/ui";
import { createPackageAction, updatePackageAction } from "@/app/actions";

// Phase B: pro-only fixed-price packages, simple predictable jobs only.
// The category allowlist (lib/config.ts SERVICE_PACKAGE_CATEGORIES) is
// enforced server-side — the form only ever offers those categories.
export default async function ProPackagesPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; saved?: string; error?: string }>;
}) {
  const user = await requireRole("PRO");
  const sp = await searchParams;
  const pkgs = packagesForOwner(user.id);

  return (
    <div>
      <ProNav active="packages" />
      <h1 className="text-2xl font-extrabold text-slate-900">Your fixed-price packages</h1>
      <p className="mt-1 text-sm text-slate-500">
        Simple, predictable jobs only — a customer books at your fixed price sight unseen, so the work
        must be scopeable from a title. Licensed or risky work stays as quoted gigs.
      </p>
      {sp.created === "1" && <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Package published — customers can book it now.</p>}
      {sp.saved === "1" && <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Package saved.</p>}
      {sp.error === "invalid" && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That package couldn&rsquo;t be saved — check the category (packages are only for simple jobs), title, description and price.</p>}

      <section className="card mt-6 p-6">
        <h2 className="font-bold text-slate-900">Create a package</h2>
        <form action={createPackageAction} className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="pkg-category">Category</label>
              <select id="pkg-category" name="category" className="input">
                {SERVICE_PACKAGE_CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>{categoryLabel(c.slug)} — {c.examples}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="pkg-price">Fixed price ($)</label>
              <input id="pkg-price" name="fixedPriceDollars" type="number" min="10" step="1" required className="input" placeholder="99" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="pkg-title">Title</label>
            <input id="pkg-title" name="title" required className="input" placeholder="e.g. Drain cleaning — fixed price" />
          </div>
          <div>
            <label className="label" htmlFor="pkg-description">What&rsquo;s included</label>
            <textarea id="pkg-description" name="description" required rows={3} className="input" placeholder="Exactly what the fixed price covers — and what it excludes…" />
          </div>
          <button type="submit" className="btn-action">Publish package</button>
        </form>
      </section>

      <h2 className="mt-8 text-lg font-bold text-slate-900">Your packages ({pkgs.length})</h2>
      <div className="mt-3 space-y-4">
        {pkgs.length === 0 && <Empty title="No packages yet" body="Publish your first fixed-price package above — customers book it in one click." />}
        {pkgs.map((p) => (
          <article key={p.id} className="card p-5">
            <form action={updatePackageAction} className="space-y-3">
              <input type="hidden" name="packageId" value={p.id} />
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900">{p.title}</p>
                  <p className="text-sm text-slate-500">
                    {categoryLabel(p.category)} · {money(p.fixedPriceCents)} fixed · {p.active ? "Live" : "Paused"} ·{" "}
                    <Link href={`/packages/${p.id}`} className="font-semibold text-trust">View public page →</Link>
                  </p>
                </div>
                {p.active ? (
                  <button name="action" value="deactivate" type="submit" className="btn-ghost px-3 py-1.5 text-sm">Pause</button>
                ) : (
                  <button name="action" value="activate" type="submit" className="btn-ghost px-3 py-1.5 text-sm">Re-activate</button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor={`title-${p.id}`}>Title</label>
                  <input id={`title-${p.id}`} name="title" defaultValue={p.title} required className="input" />
                </div>
                <div>
                  <label className="label" htmlFor={`price-${p.id}`}>Fixed price ($)</label>
                  <input id={`price-${p.id}`} name="fixedPriceDollars" type="number" min="10" step="1" defaultValue={p.fixedPriceCents / 100} required className="input" />
                </div>
              </div>
              <div>
                <label className="label" htmlFor={`category-${p.id}`}>Category</label>
                <select id={`category-${p.id}`} name="category" defaultValue={p.category} className="input">
                  {SERVICE_PACKAGE_CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>{categoryLabel(c.slug)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor={`desc-${p.id}`}>What&rsquo;s included</label>
                <textarea id={`desc-${p.id}`} name="description" defaultValue={p.description} required rows={2} className="input" />
              </div>
              <button name="action" value="save" type="submit" className="btn-trust px-4 py-2 text-sm">Save changes</button>
            </form>
          </article>
        ))}
      </div>
    </div>
  );
}
