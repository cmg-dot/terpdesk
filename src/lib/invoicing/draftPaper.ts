import { draftPreview } from "@/lib/invoicing/preview";
import type { InvoiceDetail, PayerView } from "@/lib/invoicing/types";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

/**
 * The draft the builder is making, in the shape the invoice preview draws, so the live paper and the saved draft come from one component.
 * Every amount is draftPreview's, which is the server's arithmetic. The business details are not part of it: the preview takes them itself.
 */
export function draftPaper(payer: PayerView | null, jobs: readonly PersonalJobView[], selectedIds: readonly string[], signoffs: Readonly<Record<string, SignoffMeta>>): InvoiceDetail {
  const { lines, totals } = draftPreview(payer, jobs, selectedIds);
  return {
    id: "draft",
    status: "draft",
    payerId: payer?.id ?? "",
    paidOn: null,
    frozen: null,
    payer,
    ...totals,
    lines: lines.map(({ job, amounts }, position) => ({
      id: job.id,
      personalJobId: job.id,
      position,
      startsAt: job.startsAt,
      endsAt: job.endsAt,
      timeZone: job.timeZone,
      setting: job.setting,
      ...amounts,
      signoff: signoffs[job.id] ?? null,
    })),
  };
}
