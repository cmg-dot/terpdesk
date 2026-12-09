"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { saveInvoiceSettings } from "@/app/actions/invoiceSettings";
import { Field, inputClass } from "@/components/profile/formParts";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { formatInvoiceNumber } from "@/lib/invoicing/math";
import { parseSettings } from "@/lib/validation/invoicing";
import type { SettingsValues } from "@/lib/validation/invoicing";

interface Props {
  initial: SettingsValues;
  /** The number the next sent invoice will take. */
  nextNumber: number;
  /** Some invoice already has a number: the starting number is fixed. */
  numberingStarted: boolean;
  onSaved: () => void;
}

/** Who the invoices are from, and how to pay. Printed on every invoice. The business name and address are needed before an invoice can be sent. */
export function BusinessDetailsForm({ initial, nextNumber, numberingStarted, onSaved }: Props) {
  const locked = useProLocked();
  const [values, setValues] = useState<SettingsValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [start, setStart] = useState(String(nextNumber));
  const bind = (key: Exclude<keyof SettingsValues, "startingNumber">) => ({ id: `biz-${key}`, value: values[key], disabled: locked, "aria-invalid": Boolean(errors[key]), onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })) });

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (saving || locked) return;
    setMessage(null);
    // Sent only when changed, so a tab opened before the first invoice went out can still save an address.
    const input = !numberingStarted && start !== String(nextNumber) ? { ...values, startingNumber: start } : values;
    const check = parseSettings(input);
    if (!check.ok) {
      setErrors(check.fieldErrors);
      setMessage({ ok: false, text: check.error });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const result = await saveInvoiceSettings(input);
      if (result.success) {
        setMessage({ ok: true, text: "Saved." });
        onSaved();
      } else {
        setErrors(result.fieldErrors ?? {});
        setMessage({ ok: false, text: result.error });
      }
    } catch {
      setMessage({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate data-business-details="" className="space-y-4 rounded-2xl border border-[var(--banner-edge)] bg-white p-4 sm:p-6">
      <h2 className="text-[18px] font-semibold text-[var(--ink)]">Business details</h2>
      <p className="text-[13px] text-[var(--sage)]">Printed on every invoice you send. No client names. The business name and address are needed before you can send an invoice.</p>
      <ProNotice what="invoices" />
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="biz-businessName" label="Business name" error={errors.businessName}>
          <input type="text" autoComplete="organization" placeholder="Alex Rivera Interpreting LLC" className={inputClass} {...bind("businessName")} />
        </Field>
        <Field id="biz-contact" label="Contact (email or phone)" error={errors.contact}>
          <input type="text" autoComplete="off" placeholder="billing@riverainterpreting.com or (206) 555-0148" className={inputClass} {...bind("contact")} />
        </Field>
        <Field id="biz-address" label="Address" hint="Up to 5 lines." error={errors.address} className="md:col-span-2">
          <textarea rows={3} placeholder={"1420 Fifth Ave, Suite 2200\nSeattle, WA 98101"} className={inputClass} {...bind("address")} />
        </Field>
        <Field id="biz-paymentInstructions" label="Payment instructions (optional)" hint="How the payer should pay you, like a check payee or a Zelle address." error={errors.paymentInstructions} className="md:col-span-2">
          <textarea rows={3} placeholder="Make checks payable to Alex Rivera Interpreting LLC, or Zelle to billing@riverainterpreting.com" className={inputClass} {...bind("paymentInstructions")} />
        </Field>
        {!numberingStarted && (
          <Field id="biz-startingNumber" label="Starting invoice number" hint="Your first invoice uses this number. You can change it until you send one." error={errors.startingNumber}>
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="text-[14px] font-medium text-[var(--sage)]">INV-</span>
              <input id="biz-startingNumber" type="text" inputMode="numeric" autoComplete="off" value={start} disabled={locked} aria-invalid={Boolean(errors.startingNumber)} onChange={(e) => setStart(e.target.value)} className={inputClass} />
            </div>
          </Field>
        )}
      </div>
      {numberingStarted && <p className="text-[13px] text-[var(--sage)]">Next invoice number: {formatInvoiceNumber(nextNumber)}. It can&apos;t be changed after your first invoice is sent.</p>}
      {message && <p role={message.ok ? "status" : "alert"} className={`rounded-xl px-4 py-2 text-[13px] ${message.ok ? "bg-emerald-50 text-emerald-800" : "border border-red-200 bg-red-50 text-red-800"}`}>{message.text}</p>}
      {!locked && <button type="submit" disabled={saving} className="inline-flex min-h-11 items-center rounded-full bg-[var(--forest)] px-6 text-[14px] font-medium text-white hover:opacity-90 disabled:opacity-50 sm:min-h-10">{saving ? "Saving..." : "Save business details"}</button>}
    </form>
  );
}
