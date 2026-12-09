"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { savePayer } from "@/app/actions/invoicePayers";
import { Field, inputClass } from "@/components/profile/formParts";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { Dropdown } from "@/components/ui/Dropdown";
import { MINIMUM_OPTIONS, PAYMENT_TERMS, ROUNDING_OPTIONS, TERMS_LABELS } from "@/lib/invoicing/limits";
import { NAME_MAX, PAYER_HELPER, REFERENCE_MAX, parsePayer } from "@/lib/validation/invoicing";

export interface PayerFormValues {
  name: string;
  address: string;
  reference: string;
  hourlyRate: string;
  minimumMinutes: string;
  roundingMinutes: string;
  mileageRate: string;
  terms: string;
}
export const EMPTY_PAYER: PayerFormValues = { name: "", address: "", reference: "", hourlyRate: "", minimumMinutes: "0", roundingMinutes: "15", mileageRate: "", terms: "net_30" };

const MINIMUM_CHOICES = MINIMUM_OPTIONS.map((m) => ({ value: String(m), label: m === 0 ? "No minimum" : `${m} minutes` }));
const ROUNDING_CHOICES = ROUNDING_OPTIONS.map((r) => ({ value: String(r), label: r === 1 ? "No rounding (to the minute)" : `${r} minutes` }));
const TERMS_CHOICES = PAYMENT_TERMS.map((t) => ({ value: t, label: TERMS_LABELS[t] }));
const BUTTON = "inline-flex min-h-11 items-center justify-center rounded-full px-6 text-[14px] font-medium transition-colors disabled:opacity-50 sm:min-h-10";

interface Props {
  initial?: PayerFormValues;
  editingId?: string;
  /** Errors to show before anything is typed (the server's, or a test's). */
  initialErrors?: Record<string, string>;
  onSaved: (id: string) => void;
  onCancel: () => void;
  /** Inside a sheet: no card border or heading of its own (the sheet has them). */
  embedded?: boolean;
  /** Told whether anything differs from `initial`, so a sheet can refuse to close on a stray Escape. */
  onDirty?: (dirty: boolean) => void;
}

/** A payer and its rate card. The same check runs here (instant feedback) and in the server action (the one that counts). */
export function PayerForm({ initial = EMPTY_PAYER, editingId, initialErrors = {}, onSaved, onCancel, embedded = false, onDirty }: Props) {
  const locked = useProLocked();
  const [values, setValues] = useState<PayerFormValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>(initialErrors);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key: keyof PayerFormValues, value: string): void => setValues((v) => ({ ...v, [key]: value }));
  useEffect(() => {
    onDirty?.((Object.keys(initial) as (keyof PayerFormValues)[]).some((k) => values[k] !== initial[k]));
  }, [values, initial, onDirty]);
  const text = (key: keyof PayerFormValues) => ({ id: `payer-${key}`, value: values[key], disabled: locked, "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `payer-${key}-error` : undefined, onChange: (e: { target: { value: string } }) => set(key, e.target.value) });

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (saving || locked) return;
    setFormError("");
    const check = parsePayer(values);
    if (!check.ok) {
      setErrors(check.fieldErrors);
      setFormError(check.error);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const result = await savePayer(editingId ? { ...values, id: editingId } : values);
      if (result.success) onSaved(result.id);
      else {
        setErrors(result.fieldErrors ?? {});
        setFormError(result.error);
      }
    } catch {
      setFormError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate data-payer-form="" className={embedded ? "space-y-4" : "space-y-4 rounded-2xl border border-[var(--banner-edge)] bg-white p-4 sm:p-6"}>
      {!embedded && <h2 className="text-[18px] font-semibold text-[var(--ink)]">{editingId ? "Edit payer" : "Add a payer"}</h2>}
      <ProNotice what="invoices" />
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="payer-name" label="Organization name" hint={PAYER_HELPER} error={errors.name} className="md:col-span-2">
          <input type="text" maxLength={NAME_MAX} autoComplete="off" placeholder="Northwest Medical Interpreting Services" className={inputClass} {...text("name")} />
        </Field>
        <Field id="payer-address" label="Address (optional)" error={errors.address} className="md:col-span-2">
          <textarea rows={3} placeholder={"500 Union St, Suite 400\nSeattle, WA 98101"} className={inputClass} {...text("address")} />
        </Field>
        <Field id="payer-reference" label="Reference (optional)" hint="A vendor or purchase order number the payer asks for." error={errors.reference}>
          <input type="text" maxLength={REFERENCE_MAX} autoComplete="off" placeholder="Vendor #4821 or PO-2026-09" className={inputClass} {...text("reference")} />
        </Field>
        <Field id="payer-hourlyRate" label="Hourly rate" hint="Dollars per hour, like 95." error={errors.hourlyRate}>
          <input type="text" inputMode="decimal" placeholder="95.00" className={inputClass} {...text("hourlyRate")} />
        </Field>
        <Field id="payer-minimumMinutes" label="Minimum billable time" hint="Billed time is never less than this." error={errors.minimumMinutes}>
          <Dropdown id="payer-minimumMinutes" value={values.minimumMinutes} options={MINIMUM_CHOICES} disabled={locked} onChange={(v) => set("minimumMinutes", v)} />
        </Field>
        <Field id="payer-roundingMinutes" label="Round billed time up to" hint="After the minimum, billed time goes up to the next step." error={errors.roundingMinutes}>
          <Dropdown id="payer-roundingMinutes" value={values.roundingMinutes} options={ROUNDING_CHOICES} disabled={locked} onChange={(v) => set("roundingMinutes", v)} />
        </Field>
        <Field id="payer-mileageRate" label="Mileage rate (dollars per mile)" hint="Leave blank to bill no mileage. Up to three decimals, like 0.725." error={errors.mileageRate}>
          <input type="text" inputMode="decimal" placeholder="0.725" className={inputClass} {...text("mileageRate")} />
        </Field>
        <Field id="payer-terms" label="Payment terms" error={errors.terms}>
          <Dropdown id="payer-terms" value={values.terms} options={TERMS_CHOICES} disabled={locked} onChange={(v) => set("terms", v)} />
        </Field>
      </div>
      {formError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{formError}</p>}
      {!locked && (
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={saving} className={`${BUTTON} bg-[var(--forest)] text-white hover:opacity-90`}>{saving ? "Saving..." : "Save payer"}</button>
          <button type="button" onClick={onCancel} className={`${BUTTON} border border-[var(--banner-edge)] bg-white text-[var(--ink)] hover:bg-[var(--surface)]`}>Cancel</button>
        </div>
      )}
    </form>
  );
}
