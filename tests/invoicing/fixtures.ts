/** Row shapes for the invoicing tests: what the database returns, with sensible defaults. */

export const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
export const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const NOW = new Date("2026-12-12T20:00:00Z");

export const payerRow = (over: Record<string, unknown> = {}) => ({
  id: uuid(1), interpreterId: ME, name: "Acme Interpreting LLC", address: "1 Main St", reference: "V-42", hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15,
  mileageRateTenths: 725, terms: "net_30", archivedAt: null, createdAt: new Date(0), updatedAt: new Date(0), ...over,
});

export const settingsRow = (over: Record<string, unknown> = {}) => ({
  interpreterId: ME, businessName: "Jo Terp ASL", address: "9 Oak Ave", contact: "jo@example.test", paymentInstructions: "Zelle", nextNumber: 7, ...over,
});

/** A personal job that ended `hoursAgo` hours before NOW and lasted `minutes`. */
export const jobRow = (n: number, minutes = 90, hoursAgo = 48, over: Record<string, unknown> = {}) => {
  const end = new Date(NOW.getTime() - hoursAgo * 3_600_000);
  return {
    id: uuid(100 + n), label: "private label", setting: "Medical", startsAt: new Date(end.getTime() - minutes * 60_000), endsAt: end, timeZone: "America/Los_Angeles",
    breakMinutes: 0, miles: "10.0", roundTrip: true, countedMiles: "20.0", ...over,
  };
};

export const lineRow = (n: number, over: Record<string, unknown> = {}) => ({
  id: uuid(200 + n), invoiceId: uuid(50), personalJobId: uuid(100 + n), counts: true, position: n - 1, startsAt: new Date("2026-12-10T17:00:00Z"), endsAt: new Date("2026-12-10T18:30:00Z"),
  timeZone: "America/Los_Angeles", setting: "Medical", workedMinutes: 90, billedMinutes: 90, serviceCents: 14250, countedMilesTenths: 200, mileageCents: 1450, amountCents: 15700, ...over,
});

export const invoiceRow = (over: Record<string, unknown> = {}) => ({
  id: uuid(50), interpreterId: ME, payerId: uuid(1), status: "draft", number: null, invoiceDate: null, dueDate: null, paidOn: null, sentAt: null, voidedAt: null,
  serviceCents: 14250, mileageCents: 1450, totalCents: 15700, payerName: null, payerAddress: null, payerReference: null, fromName: null, fromAddress: null, fromContact: null,
  paymentInstructions: null, rateHourlyCents: null, rateMinimumMinutes: null, rateRoundingMinutes: null, rateMileageTenths: null, terms: null,
  createdAt: new Date("2026-12-11T00:00:00Z"), updatedAt: new Date("2026-12-11T00:00:00Z"), ...over,
});

export const sentRow = (over: Record<string, unknown> = {}) =>
  invoiceRow({
    status: "sent", number: 3, invoiceDate: "2026-12-11", dueDate: "2027-01-10", sentAt: new Date("2026-12-11T18:00:00Z"), payerName: "Frozen Co", payerAddress: "2 Elm", payerReference: "R1",
    fromName: "Jo Terp ASL", fromAddress: "9 Oak Ave", fromContact: "jo@example.test", paymentInstructions: "Zelle", rateHourlyCents: 9000, rateMinimumMinutes: 60, rateRoundingMinutes: 15,
    rateMileageTenths: 700, terms: "net_30", ...over,
  });
