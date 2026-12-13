"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/db";
import { confidentialityFormSignatures, confidentialityFormVersions } from "@/db/confidentialitySchema";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { writeAuditLog } from "@/lib/audit";
import { requireInterpreter, requireRole } from "@/lib/auth/guards";
import { agreementSha256 } from "@/lib/confidentiality/hash";
import { effectivePeriodFor, nextPeriod, periodKeyFor, periodLabel, statusFor, versionInForce } from "@/lib/confidentiality/rules";
import type { ConfidentialityStatus, FormEffect } from "@/lib/confidentiality/rules";
import { loadRoster, loadSignatures, loadVersions } from "@/lib/confidentiality/store";
import { DEFAULT_AGREEMENT_BODY, DEFAULT_AGREEMENT_TITLE } from "@/lib/confidentiality/template";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { logError } from "@/lib/logError";
import { notifyAgencyAdmins } from "@/lib/notifications";

/**
 * The six-monthly confidentiality agreement (Phase 41, Batch 3; lib/confidentiality/). Interpreters read and sign the text in force; staff
 * publish new texts. Signatures and versions are insert-only (migration 0024's trigger refuses any change). Never blocks offers or bookings.
 */

export interface MyConfidentiality {
  /** False when migration 0024 is not applied to this database. */
  setUp: boolean;
  status: ConfidentialityStatus | null;
  periodKey: string;
  periodLabel: string;
  version: { id: string; title: string; body: string; textSha256: string } | null;
  signedAt: string | null;
}

export async function getMyConfidentiality(): Promise<MyConfidentiality> {
  const now = new Date();
  const key = periodKeyFor(now);
  const empty: MyConfidentiality = { setUp: false, status: null, periodKey: key, periodLabel: periodLabel(key), version: null, signedAt: null };
  let interpreterId: string;
  try {
    ({ interpreterId } = await requireInterpreter());
  } catch {
    return empty;
  }
  try {
    const versions = await loadVersions(DEFAULT_AGENCY_ID);
    if (!versions) return empty;
    const version = versionInForce(versions, key);
    const [member] = await loadRoster(DEFAULT_AGENCY_ID, interpreterId);
    if (!version || !member) return { ...empty, setUp: true };
    const signatures = await loadSignatures(DEFAULT_AGENCY_ID, key, [interpreterId]);
    const mine = signatures.find((s) => s.formVersionId === version.id);
    return {
      ...empty,
      setUp: true,
      status: statusFor({ now, version, signatures, rosterSince: member.createdAt }),
      version: { id: version.id, title: version.title, body: version.body, textSha256: version.textSha256 },
      signedAt: mine ? mine.agreedAt.toISOString() : null,
    };
  } catch (err) {
    logError("getMyConfidentiality", err);
    return empty;
  }
}

/** Only the status, for the sidebar on every interpreter page (the agreement's full text stays on the server). */
export async function getMyConfidentialityStatus(): Promise<ConfidentialityStatus | null> {
  return (await getMyConfidentiality()).status;
}

const signSchema = z.object({
  versionId: z.string().uuid(),
  textSha256: z.string().regex(/^[0-9a-f]{64}$/),
  typedName: z.string().trim().min(2).max(120),
  agreed: z.literal(true),
});

export type SignResult = { success: true; signedAt: string } | { success: false; error: string };

export async function signConfidentiality(input: z.input<typeof signSchema>): Promise<SignResult> {
  let interpreterId: string;
  try {
    ({ interpreterId } = await requireInterpreter());
  } catch {
    return { success: false, error: "Please sign in as an interpreter to sign the agreement." };
  }
  const parsed = signSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Type your full name and check \"I agree\" to sign." };
  const { versionId, textSha256, typedName } = parsed.data;
  try {
    const now = new Date();
    const key = periodKeyFor(now);
    const versions = await loadVersions(DEFAULT_AGENCY_ID);
    if (!versions) return { success: false, error: "The agreement isn't set up yet. Please try again later." };
    const version = versionInForce(versions, key);
    // Only the text in force now, exactly as it was shown (the page may have been open across a new publish).
    if (!version || version.id !== versionId || version.textSha256 !== textSha256) {
      return { success: false, error: "The agreement changed. Reload the page to read the current version." };
    }
    const [member] = await loadRoster(DEFAULT_AGENCY_ID, interpreterId);
    if (!member) return { success: false, error: "This agreement is for interpreters on the agency's roster." };

    const h = headers();
    const ipAddress = (h.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64);
    const userAgent = (h.get("user-agent") ?? "").slice(0, 400);
    await db
      .insert(confidentialityFormSignatures)
      .values({ agencyId: DEFAULT_AGENCY_ID, interpreterId, formVersionId: version.id, periodKey: key, textSha256: version.textSha256, typedName, ipAddress, userAgent })
      // Signing twice (a double click, two tabs) keeps the first signature.
      .onConflictDoNothing();

    const name = (await getInterpreterDisplayName(interpreterId)) || typedName;
    await notifyAgencyAdmins({
      type: "system",
      title: "Confidentiality agreement signed",
      message: `${name} signed the confidentiality agreement for ${periodLabel(key)}.`,
      href: `/interpreters/${interpreterId}`,
    });
    await writeAuditLog({ action: "confidentiality_signed", details: `interpreterId=${interpreterId}; versionId=${version.id}; period=${key}` });
    return { success: true, signedAt: now.toISOString() };
  } catch (err) {
    logError("signConfidentiality", err);
    return { success: false, error: "We couldn't save your signature. Please try again." };
  }
}

export interface ConfidentialityAdmin {
  setUp: boolean;
  current: { title: string; body: string; publishedAt: string; publishedByName: string; effectivePeriodLabel: string } | null;
  /** A newer text waiting for the next period, if any. */
  upcoming: { title: string; effectivePeriodLabel: string } | null;
  template: { title: string; body: string };
}

export async function getConfidentialityAdmin(): Promise<ConfidentialityAdmin> {
  const template = { title: DEFAULT_AGREEMENT_TITLE, body: DEFAULT_AGREEMENT_BODY };
  try {
    await requireRole("agency");
  } catch {
    return { setUp: false, current: null, upcoming: null, template };
  }
  try {
    const versions = await loadVersions(DEFAULT_AGENCY_ID);
    if (!versions) return { setUp: false, current: null, upcoming: null, template };
    const key = periodKeyFor(new Date());
    const current = versionInForce(versions, key);
    // What will really be in force next period (a newer immediate text can replace one that was waiting), shown only when it differs.
    const next = versionInForce(versions, nextPeriod(key));
    const upcoming = next && next.id !== current?.id ? next : null;
    return {
      setUp: true,
      current: current
        ? { title: current.title, body: current.body, publishedAt: current.publishedAt.toISOString(), publishedByName: current.publishedByName, effectivePeriodLabel: periodLabel(current.effectivePeriod) }
        : null,
      upcoming: upcoming ? { title: upcoming.title, effectivePeriodLabel: periodLabel(upcoming.effectivePeriod) } : null,
      template,
    };
  } catch (err) {
    logError("getConfidentialityAdmin", err);
    return { setUp: false, current: null, upcoming: null, template };
  }
}

const publishSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(20).max(50000),
  effect: z.enum(["next_cycle", "immediate"]),
});

export async function publishConfidentialityForm(input: { title: string; body: string; effect: FormEffect }): Promise<{ success: true } | { success: false; error: string }> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: "Only agency staff can publish the agreement." };
  }
  const parsed = publishSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Give the agreement a title and its full text (at least 20 characters)." };
  const { title, body, effect } = parsed.data;
  try {
    const versions = await loadVersions(DEFAULT_AGENCY_ID);
    if (!versions) return { success: false, error: "The agreement isn't set up on this database yet (migration 0024)." };
    const now = new Date();
    await db.insert(confidentialityFormVersions).values({
      agencyId: DEFAULT_AGENCY_ID,
      title,
      body,
      textSha256: agreementSha256(title, body),
      effect,
      effectivePeriod: effectivePeriodFor(effect, now, versions.length > 0),
      publishedBy: session.user.id,
      publishedByName: (session.user.name ?? session.user.email ?? "Staff").slice(0, 200),
    });
    await writeAuditLog({ userId: session.user.id, action: "confidentiality_published", details: `effect=${effect}` });
    return { success: true };
  } catch (err) {
    logError("publishConfidentialityForm", err);
    return { success: false, error: "We couldn't publish the agreement. Please try again." };
  }
}
