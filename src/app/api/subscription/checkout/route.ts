import { startCheckout } from "@/lib/subscription/checkout";
import { answerSubscriptionPost } from "@/lib/subscription/routeReply";

/**
 * POST /api/subscription/checkout: the signed-in interpreter's Stripe Checkout address. No body is read; the interpreter is the session's
 * own, and the customer is the one stored for them. Card details never touch terpDESK (Stripe's own page takes them).
 */
export const dynamic = "force-dynamic";

export const POST = (): Promise<Response> => answerSubscriptionPost((interpreterId) => startCheckout(interpreterId));
