import { index, pgTable, smallint, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { interpreterInvoiceLines } from "@/db/invoicingSchema";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { interpreters } from "@/db/schema";

/**
 * On-site sign-offs for personal jobs (migrations/manual/0023_personal_job_signoffs.sql). Kept out of schema.ts on purpose, like
 * invoicingSchema.ts: only My work, the invoices and the sign-off image route read it, so a database without the migration is untouched by
 * every other page. Rows are never updated (a database trigger refuses it). Signatures are PNGs as base64 text. Nothing here reaches an agency.
 */
export const interpreterJobSignoffs = pgTable("interpreter_job_signoffs", {
  id: uuid("id").defaultRandom().primaryKey(),
  interpreterId: uuid("interpreter_id").notNull().references(() => interpreters.id, { onDelete: "cascade" }),
  personalJobId: uuid("personal_job_id").notNull().unique().references(() => interpreterPersonalJobs.id, { onDelete: "cascade" }),
  signerName: varchar("signer_name", { length: 100 }).notNull(),
  signerPng: text("signer_png").notNull(),
  interpreterName: varchar("interpreter_name", { length: 100 }).notNull().default(""),
  interpreterPng: text("interpreter_png").notNull(),
  signedAt: timestamp("signed_at", { withTimezone: true }).defaultNow().notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  breakMinutes: smallint("break_minutes").notNull(),
  timeZone: text("time_zone").notNull(),
  setting: varchar("setting", { length: 40 }).notNull().default(""),
}, (t) => ({
  interpreterIdx: index("interpreter_job_signoffs_interpreter_idx").on(t.interpreterId),
}));

/** The copy frozen onto an invoice line when the invoice is sent. */
export const interpreterInvoiceLineSignoffs = pgTable("interpreter_invoice_line_signoffs", {
  lineId: uuid("line_id").primaryKey().references(() => interpreterInvoiceLines.id, { onDelete: "cascade" }),
  signerName: varchar("signer_name", { length: 100 }).notNull(),
  signerPng: text("signer_png").notNull(),
  interpreterName: varchar("interpreter_name", { length: 100 }).notNull().default(""),
  interpreterPng: text("interpreter_png").notNull(),
  signedAt: timestamp("signed_at", { withTimezone: true }).notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  breakMinutes: smallint("break_minutes").notNull(),
  timeZone: text("time_zone").notNull(),
  setting: varchar("setting", { length: 40 }).notNull().default(""),
});

export type SelectJobSignoff = typeof interpreterJobSignoffs.$inferSelect;
export type SelectLineSignoff = typeof interpreterInvoiceLineSignoffs.$inferSelect;
