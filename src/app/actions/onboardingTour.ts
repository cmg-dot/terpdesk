"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireInterpreter } from "@/lib/auth/guards";
import { CLOSED_TOUR_CONTEXT, isNewLogin, showProNudge } from "@/lib/onboardingTour";
import type { TourContext } from "@/lib/onboardingTour";
import { getProView } from "@/lib/subscription/service";

/**
 * For the onboarding tour on Home: whether the signed-in interpreter's login is newer than the tour, and whether its last step may
 * mention Interpreter Pro. Each answer is read on its own, and anything doubtful (no interpreter session, a failed read) answers no.
 */
export async function getTourContext(): Promise<TourContext> {
  let who: Awaited<ReturnType<typeof requireInterpreter>>;
  try {
    who = await requireInterpreter();
  } catch {
    return CLOSED_TOUR_CONTEXT;
  }
  const [login, pro] = await Promise.all([
    db
      .select({ createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, who.session.user.id))
      .limit(1)
      .then(([row]) => row ?? null)
      .catch(() => null),
    getProView(who.interpreterId).catch(() => null),
  ]);
  return { newLogin: isNewLogin(login?.createdAt), proNudge: pro ? showProNudge(pro) : false };
}
