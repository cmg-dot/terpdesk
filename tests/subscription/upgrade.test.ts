import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INTERPRETER_PREFIXES, requiredRoleForPath } from "@/lib/auth/routes";
import { upgradeCopy } from "@/lib/subscription/copy";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** The /upgrade page: one honest sentence per state, the right buttons, and Pro only from the webhook. */

const EM_DASH = String.fromCharCode(0x2014);
const view = (over: Partial<ProView> = {}): ProView => ({ enforced: true, canUsePro: true, state: "active", trialDaysLeft: null, periodEnd: "2027-04-01T00:00:00.000Z", trialUsed: true, ...over });
const STATES: Record<string, ProView> = {
  trialing: view({ state: "trialing", trialDaysLeft: 12, periodEnd: "2026-12-29T08:00:00.000Z" }),
  free: view({ state: "free", canUsePro: false, periodEnd: null, trialUsed: false }),
  used: view({ state: "free", canUsePro: false, periodEnd: null, trialUsed: true }),
  active: view(),
  canceling: view({ state: "canceling" }),
  past_due: view({ state: "past_due" }),
  off: view({ enforced: false, state: "off", periodEnd: null }),
};

describe("the route", () => {
  it("is an interpreter page and is in the middleware's matcher", async () => {
    assert.equal(requiredRoleForPath("/upgrade"), "interpreter");
    assert.ok((INTERPRETER_PREFIXES as readonly string[]).includes("/upgrade"));
    const { config } = (await import("@/middleware")) as { config: { matcher: string[] } };
    assert.ok(config.matcher.includes("/upgrade/:path*"));
  });
});

describe("upgradeCopy", () => {
  it("offers a first-timer the 14-day free trial: $0 today, then $9/month, cancel anytime", () => {
    const c = upgradeCopy(STATES.free, null);
    assert.equal(c.upgradeLabel, "Start 14-day free trial");
    assert.ok(c.lines.includes("$0 today, then $9/month after 14 days. Cancel anytime."));
    assert.ok(!/trial has ended/i.test([c.heading, ...c.lines].join(" ")), "they never had one");
  });
  it("offers someone who already used a trial a plain subscription", () => {
    const c = upgradeCopy(STATES.used, null);
    assert.equal(c.upgradeLabel, "Subscribe to Interpreter Pro: $9/month");
    assert.ok(!/free trial|\$0 today/i.test([c.heading, ...c.lines].join(" ")));
    assert.equal(c.showUpgrade, true);
  });
  it("says the right thing for each state", () => {
    const trial = upgradeCopy(STATES.trialing, null);
    assert.ok(trial.lines.join(" ").includes("12 days left of your free trial"));
    assert.ok(trial.lines.join(" ").includes("Your first $9 charge is on December 29, 2026 unless you cancel before then."));
    assert.ok(upgradeCopy(STATES.active, null).lines.join(" ").includes("Renews on April 1, 2027"));
    assert.ok(upgradeCopy(STATES.canceling, null).heading.includes("April 1, 2027"));
    assert.ok(upgradeCopy(STATES.past_due, null).heading.includes("payment did not go through"));
    assert.ok(upgradeCopy(STATES.off, null).heading.includes("not switched on"));
  });
  it("offers the CTA to the free tier, and Manage billing to everyone with a subscription, the trial included", () => {
    const buttons = (key: string) => { const c = upgradeCopy(STATES[key], null); return [c.showUpgrade, c.showManage]; };
    assert.deepEqual(buttons("free"), [true, false]);
    assert.deepEqual(buttons("used"), [true, false]);
    for (const key of ["trialing", "active", "canceling", "past_due"]) assert.deepEqual(buttons(key), [false, true], key);
    assert.deepEqual(buttons("off"), [false, false]);
  });
  it("after a Checkout return it confirms rather than claims Pro until the webhook has landed", () => {
    const waiting = upgradeCopy(STATES.free, "success");
    assert.ok(waiting.lines.join(" ").includes("Confirming your subscription"));
    assert.equal(waiting.showUpgrade, false);
    assert.ok(upgradeCopy(STATES.active, "success").lines.join(" ").includes("Thank you"));
    assert.ok(upgradeCopy(STATES.trialing, "success").lines.join(" ").includes("Thank you"), "a trial is a subscription: no endless confirming");
    assert.ok(upgradeCopy(STATES.free, "cancelled").lines.join(" ").includes("No charge was made"));
  });
  it("tells the lapsed that agency work stays free, and never uses an em-dash", () => {
    for (const key of Object.keys(STATES)) {
      for (const status of [null, "success", "cancelled"] as const) {
        const c = upgradeCopy(STATES[key], status);
        assert.equal([c.heading, ...c.lines].join(" ").includes(EM_DASH), false, `${key} ${status}`);
      }
    }
    assert.ok(upgradeCopy(STATES.free, null).lines.join(" ").includes("Agency jobs"));
  });
});

describe("UpgradePanel", () => {
  const panel = async (state: string, status: "success" | "cancelled" | null = null) => {
    const { UpgradePanel } = await import("@/components/subscription/UpgradePanel");
    return renderToStaticMarkup(React.createElement(UpgradePanel, { pro: STATES[state], status }));
  };
  it("shows Manage billing to a subscriber, the right CTA to the free tier, none while confirming", async () => {
    assert.ok((await panel("active")).includes("Manage billing") && !(await panel("active")).includes("free trial"));
    assert.ok((await panel("free")).includes("Start 14-day free trial") && !(await panel("free")).includes("Manage billing"));
    assert.ok((await panel("used")).includes("Subscribe to Interpreter Pro: $9/month"));
    const waiting = await panel("free", "success");
    assert.ok(waiting.includes("Confirming your subscription") && !waiting.includes("Start 14-day free trial"));
  });
  it("has 44 px buttons and no em-dash", async () => {
    const html = await panel("past_due");
    assert.ok(html.includes("min-h-11"));
    assert.equal(html.includes(EM_DASH), false);
  });
});

describe("the Settings page", () => {
  it("settingsCopy: the free tier gets the CTA (and the trial terms for a first-timer); a subscriber gets Manage billing", async () => {
    const { settingsCopy } = await import("@/lib/subscription/copy");
    assert.deepEqual(settingsCopy(STATES.free), { line: "$0 today, then $9/month after 14 days. Cancel anytime.", link: "Start 14-day free trial" });
    assert.equal(settingsCopy(STATES.used).link, "Subscribe to Interpreter Pro: $9/month");
    for (const key of ["trialing", "active", "canceling", "past_due"]) assert.equal(settingsCopy(STATES[key]).link, "Manage billing", key);
    for (const key of Object.keys(STATES)) assert.equal(JSON.stringify(settingsCopy(STATES[key])).includes(EM_DASH), false, key);
  });
  it("links to /upgrade only when Pro is switched on, and keeps the page's own sign-in check", async () => {
    const { readFileSync } = await import("node:fs");
    // The card itself (components/interpreter/settings/ProCard.tsx) renders nothing while Pro is off; its render is tested in
    // tests/settings/interpreterSettingsCards.test.ts.
    const source = readFileSync("src/app/(interpreter)/interpreter-settings/page.tsx", "utf8");
    const card = readFileSync("src/components/interpreter/settings/ProCard.tsx", "utf8");
    assert.ok(source.includes("<ProCard pro={pro} />"));
    assert.ok(card.includes("if (!pro.enforced) return null;") && card.includes('href="/upgrade"'));
    assert.ok(source.includes("getServerSession(authOptions)"));
  });
});
