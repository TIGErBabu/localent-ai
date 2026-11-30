import Link from "next/link";
import type { Metadata } from "next";
import { adapter, db, findUser, profileByUserId } from "@/lib/store";
import { getSessionUser } from "@/lib/session";
import { categoryLabel, config, SERVICE_PACKAGE_CATEGORIES } from "@/lib/config";
import { money } from "@/lib/utils";
import { visiblePackages } from "@/lib/verticals";
import { Empty } from "@/components/ui";

export const metadata: Metadata = {
  title: `Fixed-price packages in ${config.metro}`,
  description: "Simple, predictable jobs at a fixed price — book instantly, pay through milestone escrow, and get the work done by a verified local pro.",
};

export default async function PackagesBrowsePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const sp = await searchParams;
  // Public page, no session — gate freshness like /talent.
  await adapter.ensureReady();
  const store = db();
  const viewer = await getSessionUser();
  const category = (sp.category ?? "").trim();
  // Phase E: public surface — test-account packages never appear here.
  const pkgs = visiblePackages(store, viewer).filter((p) => p.active && (!category || p.category === category));

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Fixed-price packages</h1>
        <p className="mt-1 text-slate-500">
          Simple, predictable jobs at one fixed price — no quotes, no haggling. Book now and the
          same milestone escrow protects your payment: 30% deposit, balance on completion.
        </p>
      </section>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        <Link href="/packages" className={`rounded-full px-4 py-2 text-sm font-semibold ${!category ? "bg-trust text-white" : "border border-slate-300 bg-white text-slate-600 hover:border-trust hover:text-trust"}`}>All packages</Link>
        {SERVICE_PACKAGE_CATEGORIES.map((c) => (
          <Link key={c.slug} href={`/packages?category=${c.slug}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${category === c.slug ? "bg-trust text-white" : "border border-slate-300 bg-white text-slate-600 hover:border-trust hover:text-trust"}`}>
            {categoryLabel(c.slug)}
          </Link>
        ))}
      </div>

      <p className="text-sm text-slate-500" aria-live="polite">
        {pkgs.length} package{pkgs.length === 1 ? "" : "s"} available
        {category ? ` in ${categoryLabel(category)}` : ""}
      </p>

      {pkgs.length === 0 ? (
        <Empty
          title="No packages in this category yet"
          body="Pros are adding fixed-price packages for simple jobs — check back soon, or post the job as a gig and get bids instead."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {pkgs.map((p) => {
            const owner = profileByUserId(p.ownerId);
            const ownerUser = findUser(p.ownerId);
            return (
              <Link key={p.id} href={`/packages/${p.id}`} className="card group p-5 transition hover:border-trust">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold text-slate-900">{p.title}</p>
                  <p className="shrink-0 text-2xl font-extrabold text-trust">{money(p.fixedPriceCents)}</p>
                </div>
                <p className="mt-1 text-sm font-medium text-trust">{categoryLabel(p.category)}</p>
                <p className="mt-2 line-clamp-3 text-sm text-slate-500">{p.description}</p>
                <p className="mt-3 text-sm text-slate-600">
                  by {owner?.businessName ?? ownerUser?.name ?? "Localent Pro"}
                  {owner && owner.isVerified ? " · Verified Pro" : ""}
                </p>
                <span className="mt-3 inline-block text-sm font-semibold text-trust group-hover:underline">
                  Book now →
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <section className="rounded-3xl bg-trust px-6 py-8 text-center text-white">
        <h2 className="text-xl font-extrabold tracking-tight">Are you a pro with a repeatable job?</h2>
        <p className="mx-auto mt-1 max-w-lg text-sm text-white/85">
          Publish a fixed-price package for a simple, predictable job — drain cleaning, TV mounting,
          deep cleans — and customers can book you in one click.
        </p>
        <Link href="/dashboard/pro/packages" className="btn-action mt-4">Create a package</Link>
      </section>
    </div>
  );
}
