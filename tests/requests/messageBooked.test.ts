import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, reset, state, agency, interpreter } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/**
 * Josie's item 5 (2026-12-17): "Message everyone booked" on the request page. One message to each booked interpreter, shown in their
 * Questions and messages; each is told in the app and by an email that never carries the message. Agency staff only.
 */

const REQ = "44444444-4444-4444-8444-444444444444";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const announced: { requestId: string; title: string }[] = [];
let messageBookedInterpreters: (input: unknown) => Promise<{ success: boolean; sent?: number; error?: string }>;
let MessageBookedBox: (props: { requestId: string; bookedCount: number }) => React.ReactElement | null;

before(async () => {
  await install();
  mock.module("@/lib/interpreterNotesNotice", {
    namedExports: {
      MESSAGE_ANNOUNCEMENT: { title: "New message from the agency" },
      announceToBooked: async (request: { id: string }, copy: { title: string }) => {
        announced.push({ requestId: request.id, title: copy.title });
        return 0;
      },
    },
  });
  ({ messageBookedInterpreters } = (await import("@/app/actions/messageBooked")) as never);
  ({ MessageBookedBox } = (await import("@/components/requests/MessageBookedBox")) as never);
});
beforeEach(() => {
  reset();
  announced.length = 0;
});

const job = { id: REQ, title: "t", createdAt: new Date(), status: "booked", canceledAt: null, data: {} };
const messages = () => state.inserted.filter((i) => i.table === "request_activity").flatMap((i) => (Array.isArray(i.values) ? i.values : [i.values])) as Record<string, unknown>[];

describe("messageBookedInterpreters", () => {
  it("agency staff only, and nothing is read for anyone else", async () => {
    for (const session of [null, interpreter(A)]) {
      state.session = session;
      assert.equal((await messageBookedInterpreters({ requestId: REQ, message: "Hi" })).success, false);
      assert.deepEqual(state.ops, []);
    }
  });

  it("an empty or too long message is refused before anything is read", async () => {
    state.session = agency();
    for (const message of ["   ", "x".repeat(1001)]) {
      assert.equal((await messageBookedInterpreters({ requestId: REQ, message })).success, false, message.slice(0, 5));
    }
    assert.deepEqual(state.ops, []);
  });

  it("one message to each booked interpreter, in their conversation, and each is told without the text", async () => {
    state.session = agency();
    state.rows = { requests: [job], offers: [{ interpreterId: A }, { interpreterId: B }, { interpreterId: A }] };
    const result = await messageBookedInterpreters({ requestId: REQ, message: "  Parking moved to lot C.\n See you there. " });
    assert.deepEqual(result, { success: true, sent: 2 });
    const sent = messages().filter((m) => m.kind === "agency_message");
    assert.deepEqual(sent.map((m) => m.interpreterId).sort(), [A, B]);
    for (const m of sent) {
      assert.equal(m.message, "Parking moved to lot C.\n See you there.");
      assert.equal(m.audience, "shared");
    }
    assert.deepEqual(announced, [{ requestId: REQ, title: "New message from the agency" }]);
    const audit = state.inserted.find((i) => i.table === "audit_logs")?.values as { details?: string } | undefined;
    assert.ok(audit?.details && !audit.details.includes("Parking"), "the audit line never holds the message");
  });

  it("nobody booked, or a cancelled job: nothing is sent", async () => {
    state.session = agency();
    state.rows = { requests: [job], offers: [] };
    assert.deepEqual(await messageBookedInterpreters({ requestId: REQ, message: "Hi" }), { success: false, error: "Nobody is booked on this job yet." });
    reset();
    state.session = agency();
    state.rows = { requests: [{ ...job, status: "Cancelled" }], offers: [{ interpreterId: A }] };
    assert.equal((await messageBookedInterpreters({ requestId: REQ, message: "Hi" })).success, false);
    assert.deepEqual(messages(), []);
    assert.deepEqual(announced, []);
  });
});

describe("MessageBookedBox", () => {
  it("names who gets it and that email never carries it", () => {
    const html = renderToStaticMarkup(React.createElement(MessageBookedBox, { requestId: REQ, bookedCount: 2 }));
    const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
    assert.ok(text.includes("Message everyone booked"), text);
    assert.ok(text.includes("2 booked interpreters"), text);
    assert.ok(/never by email|not in the email|never includes/i.test(text), text);
    assert.match(html, /aria-keyshortcuts="Meta\+Enter Control\+Enter"/);
    assert.ok(!html.includes("—"));
  });
  it("hidden when nobody is booked", () => {
    assert.equal(renderToStaticMarkup(React.createElement(MessageBookedBox, { requestId: REQ, bookedCount: 0 })), "");
  });
});
