import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { availabilityExceptions, availabilityRules, availabilityShares, busyBlocks, interpreterProfiles, interpreters, offers, requests } from "@/db/schema";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { ensureAvailabilityTables } from "@/lib/availability/ensureTables";
import { bookingOverlaps, fitFromException, fitFromRules, localWindow } from "@/lib/availability/fitRules";
import { isUuid } from "@/lib/availability/ids";
import { aliasesFor } from "@/lib/availability/mockIds";
import { interpretersWithPersonalJob } from "@/lib/availability/personalJobConflict";
import type { InterpreterFitStatus } from "@/lib/interpreterFit";
import { logError } from "@/lib/logError";
import { rosterMemberIds } from "@/lib/rosterMember";
import { getIanaZone } from "@/utils/timezone";

/**
 * The fit check (actions/interpreterFit.ts, checkInterpreterFit) for many interpreters at once: the same tiers in the same order and
 * the same rules (fitRules.ts), with at most nine reads however long the roster is. Each tier asks only about the people the tier before
 * left undecided, so nobody off the roster has a calendar read, and nobody with a clash has their sharing or hours read.
 *
 * SERVER ONLY. The caller has already checked that the signed-in user is agency staff.
 */

export interface FitJob {
  startsAt: Date;
  endsAt: Date;
  jobTimeZone?: string;
  excludeRequestId?: string;
}

/** One interpreter and every id their availability may be saved under (their own, plus a demo placeholder id). */
interface Person {
  id: string;
  ids: string[];
}

const idsOf = (people: readonly Person[]): string[] => people.flatMap((p) => p.ids);

/** Rows by the interpreter they belong to; `of` gathers a person's rows, their own id's first. */
function owned<T extends { interpreterId: string }>(rows: readonly T[]): { of: (person: Person) => T[] } {
  const byId = new Map<string, T[]>();
  for (const row of rows) {
    const list = byId.get(row.interpreterId);
    if (list) list.push(row);
    else byId.set(row.interpreterId, [row]);
  }
  return { of: (person) => person.ids.flatMap((id) => byId.get(id) ?? []) };
}

async function withAliases(ids: readonly string[]): Promise<Person[]> {
  let known: { id: string; email: string | null }[] = [];
  try {
    // The same read, with the same limit, as resolveInterpreterIds makes for one id.
    known = await db.select({ id: interpreters.id, email: interpreters.email }).from(interpreters).limit(50);
  } catch {}
  return ids.map((id) => ({ id, ids: [id, ...aliasesFor(id, known)] }));
}

/** Who is booked elsewhere, blocked or on a job of their own during the window. */
async function withClash(people: readonly Person[], job: FitJob): Promise<Set<string>> {
  const databaseIds = idsOf(people).filter(isUuid);
  const [bookings, busy, personal] = await Promise.all([
    db
      .select({ interpreterId: offers.interpreterId, requestId: offers.requestId, reqStatus: requests.status, reqData: requests.data, reqCreatedAt: requests.createdAt })
      .from(offers)
      .innerJoin(requests, eq(offers.requestId, requests.id))
      .where(and(inArray(offers.interpreterId, databaseIds), eq(offers.status, "accepted"))),
    db
      .select({ interpreterId: busyBlocks.interpreterId })
      .from(busyBlocks)
      .where(and(inArray(busyBlocks.interpreterId, idsOf(people)), lt(busyBlocks.startsAt, job.endsAt), gt(busyBlocks.endsAt, job.startsAt))),
    interpretersWithPersonalJob(databaseIds, job.startsAt, job.endsAt),
  ]);
  const booked = owned(bookings);
  const blocked = owned(busy);
  const isBooked = (person: Person): boolean => {
    try {
      return booked.of(person).some((row) => bookingOverlaps(row, job.startsAt, job.endsAt, job.excludeRequestId));
    } catch (error) {
      // A schedule that cannot be read is never called free.
      logError("availability conflict lookup", error);
      return true;
    }
  };
  return new Set(people.filter((p) => isBooked(p) || blocked.of(p).length > 0 || p.ids.some((id) => personal.has(id))).map((p) => p.id));
}

/** The last three tiers, for people who share their availability: hours given, and whether they cover the job. */
async function byHours(people: readonly Person[], job: FitJob): Promise<Map<string, InterpreterFitStatus>> {
  const profiles = owned(await db.select().from(interpreterProfiles).where(inArray(interpreterProfiles.interpreterId, idsOf(people))));
  const timed = people.map((person) => {
    const zone = getIanaZone(profiles.of(person)[0]?.timeZone || job.jobTimeZone || "America/Los_Angeles");
    return { person, window: localWindow(job.startsAt, job.endsAt, zone) };
  });
  const dates = Array.from(new Set(timed.map((t) => t.window.date)));
  const exceptions = owned(
    await db.select().from(availabilityExceptions).where(and(inArray(availabilityExceptions.interpreterId, idsOf(people)), inArray(availabilityExceptions.onDate, dates))),
  );

  const result = new Map<string, InterpreterFitStatus>();
  const weekly = timed.filter(({ person, window }) => {
    const exception = exceptions.of(person).find((row) => row.onDate === window.date);
    if (exception) result.set(person.id, fitFromException(exception, window));
    return !exception;
  });
  if (weekly.length === 0) return result;

  const weekdays = Array.from(new Set(weekly.map((t) => t.window.weekday)));
  const rules = owned(
    await db.select().from(availabilityRules).where(and(inArray(availabilityRules.interpreterId, idsOf(weekly.map((t) => t.person))), inArray(availabilityRules.weekday, weekdays))),
  );
  for (const { person, window } of weekly) result.set(person.id, fitFromRules(rules.of(person).filter((r) => r.weekday === window.weekday), window));
  return result;
}

async function readFits(ids: readonly string[], job: FitJob): Promise<Map<string, InterpreterFitStatus>> {
  await ensureAvailabilityTables();
  const everyone = await withAliases(ids);
  const rostered = await rosterMemberIds(idsOf(everyone));
  const result = new Map<string, InterpreterFitStatus>();
  /** Gives the people a tier rules out their answer, and returns the rest. */
  const rule = (people: readonly Person[], out: (person: Person) => boolean, fit: InterpreterFitStatus): Person[] =>
    people.filter((person) => {
      if (!out(person)) return true;
      result.set(person.id, fit);
      return false;
    });

  const members = rule(everyone, (p) => !p.ids.some((id) => rostered.has(id)), "not_shared");
  if (members.length === 0) return result;
  const clashing = await withClash(members, job);
  const free = rule(members, (p) => clashing.has(p.id), "unavailable");
  if (free.length === 0) return result;
  const shares = owned(
    await db
      .select({ interpreterId: availabilityShares.interpreterId, enabled: availabilityShares.enabled })
      .from(availabilityShares)
      .where(and(inArray(availabilityShares.interpreterId, idsOf(free)), eq(availabilityShares.agencyId, DEFAULT_AGENCY_ID))),
  );
  const sharing = rule(free, (p) => !shares.of(p).some((share) => share.enabled), "not_shared");
  if (sharing.length === 0) return result;
  (await byHours(sharing, job)).forEach((fit, id) => result.set(id, fit));
  return result;
}

/**
 * The answers for the database ids in the list, when there are at least two. Empty when there is nothing to gain, or when a read failed:
 * the caller then asks person by person, so a calendar that cannot be read costs only its own interpreter. Demo placeholder ids (and
 * anything else that is not a database id as the database writes it) are always left to the person-by-person check.
 */
export async function bulkInterpreterFits(interpreterIds: readonly string[], job: FitJob): Promise<Map<string, InterpreterFitStatus>> {
  const ids = Array.from(new Set(interpreterIds.filter((id) => isUuid(id) && id === id.toLowerCase())));
  if (ids.length < 2) return new Map();
  try {
    return await readFits(ids, job);
  } catch (error) {
    logError("availability batch lookup", error);
    return new Map();
  }
}
