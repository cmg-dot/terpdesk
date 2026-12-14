import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PICKER_JOBS, PICKER_SIGNOFFS, pickerJob } from "./pickerFixtures";
import { formatCents } from "@/lib/billing/money";
import { draftPreview } from "@/lib/invoicing/preview";
import type { PayerView } from "@/lib/invoicing/types";
import { personalJobWhen } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** The New invoice picker on screen: label first, month headings, 20 rows then Show more, the signed-off pills, and a draft's older ticked job in view. */

const LAPSED: ProView = { enforced: true, canUsePro: false, state: "free", trialDaysLeft: null, periodEnd: null, trialUsed: true };
const payer: PayerView = { id: "p1", name: "Cascade Community Clinic", address: "400 Pine Ave", reference: "", hourlyCents: 9500, minimumMinutes: 120, roundingMinutes: 15, mileageRateTenths: 700, terms: "net_30", archived: false };

before(() => {
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices/new", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});

const builder = async (selected: string[] = [], jobs: PersonalJobView[] = PICKER_JOBS, pro: ProView | null = null): Promise<string> => {
  const { DraftBuilder } = await import("@/components/invoices/DraftBuilder");
  const { ProProvider } = await import("@/components/subscription/ProContext");
  const el = React.createElement(DraftBuilder, {
    payers: [payer], jobs, settings: null, signoffs: PICKER_SIGNOFFS, state: { payerId: "p1", selected, saving: false, error: "" },
    setPayer: () => undefined, toggle: () => undefined, save: async () => undefined, onAddPayer: () => undefined,
  } as never);
  return renderToStaticMarkup(pro ? React.createElement(ProProvider, { pro }, el) : el);
};
const rows = (html: string): number => (html.match(/data-job-row="/g) ?? []).length;
const rowOf = (html: string, id: string): string => new RegExp(`data-job-row="${id}"[\\s\\S]*?</li>`).exec(html)?.[0] ?? "";

describe("the job picker", () => {
  it("label first, then the date", async () => {
    const html = await builder();
    const row = rowOf(html, "job-0");
    assert.ok(row.includes("Dr. Lee follow-up") && row.includes(personalJobWhen(PICKER_JOBS[0])), row);
    assert.ok(row.indexOf("Dr. Lee follow-up") < row.indexOf(personalJobWhen(PICKER_JOBS[0])));
    const bare = pickerJob(Date.UTC(2026, 10, 29, 19, 0), 99, "");
    const unlabelled = rowOf(await builder([], [bare]), "job-99");
    assert.ok(unlabelled.includes(personalJobWhen(bare)) && !unlabelled.includes("data-job-label"), unlabelled);
  });
  it("months and the first 20", async () => {
    const html = await builder();
    assert.equal(rows(html), 20);
    assert.ok(html.includes('data-month="2026-11"') && html.includes('data-month="2026-10"') && !html.includes('data-month="2026-09"'));
    assert.ok(html.includes("November 2026") && html.includes("October 2026"));
    assert.match(html, /data-show-more=""[^>]*>\s*Show 20 more \(25 left\)/);
  });
  it("filter pills with counts", async () => {
    const html = await builder();
    assert.match(html, /data-signed-filter="all"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-signed-filter="all"/);
    for (const [key, label, count] of [["all", "All", 45], ["signed", "Signed off", 3], ["unsigned", "Not signed off", 42]] as const) {
      assert.match(html, new RegExp(`data-signed-filter="${key}"[^>]*>[\\s\\S]*?${label}[\\s\\S]*?>${count}<`), key);
    }
  });
  it("search field", async () => {
    const html = await builder();
    assert.ok(html.includes('placeholder="Search label or setting"') && html.includes('aria-label="Search jobs to invoice"'));
  });
  it("a draft's older ticked job is shown and totalled", async () => {
    const id = PICKER_JOBS[30].id;
    const html = await builder([id]);
    assert.equal(rows(html), 31);
    assert.match(rowOf(html, id), /checked=""/);
    assert.ok(html.includes(formatCents(draftPreview(payer, PICKER_JOBS, [id]).totals.totalCents)));
    assert.match(html, /data-job-count=""[^>]*>1 of 100 jobs</);
  });
  it("lapsed Pro", async () => {
    const html = await builder([], PICKER_JOBS, LAPSED);
    assert.ok(html.includes('aria-label="Search jobs to invoice"') && html.includes('data-signed-filter="signed"'));
    const boxes = html.match(/<input type="checkbox"[^>]*>/g) ?? [];
    assert.equal(boxes.length, 20);
    assert.ok(boxes.every((b) => b.includes('disabled=""')));
  });
  it("no em dash", async () => {
    assert.ok(!(await builder()).includes(String.fromCharCode(0x2014)));
  });
});
