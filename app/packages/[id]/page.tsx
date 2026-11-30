import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { adapter, db, findPackage, findUser, profileByUserId, proRating } from "@/lib/store";
import { categoryLabel, config } from "@/lib/config";
import { computeSplit, money } from "@/lib/utils";
import { Stars, TierBadge } from "@/components/ui";
import { bookPackageAction } from "@/app/actions";
import { isTestUserId } from "@/lib/verticals";

export default async function PackageDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ book?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await adapter.ensureReady();
  const user = await getSessionUser();
  const pkg = findPackage(id);
  if (!pkg) notFound();
  // Phase E scrub: a test-account package is invisible to the public — the
  // owner and admins still see it.
  if (isTestUserId(db(), pkg.ownerId) && !(user && (user.role === "ADMIN" || user.id === pkg.ownerId))) {
    notFound();
  }
  const owner = profileByUserId(pkg.ownerId);
  const ownerUser = findUser(pkg.ownerId);
  const rating = proRating(pkg.ownerId);
  const split = computeSplit(pkg.fixedPriceCents, config.proCommissionBps, config.customerFeeBps);
  const isOwner = !!user && user.id === pkg.ownerId;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/packages" className="text-sm font-semibold text-trust">← All packages</Link>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">{pkg.title}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {categoryLabel(pkg.category)} · by {owner?.businessName ?? ownerUser?.name ?? "Localent Pro"}
          {owner && <> <TierBadge tier={owner.verificationTier} /></>}
        </p>
      </div>

      {sp.book === "error" && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">That booking couldn&rsquo;t be placed — check the address and try again.</p>}
      {!pkg.active && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">This package is currently unavailable.</p>}

      <p className="card p-5 text-slate-700">{pkg.description}</p>

      <section className="card p-5">
        <h2 className="font-bold text-slate-900">Fixed price — what you pay</h2>
        <dl className="mt-3 space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">Package price</dt><dd className="font-semibold">{money(pkg.fixedPriceCents)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Service fee ({config.customerFeeBps / 100}%, on top)</dt><dd className="font-semibold">{money(split.customerFeeCents)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-1.5"><dt className="font-semibold text-slate-700">Your total</dt><dd className="font-bold text-trust">{money(split.customerTotalCents)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Pro receives (after {config.proCommissionBps / 100}% commission)</dt><dd className="font-semibold">{money(split.netPayoutCents)}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">
          Booking creates a job at this fixed price with the pro&rsquo;s bid already accepted — then the normal
          flow runs: 30% deposit ({money(Math.round((pkg.fixedPriceCents * config.milestoneDepositPct) / 100))}) held in escrow, balance on completion, completion code, reviews.
        </p>
        {owner && <div className="mt-3 flex items-center gap-2"><Stars value={rating.avg} count={rating.count} /><span className="text-sm text-slate-500">{owner.businessName} · {owner.yearsInBusiness} yr{owner.yearsInBusiness === 1 ? "" : "s"} in business</span></div>}
      </section>

      {isOwner ? (
        <section className="card p-5">
          <h2 className="font-bold text-slate-900">This is your package</h2>
          <Link href="/dashboard/pro/packages" className="btn-ghost mt-3 inline-block text-sm">Manage your packages →</Link>
        </section>
      ) : pkg.active ? (
        <section className="card p-5">
          <h2 className="font-bold text-slate-900">Book this package</h2>
          {!user ? (
            <p className="mt-2 text-sm text-slate-600">
              <Link href="/login" className="font-semibold text-trust">Log in</Link> as a customer to book — or{" "}
              <Link href="/register/customer" className="font-semibold text-trust">create a free account</Link> first.
            </p>
          ) : user.role !== "CUSTOMER" ? (
            <p className="mt-2 text-sm text-slate-600">Packages are booked by customers. Pros manage theirs from <Link href="/dashboard/pro/packages" className="font-semibold text-trust">the packages page</Link>.</p>
          ) : (
            <form action={bookPackageAction} className="mt-3 space-y-3">
              <input type="hidden" name="packageId" value={pkg.id} />
              <div>
                <label className="label" htmlFor="preferredDate">Preferred date</label>
                <input id="preferredDate" name="preferredDate" type="date" className="input" />
              </div>
              <fieldset className="rounded-xl border border-slate-200 p-4">
                <legend className="px-1 text-sm font-bold text-slate-700">Where — private 🔒</legend>
                <p className="mb-3 text-xs text-slate-500">Your exact address stays private until you fund the deposit, exactly like a normal job post.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><label className="label" htmlFor="streetAddress">Street address</label><input id="streetAddress" name="streetAddress" required className="input" /></div>
                  <div><label className="label" htmlFor="unit">Unit (optional)</label><input id="unit" name="unit" className="input" /></div>
                  <div><label className="label" htmlFor="zip">ZIP</label><input id="zip" name="zip" required className="input" /></div>
                  <div><label className="label" htmlFor="accessNotes">Access notes</label><input id="accessNotes" name="accessNotes" className="input" placeholder="Gate code, pets, parking…" /></div>
                </div>
              </fieldset>
              <button type="submit" className="btn-action w-full">Book now — {money(pkg.fixedPriceCents)} + {money(split.customerFeeCents)} fee</button>
              <p className="text-center text-xs text-slate-500">You&rsquo;ll fund the 30% deposit on the next step. Nothing is charged until then.</p>
            </form>
          )}
        </section>
      ) : null}
    </div>
  );
}
