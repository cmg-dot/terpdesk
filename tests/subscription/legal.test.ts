import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { privacyPolicy } from "@/lib/legal/privacyPolicy";
import { termsAndConditions } from "@/lib/legal/termsAndConditions";
import type { LegalDocument } from "@/components/legal/LegalPage";

/** The Terms describe the no-card trial and the optional $9 upgrade the way the app really works; the Privacy Policy names the real database host. */

const EM_DASH = String.fromCharCode(0x2014);
type Block = LegalDocument["sections"][number]["blocks"][number];
const textOf = (block: Block): string => ("items" in block ? block.items.map((i) => `${i.label} ${i.text}`).join(" ") : "text" in block ? block.text : "");
const section = (doc: LegalDocument, heading: string): string => (doc.sections.find((s) => s.heading === heading)?.blocks ?? []).map(textOf).join(" ");
const everything = (doc: LegalDocument): string => doc.sections.map((s) => s.blocks.map(textOf).join(" ")).join(" ");

describe("Terms: Interpreter subscriptions", () => {
  const text = section(termsAndConditions, "Interpreter subscriptions");
  it("describes a 14-day (2-week) trial that needs no card and charges nothing when it ends", () => {
    for (const part of ["free 14-day (2-week) trial", "No credit card is needed", "nothing is charged unless you choose to upgrade"]) assert.ok(text.includes(part), part);
    assert.equal(/30-day trial|30 days? (?:of )?(?:free )?trial/i.test(text), false, "no 30-day trial left");
  });
  it("makes the $9 a month upgrade the interpreter's own choice, through Stripe", () => {
    for (const part of ["$9.00 per month", "through Stripe", "only if you choose to", "cancel at any time"]) assert.ok(text.includes(part), part);
    assert.equal(text.includes("automatically converts"), false);
  });
  it("says when the first charge happens for someone who upgrades during the trial, and when it is at once", () => {
    for (const part of ["You can also upgrade during the trial", "If you upgrade with more than 2 days of your free trial left, your first $9.00 charge happens when the free trial ends", "you keep the rest of your trial free", "If you upgrade with 2 days or less left, or after the trial has ended, you are charged $9.00 when you subscribe"]) assert.ok(text.includes(part), part);
  });
  it("keeps agency features free and records kept, viewable and exportable after a lapse", () => {
    for (const part of ["Agency job features stay free", "view and export", "calendar feed and open-times links stop working"]) assert.ok(text.includes(part), part);
  });
  it("keeps the no-refund rule and has no em-dash", () => {
    assert.ok(text.includes("We do not offer refunds for partial months"));
    assert.equal(text.includes(EM_DASH), false);
  });
});

describe("Privacy Policy: service providers", () => {
  const all = everything(privacyPolicy);
  it("names AWS RDS and no longer names Neon", () => {
    assert.equal(all.includes("Neon"), false);
    assert.ok(all.includes("RDS PostgreSQL database hosting"));
    assert.ok(all.includes("Stripe (subscription payments)"));
  });
  it("has no em-dash in the provider line", () => {
    const line = all.split("Current providers include:")[1]?.split("Legal and security recipients")[0] ?? "";
    assert.ok(line.length > 0 && !line.includes(EM_DASH));
  });
});

describe("effective dates", () => {
  it("are the same, and later than the version this replaces", () => {
    assert.equal(termsAndConditions.effectiveDate, "December 15, 2026", "the Interpreter Pro launch cutover");
    assert.equal(termsAndConditions.effectiveDate, privacyPolicy.effectiveDate);
    assert.ok(new Date(termsAndConditions.effectiveDate).getTime() > new Date("October 27, 2026").getTime());
  });
});

describe("security.md: Subscriptions", () => {
  const rules = readFileSync("security.md", "utf8");
  it("records how the Stripe webhook and the customer id are protected", () => {
    assert.ok(rules.includes("## 6. Subscriptions (Stripe)"));
    for (const part of ["Stripe-Signature", "fails closed", "event id", "never taken from a request", "Card data never touches terpDESK"]) assert.ok(rules.includes(part), part);
  });
});
