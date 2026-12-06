import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { buildInvoiceLayout, drawnText } from "@/lib/invoicing/layout";
import type { Fonts, InvoiceLayout } from "@/lib/invoicing/layout";
import { renderInvoicePdf } from "@/lib/invoicing/pdf";
import { formatCents } from "@/lib/billing/money";
import type { LineView, SentInvoiceDetail } from "@/lib/invoicing/types";

/** The invoice drawn from its frozen rows: what is printed, where the pages break, and that nothing private can reach it. */

const fonts = async (): Promise<Fonts> => {
  const doc = await PDFDocument.create();
  return { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
};
const line = (n: number, over: Partial<LineView> = {}): LineView => ({
  id: `line-${n}`, personalJobId: `job-${n}`, position: n - 1, startsAt: "2026-12-10T17:00:00.000Z", endsAt: "2026-12-10T18:30:00.000Z", timeZone: "America/Los_Angeles", setting: "Medical",
  workedMinutes: 90, billedMinutes: 90, serviceCents: 14250, countedMilesTenths: 200, mileageCents: 1450, amountCents: 15700, ...over,
});
const invoice = (lines: LineView[] = [line(1), line(2)], over: Partial<SentInvoiceDetail> = {}): SentInvoiceDetail => {
  const service = lines.reduce((s, l) => s + l.serviceCents, 0);
  const mileage = lines.reduce((s, l) => s + l.mileageCents, 0);
  return {
    id: "inv-1", status: "sent", payerId: "payer-1", serviceCents: service, mileageCents: mileage, totalCents: service + mileage, paidOn: null, payer: null, lines,
    frozen: {
      number: 3, invoiceDate: "2026-12-11", dueDate: "2027-01-10", sentAt: "2026-12-11T18:00:00.000Z",
      payer: { name: "Frozen Co", address: "2 Elm St\nTacoma, WA 98402", reference: "R-1" },
      from: { name: "Jo Terp ASL", address: "9 Oak Ave\nSeattle, WA 98101", contact: "jo@example.test", paymentInstructions: "Zelle to jo@example.test" },
      rate: { hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15, mileageRateTenths: 725 }, terms: "net_30",
    },
    ...over,
  };
};
const texts = (layout: InvoiceLayout): string[] => layout.pages.map((p) => drawnText(p).join("\n"));
const all = (layout: InvoiceLayout): string => texts(layout).join("\n");

describe("the header and blocks", () => {
  it("prints the number, the dates and the terms, and who it is from and to", async () => {
    const text = all(buildInvoiceLayout(invoice(), await fonts()));
    for (const part of ["INVOICE", "INV-0003", "12/11/2026", "01/10/2027", "Net 30", "Jo Terp ASL", "9 Oak Ave", "Seattle, WA 98101", "jo@example.test", "Frozen Co", "2 Elm St", "Tacoma, WA 98402", "R-1", "Zelle to jo@example.test"]) assert.ok(text.includes(part), part);
  });
  it("uses only the frozen copy: the live payer's name and rate never appear", async () => {
    const live = { id: "payer-1", name: "Changed Name", address: "", reference: "", hourlyCents: 20000, minimumMinutes: 0, roundingMinutes: 1, mileageRateTenths: 0, terms: "net_60" as const, archived: false };
    const text = all(buildInvoiceLayout(invoice(undefined, { payer: live }), await fonts()));
    assert.ok(!text.includes("Changed Name") && !text.includes("$200.00") && !text.includes("Net 60"));
  });
  it("shows a mileage note only when the rate is more than nothing", async () => {
    assert.ok(all(buildInvoiceLayout(invoice(), await fonts())).includes("Mileage at $0.725 per mile"));
    const none = invoice();
    none.frozen = { ...none.frozen, rate: { ...none.frozen.rate, mileageRateTenths: 0 } };
    assert.ok(!all(buildInvoiceLayout(none, await fonts())).includes("Mileage at"));
  });
});

describe("the lines", () => {
  it("prints one row per job: date and time in the job's own zone, setting, hours, rate, miles and amount", async () => {
    const text = all(buildInvoiceLayout(invoice([line(1)]), await fonts()));
    for (const part of ["12/10/2026", "9:00 AM - 10:30 AM", "Medical", "1.50", "$95.00", "20.0", "$157.00"]) assert.ok(text.includes(part), part);
  });
  it("reads a daylight-saving day and an overnight job in each job's zone", async () => {
    const dst = line(1, { startsAt: "2026-03-08T09:30:00.000Z", endsAt: "2026-03-08T11:30:00.000Z" });
    const overnight = line(2, { startsAt: "2026-12-10T07:00:00.000Z", endsAt: "2026-12-10T09:00:00.000Z" });
    const text = all(buildInvoiceLayout(invoice([dst, overnight]), await fonts()));
    assert.ok(text.includes("03/08/2026") && text.includes("1:30 AM - 4:30 AM"), "spring forward");
    assert.ok(text.includes("12/09/2026") && text.includes("11:00 PM - 12/10 1:00 AM"), "ends the next day");
  });
  it("prints a line whose job is gone, from its own snapshot", async () => {
    assert.ok(all(buildInvoiceLayout(invoice([line(1, { personalJobId: null })]), await fonts())).includes("$157.00"));
  });
  it("prints no mileage figures for a job with no miles", async () => {
    const text = all(buildInvoiceLayout(invoice([line(1, { countedMilesTenths: 0, mileageCents: 0, amountCents: 14250 })]), await fonts()));
    assert.ok(text.includes("$142.50"));
  });
  it("totals what the rows print, to the cent", async () => {
    const lines = [line(1, { serviceCents: 3333, mileageCents: 1, amountCents: 3334 }), line(2, { serviceCents: 3333, mileageCents: 2, amountCents: 3335 }), line(3, { serviceCents: 3333, mileageCents: 0, amountCents: 3333 })];
    const inv = invoice(lines);
    const text = all(buildInvoiceLayout(inv, await fonts()));
    assert.equal(inv.totalCents, 10002);
    assert.ok(text.includes(formatCents(10002)));
    assert.equal(lines.reduce((s, l) => s + l.amountCents, 0), inv.totalCents);
  });
});

describe("nothing private reaches the page", () => {
  it("never prints a job label, a place, a client, or anything not in the frozen rows and lines", async () => {
    const text = all(buildInvoiceLayout(invoice(), await fonts()));
    for (const secret of ["private label", "Okafor", "chemotherapy", "agency"]) assert.ok(!text.toLowerCase().includes(secret.toLowerCase()), secret);
  });
});

describe("pages", () => {
  it("breaks a long invoice into pages, repeats the table header, and prints the totals only on the last page", async () => {
    const lines = Array.from({ length: 100 }, (_, i) => line(i + 1));
    const layout = buildInvoiceLayout(invoice(lines), await fonts());
    const pages = texts(layout);
    assert.ok(pages.length >= 3, `pages: ${pages.length}`);
    for (const p of pages) assert.ok(p.includes("Date") && p.includes("Amount"), "header on every page");
    assert.ok(!pages.slice(0, -1).some((p) => p.includes("Total due")), "totals only at the end");
    assert.ok(pages[pages.length - 1].includes("Total due") && pages[pages.length - 1].includes(formatCents(100 * 15700)));
    assert.equal(pages.join("\n").split("12/10/2026").length - 1, 100, "every job is printed once");
    assert.ok(pages[0].includes("Page 1 of") && pages[pages.length - 1].includes(`Page ${pages.length} of ${pages.length}`));
  });
  it("keeps a short invoice on one page", async () => assert.equal(buildInvoiceLayout(invoice(), await fonts()).pages.length, 1));
});

describe("text the font cannot draw", () => {
  it("becomes ? and never fails", async () => {
    const inv = invoice();
    inv.frozen = { ...inv.frozen, payer: { ...inv.frozen.payer, name: "Школа №5" } };
    const text = all(buildInvoiceLayout(inv, await fonts()));
    assert.ok(text.includes("?"));
    assert.ok(!text.includes("Ш"));
  });
  it("wraps a long address to at most five lines", async () => {
    const inv = invoice();
    inv.frozen = { ...inv.frozen, payer: { ...inv.frozen.payer, address: "x".repeat(60) + " " + "word ".repeat(50) } };
    const layout = buildInvoiceLayout(inv, await fonts());
    const block = layout.pages[0].filter((op) => op.kind === "text" && op.group === "payer-address");
    assert.ok(block.length >= 1 && block.length <= 5, `lines: ${block.length}`);
  });
});

describe("renderInvoicePdf", () => {
  it("makes a PDF that loads, with one page per layout page", async () => {
    const f = await fonts();
    for (const n of [2, 100]) {
      const layout = buildInvoiceLayout(invoice(Array.from({ length: n }, (_, i) => line(i + 1))), f);
      const bytes = await renderInvoicePdf(layout);
      assert.equal(Buffer.from(bytes.slice(0, 5)).toString("latin1"), "%PDF-");
      assert.equal((await PDFDocument.load(bytes)).getPageCount(), layout.pages.length);
    }
  });
  it("draws Cyrillic and emoji names without throwing", async () => {
    const inv = invoice();
    inv.frozen = { ...inv.frozen, payer: { ...inv.frozen.payer, name: "Школа 🎒 Test" } };
    const bytes = await renderInvoicePdf(buildInvoiceLayout(inv, await fonts()));
    assert.ok(bytes.length > 500);
  });
});

describe("a void invoice's PDF cannot pass for a live bill", () => {
  it("says VOID beside the number and above the totals, and a sent or paid one does not", async () => {
    const f = await fonts();
    const voided = all(buildInvoiceLayout(invoice(undefined, { status: "void" }), f));
    assert.equal(voided.split("VOID").length - 1, 2, "twice: by the number and by the totals");
    for (const status of ["sent", "paid"] as const) assert.ok(!all(buildInvoiceLayout(invoice(undefined, { status }), f)).includes("VOID"), status);
  });
  it("keeps every frozen figure the same", async () => {
    const f = await fonts();
    const a = all(buildInvoiceLayout(invoice(undefined, { status: "sent" }), f)).replace(/VOID\n?/g, "");
    const b = all(buildInvoiceLayout(invoice(undefined, { status: "void" }), f)).replace(/VOID\n?/g, "");
    assert.equal(a, b);
  });
});
