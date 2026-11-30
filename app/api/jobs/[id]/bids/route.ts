import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/session";
import { adapter, db, findJob, notify, profileByUserId } from "@/lib/store";
import { bidGateReason } from "@/lib/phase-c";
import { computeSplit, money, nowIso, uid } from "@/lib/utils";
import { config } from "@/lib/config";

// POST /api/jobs/[id]/bids — pro bids; the split is computed server-side from
// config rates. Any split numbers in the request body are ignored (blueprint 4.1).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.role !== "PRO") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  const job = findJob(id);
  if (!job || job.status !== "OPEN") return NextResponse.json({ error: "job not open" }, { status: 404 });
  // Trust-line gate: a LICENSED gig is verified-pro-only (same rule as
  // submitBidAction — both bid-submission paths enforce it server-side).
  const gate = bidGateReason(job, profileByUserId(user.id)?.verificationTier);
  if (gate) return NextResponse.json({ error: gate }, { status: 403 });
  const body = await req.json().catch(() => null);
  const total = Number(body?.totalAmountCents ?? 0);
  if (!total || total <= 0) return NextResponse.json({ error: "totalAmountCents required" }, { status: 400 });
  if (db().bids.some((b) => b.jobId === job.id && b.proId === user.id && b.status === "PENDING"))
    return NextResponse.json({ error: "you already have a live bid on this job" }, { status: 409 });
  const split = computeSplit(total, config.proCommissionBps, config.customerFeeBps);
  const bid = {
    id: uid("bid"), jobId: job.id, proId: user.id, totalAmountCents: total,
    proCommissionRateBps: config.proCommissionBps, proCommissionCents: split.proCommissionCents,
    customerFeeRateBps: config.customerFeeBps, customerFeeCents: split.customerFeeCents,
    netPayoutCents: split.netPayoutCents, proposalText: String(body?.proposalText ?? ""), status: "PENDING" as const,
    expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(), createdAt: nowIso(),
  };
  db().bids.push(bid);
  notify(job.customerId, "NEW_BID", `${profileByUserId(user.id)?.businessName ?? user.name} bid ${money(total)} on “${job.title}”.`, job.id);
  try {
    await adapter.flush();
  } catch {
    return NextResponse.json({ error: "bid could not be persisted" }, { status: 500 });
  }
  return NextResponse.json({ bid }, { status: 201 });
}
