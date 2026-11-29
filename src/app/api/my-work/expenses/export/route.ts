import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { UNAUTHORIZED, requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { expenseLinesCsv, expenseSummaryCsv } from "@/lib/expenseCsv";
import { applyExpenseFilters, parseExpenseExportQuery } from "@/lib/expenseFilters";
import { summarizeYear } from "@/lib/expenses";
import { readExpenseSources } from "@/lib/expenseSources";
import { readExpenses } from "@/lib/expensesStore";
import { logError } from "@/lib/logError";

/**
 * GET /api/my-work/expenses/export?year=YYYY: the signed-in interpreter's own expenses for one tax year as a CSV download. By default the
 * line items (narrowed by `category` and `q`, as the page shows them); with `report=summary`, the year's category and mileage totals.
 * The interpreter id comes from the session only. An unknown year, report or category is a 400, never a different file; a database without
 * 0018 is a 503. Never cached. The audit log records the year, the report and a row count, never an amount or a description.
 */

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(request: Request) {
  let own;
  try {
    own = await requireInterpreter();
  } catch (err) {
    const unauthorized = err instanceof Error && err.message === UNAUTHORIZED;
    return new NextResponse(unauthorized ? "Sign in to export your expenses." : "Not allowed", { status: unauthorized ? 401 : 403, headers: NO_STORE });
  }
  const query = parseExpenseExportQuery(new URL(request.url).searchParams);
  if (!query.ok) return new NextResponse(query.error, { status: 400, headers: NO_STORE });

  try {
    const all = await readExpenses(own.interpreterId);
    const { jobs, miles } = await readExpenseSources(own.interpreterId);
    const lines = applyExpenseFilters(all, query.year, query.filters);
    const summary = summarizeYear(all, miles, query.year);
    const body = query.report === "summary" ? expenseSummaryCsv(summary) : expenseLinesCsv(lines, jobs);
    await writeAuditLog({
      userId: own.session.user.id,
      userEmail: own.session.user.email ?? null,
      action: "expenses_exported",
      details: `year=${query.year}; report=${query.report}; rows=${query.report === "summary" ? summary.count : lines.length}`,
    });
    const file = query.report === "summary" ? `terpdesk-expense-summary-${query.year}.csv` : `terpdesk-expenses-${query.year}.csv`;
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file}"`,
        "X-Content-Type-Options": "nosniff",
        ...NO_STORE,
      },
    });
  } catch (err) {
    if (isMissingTable(err)) return new NextResponse("Expenses are not set up on this database yet.", { status: 503, headers: NO_STORE });
    logError("expensesExport", err);
    return new NextResponse("We could not export your expenses. Please try again.", { status: 500, headers: NO_STORE });
  }
}
