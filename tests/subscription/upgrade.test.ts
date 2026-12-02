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
const view = (over: Partial<ProView> = {}): ProView => ({ enforced: true, canUsePro: true, state: "active", trialDaysLeft: null, periodEnd: "2027-04-01T00:00:00.000Z", ...over });
const STATES: Record<string, ProView> = {
  trialing: view({ state: "trialing", trialDaysLeft: 12, periodEnd: null }),
  free: view({ state: "free", canUsePro: false, periodEnd: null }),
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
  it("says the right thing for each state", () => {
    assert.ok(upgradeCopy(STATES.trialing, null).lines.join(" ").includes("12 days left of your free trial"));
    assert.ok(upgradeCopy(STATES.free, null).heading.includes("trial has ended"));
    assert.ok(upgradeCopy(STATES.free, null).lines.join(" ").includes("$9 a month"));
    assert.ok(upgradeCopy(STATES.active, null).lines.join(" ").includes("Renews on April 1, 2027"));
    assert.ok(upgradeCopy(STATES.canceling, null).heading.includes("April 1, 2027"));
    assert.ok(upgradeCopy(STATES.past_due, null).heading.includes("payment did not go through"));
    assert.ok(upgradeCopy(STATES.off, null).heading.includes("not switched on"));
  });
  it("offers Upgrade to the trial and the lapsed, and Manage billing to everyone who pays", () => {
    const buttons = (key: string) => { const c = upgradeCopy(STATES[key], null); return [c.showUpgrade, c.showManage]; };
    assert.deepEqual(buttons("trialing"), [true, false]);
    assert.deepEqual(buttons("free"), [true, false]);
    for (const key of ["active", "canceling", "past_due"]) assert.deepEqual(buttons(key), [false, true], key);
    assert.deepEqual(buttons("off"), [false, false]);
  });
  it("after a Checkout return it confirms rather than claims Pro until the webhook has landed", () => {
    const waiting = upgradeCopy(STATES.free, "success");
    assert.ok(waiting.lines.join(" ").includes("Confirming your payment"));
    assert.equal(waiting.showUpgrade, false);
    assert.ok(upgradeCopy(STATES.active, "success").lines.join(" ").includes("Thank you"));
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
  it("shows both buttons for a payer, only Upgrade for the lapsed, none while confirming", async () => {
    assert.ok((await panel("active")).includes("Manage billing") && !(await panel("active")).includes("Upgrade to Interpreter Pro"));
    assert.ok((await panel("free")).includes("Upgrade to Interpreter Pro") && !(await panel("free")).includes("Manage billing"));
    const waiting = await panel("free", "success");
    assert.ok(waiting.includes("Confirming your payment") && !waiting.includes("Upgrade to Interpreter Pro"));
  });
  it("has 44 px buttons and no em-dash", async () => {
    const html = await panel("past_due");
    assert.ok(html.includes("min-h-11"));
    assert.equal(html.includes(EM_DASH), false);
  });
});

describe("the Settings page", () => {
  it("links to /upgrade only when Pro is switched on, and keeps the page's own sign-in check", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/app/(interpreter)/interpreter-settings/page.tsx", "utf8");
    assert.ok(/pro\.enforced && \(/.test(source) && source.includes('href="/upgrade"'));
    assert.ok(source.includes("getServerSession(authOptions)"));
  });
});
