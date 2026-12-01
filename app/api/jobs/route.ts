import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { adapter, db, matchProsForJob, matchTalentForJob, notify } from "@/lib/store";
import { canViewJob } from "@/lib/policy";
import { parseJobType } from "@/lib/phase-b";
import { createJobPostInStore } from "@/lib/phase-f";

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
  const type = parseJobType(body?.type);
  // Phase F: one creation path for forms and API alike — per-type rules
  // (categories, budget vs salary, contract terms only on Freelance)
  // are enforced in createJobPostInStore.
  const numOrNull = (v: unknown): number | null => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const created = createJobPostInStore(db(), user, {
    type,
    title: String(body.title),
    category: String(body.category),
    description: String(body.description ?? ""),
    budgetMinDollars: numOrNull(body.budgetMinCents ? Number(body.budgetMinCents) / 100 : body.budgetMinDollars),
    budgetMaxDollars: numOrNull(body.budgetMaxCents ? Number(body.budgetMaxCents) / 100 : body.budgetMaxDollars),
    salaryMinDollars: numOrNull(body.salaryMinCents ? Number(body.salaryMinCents) / 100 : body.salaryMinDollars),
    salaryMaxDollars: numOrNull(body.salaryMaxCents ? Number(body.salaryMaxCents) / 100 : body.salaryMaxDollars),
    riskLevelChoice: body?.riskLevel ? String(body.riskLevel) : null,
    locationLabel: body?.locationLabel ? String(body.locationLabel) : null,
    preferredDate: body.preferredDate ?? null,
    streetAddress: String(body.streetAddress),
    unit: body.unit ?? null,
    zip: String(body.zip ?? ""),
    accessNotes: body.accessNotes ?? null,
    contractTermsRaw:
      type === "CONTRACT" && body?.contractTerms
        ? {
            durationWeeks: body.contractTerms.durationWeeks != null ? String(body.contractTerms.durationWeeks) : null,
            rateType: body.contractTerms.rateType ?? null,
            rateAmountDollars: body.contractTerms.rateAmountCents != null ? String(Number(body.contractTerms.rateAmountCents) / 100) : null,
            startDate: body.contractTerms.startDate ?? null,
            renewal: body.contractTerms.renewal ? "on" : null,
          }
        : null,
    employmentType: body?.employmentType ? String(body.employmentType) : null,
    workMode: body?.workMode ? String(body.workMode) : null,
    minExperienceYears: body?.minExperienceYears != null ? Number(body.minExperienceYears) : null,
    skills: Array.isArray(body?.skills) ? body.skills.join(", ") : String(body?.skills ?? ""),
  });
  if (!created.ok) return NextResponse.json({ error: created.error }, { status: 400 });
  const job = created.job;
  const jobId = job.id;
  const matched = type !== "JOB" ? matchProsForJob(job) : [];
  for (const m of matched) notify(m.profile.userId, "NEW_LEAD", `New ${job.category} lead near ${job.locationLabel}: ${job.title}`, jobId);
  // Phase C: SIMPLE gigs are open to anyone — matched talent are alerted too.
  const matchedTalent = type !== "GIG" || job.riskLevel === "SIMPLE" ? matchTalentForJob(job) : [];
  for (const m of matchedTalent) notify(m.profile.userId, "NEW_LEAD", `New ${job.category} post near ${job.locationLabel}: ${job.title}`, jobId);
  try {
    await adapter.flush();
  } catch {
    return NextResponse.json({ error: "job could not be persisted" }, { status: 500 });
  }
  return NextResponse.json({ job, matchedProCount: matched.length, matchedTalentCount: matchedTalent.length }, { status: 201 });
}
