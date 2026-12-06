"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { interpreterInvoiceSettings } from "@/db/invoicingSchema";
import { writeAuditLog } from "@/lib/audit";
import { failureFor, guardInvoicing } from "@/lib/invoicing/guard";
import type { Failure } from "@/lib/invoicing/guard";
import { parseSettings } from "@/lib/validation/invoicing";
import type { SettingsValues } from "@/lib/validation/invoicing";

/** The interpreter's business details printed on their invoices. Interpreter Pro; nothing typed here reaches the audit log. */
export async function saveInvoiceSettings(input: Partial<SettingsValues>): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("saveSettings");
  if (!g.ok) return g.failure;
  const parsed = parseSettings(input);
  if (!parsed.ok) return { success: false, error: parsed.error, fieldErrors: parsed.fieldErrors };
  try {
    // The invoice counter is never part of what the browser sends: on a conflict only these four fields are replaced.
    await db
      .insert(interpreterInvoiceSettings)
      .values({ interpreterId: g.own.interpreterId, ...parsed.data })
      .onConflictDoUpdate({ target: interpreterInvoiceSettings.interpreterId, set: { ...parsed.data, updatedAt: new Date() } });
    await writeAuditLog({ userId: g.own.userId, userEmail: g.own.userEmail, action: "invoice_settings_saved", details: "" });
    revalidatePath("/my-work/invoices");
    return { success: true };
  } catch (err) {
    return failureFor("saveInvoiceSettings", err);
  }
}
