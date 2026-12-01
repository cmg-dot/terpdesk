import { integer, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { interpreters } from "@/db/schema";

/**
 * An interpreter's open-times share links (migrations/manual/0020_availability_share_links.sql). Kept out of schema.ts on purpose, like
 * calendarFeedSchema.ts: only the share page and the Calendar page's card read it, so a database without the migration is untouched by
 * every other page. Only the SHA-256 of a link's secret is stored.
 */
export const availabilityShareLinks = pgTable("availability_share_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  interpreterId: uuid("interpreter_id").notNull().references(() => interpreters.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 60 }).notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }),
  windowCount: integer("window_count").notNull().default(0),
});
