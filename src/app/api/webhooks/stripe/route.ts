import { handleStripeWebhook } from "@/lib/subscription/webhookRoute";

/** POST /api/webhooks/stripe: Stripe tells us a subscription changed. Everything it does is in lib/subscription/webhookRoute.ts. */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = (req: Request): Promise<Response> => handleStripeWebhook(req);
