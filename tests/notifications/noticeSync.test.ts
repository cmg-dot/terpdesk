import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, interpreter, renderWhere, reset, state } from "../availability/harness";
import { announceNoticesClosed, bannersAfterClosed, closeNotices, focusTargetAfterDismiss, onNoticesClosed, withoutClosed } from "@/lib/noticeSync";
import type { ClosedNotices } from "@/lib/noticeSync";

/**
 * One notice (an agency's answer, a schedule change, an accepted offer) shows in the bell, on the top banner and as a pop-up. Reading it
 * anywhere closes it everywhere: the server sets both "read" and "closed on the banner", and the open tab hears it at once.
 */

const ID = "6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11";
type Actions = typeof import("@/app/actions/notificationActions");
let actions: Actions;

before(async () => {
  await install();
  actions = await import("@/app/actions/notificationActions");
});
beforeEach(() => {
  reset();
  state.session = interpreter("3d553a0e-d765-42b3-a89a-9ff24274f534");
});

const setOf = (i = 0) => state.updated[i]?.set as Record<string, unknown>;

describe("marking read also closes the banner", () => {
  it("one notice", async () => {
    assert.equal(await actions.markNotificationRead(ID), true);
    assert.equal(setOf().isRead, true);
    assert.ok("bannerDismissedAt" in setOf(), "closes it on the banner too");
  });
  it("mark all as read, including notices read earlier but still on a banner", async () => {
    assert.equal(await actions.markAllNotificationsRead(), true);
    assert.equal(setOf().isRead, true);
    assert.ok("bannerDismissedAt" in setOf());
    const { sql } = await renderWhere(state.wheres[0].condition);
    assert.match(sql, /"banner_dismissed_at" is null/);
  });
});

describe("withoutClosed", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("drops the closed ones, or all", () => {
    assert.deepEqual(withoutClosed(items, ["b"]), [{ id: "a" }, { id: "c" }]);
    assert.deepEqual(withoutClosed(items, "all"), []);
    assert.deepEqual(withoutClosed(items, []), items);
  });
});

describe("focusTargetAfterDismiss", () => {
  it("the next banner, else the one before, else none (the page heading)", () => {
    assert.equal(focusTargetAfterDismiss(["a", "b", "c"], "b"), "c");
    assert.equal(focusTargetAfterDismiss(["a", "b", "c"], "c"), "b");
    assert.equal(focusTargetAfterDismiss(["a"], "a"), null);
    assert.equal(focusTargetAfterDismiss(["a", "b"], "zzz"), null);
  });
});

describe("closeNotices (review finding 1)", () => {
  it("sends the server write before telling the tab, so a listener's own server call can't queue ahead of it", async () => {
    const target = new EventTarget();
    const order: string[] = [];
    onNoticesClosed(() => order.push("tab told"), target);
    const sent = closeNotices(["a"], async () => { order.push("write sent"); return true; }, target);
    assert.deepEqual(order, ["write sent", "tab told"]);
    assert.equal(await sent, true);
  });
});

describe("bannersAfterClosed (review finding 1: no reload from the listener)", () => {
  const state = { items: [{ id: "a" }, { id: "b" }], total: 5 };
  it("drops the closed banners and counts them off the total", () => {
    assert.deepEqual(bannersAfterClosed(state, ["a"]), { items: [{ id: "b" }], total: 4 });
  });
  it("a notice not on screen leaves the count for the next read", () => {
    assert.equal(bannersAfterClosed(state, ["zzz"]), state);
  });
  it("mark all: nothing left", () => {
    assert.deepEqual(bannersAfterClosed(state, "all"), { items: [], total: 0 });
  });
});

describe("the same-tab announcement", () => {
  it("reaches every listener until it unsubscribes", () => {
    const target = new EventTarget();
    const heard: ClosedNotices[] = [];
    const stop = onNoticesClosed((ids) => heard.push(ids), target);
    announceNoticesClosed(["a"], target);
    announceNoticesClosed("all", target);
    stop();
    announceNoticesClosed(["b"], target);
    assert.deepEqual(heard, [["a"], "all"]);
  });
});
