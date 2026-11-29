import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreterExpenses } from "@/db/expenseSchema";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { offers, requests } from "@/db/schema";
import { toExpenseView, withinWindow } from "@/lib/expenses";
import type { ExpenseView } from "@/lib/expenses";
import { personalRelatedJobs, requestDay } from "@/lib/expenseSources";
import { toPersonalJobView } from "@/lib/personalJobs";
import { MAX_EXPENSES } from "@/lib/validation/expense";
import type { JobLink } from "@/lib/validation/expense";

/**
 * Plain server code (not a Server Action): reads of an interpreter's expenses and the ownership check on a related job. Everything is
 * scoped to the interpreter id its CALLER took from the session (requireInterpreter), never from the browser.
 */
export async function readExpenses(interpreterId: string): Promise<ExpenseView[]> {
  const rows = await db
    .select()
    .from(interpreterExpenses)
    .where(eq(interpreterExpenses.interpreterId, interpreterId))
    .orderBy(desc(interpreterExpenses.spentOn), desc(interpreterExpenses.createdAt))
    .limit(MAX_EXPENSES);
  return rows.map(toExpenseView);
}

export type LinkCheck = "ok" | "not_yours" | "too_far";

/** A related job must be the interpreter's own personal job, or an agency job they accepted, within the window around the expense date. */
export async function checkRelatedJob(interpreterId: string, link: JobLink, spentOn: string): Promise<LinkCheck> {
  let date: string | null = null;
  if (link.personalJobId) {
    const [row] = await db
      .select()
      .from(interpreterPersonalJobs)
      .where(and(eq(interpreterPersonalJobs.id, link.personalJobId), eq(interpreterPersonalJobs.interpreterId, interpreterId)))
      .limit(1);
    date = row ? personalRelatedJobs([toPersonalJobView(row)])[0]?.date ?? null : null;
  } else if (link.requestId) {
    const [row] = await db
      .select({ createdAt: requests.createdAt, data: requests.data })
      .from(offers)
      .innerJoin(requests, eq(offers.requestId, requests.id))
      .where(and(eq(offers.interpreterId, interpreterId), eq(offers.requestId, link.requestId), eq(offers.status, "accepted")))
      .limit(1);
    date = row ? requestDay(row) : null;
  } else return "ok";
  if (!date) return "not_yours";
  return withinWindow(date, spentOn) ? "ok" : "too_far";
}
