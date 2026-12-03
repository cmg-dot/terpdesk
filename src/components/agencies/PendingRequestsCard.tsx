import type { RequestRow } from "@/lib/connectionRequests";

const PILL: Record<RequestRow["label"], string> = {
  "Waiting for approval": "bg-[#F3F2EE] text-slate-500",
  Declined: "bg-red-50 text-red-600",
};

/** The requests the interpreter has sent that the agency has not approved. Drawn only when there is one. */
export function PendingRequestsCard({ rows, agencyName }: { rows: RequestRow[]; agencyName: (agencyId: string) => string }) {
  if (rows.length === 0) return null;
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-6 md:p-8">
      <h2 className="mb-6 text-[19px] font-semibold text-[var(--ink)]">Pending requests</h2>
      <div className="space-y-0">
        {rows.map((row, i) => (
          <div key={row.id} className={`flex flex-col gap-4 py-4 sm:flex-row sm:items-center ${i !== 0 ? "border-t border-gray-100" : ""}`}>
            <span className="text-[15px] font-medium text-[var(--ink)]">{agencyName(row.agencyId)}</span>
            <span className={`w-fit rounded-full px-3 py-1 text-[11px] font-semibold ${PILL[row.label]}`}>{row.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
