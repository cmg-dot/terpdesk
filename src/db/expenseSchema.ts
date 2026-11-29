import { date, index, integer, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { interpreters, requests } from "@/db/schema";

/**
 * An interpreter's private expense records (migrations/manual/0018_expenses.sql). Kept out of schema.ts on purpose, like ceuSchema.ts: only
 * the Expenses tab of /my-work reads it, so a database without the migration is untouched by every other page.
 */
export const interpreterExpenses = pgTable("interpreter_expenses", {
  id: uuid("id").defaultRandom().primaryKey(),
  interpreterId: uuid("interpreter_id").notNull().references(() => interpreters.id, { onDelete: "cascade" }),
  spentOn: date("spent_on", { mode: "string" }).notNull(),
  category: varchar("category", { length: 20, enum: ["parking_tolls", "ceu_training", "equipment", "dues_insurance", "other"] }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  description: varchar("description", { length: 80 }).notNull(),
  // At most one of the two (a check constraint in the SQL).
  personalJobId: uuid("personal_job_id").references(() => interpreterPersonalJobs.id, { onDelete: "set null" }),
  requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  interpreterSpentIdx: index("interpreter_expenses_interpreter_spent_idx").on(t.interpreterId, t.spentOn),
}));

export type SelectExpense = typeof interpreterExpenses.$inferSelect;
