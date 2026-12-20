import { positionIdOf, positionOrdinal, readPositions } from "@/lib/positions";

/**
 * Who was booked on a cancelled job ("Previously booked: William Ross", Josie 2026-12-20), for the staff job page and the Requests list.
 * A booking closed by the cancellation reads "cancelled" (only cancelling or voiding a job sets it; "Remove booking" sets "withdrawn"), and
 * older cancellations left it "accepted". The position is named only on a job with more than one. Staff only. Pure.
 */

export interface PreviousBooking {
  name: string;
  /** "Position N" in the job's own numbering; null on a one-position job. */
  position: number | null;
}

interface OfferLike {
  status?: unknown;
  state?: unknown;
  interpreterName?: unknown;
  positionIndex?: unknown;
}

const WAS_BOOKED = new Set(["cancelled", "accepted"]);

export function previouslyBooked(input: { cancelled: boolean; data: unknown; offers: readonly OfferLike[] }): PreviousBooking[] {
  if (!input.cancelled) return [];
  const team = readPositions(input.data).ids.length > 1;
  const seen = new Set<string>();
  const list: PreviousBooking[] = [];
  for (const offer of input.offers) {
    if (!WAS_BOOKED.has(String(offer.status ?? offer.state ?? ""))) continue;
    const name = typeof offer.interpreterName === "string" && offer.interpreterName.trim() ? offer.interpreterName.trim() : "Unknown interpreter";
    const position = team ? positionOrdinal(input.data, positionIdOf(offer.positionIndex)) : null;
    const key = `${position ?? ""}|${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ name, position });
  }
  return list.sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name));
}

/** "Previously booked: William Ross (Position 1), Jane Doe (Position 2)", or "" when nobody was booked. */
export function previouslyBookedText(list: readonly PreviousBooking[] | undefined): string {
  if (!list || list.length === 0) return "";
  return `Previously booked: ${list.map((b) => (b.position === null ? b.name : `${b.name} (Position ${b.position})`)).join(", ")}`;
}
