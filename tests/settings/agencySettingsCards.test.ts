import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/** The redesigned agency /settings: its Account header, the join code status card, and the Notifications card. */

const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
let AccountCard: typeof import("@/components/settings/AccountCard").AccountCard;
let NotificationsCard: typeof import("@/components/settings/NotificationsCard").NotificationsCard;
let join_: typeof import("@/components/settings/JoinCodeStatusCard");

before(async () => {
  ({ AccountCard } = await import("@/components/settings/AccountCard"));
  ({ NotificationsCard } = await import("@/components/settings/NotificationsCard"));
  join_ = await import("@/components/settings/JoinCodeStatusCard");
});

describe("agency AccountCard", () => {
  it("shows initials, the name, the sign-in email, the Agency pill, the agency and where notifications go", () => {
    const html = renderToStaticMarkup(React.createElement(AccountCard, { name: "Dana Okafor", email: "dana@example.org", role: "Agency", detail: "Riverbend Interpreting", note: "Notifications go to your sign-in email." }));
    const t = text(html);
    assert.match(t, /\bDO\b/);
    for (const s of ["Dana Okafor", "dana@example.org", "Agency", "Riverbend Interpreting", "Notifications go to your sign-in email.", "Change my password"]) assert.ok(t.includes(s), s);
    assert.ok(!t.includes("Interpreter"));
    assert.ok(!t.includes("Edit my profile"), "agency staff have no interpreter profile to edit");
  });
});

describe("JoinCodeStatusCard", () => {
  it("says what the live status is, never a code (codes are stored hashed and shown once)", () => {
    assert.equal(join_.joinCodeLine(null), "Checking...");
    assert.equal(join_.joinCodeLine({ status: "ok", active: null }), "No active join code");
    assert.equal(join_.joinCodeLine({ status: "ok", active: { hint: "2026", expiresAt: "2027-01-14T12:00:00.000Z" } }), "Active code ending 2026, expires Jan 14, 2027");
    assert.equal(join_.joinCodeLine({ status: "not_ready" }), "Join codes are not set up on this database yet.");
    assert.equal(join_.joinCodeLine({ status: "error" }), "We could not read the join code. Please refresh the page.");
  });

  it("links to the Join requests tab to manage the code", () => {
    const html = renderToStaticMarkup(React.createElement(join_.JoinCodeStatusCard));
    assert.ok(html.includes('href="/interpreters?tab=requests"') && text(html).includes("Manage join code"));
    assert.ok(text(html).includes("Checking..."));
  });

  it("the old hardcoded code is gone from the page", () => {
    const page = readFileSync(join(process.cwd(), "src", "app", "(dashboard)", "settings", "page.tsx"), "utf8");
    assert.ok(!page.includes("NORTH-2026"));
  });
});

describe("NotificationsCard", () => {
  it("lists the six agency notices with In-app and Email for each", () => {
    const html = renderToStaticMarkup(React.createElement(NotificationsCard));
    const t = text(html);
    for (const s of ["Offer responses", "Give-backs needing replacement", "Access changes on booked positions", "Join requests", "Service record submissions", "Signature exceptions"]) assert.ok(t.includes(s), s);
    assert.equal(html.split(">In-app</span>").length - 1, 6);
    assert.equal(html.split(">Email</span>").length - 1, 6);
    assert.equal(html.split('type="checkbox"').length - 1, 12);
  });
});

describe("agency settings copy", () => {
  it("has no em dashes in the page or any card it shows", () => {
    const files = [
      ["app", "(dashboard)", "settings", "page.tsx"],
      ["components", "settings", "AccountCard.tsx"],
      ["components", "settings", "JoinCodeStatusCard.tsx"],
      ["components", "settings", "NotificationsCard.tsx"],
      ["components", "settings", "SecurityCard.tsx"],
      ["components", "settings", "ConfidentialityAgreementCard.tsx"],
      ["components", "settings", "AppearanceControls.tsx"],
      ["components", "settings", "AppearancePicker.tsx"],
    ];
    for (const f of files) assert.ok(!readFileSync(join(process.cwd(), "src", ...f), "utf8").includes("—"), f.join("/"));
  });
});
