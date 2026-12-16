import { Building2, KeyRound } from "lucide-react";
import type { AgencyRow } from "@/lib/platform/details";
import { formatDay } from "@/lib/platform/accounts";
import { relativeTime } from "@/lib/notificationView";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-gray-600">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums text-gray-900">{value}</dd>
    </div>
  );
}

/** One card per agency: its roster, whether a join code is live (never the code), its jobs and its last inbound email. */
export function AgenciesView({ agencies, now }: { agencies: AgencyRow[]; now: Date }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {agencies.map((a) => (
        <section key={a.id} aria-labelledby={`agency-${a.id}`} className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--tint)] text-[var(--tint-ink)]">
              <Building2 className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h3 id={`agency-${a.id}`} className="truncate text-[15px] font-semibold text-[var(--ink)]">{a.name}</h3>
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-[13px] text-gray-600">
                <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                {a.joinCodeUntil ? `Join code active until ${formatDay(a.joinCodeUntil)}` : "No active join code"}
              </p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-gray-100 pt-4 sm:grid-cols-3">
            <Stat label="Approved" value={a.approved} />
            <Stat label="Pending" value={a.pending} />
            <Stat label="Archived" value={a.archived} />
            <Stat label="Jobs" value={a.jobs ? a.jobs.total : "n/a"} />
            <Stat label="Jobs, last 30 days" value={a.jobs ? a.jobs.last30 : "n/a"} />
            <Stat label="Last inbound email" value={a.lastInboundAt ? relativeTime(a.lastInboundAt.toISOString(), now) : "None"} />
          </dl>
        </section>
      ))}
    </div>
  );
}
