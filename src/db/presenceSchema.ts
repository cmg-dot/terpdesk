import { pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "@/db/schema";

/**
 * When each login was last active (migrations/manual/0025_platform_admin.sql), for the platform panel's "Online now". Kept out of
 * schema.ts, like subscriptionSchema.ts: only the presence write (lib/auth/presence.ts) and the platform panel read it.
 */
export const userPresence = pgTable("user_presence", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
});
