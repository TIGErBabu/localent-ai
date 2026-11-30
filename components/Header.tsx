import Link from "next/link";
import { getSessionUser } from "@/lib/session";
import { logoutAction } from "@/app/actions";
import { db } from "@/lib/store";
import VerticalNav from "@/components/VerticalNav";

// Phase E header: logo + the persistent three-vertical switcher + at most
// Browse / Packages (contextual, inside VerticalNav) + Sign in / Dashboard.
// The old 9-link nav is gone; every page renders inside one vertical's chrome.
//
// Mobile (below md): TWO rows — logo + auth on row 1, the switcher full-width
// on row 2. The old single fixed-height (h-16) non-wrapping row forced ~600px
// of controls (logo ~150 + switcher ~210 + Log in/Post a job ~190 + gaps)
// into a 390px viewport, so the switcher collapsed and its pills spilled
// over the buttons (seen on iPhone 2026-11-30). Desktop (md+) keeps the
// single row exactly as before.
export default async function Header() {
  const user = await getSessionUser();
  const unread = user ? db().notifications.filter((x) => x.userId === user.id && !x.read).length : 0;
  const dash = user?.role === "ADMIN" ? "/admin" : user?.role === "PRO" ? "/dashboard/pro" : user?.role === "TALENT" ? "/dashboard/talent" : "/dashboard/customer";
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2 sm:px-4 md:h-16 md:flex-nowrap md:py-0">
        <Link href="/" className="flex shrink-0 items-center gap-1.5 font-extrabold tracking-tight text-trust md:gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-trust text-base text-white md:h-9 md:w-9 md:text-lg">L</span>
          <span className="text-base md:text-lg">Localent<span className="text-action-dark">.ai</span></span>
        </Link>
        {/* Switcher: its own full-width row below md, middle of the row at md+. */}
        <div className="order-3 w-full md:order-none md:w-auto md:min-w-0">
          <VerticalNav />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <Link href={dash} className="btn-trust !min-h-[40px] px-2.5 py-2 text-sm md:px-3">
                <span className="sm:hidden">Dashboard{unread ? ` (${unread})` : ""}</span>
                <span className="hidden sm:inline">{user.name.split(" ")[0]}’s dashboard{unread ? ` (${unread})` : ""}</span>
              </Link>
              <form action={logoutAction}><button className="btn-ghost !min-h-[40px] px-2.5 py-2 text-sm md:px-3" type="submit">Log out</button></form>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-ghost !min-h-[40px] px-2.5 py-2 text-sm md:px-3">Log in</Link>
              <Link href="/register/customer" className="btn-action !min-h-[40px] px-2.5 py-2 text-sm md:px-3">Post a job</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
