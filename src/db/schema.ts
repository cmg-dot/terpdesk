import { relations, sql } from 'drizzle-orm';
import { pgTable, text, timestamp, jsonb, uuid, boolean, pgEnum, integer, smallint, numeric, uniqueIndex, varchar, index, date, bigint } from 'drizzle-orm/pg-core';

export type HearingIdentity = 'deaf' | 'hard of hearing' | 'deafblind' | 'late_deafened' | 'other';
export type Program = 'General' | 'WA ODHH' | 'WA Apple Health';

export interface RequestData {
  brief: {
    hearingIdentity?: HearingIdentity;
  };
  intake: {
    program?: Program;
    odhhSrn?: string;
    odhhAccessCode?: string;
    providerOneNumber?: string;
    /** The prior-authorization number, typed in Staffing. AGENCY ONLY: interpreter views are built from an allowlist that excludes it. */
    priorAuthNumber?: string;
    /** The interpreter the state's form asks for by name ("Specific Interpreter Requested"): a preference, not a booking. */
    requestedInterpreter?: string;
    /** The state's form says the request needs pre-authorization. */
    preAuthorizationRequired?: boolean;
    /** The state marks the appointment "Crucial". */
    crucialAppointment?: boolean;
    /** "72 Hours": the state's booking period for the request. */
    bookingPeriod?: string;
    /** The form's "Public - Yes/No" and "Mixed Group - Yes/No" lines. Staff-only: never sent to interpreters. */
    isPublic?: boolean;
    isMixedGroup?: boolean;
    /** Section 5 / patient information, entered on the request forms. Staff-only: never sent to interpreters. */
    clientGender?: string;
    /** Staff marked this state job's booking as confirmed on the ODHH portal (a record of a manual step), and when. */
    odhhConfirmed?: boolean;
    odhhConfirmedAt?: string;
    /** The client's date of birth (yyyy-MM-dd), typed in Staffing for billing. STRICTLY AGENCY ONLY: interpreter views are built from an allowlist that excludes it, and it is never put in an email, a link or a log. */
    clientDob?: string;
    /** The billing modifier chosen in Staffing: "U3" (medical) or "U3 U9" (mental health). AGENCY ONLY, same as clientDob. */
    billingModifier?: "U3" | "U3 U9";
  };
  /**
   * Non-state jobs only: the facility contact must sign off the interpreter's hours (see lib/onsiteSignature.ts). Written when the
   * job is created; a job without it (created earlier) counts as off.
   */
  onsiteSignatureRequired?: boolean;
  [key: string]: any;
}

export const billingStatusEnum = pgEnum('billing_status', ['completed', 'cancelled_billable', 'cancelled_not_billable']);

export const requests = pgTable('requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  status: text('status').notNull().default('draft'),
  data: jsonb('data').$type<RequestData>().notNull().default({ brief: {}, intake: {} }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  canceledAt: timestamp('canceled_at'),
  cancelReason: text('cancel_reason'),
  clientRequestedCancellation: boolean('client_requested_cancellation').notNull().default(false),
  // State job (ODHH/HCA): hours are submitted in the state portal, so no TerpDesk timesheet emails.
  isStateJob: boolean('is_state_job').notNull().default(false),
  travelStartTime: timestamp('travel_start_time'),
  travelEndTime: timestamp('travel_end_time'),
  serviceCompleted: boolean('service_completed'),
  cancellationReason: text('cancellation_reason'),
  billingStatus: billingStatusEnum('billing_status'),
});

export type SelectRequest = typeof requests.$inferSelect;
export type InsertRequest = typeof requests.$inferInsert;

export const interpreters = pgTable('interpreters', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone'),
  // The login that owns this profile. NULL = shadow/external profile created by an agency, not yet claimed.
  // (Lazy reference: `users` is declared below.)
  userId: uuid('user_id').unique().references(() => users.id),
  // LEGACY: no longer written or read. Roster membership lives in agency_interpreters.
  rosterAgencyId: text('roster_agency_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userRoleValues = ['agency', 'interpreter'] as const;
export type UserRole = (typeof userRoleValues)[number];

// Legacy per-account status. Approval now happens per agency connection (see agencyInterpreters).
export const accountStatusValues = ['pending', 'approved', 'rejected'] as const;
export type AccountStatus = (typeof accountStatusValues)[number];

// Login accounts (NextAuth credentials). Passwords are stored only as bcrypt hashes.
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  role: varchar('role', { length: 20, enum: userRoleValues }).notNull(),
  // No longer a login gate: anyone may register and sign in. Kept so existing rows stay valid; always 'approved'.
  accountStatus: varchar('account_status', { length: 20, enum: accountStatusValues }).notNull().default('approved'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Per-login display preferences (Settings → Appearance). A table of its own, not columns on `users`, so every query that
// reads `users` is untouched and a deploy that runs before the SQL is applied cannot break sign-in.
export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  // One of "accent.mode" (src/lib/appearance.ts); validated on write, and anything unknown reads as the default.
  theme: varchar('theme', { length: 32 }).notNull().default('default'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Session revocation after a password reset or change (src/db/migrations/manual/0011_user_security.sql, read by
// src/lib/auth/sessionRevocation.ts). A sign-in token issued before `sessionsValidAfter` is refused, except the one session
// named in `keptSessionId` (the session that changed its own password). A table of its own so nothing that reads `users` changes.
export const userSecurity = pgTable('user_security', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  sessionsValidAfter: timestamp('sessions_valid_after', { withTimezone: true }).notNull(),
  keptSessionId: text('kept_session_id'),
});

// Two-step verification (TOTP authenticator app), opt-in per agency login. Created by hand with
// src/db/migrations/manual/0007_user_mfa.sql; a table of its own so nothing that reads `users` is affected.
export const userMfa = pgTable('user_mfa', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  method: text('method').notNull().default('totp'),
  // The shared secret, AES-256-GCM sealed by src/lib/mfa/secretCrypto.ts. Never plain text, never returned to a browser after enrolment.
  secretEnc: text('secret_enc').notNull(),
  // NULL while enrolment is started but unconfirmed: sign-in asks for a code only once this is set.
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  // The last accepted 30-second time step: a code works once.
  lastUsedStep: bigint('last_used_step', { mode: 'number' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Several authenticator devices per login (src/db/migrations/manual/0008_user_mfa_devices.sql). The single source of truth: two-step
// verification is on for a login if and only if it has a confirmed row here. `userMfa` above is the legacy one-per-login table, kept
// only so turning two-step off can clear it and so the backfill stays safe to re-run; sign-in and Settings no longer read it.
export const userMfaDevices = pgTable('user_mfa_devices', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  label: varchar('label', { length: 100 }).notNull().default('Primary authenticator'),
  method: text('method').notNull().default('totp'),
  // AES-256-GCM sealed by src/lib/mfa/secretCrypto.ts, bound to the user id. Never plain text, never returned to a browser.
  secretEnc: text('secret_enc').notNull(),
  // NULL while enrolment is started but unconfirmed: sign-in never asks for a code from an unconfirmed device.
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  // The last accepted 30-second step for THIS device (each device has its own secret): a code works once.
  lastUsedStep: bigint('last_used_step', { mode: 'number' }),
  // Set in the same UPDATE that claims the step. NULL = never used since it was added.
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  userIdx: index('user_mfa_devices_user_idx').on(t.userId),
  // At most one unfinished enrolment per login.
  onePending: uniqueIndex('user_mfa_devices_one_pending_idx').on(t.userId).where(sql`${t.confirmedAt} IS NULL`),
}));

// One-time recovery codes for a lost phone. Only the SHA-256 hash is kept (the codes are 80 random bits).
export const userRecoveryCodes = pgTable('user_recovery_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  userIdx: index('idx_user_recovery_codes_user_id').on(t.userId),
}));

// Security audit trail (logins, approvals, ...). `details` must never contain PHI.
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: varchar('user_id', { length: 255 }),
  userEmail: varchar('user_email', { length: 255 }),
  action: varchar('action', { length: 100 }).notNull(),
  details: text('details'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  // Serves the brute-force check: failed logins for one email within a time window.
  actionEmailCreatedIdx: index('audit_logs_action_email_created_idx').on(t.action, t.userEmail, t.createdAt),
}));

export type SelectAuditLog = typeof auditLogs.$inferSelect;

// In-app notifications (bell icon). `message` must never contain PHI: no client names or appointment details.
export const notificationTypeValues = ['system', 'job', 'agency'] as const;
export type NotificationType = (typeof notificationTypeValues)[number];

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  // The login that receives it.
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: varchar('title', { length: 200 }).notNull(),
  message: text('message').notNull(),
  type: varchar('type', { length: 20, enum: notificationTypeValues }).notNull().default('system'),
  // Optional in-app path to open when the notification is clicked.
  href: varchar('href', { length: 300 }),
  isRead: boolean('is_read').notNull().default(false),
  // What it is about ("booking_added", "booking_cancelled"): the interpreter's top banner shows these kinds (0012_phase23.sql).
  // NULL = an ordinary bell notice.
  kind: varchar('kind', { length: 40 }),
  // When it was closed on that banner; the bell still lists it.
  bannerDismissedAt: timestamp('banner_dismissed_at', { withTimezone: true }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  userReadCreatedIdx: index('notifications_user_read_created_idx').on(t.userId, t.isRead, t.createdAt),
}));

export const activityAudienceValues = ['agency', 'shared'] as const;
export type ActivityAudience = (typeof activityAudienceValues)[number];

/** One field change in an activity entry, e.g. { field: "Time", from: "9:00 AM", to: "10:00 AM" }. */
export interface ActivityChange {
  field: string;
  from: string;
  to: string;
}

/**
 * Timestamped history of a request ("Request created", "Time changed from X to Y").
 * 'agency' entries are staff-only. 'shared' entries are also shown to booked interpreters on their secure job page;
 * when `interpreterId` is set, a shared entry is shown only to that interpreter (e.g. their own booking).
 */
export const requestActivity = pgTable('request_activity', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id').notNull().references(() => requests.id, { onDelete: 'cascade' }),
  interpreterId: uuid('interpreter_id').references(() => interpreters.id, { onDelete: 'set null' }),
  audience: varchar('audience', { length: 10, enum: activityAudienceValues }).notNull().default('agency'),
  kind: varchar('kind', { length: 40 }).notNull(),
  message: text('message').notNull(),
  changes: jsonb('changes').$type<ActivityChange[]>(),
  actorLabel: varchar('actor_label', { length: 120 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  requestCreatedIdx: index('request_activity_request_created_idx').on(t.requestId, t.createdAt),
}));

export type SelectNotification = typeof notifications.$inferSelect;
export type InsertAuditLog = typeof auditLogs.$inferInsert;

// Which agencies an interpreter belongs to. One row per (agency, interpreter profile).
//  - 'approved': on the agency's roster (e.g. the agency added them as a shadow profile, or approved a request)
//  - 'pending' : the interpreter asked to join with a join code and the agency has not decided yet
export const connectionStatusValues = ['pending', 'approved', 'rejected', 'revoked'] as const;
export type ConnectionStatus = (typeof connectionStatusValues)[number];

// May the agency feature this interpreter's public profile on its website? The interpreter opts in ('pending'),
// the agency approves ('approved'). Unchecking, declining or removing returns it to 'not_shared'.
export const websitePermissionValues = ['not_shared', 'pending', 'approved'] as const;
export type WebsitePermissionStatus = (typeof websitePermissionValues)[number];

export const agencyInterpreters = pgTable('agency_interpreters', {
  id: uuid('id').defaultRandom().primaryKey(),
  agencyId: text('agency_id').notNull(),
  interpreterId: uuid('interpreter_id').notNull().references(() => interpreters.id),
  // The login that owns the profile. NULL while it is still a shadow profile nobody has claimed.
  userId: uuid('user_id').references(() => users.id),
  status: varchar('status', { length: 20, enum: connectionStatusValues }).notNull().default('pending'),
  // Roster toggle for approved rows: false = archived/deactivated (no dispatches; history and connection kept).
  isActive: boolean('is_active').notNull().default(true),
  // Also added at runtime by ensureAgencyInterpreterColumns (src/lib/agencyInterpreterColumns.ts).
  websitePermissionStatus: varchar('website_permission_status', { length: 20, enum: websitePermissionValues })
    .notNull()
    .default('not_shared'),
  // Agency switch for operational email (offers, confirmations, job updates, timesheet links). Off by default: a muted
  // interpreter still gets everything in the app. Enforced in src/lib/emailGate.ts. Also added at runtime (see above).
  emailNotificationsEnabled: boolean('email_notifications_enabled').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  agencyInterpreterIdx: uniqueIndex('agency_interpreters_agency_interpreter_idx').on(t.agencyId, t.interpreterId),
}));

export type SelectAgencyInterpreter = typeof agencyInterpreters.$inferSelect;

// One-time proof-of-email tokens (profile claiming). `token` holds the SHA-256 hash, never the raw value.
export const verificationTokens = pgTable('verification_tokens', {
  identifier: text('identifier').notNull(),
  token: text('token').notNull().unique(),
  expires: timestamp('expires').notNull(),
});

export type SelectUser = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export type SelectInterpreter = typeof interpreters.$inferSelect;
export type InsertInterpreter = typeof interpreters.$inferInsert;


export const offers = pgTable('offers', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id').notNull().references(() => requests.id),
  interpreterId: uuid('interpreter_id').notNull().references(() => interpreters.id),
  status: text('status').notNull().default('pending'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  // Given by the interpreter when accepting (0012_phase23.sql): "Do you need travel time?" and how much, and an optional
  // partial-availability note. NULL = not asked (accepted before Phase 23, or assigned by staff).
  travelRequested: boolean('travel_requested'),
  travelMinutes: integer('travel_minutes'),
  availabilityNote: varchar('availability_note', { length: 500 }),
  // When staff were shown the "Offer accepted" toast for this booking.
  agencyAcknowledgedAt: timestamp('agency_acknowledged_at', { withTimezone: true }),
});

export const timesheetStatusValues = ['pending', 'submitted', 'approved', 'rejected'] as const;
export type TimesheetStatus = (typeof timesheetStatusValues)[number];

export interface TimesheetTravelLeg {
  fromLabel: string;
  toLabel: string;
  miles: number;
  roundTrip: boolean;
  /** miles, doubled for a round trip; computed on the server (see lib/timesheetSchemas.ts). Absent on older records. */
  countedMiles?: number;
}

export const timesheets = pgTable('timesheets', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id').notNull().references(() => requests.id),
  interpreterId: uuid('interpreter_id').notNull().references(() => interpreters.id),
  // SHA-256 hex digest of the magic-link token. The raw token is never stored.
  tokenHash: text('token_hash').notNull(),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }).notNull(),
  actualStartTime: timestamp('actual_start_time', { withTimezone: true }),
  actualEndTime: timestamp('actual_end_time', { withTimezone: true }),
  breakMinutes: integer('break_minutes'),
  travelStartTime: timestamp('travel_start_time', { withTimezone: true }),
  travelEndTime: timestamp('travel_end_time', { withTimezone: true }),
  billableHours: numeric('billable_hours', { precision: 5, scale: 2 }),
  mileage: numeric('mileage', { precision: 7, scale: 1 }),
  // Agency-approved mileage; kept separate so the interpreter's submitted value is never overwritten.
  approvedMileage: numeric('approved_mileage', { precision: 7, scale: 1 }),
  notes: text('notes'),
  mileageNote: text('mileage_note'),
  // Why the agency approved a different mileage than the interpreter reported; required whenever the two differ.
  mileageAdjustmentReason: text('mileage_adjustment_reason'),
  // Itemised mileage legs as entered by the interpreter; `mileage` holds the server-computed total.
  travelLegs: jsonb('travel_legs').$type<TimesheetTravelLeg[]>(),
  // ODHH only: whether the service was completed (the "verification" question).
  serviceCompleted: boolean('service_completed'),
  cancellationReason: text('cancellation_reason'),
  serviceNote: text('service_note'),
  signatureDataUrl: text('signature_data_url'),
  status: text('status', { enum: timesheetStatusValues }).notNull().default('pending'),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  tokenHashIdx: uniqueIndex('timesheets_token_hash_idx').on(t.tokenHash),
}));

export type SelectTimesheet = typeof timesheets.$inferSelect;
export type InsertTimesheet = typeof timesheets.$inferInsert;

/**
 * One itemised mileage leg of an interpreter's submitted hours. A job is a `requests` row and the interpreter owns
 * their own legs on it, so (request, interpreter) identifies the set; `position` is the leg's order in that set.
 * Written by the submit actions in the same transaction as the hours, replacing the previous set on a resubmission.
 */
export const mileageLegs = pgTable('mileage_legs', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id').notNull().references(() => requests.id, { onDelete: 'cascade' }),
  interpreterId: uuid('interpreter_id').notNull().references(() => interpreters.id, { onDelete: 'cascade' }),
  position: integer('position').notNull(),
  fromLabel: text('from_label').notNull().default(''),
  toLabel: text('to_label').notNull().default(''),
  miles: numeric('miles', { precision: 7, scale: 1 }).notNull(),
  roundTrip: boolean('round_trip').notNull().default(false),
  // miles * 2 for a round trip, else miles; always computed on the server.
  countedMiles: numeric('counted_miles', { precision: 7, scale: 1 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  ownerPositionIdx: uniqueIndex('mileage_legs_owner_position_idx').on(t.requestId, t.interpreterId, t.position),
  interpreterIdx: index('mileage_legs_interpreter_idx').on(t.interpreterId),
}));

export type SelectMileageLeg = typeof mileageLegs.$inferSelect;

/**
 * Mail received at the agency's intake address (AWS SES -> SNS -> /api/webhooks/ses), shown in the in-app inbox.
 * Bodies can hold client details: never log them, and render `body_html` only sanitised or sandboxed.
 */
export const agencyInbox = pgTable('agency_inbox', {
  id: uuid('id').defaultRandom().primaryKey(),
  // The agency workspace that owns the mailbox (plain text, like agency_interpreters.agency_id).
  agencyId: text('agency_id').notNull(),
  senderEmail: text('sender_email').notNull(),
  senderName: text('sender_name'),
  subject: text('subject').notNull(),
  bodyText: text('body_text').notNull(),
  bodyHtml: text('body_html'),
  // The email's Message-ID header; unique so a forwarded or retried copy is ignored (insert with onConflictDoNothing).
  messageId: text('message_id').notNull().unique(),
  isRead: boolean('is_read').notNull().default(false),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
  // What the app decided about this email (migration 0009). All null for mail received before it, and for mail it did not recognise.
  kind: varchar('kind', { length: 32 }),
  srn: varchar('srn', { length: 20 }),
  outcome: varchar('outcome', { length: 32 }),
  processedAt: timestamp('processed_at', { withTimezone: true }),
  // The job it acted on. No foreign key: removing a job must never be blocked by a stored email.
  requestId: uuid('request_id'),
}, (t) => ({
  // Serves the inbox list: one agency's mail, newest first.
  agencyReceivedIdx: index('agency_inbox_agency_received_idx').on(t.agencyId, t.receivedAt),
}));

/**
 * One row per email that says something about a state request number (migration 0009), keyed by the email's Message-ID so a redelivery
 * changes nothing. The memory that lets a cancellation which arrives before its request form still apply when the form creates the job.
 * Agency-only: `senderEmail` is kept so a notice held for lack of a job can be judged by the same trust rule later.
 */
export const stateSrnEvents = pgTable('state_srn_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  srn: varchar('srn', { length: 20 }).notNull(),
  kind: varchar('kind', { length: 32 }).notNull(),
  // The state's own time when the notice states one ("Cancelled On ..."), else when the email was received.
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
  messageId: text('message_id').notNull(),
  senderEmail: text('sender_email'),
  authenticated: boolean('authenticated').notNull().default(false),
  outcome: varchar('outcome', { length: 32 }),
  requestId: uuid('request_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  messageIdx: uniqueIndex('state_srn_events_message_id_idx').on(t.messageId),
  srnIdx: index('state_srn_events_srn_idx').on(t.srn, t.occurredAt),
}));

export type SelectAgencyInbox = typeof agencyInbox.$inferSelect;
export type InsertAgencyInbox = typeof agencyInbox.$inferInsert;

export const requestsRelations = relations(requests, ({ many }) => ({
  mileageLegs: many(mileageLegs),
}));

export const mileageLegsRelations = relations(mileageLegs, ({ one }) => ({
  request: one(requests, { fields: [mileageLegs.requestId], references: [requests.id] }),
}));

export interface ClientContact {
  id: string;
  type: 'Requester contact' | 'Billing contact';
  name: string;
  role?: string;
  email: string;
  phone: string;
  isDefault: boolean;
  isArchived?: boolean;
}

export interface ClientLocation {
  id: string;
  name: string;
  streetAddress?: string;
  address?: string;
  roomOrSuite?: string;
  room?: string;
  parking?: string;
  entrance?: string;
  checkInInstructions?: string;
  instructions?: string;
  isDefault: boolean;
  isArchived?: boolean;
}

export interface ClientAuditLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

export interface ClientData {
  generalEmail?: string;
  generalPhone?: string;
  billingOrganization?: string;
  billingOrg?: string;
  billingAddress?: string;
  privateNotes?: string;
  contacts: ClientContact[];
  locations: ClientLocation[];
  auditLogs?: ClientAuditLog[];
  [key: string]: any;
}

export const clientTypeValues = ['organization', 'individual', 'state_agency', 'private_hospital'] as const;
export type ClientType = (typeof clientTypeValues)[number];

export const clients = pgTable('clients', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type', { enum: clientTypeValues }).notNull().default('organization'),
  archived: boolean('archived').notNull().default(false),
  data: jsonb('data').$type<ClientData>().notNull().default({ contacts: [], locations: [] }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type SelectClient = typeof clients.$inferSelect;
export type InsertClient = typeof clients.$inferInsert;

export const contactVisibilityValues = ['private', 'shared'] as const;
export type ContactVisibility = (typeof contactVisibilityValues)[number];

// One row per interpreter (the calendar's time zone plus the "My Profile" fields the interpreter edits).
// Keep in sync with the runtime DDL in ensureAvailabilityTables (src/lib/availability/ensureTables.ts).
export const interpreterProfiles = pgTable('interpreter_profiles', {
  id: text('id').primaryKey(),
  interpreterId: text('interpreter_id').notNull(),
  timeZone: text('time_zone').notNull().default('America/Los_Angeles'),
  preferredName: varchar('preferred_name', { length: 80 }),
  photoUrl: varchar('photo_url', { length: 500 }),
  shortBio: text('short_bio'),
  city: varchar('city', { length: 100 }),
  stateOrRegion: varchar('state_or_region', { length: 100 }),
  // One-line summary of service_areas ("Seattle, Tacoma"), kept in step by the profile form. The agency website profile
  // and its re-review check read this text, so anything that writes service_areas must write this too.
  serviceArea: varchar('service_area', { length: 200 }),
  // The areas an interpreter works in, one tag each. The single tag "Virtual Only" means no in-person areas.
  serviceAreas: text('service_areas').array().notNull().default(sql`'{}'::text[]`),
  // Calendar date (yyyy-MM-dd) their liability insurance expires; NULL = not recorded.
  liabilityInsuranceExpiration: date('liability_insurance_expiration', { mode: 'string' }),
  // Hourly rates (US dollars) an agency has set for this interpreter: State (standard), Non-state, and King County (the
  // state roster's second state rate); NULL = not set.
  // AGENCY-ONLY: never select these into anything an interpreter's browser receives (see td_availability_view).
  stateRate: numeric('state_rate', { precision: 8, scale: 2 }),
  nonStateRate: numeric('non_state_rate', { precision: 8, scale: 2 }),
  kingCountyRate: numeric('king_county_rate', { precision: 8, scale: 2 }),
  // Certifications and qualifications as the agency's master workbook lists them ("CDI; NIC Advanced"); NULL = not recorded.
  // AGENCY-ONLY, like the rates: never select it into anything an interpreter's browser receives.
  certification: text('certification'),
  takesInPerson: boolean('takes_in_person').notNull().default(true),
  takesVirtual: boolean('takes_virtual').notNull().default(true),
  workEmail: varchar('work_email', { length: 255 }),
  workPhone: varchar('work_phone', { length: 30 }),
  // Who may see the work email/phone: 'private' = only the interpreter, 'shared' = agencies they are connected to.
  contactVisibility: varchar('contact_visibility', { length: 10, enum: contactVisibilityValues }).notNull().default('private'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export type SelectInterpreterProfile = typeof interpreterProfiles.$inferSelect;
export type InsertInterpreterProfile = typeof interpreterProfiles.$inferInsert;

// Certifications, insurance, training... an interpreter lists on their profile. Dates are plain calendar dates.
// Keep in sync with the runtime DDL in ensureAvailabilityTables (src/lib/availability/ensureTables.ts).
export const credentialTypeValues = ['Certification', 'Qualification', 'Training', 'Insurance', 'Other'] as const;
export type CredentialType = (typeof credentialTypeValues)[number];

export const credentials = pgTable('credentials', {
  id: uuid('id').defaultRandom().primaryKey(),
  interpreterId: uuid('interpreter_id').notNull().references(() => interpreters.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 150 }).notNull(),
  type: varchar('type', { length: 20, enum: credentialTypeValues }).notNull(),
  issuedBy: varchar('issued_by', { length: 150 }),
  credentialNumber: varchar('credential_number', { length: 100 }),
  issueDate: date('issue_date', { mode: 'string' }),
  expirationDate: date('expiration_date', { mode: 'string' }),
  notes: text('notes'),
  // Soft delete: archived credentials are hidden from the profile and from agencies, but kept.
  isArchived: boolean('is_archived').notNull().default(false),
  // 'liability' / 'commercial_auto' for the two dedicated insurance sections (one active each, 0012_phase23.sql); NULL otherwise.
  insuranceKind: varchar('insurance_kind', { length: 30 }),
  // The policy limits as written ("$1,000,000 / $2,000,000").
  coverageLimits: varchar('coverage_limits', { length: 200 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  interpreterIdx: index('credentials_interpreter_idx').on(t.interpreterId),
}));

export type SelectCredential = typeof credentials.$inferSelect;
export type InsertCredential = typeof credentials.$inferInsert;

// Which agency may see which credential. A row exists only while it is shared; `include_files` adds its files.
export const credentialAgencyShares = pgTable('credential_agency_shares', {
  id: uuid('id').defaultRandom().primaryKey(),
  credentialId: uuid('credential_id').notNull().references(() => credentials.id, { onDelete: 'cascade' }),
  agencyId: text('agency_id').notNull(),
  includeFiles: boolean('include_files').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  credentialAgencyIdx: uniqueIndex('credential_agency_shares_credential_agency_idx').on(t.credentialId, t.agencyId),
}));

// Files in S3 (prep materials now; profile photos and credential documents later). The bucket is PRIVATE:
// `file_url` is the object's address for reference only, and every view goes through a short-lived signed link
// issued after an authorization check. `storage_key` is the S3 object key used for signing.
// Keep in sync with the runtime DDL in ensureAvailabilityTables (src/lib/availability/ensureTables.ts).
export const files = pgTable('files', {
  id: uuid('id').defaultRandom().primaryKey(),
  fileUrl: text('file_url').notNull(),
  storageKey: text('storage_key').notNull().unique(),
  fileName: varchar('file_name', { length: 255 }).notNull(),
  contentType: varchar('content_type', { length: 100 }).notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  uploadedByAgencyId: text('uploaded_by_agency_id'),
  uploadedByInterpreterId: uuid('uploaded_by_interpreter_id').references(() => interpreters.id, { onDelete: 'set null' }),
  linkedJobId: uuid('linked_job_id').references(() => requests.id, { onDelete: 'cascade' }),
  linkedCredentialId: uuid('linked_credential_id').references(() => credentials.id, { onDelete: 'cascade' }),
  // Prep materials: false = agency only; true = interpreters booked on the linked job can open it.
  sharedWithInterpreters: boolean('shared_with_interpreters').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  linkedJobIdx: index('files_linked_job_idx').on(t.linkedJobId),
}));

export type SelectFile = typeof files.$inferSelect;

export const availabilityRules = pgTable('availability_rules', {
  id: text('id').primaryKey(),
  interpreterId: text('interpreter_id').notNull(),
  weekday: smallint('weekday').notNull(),
  startMinute: integer('start_minute').notNull(),
  endMinute: integer('end_minute').notNull(),
});

export type SelectAvailabilityRule = typeof availabilityRules.$inferSelect;
export type InsertAvailabilityRule = typeof availabilityRules.$inferInsert;

export const availabilityExceptions = pgTable('availability_exceptions', {
  id: text('id').primaryKey(),
  interpreterId: text('interpreter_id').notNull(),
  onDate: text('on_date').notNull(),
  available: boolean('available').notNull().default(false),
  startMinute: integer('start_minute'),
  endMinute: integer('end_minute'),
});

export type SelectAvailabilityException = typeof availabilityExceptions.$inferSelect;
export type InsertAvailabilityException = typeof availabilityExceptions.$inferInsert;

export const busyBlocks = pgTable('busy_blocks', {
  id: text('id').primaryKey(),
  interpreterId: text('interpreter_id').notNull(),
  title: text('title'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  timeZone: text('time_zone'),
  revision: integer('revision').notNull().default(1),
});

export type SelectBusyBlock = typeof busyBlocks.$inferSelect;
export type InsertBusyBlock = typeof busyBlocks.$inferInsert;

export const availabilityShares = pgTable('availability_shares', {
  id: text('id').primaryKey(),
  agencyId: text('agency_id').notNull(),
  interpreterId: text('interpreter_id').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  // Separate permission: this agency may book the interpreter without an offer. Only valid while `enabled`.
  allowsAutoBook: boolean('allows_auto_book').notNull().default(false),
});

export type SelectAvailabilityShare = typeof availabilityShares.$inferSelect;
export type InsertAvailabilityShare = typeof availabilityShares.$inferInsert;


/**
 * Client conflict / do-not-assign list (migration 0026): an interpreter who must not be assigned to one client, keyed by the client's WA #
 * (ProviderOne, normalized). Warn-only in the app. The reason is a fixed code, never free text. AGENCY ONLY: never shown to interpreters,
 * never in an email, and the WA # is never written to a log (lib/clientBlocks.ts).
 */
export const clientInterpreterBlocks = pgTable('client_interpreter_blocks', {
  id: uuid('id').defaultRandom().primaryKey(),
  agencyId: text('agency_id').notNull(),
  providerOne: text('provider_one').notNull(),
  interpreterId: uuid('interpreter_id').notNull().references(() => interpreters.id, { onDelete: 'cascade' }),
  reason: text('reason'),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniqueBlock: uniqueIndex('client_interpreter_blocks_unique').on(t.agencyId, t.providerOne, t.interpreterId),
  clientIdx: index('client_interpreter_blocks_client_idx').on(t.agencyId, t.providerOne),
  interpreterIdx: index('client_interpreter_blocks_interpreter_idx').on(t.interpreterId),
}));
