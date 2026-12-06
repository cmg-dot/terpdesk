import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { INVOICE_STATUSES } from "@/lib/invoicing/limits";
import { canTransition, isInvoiceable, lockedWhenLapsed } from "@/lib/invoicing/rules";
import type { InvoiceAction } from "@/lib/invoicing/rules";

/** The status machine, the lapsed-Pro matrix and which jobs can be invoiced. */

describe("canTransition", () => {
  const allowed = new Set(["draft>sent", "sent>paid", "sent>void", "paid>sent"]);
  it("allows exactly draft to sent, sent to paid, sent to void and paid back to sent", () => {
    for (const from of INVOICE_STATUSES) for (const to of INVOICE_STATUSES) assert.equal(canTransition(from, to), allowed.has(`${from}>${to}`), `${from} to ${to}`);
  });
});

describe("lockedWhenLapsed", () => {
  it("lets a lapsed interpreter mark paid, undo paid and delete a draft, and nothing else", () => {
    const open: InvoiceAction[] = ["markPaid", "undoPaid", "deleteDraft"];
    const closed: InvoiceAction[] = ["createDraft", "editDraft", "send", "void", "savePayer", "archivePayer", "saveSettings"];
    for (const a of open) assert.equal(lockedWhenLapsed(a), false, a);
    for (const a of closed) assert.equal(lockedWhenLapsed(a), true, a);
  });
});

describe("isInvoiceable", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  it("needs an ended job with worked time", () => {
    assert.equal(isInvoiceable({ endsAt: "2026-12-07T11:00:00Z", workedMinutes: 60 }, now), true);
    assert.equal(isInvoiceable({ endsAt: "2026-12-07T12:00:00Z", workedMinutes: 60 }, now), true);
    assert.equal(isInvoiceable({ endsAt: "2026-12-07T13:00:00Z", workedMinutes: 60 }, now), false);
    assert.equal(isInvoiceable({ endsAt: "2026-12-07T11:00:00Z", workedMinutes: 0 }, now), false);
    assert.equal(isInvoiceable({ endsAt: "not a date", workedMinutes: 60 }, now), false);
  });
});
