import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShareLinksBodyProps } from "@/components/calendar/interpreter/ShareLinksBody";
import type { ShareLinkSummary } from "@/lib/availabilityShare/store";

(globalThis as { React?: typeof React }).React = React;

/** "Share your open times" on the Calendar page. The body is drawn from what it is given, so every state is checked without a server. */

const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), "utf8");
const noon = (date: string) => `${date}T12:00:00.000Z`;
const link = (id: string, label: string, lastViewedAt: string | null): ShareLinkSummary => ({ id, label, createdAt: noon("2026-12-01"), expiresAt: noon("2027-01-05"), lastViewedAt });
const LINKS = [link("a", "Northside school", noon("2026-12-03")), link("b", "Interpreting co-op", null)];
type Ok = Extract<ShareLinksBodyProps["state"], { status: "ok" }>;
const ok = (over: Partial<Ok> = {}): Ok => ({ status: "ok", links: LINKS, viewerName: "Sam R.", hasWeeklyHours: true, ...over });
const render = async (props: Partial<ShareLinksBodyProps>): Promise<string> => {
  const { ShareLinksBody } = await import("@/components/calendar/interpreter/ShareLinksBody");
  const all: ShareLinksBodyProps = { state: ok(), url: null, busy: null, error: null, create: async () => true, revoke: async () => undefined, ...props };
  return renderToStaticMarkup(React.createElement(ShareLinksBody, all)).replace(/&#x27;/g, "'");
};
/** The opening tag of the button holding this text. */
const buttonOf = (html: string, text: string): string => {
  const found = html.split("<button").find((part) => part.split("</button>")[0].includes(`>${text}`));
  assert.ok(found, `a "${text}" button`);
  return found.split(">")[0];
};

describe("with weekly hours set", () => {
  it("says what viewers see, how many links are on, and offers a label and three lengths", async () => {
    const html = await render({});
    for (const text of ["Viewers see: Sam R., your time zone, and open times for the next 4 weeks.", "2 of 5 links", "Only you see this. No client names or patient details.", "Create link", "7 days", "30 days", "90 days"]) assert.ok(html.includes(text), text);
    assert.match(html, /<input[^>]*maxlength="60"/i);
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
    assert.deepEqual(radios.map((r) => [/value="(\d+)"/.exec(r)?.[1], r.includes("checked")]), [["7", false], ["30", true], ["90", false]]);
  });
  it("lists each link with its label, expiry, last opening and Revoke", async () => {
    const html = await render({});
    for (const text of ["Northside school", "expires Jan 5", "last opened Dec 3", "Interpreting co-op", "not opened yet"]) assert.ok(html.includes(text), text);
    assert.equal((html.match(/>Revoke</g) ?? []).length, 2);
  });
  it("shows a new address once, with Copy and the shown-once note", async () => {
    const html = await render({ url: "https://example.test/open-times/abc" });
    for (const text of ['value="https://example.test/open-times/abc"', "Copy link", "Copy this link now. For your security it is shown only once."]) assert.ok(html.includes(text), text);
    assert.ok(!(await render({})).includes("Copy link"));
  });
  it("stops at five links", async () => {
    const full = ok({ links: ["a", "b", "c", "d", "e"].map((id) => link(id, id, null)) });
    const html = await render({ state: full });
    assert.ok(html.includes("5 of 5 links") && html.includes("Revoke one to make another."));
    assert.ok(buttonOf(html, "Create link").includes("disabled"));
  });
  it("disables its buttons while something is being saved, and shows a problem", async () => {
    const html = await render({ busy: "create", error: "We could not do that. Please try again." });
    assert.ok(buttonOf(html, "Creating...").includes("disabled"));
    assert.ok(html.includes("We could not do that. Please try again."));
  });
});

describe("without weekly hours", () => {
  it("asks for them first, with no form", async () => {
    const html = await render({ state: ok({ links: [], hasWeeklyHours: false }) });
    assert.ok(html.includes("Set your usual weekly hours first.") && html.includes('href="#weekly-hours"'));
    assert.ok(!html.includes("Create link") && !html.includes("your links show no open times"));
  });
  it("says that existing links show nothing, and still lets them be revoked", async () => {
    const html = await render({ state: ok({ hasWeeklyHours: false }) });
    assert.ok(html.includes("your links show no open times"));
    assert.equal((html.match(/>Revoke</g) ?? []).length, 2);
  });
});

describe("other states", () => {
  it("each says why", async () => {
    assert.ok((await render({ state: "loading" })).includes("Loading..."));
    assert.ok((await render({ state: { status: "not_ready" } })).includes("Share links are not set up on this database yet. Please check back soon."));
    assert.ok((await render({ state: { status: "not_linked" } })).includes("Connect your interpreter profile (use the link we emailed you) before sharing your times."));
    assert.ok((await render({ state: { status: "error" } })).includes("We couldn't load your share links. Please refresh the page."));
  });
});

describe("on the page", () => {
  const PAGE = ["src", "app", "(interpreter)", "interpreter-calendar", "page.tsx"];
  const NEW = [
    ["src", "hooks", "useShareLinks.ts"], ["src", "components", "calendar", "interpreter", "ShareLinksCard.tsx"], ["src", "components", "calendar", "interpreter", "ShareLinksBody.tsx"],
    ["src", "components", "calendar", "interpreter", "ShareLinkRow.tsx"], ["src", "components", "calendar", "interpreter", "cardStyles.ts"],
  ];

  it("sits between the subscription card and Manage availability, and rereads when hours are saved", () => {
    const page = read(...PAGE);
    assert.ok(page.indexOf("<ShareLinksCard") > page.indexOf("<CalendarFeedCard />"));
    assert.ok(page.indexOf("<ShareLinksCard") < page.indexOf("Manage availability"));
    assert.match(page, /<ShareLinksCard refreshKey=\{hoursSaved\}/);
    assert.match(page, /setHoursSaved\(\(n\) => n \+ 1\)/);
    assert.ok(read("src", "connected", "availability.tsx").includes('id="weekly-hours"'));
  });
  it("has the subscription card's frame, and shares its button styles with it", () => {
    const card = read(...NEW[1]);
    for (const part of ['id="share-links"', "data-share-links", "aria-labelledby", "Share your open times", "rounded-2xl border border-gray-200 bg-white p-5 sm:p-6", "bg-[var(--tint)]"]) assert.ok(card.includes(part), part);
    // The feed card's controls live in CalendarFeedBody (so a lapsed interpreter's view can be tested); it holds the shared button styles.
    assert.ok(read("src", "components", "calendar", "interpreter", "CalendarFeedBody.tsx").includes('from "@/components/calendar/interpreter/cardStyles"'));
  });
  it("asks before revoking", () => {
    const row = read(...NEW[3]);
    for (const part of ['role="alertdialog"', "Turn this link off? Anyone using it will see that it is not available.", "Yes, revoke", "Keep it"]) assert.ok(row.includes(part), part);
  });
  it("keeps the view free of server calls", () => {
    // A type import is fine; anything that would pull the action (and the database behind it) into the view is not.
    for (const file of [NEW[2], NEW[3]]) assert.ok(!/^import (?!type )[^;]*from "@\/app\/actions/m.test(read(...file)), file.join("/"));
  });
  it("every new file is under 300 lines, with no any, em-dash or hex colour", () => {
    for (const parts of [...NEW, PAGE]) {
      const source = read(...parts);
      const name = parts.join("/");
      assert.ok(source.split("\n").length < 300, name);
      assert.ok(!/:\s*any\b|<any>|\bas any\b|any\[\]/.test(source), name);
      assert.ok(!source.includes(String.fromCharCode(0x2014)), name);
      if (parts !== PAGE) assert.ok(!/#[0-9a-fA-F]{6}\b/.test(source), name);
    }
  });
});
