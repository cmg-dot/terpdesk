import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { billedMinutes, dueDateOf, formatInvoiceNumber, lineAmounts, mileageCents, totalsOf } from "@/lib/invoicing/math";
import type { RateTerms } from "@/lib/invoicing/math";

/** Whole-cent invoice arithmetic: the minimum, then rounding up, then exact integer money. */

const terms = (over: Partial<RateTerms> = {}): RateTerms => ({ hourlyCents: 9500, minimumMinutes: 0, roundingMinutes: 15, mileageRateTenths: 0, ...over });
const job = (worked: number, countedMiles: number | null = null, breakMinutes = 0) => ({
  startsAt: "2026-12-07T17:00:00.000Z",
  endsAt: new Date(Date.parse("2026-12-07T17:00:00.000Z") + (worked + breakMinutes) * 60_000).toISOString(),
  breakMinutes,
  countedMiles,
});

describe("billedMinutes", () => {
  it("raises to the minimum first, then rounds up to the step", () => {
    assert.equal(billedMinutes(20, terms({ minimumMinutes: 60 })), 60);
    assert.equal(billedMinutes(61, terms()), 75);
    assert.equal(billedMinutes(61, terms({ roundingMinutes: 1 })), 61);
    assert.equal(billedMinutes(61, terms({ roundingMinutes: 60 })), 120);
    assert.equal(billedMinutes(100, terms({ minimumMinutes: 90, roundingMinutes: 30 })), 120);
    assert.equal(billedMinutes(120, terms({ roundingMinutes: 30 })), 120);
  });
  it("bills nothing for no time", () => assert.equal(billedMinutes(0, terms({ minimumMinutes: 120 })), 0));
});

describe("mileageCents (integer tenths, half rounds up)", () => {
  it("12.5 miles at 72.5 cents is 906.25, so 906", () => assert.equal(mileageCents(125, 725), 906));
  it("0.5 mile at 72.5 cents is 36.25, so 36", () => assert.equal(mileageCents(5, 725), 36));
  it("0.1 mile at half a cent is 0.05, so 0", () => assert.equal(mileageCents(1, 5), 0));
  it("exactly half a cent rounds up", () => assert.equal(mileageCents(10, 5), 1));
  it("no miles or no rate is nothing", () => {
    assert.equal(mileageCents(0, 725), 0);
    assert.equal(mileageCents(125, 0), 0);
  });
});

describe("lineAmounts", () => {
  it("is null for a job with no worked time", () => assert.equal(lineAmounts(job(0), terms()), null));
  it("prices the billed minutes at the hourly rate to the cent", () => {
    const a = lineAmounts(job(75), terms());
    assert.deepEqual(a, { workedMinutes: 75, billedMinutes: 75, serviceCents: 11875, countedMilesTenths: 0, mileageCents: 0, amountCents: 11875 });
    assert.equal(lineAmounts(job(1), terms({ hourlyCents: 9501, roundingMinutes: 1 }))?.serviceCents, 158);
  });
  it("takes the break off the worked time", () => assert.equal(lineAmounts(job(60, null, 30), terms())?.workedMinutes, 60));
  it("adds mileage from the counted miles (round trips already doubled)", () => {
    const a = lineAmounts(job(60, 12.5), terms({ mileageRateTenths: 725 }));
    assert.equal(a?.countedMilesTenths, 125);
    assert.equal(a?.mileageCents, 906);
    assert.equal(a?.amountCents, 9500 + 906);
  });
  it("bills no mileage with no counted miles", () => assert.equal(lineAmounts(job(60, null), terms({ mileageRateTenths: 725 }))?.mileageCents, 0));
});

describe("totalsOf", () => {
  it("is the plain sum of the lines, with nothing rounded again", () => {
    const line = (service: number, mileage: number) => ({ workedMinutes: 60, billedMinutes: 60, serviceCents: service, countedMilesTenths: 0, mileageCents: mileage, amountCents: service + mileage });
    assert.deepEqual(totalsOf([line(3333, 0), line(3333, 1), line(3333, 2)]), { serviceCents: 9999, mileageCents: 3, totalCents: 10002 });
    assert.deepEqual(totalsOf([]), { serviceCents: 0, mileageCents: 0, totalCents: 0 });
  });
});

describe("invoice numbers and due dates", () => {
  it("prints at least four digits", () => {
    assert.equal(formatInvoiceNumber(1), "INV-0001");
    assert.equal(formatInvoiceNumber(42), "INV-0042");
    assert.equal(formatInvoiceNumber(12345), "INV-12345");
  });
  it("adds the terms' days to the invoice date as calendar days", () => {
    assert.equal(dueDateOf("2026-12-31", "net_30"), "2027-01-30");
    assert.equal(dueDateOf("2026-12-31", "due_on_receipt"), "2026-12-31");
    assert.equal(dueDateOf("2028-02-01", "net_30"), "2028-03-02");
    assert.equal(dueDateOf("2026-03-08", "net_15"), "2026-03-23");
    assert.equal(dueDateOf("2026-12-01", "net_60"), "2027-01-30");
  });
});
