import type { PDFFont } from "pdf-lib";
import { formatCents, formatRate } from "@/lib/billing/money";
import { hoursText, lineDate, milesText, timeRange, usDate } from "@/lib/invoicing/format";
import { formatInvoiceNumber } from "@/lib/invoicing/math";
import { TERMS_LABELS } from "@/lib/invoicing/limits";
import type { SentInvoiceDetail } from "@/lib/invoicing/types";
import { cleanLine, fitBlock, fitOneLine } from "@/lib/verificationPdf/text";
import { layoutSignoffPages } from "@/lib/invoicing/signoffPages";
import type { SignoffImages } from "@/lib/invoicing/signoffPages";

/**
 * Where everything goes on an invoice. Pure apart from the fonts' metrics (the standard fonts are built into pdf-lib, so nothing is
 * read from anywhere). It is given ONLY a sent invoice's frozen copy and lines, so nothing else (a live payer, a job's private label)
 * can be printed. Positions are in points from the page's top-left; `renderInvoicePdf` turns them into a PDF. US Letter.
 */

export const PAGE = { width: 612, height: 792 } as const;
export const MARGIN = 54;
export const RIGHT = PAGE.width - MARGIN;
const BODY_BOTTOM = PAGE.height - MARGIN - 24;
const ROW = 15;

export interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

export type Op =
  | { kind: "text"; text: string; x: number; top: number; size: number; bold: boolean; align: "left" | "right"; group?: string }
  | { kind: "rule"; x1: number; x2: number; top: number }
  | { kind: "image"; key: string; x: number; top: number; width: number; height: number };
export interface InvoiceLayout {
  pages: Op[][];
  /** The pictures the image ops draw, by key (each embedded once). */
  images?: Record<string, Uint8Array>;
}

/** The text of the text operations on one page, in drawing order. */
export const drawnText = (page: readonly Op[]): string[] => page.flatMap((op) => (op.kind === "text" ? [op.text] : []));

const COLUMNS = { date: 54, time: 120, setting: 242, hours: 372, rate: 436, miles: 486, amount: RIGHT } as const;
export class Page {
  readonly ops: Op[] = [];
  constructor(private readonly fonts: Fonts) {}
  text(value: string, x: number, top: number, size: number, o: { bold?: boolean; align?: "left" | "right"; group?: string } = {}): void {
    const font = o.bold ? this.fonts.bold : this.fonts.regular;
    const text = cleanLine(font, value);
    if (text !== "") this.ops.push({ kind: "text", text, x, top, size, bold: o.bold ?? false, align: o.align ?? "left", group: o.group });
  }
  rule(top: number, x1 = MARGIN, x2 = RIGHT): void {
    this.ops.push({ kind: "rule", x1, x2, top });
  }
  image(key: string, x: number, top: number, width: number, height: number): void {
    this.ops.push({ kind: "image", key, x, top, width, height });
  }
}

/** `signoffImages`: the frozen sign-off pictures by line id; signed lines get "Service sign-offs" pages after the totals. */
export function buildInvoiceLayout(invoice: SentInvoiceDetail, fonts: Fonts, signoffImages: Record<string, SignoffImages> = {}): InvoiceLayout {
  const { frozen, lines } = invoice;
  const number = formatInvoiceNumber(frozen.number);
  const pages: Page[] = [];
  const open = (): Page => {
    const page = new Page(fonts);
    pages.push(page);
    return page;
  };
  const tableHeader = (page: Page, top: number): number => {
    const bold = { bold: true };
    page.text("Date", COLUMNS.date, top, 9, bold);
    page.text("Time", COLUMNS.time, top, 9, bold);
    page.text("Setting", COLUMNS.setting, top, 9, bold);
    page.text("Hours", COLUMNS.hours, top, 9, { ...bold, align: "right" });
    page.text("Rate", COLUMNS.rate, top, 9, { ...bold, align: "right" });
    page.text("Miles", COLUMNS.miles, top, 9, { ...bold, align: "right" });
    page.text("Amount", COLUMNS.amount, top, 9, { ...bold, align: "right" });
    page.rule(top + 13);
    return top + 19;
  };
  const block = (page: Page, value: string, x: number, top: number, width: number, maxLines: number, group: string, size = 9.5): number => {
    if (value.trim() === "") return top;
    const fitted = fitBlock(fonts.regular, value, size, 7.5, width, maxLines);
    fitted.lines.forEach((l, i) => page.text(l, x, top + i * 12, fitted.size, { group }));
    return top + fitted.lines.length * 12;
  };

  // Page one: who it is from, the invoice's own facts, and who it is to.
  const first = open();
  first.text(frozen.from.name, MARGIN, 54, 14, { bold: true, group: "from-name" });
  let fromEnd = block(first, frozen.from.address, MARGIN, 74, 260, 5, "from-address");
  fromEnd = block(first, frozen.from.contact, MARGIN, fromEnd, 260, 2, "from-contact");
  first.text("INVOICE", RIGHT, 54, 22, { bold: true, align: "right" });
  const isVoid = invoice.status === "void";
  [`Invoice no. ${number}`, `Invoice date: ${usDate(frozen.invoiceDate)}`, `Due date: ${usDate(frozen.dueDate)}`, `Terms: ${TERMS_LABELS[frozen.terms]}`].forEach((t, i) => first.text(t, RIGHT, 84 + i * 14, 10, { align: "right" }));
  // A voided invoice's jobs can be billed again, so its PDF says VOID where it cannot be missed (the frozen figures are unchanged).
  if (isVoid) first.text("VOID", RIGHT, 84 + 4 * 14, 12, { bold: true, align: "right" });
  let top = Math.max(fromEnd, 84 + (isVoid ? 5 : 4) * 14) + 18;
  first.text("Bill to", MARGIN, top, 9, { bold: true });
  first.text(frozen.payer.name, MARGIN, top + 13, 11, { bold: true, group: "payer-name" });
  top = block(first, frozen.payer.address, MARGIN, top + 27, 260, 5, "payer-address");
  if (frozen.payer.reference) {
    first.text(`Reference: ${frozen.payer.reference}`, MARGIN, top, 9.5, { group: "payer-reference" });
    top += 12;
  }
  top = tableHeader(first, top + 18);

  // The rows, a page at a time. A continuation page repeats the invoice number and the table header.
  let page = first;
  const ensure = (needed: number): void => {
    if (top + needed <= BODY_BOTTOM) return;
    page = open();
    page.text(`Invoice ${number} (continued)`, MARGIN, 54, 10, { bold: true });
    top = tableHeader(page, 76);
  };
  for (const line of lines) {
    ensure(ROW);
    page.text(lineDate(line), COLUMNS.date, top, 9);
    page.text(timeRange(line), COLUMNS.time, top, 9);
    const setting = fitOneLine(fonts.regular, line.setting, 9, 90);
    page.text(setting.text, COLUMNS.setting, top, setting.size);
    page.text(hoursText(line.billedMinutes), COLUMNS.hours, top, 9, { align: "right" });
    page.text(formatCents(frozen.rate.hourlyCents), COLUMNS.rate, top, 9, { align: "right" });
    page.text(milesText(line.countedMilesTenths), COLUMNS.miles, top, 9, { align: "right" });
    page.text(formatCents(line.amountCents), COLUMNS.amount, top, 9, { align: "right" });
    top += ROW;
  }

  // The totals and how to pay, together on the last page.
  const showMileage = invoice.mileageCents > 0;
  const instructionLines = frozen.from.paymentInstructions.trim() === "" ? 0 : fitBlock(fonts.regular, frozen.from.paymentInstructions, 9.5, 7.5, 504, 6).lines.length + 1;
  ensure(12 + (showMileage ? 2 : 1) * 15 + 24 + instructionLines * 12 + 12);
  page.rule(top - 3);
  top += 8;
  if (isVoid) page.text("VOID", MARGIN + 200, top, 14, { bold: true });
  page.text("Services", COLUMNS.miles, top, 10, { align: "right" });
  page.text(formatCents(invoice.serviceCents), COLUMNS.amount, top, 10, { align: "right" });
  top += 15;
  if (showMileage) {
    page.text("Mileage", COLUMNS.miles, top, 10, { align: "right" });
    page.text(formatCents(invoice.mileageCents), COLUMNS.amount, top, 10, { align: "right" });
    top += 15;
  }
  page.text("Total due", COLUMNS.miles, top + 3, 12, { bold: true, align: "right" });
  page.text(formatCents(invoice.totalCents), COLUMNS.amount, top + 3, 12, { bold: true, align: "right" });
  if (frozen.rate.mileageRateTenths > 0) page.text(`Mileage at ${formatRate(frozen.rate.mileageRateTenths / 10)} per mile`, MARGIN, top - (showMileage ? 15 : 0), 8.5);
  top += 30;
  if (instructionLines > 0) {
    page.text("Payment instructions", MARGIN, top, 9, { bold: true });
    block(page, frozen.from.paymentInstructions, MARGIN, top + 13, 504, 6, "instructions");
  }

  // The hours confirmed on site, after the totals and how to pay.
  const images = layoutSignoffPages({ lines, images: signoffImages, number, open, fonts });

  // Footers, once the page count is known.
  pages.forEach((p, i) => {
    p.text(`Invoice ${number}`, MARGIN, PAGE.height - 40, 8);
    p.text(`Page ${i + 1} of ${pages.length}`, RIGHT, PAGE.height - 40, 8, { align: "right" });
  });
  return { pages: pages.map((p) => p.ops), images };
}
