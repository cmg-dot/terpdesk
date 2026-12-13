import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SignedAgreementReceipt } from "@/components/confidentiality/SignedAgreementReceipt";
import { confidentialityNavBadge, interpreterNavFor } from "@/components/interpreter/interpreterNav";
import { periodRange, renewalCountdown } from "@/lib/confidentiality/rules";

(globalThis as { React?: typeof React }).React = React;

/** After signing: how long until the next Jan 1 / Jul 1 renewal (agency time), the sidebar item, and the receipt with the signed text. */

const at = (iso: string) => new Date(iso);

describe("renewalCountdown", () => {
  it("counts whole months, then days, to the next Jan 1 or Jul 1", () => {
    const dec = renewalCountdown(at("2026-12-14T18:00:00Z"));
    assert.equal(dec.renewsOn.toISOString(), "2027-01-01T08:00:00.000Z");
    assert.deepEqual([dec.months, dec.days, dec.text], [0, 18, "18 days"]);
    const mar = renewalCountdown(at("2027-03-10T18:00:00Z"));
    assert.equal(mar.renewsOn.toISOString(), "2027-07-01T07:00:00.000Z");
    assert.deepEqual([mar.months, mar.days, mar.text], [3, 21, "3 months and 21 days"]);
  });
  it("whole months and single units read naturally", () => {
    assert.equal(renewalCountdown(at("2027-05-01T18:00:00Z")).text, "2 months");
    assert.equal(renewalCountdown(at("2027-06-01T18:00:00Z")).text, "1 month");
    assert.equal(renewalCountdown(at("2027-05-31T18:00:00Z")).text, "1 month and 1 day");
  });
  it("a month end clamps (Jan 31 plus five months is Jun 30)", () => {
    assert.equal(renewalCountdown(at("2027-01-31T20:00:00Z")).text, "5 months and 1 day");
  });
  it("turns at Pacific midnight, not UTC", () => {
    const lastNight = renewalCountdown(at("2027-07-01T06:30:00Z")); // Jun 30, 11:30 PM PDT
    assert.equal(lastNight.renewsOn.toISOString(), "2027-07-01T07:00:00.000Z");
    assert.equal(lastNight.text, "1 day");
    const firstMorning = renewalCountdown(at("2027-07-01T07:10:00Z")); // Jul 1, 12:10 AM PDT
    assert.equal(firstMorning.renewsOn.toISOString(), "2028-01-01T08:00:00.000Z");
    assert.equal(firstMorning.text, "6 months");
  });
});

describe("periodRange", () => {
  it("Jan 1 – Jun 30 or Jul 1 – Dec 31, with the year", () => {
    assert.equal(periodRange("2027-H1"), "Jan 1 – Jun 30, 2027");
    assert.equal(periodRange("2027-H2"), "Jul 1 – Dec 31, 2027");
  });
});

describe("the sidebar's Confidentiality item", () => {
  it("sits right below Agencies, with Due, Overdue or Signed", () => {
    const hrefs = interpreterNavFor("due").map((item) => item.href);
    assert.equal(hrefs[hrefs.indexOf("/agencies") + 1], "/confidentiality");
    assert.equal(confidentialityNavBadge("due")?.label, "Due");
    assert.equal(confidentialityNavBadge("overdue")?.label, "Overdue");
    assert.equal(confidentialityNavBadge("signed")?.label, "Signed");
  });
  it("is hidden when nothing has been published (or while loading)", () => {
    assert.equal(confidentialityNavBadge(null), null);
    assert.ok(!interpreterNavFor(null).some((item) => item.href === "/confidentiality"));
  });
});

describe("SignedAgreementReceipt", () => {
  const html = renderToStaticMarkup(
    React.createElement(SignedAgreementReceipt, {
      version: { title: "Confidentiality agreement", body: "I will keep all client information confidential." },
      signedAt: "2027-03-02T19:30:00.000Z",
      periodKey: "2027-H1",
      now: at("2027-03-10T18:00:00Z"),
    }),
  );
  it("the signed date, the period and the renewal countdown", () => {
    assert.ok(html.includes("March 2, 2027"));
    assert.ok(html.includes("Jan 1 – Jun 30, 2027"));
    assert.ok(html.includes("July 1, 2027"));
    assert.ok(html.includes("3 months and 21 days"));
  });
  it("the signed text below, read-only", () => {
    assert.match(html, /<h2[^>]*>Confidentiality agreement<\/h2>/);
    assert.ok(html.includes("I will keep all client information confidential."));
    assert.ok(!/<(input|textarea|form)\b/.test(html));
  });
});
