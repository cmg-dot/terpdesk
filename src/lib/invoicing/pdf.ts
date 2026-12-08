import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { PAGE, buildInvoiceLayout } from "@/lib/invoicing/layout";
import type { Fonts, InvoiceLayout } from "@/lib/invoicing/layout";
import type { SignoffImages } from "@/lib/invoicing/signoffPages";
import type { SentInvoiceDetail } from "@/lib/invoicing/types";

/**
 * Draws a laid-out invoice with pdf-lib: US Letter, the built-in Helvetica fonts, black on white, no letterhead of any agency and no
 * logo. Nothing is read from a database or a file, so the same layout always gives the same pages. SERVER OR TEST.
 */
export async function renderInvoicePdf(layout: InvoiceLayout): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Invoice");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Each picture is embedded once, however many times it is drawn.
  const pictures = new Map<string, Awaited<ReturnType<typeof doc.embedPng>>>();
  for (const [key, bytes] of Object.entries(layout.images ?? {})) pictures.set(key, await doc.embedPng(bytes));
  for (const ops of layout.pages) {
    const page = doc.addPage([PAGE.width, PAGE.height]);
    for (const op of ops) {
      if (op.kind === "image") {
        const picture = pictures.get(op.key);
        if (picture) page.drawImage(picture, { x: op.x, y: PAGE.height - op.top - op.height, width: op.width, height: op.height });
        continue;
      }
      if (op.kind === "rule") {
        const y = PAGE.height - op.top;
        page.drawLine({ start: { x: op.x1, y }, end: { x: op.x2, y }, thickness: 0.6, color: rgb(0.45, 0.45, 0.45) });
        continue;
      }
      const font = op.bold ? bold : regular;
      const x = op.align === "right" ? op.x - font.widthOfTextAtSize(op.text, op.size) : op.x;
      // `top` is the line's top; the baseline sits about 0.8 of the font size below it.
      page.drawText(op.text, { x, y: PAGE.height - op.top - op.size * 0.8, size: op.size, font, color: rgb(0, 0, 0) });
    }
  }
  return doc.save();
}

/** The fonts the layout measures with: the same built-in ones the page is drawn in. */
export async function invoiceFonts(): Promise<Fonts> {
  const doc = await PDFDocument.create();
  return { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
}

/** A sent, paid or void invoice as PDF bytes, drawn from its frozen copy, lines and frozen sign-off pictures only. */
export async function generateInvoicePdf(invoice: SentInvoiceDetail, signoffImages: Record<string, SignoffImages> = {}): Promise<Uint8Array> {
  return renderInvoicePdf(buildInvoiceLayout(invoice, await invoiceFonts(), signoffImages));
}
