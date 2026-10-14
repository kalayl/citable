import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, isStripeConfigured, type Plan } from "@/lib/stripe";
import {
  setPlan,
  unlockReport,
  setSubscription,
  setStripeCustomer,
  setEmail,
  findSessionByCustomer,
} from "@/lib/credits";

export const runtime = "nodejs";

/**
 * Stripe webhook — authenticated by signature verification only.
 * No cookie/session middleware. No browser origin. Fail-closed if unconfigured.
 */
export async function POST(req: NextRequest) {
  if (!isStripeConfigured() || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Webhooks not configured" }, { status: 503 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(
      payload,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : "Invalid signature";
    console.error("[stripe/webhook] signature_verification_failed:", message);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  console.log(`[stripe/webhook] received ${event.type} ${event.id}`);

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const sessionId = session.metadata?.llmscore_session;
        if (!sessionId) {
          console.error("[stripe/webhook] checkout_missing_session", { checkout: session.id });
          break;
        }
        const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
        if (customerId) await setStripeCustomer(sessionId, customerId);
        const email = session.customer_details?.email;
        if (email) await setEmail(sessionId, email);

        if (session.mode === "subscription") {
          await setSubscription(sessionId, {
            stripeCustomerId: customerId || "",
            stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : session.subscription?.id,
            status: "active",
          });
          const plan = (session.metadata?.plan || "pro") as Plan;
          await setPlan(sessionId, plan);
        } else if (session.metadata?.product === "one_time_report") {
          await unlockReport(sessionId);
        }
        break;
      }

      case "invoice.payment_succeeded": {
        const invoice = event.data.object as Stripe.Invoice;
        if (invoice.billing_reason !== "subscription_cycle") break;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
        if (!customerId) break;
        const sessionId = await findSessionByCustomer(customerId);
        if (!sessionId) break;
        console.log("[stripe/webhook] subscription_renewed", { sessionId, customerId });
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
        const sessionId = sub.metadata?.llmscore_session || (customerId ? await findSessionByCustomer(customerId) : null);
        if (!sessionId) break;
        await setSubscription(sessionId, {
          stripeCustomerId: customerId || "",
          stripeSubscriptionId: sub.id,
          status: "canceled",
        });
        console.log("[stripe/webhook] subscription_canceled", { sessionId, customerId });
        break;
      }

      default:
        break;
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : "Handler error";
    console.error("[stripe/webhook] handler_error:", { type: event.type, message });
    return NextResponse.json({ error: "Handler error" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
