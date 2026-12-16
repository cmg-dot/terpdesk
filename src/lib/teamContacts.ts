import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, offers, requests } from "@/db/schema";
import { getInterpreterDisplayName } from "@/lib/displayName";
import type { CopyTeam } from "@/lib/jobCopyText";
import { isActivePosition, positionCount, positionOfOffer, positionOrdinal } from "@/lib/positions";

/**
 * The other interpreters booked on a team job (read only). The caller has already checked that `interpreterId` holds an accepted
 * booking on the job: the app's session action (app/actions/teamContacts.ts) or the magic link (lib/jobDetailsAccess.ts).
 * Nothing about the client or the job is returned. SERVER ONLY.
 */

export interface TeamContact {
  name: string;
  email: string;
  /** Their "Position N" on the job. */
  positionOrdinal: number;
}

/** Teammates whose booking is accepted on an active position, in position order. `data` is the job's `requests.data`. */
export async function teammatesOn(requestId: string, interpreterId: string, data: unknown): Promise<TeamContact[]> {
  const others = await db
    .select({ offerId: offers.id, interpreterId: offers.interpreterId, email: interpreters.email })
    .from(offers)
    .innerJoin(interpreters, eq(interpreters.id, offers.interpreterId))
    .where(and(eq(offers.requestId, requestId), eq(offers.status, "accepted"), ne(offers.interpreterId, interpreterId)));

  const offerPositions = (data as { offerPositions?: unknown } | null)?.offerPositions;
  const team: TeamContact[] = [];
  for (const other of others) {
    const position = positionOfOffer(offerPositions, other.offerId);
    if (!isActivePosition(data, position)) continue;
    const name = (await getInterpreterDisplayName(other.interpreterId)) ?? "Team interpreter";
    team.push({ name, email: other.email, positionOrdinal: positionOrdinal(data, position) });
  }
  return team.sort((a, b) => a.positionOrdinal - b.positionOrdinal);
}

/** The magic link's "Team" line for Copy job details: the job's positions and the teammates' names (never their email). Null when solo. */
export async function copyTeamFor(requestId: string, interpreterId: string): Promise<CopyTeam | null> {
  const [row] = await db.select({ data: requests.data }).from(requests).where(eq(requests.id, requestId)).limit(1);
  const positions = positionCount(row?.data);
  if (positions < 2) return null;
  return { positions, names: (await teammatesOn(requestId, interpreterId, row?.data)).map((member) => member.name) };
}
