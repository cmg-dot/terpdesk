import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { interpreters } from "@/db/schema";

/**
 * Interpreter Pro subscriptions (migrations/manual/0021_interpreter_subscriptions.sql). Kept out of schema.ts on purpose, like
 * availabilityShareSchema.ts: only the subscription code reads it, so a database without the migration is untouched by every other page.
 * The free trial is Stripe's own (status "trialing"); a row whose status is past "none" means the trial has been used.
 */
export const interpreterSubscriptions = pgTable("interpreter_subscriptions", {
  interpreterId: uuid("interpreter_id").primaryKey().references(() => interpreters.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  stripeStatus: text("stripe_status").notNull().default("none"),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  pastDueSince: timestamp("past_due_since", { withTimezone: true }),
  stripeEventAt: timestamp("stripe_event_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type SelectInterpreterSubscription = typeof interpreterSubscriptions.$inferSelect;

/** Stripe event ids already applied (idempotency ledger). */
export const stripeEvents = pgTable("stripe_events", {
  eventId: text("event_id").primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  // 0025_platform_admin.sql. Written only by a best-effort UPDATE after the event is applied (lib/subscription/webhook.ts noteEventType),
  // never by the claiming INSERT, so a database without the column still takes webhooks.
  eventType: text("event_type"),
});
