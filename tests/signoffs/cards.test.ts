import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";
import type { ProView } from "@/lib/subscription/entitlement";

(globalThis as { React?: typeof React }).React = React;

/** Job cards: a clear Signed off state (details on demand, hours locked), a Ready badge for recent unsigned jobs, and one action row. */

const DAY = 24 * 60 * 60 * 1000;
const LAPSED: ProView = { enforced: true, canUsePro: false, state: "free", trialDaysLeft: null, periodEnd: null, trialUsed: true };
const job: PersonalJobView = {
  id: "00000000-0000-4000-8000-000000000101", label: "", setting: "Medical", startsAt: "2026-12-09T17:00:00.000Z", endsAt: "2026-12-09T18:30:00.000Z",
  timeZone: "America/Los_Angeles", breakMinutes: 15, miles: null, roundTrip: false, countedMiles: null, workedMinutes: 75,
};
const ENDED = Date.parse(job.endsAt);
const meta: SignoffMeta = { id: "s-1", jobId: job.id, signerName: "Pat Lee", interpreterName: "", signedAt: "2026-12-09T18:35:00.000Z", hours: { startsAt: job.startsAt, endsAt: job.endsAt, breakMinutes: 15, timeZone: job.timeZone, setting: "Medical" } };

const row = async (props: Record<string, unknown>, pro: ProView | null = null): Promise<string> => {
  const { PersonalJobRow } = await import("@/components/myWork/PersonalJobRow");
  const { ProProvider } = await import("@/components/subscription/ProContext");
  const el = React.createElement(PersonalJobRow, { job, nowMs: ENDED + DAY, onEdit: () => undefined, onSaved: () => undefined, onCancelEdit: () => undefined, onDelete: async () => null, onSignoffChange: () => undefined, ...props });
  return renderToStaticMarkup(pro ? React.createElement(ProProvider, { pro }, el) : el);
};

describe("signoffBadge", () => {
  it("names the card's sign-off state", async () => {
    const { signoffBadge, READY_WINDOW_DAYS } = await import("@/lib/signoffs/rules");
    const s = { signed: false, locked: false };
    assert.equal(READY_WINDOW_DAYS, 14);
    assert.equal(signoffBadge(job, s, ENDED + DAY), "ready");
    assert.equal(signoffBadge(job, s, ENDED + 14 * DAY), "ready", "exactly 14 days");
    assert.equal(signoffBadge(job, s, ENDED + 14 * DAY + 60_000), null, "14 days and a minute");
    assert.equal(signoffBadge(job, s, ENDED - 60_000), null, "still in progress");
    assert.equal(signoffBadge(job, { ...s, invoicedLabel: "INV-0003" }, ENDED + DAY), null);
    assert.equal(signoffBadge(job, { ...s, invoicedLabel: "Draft" }, ENDED + DAY), "ready");
    assert.equal(signoffBadge(job, { ...s, locked: true }, ENDED + DAY), null);
    assert.equal(signoffBadge(job, { signed: true, locked: true, invoicedLabel: "INV-0003" }, ENDED + 90 * DAY), "signed");
  });
});

describe("copy", () => {
  it("removeBlockedText", async () => {
    const { removeBlockedText, HOURS_LOCKED_NOTE } = await import("@/lib/signoffs/copy");
    assert.equal(removeBlockedText("Draft"), "On a draft invoice. Remove it from the draft first.");
    assert.equal(removeBlockedText("INV-0047"), "On invoice INV-0047. Remove it from the invoice first.");
    assert.equal(removeBlockedText(undefined), null);
    assert.equal(HOURS_LOCKED_NOTE, "Hours locked: the date, times, time zone, break and setting can't be changed while signed.");
  });
});

describe("the card", () => {
  it("a signed card", async () => {
    const html = await row({ signable: true, signoff: meta });
    assert.match(html, /<button(?=[^>]*aria-expanded="false")(?=[^>]*aria-controls="[^"]+")[^>]*>[\s\S]*?Signed off/);
    assert.ok(!html.includes("Remove sign-off"), "hidden until expanded");
    assert.match(html, /data-when=""[\s\S]*?Locked/);
    assert.ok(!html.includes("Ready for sign-off") && !html.includes("Get sign-off"));
  });
  it("a ready card keeps one action row", async () => {
    const html = await row({ signable: true, signoff: null });
    assert.ok(html.includes("Ready for sign-off"));
    const actions = /data-job-actions=""[\s\S]*$/.exec(html)?.[0] ?? "";
    for (const name of ["Get sign-off", "Edit", "Delete"]) assert.ok(new RegExp(`>${name}<`).test(actions), name);
    assert.equal(html.match(/data-job-actions=""/g)?.length, 1);
  });
  it("an older job keeps Get sign-off without the badge", async () => {
    const html = await row({ signable: true, signoff: null, nowMs: ENDED + 20 * DAY });
    assert.ok(html.includes(">Get sign-off<") && !html.includes("Ready for sign-off"));
  });
  it("a lapsed interpreter sees no Ready badge", async () => {
    const html = await row({ signable: true, signoff: null }, LAPSED);
    assert.ok(!html.includes("Ready for sign-off") && !html.includes("Get sign-off"));
  });
});
