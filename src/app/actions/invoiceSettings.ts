"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { NUMBERING_STARTED } from "@/lib/invoicing/copy";
import { failureFor, guardInvoicing } from "@/lib/invoicing/guard";
import type { Failure } from "@/lib/invoicing/guard";
import { saveSettings } from "@/lib/invoicing/writes";
import { parseSettings } from "@/lib/validation/invoicing";
import type { SettingsValues } from "@/lib/validation/invoicing";

/** Thrown inside the transaction so that a refused starting number saves nothing at all. */
class NumberingStarted extends Error {}

/**
 * The interpreter's business details printed on their invoices, and (only before their first invoice has a number) the number it starts
 * at. Interpreter Pro; nothing typed here reaches the audit log.
 */
export async function saveInvoiceSettings(input: Partial<SettingsValues>): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("saveSettings");
  if (!g.ok) return g.failure;
  const parsed = parseSettings(input);
  if (!parsed.ok) return { success: false, error: parsed.error, fieldErrors: parsed.fieldErrors };
  try {
    await db.transaction(async (tx) => {
      const saved = await saveSettings(tx, g.own.interpreterId, parsed.data);
      if (!saved.ok) throw new NumberingStarted();
    });
    await writeAuditLog({ userId: g.own.userId, userEmail: g.own.userEmail, action: "invoice_settings_saved", details: "" });
    revalidatePath("/my-work/invoices");
    return { success: true };
  } catch (err) {
    if (err instanceof NumberingStarted) return { success: false, error: NUMBERING_STARTED, fieldErrors: { startingNumber: NUMBERING_STARTED } };
    return failureFor("saveInvoiceSettings", err);
  }
}
