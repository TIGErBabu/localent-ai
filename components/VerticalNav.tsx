// Phase E: persistent vertical switcher + contextual minimal nav.
// Client component: usePathname/useSearchParams resolve the active vertical
// (lib/verticals.ts verticalForRoute) on every page, including direct visits.
"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { VERTICALS, verticalForRoute } from "@/lib/verticals";

function VerticalNavInner() {
  const pathname = usePathname() ?? "/";
  const searchParams = useSearchParams();
  const active = verticalForRoute(pathname, searchParams);
  const activeMeta = active ? VERTICALS.find((v) => v.id === active) : undefined;

  return (
    // Below md the switcher is a full-width segmented row (pills share the
    // width evenly, so it can never overflow the viewport); at md+ it is the
    // compact pill group in the middle of the header row, as before.
    <div className="flex w-full min-w-0 items-center gap-3 md:w-auto">
      {/* Switcher: the three verticals, active one highlighted. */}
      <nav
        className="flex w-full items-center gap-0.5 rounded-full border border-slate-200 bg-slate-100 p-0.5 md:w-auto"
        aria-label="Switch vertical"
      >
        {VERTICALS.map((v) => {
          const isActive = active === v.id;
          return (
            <Link
              key={v.id}
              href={v.route}
              aria-current={isActive ? "page" : undefined}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-center text-sm font-semibold transition md:flex-none ${
                isActive ? "bg-trust text-white shadow-sm" : "text-slate-600 hover:text-trust"
              }`}
            >
              <span className="hidden sm:inline">{v.label}</span>
              <span className="sm:hidden">{v.shortLabel}</span>
            </Link>
          );
        })}
      </nav>

      {/* Minimal contextual nav: Browse for the active vertical; Packages
          exists only in Local. Hidden on small screens; the switcher + logo
          carry the mobile chrome. */}
      {activeMeta && (
        <nav className="hidden items-center gap-4 text-sm font-medium text-slate-600 lg:flex" aria-label="Browse">
          <Link href={activeMeta.browseHref} className="hover:text-trust">
            {activeMeta.browseLabel}
          </Link>
          {active === "local" && (
            <Link href="/packages" className="hover:text-trust">
              Packages
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

export default function VerticalNav() {
  return (
    <Suspense fallback={<div className="h-9 w-full rounded-full bg-slate-100 md:w-64" aria-hidden />}>
      <VerticalNavInner />
    </Suspense>
  );
}
