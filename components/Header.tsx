import Link from "next/link";
import { getSessionUser } from "@/lib/session";
import { logoutAction } from "@/app/actions";
import { db } from "@/lib/store";
import VerticalNav from "@/components/VerticalNav";

// Phase E header: logo + the persistent three-vertical switcher + at most
// Browse / Packages (contextual, inside VerticalNav) + Sign in / Dashboard.
// The old 9-link nav is gone; every page renders inside one vertical's chrome.
export default async function Header() {
  const user = await getSessionUser();
  const unread = user ? db().notifications.filter((x) => x.userId === user.id && !x.read).length : 0;
  const dash = user?.role === "ADMIN" ? "/admin" : user?.role === "PRO" ? "/dashboard/pro" : user?.role === "TALENT" ? "/dashboard/talent" : "/dashboard/customer";
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-extrabold tracking-tight text-trust">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-trust text-lg text-white">L</span>
          <span className="text-lg">Localent<span className="text-action-dark">.ai</span></span>
        </Link>
        <VerticalNav />
        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <Link href={dash} className="btn-trust !min-h-[40px] px-3 py-2 text-sm">
                {user.name.split(" ")[0]}’s dashboard{unread ? ` (${unread})` : ""}
              </Link>
              <form action={logoutAction}><button className="btn-ghost !min-h-[40px] px-3 py-2 text-sm" type="submit">Log out</button></form>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-ghost !min-h-[40px] px-3 py-2 text-sm">Log in</Link>
              <Link href="/register/customer" className="btn-action !min-h-[40px] px-3 py-2 text-sm">Post a job</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
