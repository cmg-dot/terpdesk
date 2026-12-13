import { char, index, pgTable, primaryKey, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { interpreters } from "@/db/schema";

/**
 * The six-monthly confidentiality agreement (migrations/manual/0024_confidentiality_forms.sql). Kept out of schema.ts, like signoffSchema.ts:
 * only the agreement's own pages, the roster badge and the reminder cron read it, so a database without the migration is untouched elsewhere.
 * Versions and signatures are never updated or deleted (a database trigger refuses both).
 */
export const confidentialityFormVersions = pgTable("confidentiality_form_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: text("agency_id").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  body: text("body").notNull(),
  textSha256: char("text_sha256", { length: 64 }).notNull(),
  effect: varchar("effect", { length: 12, enum: ["next_cycle", "immediate"] }).notNull(),
  effectivePeriod: char("effective_period", { length: 7 }).notNull(),
  // A plain id, not a foreign key (0024): deleting a staff login must never need to change a locked version.
  publishedBy: uuid("published_by"),
  publishedByName: varchar("published_by_name", { length: 200 }).notNull().default(""),
  publishedAt: timestamp("published_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  agencyIdx: index("confidentiality_form_versions_agency_idx").on(t.agencyId, t.publishedAt),
}));

export const confidentialityFormSignatures = pgTable("confidentiality_form_signatures", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: text("agency_id").notNull(),
  interpreterId: uuid("interpreter_id").notNull().references(() => interpreters.id),
  formVersionId: uuid("form_version_id").notNull().references(() => confidentialityFormVersions.id),
  periodKey: char("period_key", { length: 7 }).notNull(),
  textSha256: char("text_sha256", { length: 64 }).notNull(),
  typedName: varchar("typed_name", { length: 120 }).notNull(),
  agreedAt: timestamp("agreed_at", { withTimezone: true }).defaultNow().notNull(),
  ipAddress: varchar("ip_address", { length: 64 }).notNull().default(""),
  userAgent: varchar("user_agent", { length: 400 }).notNull().default(""),
}, (t) => ({
  once: unique().on(t.interpreterId, t.periodKey, t.formVersionId),
  periodIdx: index("confidentiality_form_signatures_period_idx").on(t.agencyId, t.periodKey),
}));

export const confidentialityReminders = pgTable("confidentiality_reminders", {
  interpreterId: uuid("interpreter_id").notNull().references(() => interpreters.id, { onDelete: "cascade" }),
  periodKey: char("period_key", { length: 7 }).notNull(),
  formVersionId: uuid("form_version_id").notNull().references(() => confidentialityFormVersions.id),
  sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.interpreterId, t.periodKey, t.formVersionId] }),
}));
