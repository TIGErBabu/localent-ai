import Link from "next/link";
import type { Metadata } from "next";
import { loginAction } from "@/app/actions";
import { config } from "@/lib/config";

export const metadata: Metadata = { title: "Log in" };

const DEMO_ACCOUNTS: { email: string; label: string; detail: string }[] = [
  { email: "admin@localent.demo", label: "Admin", detail: "Ava Park — verifications, disputes & reports" },
  { email: "maya@localent.demo", label: "Customer", detail: "Maya Chen — jobs, bids & escrow payments" },
  { email: "flowright@localent.demo", label: "Verified Pro", detail: "FlowRight Plumbing LLC — Verified Pro tier" },
  { email: "handyworks@localent.demo", label: "Pro", detail: "HandyWorks Co. — ID-checked pro" },
  { email: "dev@localent.demo", label: "Talent", detail: "Alex Morgan — software developer, resume on file" },
  { email: "data@localent.demo", label: "Talent", detail: "Riley Chen — data analyst" },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const sp = await searchParams;

  return (
    <div className="mx-auto max-w-md space-y-6">
      <section className="card p-6 md:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Log in to Localent</h1>
        <p className="mt-1 text-sm text-slate-500">Welcome back — pick up your jobs, bids and payments.</p>

        {sp.error === "demooff" && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
            Demo accounts are disabled on this deployment. Please log in with a real account.
          </p>
        )}
        {sp.error && sp.error !== "demooff" && (
          <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
            That email and password didn&apos;t match an account. Check them and try again
            {config.demoMode && (
              <> — demo accounts use the password <span className="font-mono">demo</span>.</>
            )}
          </p>
        )}

        <form action={loginAction} className="mt-6 space-y-4">
          <div>
            <label className="label" htmlFor="login-email">Email</label>
            <input id="login-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="login-password">Password</label>
            <input id="login-password" name="password" type="password" required autoComplete="current-password" placeholder="Your password" className="input" />
          </div>
          <button type="submit" className="btn-trust w-full">Log in</button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-500">
          New to Localent?{" "}
          <Link href="/register/customer" className="font-semibold text-trust hover:underline">Post a job</Link>
          {" · "}
          <Link href="/register/pro" className="font-semibold text-trust hover:underline">Join as a pro</Link>
          {" · "}
          <Link href="/register/talent" className="font-semibold text-trust hover:underline">Join as talent</Link>
        </p>
      </section>

      {config.demoMode && (
      <section className="card p-6">
        <h2 className="font-bold text-slate-900">Demo accounts — DEMO MODE ONLY</h2>
        <p className="mt-1 text-sm text-slate-500">
          Demo mode is ON for this deployment, so these fictional one-click logins are available
          (password: <span className="font-mono">demo</span>). They are disabled automatically when
          DEMO_MODE is turned off for production. Tap any account to log in instantly.
        </p>
        <div className="mt-4 grid gap-2">
          {DEMO_ACCOUNTS.map((account) => (
            <form key={account.email} action={loginAction}>
              <input type="hidden" name="email" value={account.email} />
              <input type="hidden" name="password" value="demo" />
              <button type="submit" className="btn-ghost w-full !justify-between text-left">
                <span>
                  <span className="block font-semibold text-slate-800">{account.label}</span>
                  <span className="block text-xs font-normal text-slate-500">{account.detail}</span>
                </span>
                <span className="font-mono text-xs text-slate-400">{account.email}</span>
              </button>
            </form>
          ))}
        </div>
      </section>
      )}
    </div>
  );
}
