import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, interpreter, reset, state } from "../availability/harness";
import { ME, payerRow, settingsRow } from "./fixtures";
import type { InvoicingSetup } from "@/lib/invoicing/setup";
import type { InvoiceSummary, SettingsView } from "@/lib/invoicing/types";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** First-time setup: two steps, shown until both are done, and empty screens that say what to do next. */

const LAPSED: ProView = { enforced: true, canUsePro: false, state: "free", trialDaysLeft: null, periodEnd: null, trialUsed: true };
const settings = (over: Partial<SettingsView> = {}): SettingsView => ({ businessName: "Morgan Vale ASL", address: "118 Alder Street", contact: "", paymentInstructions: "", nextNumber: 1, ...over });

before(async () => {
  await install();
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});
beforeEach(reset);

const setupOf = async (s: SettingsView | null, payers: number): Promise<InvoicingSetup> => (await import("@/lib/invoicing/setup")).invoicingSetup(s, payers);
const list = async (setup: InvoicingSetup, invoices: InvoiceSummary[] = [], pro: ProView | null = null): Promise<string> => {
  const { InvoiceList } = await import("@/components/invoices/InvoiceList");
  const { ProProvider } = await import("@/components/subscription/ProContext");
  const el = React.createElement(InvoiceList, { invoices, setup });
  return renderToStaticMarkup(pro ? React.createElement(ProProvider, { pro }, el) : el);
};

describe("invoicingSetup", () => {
  it("setup steps follow what is filled in", async () => {
    const none = await setupOf(null, 0);
    assert.deepEqual(none.steps.map((s) => [s.id, s.done]), [["business", false], ["payer", false]]);
    assert.deepEqual([none.doneCount, none.complete], [0, false]);
    assert.equal((await setupOf(settings({ address: "  " }), 0)).steps[0].done, false);
    const both = await setupOf(settings(), 1);
    assert.deepEqual([both.doneCount, both.complete], [2, true]);
    assert.deepEqual(none.steps.map((s) => s.title), ["Add your business details", "Add a payer and its rate"]);
  });
});

describe("the list loader", () => {
  it("reports setup", async () => {
    state.session = interpreter(ME);
    state.rows.interpreter_invoices = [];
    state.rows.interpreter_invoice_settings = [settingsRow()];
    state.rows.interpreter_payers = [payerRow()];
    const { loadInvoiceList } = await import("@/lib/invoicing/load");
    const data = await loadInvoiceList();
    assert.equal(data.status, "ok");
    assert.equal(data.status === "ok" && data.setup.complete, true);
  });
});

describe("the Invoices tab", () => {
  it("the checklist shows until both steps are done", async () => {
    const half = await list(await setupOf(settings(), 0));
    assert.ok(half.includes("Set up invoicing") && half.includes("1 of 2 done"));
    assert.ok(half.includes('href="/my-work/invoices/business"') || half.includes("Add your business details"));
    assert.ok(!(await list(await setupOf(settings(), 1))).includes("Set up invoicing"));
  });
  it("no filter pills before the first invoice", async () => {
    const empty = await list(await setupOf(null, 0));
    assert.ok(!empty.includes('role="group"'));
    assert.ok(empty.includes("No invoices yet.") && empty.includes("An invoice is built from your personal jobs"));
    assert.ok(!empty.includes('href="/my-work/invoices/new"'), "nothing to build from yet");
    assert.ok((await list(await setupOf(settings(), 1))).includes('href="/my-work/invoices/new"'));
  });
  it("New invoice stays available once a payer exists, with the checklist still nudging for business details", async () => {
    const payerOnly = await list(await setupOf(null, 1));
    assert.ok(payerOnly.includes('href="/my-work/invoices/new"'), "a payer is enough to start a draft");
    assert.ok(payerOnly.includes("Set up invoicing") && payerOnly.includes("1 of 2 done"));
    const summary = { id: "inv-1", number: null, status: "draft", payerId: "p-1", payerName: "Acme", invoiceDate: null, totalCents: 1000 } as unknown as InvoiceSummary;
    assert.ok((await list(await setupOf(null, 0), [summary])).includes('href="/my-work/invoices/new"'), "an existing invoice is enough too");
    assert.ok(!(await list(await setupOf(settings(), 0))).includes('href="/my-work/invoices/new"'), "nothing to bill yet: still hidden");
  });
  it("a lapsed interpreter gets no checklist actions", async () => {
    const html = await list(await setupOf(null, 0), [], LAPSED);
    assert.ok(!html.includes("Set up invoicing") && !html.includes('href="/my-work/invoices/new"'));
  });
});

describe("the builder with no payer", () => {
  it("opens the sheet in place", async () => {
    const { DraftBuilder } = await import("@/components/invoices/DraftBuilder");
    const html = renderToStaticMarkup(
      React.createElement(DraftBuilder, { payers: [], jobs: [], state: { payerId: "", selected: [], saving: false, error: "" }, setPayer: () => undefined, toggle: () => undefined, save: async () => undefined } as never),
    );
    assert.match(html, /<button[^>]*>[^<]*Add a payer/);
    assert.ok(!html.includes('href="/my-work/invoices/payers"'));
  });
});
