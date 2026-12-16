import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { accountCounts, buildAccounts, filterAccounts, overview, parseFilter, parseTab, presenceOf, proLabel } from "@/lib/platform/accounts";
import type { Sources } from "@/lib/platform/accounts";

/** The Accounts tab and the KPI strip: who is registered, who is email-only, who is online, and Pro, from plain rows. */

const NOW = new Date(2026, 11, 16, 15, 0);
const MIN = 60_000;
const ago = (m: number) => new Date(NOW.getTime() - m * MIN);
const d = new Date(2026, 0, 1);

const sources = (): Sources => ({
  users: [
    { id: "ua", name: "Dana Okafor", email: "dana@agency.org", role: "agency", createdAt: d },
    { id: "u1", name: "Avery Brooks", email: "avery@example.org", role: "interpreter", createdAt: d },
    { id: "u2", name: "Jordan Lee", email: "jordan@example.org", role: "interpreter", createdAt: d },
    // Signed up but never linked to a profile: still a registered login.
    { id: "u3", name: "Sam Rivera", email: "sam@example.org", role: "interpreter", createdAt: d },
  ],
  profiles: [
    { id: "p1", name: "Avery Brooks", email: "avery@example.org", userId: "u1", createdAt: d },
    { id: "p2", name: "Jordan Lee", email: "jordan@example.org", userId: "u2", createdAt: d },
    { id: "p3", name: "Casey Moore", email: "casey@example.org", userId: null, createdAt: d },
    { id: "p4", name: "Riley Chen", email: "riley@example.org", userId: null, createdAt: d },
  ],
  presence: new Map([["u1", ago(2)], ["ua", ago(12)], ["u2", ago(60 * 20)]]),
  lastSignIn: new Map([["u1", ago(90)], ["ua", ago(60 * 26)]]),
  twoStep: new Set(["ua"]),
  subscriptions: new Map([
    ["p1", { interpreterId: "p1", status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: null, pastDueSince: null, updatedAt: d }],
    ["p2", { interpreterId: "p2", status: "trialing", cancelAtPeriodEnd: false, currentPeriodEnd: null, pastDueSince: null, updatedAt: d }],
  ]),
  offers: new Map([["p1", { offered: 9, booked: 4 }], ["p3", { offered: 3, booked: 1 }]]),
});

describe("buildAccounts", () => {
  const accounts = buildAccounts(sources());
  const by = (email: string) => accounts.find((a) => a.email === email)!;

  it("agency staff, registered interpreter logins (linked or not) and email-only profiles, each once", () => {
    assert.equal(accounts.length, 6);
    assert.equal(by("dana@agency.org").kind, "agency");
    for (const e of ["avery@example.org", "jordan@example.org", "sam@example.org"]) assert.equal(by(e).kind, "registered", e);
    for (const e of ["casey@example.org", "riley@example.org"]) assert.equal(by(e).kind, "email_only", e);
  });

  it("carries presence, last sign-in, 2-step, Pro and job counts where they apply", () => {
    assert.equal(by("avery@example.org").pro, "Pro");
    assert.equal(by("jordan@example.org").pro, "Trial");
    assert.equal(by("sam@example.org").pro, "Free");
    assert.deepEqual([by("avery@example.org").offered, by("avery@example.org").booked], [9, 4]);
    assert.deepEqual([by("sam@example.org").offered, by("sam@example.org").booked], [0, 0]);
    assert.deepEqual([by("casey@example.org").offered, by("casey@example.org").booked], [3, 1]);
    assert.equal(by("dana@agency.org").twoStep, true);
    assert.equal(by("avery@example.org").twoStep, false);
    assert.equal(by("casey@example.org").twoStep, null, "no login, so no 2-step to show");
    assert.equal(by("dana@agency.org").pro, null);
    assert.equal(by("dana@agency.org").offered, null);
    assert.equal(by("casey@example.org").lastSeenAt, null);
    assert.equal(by("avery@example.org").lastSignInAt?.getTime(), ago(90).getTime());
  });

  it("lists whoever was seen most recently first, never-seen last by name", () => {
    assert.deepEqual(accounts.map((a) => a.email), ["avery@example.org", "dana@agency.org", "jordan@example.org", "casey@example.org", "riley@example.org", "sam@example.org"]);
  });
});

describe("filters and counts", () => {
  const accounts = buildAccounts(sources());
  it("Registered, Email-only and Agency staff split All exactly", () => {
    assert.deepEqual(accountCounts(accounts), { all: 6, registered: 3, email_only: 2, agency: 1 });
    assert.equal(filterAccounts(accounts, "registered").length, 3);
    assert.ok(filterAccounts(accounts, "email_only").every((a) => a.kind === "email_only"));
    assert.deepEqual(filterAccounts(accounts, "agency").map((a) => a.email), ["dana@agency.org"]);
    assert.equal(filterAccounts(accounts, "all").length, 6);
  });
  it("unknown tab and filter values fall back, so only known words reach the page and the audit log", () => {
    assert.equal(parseTab("subscriptions"), "subscriptions");
    assert.equal(parseTab("health"), "health");
    for (const bad of [undefined, "", "x", ["health"], "accounts; drop"]) assert.equal(parseTab(bad), "accounts", String(bad));
    assert.equal(parseFilter("email_only"), "email_only");
    for (const bad of [undefined, "Registered", "all ", ["agency"]]) assert.equal(parseFilter(bad), "all", String(bad));
  });
});

describe("overview", () => {
  it("the KPI strip", () => {
    const k = overview(sources(), ago(14), NOW);
    assert.deepEqual(k, { onlineNow: 1, active24h: 3, interpreterLogins: 3, emailOnly: 2, pro: 1, trial: 1, lastInboundAt: ago(14) });
  });
});

describe("labels", () => {
  it("presence: online within 5 minutes, active within 15, then the time, else never", () => {
    assert.deepEqual(presenceOf(ago(0), NOW), { tone: "online", label: "Online now" });
    assert.deepEqual(presenceOf(ago(4), NOW), { tone: "online", label: "Online now" });
    assert.deepEqual(presenceOf(ago(12), NOW), { tone: "active", label: "Active 12m ago" });
    assert.deepEqual(presenceOf(ago(60 * 3), NOW), { tone: "idle", label: "3h ago" });
    assert.deepEqual(presenceOf(null, NOW), { tone: "never", label: "Never" });
  });
  it("Pro from Stripe's status", () => {
    assert.equal(proLabel(undefined), "Free");
    assert.equal(proLabel({ status: "none", cancelAtPeriodEnd: false }), "Free");
    assert.equal(proLabel({ status: "trialing", cancelAtPeriodEnd: false }), "Trial");
    assert.equal(proLabel({ status: "active", cancelAtPeriodEnd: false }), "Pro");
    assert.equal(proLabel({ status: "active", cancelAtPeriodEnd: true }), "Cancelling");
    assert.equal(proLabel({ status: "past_due", cancelAtPeriodEnd: false }), "Past due");
    for (const s of ["canceled", "unpaid", "incomplete_expired"]) assert.equal(proLabel({ status: s, cancelAtPeriodEnd: false }), "Ended", s);
  });
});

describe("zero PHI in the platform panel", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
  const roots = [["src", "lib", "platform"], ["src", "components", "platform"], ["src", "app", "platform"]].map((p) => join(process.cwd(), ...p));
  const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const all = roots.flatMap(files).filter((f) => /\.(ts|tsx)$/.test(f));

  it("has files to check", () => assert.ok(all.length >= 5));

  it("never touches job content, client records, inbox text or state request numbers", () => {
    const banned = [/\bclients\b/, /\brequestActivity\b/, /\bbodyText\b/, /\bbodyHtml\b/, /\bbody_(text|html)\b/, /\bsubject\b/, /\bsrn\b/i, /\bmessageId\b/, /\bnotes?\b/i, /\.data\b/, /travelLegs|signatureDataUrl|serviceNote|mileageNote/];
    for (const f of all) for (const re of banned) assert.doesNotMatch(code(f), re, `${f}: ${re}`);
  });

  it("reads jobs and timesheets only by id, status and dates (to count them), and never selects whole rows", () => {
    const allowed: Record<string, string[]> = { requests: ["id", "status", "createdAt"], timesheets: ["id", "status", "interpreterId"] };
    for (const f of all) {
      const src = code(f);
      for (const [table, cols] of Object.entries(allowed)) {
        for (const m of Array.from(src.matchAll(new RegExp(`\\b${table}\\.(\\w+)`, "g")))) assert.ok(cols.includes(m[1]), `${f}: ${table}.${m[1]}`);
      }
      assert.doesNotMatch(src, /\.select\(\s*\)/, `${f}: a select of every column`);
      assert.doesNotMatch(src, /\.selectDistinct\(\s*\)/, `${f}: a select of every column`);
    }
  });

  it("reads a sender only as its domain", () => {
    for (const f of all) {
      const src = code(f);
      for (const m of Array.from(src.matchAll(/senderEmail|sender_email/g))) {
        assert.match(src.slice(Math.max(0, (m.index ?? 0) - 40), m.index), /split_part\(\s*(lower\()?\s*\$\{(\w+\.)?$/, `${f}: a sender email outside split_part`);
      }
    }
  });

  it("has no em dashes", () => {
    for (const f of all) assert.ok(!readFileSync(f, "utf8").includes("â€”"), f);
  });
});
