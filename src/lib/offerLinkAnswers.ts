import { parseAcceptAnswers } from "@/lib/acceptAnswers";
import type { AcceptAnswersParse } from "@/lib/acceptAnswers";
import { verifyOfferToken } from "@/lib/jwt";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { eq } from "drizzle-orm";
import { logError } from "@/lib/logError";
import { isTravelTimeEligible } from "@/lib/travelEligibility";
import { renderOfferConfirmPage } from "@/lib/offerConfirmPage";
import { resolveOfferLinkState } from "@/lib/offerLinkState";

/**
 * The email link's Accept: the confirm page's travel-time answer and availability note (lib/acceptAnswers.ts), read from the posted
 * form. Kept out of the route so it stays about recording the answer. SERVER ONLY.
 */

/**
 * Whether the link's job asks "Do you need travel time?" (ODHH in person or hybrid), from the job the token names. The browser's page is only
 * a courtesy: this is what decides whether the answer is required and whether a posted "yes" counts. A bad token or a missing job asks
 * nothing; the route then answers with its expired card.
 */
export async function travelAskedFor(token: string | null): Promise<boolean> {
  const payload = token ? verifyOfferToken(token) : null;
  if (!payload) return false;
  try {
    const [request] = await db.select({ data: requests.data }).from(requests).where(eq(requests.id, payload.requestId)).limit(1);
    return request ? isTravelTimeEligible(request) : false;
  } catch (err) {
    logError("Offer Response travel check", err);
    return false;
  }
}

/** The answers in the posted form, checked. `askTravel` comes from travelAskedFor, never from the form. */
export function readAcceptAnswers(form: FormData, askTravel: boolean): AcceptAnswersParse {
  const field = (name: string): string | undefined => {
    const value = form.get(name);
    return typeof value === "string" ? value : undefined;
  };
  return parseAcceptAnswers({ travel: field("travel"), travelHours: field("travelHours"), travelMinutes: field("travelMinutes"), availabilityNote: field("availabilityNote") }, { askTravel });
}

/**
 * The confirm page again with the problem shown, while the offer is still open; null otherwise (the caller shows its "expired"
 * card). Nothing is written.
 */
export async function confirmPageWithProblem(token: string, problem: string): Promise<Response | null> {
  const payload = verifyOfferToken(token);
  if (!payload) return null;
  try {
    const state = await resolveOfferLinkState(payload);
    return state.kind === "pending" ? renderOfferConfirmPage({ token, action: "accept", summary: state.summary, expiresAt: state.expiresAt, error: problem }) : null;
  } catch (err) {
    logError("Offer Response answers", err);
    return null;
  }
}
