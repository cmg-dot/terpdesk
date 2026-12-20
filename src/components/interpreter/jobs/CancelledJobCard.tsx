import Link from "next/link";
import { CalendarX } from "lucide-react";
import { CancellationPill } from "@/components/interpreter/jobs/CancellationPill";
import type { Job } from "@/context/InterpreterJobsContext";
import { jobDateLine } from "@/lib/interpreterJobDate";
import { readFiledCancellation } from "@/lib/cancellationFiled";

/**
 * A booking the agency cancelled. Without a verdict (a voided or returned job) the card is plain: its details and prep materials are no
 * longer available, so it is not a link. Otherwise it says "Cancelled · billable" or "Cancelled · not billable", and a billable one opens the job page,
 * where the cancellation form (or, on a State job, the ODHH Verification Form) is.
 */
export function CancelledJobCard({ job }: { job: Job }) {
  const verdict = job.cancellation ?? null;
  if (!verdict) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-4 w-full">
        <div className="flex items-start justify-between gap-3 mb-1">
          <div className="text-[11px] font-bold tracking-wider text-[var(--sage)] uppercase leading-6">{jobDateLine(job)}</div>
          <span className="inline-flex h-6 items-center gap-1 bg-gray-100 text-gray-600 text-[11px] font-medium px-2.5 rounded-full whitespace-nowrap shrink-0">
            <CalendarX className="h-3 w-3" aria-hidden="true" />
            Cancelled
          </span>
        </div>
        <h3 className="font-semibold text-[var(--ink)] mb-1">{job.title}</h3>
        <p className="text-sm text-[var(--sage)]">The agency cancelled this appointment. You are no longer booked.</p>
      </div>
    );
  }

  const filed = readFiledCancellation(job.hoursSubmission) !== null;
  const body = (
    <>
      <div className="flex items-start justify-between gap-3 mb-1">
        <div className="text-xs font-bold tracking-wider text-[var(--sage)] uppercase leading-6">{jobDateLine(job)}</div>
        <CancellationPill billable={verdict.billable} />
      </div>
      <h3 className="font-semibold text-[var(--ink)] mb-1">{job.title}</h3>
      <p className="text-sm text-[var(--sage)]">
        {verdict.billable
          ? filed
            ? "The agency cancelled this appointment with short notice. You have submitted your cancellation form."
            : job.isStateJob
              ? "The agency cancelled this appointment with short notice. Report it on the ODHH Verification Form."
              : "The agency cancelled this appointment with short notice. Open it to submit your cancellation form."
          : "The agency cancelled this appointment with enough notice. You are no longer booked."}
      </p>
    </>
  );

  return verdict.billable ? (
    <Link href={`/jobs/${job.id}`} className="block bg-white rounded-2xl border border-amber-300 p-4 w-full hover:shadow-md transition-shadow" data-cancelled-billable="">
      {body}
    </Link>
  ) : (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 w-full">{body}</div>
  );
}
