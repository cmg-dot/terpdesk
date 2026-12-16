import type { AccessLogRow } from "@/lib/platform/detailQueries";
import { relativeTime } from "@/lib/notificationView";
import { Card } from "@/components/platform/ui";

/** The latest 20 views of /platform: who, when, and what they looked at (in words; a search shows only as "searched"). */
export function AccessLog({ rows, now }: { rows: AccessLogRow[]; now: Date }) {
  return (
    <Card title="Platform access" aside="Latest 20 views">
      {rows.length === 0 ? (
        <p className="text-[13px] text-gray-600">No views recorded yet.</p>
      ) : (
        <ol className="divide-y divide-gray-100 text-[13px]">
          {rows.map((r, i) => (
            <li key={`${r.at.toISOString()}-${i}`} className="grid gap-0.5 py-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4">
              <span className="truncate font-medium text-gray-900">{r.email ?? "Unknown"}</span>
              <span className="text-gray-700">{r.summary}</span>
              <time dateTime={r.at.toISOString()} title={r.at.toLocaleString("en-US")} className="tabular-nums text-gray-600 sm:text-right">
                {relativeTime(r.at.toISOString(), now)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
