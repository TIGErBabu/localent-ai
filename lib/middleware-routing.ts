// Pure, Edge-safe routing decision for the auth middleware (middleware.ts).
// This module imports nothing, so the Edge runtime can load it alongside
// lib/jwt.ts and lib/cookies.ts.
//
// A redirect response is only followable by a full-page GET navigation:
// the browser follows it to /api/auth/refresh (which rotates the session
// and bounces back) or to /login. A server-action POST cannot follow one —
// the action dispatcher expects an action result, and the middleware
// redirect points at /api/auth/refresh, a GET-only route, so the POST is
// re-issued there as a 405 and the dispatcher throws. The page then
// crashes with "Application error: a client-side exception has occurred"
// (observed live 2026-12-01: a Close-post click 15 minutes after sign-in
// — exactly at access-token expiry — crashed the dashboard and the close
// never ran; the post stayed OPEN). The close controls were not at fault:
// any server action submitted after the 15-minute token expires crashes
// the same way.
//
// So action requests always pass through, and the action itself handles
// the missing session: me()/requireRole() redirect to /login, which the
// action dispatcher handles as a normal client navigation. GET navigations
// keep the redirect — including RSC fetches, because that redirect is
// what renews their session: fetch follows the chain through
// /api/auth/refresh and lands on the page's payload with a fresh token.
// Passing RSC fetches through instead would silently kill the refresh
// flow and bounce users to /login on every client navigation after the
// token expires.

export type MiddlewareAuthOutcome =
  | { action: "pass" }
  | { action: "redirect"; to: "refresh" | "login" };

export interface MiddlewareAuthInput {
  /** Server-action submission (see isActionRequest). */
  isAction: boolean;
  /** A valid access token was presented and verified. */
  hasValidClaims: boolean;
  /** The verified token's role matches the route's required role. */
  roleMatches: boolean;
  /** A refresh-token cookie is present. */
  hasRefreshCookie: boolean;
}

/** Decide what the middleware does with one request. Action requests are
 *  never redirected (see the module comment); everything else keeps the
 *  existing behaviour — valid token + matching role passes, valid token +
 *  wrong role goes to login, expired/missing token goes to refresh when a
 *  refresh cookie exists and to login otherwise. */
export function decideMiddlewareAuth(input: MiddlewareAuthInput): MiddlewareAuthOutcome {
  if (input.isAction) return { action: "pass" };
  if (input.hasValidClaims) {
    return input.roleMatches ? { action: "pass" } : { action: "redirect", to: "login" };
  }
  return { action: "redirect", to: input.hasRefreshCookie ? "refresh" : "login" };
}

/** True for a server-action submission. Next.js sets the Next-Action
 *  header on dispatcher calls, and any non-GET request to a matched route
 *  is an action submission too — a plain no-JS form POST carries no
 *  Next-Action header but is the same submission, and there are no POST
 *  route handlers under /dashboard or /admin. GET navigations (including
 *  RSC fetches) are not actions. */
export function isActionRequest(req: {
  method: string;
  headers: { has(name: string): boolean };
}): boolean {
  return req.method !== "GET" || req.headers.has("next-action");
}
