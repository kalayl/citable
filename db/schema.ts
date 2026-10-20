import {
  pgTable,
  text,
  timestamp,
  integer,
  bigint,
  jsonb,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";

/**
 * Drizzle schema for LLMScore on Vercel Postgres.
 *
 * - sessions: anonymous credit sessions (cookie-keyed)
 * - credits: credit balances per session
 * - pin_codes: email PIN codes (survive serverless cold starts)
 * - audit_cache: cached audit results (1h TTL)
 * - users/accounts/authSessions/verificationTokens: NextAuth adapter tables
 */

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  email: text("email"),
  provider: text("provider"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
});

export const credits = pgTable("credits", {
  sessionId: text("session_id").primaryKey(),
  email: text("email"),
  credits: integer("credits").default(0).notNull(),
  freeAuditsUsed: text("free_audits_used").array().default([]).notNull(),
  subscriptionStatus: text("subscription_status"),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  transactions: jsonb("transactions").default([]).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const pinCodes = pgTable("pin_codes", {
  email: text("email").primaryKey(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const auditCache = pgTable("audit_cache", {
  domain: text("domain").primaryKey(),
  result: jsonb("result").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const rateLimits = pgTable("rate_limits", {
  ip: text("ip").primaryKey(),
  count: integer("count").default(1).notNull(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
});

// ---------------------------------------------------------------------------
// Audit history snapshots + scheduled audits
// ---------------------------------------------------------------------------

export const auditSnapshots = pgTable(
  "audit_snapshots",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    domain: text("domain").notNull(),
    owner: text("owner"),
    overallScore: integer("overall_score").notNull(),
    categoryScores: jsonb("category_scores").notNull(),
    result: jsonb("result").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("audit_snapshots_domain_idx").on(t.domain),
    index("audit_snapshots_owner_domain").on(t.owner, t.domain, t.createdAt),
  ]
);

export const scheduledAudits = pgTable("scheduled_audits", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  domain: text("domain").notNull(),
  owner: text("owner"),
  email: text("email"),
  frequency: text("frequency").default("weekly").notNull(),
  lastAuditAt: timestamp("last_audit_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  active: integer("active").default(1).notNull(),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }).defaultNow().notNull(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  leaseToken: text("lease_token"),
  lastError: text("last_error"),
  alertOptIn: integer("alert_opt_in").default(0).notNull(),
});

// ---------------------------------------------------------------------------
// Visibility projects, runs, budgets, learning records
// ---------------------------------------------------------------------------

export const visibilityProjects = pgTable(
  "visibility_projects",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    owner: text("owner").notNull(),
    config: jsonb("config").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("visibility_projects_owner").on(t.owner)]
);

export const visibilityRuns = pgTable(
  "visibility_runs",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id").notNull().references(() => visibilityProjects.id, { onDelete: "cascade" }),
    owner: text("owner").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull(),
    result: jsonb("result"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("visibility_runs_owner_project").on(t.owner, t.projectId, t.createdAt)]
);

export const visibilityBudgets = pgTable("visibility_budgets", {
  id: text("id").primaryKey(),
  requests: integer("requests").default(0).notNull(),
  reservedMicros: integer("reserved_micros").default(0).notNull(),
});

export const learningRecords = pgTable(
  "learning_records",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    owner: text("owner").notNull(),
    projectId: text("project_id").notNull().references(() => visibilityProjects.id, { onDelete: "cascade" }),
    runId: text("run_id").notNull().references(() => visibilityRuns.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    data: jsonb("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("learning_records_owner").on(t.owner, t.projectId)]
);

// ---------------------------------------------------------------------------
// NextAuth (Auth.js) adapter tables
// ---------------------------------------------------------------------------

export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({ columns: [account.provider, account.providerAccountId] }),
  ]
);

export const authSessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })]
);

// Explicit opt-in immutable readiness reports; random tokens are revocable.
export const sharedReports = pgTable("shared_reports", {
  token: text("token").primaryKey(),
  owner: text("owner").notNull(),
  domain: text("domain").notNull(),
  report: jsonb("report").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
export const productEvents = pgTable("product_events", {
  id: text("id").primaryKey(), sessionId: text("session_id").notNull(), event: text("event").notNull(),
  attribution: jsonb("attribution").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Monitoring SQL migrations also install transaction functions and immutable triggers.
export const monitoringRuns = pgTable('monitoring_runs', { id:text('id').primaryKey(),projectId:text('project_id').notNull(),owner:text('owner').notNull(),idempotencyKey:text('idempotency_key').notNull(),status:text('status').notNull(),snapshot:jsonb('snapshot').notNull(),planned:integer('planned').notNull(),reservedMicros:bigint('reserved_micros',{mode:'number'}).notNull(),createdAt:timestamp('created_at',{withTimezone:true}).defaultNow().notNull() });
export const monitoringJobs = pgTable('monitoring_jobs', { id:text('id').primaryKey(),runId:text('run_id').notNull(),projectId:text('project_id').notNull(),owner:text('owner').notNull(),input:jsonb('input').notNull(),surface:text('surface').notNull(),status:text('status').notNull(),dueAt:timestamp('due_at',{withTimezone:true}).notNull(),deadlineAt:timestamp('deadline_at',{withTimezone:true}).notNull(),leaseToken:text('lease_token'),leaseUntil:timestamp('lease_until',{withTimezone:true}),snapshotId:text('snapshot_id'),request:jsonb('request'),polls:integer('polls').notNull(),lastError:text('last_error') });
export const monitoringEvidence = pgTable('monitoring_evidence',{jobId:text('job_id').primaryKey(),runId:text('run_id').notNull(),projectId:text('project_id').notNull(),owner:text('owner').notNull(),observation:jsonb('observation').notNull(),raw:text('raw').notNull(),rawSha256:text('raw_sha256').notNull(),parserVersion:text('parser_version').notNull(),createdAt:timestamp('created_at',{withTimezone:true}).defaultNow().notNull()});
