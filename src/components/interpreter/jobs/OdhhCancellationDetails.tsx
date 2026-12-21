"use client";

import { CopyButton } from "@/components/ui/CopyButton";
import { jobDateLine } from "@/lib/interpreterJobDate";
import type { DatedJob } from "@/lib/interpreterJobDate";
import type { OdhhCancellationReport } from "@/lib/odhhCancellationReport";

const NOT_RECORDED = "Not recorded. Ask the agency.";

/**
 * A billable cancelled State job: what the ODHH Verification Form asks for, in its order (Josie, 2026-12-21). Only what the server put
 * in the report (lib/odhhCancellationReport.ts) and the job's own schedule: never the meeting link, the client or the notes.
 */
export function OdhhCancellationDetails({ job, report }: { job: DatedJob; report: OdhhCancellationReport }) {
  const [date, times] = jobDateLine(job).split(" · ");
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: "Date", value: date },
    ...(times ? [{ label: "Scheduled time", value: times }] : []),
    { label: "Location", value: report.place },
    {
      label: "Service Request ID",
      value: report.srn ? (
        <span className="inline-flex items-center gap-1">
          <span className="font-mono tabular-nums">{report.srn}</span>
          <CopyButton text={report.srn} label="Service Request ID" />
        </span>
      ) : (
        NOT_RECORDED
      ),
    },
    { label: "Cancelled by", value: report.cancelledBy ?? NOT_RECORDED },
  ];

  return (
    <section data-odhh-details="" aria-labelledby="odhh-details-title" className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-left">
      <h3 id="odhh-details-title" className="text-[13px] font-semibold text-[var(--ink)]">For the ODHH Verification Form</h3>
      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-[14px] sm:grid-cols-[auto_1fr]">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-[13px] text-[var(--sage)] sm:pt-px">{row.label}</dt>
            <dd className="mb-1 break-words text-[var(--ink)] sm:mb-0">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
