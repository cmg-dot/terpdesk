"use server";

import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { interpreterExpenses } from "@/db/expenseSchema";
import { writeAuditLog } from "@/lib/audit";
import { requireInterpreter } from "@/lib/auth/guards";
import { proLockMessage } from "@/lib/subscription/service";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { linkOf, toExpenseView } from "@/lib/expenses";
import type { ExpenseView } from "@/lib/expenses";
import { loadExpenses } from "@/lib/expensesData";
import type { ExpensesData } from "@/lib/expensesData";
import { checkRelatedJob } from "@/lib/expensesStore";
import { logError } from "@/lib/logError";
import { MAX_EXPENSES, RELATED_JOB_DAYS, parseExpense } from "@/lib/validation/expense";
import type { ExpenseFieldErrors, ExpenseInput } from "@/lib/validation/expense";

/**
 * An interpreter's private expense records. Every action starts with requireInterpreter() and works only on rows where interpreter_id is
 * the signed-in interpreter's own: an id from the browser never widens that. The audit log gets the action and the id, never an amount, a
 * description or the related job.
 */

export type SaveExpenseResult = { success: true; expense: ExpenseView } | { success: false; error: string; fieldErrors?: ExpenseFieldErrors };
export type DeleteExpenseResult = { success: true } | { success: false; error: string };

const idSchema = z.string().uuid();
const NOT_LINKED = "Connect your interpreter profile (use the link we emailed you) before logging expenses.";
const NOT_FOUND = "We could not find that expense. It may have been deleted already.";
const NOT_READY = "Expenses are not set up on this database yet. Please check back soon.";
const TOO_MANY = `You have reached the limit of ${MAX_EXPENSES.toLocaleString("en-US")} expenses. Delete some to add more.`;
const GENERIC_FAILURE = "We could not save that. Please try again.";
const LINK_PROBLEMS = {
  not_yours: "Choose one of your own jobs.",
  too_far: `That job is more than ${RELATED_JOB_DAYS} days from this date. Choose another, or none.`,
} as const;

const me = async () => {
  try {
    return await requireInterpreter();
  } catch {
    return null;
  }
};
type Own = NonNullable<Awaited<ReturnType<typeof me>>>;
const audit = (own: Own, action: string, details: string) =>
  writeAuditLog({ userId: own.session.user.id, userEmail: own.session.user.email ?? null, action, details });

/** The signed-in interpreter's expenses, related jobs and miles, or why not. The tab calls it each time it is opened. */
export async function loadMyExpenses(): Promise<ExpensesData> {
  return loadExpenses();
}

/** Adds an expense, or updates one of the interpreter's own when `id` is given. */
export async function saveExpense(input: ExpenseInput & { id?: string }): Promise<SaveExpenseResult> {
  const own = await me();
  if (!own) return { success: false, error: NOT_LINKED };
  const locked = await proLockMessage(own.interpreterId);
  if (locked) return { success: false, error: locked };
  const parsed = parseExpense(input);
  if (!parsed.ok) return { success: false, error: parsed.error, fieldErrors: parsed.fieldErrors };
  const values = parsed.data;
  const mine = eq(interpreterExpenses.interpreterId, own.interpreterId);
  const id = input.id;

  try {
    // An expense whose job and date are both unchanged keeps its link as it is (the job may have been moved since).
    let unchanged = false;
    if (id !== undefined) {
      if (!idSchema.safeParse(id).success) return { success: false, error: NOT_FOUND };
      const [stored] = await db.select().from(interpreterExpenses).where(and(eq(interpreterExpenses.id, id), mine)).limit(1);
      if (!stored) return { success: false, error: NOT_FOUND };
      unchanged = stored.spentOn === values.spentOn && linkOf(stored) === parsed.link;
    }
    if (!unchanged) {
      const check = await checkRelatedJob(own.interpreterId, values, values.spentOn);
      if (check !== "ok") return { success: false, error: LINK_PROBLEMS[check], fieldErrors: { link: LINK_PROBLEMS[check] } };
    }
    let saved;
    if (id !== undefined) {
      [saved] = await db.update(interpreterExpenses).set({ ...values, updatedAt: new Date() }).where(and(eq(interpreterExpenses.id, id), mine)).returning();
      if (!saved) return { success: false, error: NOT_FOUND };
    } else {
      const [row] = await db.select({ total: count() }).from(interpreterExpenses).where(mine);
      if (Number(row?.total ?? 0) >= MAX_EXPENSES) return { success: false, error: TOO_MANY };
      [saved] = await db.insert(interpreterExpenses).values({ interpreterId: own.interpreterId, ...values }).returning();
      if (!saved) return { success: false, error: GENERIC_FAILURE };
    }
    await audit(own, id !== undefined ? "expense_updated" : "expense_created", `expenseId=${saved.id}`);
    return { success: true, expense: toExpenseView(saved) };
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: NOT_READY };
    logError("saveExpense", err);
    return { success: false, error: GENERIC_FAILURE };
  }
}

/** Deletes one of the interpreter's own expenses. Another interpreter's id, or an unknown one, is "not found". */
export async function deleteExpense(id: string): Promise<DeleteExpenseResult> {
  const own = await me();
  if (!own) return { success: false, error: NOT_LINKED };
  if (!idSchema.safeParse(id).success) return { success: false, error: NOT_FOUND };
  try {
    const removed = await db
      .delete(interpreterExpenses)
      .where(and(eq(interpreterExpenses.id, id), eq(interpreterExpenses.interpreterId, own.interpreterId)))
      .returning({ id: interpreterExpenses.id });
    if (removed.length === 0) return { success: false, error: NOT_FOUND };
    await audit(own, "expense_deleted", `expenseId=${id}`);
    return { success: true };
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: NOT_READY };
    logError("deleteExpense", err);
    return { success: false, error: GENERIC_FAILURE };
  }
}
