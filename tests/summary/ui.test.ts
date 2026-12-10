import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PeriodFigures } from "@/lib/summary/quarters";
import type { SummarySources } from "@/lib/summary/load";

(globalThis as { React?: typeof React }).React = React;

/** The summary screen: each card's figures or why they are missing, the set-aside line, the page's copy, the My work link, isolation. */

const root = process.cwd();
const OK: SummarySources = { invoices: "ok", expenses: "ok", agencyMiles: "ok", personalMiles: "ok" };
const FIG: PeriodFigures = { incomeCents: 35050, paidCount: 2, expenseCents: 2500, expenseCount: 3, agencyMiles: 12.4, personalMiles: 8.6, combinedMiles: 21 };

before(() => {
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/summary", useRouter: () => ({ refresh: () => undefined, push: () => undefined }), useSearchParams: () => new URLSearchParams() } });
});

const card = async (over: Record<string, unknown> = {}) => {
  const { PeriodCard } = await import("@/components/myWork/summary/PeriodCard");
  return renderToStaticMarkup(React.createElement(PeriodCard, { title: "Q1", subtitle: "Jan–Mar", figures: FIG, state: "past", empty: false, sources: OK, setAside: null, ...over } as never));
};
const row = (html: string, name: string) => new RegExp(`data-row="${name}"[\\s\\S]*?</div>\\s*</div>`).exec(html)?.[0] ?? "";

describe("PeriodCard", () => {
  it("a quarter card shows its three figures", async () => {
    const html = await card();
    assert.ok(row(html, "income").includes("$350.50") && row(html, "income").includes("2 paid"), row(html, "income"));
    assert.ok(row(html, "expenses").includes("$25.00") && row(html, "expenses").includes("3 logged"));
    assert.ok(row(html, "miles").includes("21.0 mi") && row(html, "miles").includes("Agency 12.4 · Personal 8.6"));
    for (const label of ["Collected from your invoices", "Expenses logged", "Counted miles"]) assert.ok(html.includes(label), label);
  });
  it("unavailable sources say why", async () => {
    const none = { ...FIG, incomeCents: null, expenseCents: null, personalMiles: null, combinedMiles: null };
    const notReady = await card({ figures: none, sources: { ...OK, invoices: "not_ready", expenses: "not_ready", personalMiles: "not_ready" } });
    assert.ok(row(notReady, "income").includes("Invoices not set up yet") && !row(notReady, "income").includes("$0.00"));
    assert.ok(row(notReady, "expenses").includes("Expenses not set up yet"));
    assert.ok(row(notReady, "miles").includes("Miles unavailable"));
    const failed = await card({ figures: none, sources: { ...OK, invoices: "error", expenses: "error" } });
    assert.ok(row(failed, "income").includes("Could not be loaded."));
  });
  it("future and current quarters", async () => {
    const future = await card({ state: "future", empty: true });
    assert.ok(future.includes("Not started") && !future.includes("data-row="));
    assert.ok((await card({ state: "future", empty: false })).includes('data-row="income"'));
    assert.ok((await card({ state: "current" })).includes("This quarter"));
  });
  it("the set-aside line", async () => {
    const html = await card({ figures: { ...FIG, incomeCents: 420000 }, setAside: { basisPoints: 2500, shown: "25" } });
    assert.ok(row(html, "set-aside").includes("25% of $4,200.00 collected = $1,050.00"), row(html, "set-aside"));
    assert.ok(html.includes("Your own estimate. Not tax advice."));
    assert.ok(!(await card()).includes('data-row="set-aside"'));
  });
});

describe("review fixes", () => {
  it("the year card states what its set-aside is: the sum of the quarters, not a percentage of the year that may differ by a cent", async () => {
    const html = await card({ title: "2026 total", subtitle: "Whole year", figures: { ...FIG, incomeCents: 3003 }, setAside: { basisPoints: 3333, shown: "33.33", amountCents: 1002 } });
    const line = row(html, "set-aside");
    assert.ok(line.includes("$10.02") && line.includes("Sum of the four quarters at 33.33%"), line);
    assert.ok(!line.includes("collected = $10.02"), "never a false equation");
  });
  it("Nothing recorded only when every source was read", async () => {
    const { summarizeQuarters } = await import("@/lib/summary/quarters");
    const summary = summarizeQuarters({ year: 2026, today: "2026-05-14", invoices: null, expenses: null, miles: { agency: { status: "ok", approved: [], pending: [] }, personal: { status: "ok", items: [] } } });
    const { QuarterlySummary } = await import("@/components/myWork/summary/QuarterlySummary");
    const draw = (sources: SummarySources) => renderToStaticMarkup(React.createElement(QuarterlySummary, { data: { status: "ok", year: 2026, years: [2026], today: "2026-05-14", summary, sources, unpaidSent: null } }));
    assert.ok(!draw({ ...OK, invoices: "not_ready", expenses: "error" }).includes("Nothing recorded"));
  });
});

describe("set-aside storage", () => {
  it("storage that throws only means not remembered", async () => {
    const { readStored, writeStored } = await import("@/hooks/useSetAsidePercent");
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } } as unknown as Storage;
    assert.equal(readStored(broken), "");
    assert.doesNotThrow(() => writeStored(broken, "25"));
    assert.doesNotThrow(() => writeStored(broken, ""));
    const map = new Map<string, string>();
    const memory = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) } as unknown as Storage;
    writeStored(memory, "25");
    assert.equal(readStored(memory), "25");
    writeStored(memory, "");
    assert.equal(readStored(memory), "");
  });
});

describe("what is remembered", () => {
  it("only a valid percentage or an empty field is saved, so a reload never opens on an error", async () => {
    const { readStored, writeStored } = await import("@/hooks/useSetAsidePercent");
    const map = new Map<string, string>();
    const memory = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) } as unknown as Storage;
    writeStored(memory, "25");
    for (const bad of ["abc", "100.01", "-1", "12.345", "."]) {
      writeStored(memory, bad);
      assert.equal(readStored(memory), "25", `"${bad}" keeps the last valid value`);
    }
    writeStored(memory, "22.5");
    assert.equal(readStored(memory), "22.5");
    writeStored(memory, "");
    assert.equal(readStored(memory), "", "clearing the field forgets it");
  });
});

describe("the page", () => {
  it("no em dash anywhere on the page", async () => {
    const { summarizeQuarters } = await import("@/lib/summary/quarters");
    const summary = summarizeQuarters({ year: 2026, today: "2026-05-14", invoices: [], expenses: [], miles: { agency: { status: "ok", approved: [], pending: [] }, personal: { status: "ok", items: [] } } });
    const { QuarterlySummary } = await import("@/components/myWork/summary/QuarterlySummary");
    const html = renderToStaticMarkup(React.createElement(QuarterlySummary, { data: { status: "ok", year: 2026, years: [2026, 2025], today: "2026-05-14", summary, sources: OK, unpaidSent: null } }));
    assert.ok(!html.includes(String.fromCharCode(0x2014)));
    assert.ok(html.includes("Nothing recorded for 2026 yet."));
    assert.ok(html.includes("+ Estimate a set-aside") && !html.includes('id="summary-set-aside"'), "closed by default");
    assert.ok(html.includes("Not tax advice."), "the existing tax notice");
  });
  it("the unpaid hint", async () => {
    const { UnpaidHint } = await import("@/components/myWork/summary/UnpaidHint");
    const hint = (count: number | null) => renderToStaticMarkup(React.createElement(UnpaidHint, { count }));
    const one = hint(1);
    assert.ok(one.includes("1 invoice sent but not marked paid. Income counts an invoice once it is marked paid.") && one.includes("data-unpaid-hint"), one);
    assert.match(one, /<a[^>]*href="\/my-work\/invoices"[^>]*>Go to invoices<\/a>/);
    assert.ok(hint(3).includes("3 invoices sent but not marked paid."));
    assert.equal(hint(0), "");
    assert.equal(hint(null), "");
  });
  it("the hint sits above the quarters on the page", async () => {
    const { summarizeQuarters } = await import("@/lib/summary/quarters");
    const summary = summarizeQuarters({ year: 2026, today: "2026-05-14", invoices: [], expenses: [], miles: { agency: { status: "ok", approved: [], pending: [] }, personal: { status: "ok", items: [] } } });
    const { QuarterlySummary } = await import("@/components/myWork/summary/QuarterlySummary");
    const html = renderToStaticMarkup(React.createElement(QuarterlySummary, { data: { status: "ok", year: 2026, years: [2026], today: "2026-05-14", summary, sources: OK, unpaidSent: 2 } }));
    assert.ok(html.indexOf("data-unpaid-hint") > -1 && html.indexOf("data-unpaid-hint") < html.indexOf('data-period="Q1"'));
  });
  it("the set-aside field is blank", async () => {
    const { SetAsideField } = await import("@/components/myWork/summary/SetAsideControl");
    const { parseSetAside } = await import("@/lib/summary/setAside");
    const field = (text: string) => renderToStaticMarkup(React.createElement(SetAsideField, { text, parsed: parseSetAside(text), onChange: () => undefined, onRemove: () => undefined, autoFocus: false }));
    const html = field("");
    const input = /<input[^>]*id="summary-set-aside"[^>]*>/.exec(html)?.[0] ?? "";
    assert.ok(input.includes('value=""') && !/\splaceholder=/.test(input), input);
    assert.ok(html.includes("Set aside (optional)") && html.includes("Your own percentage, saved in this browser. Your own estimate. Not tax advice."));
    assert.match(html, /<button[^>]*aria-label="Remove the set-aside"[^>]*>Remove<\/button>/);
    const bad = field("abc");
    assert.ok(bad.includes('role="alert"') && bad.includes('aria-invalid="true"'));
  });
  it("the intro says what the page is for", () => {
    const page = readFileSync(join(root, "src/app/(interpreter)/my-work/summary/page.tsx"), "utf8");
    assert.ok(page.includes("Your freelance money by quarter: what you were paid on your invoices, what you spent, and miles driven. Handy when you set money aside for taxes or meet your accountant. Private to you: agencies never see it."));
    assert.ok(!page.includes("What you collected, spent and drove"));
  });
  it("My work links to Summary outside the tab list", async () => {
    const { MyWorkTabs } = await import("@/components/myWork/MyWorkTabs");
    const html = renderToStaticMarkup(React.createElement(MyWorkTabs, { initialView: "jobs", jobs: React.createElement("div") }));
    const tablist = /<div[^>]*role="tablist"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
    assert.ok(html.includes('href="/my-work/summary"') && !tablist.includes('href="/my-work/summary"'));
  });
});

describe("isolation", () => {
  it("agency code never imports the summary", () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.(ts|tsx)$/.test(n) ? [join(dir, n)] : []));
    const dirs = ["src/app/(dashboard)", "src/lib/billing", "src/components/billing", "src/app/api/billing", "src/app/api/intake", "src/app/api/verification-pdf", "src/lib/verificationPdf", "src/components/requests", "src/components/features", "src/components/interpreters"];
    const offenders = dirs.flatMap((d) => walk(join(root, d))).filter((f) => /@\/lib\/summary|@\/components\/myWork\/summary/.test(readFileSync(f, "utf8")));
    assert.deepEqual(offenders, []);
  });
});
