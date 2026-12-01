import { sql } from "drizzle-orm";
import { char, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { users } from "@/db/schema";

/**
 * Verified sign-up and agency join codes (migrations/manual/0019_signup.sql). Kept out of schema.ts on purpose, like the other slice
 * schemas: only sign-up and joining read them, so a database without the migration is untouched by every other page.
 */
export const interpreterSignups = pgTable("interpreter_signups", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  // Null (with expiresAt) for a request that gets no link, kept only so it counts toward the limits.
  tokenHash: char("token_hash", { length: 64 }).unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  ipHash: char("ip_hash", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  emailCreatedIdx: index("interpreter_signups_email_created_idx").on(t.email, t.createdAt),
  ipCreatedIdx: index("interpreter_signups_ip_created_idx").on(t.ipHash, t.createdAt),
}));

export const agencyJoinCodes = pgTable("agency_join_codes", {
  id: uuid("id").defaultRandom().primaryKey(),
  agencyId: text("agency_id").notNull(),
  codeHash: char("code_hash", { length: 64 }).notNull().unique(),
  codeHint: char("code_hint", { length: 4 }).notNull(),
  createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (t) => ({
  activeIdx: uniqueIndex("agency_join_codes_active_idx").on(t.agencyId).where(sql`${t.revokedAt} IS NULL`),
}));

export const userTermsAcceptances = pgTable("user_terms_acceptances", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  termsVersion: varchar("terms_version", { length: 40 }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.termsVersion] }),
}));
