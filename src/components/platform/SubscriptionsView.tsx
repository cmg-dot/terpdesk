import type { SubscriptionRow } from "@/lib/platform/accounts";
import { formatDay, proLabel } from "@/lib/platform/accounts";
import type { ProLabel } from "@/lib/platform/accounts";
import { relativeTime } from "@/lib/notificationView";
import { ProPill } from "@/components/platform/ui";

type Row = SubscriptionRow & { name: string; email: string };
const ORDER: ProLabel[] = ["Pro", "Trial", "Cancelling", "Past due", "Ended"];

/** Who has started Interpreter Pro, and where each subscription stands in Stripe. Never card or payment details. */
export function SubscriptionsView({ rows, now }: { rows: Row[]; now: Date }) {
  const labelled = rows.map((r) => ({ ...r, label: proLabel(r) }));
  const started = labelled.filter((r) => r.label !== "Free");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {ORDER.map((label) => (
          <span key={label} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white py-1 pl-1 pr-3 text-[13px] text-gray-700">
            <ProPill label={label} />
            <span className="font-semibold tabular-nums text-gray-900">{started.filter((r) => r.label === label).length}</span>
          </span>
        ))}
      </div>

      {started.length === 0 ? (
        <p className="rounded-2xl border border-gray-200 bg-white px-5 py-8 text-center text-sm text-gray-600">No one has started Interpreter Pro yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {started.map((r) => (
            <li key={r.interpreterId} className="grid gap-2 px-4 py-3 text-[13px] sm:grid-cols-[minmax(0,1.6fr)_auto_minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-gray-900">{r.name}</p>
                <p className="truncate text-gray-600">{r.email}</p>
              </div>
              <div><ProPill label={r.label} /></div>
              <p className="text-gray-700">
                {r.label === "Past due" && r.pastDueSince
                  ? `Past due since ${formatDay(r.pastDueSince)}`
                  : r.currentPeriodEnd
                    ? `${r.label === "Cancelling" || r.label === "Ended" ? "Ends" : r.label === "Trial" ? "Trial ends" : "Renews"} ${formatDay(r.currentPeriodEnd)}`
                    : "No period yet"}
              </p>
              <p className="text-gray-600 sm:text-right">Updated {relativeTime(r.updatedAt.toISOString(), now)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
