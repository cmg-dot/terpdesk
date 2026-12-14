import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PayerView } from "@/lib/invoicing/types";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** Payers & Rates: each rate card reads as pills, and adding or editing a payer happens in the shared sheet. */

const LAPSED: ProView = { enforced: true, canUsePro: false, state: "free", trialDaysLeft: null, periodEnd: null, trialUsed: true };
const payer: PayerView = { id: "p-1", name: "Cascade Community Clinic", address: "", reference: "", hourlyCents: 9500, minimumMinutes: 120, roundingMinutes: 15, mileageRateTenths: 700, terms: "net_30", archived: false };

before(() => {
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices/payers", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});

describe("rateCardPills", () => {
  it("rate pills read like a rate card", async () => {
    const { rateCardPills } = await import("@/lib/invoicing/rateCard");
    assert.deepEqual(rateCardPills(payer), ["$95.00 / hr", "2 h minimum", "Rounds up to 15 min", "$0.70 / mi", "Net 30"]);
    assert.deepEqual(rateCardPills({ hourlyCents: 8000, minimumMinutes: 0, roundingMinutes: 1, mileageRateTenths: 0, terms: "net_15" }), ["$80.00 / hr", "No minimum", "Billed to the minute", "No mileage", "Net 15"]);
  });
});

describe("the payers tab", () => {
  it("the payer list draws pills, not a sentence", async () => {
    const { PayerList } = await import("@/components/invoices/PayerList");
    const html = renderToStaticMarkup(React.createElement(PayerList, { payers: [payer], invoiceCounts: {}, onEdit: () => undefined, onChanged: () => undefined }));
    assert.equal(html.match(/data-rate-pill=""/g)?.length, 5);
    assert.ok(!html.includes("per hour,"));
    assert.match(html, /<p[^>]*class="[^"]*break-words[^"]*"[^>]*>Cascade Community Clinic<\/p>/);
  });
  it("adding and editing happen in the sheet", () => {
    const source = readFileSync(join(process.cwd(), "src", "components", "invoices", "PayersPageClient.tsx"), "utf8");
    assert.ok(source.includes("PayerSheet") && !source.includes("<PayerForm"));
  });
  it("a lapsed interpreter gets no Add payer", async () => {
    const { ProProvider } = await import("@/components/subscription/ProContext");
    const { PayersPageClient } = await import("@/components/invoices/PayersPageClient");
    const html = renderToStaticMarkup(React.createElement(ProProvider, { pro: LAPSED }, React.createElement(PayersPageClient, { payers: [payer], invoiceCounts: {} })));
    assert.ok(!/>\s*Add a payer\s*</.test(html));
    assert.ok(html.includes("Cascade Community Clinic"));
  });
});
