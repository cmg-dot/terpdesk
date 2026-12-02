"use server";

import { writeAuditLog } from "@/lib/audit";
import { requireInterpreter } from "@/lib/auth/guards";
import { proLockMessage } from "@/lib/subscription/service";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { hasWeeklyHours, readViewerIdentity } from "@/lib/availabilityShare/publicView";
import { createLink, listActiveLinks, revokeLink } from "@/lib/availabilityShare/store";
import type { ShareLinkSummary } from "@/lib/availabilityShare/store";
import { getBaseUrl } from "@/lib/baseUrl";
import { generateFeedToken, hashFeedToken } from "@/lib/calendarFeed/token";
import { logError } from "@/lib/logError";
import { createShareLinkSchema, revokeShareLinkSchema } from "@/lib/validation/availabilityShare";

/**
 * The signed-in interpreter's open-times share links (the card on the Calendar page). Every action starts with requireInterpreter() and
 * works only on that interpreter's links: nothing from the browser chooses whose. A link's secret is returned ONCE, as the finished
 * address; it is never stored (only its SHA-256), logged or audited. Audit rows hold the action and the link's id, never its label.
 */

export type ShareLinksState =
  | { status: "ok"; links: ShareLinkSummary[]; viewerName: string; hasWeeklyHours: boolean }
  | { status: "not_ready" | "not_linked" | "error" };
export type ShareLinkChange = { success: true; state: ShareLinksState; url?: string } | { success: false; error: string };

const NOT_LINKED = "Connect your interpreter profile (use the link we emailed you) before sharing your times.";
const NOT_READY = "Share links are not set up on this database yet. Please check back soon.";
const NO_HOURS = "Set your usual weekly hours first.";
const LIMIT = "You already have 5 active links. Revoke one to make another.";
const GONE = "That link is already off.";
const FAILED = "We could not do that. Please try again.";
const DAY_MS = 86_400_000;

const me = async () => {
  try {
    return await requireInterpreter();
  } catch {
    return null;
  }
};

async function readState(interpreterId: string): Promise<ShareLinksState> {
  try {
    const [links, who, hours] = await Promise.all([listActiveLinks(interpreterId), readViewerIdentity(interpreterId), hasWeeklyHours(interpreterId)]);
    if (!who) return { status: "not_linked" };
    return { status: "ok", links, viewerName: who.name, hasWeeklyHours: hours };
  } catch (err) {
    if (isMissingTable(err)) return { status: "not_ready" };
    logError("shareLinks.read", err);
    return { status: "error" };
  }
}

const fail = (err: unknown, where: string): ShareLinkChange => {
  if (isMissingTable(err)) return { success: false, error: NOT_READY };
  logError(where, err);
  return { success: false, error: FAILED };
};

/** Where the links stand, for the card. */
export async function getMyShareLinks(): Promise<ShareLinksState> {
  const own = await me();
  return own ? readState(own.interpreterId) : { status: "not_linked" };
}

/** Makes a link and returns its address, shown once. */
export async function createShareLink(input: { label: string; days: number }): Promise<ShareLinkChange> {
  const own = await me();
  if (!own) return { success: false, error: NOT_LINKED };
  const locked = await proLockMessage(own.interpreterId);
  if (locked) return { success: false, error: locked };
  const parsed = createShareLinkSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const { label, days } = parsed.data;
  const token = generateFeedToken();
  let linkId: string;
  try {
    if (!(await hasWeeklyHours(own.interpreterId))) return { success: false, error: NO_HOURS };
    const made = await createLink({ interpreterId: own.interpreterId, label, tokenHash: hashFeedToken(token), expiresAt: new Date(Date.now() + days * DAY_MS) });
    if (!made.ok) return { success: false, error: LIMIT };
    linkId = made.id;
  } catch (err) {
    return fail(err, "createShareLink");
  }
  await writeAuditLog({ userId: own.session.user.id, userEmail: own.session.user.email ?? null, action: "availability_link_created", details: `linkId=${linkId}; days=${days}` });
  // The link exists now: its address must reach the interpreter even if the list cannot be read again.
  return { success: true, state: await readState(own.interpreterId), url: `${getBaseUrl()}/open-times/${token}` };
}

/** Turns one link off: its address answers as not available from then on. */
export async function revokeShareLink(input: { linkId: string }): Promise<ShareLinkChange> {
  const own = await me();
  if (!own) return { success: false, error: NOT_LINKED };
  const parsed = revokeShareLinkSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: GONE };
  const { linkId } = parsed.data;
  try {
    if (!(await revokeLink(own.interpreterId, linkId))) return { success: false, error: GONE };
  } catch (err) {
    return fail(err, "revokeShareLink");
  }
  await writeAuditLog({ userId: own.session.user.id, userEmail: own.session.user.email ?? null, action: "availability_link_revoked", details: `linkId=${linkId}` });
  return { success: true, state: await readState(own.interpreterId) };
}
