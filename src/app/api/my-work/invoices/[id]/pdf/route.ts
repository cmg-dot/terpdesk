import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { UNAUTHORIZED, requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { isUuid } from "@/lib/invoicing/guard";
import { formatInvoiceNumber } from "@/lib/invoicing/math";
import { generateInvoicePdf } from "@/lib/invoicing/pdf";
import { missingSignoffImages } from "@/lib/invoicing/signoffPages";
import { readLineSignoffImages } from "@/lib/signoffs/store";
import { readInvoice } from "@/lib/invoicing/store";
import { isSent } from "@/lib/invoicing/types";
import { logError } from "@/lib/logError";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const notFound = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * GET /api/my-work/invoices/[id]/pdf: the signed-in interpreter's own sent, paid or void invoice as a PDF, drawn from its frozen rows.
 * The interpreter id comes from the session only. An unknown id, another interpreter's invoice, a draft (a draft has no number and no
 * frozen copy; it is previewed on screen) and a database without invoicing all get the same bare 404, so ids cannot be probed. It is
 * never cached, the file name carries only the invoice number, and the audit row carries the invoice id only. Not an Interpreter Pro
 * write, so a lapsed interpreter can still download their invoices.
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  let own;
  try {
    own = await requireInterpreter();
  } catch (err) {
    const signedOut = err instanceof Error && err.message === UNAUTHORIZED;
    return new NextResponse(null, { status: signedOut ? 401 : 403, headers: { "Cache-Control": "no-store" } });
  }
  if (!isUuid(params.id)) return notFound();
  try {
    const invoice = await readInvoice(own.interpreterId, params.id);
    if (!invoice || !isSent(invoice)) return notFound();
    const images = await readLineSignoffImages(own.interpreterId, invoice.id);
    // A sign-off that is on record but whose picture cannot be read: never a PDF with it silently missing.
    if (missingSignoffImages(invoice.lines, images).length > 0) return new NextResponse(null, { status: 502, headers: { "Cache-Control": "no-store" } });
    const body = Buffer.from(await generateInvoicePdf(invoice, images));
    await writeAuditLog({ userId: own.session.user.id, userEmail: own.session.user.email ?? null, action: "personal_invoice_downloaded", details: `invoiceId=${invoice.id}` });
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="invoice-${formatInvoiceNumber(invoice.frozen.number)}.pdf"`,
        "Content-Length": String(body.length),
        "Cache-Control": "private, no-store, max-age=0",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (err) {
    if (isMissingTable(err)) return notFound();
    logError("GET /api/my-work/invoices/[id]/pdf", err);
    return new NextResponse(null, { status: 500 });
  }
}
