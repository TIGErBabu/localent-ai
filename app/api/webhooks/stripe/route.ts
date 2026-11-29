import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/adapters";
import { adapter, db, milestonesForJob } from "@/lib/store";
import { milestoneShare, nowIso, uid } from "@/lib/utils";

// Stripe webhook — the ONLY place live payment state is confirmed (blueprint
// §1/§4.2: webhooks, never browser redirects). Signature-verified with
// STRIPE_WEBHOOK_SECRET. Every handler is idempotent: replayed events find the
// milestone/payment already in its target state and change nothing.
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ error: "Stripe webhooks are not configured on this deployment." }, { status: 501 });
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing stripe-signature header." }, { status: 400 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "Webhook signature verification failed." }, { status: 400 });
  }

  // Webhooks carry no session, so the getSessionUser() freshness gate never
  // runs for them. Refresh explicitly: on a warm instance whose cache
  // predates the milestone, the lookups below would miss, `mutated` would
  // stay false, and the event would be acked (200) without ever being
  // applied — a silently swallowed payment confirmation.
  await adapter.ensureReady();

  let mutated = false;
  switch (event.type) {
    case "payment_intent.succeeded": {
      const pi = event.data.object as Stripe.PaymentIntent;
      const ms =
        db().paymentMilestones.find((m) => m.paymentIntentId === pi.id) ??
        (pi.metadata?.milestoneId ? db().paymentMilestones.find((m) => m.id === pi.metadata.milestoneId) : undefined);
      if (ms && ms.status === "UNFUNDED") {
        ms.status = "HELD";
        ms.paymentIntentId = pi.id;
        mutated = true;
        const pay = db().payments.find((p) => p.milestoneId === ms.id);
        if (pay && pay.status === "REQUIRES_PAYMENT") pay.status = "HELD";
        if (!pay) {
          // Backstop completeness: Stripe confirmed funds the app never
          // ledgered (e.g. the funding action's own write failed after
          // confirmation). Create the payments row with the same split math
          // fundMilestoneAction uses, so milestone and ledger can't disagree.
          // Shares use milestoneShare() (M2 = total − M1), not independent
          // rounding, so the two fee shares sum exactly to the bid fee.
          const bid = db().bids.find((b) => b.id === ms.bidId);
          if (bid) {
            const mss = milestonesForJob(ms.jobId);
            const feeShare = milestoneShare(bid.customerFeeCents, mss, ms.seq);
            const commissionShare = milestoneShare(bid.proCommissionCents, mss, ms.seq);
            db().payments.push({ id: uid("pay"), jobId: ms.jobId, milestoneId: ms.id, paymentIntentId: pi.id, transferId: null, grossCents: ms.amountCents + feeShare, customerFeeCents: feeShare, commissionCents: commissionShare, netCents: ms.amountCents - commissionShare, status: "HELD", createdAt: nowIso() });
          }
        }
      }
      break;
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object as Stripe.PaymentIntent;
      const pay = db().payments.find((p) => p.paymentIntentId === pi.id);
      if (pay && pay.status !== "RELEASED") { pay.status = "FAILED"; mutated = true; }
      break;
    }
    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const piId = typeof charge.payment_intent === "string" ? charge.payment_intent : (charge.payment_intent?.id ?? null);
      if (piId) {
        const ms = db().paymentMilestones.find((m) => m.paymentIntentId === piId);
        if (ms && ms.status === "HELD") { ms.status = "REFUNDED"; mutated = true; }
        const pay = db().payments.find((p) => p.paymentIntentId === piId);
        if (pay && pay.status !== "RELEASED") { pay.status = "REFUNDED"; mutated = true; }
      }
      break;
    }
    case "account.updated": {
      const account = event.data.object as Stripe.Account;
      const pa = db().proPayoutAccounts.find((a) => a.stripeAccountId === account.id);
      if (pa) {
        pa.payoutsEnabled = Boolean(account.payouts_enabled);
        pa.onboardingStatus = account.details_submitted ? "COMPLETE" : "PENDING";
        if (account.payouts_enabled) pa.kycStatus = "VERIFIED";
        mutated = true;
      }
      break;
    }
    default:
      break; // Unhandled event types are acknowledged so Stripe stops retrying.
  }
  if (mutated) {
    try {
      await adapter.flush();
    } catch {
      // 500 (not 200) so Stripe retries delivery instead of the state change
      // being lost with the in-memory cache.
      return NextResponse.json({ error: "webhook state could not be persisted" }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
