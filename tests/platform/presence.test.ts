import { before, describe, it } from "node:test";
import assert from "node:assert/strict";

/** "Last seen" for the platform panel: written from the existing once-a-minute "still here" ping, at most once every 5 minutes. */

const MIN = 60_000;
let presence: typeof import("@/lib/auth/presence");

describe("the throttle", () => {
  before(async () => {
    presence = await import("@/lib/auth/presence");
  });

  it("is 5 minutes", () => assert.equal(presence.PRESENCE_WRITE_MS, 5 * MIN));

  it("writes when nothing was written yet, or 5 minutes have passed, or the clock went backwards", () => {
    const now = 1_800_000_000_000;
    assert.equal(presence.shouldWritePresence(undefined, now), true);
    assert.equal(presence.shouldWritePresence(now - 5 * MIN, now), true);
    assert.equal(presence.shouldWritePresence(now - 5 * MIN + 1, now), false);
    assert.equal(presence.shouldWritePresence(now - 30_000, now), false);
    assert.equal(presence.shouldWritePresence(now + 10 * MIN, now), true);
    assert.equal(presence.shouldWritePresence("soon", now), true);
  });

  it("a ping every minute for 12 minutes writes three times (minutes 0, 5 and 10)", async () => {
    const token: { id: string; presenceAt?: number } = { id: "u1" };
    const writes: number[] = [];
    const start = 1_800_000_000_000;
    for (let m = 0; m <= 12; m++) await presence.notePresence(token, start + m * MIN, async (_id, at) => void writes.push(at.getTime()));
    assert.deepEqual(writes, [start, start + 5 * MIN, start + 10 * MIN]);
    assert.equal(token.presenceAt, start + 10 * MIN);
  });

  it("writes nothing for a token without a login id", async () => {
    let calls = 0;
    await presence.notePresence({}, Date.now(), async () => void calls++);
    assert.equal(calls, 0);
  });

  it("a failed write never throws", async () => {
    await presence.notePresence({ id: "u1" }, Date.now(), async () => {
      throw new Error("table missing");
    });
  });
});
