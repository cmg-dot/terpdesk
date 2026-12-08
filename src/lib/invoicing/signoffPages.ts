import { formatInTimeZone } from "date-fns-tz";
import { lineDate, timeRange } from "@/lib/invoicing/format";
import type { Fonts, Page } from "@/lib/invoicing/layout";
import type { LineView } from "@/lib/invoicing/types";
import { fitWithin, pngSize } from "@/lib/signatureImage";

/**
 * The "Service sign-offs" pages of an invoice: one block per signed line, three to a page, after the totals. Each block shows the hours
 * the organization's staff member confirmed (from the sign-off's own copy), who signed for the organization and the interpreter, both
 * signatures fitted into the same box, and when it was signed, in the job's zone. Never the job's private label. Pure apart from fonts.
 */

export interface SignoffImages {
  signer: Uint8Array;
  interpreter: Uint8Array;
}

export const SIGNATURE_BOX = { width: 230, height: 70 } as const;
const MARGIN = 54;
const SECOND_COLUMN = MARGIN + 262;
const FIRST_BLOCK_TOP = 100;
const BLOCK = 185;
const PER_PAGE = 3;

/** The signed lines whose pictures are not both there and readable: a PDF must never go out with a sign-off silently missing. */
export function missingSignoffImages(lines: readonly LineView[], images: Record<string, SignoffImages>): string[] {
  return lines.filter((l) => l.signoff && !(images[l.id] && pngSize(images[l.id].signer) && pngSize(images[l.id].interpreter))).map((l) => l.id);
}

/** Adds the pages through `open` and returns the pictures the image ops need, by key. */
export function layoutSignoffPages(o: { lines: readonly LineView[]; images: Record<string, SignoffImages>; number: string; open: () => Page; fonts: Fonts }): Record<string, Uint8Array> {
  const signed = o.lines.filter((l) => l.signoff && o.images[l.id]);
  const used: Record<string, Uint8Array> = {};
  let page: Page | null = null;
  signed.forEach((line, i) => {
    if (i % PER_PAGE === 0) {
      page = o.open();
      page.text("Service sign-offs", MARGIN, 54, 14, { bold: true });
      page.text(`Hours confirmed on site for invoice ${o.number}`, MARGIN, 74, 9);
    }
    const s = line.signoff!;
    const top = FIRST_BLOCK_TOP + (i % PER_PAGE) * BLOCK;
    const p = page!;
    const zone = formatInTimeZone(new Date(s.hours.startsAt), s.hours.timeZone, "zzz");
    p.text(`Line ${line.position + 1}`, MARGIN, top, 10, { bold: true });
    p.text(`${lineDate(s.hours)}   ${timeRange(s.hours)} ${zone}`, MARGIN + 52, top, 10);
    const details = [s.hours.breakMinutes > 0 ? `Break: ${s.hours.breakMinutes} min` : "", s.hours.setting ? `Setting: ${s.hours.setting}` : ""].filter(Boolean).join("   ");
    if (details) p.text(details, MARGIN + 52, top + 14, 9);
    const column = (x: number, label: string, name: string, key: string, bytes: Uint8Array): void => {
      p.text(label, x, top + 34, 8.5, { bold: true });
      if (name) p.text(name, x, top + 47, 10);
      const size = pngSize(bytes);
      if (size) {
        const fitted = fitWithin(size, SIGNATURE_BOX);
        p.image(key, x, top + 62 + (SIGNATURE_BOX.height - fitted.height), fitted.width, fitted.height);
        used[key] = bytes;
      }
      p.rule(top + 62 + SIGNATURE_BOX.height + 2, x, x + SIGNATURE_BOX.width);
    };
    column(MARGIN, "Signed for the organization by", s.signerName, `${line.id}:signer`, o.images[line.id].signer);
    column(SECOND_COLUMN, "Interpreter", s.interpreterName, `${line.id}:interpreter`, o.images[line.id].interpreter);
    p.text(`Signed ${formatInTimeZone(new Date(s.signedAt), s.hours.timeZone, "MM/dd/yyyy h:mm a zzz")}`, MARGIN, top + 146, 9);
  });
  return used;
}
