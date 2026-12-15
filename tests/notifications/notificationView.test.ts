import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { contrast, over, parseColor } from "@/lib/darkScheme/color";
import type { Rgba } from "@/lib/darkScheme/color";
import { DARK, darkValue, lightValue, parseColorClass } from "@/lib/darkScheme/remap";
import { CATEGORY_TONE, ROW_TEXT, actionLabel, categoryOf, filterNotifications, relativeTime } from "@/lib/notificationView";
import type { NotificationCategory } from "@/lib/notificationView";
import type { MyNotification } from "@/app/actions/notificationActions";

(globalThis as { React?: typeof React }).React = React;

/** The bell's popover: what each notice looks like (category, time, where it goes), the All / Unread filter, and contrast in both schemes. */

type Input = Parameters<typeof categoryOf>[0];
const job = (title: string, kind: string | null = null): Input => ({ title, type: "job", kind });

describe("categoryOf", () => {
  const cases: [Input, NotificationCategory][] = [
    // Good news: green.
    [job("Offer accepted", "offer_accepted"), "booked"],
    [job("You were auto-booked for a job", "booking_added"), "booked"],
    [job("You have been assigned to a job", "booking_added"), "booked"],
    // Something fell through or was called off: rose.
    [job("Offer declined", "offer_declined"), "cancelled"],
    [job("Offer expired", "offer_expired"), "cancelled"],
    [job("Appointment cancelled", "booking_cancelled"), "cancelled"],
    [job("Removed from a booking", "booking_removed"), "cancelled"],
    [job("Appointment voided"), "cancelled"],
    [job("Appointment closed"), "cancelled"],
    [job("Offer withdrawn"), "cancelled"],
    [job("Assignment given back"), "cancelled"],
    [job("A reply mentions cancelling"), "cancelled"],
    [job("Cancellation requested by email"), "cancelled"],
    // A person has to look at it: amber.
    [job("Cancellation notice needs a check"), "attention"],
    [job("Voided notice needs a review"), "attention"],
    [job("Unable-to-fill notice needs a review"), "attention"],
    [job("Service verification needs review"), "attention"],
    [job("Service verification differs from recorded hours"), "attention"],
    [job("Form time differs from the job"), "attention"],
    [job("Hours correction requested"), "attention"],
    [job("ODHH hours need an interpreter"), "attention"],
    [job("ODHH hours need a look"), "attention"],
    [job("Service verification without a request"), "attention"],
    [job("Hours report for a job not in terpDESK"), "attention"],
    // Hours to review: sky.
    [job("ODHH hours to review"), "hours"],
    [job("Timesheet submitted"), "hours"],
    // Offers and job updates: the brand accent.
    [job("New job offer"), "offer"],
    [job("New request from the public form"), "offer"],
    [job("Job details updated"), "offer"],
    [job("Schedule updated", "booking_time_changed"), "offer"],
    [job("Booking notes updated"), "offer"],
    // Questions and messages: the brand accent, a speech bubble.
    [job("Question before accepting", "offer_question"), "message"],
    [job("The agency answered your question", "question_answered"), "message"],
    [job("Message from the agency"), "message"],
    // Agency join and other account notices: neutral.
    [{ title: "New join request", type: "agency", kind: null }, "system"],
    [{ title: "Your request was declined", type: "agency", kind: null }, "system"],
    [{ title: "Agency connection removed", type: "agency", kind: null }, "system"],
    [{ title: "Website profile needs review", type: "agency", kind: null }, "system"],
    [{ title: "Confidentiality agreement signed", type: "system", kind: null }, "system"],
    [job("Something new nobody mapped yet"), "system"],
  ];
  for (const [input, want] of cases) it(`${input.title} -> ${want}`, () => assert.equal(categoryOf(input), want));

  it("the banner kind wins over the words in the title", () => {
    assert.equal(categoryOf(job("Anything at all", "offer_accepted")), "booked");
    assert.equal(categoryOf(job("Anything at all", "booking_cancelled")), "cancelled");
  });
});

describe("actionLabel", () => {
  const cases: [string | null, string | null][] = [
    ["/requests/6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11#staffing", "Open Staffing"],
    ["/inbox", "Open Inbox"],
    ["/hours-review", "Review Hours"],
    ["/jobs/6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11", "View Job"],
    ["/jobs", "Open Jobs"],
    ["/requests/6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11", "Open Request"],
    ["/requests/6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11?question=abc", "Open Request"],
    ["/requests", "Open Requests"],
    ["/interpreters?tab=requests", "Open Join Requests"],
    ["/interpreters?tab=website", "Open Website Profiles"],
    ["/interpreters/6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11", "View Interpreter"],
    ["/interpreters", "Open Interpreters"],
    ["/agencies", "Open Agencies"],
    ["/profile", "Open Profile"],
    ["/somewhere-new", "Open"],
    [null, null],
  ];
  for (const [href, want] of cases) it(`${href} -> ${want}`, () => assert.equal(actionLabel(href), want));
});

describe("relativeTime", () => {
  const now = new Date(2026, 11, 16, 15, 0, 0);
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const MIN = 60_000;
  it("under a minute, or a clock a little ahead, is Just now", () => {
    assert.equal(relativeTime(ago(0), now), "Just now");
    assert.equal(relativeTime(ago(59_000), now), "Just now");
    assert.equal(relativeTime(ago(-30_000), now), "Just now");
  });
  it("minutes, then hours", () => {
    assert.equal(relativeTime(ago(MIN), now), "1m ago");
    assert.equal(relativeTime(ago(12 * MIN), now), "12m ago");
    assert.equal(relativeTime(ago(59 * MIN), now), "59m ago");
    assert.equal(relativeTime(ago(60 * MIN), now), "1h ago");
    assert.equal(relativeTime(ago(3 * 60 * MIN + 20 * MIN), now), "3h ago");
    assert.equal(relativeTime(ago(23 * 60 * MIN), now), "23h ago");
  });
  it("a day or more is the date, with the year only when it is not this year", () => {
    assert.equal(relativeTime(new Date(2026, 11, 15, 9, 0).toISOString(), now), "Dec 15");
    assert.equal(relativeTime(new Date(2026, 0, 2, 9, 0).toISOString(), now), "Jan 2");
    assert.equal(relativeTime(new Date(2025, 11, 30, 9, 0).toISOString(), now), "Dec 30, 2025");
  });
  it("a bad timestamp shows nothing rather than Invalid Date", () => assert.equal(relativeTime("not a date", now), ""));
});

const notice = (id: string, isRead: boolean): MyNotification => ({ id, title: "Offer accepted", message: "m", type: "job", kind: null, href: null, isRead, createdAt: new Date(2026, 11, 16).toISOString() });

describe("filterNotifications", () => {
  const items = [notice("a", false), notice("b", true), notice("c", false)];
  it("All keeps every notice in order", () => assert.deepEqual(filterNotifications(items, "all").map((n) => n.id), ["a", "b", "c"]));
  it("Unread keeps only the unread ones, in order", () => assert.deepEqual(filterNotifications(items, "unread").map((n) => n.id), ["a", "c"]));
  it("Unread with everything read is empty", () => assert.deepEqual(filterNotifications([notice("b", true)], "unread"), []));
});

/** Light: the colour as written on white. Dark: the generated dark-scheme value, a translucent tint laid over the dark card. */
const colorOf = (token: string, dark: boolean): Rgba => {
  const cls = parseColorClass(token) ?? assert.fail(`${token} is not a colour class`);
  return parseColor((dark && darkValue(cls)) || lightValue(cls)) as Rgba;
};
const solid = (c: Rgba, under: string): Rgba => over(c, parseColor(under) as Rgba);
const classes = (s: string) => s.split(/\s+/);
const pick = (s: string, prop: "bg" | "text") => classes(s).find((c) => c.startsWith(`${prop}-`)) ?? assert.fail(`no ${prop} in ${s}`);
const check = (label: string, fg: Rgba | string, bg: Rgba | string) => {
  const ratio = contrast(fg, bg);
  assert.ok(ratio >= 4.5, `${label}: ${ratio.toFixed(2)} < 4.5`);
};

describe("contrast", () => {
  const hued = (Object.keys(CATEGORY_TONE) as NotificationCategory[]).filter((c) => !CATEGORY_TONE[c].includes("var("));
  it("covers the green, rose, amber, sky and neutral badges (the brand badges use --tint, checked per accent in accentContrast)", () => {
    assert.deepEqual(hued.sort(), ["attention", "booked", "cancelled", "hours", "system"]);
    for (const c of ["offer", "message"] as const) assert.equal(CATEGORY_TONE[c], "bg-[var(--tint)] text-[var(--tint-ink)]");
  });
  for (const dark of [false, true]) {
    it(`every hued badge's icon colour is at least 4.5:1 on its own tint (${dark ? "dark" : "light"})`, () => {
      for (const c of hued) {
        const tone = CATEGORY_TONE[c];
        const card = dark ? DARK.card : "#FFFFFF";
        check(`${c} ${dark ? "dark" : "light"}`, colorOf(pick(tone, "text"), dark), solid(colorOf(pick(tone, "bg"), dark), card));
      }
    });
  }

  const css = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");
  const canvasIn = (text: string, selector: string) => {
    const start = text.indexOf(`${selector} {`);
    return /--canvas:\s*([^;]+);/.exec(text.slice(start, text.indexOf("\n}", start)))?.[1].trim() ?? assert.fail(`${selector} --canvas`);
  };
  const lightRows = ["#FFFFFF", canvasIn(css("src", "app", "globals.css"), ":root"), canvasIn(css("src", "app", "themes.css"), ':root[data-theme="asl_professionals"]')];
  const darkRows = [DARK.card, canvasIn(css("src", "app", "interpreter-scheme.css"), ':root[data-scheme="dark"]'), DARK.raised];

  it("row text (title read and unread, description, time) is at least 4.5:1 on read, unread and hovered rows, light and dark", () => {
    for (const [name, token] of Object.entries(ROW_TEXT)) {
      for (const bg of lightRows) check(`${name} light on ${bg}`, colorOf(token, false), bg);
      for (const bg of darkRows) check(`${name} dark on ${bg}`, colorOf(token, true), bg);
    }
  });

  it("the generated dark sheet carries every badge and row colour (re-run scripts/gen-interpreter-dark.mts after changing them)", () => {
    const generated = css("src", "app", "interpreter-dark.generated.css");
    const tokens = [...hued.flatMap((c) => classes(CATEGORY_TONE[c])), ...Object.values(ROW_TEXT)];
    for (const token of tokens) {
      const cls = parseColorClass(token) ?? assert.fail(token);
      if (darkValue(cls)) assert.ok(generated.includes(`.${token.replace(/[[\]():/#.,]/g, "\\$&")}`), `${token} missing from the dark sheet`);
    }
  });
});

describe("NotificationRow", () => {
  let Row: typeof import("@/components/notifications/NotificationRow").NotificationRow;
  before(async () => ({ NotificationRow: Row } = await import("@/components/notifications/NotificationRow")));
  const now = new Date(2026, 11, 16, 15, 0);
  const render = (over: Partial<MyNotification>) =>
    renderToStaticMarkup(React.createElement(Row, { item: { ...notice("n1", false), createdAt: new Date(now.getTime() - 12 * 60_000).toISOString(), ...over }, now, onOpen: () => undefined, onMarkRead: () => undefined }));
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

  it("shows the category badge, the title, the time, the description and where it goes", () => {
    const html = render({ title: "Offer accepted", kind: "offer_accepted", message: "Dana accepted.", href: "/requests/x#staffing" });
    const t = text(html);
    for (const s of ["Offer accepted", "12m ago", "Dana accepted.", "Open Staffing"]) assert.ok(t.includes(s), s);
    assert.ok(html.includes('data-category="booked"'));
    assert.ok(html.includes("line-clamp-2"));
  });

  it("an unread notice has its own Mark as read button, never inside the row's button", () => {
    const html = render({ title: "New job offer" });
    assert.ok(html.includes('aria-label="Mark as read: New job offer"'));
    assert.doesNotMatch(html, /<button[^>]*>(?:(?!<\/button>)[\s\S])*<button/, "no button inside a button");
  });

  it("a read notice has no Mark as read button, and a notice with no link has no action label", () => {
    const html = render({ isRead: true, href: null });
    assert.ok(!html.includes("Mark as read"));
    assert.ok(!/Open|View|Review Hours/.test(text(html)));
  });

  it("new copy has no em dashes", () => assert.ok(!readFileSync(join(process.cwd(), "src", "components", "notifications", "NotificationRow.tsx"), "utf8").includes("—")));
});
