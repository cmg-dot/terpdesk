import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExpenseView, RelatedJob, TaxMiles } from "@/lib/expenses";
import type { ExpensesData } from "@/lib/expensesData";

(globalThis as { React?: typeof React }).React = React;

const EM_DASH = String.fromCharCode(0x2014);
const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), "utf8");
const REQ = "22222222-2222-4222-8222-222222222222";
const expense = (i: number, over: Partial<ExpenseView> = {}): ExpenseView => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, spentOn: "2026-03-10", category: "parking_tolls", amountCents: 1850,
  description: `Garage ${i}`, link: "", createdAt: `2026-03-10T00:00:${String(i % 60).padStart(2, "0")}.000Z`, ...over,
});
const jobs: RelatedJob[] = [{ key: `request:${REQ}`, kind: "agency", date: "2026-03-09", title: "Capitol Clinic" }];
const miles: TaxMiles = {
  agency: { status: "ok", approved: [{ date: "2026-01-05", miles: 30.5 }], pending: [{ date: "2026-02-02", miles: 12 }] },
  personal: { status: "ok", items: [{ date: "2026-11-20", miles: 20 }] },
};
const ok = (expenses: ExpenseView[], over: Partial<TaxMiles> = {}): ExpensesData => ({ status: "ok", expenses, jobs, miles: { ...miles, ...over }, today: "2026-11-29" });

const tab = async (initialData: ExpensesData | null) => {
  const { ExpensesTab } = await import("@/components/myWork/expenses/ExpensesTab");
  return renderToStaticMarkup(React.createElement(ExpensesTab, { active: true, initialData }));
};

describe("the Expenses tab", () => {
  it("opens with the private banner", async () => {
    assert.ok((await tab(ok([]))).includes("Private to you. Agencies never see this."));
  });
  it("loading, not set up, not linked and error each say so (only error offers Try again)", async () => {
    assert.ok((await tab(null)).includes("Loading your expenses"));
    const missing = await tab({ status: "not_ready" });
    assert.ok(missing.includes("not set up on this database yet") && !missing.includes("Try again") && !missing.includes("Add expense"));
    assert.ok((await tab({ status: "not_linked" })).includes("Connect your interpreter profile"));
    assert.ok((await tab({ status: "error" })).includes("Try again"));
  });
  it("with nothing logged: the year, a zero summary, the miles, Add and Summary CSV, and no toolbar or line export", async () => {
    const html = await tab(ok([]));
    assert.ok(html.includes("2026 summary") && html.includes("No expenses logged for 2026 yet") && html.includes("Add expense"));
    for (const label of ["Parking &amp; Tolls", "CEU / Training", "Equipment", "Dues &amp; Insurance", "Other"]) assert.ok(html.includes(label), label);
    assert.ok(html.includes('data-export="summary"') && html.includes("year=2026&amp;report=summary"));
    assert.ok(!html.includes('data-export="lines"') && !html.includes("data-expense-toolbar"));
  });
  it("shows miles apart and combined, the note under them, the pending miles and the notice", async () => {
    const html = await tab(ok([expense(1)]));
    assert.ok(html.includes("30.5 mi") && html.includes("20.0 mi") && html.includes("50.5 mi"));
    assert.ok(html.indexOf("data-miles-note") > html.indexOf('data-miles="Combined"'), "the note is under the combined total");
    assert.ok(html.includes("upcoming jobs are not counted") && html.includes("counts twice"));
    assert.ok(html.includes("12.0 mi reported to agencies and not yet approved, not counted."));
    assert.ok(html.includes("Not tax advice. terpDESK applies no mileage rate") && html.includes("pays back to you may not be deductible"));
  });
  it("says Miles unavailable for a source that could not be read, and for the combined figure", async () => {
    const html = await tab(ok([], { personal: { status: "not_ready" } }));
    assert.equal((html.match(/Miles unavailable/g) ?? []).length, 2);
    assert.ok(html.includes("Not set up on this database yet.") && html.includes("30.5 mi"));
  });
  it("ten cards a page with the pager, toolbar and a line export carrying the year", async () => {
    const html = await tab(ok(Array.from({ length: 14 }, (_, i) => expense(i + 1))));
    assert.equal((html.match(/data-expense="/g) ?? []).length, 10);
    assert.ok(html.includes("Showing 14 of 14") && html.includes("Showing 1-10 of 14") && html.includes("Page 1 of 2"));
    assert.ok(html.includes('aria-label="Search expenses"') && html.includes("All categories") && html.includes("Newest first"));
    assert.ok(html.includes('href="/api/my-work/expenses/export?year=2026"') && html.includes("Export CSV, 14 expenses shown"));
    assert.ok(html.includes("$259.00"), "the year's total");
  });
  it("a card shows the amount, date, category and its related job on screen", async () => {
    const html = await tab(ok([expense(1, { link: `request:${REQ}` })]));
    assert.ok(html.includes("$18.50") && html.includes("Agency job, Mar 9, 2026: Capitol Clinic") && html.includes("Edit") && html.includes("Delete"));
  });
});

describe("My work's two tabs", () => {
  const render = async (initialView: "jobs" | "expenses") => {
    const { MyWorkTabs } = await import("@/components/myWork/MyWorkTabs");
    return renderToStaticMarkup(React.createElement(MyWorkTabs, { initialView, jobs: React.createElement("p", null, "JOBS PANEL") }));
  };
  it("opens Jobs unless the address asks for Expenses, and keeps both panels mounted", async () => {
    const first = await render("jobs");
    assert.ok(/id="my-work-view-jobs"[^>]*aria-selected="true"/.test(first));
    assert.ok(/id="my-work-panel-expenses"[^>]*hidden=""/.test(first) && first.includes("JOBS PANEL"));
    const other = await render("expenses");
    assert.ok(/id="my-work-panel-jobs"[^>]*hidden=""/.test(other) && other.includes("JOBS PANEL"));
  });
  it("the page puts the no-earnings sentence inside the Jobs tab and reads ?view=expenses", () => {
    const page = read("src", "app", "(interpreter)", "my-work", "page.tsx");
    assert.ok(page.indexOf("No rates or earnings are kept") > page.indexOf("jobs={"), "inside the Jobs panel");
    assert.equal(page.match(/No rates or earnings are kept/g)?.length, 1);
    assert.match(page, /searchParams\?\.view === "expenses"/);
  });
  it("switching tabs rewrites the address only, so the page is not re-run on the server", () => {
    const tabs = read("src", "components", "myWork", "MyWorkTabs.tsx");
    assert.match(tabs, /writeAddress\(next === "expenses"/);
    assert.ok(!tabs.includes("window.history.replaceState("), "Next wraps that one and treats a new query string as a navigation");
    assert.match(read("src", "hooks", "useWebsiteRequestFilters.ts"), /History\.prototype\.replaceState\.call/);
  });
  it("a dropdown pick reaches its form at once, never in a transition, so Save cannot send the old value", () => {
    const dropdown = read("src", "components", "ui", "Dropdown.tsx");
    assert.ok(!/useTransition|startTransition|startPicking/.test(dropdown));
    assert.match(dropdown, /setOpen\(false\);\s*\n\s*onChange\(option\.value\);/);
  });
  it("the / shortcut leaves a search in a hidden panel alone", () => {
    assert.match(read("src", "hooks", "useSlashToFocus.ts"), /if \(!field \|\| field\.closest\("\[hidden\]"\)\) return;\s*\n\s*event\.preventDefault\(\);/);
  });
});

describe("how the tab is built", () => {
  it("uses the theme tokens, honours reduced motion, and has no any, no em-dash and no file over 300 lines", () => {
    const files = [
      ...readdirSync(join(process.cwd(), "src", "components", "myWork", "expenses")).map((f) => ["src", "components", "myWork", "expenses", f]),
      ["src", "components", "myWork", "MyWorkTabs.tsx"], ["src", "app", "(interpreter)", "my-work", "page.tsx"],
      ["src", "lib", "expenses.ts"], ["src", "lib", "expenseCsv.ts"], ["src", "lib", "expenseFilters.ts"], ["src", "lib", "expenseSources.ts"], ["src", "lib", "expensesStore.ts"],
      ["src", "lib", "expensesData.ts"], ["src", "lib", "validation", "expense.ts"], ["src", "app", "actions", "expenses.ts"],
      ["src", "app", "api", "my-work", "expenses", "export", "route.ts"], ["src", "db", "expenseSchema.ts"],
    ];
    let all = "";
    for (const parts of files) {
      const source = read(...parts);
      all += source;
      assert.ok(source.split("\n").length <= 300, `${parts.join("/")} is over 300 lines`);
      assert.ok(!source.includes(EM_DASH), `${parts.join("/")} has an em-dash`);
      assert.ok(!/:\s*any\b|\bas any\b|<any>/.test(source), `${parts.join("/")} has an any`);
    }
    for (const token of ["--forest", "--tint", "--surface", "--pill", "--accent"]) assert.ok(all.includes(`var(${token}`), `uses ${token}`);
    assert.ok(all.includes("useHoursMotion") && all.includes("motion-reduce:"));
  });
  it("no agency-side code reads the expenses table", () => {
    const walk = (dir: string[]): string[] =>
      readdirSync(join(process.cwd(), ...dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk([...dir, e.name]) : [[...dir, e.name].join("/")]));
    const readers = walk(["src"]).filter((f) => /\.tsx?$/.test(f) && readFileSync(join(process.cwd(), f), "utf8").includes("interpreterExpenses"));
    assert.deepEqual(readers.sort(), ["src/app/actions/expenses.ts", "src/db/expenseSchema.ts", "src/lib/expensesStore.ts"]);
  });
});
