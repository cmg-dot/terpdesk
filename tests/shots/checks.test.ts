import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MIN_TEXT_CHARS, checkCapture, gatherText } from "@/lib/marketing/captureChecks";

/** What a screenshot may show: the checks run on the page's whole text, attributes and title included. */

const DOMAIN = "riverbend-terps.example";
const FILLER = "Requests and assignments for this week with a clear status on every row. ".repeat(8);
const CLEAN = `${FILLER} Contact morgan.vale@${DOMAIN} for the schedule.`;
const rules = (text: string): string[] => checkCapture(text, DOMAIN).map((v) => v.rule);

describe("checkCapture", () => {
  it("passes a clean page", () => {
    assert.ok(CLEAN.length >= MIN_TEXT_CHARS);
    assert.deepEqual(checkCapture(CLEAN, DOMAIN), []);
  });
  it("catches a dollar sign", () => assert.deepEqual(rules(`${CLEAN} Rate $55`), ["dollar"]));
  it("catches demo and sandbox as whole words, in any case", () => {
    assert.deepEqual(rules(`${CLEAN} Demo sandbox`), ["demo-word", "demo-word"]);
    assert.deepEqual(rules(`${CLEAN} a demonstration of the demographic`), []);
  });
  it("catches an email on any other domain, example.test included", () => {
    assert.deepEqual(rules(`${CLEAN} elena@example.test`), ["foreign-email", "real-email-fragment"]);
    assert.deepEqual(rules(`${CLEAN} a@other.org`), ["foreign-email"]);
  });
  it("catches a real name, ignoring case and respecting word boundaries", () => {
    assert.deepEqual(rules(`${CLEAN} CHRISTY mcdade`).includes("real-name"), true);
    assert.deepEqual(rules(`${CLEAN} Karina Ross`), []);
  });
  it("catches a real inbox fragment", () => assert.ok(rules(`${CLEAN} createmygraphicsva`).includes("real-email-fragment")));
  it("catches an error page and an empty page", () => {
    assert.deepEqual(rules(`${CLEAN} Something went wrong`), ["error-page"]);
    assert.deepEqual(rules("Requests"), ["empty-page"]);
  });
  it("catches text the app scrubbed, which reads as a broken sentence", () => assert.deepEqual(rules(`${CLEAN} Arrive to meet [removed] clinician`), ["scrubbed-text"]));
  it("catches a feature that is not live, but only in what is visible on screen", () => {
    assert.deepEqual(checkCapture(CLEAN, DOMAIN, "Jobs\nExpenses\nInvoices"), [{ rule: "not-live-feature", match: "Invoices" }]);
    assert.deepEqual(checkCapture(`${CLEAN} Invoices`, DOMAIN, "Jobs\nExpenses"), [], "offscreen text is not judged");
    assert.deepEqual(checkCapture(CLEAN, DOMAIN, "Approval does not create pay or an invoice"), []);
  });
  it("reports the matching text", () => assert.equal(checkCapture(`${CLEAN} Rate $55`, DOMAIN)[0].match, "$"));
});

describe("gatherText", () => {
  it("includes the title and every attribute, so a name in an aria-label or a tab title is caught", () => {
    const text = gatherText({ bodyText: CLEAN, title: "Christy McDade - terpDESK", attributes: ["ralph@example.test", "Open menu"] });
    assert.ok(rules(text).includes("real-name"));
    assert.ok(rules(text).includes("foreign-email"));
  });
  it("is just the body when there is nothing else", () => assert.equal(gatherText({ bodyText: "a", title: "", attributes: [] }).trim(), "a"));
});

describe("checkCapture on a page whose chrome alone is long", () => {
  const CHROME = "Dashboard Requests and assignments Calendar Interpreters Organizations Website requests Inbox Billing Settings Sign out ".repeat(8);
  it("fails when the main area is empty, however long the surrounding page is", () => {
    assert.ok(CHROME.length >= MIN_TEXT_CHARS);
    assert.deepEqual(checkCapture(CHROME, DOMAIN, "", "Website requests"), [{ rule: "empty-page", match: "16 characters" }]);
  });
  it("passes when the main area has content", () => assert.deepEqual(checkCapture(CHROME, DOMAIN, "", FILLER), []));
  it("fails on the app's empty-state wording", () => {
    for (const phrase of ["No requests found", "You have no jobs yet", "Showing 0 of 0 interpreters", "No appointments on this day", "0 records"]) {
      assert.ok(checkCapture(CHROME, DOMAIN, "", `${FILLER} ${phrase}`).some((v) => v.rule === "empty-state"), phrase);
    }
  });
  it("does not mistake a real count for an empty state", () => assert.deepEqual(checkCapture(CHROME, DOMAIN, "", `${FILLER} Showing 8 of 8 interpreters, 5 records, 3 appointments`), []));
});
