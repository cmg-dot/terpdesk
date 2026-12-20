import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  TOUR_RELEASED_AT,
  firstNameOf,
  isNewLogin,
  markTourSeen,
  openingTour,
  readTourSeen,
  showProNudge,
  tourRequested,
  tourSeenKey,
  tourStart,
  tourSteps,
} from "@/lib/onboardingTour";
import { INTERPRETER_BOTTOM_NAV, INTERPRETER_NAV } from "@/components/interpreter/interpreterNav";

/** The interpreter onboarding tour (2026-12-21): who it starts for, what it remembers, and what it says. */

const memory = () => {
  const items = new Map<string, string>();
  return { items, getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
};
const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };

describe("isNewLogin", () => {
  it("a login created on or after the release is new; an older one, or no date, is not", () => {
    assert.equal(TOUR_RELEASED_AT.toISOString(), "2026-12-20T08:00:00.000Z");
    assert.equal(isNewLogin(new Date("2026-12-20T08:00:00.000Z")), true);
    assert.equal(isNewLogin(new Date("2027-01-04T17:00:00.000Z")), true);
    assert.equal(isNewLogin(new Date("2026-12-20T07:59:59.000Z")), false);
    assert.equal(isNewLogin(null), false);
    assert.equal(isNewLogin(undefined), false);
    assert.equal(isNewLogin(new Date("nonsense")), false);
  });
});

describe("tourRequested", () => {
  it("only ?tour=1 asks for the tour", () => {
    assert.equal(tourRequested("?tour=1"), true);
    assert.equal(tourRequested("?x=2&tour=1"), true);
    for (const search of ["", "?tour=0", "?tour=yes", "?tours=1", "?tour"]) assert.equal(tourRequested(search), false, search);
  });
});

describe("tourStart", () => {
  it("?tour=1 always replays; otherwise only a new login that has not seen it starts", () => {
    assert.equal(tourStart({ requested: true, newLogin: false, seen: true }), "replay");
    assert.equal(tourStart({ requested: false, newLogin: true, seen: false }), "auto");
    assert.equal(tourStart({ requested: false, newLogin: true, seen: true }), null);
    assert.equal(tourStart({ requested: false, newLogin: false, seen: false }), null);
  });
});

describe("the seen mark in browser storage", () => {
  it("is kept per login", () => {
    const storage = memory();
    assert.equal(tourSeenKey("u-1"), "terpdesk.tour.v1:u-1");
    assert.equal(readTourSeen(storage, "u-1"), false);
    markTourSeen(storage, "u-1");
    assert.equal(readTourSeen(storage, "u-1"), true);
    assert.equal(readTourSeen(storage, "u-2"), false);
  });

  it("blocked or missing storage never throws, and reads as not seen", () => {
    assert.equal(readTourSeen(throwing, "u-1"), false);
    assert.doesNotThrow(() => markTourSeen(throwing, "u-1"));
    assert.equal(readTourSeen(null, "u-1"), false);
    assert.doesNotThrow(() => markTourSeen(undefined, "u-1"));
  });
});

describe("openingTour (what Home does when it opens)", () => {
  const ctx = (newLogin: boolean, proNudge = false) => ({ newLogin, proNudge });
  const loader = (answer: { newLogin: boolean; proNudge: boolean } | Error) => {
    const calls = { n: 0 };
    const load = async () => {
      calls.n += 1;
      if (answer instanceof Error) throw answer;
      return answer;
    };
    return { calls, load };
  };

  it("already seen and not asked for: asks the server nothing", async () => {
    const storage = memory();
    markTourSeen(storage, "u-1");
    const { calls, load } = loader(ctx(true));
    assert.deepEqual(await openingTour({ search: "", userId: "u-1", storage, load }), { start: null, context: { newLogin: false, proNudge: false }, clearQuery: false });
    assert.equal(calls.n, 0);
  });

  it("a new login that has not seen it: starts, and is marked only when it closes", async () => {
    const storage = memory();
    const { load } = loader(ctx(true, true));
    assert.deepEqual(await openingTour({ search: "", userId: "u-1", storage, load }), { start: "auto", context: ctx(true, true), clearQuery: false });
    assert.equal(readTourSeen(storage, "u-1"), false);
  });

  it("an older login: does not start, and is not asked about again", async () => {
    const storage = memory();
    const { calls, load } = loader(ctx(false));
    assert.equal((await openingTour({ search: "", userId: "u-1", storage, load })).start, null);
    assert.equal((await openingTour({ search: "", userId: "u-1", storage, load })).start, null);
    assert.equal(calls.n, 1);
  });

  it("?tour=1 replays even when seen, with the Pro answer, and clears the query", async () => {
    const storage = memory();
    markTourSeen(storage, "u-1");
    const { load } = loader(ctx(false, true));
    assert.deepEqual(await openingTour({ search: "?tour=1", userId: "u-1", storage, load }), { start: "replay", context: ctx(false, true), clearQuery: true });
  });

  it("a failed server answer: no auto start, and a replay without the Pro line", async () => {
    assert.equal((await openingTour({ search: "", userId: "u-1", storage: memory(), load: loader(new Error("x")).load })).start, null);
    assert.deepEqual(await openingTour({ search: "?tour=1", userId: "u-1", storage: memory(), load: loader(new Error("x")).load }), {
      start: "replay",
      context: { newLogin: false, proNudge: false },
      clearQuery: true,
    });
  });
});

describe("showProNudge", () => {
  it("only when Pro is switched on and the interpreter is on the free tier", () => {
    assert.equal(showProNudge({ enforced: true, state: "free" }), true);
    assert.equal(showProNudge({ enforced: false, state: "free" }), false);
    assert.equal(showProNudge({ enforced: false, state: "off" }), false);
    for (const state of ["trialing", "active", "canceling", "past_due"] as const) assert.equal(showProNudge({ enforced: true, state }), false, state);
  });
});

describe("firstNameOf", () => {
  it("the first word of the name, or nothing", () => {
    assert.equal(firstNameOf("Elizabeth Herberger"), "Elizabeth");
    assert.equal(firstNameOf("  Kim  "), "Kim");
    assert.equal(firstNameOf(""), "");
    assert.equal(firstNameOf(null), "");
  });
});

describe("tourSteps", () => {
  it("five steps on Home: welcome, offers, Jobs, Calendar, Settings", () => {
    const steps = tourSteps({ firstName: "Kim", proNudge: false });
    assert.deepEqual(steps.map((s) => s.target), [null, "offers", "nav-jobs", "nav-calendar", "nav-settings"]);
    assert.equal(steps[0].title, "Welcome to terpDESK, Kim!");
    assert.match(steps[0].body, /Agency jobs, hours, mileage and your profile stay free\./);
    assert.match(steps[2].body, /ODHH Verification Form/);
    assert.match(steps[3].body, /Cancelled · billable/);
    assert.equal(steps[4].title, "You're all set!");
    assert.match(steps[4].body, /replay this tour/);
    assert.equal(tourSteps({ firstName: "", proNudge: false })[0].title, "Welcome to terpDESK!");
  });

  it("the owl changes pose per step, using the sign-in owl's poses: waves, points, looks on, celebrates", () => {
    assert.deepEqual(tourSteps({ firstName: "Kim", proNudge: false }).map((s) => s.mood), ["idle", "wrongPortal", "email", "email", "success"]);
  });

  it("the Pro line is on the last step only when asked for, and links to /upgrade", () => {
    assert.ok(tourSteps({ firstName: "Kim", proNudge: false }).every((s) => !s.pro));
    const steps = tourSteps({ firstName: "Kim", proNudge: true });
    assert.ok(steps.slice(0, 4).every((s) => !s.pro));
    assert.equal(steps[4].pro?.href, "/upgrade");
    assert.match(steps[4].pro?.text ?? "", /invoices.*glossary.*CEU renewals.*calendar feed.*open-times links/);
  });

  it("no prices, no em dashes, and no promise about changing email notifications", () => {
    const text = JSON.stringify(tourSteps({ firstName: "Kim", proNudge: true }));
    assert.doesNotMatch(text, /\$|\d+\s*\/\s*month|—/);
    assert.doesNotMatch(text, /manage (your )?notifications/i);
  });
});

describe("the nav items the tour points at", () => {
  it("Jobs, Calendar and Settings carry a tour marker, in the sidebar list and on the phone's bottom bar", () => {
    for (const list of [INTERPRETER_NAV, INTERPRETER_BOTTOM_NAV]) {
      const marked = Object.fromEntries(list.filter((i) => i.tour).map((i) => [i.tour, i.href]));
      assert.deepEqual(marked, { "nav-jobs": "/jobs", "nav-calendar": "/interpreter-calendar", "nav-settings": "/interpreter-settings" });
    }
  });
});
