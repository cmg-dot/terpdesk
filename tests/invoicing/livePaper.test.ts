import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, interpreter, reset, state } from "../availability/harness";
import { ME, payerRow, settingsRow } from "./fixtures";
import { formatCents } from "@/lib/billing/money";
import { draftPreview } from "@/lib/invoicing/preview";
import type { InvoiceDetail, PayerView } from "@/lib/invoicing/types";
import { personalJobWhen, toPersonalJobView } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** The builder shows the invoice live: the same amounts the server will save, sign-offs as text, a paper column from 1280 and a totals bar below. */

const LAPSED: ProView = { enforced: true, canUsePro: false, state: "free", trialDaysLeft: null, periodEnd: null, trialUsed: true };
const payer: PayerView = { id: "p1", name: "Cascade Community Clinic", address: "400 Pine Ave", reference: "", hourlyCents: 9500, minimumMinutes: 120, roundingMinutes: 15, mileageRateTenths: 700, terms: "net_30", archived: false };
const job = (n: number, minutes: number, miles: number | null = null): PersonalJobView =>
  toPersonalJobView({
    id: `job-${n}`, label: "a private label", setting: "Medical", startsAt: new Date(Date.UTC(2026, 10, n, 17, 0)), endsAt: new Date(Date.UTC(2026, 10, n, 17, 0) + minutes * 60_000), timeZone: "America/Los_Angeles",
    breakMinutes: 0, miles: miles === null ? null : String(miles), roundTrip: false, countedMiles: miles === null ? null : String(miles),
  });
const JOBS = [job(3, 61, 12.5), job(1, 150, 6.5), job(2, 30)];
const signed: SignoffMeta = { id: "s-1", jobId: "job-1", signerName: "Pat Lee", interpreterName: "", signedAt: "2026-11-01T19:35:00.000Z", hours: { startsAt: JOBS[1].startsAt, endsAt: JOBS[1].endsAt, breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical" } };
const SETTINGS = { businessName: "Morgan Vale ASL", address: "118 Alder Street", contact: "", paymentInstructions: "", nextNumber: 1 };

before(async () => {
  await install();
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices/new", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});
beforeEach(reset);

const paper = async (selected: string[], signoffs: Record<string, SignoffMeta> = {}, p: PayerView | null = payer): Promise<InvoiceDetail> =>
  (await import("@/lib/invoicing/draftPaper")).draftPaper(p, JOBS, selected, signoffs);
const preview = async (invoice: InvoiceDetail, over: Record<string, unknown> = {}): Promise<string> => {
  const { InvoicePreview } = await import("@/components/invoices/InvoicePreview");
  return renderToStaticMarkup(React.createElement(InvoicePreview, { invoice, settings: SETTINGS, ...over }));
};
const builder = async (selected: string[], pro: ProView | null = null): Promise<string> => {
  const { DraftBuilder } = await import("@/components/invoices/DraftBuilder");
  const { ProProvider } = await import("@/components/subscription/ProContext");
  const el = React.createElement(DraftBuilder, {
    payers: [payer], jobs: JOBS, settings: SETTINGS, signoffs: { "job-1": signed }, state: { payerId: "p1", selected, saving: false, error: "" },
    setPayer: () => undefined, toggle: () => undefined, save: async () => undefined, onAddPayer: () => undefined,
  } as never);
  return renderToStaticMarkup(pro ? React.createElement(ProProvider, { pro }, el) : el);
};

describe("draftPaper", () => {
  it("matches draftPreview under rounding and minimums", async () => {
    const ids = ["job-3", "job-1"];
    const live = await paper(ids);
    const expected = draftPreview(payer, JOBS, ids);
    assert.deepEqual([live.serviceCents, live.mileageCents, live.totalCents], [expected.totals.serviceCents, expected.totals.mileageCents, expected.totals.totalCents]);
    assert.deepEqual(live.lines.map((l) => l.amountCents), expected.lines.map((l) => l.amounts.amountCents));
    assert.equal(live.lines.reduce((sum, l) => sum + l.amountCents, 0), live.totalCents);
    assert.deepEqual(live.lines.map((l) => l.personalJobId), ["job-1", "job-3"], "in start order");
    assert.deepEqual([live.status, live.frozen, live.lines[0].position, live.lines[1].position], ["draft", null, 0, 1]);
  });
  it("carries sign-offs and handles no payer", async () => {
    const live = await paper(["job-1", "job-2"], { "job-1": signed });
    assert.equal(live.lines[0].signoff?.signerName, "Pat Lee");
    assert.equal(live.lines[1].signoff, null);
    const none = await paper(["job-1"], {}, null);
    assert.deepEqual([none.lines.length, none.totalCents], [0, 0]);
  });
});

describe("InvoicePreview options", () => {
  it("the live paper shows sign-offs as text only", async () => {
    const live = await paper(["job-1"], { "job-1": signed });
    const html = await preview(live, { live: true });
    assert.ok(html.includes("signed by Pat Lee") && html.includes("Signature pictures appear on the saved draft and the PDF."));
    assert.ok(!html.includes("<img"));
    assert.ok((await preview(live)).includes("<img"), "the draft page still shows the pictures");
  });
  it("compact draws no table", async () => {
    const live = await paper(["job-1", "job-3"]);
    assert.ok(!(await preview(live, { compact: true })).includes("<table"));
    assert.ok((await preview(live)).includes("<table"));
  });
});

describe("the builder layout", () => {
  it("below 1280 a totals bar, from 1280 the paper", async () => {
    const ids = ["job-1", "job-3"];
    const html = await builder(ids);
    assert.match(html, /<div[^>]*data-totals-bar=""[^>]*class="[^"]*xl:hidden/);
    assert.match(html, /<aside[^>]*data-paper-pane=""[^>]*class="[^"]*hidden[^"]*xl:block/);
    const bar = /data-totals-bar=""[\s\S]*?<\/div>\s*<\/div>/.exec(html)?.[0] ?? "";
    assert.ok(bar.includes(`2 jobs · ${formatCents(draftPreview(payer, JOBS, ids).totals.totalCents)}`), bar);
    assert.ok(bar.includes(">Preview<") && bar.includes("Save draft"));
    assert.ok((await builder(["job-1"])).includes("1 job · "));
  });
  it("the bar sits exactly on the bottom nav: 64 px plus the nav's own safe-area padding", async () => {
    const { readFileSync } = await import("node:fs");
    const layout = readFileSync("src/app/(interpreter)/layout.tsx", "utf8");
    assert.ok(layout.includes("pb-[env(safe-area-inset-bottom,0.5rem)]"), "the nav pads its bottom with this expression");
    const html = await builder(["job-1"]);
    assert.match(html, /data-totals-bar=""[^>]*class="[^"]*bottom-\[calc\(4rem\+env\(safe-area-inset-bottom,0\.5rem\)\)\]/);
  });
  it("rows use the card's date", async () => {
    const html = await builder([]);
    assert.ok(html.includes(personalJobWhen(JOBS[0])));
    assert.ok(!html.includes("11/03/2026"));
  });
  it("a signed job carries a Signed off tag in the picker", async () => {
    const html = await builder([]);
    assert.match(html, /data-job-row="job-1"[\s\S]*?Signed off/);
  });
  it("a lapsed interpreter cannot save from the bar", async () => {
    const html = await builder(["job-1"], LAPSED);
    assert.ok(!html.includes("Save draft") && !html.includes("+ Add payer"));
  });
});

describe("the builder loader", () => {
  it("returns business details and sign-offs", async () => {
    state.session = interpreter(ME);
    state.rows.interpreter_payers = [payerRow()];
    state.rows.interpreter_invoice_settings = [settingsRow()];
    state.rows.interpreter_personal_jobs = [];
    state.rows.interpreter_invoice_lines = [];
    state.rows.interpreter_invoices = [];
    state.rows.interpreter_job_signoffs = [];
    const { loadBuilder } = await import("@/lib/invoicing/load");
    const data = await loadBuilder();
    assert.equal(data.status, "ok");
    if (data.status !== "ok") return;
    assert.equal(data.settings?.businessName, "Jo Terp ASL");
    assert.deepEqual(data.signoffs, {});
  });
});
