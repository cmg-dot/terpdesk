import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MyNotification } from "@/app/actions/notificationActions";

(globalThis as { React?: typeof React }).React = React;

/** Interpreter Home's "Recent activity": the newest five of the interpreter's own notifications, no longer a placeholder with a dead link. */

type List = typeof import("@/components/interpreter/home/RecentActivityCard").RecentActivityList;
let RecentActivityList: List;
before(async () => ({ RecentActivityList } = await import("@/components/interpreter/home/RecentActivityCard")));

const now = new Date(2026, 11, 22, 15, 0);
const notice = (n: number, over: Partial<MyNotification> = {}): MyNotification => ({
  id: `n${n}`,
  title: `Notice ${n}`,
  message: `Message ${n}`,
  type: "job",
  kind: null,
  href: null,
  isRead: n > 2,
  createdAt: new Date(now.getTime() - n * 60 * 60_000).toISOString(),
  ...over,
});
const render = (items: MyNotification[] | null) =>
  renderToStaticMarkup(React.createElement(RecentActivityList, { items, now, onOpen: () => undefined, onMarkRead: () => undefined }));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("RecentActivityList", () => {
  it("shows the newest five notices, in the order given, with their titles, messages and times", () => {
    const html = render(Array.from({ length: 8 }, (_, i) => notice(i + 1)));
    const t = text(html);
    for (const n of [1, 2, 3, 4, 5]) assert.ok(t.includes(`Notice ${n} `) && t.includes(`Message ${n}`), `notice ${n}`);
    for (const n of [6, 7, 8]) assert.ok(!t.includes(`Notice ${n} `), `notice ${n} is past the five`);
    assert.ok(t.indexOf("Notice 1 ") < t.indexOf("Notice 5 "));
    assert.ok(t.includes("1h ago"));
    assert.equal((html.match(/<li/g) ?? []).length, 5);
  });

  it("unread notices keep their own Mark as read button", () => {
    const html = render([notice(1), notice(3)]);
    assert.ok(html.includes('aria-label="Mark as read: Notice 1"'));
    assert.ok(!html.includes('aria-label="Mark as read: Notice 3"'));
  });

  it("with no notifications yet, says what will show up here", () => {
    const t = text(render([]));
    assert.ok(t.includes("No notifications yet"));
    assert.ok(t.includes("Offers, bookings and reminders about your jobs will show up here."));
  });

  it("while loading, shows neither notices nor the empty message", () => {
    const html = render(null);
    assert.ok(html.includes('aria-busy="true"'));
    assert.ok(!text(html).includes("No notifications yet"));
  });
});

describe("Interpreter Home", () => {
  const page = readFileSync(join(process.cwd(), "src", "app", "(interpreter)", "interpreter-home", "page.tsx"), "utf8");
  it("has no placeholder card and no link to #", () => {
    assert.ok(!page.includes('href="#"'));
    assert.ok(!page.includes("Auto Fill bookings and newly shared prep materials will appear here."));
    assert.ok(page.includes("<RecentActivityCard />"));
  });
});
