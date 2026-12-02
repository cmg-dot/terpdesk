import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";
import { generateFeedToken } from "@/lib/calendarFeed/token";
import type * as Page from "@/lib/availabilityShare/page";

/** A lapsed interpreter's feed and open-times link answer exactly like an unknown address; a subscription brings the same link back. */

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const FEEDS = "interpreter_calendar_feeds";
const LINKS = "availability_share_links";
const SUBS = "interpreter_subscriptions";
const TOKEN = generateFeedToken();
const SECRET = "A".repeat(43);
const NOW = new Date("2027-01-11T15:00:00Z");
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;

let GET: (request: Request, context: { params: { token: string } }) => Promise<Response>;
let page: typeof Page;
before(async () => {
  await install();
  GET = (await import("@/app/api/calendar/feed/[token]/route") as { GET: typeof GET }).GET;
  page = await import("@/lib/availabilityShare/page");
});
beforeEach(() => { reset(); for (const k of KEYS) delete process.env[k]; });
afterEach(() => { for (const k of KEYS) delete process.env[k]; });
after(() => reset());

const turnOn = (): void => {
  process.env.PRO_ROLLOUT_AT = "2025-01-01T00:00:00Z";
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
  process.env.STRIPE_PRICE_ID = "price_x";
};
const OLD_LOGIN = new Date("2024-06-01T00:00:00Z");
const active = (): void => { state.rows[SUBS] = [{ stripeStatus: "active", currentPeriodEnd: new Date("2099-01-01T00:00:00Z"), cancelAtPeriodEnd: false, pastDueSince: null }]; };
const fetchFeed = (segment: string): Promise<Response> => GET(new Request(`http://localhost/api/calendar/feed/${segment}`), { params: { token: segment } });
const liveFeed = (): void => { state.returning[FEEDS] = [{ interpreterId: ME, level: "busy", windowStartedAt: new Date(), windowCount: 1 }]; state.rows.interpreters = [{ name: "Sam R.", createdAt: OLD_LOGIN }]; };
const liveLink = (): void => { state.returning[LINKS] = [{ interpreterId: ME, expiresAt: new Date("2027-02-05T00:00:00Z"), windowCount: 1 }]; state.rows.interpreters = [{ name: "Sam R.", createdAt: OLD_LOGIN }]; };
const snapshot = async (r: Response) => ({ status: r.status, body: await r.text(), headers: Object.fromEntries(Array.from(r.headers.entries()).sort()) });

describe("the calendar feed", () => {
  it("is served to an interpreter with a subscription", async () => {
    turnOn(); liveFeed(); active();
    const r = await fetchFeed(`${TOKEN}.ics`);
    assert.equal(r.status, 200);
  });
  it("answers a lapsed interpreter with the identical 404 an unknown address gets", async () => {
    state.returning[FEEDS] = [];
    const unknown = await snapshot(await fetchFeed(`${TOKEN}.ics`));
    reset();
    turnOn(); liveFeed();
    const lapsed = await snapshot(await fetchFeed(`${TOKEN}.ics`));
    assert.equal(lapsed.status, 404);
    assert.deepEqual(lapsed, unknown);
  });
  it("is served again once a subscription exists, to the same address", async () => {
    turnOn(); liveFeed();
    assert.equal((await fetchFeed(`${TOKEN}.ics`)).status, 404);
    active();
    assert.equal((await fetchFeed(`${TOKEN}.ics`)).status, 200);
  });
  it("is served as before when Pro is not switched on", async () => {
    liveFeed();
    assert.equal((await fetchFeed(`${TOKEN}.ics`)).status, 200);
  });
});

describe("the open-times page", () => {
  it("shows a lapsed interpreter's link as missing, and a subscribed one's as ok", async () => {
    turnOn(); liveLink();
    assert.deepEqual(await page.loadSharePage(SECRET, NOW), { kind: "missing" });
    active();
    assert.equal((await page.loadSharePage(SECRET, NOW)).kind, "ok");
  });
  it("is unchanged when Pro is not switched on", async () => {
    liveLink();
    assert.equal((await page.loadSharePage(SECRET, NOW)).kind, "ok");
  });
});
