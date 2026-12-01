export interface MilestoneSplit { m1: number; m2: number; }
/**
 * Split a bid-level total (a customer fee or a pro commission) across the
 * two milestones so the parts sum EXACTLY to the total. M1 takes its
 * proportional share rounded to the cent; M2 takes the remainder
 * (total − M1). Rounding both independently can be off by a cent — a
 * $4.95 customer fee split 30/70 rounds to $1.49 + $3.47 = $4.96, one
 * cent MORE than the fee, so the pay page shows parts that don't add up
 * to the stated total (observed live 2026-11-29 on the $99 package:
 * $31.19 + $72.77 = $103.96 against a $103.95 total). The two-milestone
 * 30/70 shape is the only one that exists (see newMilestones in
 * lib/phase-b.ts), so M1 is always the rounded share and M2 the rest.
 * When only one milestone amount is nonzero, that milestone takes the
 * whole total — the degenerate single-milestone case still sums exactly.
 */
export function splitAcrossMilestones(totalCents: number, m1AmountCents: number, m2AmountCents: number): MilestoneSplit {
  const bidTotal = m1AmountCents + m2AmountCents;
  if (bidTotal <= 0) return { m1: 0, m2: 0 };
  const m1 = Math.round((totalCents * m1AmountCents) / bidTotal);
  return { m1, m2: totalCents - m1 };
}
/** The share of `totalCents` belonging to one milestone (seq 1 or 2),
 * looked up from the job's milestone list. Same exact-sum rule as
 * splitAcrossMilestones. */
export function milestoneShare(
  totalCents: number,
  milestones: { seq: number; amountCents: number }[],
  seq: number,
): number {
  const split = splitAcrossMilestones(
    totalCents,
    milestones.find((m) => m.seq === 1)?.amountCents ?? 0,
    milestones.find((m) => m.seq === 2)?.amountCents ?? 0,
  );
  return seq === 1 ? split.m1 : split.m2;
}
export function money(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 === 0 ? 0 : 2 });
}
// Ids are bare UUIDs: every DB id column is @db.Uuid, so prefixed demo-style
// ids (u-cust_…, job_…) would be rejected on insert. The prefix argument is
// kept for call-site readability only and is no longer part of the id.
export function uid(_prefix: string): string {
  return crypto.randomUUID();
}
export function nowIso(): string { return new Date().toISOString(); }
export function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? iso + "T12:00:00" : iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
export function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8; const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1); const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// Blueprint 4.1: bounding-box pre-filter, then haversine ranking (no PostGIS in v1).
export function inBoundingBox(lat: number, lng: number, cLat: number, cLng: number, radiusMiles: number): boolean {
  const latDelta = radiusMiles / 69.0;
  const lngDelta = radiusMiles / (69.0 * Math.cos((cLat * Math.PI) / 180));
  return Math.abs(lat - cLat) <= latDelta && Math.abs(lng - cLng) <= lngDelta;
}
export interface Split { proCommissionCents: number; customerFeeCents: number; netPayoutCents: number; customerTotalCents: number; }
// Server-side ONLY split computation (blueprint: client-submitted splits are ignored).
export function computeSplit(totalAmountCents: number, proBps: number, feeBps: number): Split {
  const proCommissionCents = Math.round((totalAmountCents * proBps) / 10000);
  const customerFeeCents = Math.round((totalAmountCents * feeBps) / 10000);
  return {
    proCommissionCents,
    customerFeeCents,
    netPayoutCents: totalAmountCents - proCommissionCents,
    customerTotalCents: totalAmountCents + customerFeeCents,
  };
}
const PHONE_RE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/g;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
// Blueprint 4.3 anti-leakage: mask phone/email patterns in chat before escrow is funded.
export function maskContacts(text: string): { text: string; flagged: boolean } {
  let flagged = false;
  const masked = text.replace(PHONE_RE, () => { flagged = true; return "[phone hidden until escrow is funded]"; })
    .replace(EMAIL_RE, () => { flagged = true; return "[email hidden until escrow is funded]"; });
  return { text: masked, flagged };
}
export function roundCoord(n: number): number { return Math.round(n * 100) / 100; } // ~0.5mi public rounding
export function slugify(s: string): string { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }

// Fixes round: pro website normalization. A bare domain ("acmeplumbing.com")
// is stored as https://acmeplumbing.com; a value with any scheme is kept
// as typed; blank clears to null. Used by pro registration + profile edit
// so the stored value is always a clickable link or null, never "".
export function normalizeWebsite(raw: string | undefined | null): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) return v;
  return `https://${v}`;
}

// Search text normalization: "AI Engineer", "ai-engineer" and "ai engineer"
// must all match each other — lowercase, hyphens/underscores become spaces,
// whitespace collapses. Used for talent search (skills, headline, custom
// categories) so a free-text query finds a role however it was typed.
export function normalizeSearchText(s: string): string {
  return s.toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}

// ─── Regional search (Phase A, scope doc Nov 29) ────────────────────────────
// Launch stays Gainesville-only, but geography is a filter, not a wall:
// the default view is Gainesville and the user can widen it. Pro/talent
// profiles already store lat/lng, so every scope is a distance or
// bounding-box check against the Gainesville centre.
export const GAINESVILLE_CENTER = { lat: 29.6516, lng: -82.3248 };
export type SearchScope = "gainesville" | "25" | "50" | "ncfl" | "florida" | "usa";
export const SEARCH_SCOPES: { value: SearchScope; label: string }[] = [
  { value: "gainesville", label: "Gainesville" },
  { value: "25", label: "Within 25 miles" },
  { value: "50", label: "Within 50 miles" },
  { value: "ncfl", label: "North Central Florida" },
  { value: "florida", label: "All of Florida" },
  // Phase F: Tech search adds All of USA (direct posts + external
  // listings are nationwide). Local stays Gainesville-first.
  { value: "usa", label: "All of USA" },
];
export function parseScope(raw: string | undefined): SearchScope {
  return (["gainesville", "25", "50", "ncfl", "florida", "usa"] as SearchScope[]).includes(raw as SearchScope)
    ? (raw as SearchScope)
    : "gainesville";
}
export function scopeLabel(scope: SearchScope): string {
  return SEARCH_SCOPES.find((s) => s.value === scope)?.label ?? "Gainesville";
}
/**
 * Does a point fall inside the scope? Listings without coordinates (public
 * directory rows sourced without lat/lng) fall back to their city: a
 * Gainesville listing matches every scope that contains Gainesville.
 */
export function matchesScope(lat: number | null, lng: number | null, city: string, scope: SearchScope): boolean {
  if (lat == null || lng == null) {
    return city.toLowerCase() === "gainesville" || scope === "florida" || scope === "usa";
  }
  // Phase F: All of USA matches every point, wherever it is.
  if (scope === "usa") return true;
  if (scope === "florida") return true;
  if (scope === "ncfl") return lat >= 29.0 && lat <= 30.4 && lng >= -83.2 && lng <= -81.7;
  const miles = haversineMiles(GAINESVILLE_CENTER.lat, GAINESVILLE_CENTER.lng, lat, lng);
  if (scope === "50") return miles <= 50;
  if (scope === "25") return miles <= 25;
  return miles <= 15; // "gainesville": the metro proper
}
