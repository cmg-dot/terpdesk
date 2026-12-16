import type { Kpis } from "@/lib/platform/accounts";
import { relativeTime } from "@/lib/notificationView";

/** The six numbers at the top of /platform. */
export function KpiStrip({ kpis, now, presenceNote }: { kpis: Kpis; now: Date; presenceNote: boolean }) {
  const tiles: { label: string; value: string; hint?: string; live?: boolean }[] = [
    { label: "Online now", value: String(kpis.onlineNow), live: kpis.onlineNow > 0, hint: presenceNote ? "No activity recorded yet" : "Seen in the last 5 minutes" },
    { label: "Active 24h", value: String(kpis.active24h), hint: "Seen since this time yesterday" },
    { label: "Interpreter logins", value: String(kpis.interpreterLogins), hint: "Registered accounts" },
    { label: "Email-only", value: String(kpis.emailOnly), hint: "Roster profiles with no login" },
    { label: "Pro · trial", value: `${kpis.pro} · ${kpis.trial}`, hint: "Paying, including past due" },
    { label: "Last inbound email", value: kpis.lastInboundAt ? relativeTime(kpis.lastInboundAt.toISOString(), now) : "None yet", hint: "Agency intake mailbox" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl border border-gray-200 bg-white px-4 py-3.5">
          <dt className="flex items-center gap-1.5 text-xs font-medium text-gray-600">
            {t.live && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />}
            {t.label}
          </dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-[var(--ink)]">{t.value}</dd>
          {t.hint && <dd className="mt-0.5 text-xs leading-snug text-gray-600">{t.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}
