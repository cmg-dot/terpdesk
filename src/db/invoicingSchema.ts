import { sql } from "drizzle-orm";
import { boolean, date, index, integer, pgTable, smallint, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { interpreters } from "@/db/schema";

/**
 * An interpreter's private payers and invoices (migrations/manual/0022_interpreter_invoicing.sql). Kept out of schema.ts on purpose, like
 * expenseSchema.ts: only the invoices pages and the personal-job lock read it, so a database without the migration is untouched by every
 * other page. Nothing here is shared with an agency. Money is whole US cents; the mileage rate is tenths of a cent per mile.
 */
export const interpreterInvoiceSettings = pgTable("interpreter_invoice_settings", {
  interpreterId: uuid("interpreter_id").primaryKey().references(() => interpreters.id, { onDelete: "cascade" }),
  businessName: varchar("business_name", { length: 100 }).notNull().default(""),
  address: varchar("address", { length: 300 }).notNull().default(""),
  contact: varchar("contact", { length: 150 }).notNull().default(""),
  paymentInstructions: varchar("payment_instructions", { length: 300 }).notNull().default(""),
  nextNumber: integer("next_number").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const paymentTermsValues = ["due_on_receipt", "net_15", "net_30", "net_45", "net_60"] as const;
export type PaymentTerms = (typeof paymentTermsValues)[number];

export const interpreterPayers = pgTable("interpreter_payers", {
  id: uuid("id").defaultRandom().primaryKey(),
  interpreterId: uuid("interpreter_id").notNull().references(() => interpreters.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  address: varchar("address", { length: 300 }).notNull().default(""),
  reference: varchar("reference", { length: 40 }).notNull().default(""),
  hourlyCents: integer("hourly_cents").notNull(),
  minimumMinutes: smallint("minimum_minutes").notNull().default(0),
  roundingMinutes: smallint("rounding_minutes").notNull().default(15),
  mileageRateTenths: integer("mileage_rate_tenths").notNull().default(0),
  terms: varchar("terms", { length: 20, enum: paymentTermsValues }).notNull().default("net_30"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  nameIdx: uniqueIndex("interpreter_payers_name_idx").on(t.interpreterId, sql`lower(${t.name})`).where(sql`${t.archivedAt} IS NULL`),
}));

export const invoiceStatusValues = ["draft", "sent", "paid", "void"] as const;
export type InvoiceStatus = (typeof invoiceStatusValues)[number];

export const interpreterInvoices = pgTable("interpreter_invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  interpreterId: uuid("interpreter_id").notNull().references(() => interpreters.id, { onDelete: "cascade" }),
  payerId: uuid("payer_id").notNull().references(() => interpreterPayers.id),
  status: varchar("status", { length: 10, enum: invoiceStatusValues }).notNull().default("draft"),
  number: integer("number"),
  invoiceDate: date("invoice_date", { mode: "string" }),
  dueDate: date("due_date", { mode: "string" }),
  paidOn: date("paid_on", { mode: "string" }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  serviceCents: integer("service_cents").notNull(),
  mileageCents: integer("mileage_cents").notNull(),
  totalCents: integer("total_cents").notNull(),
  // Frozen when sent; null while a draft (a check constraint in the SQL).
  payerName: varchar("payer_name", { length: 100 }),
  payerAddress: varchar("payer_address", { length: 300 }),
  payerReference: varchar("payer_reference", { length: 40 }),
  fromName: varchar("from_name", { length: 100 }),
  fromAddress: varchar("from_address", { length: 300 }),
  fromContact: varchar("from_contact", { length: 150 }),
  paymentInstructions: varchar("payment_instructions", { length: 300 }),
  rateHourlyCents: integer("rate_hourly_cents"),
  rateMinimumMinutes: smallint("rate_minimum_minutes"),
  rateRoundingMinutes: smallint("rate_rounding_minutes"),
  rateMileageTenths: integer("rate_mileage_tenths"),
  terms: varchar("terms", { length: 20, enum: paymentTermsValues }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  numberIdx: uniqueIndex("interpreter_invoices_number_idx").on(t.interpreterId, t.number).where(sql`${t.number} IS NOT NULL`),
  interpreterIdx: index("interpreter_invoices_interpreter_idx").on(t.interpreterId, t.createdAt),
}));

export const interpreterInvoiceLines = pgTable("interpreter_invoice_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id").notNull().references(() => interpreterInvoices.id, { onDelete: "cascade" }),
  personalJobId: uuid("personal_job_id").references(() => interpreterPersonalJobs.id, { onDelete: "set null" }),
  counts: boolean("counts").notNull().default(true),
  position: smallint("position").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  timeZone: text("time_zone").notNull(),
  setting: varchar("setting", { length: 40 }).notNull().default(""),
  workedMinutes: integer("worked_minutes").notNull(),
  billedMinutes: integer("billed_minutes").notNull(),
  serviceCents: integer("service_cents").notNull(),
  countedMilesTenths: integer("counted_miles_tenths").notNull().default(0),
  mileageCents: integer("mileage_cents").notNull().default(0),
  amountCents: integer("amount_cents").notNull(),
}, (t) => ({
  positionIdx: uniqueIndex("interpreter_invoice_lines_position_idx").on(t.invoiceId, t.position),
  jobIdx: uniqueIndex("interpreter_invoice_lines_job_idx").on(t.personalJobId).where(sql`${t.counts} AND ${t.personalJobId} IS NOT NULL`),
}));

export type SelectInvoiceSettings = typeof interpreterInvoiceSettings.$inferSelect;
export type SelectPayer = typeof interpreterPayers.$inferSelect;
export type SelectInvoice = typeof interpreterInvoices.$inferSelect;
export type SelectInvoiceLine = typeof interpreterInvoiceLines.$inferSelect;
