import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatCents } from "@/lib/billing/money";
import { lineAmounts, totalsOf } from "@/lib/invoicing/math";
import { draftPreview } from "@/lib/invoicing/preview";
import type { PayerView } from "@/lib/invoicing/types";
import { personalJobWhen, toPersonalJobView } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { ProView } from "@/lib/subscription/entitlement";
import { PAYER_HELPER } from "@/lib/validation/invoicing";

(globalThis as { React?: typeof React }).React = React;

/** The draft builder, the payer form and list, and the business details: what they show, and what steps aside when lapsed. */

const EM_DASH = String.fromCharCode(0x2014);
const pro = (over: Partial<ProView> = {}): ProView => ({ enforced: true, canUsePro: true, state: "active", trialDaysLeft: null, periodEnd: null, trialUsed: true, ...over });
const LAPSED = pro({ canUsePro: false, state: "free" });
const within = async (view: ProView | null, child: React.ReactElement): Promise<string> => {
  const { ProProvider } = await import("@/components/subscription/ProContext");
  return renderToStaticMarkup(view ? React.createElement(ProProvider, { pro: view }, child) : child);
};

const payer: PayerView = { id: "p1", name: "Acme Interpreting LLC", address: "1 Main St", reference: "", hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15, mileageRateTenths: 725, terms: "net_30", archived: false };
const job = (n: number, minutes: number, miles: number | null = null): PersonalJobView =>
  toPersonalJobView({
    id: `job-${n}`, label: "a private label", setting: "Medical", startsAt: new Date(Date.UTC(2026, 10, n, 17, 0)), endsAt: new Date(Date.UTC(2026, 10, n, 17, 0) + minutes * 60_000), timeZone: "America/Los_Angeles",
    breakMinutes: 0, miles: miles === null ? null : String(miles), roundTrip: false, countedMiles: miles === null ? null : String(miles),
  });
const JOBS = [job(1, 90, 10), job(2, 30), job(3, 125, 4.5)];

describe("draftPreview", () => {
  it("prices the ticked jobs from the payer's terms, in date order, and totals them", () => {
    const p = draftPreview(payer, JOBS, ["job-3", "job-1", "job-2"]);
    const expected = JOBS.map((j) => lineAmounts(j, payer)!);
    assert.deepEqual(p.lines.map((l) => l.job.id), ["job-1", "job-2", "job-3"]);
    assert.deepEqual(p.lines.map((l) => l.amounts), expected);
    assert.deepEqual(p.totals, totalsOf(expected));
    assert.equal(p.problem, null);
  });
  it("ignores an id that is not in the list, and is empty for nothing ticked", () => {
    assert.equal(draftPreview(payer, JOBS, ["nope"]).lines.length, 0);
    assert.deepEqual(draftPreview(payer, JOBS, []).totals, { serviceCents: 0, mileageCents: 0, totalCents: 0 });
    assert.equal(draftPreview(null, JOBS, ["job-1"]).lines.length, 0);
  });
  it("reports more than 100 jobs and a total over $100,000", () => {
    const many = Array.from({ length: 101 }, (_, i) => job(i + 1, 60));
    assert.equal(draftPreview(payer, many, many.map((j) => j.id)).problem, "An invoice can have 100 jobs at most.");
    const big = Array.from({ length: 5 }, (_, i) => job(i + 1, 1440));
    const rich = { ...payer, hourlyCents: 100000, minimumMinutes: 0 };
    assert.equal(draftPreview(rich, big, big.map((j) => j.id)).problem, "An invoice total must be from $0.01 to $100,000.00.");
  });
});

const builder = async (view: ProView | null, over: Record<string, unknown> = {}): Promise<string> => {
  const { DraftBuilder } = await import("@/components/invoices/DraftBuilder");
  const props = { payers: [payer], jobs: JOBS, state: { payerId: "p1", selected: [] as string[], saving: false, error: "" }, setPayer: () => undefined, toggle: () => undefined, save: async () => undefined, ...over };
  return within(view, React.createElement(DraftBuilder, props as never));
};

describe("DraftBuilder", () => {
  it("with no payers says to add one first, and offers Add a payer in place", async () => {
    const html = await builder(null, { payers: [], state: { payerId: "", selected: [], saving: false, error: "" } });
    assert.ok(html.includes("Add a payer first"));
    assert.match(html, /<button[^>]*>Add a payer<\/button>/);
  });
  it("lists the jobs it was given with date, hours and what each is worth under the chosen payer; the private label is the interpreter's own row title, never on the invoice paper", async () => {
    const html = await builder(null, { state: { payerId: "p1", selected: ["job-1", "job-2"], saving: false, error: "" } });
    for (const part of [...JOBS.map((j) => personalJobWhen(j)), formatCents(lineAmounts(JOBS[0], payer)!.amountCents), "Medical"]) assert.ok(html.includes(part), part);
    assert.match(html, /data-job-row="job-1"[\s\S]*?data-job-label=""[^>]*>a private label</);
    const paper = /data-paper-pane=""[\s\S]*?<\/aside>/.exec(html)?.[0] ?? "";
    assert.ok(paper.includes("data-invoice-preview") && !paper.includes("a private label"), "the paper never carries the label");
  });
  it("the running total and the counter follow what is ticked", async () => {
    const two = await builder(null, { state: { payerId: "p1", selected: ["job-1", "job-2"], saving: false, error: "" } });
    const total2 = totalsOf([lineAmounts(JOBS[0], payer)!, lineAmounts(JOBS[1], payer)!]).totalCents;
    assert.ok(two.includes(formatCents(total2)) && two.includes("2 of 100 jobs"));
    const one = await builder(null, { state: { payerId: "p1", selected: ["job-1"], saving: false, error: "" } });
    assert.ok(one.includes(formatCents(lineAmounts(JOBS[0], payer)!.amountCents)) && one.includes("1 of 100 jobs"));
    assert.ok(!one.includes(formatCents(total2) + "</"), "unticking changes the total");
  });
  it("Save draft needs at least one job, and an error is shown in an alert", async () => {
    assert.match(await builder(null), /<button[^>]*disabled=""[^>]*>Save draft/);
    assert.doesNotMatch(await builder(null, { state: { payerId: "p1", selected: ["job-1"], saving: false, error: "" } }), /<button[^>]*disabled=""[^>]*>Save draft/);
    assert.match(await builder(null, { state: { payerId: "p1", selected: ["job-1"], saving: false, error: "One of those jobs is already on another invoice. Refresh and choose again." } }), /role="alert"[^>]*>One of those jobs/);
  });
  it("is read-only for a lapsed interpreter: the notice, no Save draft", async () => {
    const html = await builder(LAPSED, { state: { payerId: "p1", selected: ["job-1"], saving: false, error: "" } });
    assert.ok(html.includes('data-pro-notice="locked"'));
    assert.ok(!html.includes("Save draft"));
  });
});

const payerForm = async (view: ProView | null, over: Record<string, unknown> = {}): Promise<string> => {
  const { PayerForm } = await import("@/components/invoices/PayerForm");
  return within(view, React.createElement(PayerForm, { onSaved: () => undefined, onCancel: () => undefined, ...over } as never));
};

describe("PayerForm", () => {
  it("says organizations only, exactly, and takes dollars per mile", async () => {
    const html = await payerForm(null);
    assert.ok(html.includes(PAYER_HELPER));
    assert.equal(PAYER_HELPER, "Organizations or businesses only. Do not enter individual consumer names.");
    assert.ok(html.includes("Mileage rate (dollars per mile)") && html.includes('placeholder="0.725"'));
    for (const label of ["Hourly rate", "Minimum billable time", "Round billed time up to", "Payment terms", "Reference (optional)"]) assert.ok(html.includes(label), label);
  });
  it("shows a field error in place", async () => {
    const html = await payerForm(null, { initialErrors: { name: "Remove the email address or link." } });
    assert.ok(html.includes("Remove the email address or link.") && html.includes('aria-invalid="true"'));
  });
  it("is read-only for a lapsed interpreter", async () => {
    const html = await payerForm(LAPSED);
    assert.ok(html.includes('data-pro-notice="locked"'));
    assert.ok(!/<button[^>]*type="submit"/.test(html));
  });
});

describe("PayerList", () => {
  const list = async (view: ProView | null, counts: Record<string, number> = {}): Promise<string> => {
    const { PayerList } = await import("@/components/invoices/PayerList");
    return within(view, React.createElement(PayerList, { payers: [payer], invoiceCounts: counts, onEdit: () => undefined, onChanged: () => undefined } as never));
  };
  it("summarizes the rate card in whole dollars and cents", async () => {
    const html = await list(null);
    for (const part of ["Acme Interpreting LLC", "$95.00 / hr", "1 h minimum", "Rounds up to 15 min", "$0.725 / mi", "Net 30"]) assert.ok(html.includes(part), part);
  });
  it("offers Delete only for a payer that has never been on an invoice", async () => {
    assert.ok(/>Delete</.test(await list(null, {})));
    const used = await list(null, { p1: 2 });
    assert.ok(!/>Delete</.test(used) && />Archive</.test(used));
  });
  it("is read-only for a lapsed interpreter", async () => {
    const html = await list(LAPSED);
    assert.ok(html.includes("Acme Interpreting LLC"));
    for (const word of [">Edit<", ">Archive<", ">Delete<"]) assert.ok(!html.includes(word), word);
  });
});

describe("BusinessDetailsForm", () => {
  const form = async (view: ProView | null): Promise<string> => {
    const { BusinessDetailsForm } = await import("@/components/invoices/BusinessDetailsForm");
    return within(view, React.createElement(BusinessDetailsForm, { initial: { businessName: "Jo", address: "", contact: "", paymentInstructions: "" }, onSaved: () => undefined } as never));
  };
  it("asks for the four fields and says what they are for", async () => {
    const html = await form(null);
    for (const label of ["Business name", "Address", "Contact", "Payment instructions"]) assert.ok(html.includes(label), label);
    assert.ok(html.includes("Save business details"));
  });
  it("is read-only for a lapsed interpreter", async () => assert.ok(!(await form(LAPSED)).includes("Save business details")));
});

describe("copy", () => {
  it("uses no em-dash", async () => {
    for (const html of [await builder(null), await builder(LAPSED), await payerForm(null), await payerForm(LAPSED)]) assert.ok(!html.includes(EM_DASH));
  });
});

describe("payerFormValues", () => {
  it("turns a saved payer back into what the form holds, and the form's parse gives the same payer", async () => {
    const { payerFormValues } = await import("@/lib/invoicing/payerForm");
    const { parsePayer } = await import("@/lib/validation/invoicing");
    for (const mileageRateTenths of [0, 5, 700, 725, 1000]) {
      for (const hourlyCents of [1, 9500, 9550, 100000]) {
        const p = { ...payer, hourlyCents, mileageRateTenths };
        const parsed = parsePayer(payerFormValues(p));
        assert.ok(parsed.ok, `${hourlyCents}/${mileageRateTenths}`);
        assert.equal(parsed.data.hourlyCents, hourlyCents);
        assert.equal(parsed.data.mileageRateTenths, mileageRateTenths);
        assert.equal(parsed.data.name, p.name);
      }
    }
    assert.equal(payerFormValues(payer).mileageRate, "0.725");
    assert.equal(payerFormValues({ ...payer, mileageRateTenths: 0 }).mileageRate, "");
    assert.equal(payerFormValues({ ...payer, mileageRateTenths: 700 }).mileageRate, "0.7");
    assert.equal(payerFormValues(payer).hourlyRate, "95.00");
  });
});
