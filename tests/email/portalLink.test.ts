import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, reset, state } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/**
 * "Open terpDESK Portal" on the pages an email link opens (job details, timesheet, offer receipts): to the job in the app, through
 * sign-in. Owner: hidden when the interpreter has no login yet (a shadow profile can't sign in) or isn't known.
 */

type Lib = typeof import("@/lib/portalLink");
let lib: Lib;
const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";

before(async () => {
  await install();
  lib = await import("@/lib/portalLink");
});
beforeEach(reset);

describe("portalPath", () => {
  it("the job when known, else the jobs list", () => {
    assert.equal(lib.portalPath("o-1"), "/jobs/o-1");
    assert.equal(lib.portalPath(null), "/jobs");
  });
});

describe("portalHrefFor", () => {
  it("an interpreter with a login gets the job", async () => {
    state.rows.interpreters = [{ userId: "login-1" }];
    assert.equal(await lib.portalHrefFor(ME, "o-1"), "/jobs/o-1");
    assert.deepEqual(state.selects.map((s) => s.table), ["interpreters"]);
  });
  it("no login, no button", async () => {
    state.rows.interpreters = [{ userId: null }];
    assert.equal(await lib.portalHrefFor(ME, "o-1"), null);
  });
  it("no interpreter known: nothing is read and there's no button", async () => {
    assert.equal(await lib.portalHrefFor(null, "o-1"), null);
    assert.equal(await lib.portalHrefFor(undefined, null), null);
    assert.deepEqual(state.ops, []);
  });
  it("a failed read hides the button instead of breaking the page", async () => {
    state.failAlways.add("interpreters");
    assert.equal(await lib.portalHrefFor(ME, "o-1"), null);
  });
});

describe("the offer receipt shell", () => {
  it("shows the portal button when given a link", async () => {
    const { renderOfferShell } = await import("@/lib/offerResponseShell");
    const html = await renderOfferShell({ tone: "accepted", title: "Offer Accepted", message: "Booked.", portalHref: "/jobs/o-1" }).text();
    assert.match(html, /<a[^>]*class="btn btn-secondary"[^>]*href="\/jobs\/o-1"[^>]*>Open terpDESK Portal<\/a>/);
  });
  it("no link, no button", async () => {
    const { renderOfferShell } = await import("@/lib/offerResponseShell");
    const html = await renderOfferShell({ tone: "declined", title: "Offer Declined", message: "Done." }).text();
    assert.ok(!html.includes("Open terpDESK Portal"));
  });
});

describe("PortalButton", () => {
  it("a full-width 44px link with the label; nothing without a link", async () => {
    const { PortalButton } = await import("@/components/public/PortalButton");
    const html = renderToStaticMarkup(React.createElement(PortalButton, { href: "/jobs/o-1" }));
    assert.match(html, /<a[^>]*href="\/jobs\/o-1"/);
    assert.match(html, /min-h-\[44px\]/);
    assert.ok(html.includes("Open terpDESK Portal"));
    assert.equal(renderToStaticMarkup(React.createElement(PortalButton, { href: null })), "");
  });
});
