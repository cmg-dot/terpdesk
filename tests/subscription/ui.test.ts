import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProView } from "@/lib/subscription/entitlement";
import { toPersonalJobView } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { GlossaryTermView } from "@/lib/glossary";
import type { TaxMiles } from "@/lib/expenses";
import type { CeuView, CycleView } from "@/lib/ceu";
import type { MyCredential } from "@/lib/validation/credential";
import type { ShareLinksBodyProps } from "@/components/calendar/interpreter/ShareLinksBody";
import type { FeedState } from "@/app/actions/calendarFeed";

(globalThis as { React?: typeof React }).React = React;

/** A lapsed interpreter sees the same records read-only, with an upgrade notice; add and edit controls are gone, delete and export stay. */

const EM_DASH = String.fromCharCode(0x2014);
const pro = (over: Partial<ProView> = {}): ProView => ({ enforced: true, canUsePro: true, state: "active", trialDaysLeft: null, periodEnd: null, trialUsed: true, ...over });
const LAPSED = pro({ canUsePro: false, state: "free" });
const within = async (view: ProView, child: () => Promise<React.ReactElement>): Promise<string> => {
  const { ProProvider } = await import("@/components/subscription/ProContext");
  return renderToStaticMarkup(React.createElement(ProProvider, { pro: view }, await child()));
};
const notice = async (view: ProView, what: string): Promise<string> => {
  const { ProNotice } = await import("@/components/subscription/ProNotice");
  return renderToStaticMarkup(React.createElement(ProNotice, { pro: view, what } as never));
};

describe("ProNotice", () => {
  it("shows nothing when Pro is not switched on, when subscribed, or with more than 7 trial days left", async () => {
    assert.equal(await notice(pro({ enforced: false, state: "off" }), "expenses"), "");
    assert.equal(await notice(pro(), "expenses"), "");
    assert.equal(await notice(pro({ state: "trialing", trialDaysLeft: 8 }), "expenses"), "");
  });
  it("counts the last days of a trial", async () => {
    assert.ok((await notice(pro({ state: "trialing", trialDaysLeft: 3 }), "expenses")).includes("3 days left of your free trial"));
    assert.ok((await notice(pro({ state: "trialing", trialDaysLeft: 1 }), "expenses")).includes("1 day left of your free trial"));
  });
  it("tells a lapsed interpreter their records are kept and links to /upgrade", async () => {
    const html = await notice(LAPSED, "expenses");
    assert.ok(html.includes("data-pro-notice=\"locked\"") && html.includes('href="/upgrade"'));
    assert.ok(html.includes("kept") && html.includes("view and export"));
    assert.equal(html.includes(EM_DASH), false);
  });
  it("on the free tier, never says a trial ended, and offers the trial or the subscription", async () => {
    const first = await notice(pro({ canUsePro: false, state: "free", trialUsed: false }), "glossary");
    assert.ok(first.includes("Start 14-day free trial") && !/trial (?:of Interpreter Pro )?has ended/i.test(first));
    assert.ok((await notice(LAPSED, "glossary")).includes("Subscribe to Interpreter Pro: $9/month"));
  });
  it("says the feed and the links are paused and that agency jobs stay free", async () => {
    for (const what of ["calendar feed", "open-times links"]) {
      const html = await notice(LAPSED, what);
      assert.ok(html.includes("paused") && /agency jobs stay free/i.test(html), what);
    }
  });
  it("reads the interpreter's state from the page when no view is passed", async () => {
    const { ProNotice } = await import("@/components/subscription/ProNotice");
    const html = await within(LAPSED, async () => React.createElement(ProNotice, { what: "glossary" } as never));
    assert.ok(html.includes("data-pro-notice"));
  });
});

describe("useProLocked", () => {
  it("is false with no provider and for a subscriber, true only for an enforced lapsed view", async () => {
    const { lockedOf } = await import("@/components/subscription/ProContext");
    assert.deepEqual([lockedOf(null), lockedOf(pro()), lockedOf(pro({ enforced: false, canUsePro: true, state: "off" })), lockedOf(LAPSED)], [false, false, false, true]);
  });
});

describe("personal jobs", () => {
  const job: PersonalJobView = toPersonalJobView({
    id: "11111111-1111-4111-8111-111111111111", label: "Class", setting: "Education", startsAt: new Date("2026-12-07T17:00:00Z"), endsAt: new Date("2026-12-07T19:30:00Z"),
    timeZone: "America/Los_Angeles", breakMinutes: 30, miles: null, roundTrip: false, countedMiles: null,
  });
  const board = async (view: ProView) => {
    const { PersonalJobsBoard } = await import("@/components/myWork/PersonalJobsBoard");
    return within(view, async () => React.createElement(PersonalJobsBoard, { initialJobs: [job], defaultTimeZone: "America/Los_Angeles", generatedAt: "2026-12-07T12:00:00.000Z" }));
  };
  it("unlocked: Add and Edit are there", async () => {
    const html = await board(pro());
    assert.ok(html.includes("Add a personal job") && html.includes(">Edit<"));
  });
  it("locked: no Add, no Edit, but Delete, the export and the notice remain", async () => {
    const html = await board(LAPSED);
    assert.equal(html.includes("Add a personal job"), false);
    assert.equal(html.includes(">Edit<"), false);
    assert.ok(html.includes(">Delete<") && html.includes("/api/my-work/export") && html.includes("data-pro-notice"));
  });
});

describe("glossary", () => {
  const term: GlossaryTermView = { id: "00000000-0000-4000-8000-000000000001", term: "discharge", rendering: "PAPERS", sourceLang: "English", targetLang: "ASL", setting: "Medical", note: "", createdAt: "2026-11-01T00:00:00.000Z" };
  const board = async (view: ProView) => {
    const { GlossaryBoard } = await import("@/components/glossary/GlossaryBoard");
    return within(view, async () => React.createElement(GlossaryBoard, { initialTerms: [term] }));
  };
  it("unlocked: Add, Import and Edit are there", async () => {
    const html = await board(pro());
    assert.ok(html.includes("Add a term") && html.includes("Import CSV") && html.includes(">Edit<"));
  });
  it("locked: no Add, Import or Edit; Delete and the export remain", async () => {
    const html = await board(LAPSED);
    for (const text of ["Add a term", "Import CSV", ">Edit<"]) assert.equal(html.includes(text), false, text);
    assert.ok(html.includes(">Delete<") && html.includes("/api/glossary/export") && html.includes("data-pro-notice"));
  });
});

describe("renewals and CEUs", () => {
  const cycle: CycleView = { id: "11111111-1111-4111-8111-111111111111", credentialId: null, label: "Certification cycle", cycleStart: "2023-01-01", cycleEnd: "2099-12-31", unit: "ceu", requiredTotal: 8, requiredEthics: 1, requiredPpo: null };
  const data = { status: "ok" as const, cycles: [cycle], entries: [] } satisfies { status: "ok" } & CeuView;
  const tab = async (view: ProView) => {
    const { CeuTab } = await import("@/components/profile/ceu/CeuTab");
    return within(view, async () => React.createElement(CeuTab, { data, onData: () => undefined, credentials: [] as MyCredential[], timeZone: "America/Los_Angeles" }));
  };
  it("unlocked: New cycle, Log a training, Log training and Edit are there", async () => {
    const html = await tab(pro());
    for (const text of ["New cycle", "Log a training", "Log training", ">Edit<"]) assert.ok(html.includes(text), text);
  });
  it("locked: all four are gone; Delete remains", async () => {
    const html = await tab(LAPSED);
    for (const text of ["New cycle", "Log a training", "Log training", ">Edit<"]) assert.equal(html.includes(text), false, text);
    assert.ok(html.includes(">Delete<") && html.includes("data-pro-notice"));
  });
});

describe("expenses", () => {
  const board = async (view: ProView) => {
    const { ExpensesBoard } = await import("@/components/myWork/expenses/ExpensesBoard");
    const miles: TaxMiles = { agency: { status: "ok", approved: [], pending: [] }, personal: { status: "ok", items: [] } };
    return within(view, async () => React.createElement(ExpensesBoard, { expenses: [], jobs: [], miles, today: "2026-12-07", onExpenses: () => undefined }));
  };
  it("shows Add expense only to someone who may use Pro", async () => {
    assert.ok((await board(pro())).includes("Add expense"));
    assert.equal((await board(LAPSED)).includes("Add expense"), false);
  });
});

describe("the calendar feed and open-times links", () => {
  const feedBody = async (state: FeedState | "loading", locked: boolean) => {
    const { CalendarFeedBody } = await import("@/components/calendar/interpreter/CalendarFeedBody");
    const feed = { state, url: null, busy: null, error: null, create: async () => undefined, rotate: async () => undefined, revoke: async () => undefined, setDetail: async () => undefined };
    return renderToStaticMarkup(React.createElement(CalendarFeedBody, { feed: feed as never, locked }));
  };
  const ACTIVE: FeedState = { status: "active", feed: { detailLevel: "busy", createdAt: "2026-12-01T00:00:00.000Z", rotatedAt: null, lastFetchedAt: null } };
  it("an interpreter without a feed can create one, unless locked", async () => {
    assert.ok((await feedBody({ status: "none" }, false)).includes("Create feed link"));
    assert.equal((await feedBody({ status: "none" }, true)).includes("Create feed link"), false);
  });
  it("a locked interpreter with a feed can only revoke it", async () => {
    const open = await feedBody(ACTIVE, false);
    assert.ok(open.includes("Rotate link") && open.includes("Revoke"));
    const locked = await feedBody(ACTIVE, true);
    assert.equal(locked.includes("Rotate link"), false);
    assert.ok(locked.includes("Revoke"));
    assert.ok(locked.includes('aria-checked') && /<fieldset[^>]*disabled/.test(locked), "the detail choice is shown but cannot be changed");
  });
  const shareProps = (locked: boolean): ShareLinksBodyProps => ({
    state: { status: "ok", links: [{ id: "a", label: "School", createdAt: "2026-12-01T12:00:00.000Z", expiresAt: "2027-01-05T12:00:00.000Z", lastViewedAt: null }], viewerName: "Sam R.", hasWeeklyHours: true },
    url: null, busy: null, error: null, create: async () => true, revoke: async () => undefined, locked,
  });
  it("open-times links: no create form when locked, revoke stays", async () => {
    const { ShareLinksBody } = await import("@/components/calendar/interpreter/ShareLinksBody");
    const open = renderToStaticMarkup(React.createElement(ShareLinksBody, shareProps(false)));
    const locked = renderToStaticMarkup(React.createElement(ShareLinksBody, shareProps(true)));
    assert.ok(open.includes("Create link") && open.includes("Revoke"));
    assert.equal(locked.includes("Create link"), false);
    assert.ok(locked.includes("Revoke"));
  });
});

describe("the Calendar page's shortcut", () => {
  it("offers Add a personal job only to someone who may use Pro", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/app/(interpreter)/interpreter-calendar/page.tsx", "utf8");
    assert.ok(/\{!lockedOf\(pro\) && \(\s*<Link href="\/my-work"/.test(source));
    assert.ok(source.includes("useProView()"));
  });
});
