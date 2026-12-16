import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { renderWhere } from "../availability/harness";
import { buildAccountDetail, buildAgencies, rosterLabel, stripeCustomerUrl, summarizeAccess } from "@/lib/platform/details";
import type { RawAccountDetail } from "@/lib/platform/details";

/** The account drawer, the Agencies tab and the platform access log: account metadata, statuses and counts only. */

const NOW = new Date(2026, 11, 17, 10, 0);
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

describe("stripeCustomerUrl", () => {
  it("links a real Stripe customer id to the dashboard", () => {
    assert.equal(stripeCustomerUrl("cus_Q2abcXYZ019"), "https://dashboard.stripe.com/customers/cus_Q2abcXYZ019");
  });
  it("anything else gets no link, so nothing odd is ever put in an address", () => {
    for (const bad of [null, undefined, "", "cus_", "sub_Q2abcXYZ019", "cus_abc/../x", "cus_abc?x=1", " cus_Q2abcXYZ019", "cus_shot_1234"]) assert.equal(stripeCustomerUrl(bad), null, String(bad));
  });
});

describe("rosterLabel", () => {
  it("names each roster state", () => {
    assert.equal(rosterLabel("approved", true), "Approved");
    assert.equal(rosterLabel("approved", false), "Archived");
    assert.equal(rosterLabel("pending", true), "Pending");
    assert.equal(rosterLabel("rejected", true), "Declined");
    assert.equal(rosterLabel("revoked", false), "Removed");
  });
});

const base = (over: Partial<RawAccountDetail>): RawAccountDetail => ({
  key: "u1", kind: "registered", name: "Avery Brooks", email: "avery@example.org", createdAt: day(2026, 3, 2),
  lastSignInAt: day(2026, 12, 15), lastSeenAt: day(2026, 12, 17), twoStep: false, roster: [], jobs: { offered: 9, booked: 4, completed: 3 }, subscription: null, ...over,
});

describe("buildAccountDetail", () => {
  it("a registered interpreter: roster, jobs, and billing with the period and a Stripe link", () => {
    const d = buildAccountDetail(
      base({
        roster: [{ agencyId: "agency-1", status: "approved", isActive: true }, { agencyId: "agency-2", status: "pending", isActive: true }],
        subscription: { status: "trialing", cancelAtPeriodEnd: false, currentPeriodEnd: day(2027, 1, 3), stripeCustomerId: "cus_Q2abcXYZ019" },
      }),
      (id) => (id === "agency-1" ? "ASL Professionals" : id),
    );
    assert.deepEqual(d.roster, [{ agency: "ASL Professionals", status: "Approved" }, { agency: "agency-2", status: "Pending" }]);
    assert.deepEqual(d.jobs, { offered: 9, booked: 4, completed: 3 });
    assert.deepEqual(d.billing, { label: "Trial", period: "Trial ends", periodEnd: day(2027, 1, 3), cancelAtPeriodEnd: false, stripeUrl: "https://dashboard.stripe.com/customers/cus_Q2abcXYZ019" });
  });

  it("the period line follows the status", () => {
    const period = (status: string, cancel = false) =>
      buildAccountDetail(base({ subscription: { status, cancelAtPeriodEnd: cancel, currentPeriodEnd: day(2027, 1, 3), stripeCustomerId: null } }), (id) => id).billing?.period;
    assert.equal(period("active"), "Renews");
    assert.equal(period("active", true), "Ends");
    assert.equal(period("past_due"), "Period ends");
    assert.equal(period("canceled"), "Ended");
  });

  it("an interpreter who never started Pro: Free, no period, no link", () => {
    assert.deepEqual(buildAccountDetail(base({}), (id) => id).billing, { label: "Free", period: null, periodEnd: null, cancelAtPeriodEnd: false, stripeUrl: null });
  });

  it("agency staff have no jobs or billing; an email-only profile has no login to secure", () => {
    const staff = buildAccountDetail(base({ kind: "agency", jobs: null }), (id) => id);
    assert.equal(staff.jobs, null);
    assert.equal(staff.billing, null);
    const shadow = buildAccountDetail(base({ kind: "email_only", twoStep: null, lastSignInAt: null, lastSeenAt: null }), (id) => id);
    assert.equal(shadow.twoStep, null);
    assert.equal(shadow.billing, null);
  });
});

describe("buildAgencies", () => {
  it("one row per agency: roster counts, the join code without the code, jobs, the last inbound email", () => {
    const rows = buildAgencies(
      {
        roster: [
          { agencyId: "agency-1", status: "approved", isActive: true, n: 12 },
          { agencyId: "agency-1", status: "approved", isActive: false, n: 2 },
          { agencyId: "agency-1", status: "pending", isActive: true, n: 3 },
          { agencyId: "agency-1", status: "rejected", isActive: true, n: 4 },
          { agencyId: "agency-9", status: "pending", isActive: true, n: 1 },
        ],
        joinCodes: [{ agencyId: "agency-1", expiresAt: day(2027, 1, 14) }],
        jobs: { total: 140, last30: 18 },
        lastInbound: [{ agencyId: "agency-1", at: day(2026, 12, 16) }],
      },
      { id: "agency-1", name: "ASL Professionals" },
      NOW,
    );
    assert.deepEqual(rows, [
      { id: "agency-1", name: "ASL Professionals", approved: 12, archived: 2, pending: 3, joinCodeUntil: day(2027, 1, 14), jobs: { total: 140, last30: 18 }, lastInboundAt: day(2026, 12, 16) },
      { id: "agency-9", name: "agency-9", approved: 0, archived: 0, pending: 1, joinCodeUntil: null, jobs: null, lastInboundAt: null },
    ]);
  });

  it("the workspace's own agency is listed even with nothing on its roster yet", () => {
    const rows = buildAgencies({ roster: [], joinCodes: [], jobs: { total: 0, last30: 0 }, lastInbound: [] }, { id: "agency-1", name: "ASL Professionals" }, NOW);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, "ASL Professionals");
  });

  it("an expired join code is not active", () => {
    const rows = buildAgencies({ roster: [], joinCodes: [{ agencyId: "agency-1", expiresAt: day(2026, 12, 1) }], jobs: { total: 0, last30: 0 }, lastInbound: [] }, { id: "agency-1", name: "A" }, NOW);
    assert.equal(rows[0].joinCodeUntil, null);
  });
});

describe("summarizeAccess", () => {
  it("turns the audit details into words, from known keys and values only", () => {
    assert.equal(summarizeAccess("tab=accounts; show=registered; plan=pro; activity=online; sort=name; search=yes; page=2"), "Accounts · Registered · Pro · Online now · Name (A-Z) · searched · page 2");
    assert.equal(summarizeAccess("tab=accounts; show=all; plan=all; activity=any; sort=recent; search=no; page=1"), "Accounts");
    assert.equal(summarizeAccess("tab=health"), "System health");
    assert.equal(summarizeAccess("tab=agencies"), "Agencies");
    assert.equal(summarizeAccess("tab=accounts; show=all; account=6f0c3f7e-4a43-4b8e-9d5c-1b6a0d2f9a11"), "Accounts · account details");
  });
  it("never shows text it does not recognise (so nothing typed could ever be echoed)", () => {
    assert.equal(summarizeAccess("tab=accounts; q=alice smith; plan=<script>; page=-1; page=abc"), "Accounts");
    assert.equal(summarizeAccess(null), "Platform");
    assert.equal(summarizeAccess("garbage"), "Platform");
  });
});

describe("loadAccessLog", () => {
  const calls: { fields?: Record<string, unknown>; where?: unknown; order?: unknown[]; limit?: number } = {};
  let loadAccessLog: typeof import("@/lib/platform/detailQueries").loadAccessLog;
  before(async () => {
    mock.module("@/db", {
      namedExports: {
        db: {
          select: (fields: Record<string, unknown>) => {
            calls.fields = fields;
            return {
              from: () => ({
                where: (w: unknown) => {
                  calls.where = w;
                  return {
                    orderBy: (...o: unknown[]) => {
                      calls.order = o;
                      return {
                        limit: async (n: number) => {
                          calls.limit = n;
                          return [{ email: "owner@example.org", at: day(2026, 12, 17), details: "tab=health" }];
                        },
                      };
                    },
                  };
                },
              }),
            };
          },
        },
      },
    });
    ({ loadAccessLog } = await import("@/lib/platform/detailQueries"));
  });

  it("reads the latest 20 platform_viewed lines: who, when and the summary, newest first", async () => {
    const rows = await loadAccessLog();
    assert.deepEqual(rows, [{ email: "owner@example.org", at: day(2026, 12, 17), summary: "System health" }]);
    assert.deepEqual(Object.keys(calls.fields ?? {}).sort(), ["at", "details", "email"]);
    const where = await renderWhere(calls.where);
    assert.match(where.sql, /"action" = \$1/);
    assert.deepEqual(where.params, ["platform_viewed"]);
    const order = await renderWhere(calls.order?.[0]);
    assert.match(order.sql, /"created_at" desc/);
    assert.equal(calls.limit, 20);
  });
});
