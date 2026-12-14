/**
 * Whether a job has a physical place that a booked interpreter needs to see, whatever its format. A virtual job can still
 * have one (a meeting held on Zoom with a room, an address and a parking code for people attending in person), so the
 * format alone never hides the place. A bare venue name does not count: on a virtual job it is usually just "Virtual".
 * Pure.
 */

type Loose = Record<string, unknown>;

const present = (value: unknown): boolean => typeof value === "string" && value.trim() !== "";

export const PHYSICAL_PLACE_KEYS = ["address", "building", "floor", "room", "parking", "entrance"] as const;

export function hasPhysicalPlace(onsite: unknown): boolean {
  const place = (typeof onsite === "object" && onsite !== null ? onsite : {}) as Loose;
  return PHYSICAL_PLACE_KEYS.some((key) => present(place[key]));
}

/**
 * A street address: it has a number besides the ZIP ("1115 Washington St SE", "PO Box 12"). A city, state and ZIP alone ("Lacey Lacey,
 * Washington 98503", the host's city on a virtual state form) is not somewhere to go.
 */
export const isStreetAddress = (address: unknown): boolean =>
  typeof address === "string" && /\d/.test(address.replace(/\b\d{5}(?:-\d{4})?\b/g, ""));

/** Somewhere to go, for deciding a job's format (lib/jobFormat.ts): a building, floor, room, entrance or parking note, or a street address. */
export function hasStreetPlace(onsite: unknown): boolean {
  const place = (typeof onsite === "object" && onsite !== null ? onsite : {}) as Loose;
  return PHYSICAL_PLACE_KEYS.some((key) => key !== "address" && present(place[key])) || isStreetAddress(place.address);
}
