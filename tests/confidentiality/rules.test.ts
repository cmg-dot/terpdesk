import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { agreementSha256 } from "@/lib/confidentiality/hash";
import { effectivePeriodFor, nextPeriod, periodKeyFor, periodLabel, periodStart, statusFor, versionInForce } from "@/lib/confidentiality/rules";

/** The agreement's calendar (H1 = Jan 1 to Jun 30, H2 = Jul 1 to Dec 31, Pacific time), which text is in force, and Signed / Due / Overdue. */

const at = (iso: string) => new Date(iso);

describe("periods", () => {
  it("turn at Pacific midnight on Jan 1 and Jul 1", () => {
    assert.equal(periodKeyFor(at("2027-01-01T07:30:00Z")), "2026-H2"); // Dec 31, 11:30 PM PST
    assert.equal(periodKeyFor(at("2027-01-01T08:10:00Z")), "2027-H1"); // Jan 1, 12:10 AM PST
    assert.equal(periodKeyFor(at("2027-07-01T06:30:00Z")), "2027-H1"); // Jun 30, 11:30 PM PDT
    assert.equal(periodKeyFor(at("2027-07-01T07:10:00Z")), "2027-H2"); // Jul 1, 12:10 AM PDT
  });
  it("start, next and label", () => {
    assert.equal(periodStart("2027-H1").toISOString(), "2027-01-01T08:00:00.000Z");
    assert.equal(periodStart("2027-H2").toISOString(), "2027-07-01T07:00:00.000Z");
    assert.equal(nextPeriod("2027-H1"), "2027-H2");
    assert.equal(nextPeriod("2027-H2"), "2028-H1");
    assert.equal(periodLabel("2027-H1"), "January to June 2027");
    assert.equal(periodLabel("2027-H2"), "July to December 2027");
  });
});

describe("which text is in force", () => {
  const march = at("2027-03-10T18:00:00Z");
  it("the first text applies now; later ones at the next period unless immediate", () => {
    assert.equal(effectivePeriodFor("next_cycle", march, false), "2027-H1");
    assert.equal(effectivePeriodFor("next_cycle", march, true), "2027-H2");
    assert.equal(effectivePeriodFor("immediate", march, true), "2027-H1");
  });
  it("a next-cycle text waits; the older one stays in force until then", () => {
    const v1 = { id: "v1", effectivePeriod: "2026-H2", publishedAt: at("2026-08-01T18:00:00Z") };
    const v2 = { id: "v2", effectivePeriod: "2027-H2", publishedAt: march };
    assert.equal(versionInForce([v2, v1], "2027-H1")?.id, "v1");
    assert.equal(versionInForce([v2, v1], "2027-H2")?.id, "v2");
    assert.equal(versionInForce([v2], "2027-H1"), null);
  });
});

describe("statusFor", () => {
  const v1 = { id: "v1", effectivePeriod: "2026-H2", publishedAt: at("2026-08-01T18:00:00Z") };
  const longAgo = at("2025-01-01T00:00:00Z");
  const base = { version: v1, signatures: [] as { formVersionId: string; periodKey: string }[], rosterSince: longAgo };
  it("signed on the text in force this period", () => {
    assert.equal(statusFor({ ...base, now: at("2027-02-01T18:00:00Z"), signatures: [{ formVersionId: "v1", periodKey: "2027-H1" }] }), "signed");
  });
  it("last period's signature doesn't count", () => {
    assert.equal(statusFor({ ...base, now: at("2027-01-05T18:00:00Z"), signatures: [{ formVersionId: "v1", periodKey: "2026-H2" }] }), "due");
  });
  it("due for 14 days, then overdue", () => {
    assert.equal(statusFor({ ...base, now: at("2027-01-14T18:00:00Z") }), "due");
    assert.equal(statusFor({ ...base, now: at("2027-01-16T18:00:00Z") }), "overdue");
  });
  it("someone who joined mid-period gets 14 days from joining", () => {
    assert.equal(statusFor({ ...base, rosterSince: at("2027-03-01T18:00:00Z"), now: at("2027-03-10T18:00:00Z") }), "due");
    assert.equal(statusFor({ ...base, rosterSince: at("2027-03-01T18:00:00Z"), now: at("2027-03-20T18:00:00Z") }), "overdue");
  });
  it("an immediate re-publish: the older signature no longer counts, with 14 days from the publish", () => {
    const v2 = { id: "v2", effectivePeriod: "2027-H1", publishedAt: at("2027-04-01T18:00:00Z") };
    const signed = [{ formVersionId: "v1", periodKey: "2027-H1" }];
    assert.equal(statusFor({ ...base, version: v2, signatures: signed, now: at("2027-04-05T18:00:00Z") }), "due");
    assert.equal(statusFor({ ...base, version: v2, signatures: signed, now: at("2027-04-20T18:00:00Z") }), "overdue");
  });
  it("nothing published: no status", () => {
    assert.equal(statusFor({ ...base, version: null, now: at("2027-02-01T18:00:00Z") }), null);
  });
});

describe("agreementSha256", () => {
  it("64 hex characters, the same whatever the line endings", () => {
    const a = agreementSha256("Agreement", "Line one\r\nLine two");
    assert.match(a, /^[0-9a-f]{64}$/);
    assert.equal(a, agreementSha256("Agreement", "Line one\nLine two"));
    assert.notEqual(a, agreementSha256("Agreement", "Line one\nLine 2"));
  });
});
