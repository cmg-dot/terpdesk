import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Account } from "@/lib/platform/accounts";
import { ACTIVITY_FILTERS, DEFAULT_QUERY, PAGE_SIZE, PLAN_FILTERS, SORTS, accountsHref, parseAccountQuery, queryAccounts, showingLabel } from "@/lib/platform/accountQuery";
import type { AccountQuery } from "@/lib/platform/accountQuery";

/** /platform Accounts: search, plan and activity filters, sort, and 25 to a page, all carried in the URL. */

const NOW = new Date(2026, 11, 16, 15, 0);
const MIN = 60_000;
const ago = (m: number) => new Date(NOW.getTime() - m * MIN);
const acct = (over: Partial<Account> & { key: string; name: string }): Account => ({
  email: `${over.key}@example.org`, kind: "registered", lastSeenAt: null, lastSignInAt: null, twoStep: false, pro: "Free", offered: 0, booked: 0, ...over,
});

const SAMPLE: Account[] = [
  acct({ key: "avery", name: "Avery Brooks", lastSeenAt: ago(2), lastSignInAt: ago(60), pro: "Pro", booked: 4 }),
  acct({ key: "jordan", name: "Jordan Lee", lastSeenAt: ago(60 * 5), lastSignInAt: ago(60 * 5), pro: "Trial", booked: 9 }),
  acct({ key: "sam", name: "Sam Rivera", email: "SAM.R@Example.org", lastSeenAt: ago(60 * 30), lastSignInAt: ago(60 * 30), pro: "Past due", booked: 1 }),
  acct({ key: "casey", name: "Casey Moore", pro: "Cancelling", booked: 2, lastSeenAt: ago(60 * 2), lastSignInAt: ago(60 * 2) }),
  acct({ key: "riley", name: "Riley Chen", pro: "Ended", booked: 0 }),
  acct({ key: "dana", name: "Dana Okafor", kind: "agency", pro: null, offered: null, booked: null, lastSeenAt: ago(1), lastSignInAt: ago(10), twoStep: true }),
  acct({ key: "noor", name: "Noor Haddad", kind: "email_only", pro: null, twoStep: null, booked: 3 }),
];
const q = (over: Partial<AccountQuery> = {}): AccountQuery => ({ ...DEFAULT_QUERY, ...over });
const keys = (over: Partial<AccountQuery>) => queryAccounts(SAMPLE, q(over), NOW).rows.map((a) => a.key);

describe("the option lists", () => {
  it("say what the owner asked for, in order", () => {
    assert.deepEqual(PLAN_FILTERS.map((o) => o.label), ["All plans", "Pro", "Trial", "Past due", "Free"]);
    assert.deepEqual(ACTIVITY_FILTERS.map((o) => o.label), ["Any activity", "Online now", "Active 24h", "Never signed in"]);
    assert.deepEqual(SORTS.map((o) => o.label), ["Recently active", "Name (A-Z)", "Most jobs booked"]);
    assert.equal(PAGE_SIZE, 25);
  });
});

describe("search", () => {
  it("matches name or email, ignoring case, and trims what was typed", () => {
    assert.deepEqual(keys({ q: "avery" }), ["avery"]);
    assert.deepEqual(keys({ q: "sam.r@example" }), ["sam"]);
    assert.deepEqual(keys({ q: "  MOORE " }), ["casey"]);
    assert.deepEqual(keys({ q: "nobody-here" }), []);
  });
  it("combines with the role pill", () => {
    assert.deepEqual(keys({ q: "o", show: "agency" }), ["dana"]);
    assert.deepEqual(keys({ q: "o", show: "email_only" }), ["noor"]);
  });
});

describe("plan filter", () => {
  it("Pro includes cancelling (still paid up); Free includes ended; agency staff and email-only have no plan", () => {
    assert.deepEqual(keys({ plan: "pro", sort: "name" }), ["avery", "casey"]);
    assert.deepEqual(keys({ plan: "trial" }), ["jordan"]);
    assert.deepEqual(keys({ plan: "past_due" }), ["sam"]);
    assert.deepEqual(keys({ plan: "free", sort: "name" }), ["riley"]);
    assert.equal(keys({ plan: "all" }).length, SAMPLE.length);
  });
});

describe("activity filter", () => {
  it("online is the last 5 minutes, active 24h the last day, never signed in has no sign-in and no activity", () => {
    assert.deepEqual(keys({ activity: "online" }), ["dana", "avery"]);
    assert.deepEqual(keys({ activity: "active24h" }), ["dana", "avery", "casey", "jordan"]);
    assert.deepEqual(keys({ activity: "never", sort: "name" }), ["noor", "riley"]);
  });
});

describe("sort", () => {
  it("recently active first (never seen last, by name), name A to Z, or most jobs booked (ties by name, no count last)", () => {
    assert.deepEqual(keys({}), ["dana", "avery", "casey", "jordan", "sam", "noor", "riley"]);
    assert.deepEqual(keys({ sort: "name" }), ["avery", "casey", "dana", "jordan", "noor", "riley", "sam"]);
    assert.deepEqual(keys({ sort: "booked" }), ["jordan", "avery", "noor", "casey", "sam", "riley", "dana"]);
  });
});

describe("pagination", () => {
  const many = Array.from({ length: 60 }, (_, i) => acct({ key: `p${String(i).padStart(2, "0")}`, name: `Person ${String(i).padStart(2, "0")}` }));
  const page = (n: number) => queryAccounts(many, q({ sort: "name", page: n }), NOW);

  it("25 to a page, with where it starts and ends", () => {
    const first = page(1);
    assert.deepEqual([first.rows.length, first.from, first.to, first.total, first.page, first.pageCount], [25, 1, 25, 60, 1, 3]);
    assert.equal(first.rows[0].key, "p00");
    const last = page(3);
    assert.deepEqual([last.rows.length, last.from, last.to, last.page], [10, 51, 60, 3]);
    assert.equal(last.rows[9].key, "p59");
  });
  it("a page past the end shows the last page; zero or junk shows the first", () => {
    assert.equal(page(99).page, 3);
    assert.equal(page(0).page, 1);
  });
  it("an empty result is page 1 of 1, showing nothing", () => {
    const none = queryAccounts(many, q({ q: "zzz" }), NOW);
    assert.deepEqual([none.rows.length, none.from, none.to, none.total, none.page, none.pageCount], [0, 0, 0, 0, 1, 1]);
  });
  it("the count line", () => {
    assert.equal(showingLabel(page(2)), "Showing 26–50 of 60");
    assert.equal(showingLabel(queryAccounts(many, q({ q: "zzz" }), NOW)), "No accounts match");
    assert.ok(!showingLabel(page(1)).includes("—"));
  });
});

describe("the URL", () => {
  it("reads every control, and anything unknown falls back to the default", () => {
    assert.deepEqual(parseAccountQuery({ show: "registered", plan: "trial", activity: "online", sort: "booked", q: " ann ", page: "3" }), { show: "registered", plan: "trial", activity: "online", sort: "booked", q: "ann", page: 3, account: "" });
    assert.deepEqual(parseAccountQuery({ show: "x", plan: "gold", activity: ["online"], sort: "zzz", page: "-2" }), DEFAULT_QUERY);
    assert.equal(parseAccountQuery({ page: "2.5" }).page, 1);
    assert.equal(parseAccountQuery({ q: "x".repeat(500) }).q.length, 100);
  });
  it("links keep the tab and every active control, leave defaults out, and go back to page 1 when anything but the page changes", () => {
    const current = q({ show: "registered", plan: "pro", q: "ann lee", page: 3 });
    assert.equal(accountsHref(current, { sort: "name" }), "/platform?tab=accounts&show=registered&plan=pro&sort=name&q=ann+lee");
    assert.equal(accountsHref(current, { page: 4 }), "/platform?tab=accounts&show=registered&plan=pro&q=ann+lee&page=4");
    assert.equal(accountsHref(current, { q: "" }), "/platform?tab=accounts&show=registered&plan=pro");
    assert.equal(accountsHref(DEFAULT_QUERY), "/platform?tab=accounts");
  });
  it("opening an account keeps the page and every control; anything else, or Close, drops it", () => {
    const id = "6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11";
    const current = q({ plan: "pro", page: 2 });
    assert.equal(accountsHref(current, { account: id }), `/platform?tab=accounts&plan=pro&page=2&account=${id}`);
    const open = { ...current, account: id };
    assert.equal(accountsHref(open, { account: "" }), "/platform?tab=accounts&plan=pro&page=2");
    assert.equal(accountsHref(open, { sort: "name" }), "/platform?tab=accounts&plan=pro&sort=name");
    assert.equal(accountsHref(open, { page: 3 }), "/platform?tab=accounts&plan=pro&page=3");
  });
  it("reads an account id only when it is one", () => {
    assert.equal(parseAccountQuery({ account: "6F0C3F7E-4a43-4b8e-9d5c-1b6a0d2f9a11" }).account, "6F0C3F7E-4a43-4b8e-9d5c-1b6a0d2f9a11");
    for (const bad of ["x", "' or 1=1", ["6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11"]]) assert.equal(parseAccountQuery({ account: bad as string }).account, "", String(bad));
  });
});

describe("the page", () => {
  it("passes the whole query through and pages the table and the phone cards alike", () => {
    const page = readFileSync(join(process.cwd(), "src", "app", "platform", "page.tsx"), "utf8");
    assert.match(page, /parseAccountQuery\(searchParams\)/);
    assert.match(page, /queryAccounts\(/);
  });
  it("Back to workspace goes to the signed-in role's home", async () => {
    const { homePathForRole } = await import("@/lib/auth/routes");
    assert.equal(homePathForRole("agency"), "/dashboard");
    assert.equal(homePathForRole("interpreter"), "/interpreter-home");
    assert.match(readFileSync(join(process.cwd(), "src", "app", "platform", "layout.tsx"), "utf8"), /href=\{homePathForRole\(admin\.role\)\}/);
  });
});
