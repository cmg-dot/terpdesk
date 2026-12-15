import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** The redesigned /interpreter-settings cards: the Account header, the Interpreter Pro card per state, and the read-only email list. */

type Cards = typeof import("@/components/settings/AccountCard") &
  typeof import("@/components/interpreter/settings/ProCard") &
  typeof import("@/components/interpreter/settings/EmailsList");
let c: Cards;
let copy: typeof import("@/lib/subscription/copy");

before(async () => {
  c = {
    ...(await import("@/components/settings/AccountCard")),
    ...(await import("@/components/interpreter/settings/ProCard")),
    ...(await import("@/components/interpreter/settings/EmailsList")),
  };
  copy = await import("@/lib/subscription/copy");
});

const view = (over: Partial<ProView>): ProView => ({ enforced: true, canUsePro: false, state: "free", trialDaysLeft: null, periodEnd: null, trialUsed: false, ...over });
const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const pro = (v: ProView): string => renderToStaticMarkup(React.createElement(c.ProCard, { pro: v }));

describe("AccountCard", () => {
  it("shows initials, the name, the sign-in email, the Interpreter pill and both actions", () => {
    const html = renderToStaticMarkup(React.createElement(c.AccountCard, { name: "Rosa María Silva", email: "rosa@example.org", role: "Interpreter" }));
    const t = text(html);
    assert.match(t, /\bRS\b/);
    assert.ok(t.includes("Rosa María Silva") && t.includes("rosa@example.org"));
    assert.ok(t.includes("Interpreter"));
    assert.ok(html.includes('href="/profile"') && t.includes("Edit my profile"));
    assert.ok(t.includes("Change my password"));
    assert.ok(!/verified/i.test(t), "no verified claim");
  });

  it("initials fall back sensibly", () => {
    assert.equal(c.initialsOf("Rosa María Silva"), "RS");
    assert.equal(c.initialsOf("  cher  "), "C");
    assert.equal(c.initialsOf("élodie dupont"), "ÉD");
    assert.equal(c.initialsOf(""), "?");
  });
});

describe("ProCard", () => {
  it("is not shown while Interpreter Pro is switched off", () => assert.equal(pro(view({ enforced: false })), ""));

  it("never subscribed: PRO badge, the three real Pro features, the trial button and its terms", () => {
    const html = pro(view({}));
    const t = text(html);
    assert.ok(t.includes("PRO") && t.includes("Interpreter Pro"));
    for (const b of ["Invoice clients directly, with a rate card per payer", "Personal jobs, expenses and CEU renewals in one place", "Calendar feed and shareable open-times links"]) assert.ok(t.includes(b), b);
    assert.deepEqual([...copy.PRO_BENEFITS], ["Invoice clients directly, with a rate card per payer", "Personal jobs, expenses and CEU renewals in one place", "Calendar feed and shareable open-times links"]);
    assert.ok(t.includes(copy.TRIAL_CTA) && t.includes(copy.TRIAL_TERMS));
    assert.ok(html.includes('href="/upgrade"'));
    assert.ok(!/sign-off|signoff|quarterly/i.test(t), "free features are not sold as Pro");
  });

  it("trial already used: the subscribe button and the monthly price", () => {
    const t = text(pro(view({ trialUsed: true })));
    assert.ok(t.includes(copy.SUBSCRIBE_CTA) && t.includes("Interpreter Pro is $9 a month."));
    assert.ok(!t.includes(copy.TRIAL_CTA));
  });

  it("already subscribed: a status line and Manage billing, not the sales pitch", () => {
    for (const state of ["trialing", "active", "canceling", "past_due"] as const) {
      const v = view({ state, canUsePro: state !== "past_due", trialUsed: true, trialDaysLeft: 5 });
      const t = text(pro(v));
      assert.ok(t.includes(copy.settingsCopy(v).line) && t.includes("Manage billing"), state);
      assert.ok(!t.includes(copy.PRO_BENEFITS[0]) && !t.includes(copy.TRIAL_CTA), state);
    }
  });
});

describe("EmailsList", () => {
  it("lists what terpDESK emails an interpreter and says client details stay in terpDESK", () => {
    const t = text(renderToStaticMarkup(React.createElement(c.EmailsList)));
    for (const item of ["Job offers", "Booking confirmations", "24 hours before", "removes you from a booking", "state portal", "password"]) assert.ok(t.includes(item), item);
    assert.ok(/never emailed/i.test(t));
  });
});

describe("AppearanceControls", () => {
  const render = async (appearance: { accent: string; mode: "light" | "dark" | "system" }, who: "interpreter" | "agency" = "interpreter") => {
    const { AppearanceControls } = await import("@/components/settings/AppearanceControls");
    const { AGENCY_ACCENT_OPTIONS, INTERPRETER_ACCENT_OPTIONS } = await import("@/lib/appearance");
    const accents = who === "agency" ? AGENCY_ACCENT_OPTIONS : INTERPRETER_ACCENT_OPTIONS;
    return renderToStaticMarkup(React.createElement(AppearanceControls, { accents, appearance, disabled: false, onChoose: () => undefined }));
  };
  const checked = (html: string): string[] => Array.from(html.matchAll(/role="radio" aria-checked="true"[^>]*?(?:aria-label="([^"]+)")?[^>]*>([\s\S]*?)<\/button>/g), (m) => m[1] ?? text(m[2]).trim());

  it("marks exactly the saved mode and the saved accent", async () => {
    assert.deepEqual(checked(await render({ accent: "plum", mode: "dark" })), ["Dark", "Plum"]);
    assert.deepEqual(checked(await render({ accent: "ocean", mode: "system" })), ["System", "Ocean Slate"]);
  });

  it("offers Light, Dark and System above the four accents, as two labelled radio groups", async () => {
    const html = await render({ accent: "teal", mode: "light" });
    const t = text(html);
    assert.ok(t.indexOf("Mode") < t.indexOf("Accent"));
    for (const label of ["Light", "Dark", "System", "Forest Teal", "Ocean Slate", "Warm Sage", "Plum"]) assert.ok(t.includes(label), label);
    assert.equal(html.split('role="radiogroup"').length - 1, 2);
    assert.ok(html.includes('aria-labelledby="mode-label"') && html.includes('aria-labelledby="accent-label"'));
    assert.ok(!html.includes("—"));
  });

  it("agency staff get ASL Professionals with Forest Teal, Ocean Slate and Warm Sage, and the same three modes", async () => {
    const html = await render({ accent: "asl", mode: "dark" }, "agency");
    assert.deepEqual(checked(html), ["Dark", "ASL Professionals"]);
    const t = text(html);
    for (const label of ["ASL Professionals", "Forest Teal", "Ocean Slate", "Warm Sage", "Light", "Dark", "System"]) assert.ok(t.includes(label), label);
    assert.ok(!t.includes("Plum"));
  });

  it("the selected pill and the swatch ring are shared-layout springs (one element each, moved between choices)", async () => {
    const html = await render({ accent: "sage", mode: "system" });
    assert.equal(html.split("data-mode-pill").length - 1, 1);
    assert.equal(html.split("data-accent-ring").length - 1, 1);
  });
});

describe("new copy", () => {
  it("has no em dashes", () => {
    const all = [pro(view({})), pro(view({ trialUsed: true })), pro(view({ state: "active", canUsePro: true, trialUsed: true })), renderToStaticMarkup(React.createElement(c.EmailsList)), renderToStaticMarkup(React.createElement(c.AccountCard, { name: "A B", email: "a@b.c", role: "Interpreter" }))].join("");
    assert.ok(!all.includes("—") && !all.includes("&#8212;"));
  });
});
