import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { adapter, db, matchProsForJob, matchTalentForJob, notify } from "@/lib/store";
import { canViewJob } from "@/lib/policy";
import { parseJobType } from "@/lib/phase-b";
import { parseContractTerms } from "@/lib/phase-d";
import { nowIso, roundCoord, uid } from "@/lib/utils";
import { config, resolveRiskLevelForPost } from "@/lib/config";

// GET /api/jobs?category=plumbing — OPEN jobs are public in approximate form;
// anything else requires a session and passes the resource policy (blueprint 4.3).
export async function GET(req: NextRequest) {
  // Anonymous requests return from getSessionUser() before its freshness
  // gate runs, so gate here: the public job list must not serve a frozen
  // snapshot from a long-lived instance either.
  await adapter.ensureReady();
  const user = await getSessionUser();
  const category = req.nextUrl.searchParams.get("category");
  const jobs = db().jobPosts.filter((j) => !category || j.category === category);
  const visible = user ? jobs.filter((j) => canViewJob(user, j)) : jobs.filter((j) => j.status === "OPEN");
  return NextResponse.json({ jobs: visible.map(({ completionCode, ...rest }) => rest) });
}

// POST /api/jobs — customer creates a job; matching + notifications run server-side (blueprint 4.1).
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.role !== "CUSTOMER") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body?.title || !body?.category || !body?.streetAddress) return NextResponse.json({ error: "title, category, streetAddress required" }, { status: 400 });
  const jobId = uid("job");
  const type = parseJobType(body?.type);
  const riskLevel = resolveRiskLevelForPost(String(body.category), body?.riskLevel);
  // Phase D: CONTRACT posts may carry contract terms (body.contractTerms
  // object — durationWeeks, rateType, rateAmountCents, startDate, renewal).
  let contractTerms = null;
  if (type === "CONTRACT") {
    const parsed = parseContractTerms((body?.contractTerms ?? null) as Record<string, unknown> | null);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    contractTerms = parsed.terms;
  }
  const job = {
    id: jobId, customerId: user.id, title: String(body.title), category: String(body.category),
    description: String(body.description ?? ""), budgetMinCents: Number(body.budgetMinCents ?? 0), budgetMaxCents: Number(body.budgetMaxCents ?? 0),
    locationLat: roundCoord(29.6516), locationLng: roundCoord(-82.3248), locationLabel: `${config.metro} (approx.)`,
    status: "OPEN" as const, type, riskLevel, contractTerms, preferredDate: body.preferredDate ?? null, matchedProLimit: config.matchedProLimit,
    completionCode: null, completionCodeHash: null, completionRequestedAt: null, createdAt: nowIso(),
  };
  db().jobPosts.push(job);
  db().jobPrivateDetails.push({ jobId, streetAddress: String(body.streetAddress), unit: body.unit ?? null, zip: String(body.zip ?? ""), accessNotes: body.accessNotes ?? null });
  const matched = type !== "JOB" ? matchProsForJob(job) : [];
  for (const m of matched) notify(m.profile.userId, "NEW_LEAD", `New ${job.category} lead near ${job.locationLabel}: ${job.title}`, jobId);
  // Phase C: SIMPLE gigs are open to anyone — matched talent are alerted too.
  const matchedTalent = type !== "GIG" || riskLevel === "SIMPLE" ? matchTalentForJob(job) : [];
  for (const m of matchedTalent) notify(m.profile.userId, "NEW_LEAD", `New ${job.category} post near ${job.locationLabel}: ${job.title}`, jobId);
  try {
    await adapter.flush();
  } catch {
    return NextResponse.json({ error: "job could not be persisted" }, { status: 500 });
  }
  return NextResponse.json({ job, matchedProCount: matched.length, matchedTalentCount: matchedTalent.length }, { status: 201 });
}
