import { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/lib/jwt";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/cookies";
import { decideMiddlewareAuth, isActionRequest } from "@/lib/middleware-routing";

// Route protection (blueprint 4.3 steps 1–2: authenticate, then role gate).
// Authentication = a valid signed JWT access token. An expired/absent access
// token with a live refresh cookie detours through /api/auth/refresh, which
// rotates the refresh token and mints a fresh access token. Resource-level
// policy (step 3) runs inside pages/actions via lib/policy.ts.
//
// One case never redirects: server-action submissions (see
// lib/middleware-routing.ts). A redirect response is not a valid action
// result, so an expired-token action POST used to crash the page instead
// of running the action or bouncing to /login.
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const want = pathname.startsWith("/dashboard/customer")
    ? "CUSTOMER"
    : pathname.startsWith("/dashboard/pro")
      ? "PRO"
      : pathname.startsWith("/dashboard/talent")
        ? "TALENT"
        : pathname.startsWith("/admin")
          ? "ADMIN"
          : null;
  if (!want) return NextResponse.next();

  const access = req.cookies.get(ACCESS_COOKIE)?.value;
  const claims = access ? await verifyAccessToken(access) : null;
  const outcome = decideMiddlewareAuth({
    isAction: isActionRequest(req),
    hasValidClaims: claims !== null,
    roleMatches: claims ? claims.role === want : false,
    hasRefreshCookie: req.cookies.has(REFRESH_COOKIE),
  });
  if (outcome.action === "pass") return NextResponse.next();
  if (outcome.to === "refresh") {
    const url = new URL("/api/auth/refresh", req.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.redirect(new URL("/login", req.url));
}
export const config = { matcher: ["/dashboard/:path*", "/admin/:path*"] };
