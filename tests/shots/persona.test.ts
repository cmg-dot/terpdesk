import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { demoInterpreters, DEMO_CLIENTS } from "../../scripts/demo/fixtures";
import type { InterpreterKey } from "../../scripts/demo/fixtures";
import { adaptJobsForShots, shotsNow, SHOTS_ADMIN, SHOTS_EMAIL_DOMAIN, SHOTS_SIGN_IN_KEY, shotsClients, shotsInterpreters } from "../../scripts/demo/personas";
import { demoJobs } from "../../scripts/demo/jobs";
import { buildShotsExtras } from "../../scripts/demo/shotsExtras";
import { REAL_EMAIL_FRAGMENTS, REAL_NAMES } from "@/lib/marketing/realNames";
import { formatInTimeZone } from "date-fns-tz";
import { PUBLIC_INTAKE_CHANNEL } from "@/lib/publicIntake";

/** The shots persona: only invented people, one invented email domain, and enough content on every page a screenshot visits. */

const norm = (s: string): string => s.toLowerCase();
const people = shotsInterpreters();
const clients = shotsClients();
// The keys ("christy", "harborview") are internal ids the demo's jobs use; they are never drawn, so they are left out.
const everything = JSON.stringify({ people: people.map(({ key: _k, ...rest }) => rest), clients: clients.map(({ key: _k, ...rest }) => rest), SHOTS_ADMIN });

describe("the shots persona's people", () => {
  it("has no name on the real-names list (people, admin and organizations)", () => {
    for (const n of REAL_NAMES) assert.ok(!norm(everything).includes(norm(n)), `leaks "${n}"`);
  });
  it("uses only the one email domain, and no real inbox fragment", () => {
    const emails = [...people.map((p) => p.email), SHOTS_ADMIN.email, ...clients.map((c) => c.requester.email)];
    for (const e of emails) assert.ok(e.endsWith(`@${SHOTS_EMAIL_DOMAIN}`), e);
    for (const f of REAL_EMAIL_FRAGMENTS) assert.ok(!norm(everything).includes(f), f);
  });
  it("never says demo or sandbox", () => assert.ok(!/\b(demo|sandbox)\b/i.test(everything)));
  it("keeps the demo's keys, so the same jobs work", () => {
    const keys = (list: { key: InterpreterKey }[]) => list.map((p) => p.key).sort();
    assert.deepEqual(keys(people), keys(demoInterpreters({ terp1Email: "a@b.c", terp2Email: "d@e.f" })));
    assert.deepEqual(clients.map((c) => c.key).sort(), DEMO_CLIENTS.map((c) => c.key).sort());
  });
  it("lets exactly two sign in, and the first is Morgan Vale", () => {
    assert.equal(people.filter((p) => p.login).length, 2);
    const first = people.find((p) => p.key === SHOTS_SIGN_IN_KEY)!;
    assert.equal(first.login, true);
    assert.equal(first.name, "Morgan Vale");
    assert.equal(first.email, `morgan.vale@${SHOTS_EMAIL_DOMAIN}`);
  });
});

describe("the shots persona's extra content", () => {
  const now = new Date("2026-12-07T18:00:00Z");
  const extras = buildShotsExtras({ now, interpreterId: "11111111-1111-4111-8111-111111111111", clientNames: clients.map((c) => c.name) });
  it("makes at least two website requests the Website requests page would read as waiting", () => {
    assert.ok(extras.websiteRequests.length >= 2);
    for (const r of extras.websiteRequests) {
      assert.equal(r.status, "draft");
      const data = r.data as unknown as { source: { channel: string; receivedAt: string }; requester: { org: string; email: string } };
      assert.equal(data.source.channel, PUBLIC_INTAKE_CHANNEL);
      assert.ok(!Number.isNaN(Date.parse(data.source.receivedAt)));
      assert.ok(data.requester.email.endsWith(`@${SHOTS_EMAIL_DOMAIN}`));
      assert.ok(r.createdAt instanceof Date && r.createdAt.getTime() > now.getTime(), "the appointment is in the future");
    }
  });
  it("covers My work, Mileage and Prep for the signed-in interpreter", () => {
    assert.ok(extras.personalJobs.length >= 2);
    assert.ok(extras.personalJobs.some((j) => Number(j.miles) > 0 && j.roundTrip === true));
    assert.ok(extras.expenses.length >= 1 && extras.cycles.length >= 1 && extras.ceuEntries.length >= 2 && extras.glossary.length >= 2);
    for (const row of [...extras.personalJobs, ...extras.expenses, ...extras.cycles, ...extras.ceuEntries, ...extras.glossary]) assert.equal(row.interpreterId, "11111111-1111-4111-8111-111111111111");
  });
  it("puts the personal jobs in the last 30 days and has no real name in any text", () => {
    for (const j of extras.personalJobs) {
      assert.ok(j.startsAt.getTime() < now.getTime() && j.startsAt.getTime() > now.getTime() - 30 * 86_400_000);
    }
    const text = JSON.stringify(extras);
    for (const n of REAL_NAMES) assert.ok(!norm(text).includes(norm(n)), n);
  });
  it("links each CEU entry to the cycle", () => {
    const cycleId = extras.cycles[0].id;
    for (const e of extras.ceuEntries) assert.equal(e.cycleId, cycleId);
  });
});

describe("the demo jobs as the shots persona shows them", () => {
  const jobs = adaptJobsForShots(demoJobs(new Date("2026-12-07T18:00:00Z")));
  it("name nothing as a demo, and no note reads as scrubbed", () => {
    const text = JSON.stringify(jobs);
    assert.ok(!/\bdemo\b/i.test(text), "a job names the demo");
    // The app scrubs each word of the participant's name from an offer's notes: an article in it would blank every "the".
    for (const j of jobs) assert.ok(!/^the /i.test(j.participant), j.title);
  });
});

describe("the hours the shots show", () => {
  it("anchors the seed to a mid-morning moment, whatever time the capture is run", () => {
    for (const real of ["2026-12-07T08:30:00Z", "2026-12-07T14:38:00Z", "2026-12-07T23:10:00Z", "2026-12-07T06:00:00Z"]) {
      assert.equal(formatInTimeZone(shotsNow(new Date(real)), "America/Los_Angeles", "HH:mm"), "11:00", real);
    }
  });
  it("puts every job between 7 AM and 8 PM Pacific, so no picture shows a 2 AM appointment", () => {
    for (const real of ["2026-12-07T08:30:00Z", "2026-12-07T14:38:00Z", "2026-12-07T23:10:00Z", "2026-12-07T06:00:00Z"]) {
      for (const j of adaptJobsForShots(demoJobs(shotsNow(new Date(real))))) {
        const start = Number(formatInTimeZone(j.start, "America/Los_Angeles", "H"));
        const end = Number(formatInTimeZone(j.end, "America/Los_Angeles", "H")) + Number(formatInTimeZone(j.end, "America/Los_Angeles", "m")) / 60;
        assert.ok(start >= 7 && end <= 20, real + " " + j.title + " " + start + "-" + end);
      }
    }
  });
  it("dates the website requests from the real clock, so none is received in the future", () => {
    const now = new Date("2026-12-07T14:38:00Z");
    const extras = buildShotsExtras({ now: shotsNow(now), realNow: now, interpreterId: "11111111-1111-4111-8111-111111111111", clientNames: ["A", "B", "C"] });
    for (const r of extras.websiteRequests) assert.ok(Date.parse((r.data as unknown as { source: { receivedAt: string } }).source.receivedAt) < now.getTime());
  });
});
