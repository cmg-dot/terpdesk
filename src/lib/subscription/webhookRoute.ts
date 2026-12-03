import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { logError } from "@/lib/logError";
import { getStripe } from "@/lib/subscription/stripeClient";
import { processStripeEvent } from "@/lib/subscription/webhook";
import type { WebhookDeps } from "@/lib/subscription/webhook";

const reply = (status: number, body: Record<string, unknown> = {}) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The body of POST /api/webhooks/stripe (kept here so a test can hand it a stand-in for Stripe). Open to the internet by necessity, so an
 * event counts only when its Stripe-Signature verifies against the raw body with STRIPE_WEBHOOK_SECRET; with no secret set it fails closed.
 * A bad or missing signature gets a bare 400. A repeat of an event already applied answers 200 and writes nothing; a failure to apply
 * answers 500 so Stripe retries. Only the event id and type are logged: never a name, an email or card data.
 */
export async function handleStripeWebhook(req: Request, deps?: WebhookDeps): Promise<NextResponse> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !process.env.STRIPE_SECRET_KEY?.trim()) {
    console.error("[stripe webhook] not configured: rejecting the request.");
    return reply(500, { received: false });
  }
  const signature = req.headers.get("stripe-signature");
  const raw = await req.text();
  if (!signature) return reply(400);

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(raw, signature, secret);
  } catch {
    return reply(400);
  }

  try {
    const outcome = await processStripeEvent(event, deps);
    console.log(`[stripe webhook] ${event.id} ${event.type} ${outcome}`);
    return reply(200, { received: true });
  } catch (err) {
    logError(`stripe webhook ${event.id} ${event.type}`, err);
    return reply(500, { received: false });
  }
}
