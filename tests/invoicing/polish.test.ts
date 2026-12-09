import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PersonalJobView } from "@/lib/personalJobs";

(globalThis as { React?: typeof React }).React = React;

/** A way back to My work from every Invoices tab, and example placeholders in every empty text field of the invoice and sign-off forms. */

before(() => {
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices/business", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});

const placeholderOf = (html: string, id: string): string | null => {
  const tag = new RegExp(`<(?:input|textarea)[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? "";
  const m = /placeholder="([^"]*)"/.exec(tag);
  return m ? m[1].replace(/&#x27;/g, "'").replace(/&amp;/g, "&") : null;
};

describe("the Invoices tabs layout", () => {
  it("has a ‹ My work back link above the Invoices heading", async () => {
    const { default: Layout } = await import("@/app/(interpreter)/my-work/invoices/(tabs)/layout");
    const html = renderToStaticMarkup(React.createElement(Layout, null, React.createElement("p", null, "TAB")));
    const link = /<a[^>]*href="\/my-work"[^>]*>[\s\S]*?<\/a>/.exec(html)?.[0] ?? "";
    assert.match(link, /aria-label="Back to My work"/);
    assert.match(link, />My work<\/a>$/);
    assert.ok(html.indexOf('href="/my-work"') < html.indexOf("<h1"), "the link sits above the heading");
    assert.ok(html.includes("TAB"), "every tab renders inside it");
  });
});

describe("placeholders", () => {
  it("Business Details shows an example in every empty field", async () => {
    const { BusinessDetailsForm } = await import("@/components/invoices/BusinessDetailsForm");
    const html = renderToStaticMarkup(React.createElement(BusinessDetailsForm, { initial: { businessName: "", address: "", contact: "", paymentInstructions: "" }, nextNumber: 1, numberingStarted: false, onSaved: () => undefined }));
    assert.equal(placeholderOf(html, "biz-businessName"), "Alex Rivera Interpreting LLC");
    assert.equal(placeholderOf(html, "biz-contact"), "billing@riverainterpreting.com or (206) 555-0148");
    assert.equal(placeholderOf(html, "biz-address"), "1420 Fifth Ave, Suite 2200\nSeattle, WA 98101");
    assert.equal(placeholderOf(html, "biz-paymentInstructions"), "Make checks payable to Alex Rivera Interpreting LLC, or Zelle to billing@riverainterpreting.com");
  });
  it("the payer form shows an example in every empty text field", async () => {
    const { PayerForm } = await import("@/components/invoices/PayerForm");
    const html = renderToStaticMarkup(React.createElement(PayerForm, { onSaved: () => undefined, onCancel: () => undefined }));
    assert.equal(placeholderOf(html, "payer-name"), "Northwest Medical Interpreting Services");
    assert.equal(placeholderOf(html, "payer-address"), "500 Union St, Suite 400\nSeattle, WA 98101");
    assert.equal(placeholderOf(html, "payer-reference"), "Vendor #4821 or PO-2026-09");
    assert.equal(placeholderOf(html, "payer-hourlyRate"), "95.00");
    assert.equal(placeholderOf(html, "payer-mileageRate"), "0.725");
  });
  it("the sign-off sheet's name fields show an example", async () => {
    const job: PersonalJobView = {
      id: "00000000-0000-4000-8000-000000000101", label: "", setting: "Medical", startsAt: "2026-12-09T17:00:00.000Z", endsAt: "2026-12-09T18:30:00.000Z",
      timeZone: "America/Los_Angeles", breakMinutes: 0, miles: null, roundTrip: false, countedMiles: null, workedMinutes: 90,
    };
    const { SignoffSheetBody } = await import("@/components/myWork/SignoffSheet");
    const html = renderToStaticMarkup(React.createElement(SignoffSheetBody, { job, onClose: () => undefined, onSigned: () => undefined }));
    assert.equal(placeholderOf(html, "signoff-signer-name"), "Jordan Lee");
    assert.equal(placeholderOf(html, "signoff-interpreter-name"), "Alex Rivera");
  });
});
