import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { JoinCodeState } from "@/hooks/useJoinCodePreview";

(globalThis as { React?: typeof React }).React = React;

/** "Connect with an agency": check the code, see the agency and what stays private, then send. */

const EM_DASH = String.fromCharCode(0x2014);
const PRIVACY = "Your personal jobs, expenses, CEUs and glossary stay private and are never shared with the agency.";
const state = (over: Partial<JoinCodeState> = {}): JoinCodeState => ({ code: "", checking: false, preview: null, error: "", sent: false, ...over });
const noop = async (): Promise<void> => undefined;
const draw = async (s: JoinCodeState): Promise<string> => {
  const { ConnectWithAgencyCard } = await import("@/components/agencies/ConnectWithAgencyCard");
  return renderToStaticMarkup(React.createElement(ConnectWithAgencyCard, { state: s, setCode: () => undefined, check: noop, sendRequest: noop }));
};
const agency = (status: NonNullable<JoinCodeState["preview"]>["status"]): JoinCodeState =>
  state({ code: "ABCD-EFGH-JKMN", preview: { agencyName: "ASL Professionals", status } });

describe("before a code is checked", () => {
  it("shows the input and Check code, and no Send request or agency", async () => {
    const html = await draw(state({ code: "abcd" }));
    assert.ok(html.includes("Check code"));
    assert.ok(!html.includes("Send request"));
    assert.ok(!html.includes(PRIVACY));
  });
  it("disables Check code while the code is blank", async () => {
    assert.match(await draw(state()), /<button[^>]*disabled=""[^>]*>Check code/);
    assert.doesNotMatch(await draw(state({ code: "abcd" })), /<button[^>]*disabled=""[^>]*>Check code/);
  });
  it("shows an error in an alert", async () => {
    const html = await draw(state({ code: "abcd", error: "That code is not valid. Ask the agency for a current one." }));
    assert.match(html, /role="alert"[^>]*>That code is not valid/);
  });
});

describe("after a code is checked", () => {
  it("a new connection shows the agency, the privacy line and Send request", async () => {
    const html = await draw(agency("new"));
    assert.ok(html.includes("ASL Professionals"));
    assert.ok(html.includes(PRIVACY));
    assert.ok(html.includes("Send request"));
  });
  it("a removed one says so and still lets the interpreter ask again", async () => {
    const html = await draw(agency("revoked"));
    assert.ok(html.includes("You were removed from this agency earlier. Sending a request asks them again."));
    assert.ok(html.includes("Send request"));
  });
  it("pending, approved and declined say where things stand and offer no Send request", async () => {
    const said = {
      pending: "You already have a request waiting for approval.",
      approved: "You are already connected to this agency.",
      rejected: "This agency declined your earlier request. Contact the agency if this is a mistake.",
    } as const;
    for (const [status, sentence] of Object.entries(said)) {
      const html = await draw(agency(status as keyof typeof said));
      assert.ok(html.includes(sentence), status);
      assert.ok(!html.includes("Send request"), status);
      assert.ok(html.includes("ASL Professionals"), status);
    }
  });
  it("shows the confirmation after a request is sent", async () => {
    assert.ok((await draw(state({ sent: true }))).includes("Request sent. The agency will review it."));
  });
  it("uses no em-dash anywhere", async () => {
    for (const s of [state(), agency("new"), agency("revoked"), agency("pending"), agency("rejected"), state({ sent: true })]) assert.ok(!(await draw(s)).includes(EM_DASH));
  });
});

describe("the state machine", () => {
  it("typing clears the preview, the error and the sent notice, so Send request cannot go with another code's agency", async () => {
    const { joinCodeReducer } = await import("@/hooks/useJoinCodePreview");
    const checked = joinCodeReducer(state({ code: "ABCD" }), { type: "checked", preview: { agencyName: "ASL Professionals", status: "new" } });
    assert.ok(checked.preview);
    const typed = joinCodeReducer({ ...checked, error: "x", sent: true }, { type: "typed", code: "ABCE" });
    assert.deepEqual(typed, state({ code: "ABCE" }));
  });
  it("a successful send clears the code and the preview and says so; a failure keeps the preview and shows the error", async () => {
    const { joinCodeReducer } = await import("@/hooks/useJoinCodePreview");
    const before = state({ code: "ABCD", checking: true, preview: { agencyName: "ASL Professionals", status: "new" } });
    assert.deepEqual(joinCodeReducer(before, { type: "sent" }), state({ sent: true }));
    const failed = joinCodeReducer(before, { type: "failed", error: "nope" });
    assert.deepEqual([failed.checking, failed.error, failed.preview?.agencyName], [false, "nope", "ASL Professionals"]);
  });
});

describe("the page", () => {
  const page = readFileSync(join(process.cwd(), "src", "app", "(interpreter)", "agencies", "page.tsx"), "utf8");
  it("no longer has the old requests card, and the requests card comes before the connect card", () => {
    assert.ok(!page.includes("Requests you have sent"));
    assert.ok(page.indexOf("<PendingRequestsCard") > 0);
    assert.ok(page.indexOf("<PendingRequestsCard") < page.indexOf("<ConnectWithAgencyCard"));
    assert.ok(page.indexOf("<ConnectWithAgencyCard") < page.indexOf(">Connected<"));
  });
  it("stays under 300 lines", () => assert.ok(page.split("\n").length <= 300));
});
