import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatCents } from "@/lib/billing/money";
import { filterInvoices, invoiceTotals } from "@/lib/invoicing/summary";
import type { InvoiceDetail, InvoiceSummary, LineView, SettingsView } from "@/lib/invoicing/types";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** The invoice list and detail: what each status shows, the money, and what steps aside for a lapsed interpreter. */

const EM_DASH = String.fromCharCode(0x2014);
const pro = (over: Partial<ProView> = {}): ProView => ({ enforced: true, canUsePro: true, state: "active", trialDaysLeft: null, periodEnd: null, ...over });
const LAPSED = pro({ canUsePro: false, state: "free" });
const within = async (view: ProView | null, child: React.ReactElement): Promise<string> => {
  const { ProProvider } = await import("@/components/subscription/ProContext");
  return renderToStaticMarkup(view ? React.createElement(ProProvider, { pro: view }, child) : child);
};

const summary = (n: number, status: InvoiceSummary["status"], totalCents: number, over: Partial<InvoiceSummary> = {}): InvoiceSummary => ({
  id: `00000000-0000-4000-8000-0000000000${n}`, payerId: "p1", status, number: status === "draft" ? null : n, payerName: `Payer ${n}`, invoiceDate: status === "draft" ? null : "2026-12-11", dueDate: null, paidOn: null, totalCents, createdAt: "2026-12-11T00:00:00.000Z", ...over,
});
const LIST = [summary(10, "draft", 1111), summary(11, "sent", 20000), summary(12, "sent", 5050), summary(13, "paid", 70000), summary(14, "void", 99999)];

const line: LineView = { id: "l1", personalJobId: "j1", position: 0, startsAt: "2026-12-10T17:00:00.000Z", endsAt: "2026-12-10T18:30:00.000Z", timeZone: "America/Los_Angeles", setting: "Medical", workedMinutes: 90, billedMinutes: 90, serviceCents: 14250, countedMilesTenths: 200, mileageCents: 1450, amountCents: 15700 };
const payer = { id: "p1", name: "Live Payer Co", address: "1 Main St", reference: "", hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15, mileageRateTenths: 725, terms: "net_30" as const, archived: false };
const frozen = {
  number: 3, invoiceDate: "2026-12-11", dueDate: "2027-01-10", sentAt: "2026-12-11T18:00:00.000Z",
  payer: { name: "Frozen Co", address: "2 Elm St", reference: "R-1" }, from: { name: "Jo Terp ASL", address: "9 Oak Ave", contact: "jo@example.test", paymentInstructions: "Zelle" },
  rate: { hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15, mileageRateTenths: 725 }, terms: "net_30" as const,
};
const detail = (status: InvoiceDetail["status"]): InvoiceDetail => ({
  id: "inv-1", status, payerId: "p1", serviceCents: 14250, mileageCents: 1450, totalCents: 15700, paidOn: status === "paid" ? "2026-12-12" : null,
  frozen: status === "draft" ? null : frozen, payer, lines: [line],
});
const SETTINGS: SettingsView = { businessName: "Jo Terp ASL", address: "9 Oak Ave", contact: "jo@example.test", paymentInstructions: "Zelle", nextNumber: 4 };

const list = async (view: ProView | null, invoices = LIST, initialFilter?: string): Promise<string> => {
  const { InvoiceList } = await import("@/components/invoices/InvoiceList");
  return within(view, React.createElement(InvoiceList, { invoices, initialFilter } as never));
};
const view = async (status: InvoiceDetail["status"], v: ProView | null = null): Promise<string> => {
  const { InvoiceDetailView } = await import("@/components/invoices/InvoiceDetailView");
  return within(v, React.createElement(InvoiceDetailView, { invoice: detail(status), settings: SETTINGS, today: "2026-12-12", onChanged: () => undefined }));
};

describe("the totals and filters", () => {
  it("outstanding is only sent invoices, paid only paid ones; a draft and a void invoice count in neither", () => {
    assert.deepEqual(invoiceTotals(LIST), { outstandingCents: 25050, paidCents: 70000 });
    assert.deepEqual(invoiceTotals([]), { outstandingCents: 0, paidCents: 0 });
  });
  it("a filter shows only that status", () => {
    assert.deepEqual(filterInvoices(LIST, "sent").map((i) => i.number), [11, 12]);
    assert.equal(filterInvoices(LIST, "all").length, 5);
    assert.equal(filterInvoices(LIST, "void").length, 1);
  });
});

describe("the list", () => {
  it("shows a pill for each status, the numbers and payers, and every total in whole dollars and cents", async () => {
    const html = await list(null);
    for (const word of ["Draft", "Sent", "Paid", "Void"]) assert.ok(html.includes(`>${word}<`), word);
    for (const part of ["INV-0011", "Payer 11", formatCents(20000), formatCents(5050), formatCents(70000), formatCents(1111)]) assert.ok(html.includes(part), part);
    assert.ok(html.includes("Outstanding") && html.includes(formatCents(25050)));
    assert.ok(html.includes(formatCents(70000)));
  });
  it("shows only the chosen status", async () => {
    const html = await list(null, LIST, "paid");
    assert.ok(html.includes("INV-0013") && !html.includes("INV-0011") && !html.includes("INV-0014"));
  });
  it("links each invoice to its page and offers New invoice and Payers", async () => {
    const html = await list(null);
    assert.ok(html.includes('href="/my-work/invoices/00000000-0000-4000-8000-000000000011"'));
    assert.ok(html.includes('href="/my-work/invoices/new"'));
    assert.ok(html.includes('href="/my-work/invoices/payers"'));
  });
  it("says there are none yet", async () => assert.ok((await list(null, [])).includes("No invoices yet.")));
  it("a lapsed interpreter reads the notice and has no New invoice, but can still reach payers and invoices", async () => {
    const html = await list(LAPSED);
    assert.ok(html.includes('data-pro-notice="locked"'));
    assert.ok(!html.includes('href="/my-work/invoices/new"'));
    assert.ok(html.includes('href="/my-work/invoices/payers"') && html.includes("INV-0011"));
  });
});

describe("an invoice, by status", () => {
  it("a draft previews live, can be edited, sent or deleted, and has no PDF", async () => {
    const html = await view("draft");
    assert.ok(html.includes("Live Payer Co"));
    assert.ok(html.includes(">Mark sent<") && html.includes(">Edit draft<") && html.includes(">Delete draft<"));
    assert.ok(!html.includes("Download PDF"));
    assert.ok(html.includes(formatCents(15700)));
  });
  it("a sent invoice shows its frozen copy, downloads, is marked paid or voided", async () => {
    const html = await view("sent");
    assert.ok(html.includes("INV-0003") && html.includes("Frozen Co") && !html.includes("Live Payer Co"));
    assert.ok(html.includes('href="/api/my-work/invoices/inv-1/pdf"') && html.includes("Download PDF"));
    assert.ok(html.includes(">Mark paid<") && html.includes(">Void<"));
    assert.ok(!html.includes("Undo paid") && !html.includes("Mark sent"));
    assert.ok(/type="date"[^>]*value="2026-12-12"/.test(html) || /value="2026-12-12"[^>]*type="date"/.test(html), "the paid date starts at today");
  });
  it("a paid invoice can be changed back to sent but not voided", async () => {
    const html = await view("paid");
    assert.ok(html.includes("Undo paid") && html.includes("Download PDF"));
    assert.ok(!html.includes(">Void<") && !html.includes(">Mark paid<"));
    assert.ok(html.includes("12/12/2026"));
  });
  it("a void invoice only downloads", async () => {
    const html = await view("void");
    assert.ok(html.includes("Download PDF"));
    for (const word of [">Mark sent<", ">Mark paid<", "Undo paid", "Delete draft", "Edit draft"]) assert.ok(!html.includes(word), word);
    assert.ok(!/<button[^>]*>Void</.test(html), "no Void button (the pill is not one)");
  });
  it("prints every money figure through formatCents, with the line's date, time and hours", async () => {
    const html = await view("sent");
    for (const part of [formatCents(14250), formatCents(1450), formatCents(15700), "12/10/2026", "9:00 AM - 10:30 AM", "1.50", "20.0"]) assert.ok(html.includes(part), part);
  });
});

describe("a lapsed interpreter", () => {
  it("cannot edit or send a draft, but can delete it", async () => {
    const html = await view("draft", LAPSED);
    assert.ok(html.includes('data-pro-notice="locked"'));
    assert.ok(!html.includes(">Mark sent<") && !html.includes(">Edit draft<"));
    assert.ok(html.includes(">Delete draft<"));
  });
  it("cannot void a sent invoice, but can download it and mark it paid", async () => {
    const html = await view("sent", LAPSED);
    assert.ok(!html.includes(">Void<"));
    assert.ok(html.includes("Download PDF") && html.includes(">Mark paid<"));
  });
  it("can undo a paid invoice", async () => assert.ok((await view("paid", LAPSED)).includes("Undo paid")));
});

describe("the screens", () => {
  it("say when invoicing is not set up", async () => {
    const { InvoicesNotice } = await import("@/components/invoices/InvoicesNotice");
    const html = renderToStaticMarkup(React.createElement(InvoicesNotice, { problem: "not_ready" }));
    assert.ok(html.includes("Invoices are not set up on this database yet. Please check back soon."));
  });
  it("use no em-dash", async () => {
    for (const html of [await list(null), await list(LAPSED), await view("draft"), await view("sent"), await view("paid", LAPSED), await view("void")]) assert.ok(!html.includes(EM_DASH));
  });
  it("My work links to the invoices", async () => {
    const { MyWorkTabs } = await import("@/components/myWork/MyWorkTabs");
    const html = renderToStaticMarkup(React.createElement(MyWorkTabs, { initialView: "jobs", jobs: React.createElement("div") }));
    assert.ok(/<a[^>]*href="\/my-work\/invoices"[^>]*>Invoices</.test(html));
  });
});
