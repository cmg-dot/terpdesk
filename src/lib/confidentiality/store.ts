import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { confidentialityFormSignatures, confidentialityFormVersions } from "@/db/confidentialitySchema";
import { agencyInterpreters, interpreters } from "@/db/schema";
import { isMissingTable } from "@/lib/billing/store";
import { periodKeyFor, statusFor, versionInForce } from "@/lib/confidentiality/rules";
import type { ConfidentialityStatus, FormEffect, PeriodKey } from "@/lib/confidentiality/rules";

/**
 * Reads for the confidentiality agreement (migration 0024). A database without the migration answers "not set up" (null) instead of
 * throwing, so every page that shows a badge or a card keeps working. SERVER ONLY.
 */

export interface VersionRow {
  id: string;
  title: string;
  body: string;
  textSha256: string;
  effect: FormEffect;
  effectivePeriod: PeriodKey;
  publishedAt: Date;
  publishedByName: string;
}

/** Every published text, newest first; null when 0024 is not applied. */
export async function loadVersions(agencyId: string): Promise<VersionRow[] | null> {
  try {
    const rows = await db
      .select({
        id: confidentialityFormVersions.id,
        title: confidentialityFormVersions.title,
        body: confidentialityFormVersions.body,
        textSha256: confidentialityFormVersions.textSha256,
        effect: confidentialityFormVersions.effect,
        effectivePeriod: confidentialityFormVersions.effectivePeriod,
        publishedAt: confidentialityFormVersions.publishedAt,
        publishedByName: confidentialityFormVersions.publishedByName,
      })
      .from(confidentialityFormVersions)
      .where(eq(confidentialityFormVersions.agencyId, agencyId))
      .orderBy(desc(confidentialityFormVersions.publishedAt));
    return rows.map((r) => ({ ...r, effect: r.effect === "immediate" ? "immediate" : "next_cycle" }));
  } catch (err) {
    if (isMissingTable(err)) return null;
    throw err;
  }
}

export interface SignatureFacts {
  interpreterId: string;
  formVersionId: string;
  periodKey: PeriodKey;
  agreedAt: Date;
}

/** This period's signatures (for some interpreters, or all). */
export async function loadSignatures(agencyId: string, periodKey: PeriodKey, interpreterIds?: readonly string[]): Promise<SignatureFacts[]> {
  if (interpreterIds && interpreterIds.length === 0) return [];
  return db
    .select({
      interpreterId: confidentialityFormSignatures.interpreterId,
      formVersionId: confidentialityFormSignatures.formVersionId,
      periodKey: confidentialityFormSignatures.periodKey,
      agreedAt: confidentialityFormSignatures.agreedAt,
    })
    .from(confidentialityFormSignatures)
    .where(and(
      eq(confidentialityFormSignatures.agencyId, agencyId),
      eq(confidentialityFormSignatures.periodKey, periodKey),
      interpreterIds ? inArray(confidentialityFormSignatures.interpreterId, [...interpreterIds]) : undefined,
    ));
}

export interface RosterMember {
  interpreterId: string;
  name: string;
  email: string;
  userId: string | null;
  /** When they joined the roster: someone who joins mid-period gets their 14 days from then. */
  createdAt: Date;
}

/** Approved, active roster interpreters (optionally just one). */
export async function loadRoster(agencyId: string, interpreterId?: string): Promise<RosterMember[]> {
  return db
    .select({ interpreterId: agencyInterpreters.interpreterId, name: interpreters.name, email: interpreters.email, userId: interpreters.userId, createdAt: agencyInterpreters.createdAt })
    .from(agencyInterpreters)
    .innerJoin(interpreters, eq(interpreters.id, agencyInterpreters.interpreterId))
    .where(and(
      eq(agencyInterpreters.agencyId, agencyId),
      eq(agencyInterpreters.status, "approved"),
      eq(agencyInterpreters.isActive, true),
      interpreterId ? eq(agencyInterpreters.interpreterId, interpreterId) : undefined,
    ));
}

/**
 * Signed / Due / Overdue for each roster interpreter with a login (a shadow profile can't sign in terpDESK, so it gets none). Empty when
 * 0024 is not applied or nothing is published yet.
 */
export async function rosterConfidentiality(agencyId: string, now: Date = new Date()): Promise<Map<string, ConfidentialityStatus>> {
  const result = new Map<string, ConfidentialityStatus>();
  const versions = await loadVersions(agencyId);
  if (!versions) return result;
  const key = periodKeyFor(now);
  const version = versionInForce(versions, key);
  if (!version) return result;
  const roster = (await loadRoster(agencyId)).filter((m) => m.userId);
  const signatures = await loadSignatures(agencyId, key, roster.map((m) => m.interpreterId));
  for (const member of roster) {
    const status = statusFor({ now, version, signatures: signatures.filter((s) => s.interpreterId === member.interpreterId), rosterSince: member.createdAt });
    if (status) result.set(member.interpreterId, status);
  }
  return result;
}
