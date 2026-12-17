import { normalizeProviderOne } from "@/lib/providerOne";

/**
 * The client conflict / do-not-assign list's shared pieces (migration 0026). The reason is one of a fixed set, never free text, so no
 * client detail can be written into it. Outside the job page the WA # is shown masked. Pure: safe for server and client.
 */

export const CLIENT_BLOCK_REASON_LABEL = {
  conflict_of_interest: "Conflict of interest",
  client_preference: "Client preference",
  agency_decision: "Agency decision",
  other: "Other",
} as const;

export type ClientBlockReason = keyof typeof CLIENT_BLOCK_REASON_LABEL;

export const CLIENT_BLOCK_REASONS = Object.keys(CLIENT_BLOCK_REASON_LABEL) as ClientBlockReason[];

export const isClientBlockReason = (value: unknown): value is ClientBlockReason => typeof value === "string" && value in CLIENT_BLOCK_REASON_LABEL;

/** interpreterId -> the reason they are on this job's client's list (null when no reason was given). */
export type ClientConflicts = Record<string, ClientBlockReason | null>;

/** "•••••6789WA": the last six characters only (the bullets alone for a value that short). "" stays "". */
export function maskProviderOne(value: string): string {
  const wa = normalizeProviderOne(value);
  if (wa === "") return "";
  return wa.length > 6 ? `•••••${wa.slice(-6)}` : "•••••";
}
