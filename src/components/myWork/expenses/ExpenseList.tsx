"use client";

import { forwardRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AnimatedListItem } from "@/components/features/hours-review/AnimatedListItem";
import { ExpenseCard } from "@/components/myWork/expenses/ExpenseCard";
import { useHoursMotion } from "@/hooks/useHoursMotion";
import type { ExpenseView, RelatedJob } from "@/lib/expenses";

interface Props {
  /** The expenses on the page being shown. */
  expenses: ExpenseView[];
  jobs: RelatedJob[];
  page: number;
  editingId: string | null;
  onEdit: (expense: ExpenseView) => void;
  onSaved: (expense: ExpenseView) => void;
  onCancelEdit: () => void;
  onDelete: (expense: ExpenseView) => Promise<string | null>;
}

/** One page of cards, animated like the Jobs list: a new page fades in whole, a card a filter drops (or a delete removes) folds away. */
export const ExpenseList = forwardRef<HTMLDivElement, Props>(function ExpenseList({ expenses, jobs, page, editingId, onEdit, onSaved, onCancelEdit, onDelete }, ref) {
  const { reduce, transition } = useHoursMotion();
  return (
    <div ref={ref} className="scroll-mt-4">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={page}
          role="list"
          aria-label="Expenses"
          className="-mb-3 flex flex-col"
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0, transition: transition(0.18) }}
          exit={{ opacity: 0, y: reduce ? 0 : -8, transition: transition(0.12) }}
        >
          <AnimatePresence initial={false}>
            {expenses.map((expense, index) => (
              <AnimatedListItem key={expense.id} index={index}>
                <ExpenseCard expense={expense} jobs={jobs} editing={editingId === expense.id} onEdit={onEdit} onSaved={onSaved} onCancelEdit={onCancelEdit} onDelete={onDelete} />
              </AnimatedListItem>
            ))}
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>
    </div>
  );
});
