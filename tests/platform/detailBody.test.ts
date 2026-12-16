import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AccountDetailBody } from "@/components/platform/AccountDetailBody";
import { buildAccountDetail } from "@/lib/platform/details";
import type { RawAccountDetail } from "@/lib/platform/details";

(globalThis as { React?: typeof React }).React = React;

/** What the account drawer shows, rendered. */

const NOW = new Date(2026, 11, 17, 10, 0);
const raw = (over: Partial<RawAccountDetail>): RawAccountDetail => ({
  key: "u1", kind: "registered", name: "Avery Brooks", email: "avery@example.org", createdAt: new Date(2026, 2, 2), lastSignInAt: new Date(2026, 11, 15),
  lastSeenAt: new Date(2026, 11, 17, 9, 58), twoStep: true, roster: [{ agencyId: "agency-1", status: "approved", isActive: false }], jobs: { offered: 9, booked: 4, completed: 3 }, subscription: null, ...over,
});
const html = (over: Partial<RawAccountDetail>) => renderToStaticMarkup(React.createElement(AccountDetailBody, { detail: buildAccountDetail(raw(over), (id) => (id === "agency-1" ? "ASL Professionals" : id)), now: NOW }));
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("AccountDetailBody", () => {
  it("an interpreter with Pro: account, security, roster, jobs, billing and the Stripe link in a new tab", () => {
    const h = html({ subscription: { status: "active", cancelAtPeriodEnd: true, currentPeriodEnd: new Date(2027, 0, 5), stripeCustomerId: "cus_Q2abcXYZ019" } });
    const t = text(h);
    for (const s of ["avery@example.org", "Registered", "Signed up", "Mar 2, 2026", "Online now", "On", "ASL Professionals", "Archived", "Offered", "9", "Booked", "Completed", "Cancelling", "Ends", "Jan 5, 2027", "Cancels at period end", "Yes", "Open in Stripe"]) assert.ok(t.includes(s), s);
    assert.ok(h.includes('href="https://dashboard.stripe.com/customers/cus_Q2abcXYZ019"'));
    assert.match(h, /target="_blank" rel="noopener noreferrer"/);
    assert.ok(h.includes('title="Copy email"'), "a copy button for the email");
  });

  it("no Stripe customer, no link; agency staff have no jobs or billing; an email-only profile has no login", () => {
    assert.ok(!text(html({})).includes("Open in Stripe"));
    const staff = text(html({ kind: "agency", jobs: null, roster: [] }));
    assert.ok(staff.includes("Staff login") && !staff.includes("Billing") && !staff.includes("Offered"));
    const shadow = text(html({ kind: "email_only", twoStep: null, lastSignInAt: null, lastSeenAt: null }));
    assert.ok(shadow.includes("Added") && shadow.includes("No login") && !shadow.includes("Billing"));
  });

  it("has no em dashes", () => assert.ok(!html({}).includes("—")));
});
