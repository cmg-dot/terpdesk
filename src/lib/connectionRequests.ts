import type { MyConnection } from "@/app/actions/agencyConnections";

export type RequestLabel = "Waiting for approval" | "Declined";
export interface RequestRow {
  id: string;
  agencyId: string;
  label: RequestLabel;
}

/**
 * The requests an interpreter has sent that are not settled in their favour: waiting ones first, then declined ones. An approved
 * connection is listed under Connected, and one the agency removed (`revoked`) is listed nowhere: asking again reopens it as pending.
 */
export function requestRows(connections: MyConnection[]): RequestRow[] {
  const pick = (status: MyConnection["status"], label: RequestLabel): RequestRow[] =>
    connections.filter((c) => c.status === status).map((c) => ({ id: c.id, agencyId: c.agencyId, label }));
  return [...pick("pending", "Waiting for approval"), ...pick("rejected", "Declined")];
}
