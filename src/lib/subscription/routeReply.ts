import { NextResponse } from "next/server";
import { UNAUTHORIZED, requireInterpreter } from "@/lib/auth/guards";
import { CHECKOUT_PROBLEMS } from "@/lib/subscription/copy";

type Reason = keyof typeof CHECKOUT_PROBLEMS;
type Outcome = { ok: true; url: string } | { ok: false; reason: Reason };

const STATUS: Record<Reason, number> = { off: 404, already_subscribed: 409, no_account: 404, failed: 502 };
const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * The shared body of the two POST routes: the caller must be a signed-in interpreter (the id comes from the session only; no request
 * body is read), then `run` answers with an address to send the browser to, or a reason it cannot.
 */
export async function answerSubscriptionPost(run: (interpreterId: string) => Promise<Outcome>): Promise<NextResponse> {
  let interpreterId: string;
  try {
    ({ interpreterId } = await requireInterpreter());
  } catch (err) {
    const signedOut = err instanceof Error && err.message === UNAUTHORIZED;
    return NextResponse.json({ error: signedOut ? "Sign in to continue." : "Not allowed." }, { status: signedOut ? 401 : 403, headers: NO_STORE });
  }
  const outcome = await run(interpreterId);
  if (outcome.ok) return NextResponse.json({ url: outcome.url }, { headers: NO_STORE });
  return NextResponse.json({ error: CHECKOUT_PROBLEMS[outcome.reason] }, { status: STATUS[outcome.reason], headers: NO_STORE });
}
