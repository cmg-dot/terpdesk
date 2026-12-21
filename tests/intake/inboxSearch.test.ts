import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";
import { INBOX_SEARCH_MAX, inboxSearchTerms } from "@/lib/inboxSearch";

/**
 * /inbox search (2026-12-22): the list holds only the newest 500 emails, so searching an older request number (#202788223) found
 * nothing. The search now runs in the database over every stored email: request number, subject, sender, the email's text and the
 * Inbox outcome (its code or the words staff see, e.g. "Needs a look").
 */

describe("inboxSearchTerms", () => {
  it("one term per word, case-insensitive, with a leading # dropped", () => {
    assert.deepEqual(inboxSearchTerms("  #202788223  "), [{ like: "%202788223%", outcomes: [] }]);
    assert.deepEqual(inboxSearchTerms("SLICR Report").map((t) => t.like), ["%slicr%", "%report%"]);
  });

  it("escapes LIKE wildcards so they match themselves", () => {
    assert.deepEqual(inboxSearchTerms("50%_off").map((t) => t.like), ["%50\\%\\_off%"]);
    assert.deepEqual(inboxSearchTerms("a\\b").map((t) => t.like), ["%a\\\\b%"]);
  });

  it("matches the outcome by the words staff see, or by its code", () => {
    assert.ok(inboxSearchTerms("needs")[0].outcomes.includes("form_unreadable"));
    assert.deepEqual(inboxSearchTerms("form_unreadable")[0].outcomes, ["form_unreadable"]);
    assert.ok(inboxSearchTerms("held")[0].outcomes.includes("link_held"));
  });

  it("nothing to search for an empty query; at most 8 words, each word once", () => {
    assert.deepEqual(inboxSearchTerms("   "), []);
    assert.equal(inboxSearchTerms("a b c d e f g h i j").length, 8);
    assert.equal(inboxSearchTerms("srn srn SRN").length, 1);
    assert.equal(INBOX_SEARCH_MAX, 200);
  });
});

let searchInboxEmails: typeof import("@/app/actions/inbox").searchInboxEmails;
before(async () => {
  await install();
  ({ searchInboxEmails } = await import("@/app/actions/inbox"));
});
beforeEach(reset);

const ROW = { id: "e1", senderEmail: "state@example.invalid", senderName: null, subject: "Interpreter Request - 1/18/2027 - #202788223", receivedAt: new Date("2026-12-01T18:00:00Z"), isRead: true, kind: "state_request_form", outcome: "form_unreadable", bodyRequestMatch: "202788223", bodySrnMatch: null, subjectMatch: "202788223" };

describe("searchInboxEmails", () => {
  it("agency staff only", async () => {
    state.session = interpreter("i-1");
    const result = await searchInboxEmails("202788223");
    assert.equal(result.success, false);
    assert.equal(state.selects.length, 0);
  });

  it("refuses an empty or over-long query without reading", async () => {
    state.session = agency();
    assert.equal((await searchInboxEmails("   ")).success, false);
    assert.equal((await searchInboxEmails("x".repeat(INBOX_SEARCH_MAX + 1))).success, false);
    assert.equal(state.selects.length, 0);
  });

  it("searches every stored email in the database: subject, sender, request number, text and outcome, within the agency's mailbox", async () => {
    state.session = agency();
    state.rows.agency_inbox = [ROW];
    const result = await searchInboxEmails("#202788223");
    assert.ok(result.success);
    assert.deepEqual(result.emails.map((e) => [e.id, e.srn]), [["e1", "202788223"]]);
    assert.equal(result.capped, false);
    const where = state.wheres.find((w) => w.table === "agency_inbox");
    assert.ok(where);
    const { sql, params } = await renderWhere(where.condition);
    for (const column of ["subject", "sender_email", "sender_name", "srn", "outcome", "body_text"]) assert.match(sql, new RegExp(`"agency_inbox"\\."${column}" ilike`), column);
    assert.ok(params.includes("%202788223%"));
    assert.match(sql, /"agency_inbox"\."agency_id" = /);
  });

  it("finds outcome words through the outcome codes", async () => {
    state.session = agency();
    state.rows.agency_inbox = [];
    await searchInboxEmails("needs");
    const where = state.wheres.find((w) => w.table === "agency_inbox");
    const { sql, params } = await renderWhere(where?.condition);
    assert.match(sql, /"agency_inbox"\."outcome" in /);
    assert.ok(params.includes("form_unreadable"));
  });
});
