import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FORBIDDEN_ROUTES, MAX_SHOT_BYTES, SHOTS } from "@/components/marketing/shotsManifest";
import { REAL_NAMES } from "@/lib/marketing/realNames";

/** The 11 screenshots the landing page shows, and the routes it must never show. */

describe("the shots manifest", () => {
  it("has the 11 agreed ids, routes, roles and viewports", () => {
    assert.deepEqual(
      SHOTS.map((s) => [s.id, s.route.split("?")[0], s.role, s.viewport.width, s.viewport.height]),
      [
        ["desk-requests", "/requests", "agency", 1440, 900],
        ["desk-calendar", "/calendar", "agency", 1440, 900],
        ["desk-interpreters", "/interpreters", "agency", 1440, 900],
        ["desk-hours", "/hours-review", "agency", 1440, 900],
        ["desk-website", "/website-requests", "agency", 1440, 900],
        ["mob-home", "/interpreter-home", "interpreter", 390, 844],
        ["mob-jobs", "/jobs", "interpreter", 390, 844],
        ["mob-calendar", "/interpreter-calendar", "interpreter", 390, 844],
        ["mob-mileage", "/mileage", "interpreter", 390, 844],
        ["mob-work", "/my-work", "interpreter", 390, 844],
        ["mob-prep", "/prep", "interpreter", 390, 844],
      ],
    );
  });
  it("puts desktop shots in a MacBook and mobile shots in an iPhone, at their own output widths", () => {
    for (const s of SHOTS) {
      assert.equal(s.device, s.viewport.width === 1440 ? "macbook" : "iphone", s.id);
      assert.equal(s.outWidth, s.device === "macbook" ? 1100 : 780, s.id);
    }
  });
  it("never visits a forbidden route", () => {
    assert.ok(FORBIDDEN_ROUTES.includes("/billing") && FORBIDDEN_ROUTES.includes("/my-work/invoices"));
    for (const s of SHOTS) {
      const path = s.route.split("?")[0];
      for (const f of FORBIDDEN_ROUTES) assert.ok(path !== f && !path.startsWith(`${f}/`), `${s.id} ${f}`);
    }
  });
  it("has alt text of 40 to 250 characters that names no real person or organization", () => {
    for (const s of SHOTS) {
      assert.ok(s.alt.length >= 40 && s.alt.length <= 250, `${s.id}: ${s.alt.length}`);
      for (const n of REAL_NAMES) assert.ok(!s.alt.toLowerCase().includes(n.toLowerCase()), `${s.id}: ${n}`);
    }
  });
  it("has unique ids, a wait selector for each, and a size cap", () => {
    assert.equal(new Set(SHOTS.map((s) => s.id)).size, SHOTS.length);
    for (const s of SHOTS) assert.ok(s.waitFor.length > 0, s.id);
    assert.equal(MAX_SHOT_BYTES, 110_000);
  });
  it("opens the calendar in Day view by a click, because the view is not in the address", () => {
    assert.ok(SHOTS.find((s) => s.id === "desk-calendar")!.clicks?.some((c) => /day/i.test(c)));
  });
  it("scrolls the phone Home to the offers, leaving room for the sticky header", () => {
    const home = SHOTS.find((s) => s.id === "mob-home")!;
    assert.ok(home.scrollTo && (home.scrollOffset ?? 0) >= 60);
  });
  it("keeps the My work tabs (Invoices is still Coming soon) off the screen by scrolling past them", () => {
    const work = SHOTS.find((s) => s.id === "mob-work")!;
    assert.ok(work.scrollTo && (work.scrollOffset ?? 0) >= 60);
  });
  it("shows the phone calendar as a Day, because the month's columns do not fit 390 pixels", () => assert.ok(SHOTS.find((s) => s.id === "mob-calendar")!.clicks?.some((c) => /day/i.test(c))));
});

describe("what each shot waits for", () => {
  it("is content that exists only when the page has rows, never just the page frame", () => {
    for (const s of SHOTS) assert.ok(s.waitFor !== "main" && !/^h[1-6]$/.test(s.waitFor), `${s.id}: ${s.waitFor}`);
  });
});
