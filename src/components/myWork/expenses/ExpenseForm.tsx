"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { saveExpense } from "@/app/actions/expenses";
import { formatDay } from "@/components/profile/credentialFormat";
import { Field, inputClass } from "@/components/profile/formParts";
import { Dropdown } from "@/components/ui/Dropdown";
import { IconInput } from "@/components/ui/IconInput";
import type { PickerChangeEvent } from "@/components/ui/IconInput";
import { KIND_LABELS, relatedJobChoices } from "@/lib/expenses";
import type { ExpenseFormValues, ExpenseView, RelatedJob } from "@/lib/expenses";
import { CATEGORY_LABELS, DESCRIPTION_HINT, DESCRIPTION_MAX, EXPENSE_CATEGORIES, RELATED_JOB_DAYS, parseExpense } from "@/lib/validation/expense";
import type { ExpenseCategory, ExpenseField, ExpenseFieldErrors } from "@/lib/validation/expense";

interface ExpenseFormProps {
  initial: ExpenseFormValues;
  jobs: RelatedJob[];
  /** Set when editing a saved expense. */
  editingId?: string;
  onSaved: (expense: ExpenseView) => void;
  onCancel: () => void;
  idPrefix?: string;
  /** Inside an expense's card: no box of its own. */
  embedded?: boolean;
}

const CATEGORY_CHOICES = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }));

/** Add or edit an expense. The same check runs here (instant feedback) and in the server action (the one that counts). */
export function ExpenseForm({ initial, jobs, editingId, onSaved, onCancel, idPrefix = "ex", embedded = false }: ExpenseFormProps) {
  const p = idPrefix;
  const [values, setValues] = useState<ExpenseFormValues>(initial);
  const [errors, setErrors] = useState<ExpenseFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof ExpenseFormValues>(key: K, value: ExpenseFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const describe = (field: ExpenseField) => (errors[field] ? `${p}-${field}-error` : undefined);

  // The saved link stays on offer while its date is unchanged, even if that job has since moved.
  const kept = (day: string) => (day === initial.spentOn ? initial.link : "");
  const choices = relatedJobChoices(jobs, values.spentOn, kept(values.spentOn));
  const missing = kept(values.spentOn) && !choices.some((j) => j.key === initial.link) ? [{ value: initial.link, label: "Linked job (no longer listed)" }] : [];
  const jobChoices = [
    { value: "", label: "No related job" },
    ...missing,
    ...choices.map((j) => ({ value: j.key, label: `${formatDay(j.date)} · ${KIND_LABELS[j.kind]}: ${j.title}` })),
  ];
  // A new date drops a job that is no longer near it.
  const pickDate = (day: string) =>
    setValues((v) => {
      const still = v.link === kept(day) || relatedJobChoices(jobs, day).some((j) => j.key === v.link);
      return { ...v, spentOn: day, link: still ? v.link : "" };
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    const check = parseExpense(values);
    if (!check.ok) {
      setErrors(check.fieldErrors);
      setFormError(check.error);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const result = await saveExpense(editingId ? { ...values, id: editingId } : values);
      if (result.success) onSaved(result.expense);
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
    <form
      onSubmit={submit}
      noValidate
      data-expense-form=""
      aria-label={editingId ? "Edit expense" : "Add an expense"}
      className={embedded ? "space-y-5" : "space-y-5 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6"}
    >
      {embedded ? <h4 className="text-[15px] font-semibold text-[var(--ink)]">Edit expense</h4> : <h2 className="text-lg font-semibold text-[var(--ink)]">Add an expense</h2>}
      <div className="grid gap-4 md:grid-cols-2">
        <Field id={`${p}-spentOn`} label="Date paid" error={errors.spentOn}>
          <IconInput
            kind="date"
            id={`${p}-spentOn`}
            className={inputClass}
            value={values.spentOn}
            aria-invalid={Boolean(errors.spentOn)}
            aria-describedby={describe("spentOn")}
            onChange={(e: PickerChangeEvent) => pickDate(e.target.value)}
          />
        </Field>
        <Field id={`${p}-amount`} label="Amount (USD)" error={errors.amount}>
          <input id={`${p}-amount`} type="text" inputMode="decimal" maxLength={12} autoFocus={embedded} value={values.amount} onChange={(e) => set("amount", e.target.value)} aria-invalid={Boolean(errors.amount)} aria-describedby={describe("amount")} placeholder="For example 18.50" className={inputClass} />
        </Field>
        <Field id={`${p}-category`} label="Category" error={errors.category}>
          <Dropdown id={`${p}-category`} value={values.category} options={CATEGORY_CHOICES} invalid={Boolean(errors.category)} describedBy={describe("category")} onChange={(next) => set("category", next as ExpenseCategory)} />
        </Field>
        <Field id={`${p}-description`} label="Vendor or description" hint={`${DESCRIPTION_HINT}.`} error={errors.description}>
          <input id={`${p}-description`} type="text" maxLength={DESCRIPTION_MAX} value={values.description} onChange={(e) => set("description", e.target.value)} aria-invalid={Boolean(errors.description)} aria-describedby={describe("description")} placeholder="For example Downtown garage" className={inputClass} />
        </Field>
        <Field id={`${p}-link`} label="Related job (optional)" hint={`Your jobs within ${RELATED_JOB_DAYS} days of this date. A CSV shows only the job type and date.`} error={errors.link} className="md:col-span-2">
          <Dropdown id={`${p}-link`} value={values.link} options={jobChoices} invalid={Boolean(errors.link)} describedBy={describe("link")} onChange={(next) => set("link", next)} />
        </Field>
      </div>

      {formError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] font-medium text-red-800">
          {formError}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="min-h-11 flex-1 rounded-full bg-[var(--forest)] px-6 text-[14px] font-medium text-white transition-colors hover:opacity-90 disabled:opacity-50 sm:min-h-10 sm:flex-none">
          {saving ? "Saving..." : editingId ? "Save changes" : "Save expense"}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="min-h-11 flex-1 rounded-full border border-gray-200 bg-white px-6 text-[14px] font-medium text-gray-700 hover:bg-gray-50 sm:min-h-10 sm:flex-none">
          Cancel
        </button>
      </div>
    </form>
  );
}
