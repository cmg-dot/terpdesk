import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { install, reset, state } from "../availability/harness";
import { ME, invoiceRow, lineRow, payerRow, sentRow, settingsRow, uuid } from "../invoicing/fixtures";
import type { Fonts } from "@/lib/invoicing/layout";
import type { LineView, SentInvoiceDetail } from "@/lib/invoicing/types";
import type { SignoffMeta } from "@/lib/signoffs/rules";

(globalThis as { React?: typeof React }).React = React;

/** A sign-off is frozen onto its invoice line at Mark sent, printed on Service sign-off pages, and shown the same way in the preview. */

let png: Buffer;
let db: unknown;
before(async () => {
  await install();
  db = (await import("@/db")).db;
  png = await sharp({ create: { width: 640, height: 180, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer();
});
beforeEach(reset);

const T = { invoices: "interpreter_invoices", lines: "interpreter_invoice_lines", payers: "interpreter_payers", settings: "interpreter_invoice_settings", jobS: "interpreter_job_signoffs", lineS: "interpreter_invoice_line_signoffs" };
const hours = { startsAt: "2026-12-10T17:00:00.000Z", endsAt: "2026-12-10T18:30:00.000Z", breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical" };
const meta = (over: Partial<SignoffMeta> = {}): SignoffMeta => ({ id: "s-1", jobId: "job-1", signerName: "Pat Lee", interpreterName: "Jo Terp", signedAt: "2026-12-10T18:35:00.000Z", hours, ...over });
const signoffRow = (job: number) => ({
  id: `s-${job}`, interpreterId: ME, personalJobId: uuid(100 + job), signerName: "Pat Lee", signerPng: "c2lnbmVy", interpreterName: "Jo Terp", interpreterPng: "aW50ZXJw",
  signedAt: new Date("2026-12-10T18:35:00Z"), startsAt: new Date(hours.startsAt), endsAt: new Date(hours.endsAt), breakMinutes: 0, timeZone: hours.timeZone, setting: "Medical",
});
const fonts = async (): Promise<Fonts> => {
  const doc = await PDFDocument.create();
  return { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
};
const line = (n: number, signoff: SignoffMeta | null = meta()): LineView => ({
  id: `line-${n}`, personalJobId: `job-${n}`, position: n - 1, startsAt: hours.startsAt, endsAt: hours.endsAt, timeZone: hours.timeZone, setting: "Medical",
  workedMinutes: 90, billedMinutes: 90, serviceCents: 14250, countedMilesTenths: 0, mileageCents: 0, amountCents: 14250, signoff,
});
const sent = (lines: LineView[], status: "sent" | "void" = "sent"): SentInvoiceDetail => ({
  id: "inv-1", status, payerId: "payer-1", serviceCents: 14250 * lines.length, mileageCents: 0, totalCents: 14250 * lines.length, paidOn: null, payer: null, lines,
  frozen: {
    number: 47, invoiceDate: "2026-12-11", dueDate: "2027-01-10", sentAt: "2026-12-11T18:00:00.000Z", payer: { name: "Frozen Co", address: "2 Elm St", reference: "" },
    from: { name: "Jo Terp ASL", address: "9 Oak Ave", contact: "", paymentInstructions: "Zelle" }, rate: { hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15, mileageRateTenths: 0 }, terms: "net_30",
  },
});
const imagesFor = (lines: LineView[]) => Object.fromEntries(lines.filter((l) => l.signoff).map((l) => [l.id, { signer: png, interpreter: png }]));

describe("Mark sent", () => {
  const ready = () => {
    state.rows[T.invoices] = [invoiceRow({ status: "draft", number: null })];
    state.rows[T.payers] = [payerRow()];
    state.rows[T.settings] = [settingsRow()];
    state.rows[T.lines] = [lineRow(1), lineRow(2)];
    state.rows[T.jobS] = [signoffRow(1)];
    state.returning[T.invoices] = [{ id: uuid(50) }];
    state.returning[T.settings] = [{ number: 7 }];
  };
  it("copies each signed job's sign-off onto its line, and nothing for an unsigned one", async () => {
    ready();
    const { sendInvoice } = await import("@/lib/invoicing/writes");
    const out = await sendInvoice(db as never, ME, uuid(50), "2026-12-11", { copySignoffs: true });
    assert.deepEqual(out, { ok: true, number: 7 });
    const copied = state.inserted.filter((i) => i.table === T.lineS).flatMap((i) => (Array.isArray(i.values) ? i.values : [i.values])) as Record<string, unknown>[];
    assert.equal(copied.length, 1);
    assert.deepEqual([copied[0].lineId, copied[0].signerName, copied[0].signerPng, copied[0].interpreterPng, copied[0].breakMinutes], [uuid(201), "Pat Lee", "c2lnbmVy", "aW50ZXJw", 0]);
    assert.ok(state.ops.indexOf(`update:${T.invoices}`) < state.ops.indexOf(`insert:${T.lineS}`), "after the invoice is numbered, in the same transaction");
  });
  it("copies nothing, and does not look, on a database without sign-offs", async () => {
    ready();
    const { sendInvoice } = await import("@/lib/invoicing/writes");
    await sendInvoice(db as never, ME, uuid(50), "2026-12-11", { copySignoffs: false });
    assert.ok(!state.ops.includes(`select:${T.jobS}`) && !state.ops.includes(`insert:${T.lineS}`));
  });
  it("copies nothing when the send is refused", async () => {
    ready();
    state.rows[T.payers] = [payerRow({ hourlyCents: 20, minimumMinutes: 0, roundingMinutes: 1, mileageRateTenths: 0 })];
    state.rows[T.lines] = [lineRow(1, { workedMinutes: 1, countedMilesTenths: 0 })];
    const { sendInvoice } = await import("@/lib/invoicing/writes");
    assert.deepEqual(await sendInvoice(db as never, ME, uuid(50), "2026-12-11", { copySignoffs: true }), { ok: false, reason: "zero_line" });
    assert.ok(!state.ops.includes(`insert:${T.lineS}`));
  });
});

describe("reading an invoice", () => {
  it("a sent one shows its frozen copy, even when the job's own sign-off is gone", async () => {
    state.rows[T.invoices] = [sentRow({ id: uuid(50) })];
    state.rows[T.lines] = [lineRow(1)];
    state.rows[T.payers] = [payerRow()];
    state.rows[T.jobS] = [];
    state.rows[T.lineS] = [{ lineId: uuid(201), signerName: "Frozen Signer", interpreterName: "", signedAt: new Date("2026-12-10T18:35:00Z"), startsAt: new Date(hours.startsAt), endsAt: new Date(hours.endsAt), breakMinutes: 0, timeZone: hours.timeZone, setting: "Medical" }];
    const { readInvoice } = await import("@/lib/invoicing/store");
    const inv = await readInvoice(ME, uuid(50));
    assert.equal(inv?.lines[0].signoff?.signerName, "Frozen Signer");
  });
  it("a draft shows the job's current sign-off", async () => {
    state.rows[T.invoices] = [invoiceRow({ id: uuid(50) })];
    state.rows[T.lines] = [lineRow(1)];
    state.rows[T.payers] = [payerRow()];
    state.rows[T.jobS] = [signoffRow(1)];
    const { readInvoice } = await import("@/lib/invoicing/store");
    assert.equal((await readInvoice(ME, uuid(50)))?.lines[0].signoff?.signerName, "Pat Lee");
  });
});

describe("the PDF", () => {
  it("puts Service sign-offs pages after the totals, three to a page, pictures fitted in 230 by 70, counted in the page numbers", async () => {
    const { buildInvoiceLayout, drawnText } = await import("@/lib/invoicing/layout");
    const lines = [1, 2, 3, 4, 5, 6, 7].map((n) => line(n));
    const layout = buildInvoiceLayout(sent(lines), await fonts(), imagesFor(lines));
    assert.equal(layout.pages.length, 4);
    const text = layout.pages.map((p) => drawnText(p).join("\n"));
    assert.ok(text[0].includes("Total due") && !text[0].includes("Service sign-offs"));
    for (const p of text.slice(1)) assert.ok(p.includes("Service sign-offs"));
    assert.ok(text[3].includes("Page 4 of 4"));
    const images = layout.pages.slice(1).map((p) => p.filter((op) => op.kind === "image"));
    assert.deepEqual(images.map((i) => i.length), [6, 6, 2]);
    for (const op of images.flat()) assert.ok(op.kind === "image" && op.width <= 230 && op.height <= 70);
    assert.ok(text[1].includes("Pat Lee") && text[1].includes("Jo Terp") && text[1].includes("Signed for the organization by"));
    assert.ok(text[1].includes("12/10/2026") && text[1].includes("PST"));
  });
  it("has no sign-off pages when no line is signed", async () => {
    const { buildInvoiceLayout } = await import("@/lib/invoicing/layout");
    assert.equal(buildInvoiceLayout(sent([line(1, null)]), await fonts(), {}).pages.length, 1);
  });
  it("keeps them on a void invoice", async () => {
    const { buildInvoiceLayout } = await import("@/lib/invoicing/layout");
    assert.equal(buildInvoiceLayout(sent([line(1)], "void"), await fonts(), imagesFor([line(1)])).pages.length, 2);
  });
  it("renders a PDF with every page and the pictures in it", async () => {
    const { generateInvoicePdf } = await import("@/lib/invoicing/pdf");
    const lines = [line(1), line(2)];
    const bytes = await generateInvoicePdf(sent(lines), imagesFor(lines));
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), 2);
    assert.match(Buffer.from(bytes).toString("latin1"), /\/Subtype \/Image/);
  });
  it("says which signed lines have a picture missing, so the route never sends a PDF without one", async () => {
    const { missingSignoffImages } = await import("@/lib/invoicing/signoffPages");
    const lines = [line(1), line(2), line(3, null)];
    assert.deepEqual(missingSignoffImages(lines, { "line-1": { signer: png, interpreter: png } }), ["line-2"]);
  });
});

describe("the preview", () => {
  const draw = async (status: "draft" | "sent") => {
    const { InvoicePreview } = await import("@/components/invoices/InvoicePreview");
    const inv = status === "draft" ? { ...sent([line(1)]), status: "draft" as const, frozen: null } : sent([line(1)]);
    return renderToStaticMarkup(React.createElement(InvoicePreview, { invoice: inv, settings: null }));
  };
  it("shows the same sign-off, with pictures from the job on a draft and from the frozen line once sent", async () => {
    const d = await draw("draft");
    assert.ok(d.includes("Service sign-offs") && d.includes("Pat Lee"));
    assert.ok(d.includes('src="/api/my-work/signoffs/job/job-1/signer"') && d.includes('src="/api/my-work/signoffs/job/job-1/interpreter"'));
    assert.ok((await draw("sent")).includes('src="/api/my-work/signoffs/line/line-1/signer"'));
  });
});
