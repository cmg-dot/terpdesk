"use client";

import { AnimatePresence } from "framer-motion";
import { Link2 } from "lucide-react";
import { ExpenseForm } from "@/components/myWork/expenses/ExpenseForm";
import { Reveal } from "@/components/myWork/Reveal";
import { CardActions } from "@/components/profile/ceu/CardActions";
import { formatDay } from "@/components/profile/credentialFormat";
import { formatCents } from "@/lib/billing/money";
import { KIND_LABELS, expenseFormValues } from "@/lib/expenses";
import type { ExpenseView, RelatedJob } from "@/lib/expenses";
import { CATEGORY_LABELS } from "@/lib/validation/expense";

interface ExpenseCardProps {
  expense: ExpenseView;
  jobs: RelatedJob[];
  /** True while this card shows its edit form (it opens inside the card, so the list is never left). */
  editing?: boolean;
  onEdit: (expense: ExpenseView) => void;
  onSaved: (expense: ExpenseView) => void;
  onCancelEdit: () => void;
  onDelete: (expense: ExpenseView) => Promise<string | null>;
}

const CHIP = "inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--banner-edge)] bg-[var(--canvas)] px-2.5 py-0.5 text-[12px] text-[var(--sage)]";

/** One expense in the style of a My work card: what it was, the amount, and the chips (date, category, related job). */
export function ExpenseCard({ expense, jobs, editing = false, onEdit, onSaved, onCancelEdit, onDelete }: ExpenseCardProps) {
  const job = expense.link ? jobs.find((j) => j.key === expense.link) : undefined;
  return (
    <div
      data-expense={expense.id}
      data-editing={editing ? "true" : "false"}
      role="listitem"
      className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4 transition-[box-shadow,transform] duration-200 hover:-translate-y-px hover:shadow-[0_10px_28px_-14px_rgb(var(--forest-rgb)_/_0.45)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3 sm:justify-start">
            <h3 className="min-w-0 break-words text-[16px] font-semibold text-[var(--ink)]" data-description="">{expense.description}</h3>
            <span className="shrink-0 rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[13px] font-semibold tabular-nums text-[var(--tint-ink)]" data-amount="">{formatCents(expense.amountCents)}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className={CHIP}>{formatDay(expense.spentOn)}</span>
            <span className={CHIP}>{CATEGORY_LABELS[expense.category]}</span>
            {expense.link && (
              <span className={CHIP} data-related="">
                <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{job ? `${KIND_LABELS[job.kind]}, ${formatDay(job.date)}: ${job.title}` : "Linked job"}</span>
              </span>
            )}
          </div>
        </div>
        {!editing && <CardActions question="Delete this expense?" onEdit={() => onEdit(expense)} onDelete={() => onDelete(expense)} />}
      </div>
      <AnimatePresence initial={false}>
        {editing && (
          <Reveal key="edit">
            <div className="mt-4 border-t border-[var(--banner-edge)] pt-4">
              <ExpenseForm embedded idPrefix={`ex-edit-${expense.id}`} editingId={expense.id} initial={expenseFormValues(expense)} jobs={jobs} onSaved={onSaved} onCancel={onCancelEdit} />
            </div>
          </Reveal>
        )}
      </AnimatePresence>
    </div>
  );
}
