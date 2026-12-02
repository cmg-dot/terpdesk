import { startPortal } from "@/lib/subscription/checkout";
import { answerSubscriptionPost } from "@/lib/subscription/routeReply";

/** POST /api/subscription/portal: the signed-in interpreter's Stripe Billing Portal address, for their own stored customer only. */
export const dynamic = "force-dynamic";

export const POST = (): Promise<Response> => answerSubscriptionPost((interpreterId) => startPortal(interpreterId));
