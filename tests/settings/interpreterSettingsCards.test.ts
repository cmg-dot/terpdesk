import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** The redesigned /interpreter-settings cards: the Account header, the Interpreter Pro card per state, and the read-only email list. */

type Cards = typeof import("@/components/interpreter/settings/AccountCard") &
  typeof import("@/components/interpreter/settings/ProCard") &
  typeof import("@/components/interpreter/settings/EmailsList");
let c: Cards;
let copy: typeof import("@/lib/subscription/copy");

before(async () => {
  c = {
    ...(await import("@/components/interpreter/settings/AccountCard")),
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
    const html = renderToStaticMarkup(React.createElement(c.AccountCard, { name: "Rosa María Silva", email: "rosa@example.org" }));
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

describe("new copy", () => {
  it("has no em dashes", () => {
    const all = [pro(view({})), pro(view({ trialUsed: true })), pro(view({ state: "active", canUsePro: true, trialUsed: true })), renderToStaticMarkup(React.createElement(c.EmailsList)), renderToStaticMarkup(React.createElement(c.AccountCard, { name: "A B", email: "a@b.c" }))].join("");
    assert.ok(!all.includes("—") && !all.includes("&#8212;"));
  });
});
