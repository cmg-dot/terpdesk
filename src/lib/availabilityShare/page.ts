import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { readOpenDays, readViewerIdentity } from "@/lib/availabilityShare/publicView";
import type { OpenTimes } from "@/lib/availabilityShare/publicView";
import { touchLink } from "@/lib/availabilityShare/store";
import type { ShareTouch } from "@/lib/availabilityShare/store";
import { FEED_TOKEN_PATTERN, hashFeedToken } from "@/lib/calendarFeed/token";
import { logError } from "@/lib/logError";
import { getInterpreterEntitlement } from "@/lib/subscription/service";

/**
 * What a share address answers. The secret in the address is the credential: it is hashed at once and never logged. A malformed,
 * unknown, revoked or expired secret, and a database without migration 0020, are all "missing", so the answer never tells which.
 */

export type SharePage = { kind: "missing" } | { kind: "limited" } | { kind: "unavailable" } | { kind: "ok"; view: OpenTimes };

export async function loadSharePage(segment: string, now: Date = new Date()): Promise<SharePage> {
  if (!FEED_TOKEN_PATTERN.test(segment)) return { kind: "missing" };

  let touch: ShareTouch;
  try {
    touch = await touchLink(hashFeedToken(segment));
  } catch (err) {
    if (isMissingTable(err)) return { kind: "missing" };
    logError("shareLink.touch", err);
    return { kind: "unavailable" };
  }
  if (touch.kind === "unknown") return { kind: "missing" };
  if (touch.kind === "limited") return { kind: "limited" };

  // Interpreter Pro: a lapsed interpreter's link is "missing", like an unknown one. The link stays, so a subscription brings it back.
  if (!(await getInterpreterEntitlement(touch.interpreterId)).canUsePro) return { kind: "missing" };

  try {
    const who = await readViewerIdentity(touch.interpreterId);
    if (!who) return { kind: "missing" };
    const days = await readOpenDays(touch.interpreterId, who.zone, now);
    return { kind: "ok", view: { name: who.name, zone: who.zone, expiresAt: touch.expiresAt.toISOString(), days } };
  } catch (err) {
    logError("shareLink.read", err);
    return { kind: "unavailable" };
  }
}
