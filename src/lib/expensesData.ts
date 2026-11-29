import { eq } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "@/db";
import { interpreterProfiles } from "@/db/schema";
import { requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import type { ExpenseView } from "@/lib/expenses";
import { readExpenseSources } from "@/lib/expenseSources";
import type { ExpenseSources } from "@/lib/expenseSources";
import { readExpenses } from "@/lib/expensesStore";
import { logError } from "@/lib/logError";
import { getIanaZone } from "@/utils/timezone";

/**
 * What the Expenses tab needs, for the signed-in interpreter only (plain server code, called by the tab's loader action):
 *  - "ok": their expenses, related jobs, miles and today's date in their profile's time zone;
 *  - "not_ready": the table from migration 0018 is not on this database yet, so the tab says so instead of failing the page;
 *  - "not_linked": the login is not linked to an interpreter profile yet;
 *  - "error": anything else (logged by code only; nothing the interpreter typed is printed).
 */
export type ExpensesData =
  | ({ status: "ok"; expenses: ExpenseView[]; today: string } & ExpenseSources)
  | { status: "not_ready" | "not_linked" | "error" };

export async function loadExpenses(): Promise<ExpensesData> {
  let interpreterId: string;
  try {
    ({ interpreterId } = await requireInterpreter());
  } catch {
    return { status: "not_linked" };
  }
  try {
    const expenses = await readExpenses(interpreterId);
    const [sources, [profile]] = await Promise.all([
      readExpenseSources(interpreterId),
      db.select({ timeZone: interpreterProfiles.timeZone }).from(interpreterProfiles).where(eq(interpreterProfiles.interpreterId, interpreterId)).limit(1),
    ]);
    const today = formatInTimeZone(new Date(), getIanaZone(profile?.timeZone ?? "America/Los_Angeles"), "yyyy-MM-dd");
    return { status: "ok", expenses, today, ...sources };
  } catch (err) {
    if (isMissingTable(err)) return { status: "not_ready" };
    logError("loadExpenses", err);
    return { status: "error" };
  }
}
