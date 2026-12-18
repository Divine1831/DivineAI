import {
  pgTable,
  uuid,
  text,
  varchar,
  boolean,
  integer,
  jsonb,
  numeric,
  timestamp,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";

/**
 * DIVINE AI — database schema (Drizzle / PostgreSQL).
 *
 * The same structure is mirrored in `supabase/migrations/0001_init.sql`, which
 * additionally enables Row Level Security policies for Supabase deployments.
 * Every user-owned row carries `userId` so server-side authorization (and RLS
 * on Supabase) can enforce strict per-user isolation.
 */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 320 }).notNull(),
    passwordHash: text("password_hash"),
    name: varchar("name", { length: 120 }),
    role: varchar("role", { length: 24 }).notNull().default("user"),
    emailVerified: boolean("email_verified").notNull().default(false),
    verificationToken: text("verification_token"),
    verificationExpires: timestamp("verification_expires", { withTimezone: true }),
    resetToken: text("reset_token"),
    resetExpires: timestamp("reset_expires", { withTimezone: true }),
    status: varchar("status", { length: 24 }).notNull().default("active"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_key").on(table.email)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_key").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
    index("sessions_expires_at_idx").on(table.expiresAt),
  ],
);

/** Supabase-compatible `profiles` table: one row per user, created on signup. */
export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  displayName: varchar("display_name", { length: 120 }),
  avatarUrl: text("avatar_url"),
  bio: text("bio"),
  occupation: varchar("occupation", { length: 120 }),
  plan: varchar("plan", { length: 24 }).notNull().default("free"),
  memoryEnabled: boolean("memory_enabled").notNull().default(true),
  theme: varchar("theme", { length: 12 }).notNull().default("dark"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  defaultMode: varchar("default_mode", { length: 32 }).notNull().default("fast"),
  defaultPersona: varchar("default_persona", { length: 48 }).notNull().default("assistant"),
  preferredModelId: varchar("preferred_model_id", { length: 120 }),
  temperature: numeric("temperature").notNull().default("0.7"),
  streamResponses: boolean("stream_responses").notNull().default(true),
  voiceEnabled: boolean("voice_enabled").notNull().default(false),
  voiceName: varchar("voice_name", { length: 120 }),
  speechRate: numeric("speech_rate").notNull().default("1"),
  autoTitle: boolean("auto_title").notNull().default(true),
  dataRetentionDays: integer("data_retention_days").notNull().default(365),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    instructions: text("instructions"),
    color: varchar("color", { length: 24 }).notNull().default("#6366F1"),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("projects_user_id_idx").on(table.userId, table.archived)],
);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    title: varchar("title", { length: 200 }).notNull().default("New conversation"),
    mode: varchar("mode", { length: 32 }).notNull().default("fast"),
    persona: varchar("persona", { length: 48 }).notNull().default("assistant"),
    modelId: varchar("model_id", { length: 120 }),
    pinned: boolean("pinned").notNull().default(false),
    archived: boolean("archived").notNull().default(false),
    messageCount: integer("message_count").notNull().default(0),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("conversations_user_updated_idx").on(table.userId, table.updatedAt),
    index("conversations_user_project_idx").on(table.userId, table.projectId),
    index("conversations_title_idx").on(table.userId, table.pinned),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 16 }).notNull(),
    content: text("content").notNull().default(""),
    parentId: uuid("parent_id"),
    mode: varchar("mode", { length: 32 }),
    persona: varchar("persona", { length: 48 }),
    modelId: varchar("model_id", { length: 120 }),
    provider: varchar("provider", { length: 32 }),
    status: varchar("status", { length: 16 }).notNull().default("complete"),
    error: text("error"),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    citations: jsonb("citations"),
    attachments: jsonb("attachments"),
    feedback: varchar("feedback", { length: 8 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("messages_conversation_created_idx").on(table.conversationId, table.createdAt),
    index("messages_user_id_idx").on(table.userId),
  ],
);

export const memories = pgTable(
  "memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: varchar("category", { length: 48 }).notNull().default("preference"),
    title: varchar("title", { length: 200 }).notNull(),
    content: text("content").notNull(),
    source: varchar("source", { length: 16 }).notNull().default("user"),
    enabled: boolean("enabled").notNull().default(true),
    useCount: integer("use_count").notNull().default(0),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("memories_user_category_idx").on(table.userId, table.category),
    uniqueIndex("memories_user_title_key").on(table.userId, table.title),
  ],
);

export const projectFiles = pgTable(
  "project_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
    name: varchar("name", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 160 }).notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    checksum: varchar("checksum", { length: 64 }),
    storagePath: text("storage_path"),
    kind: varchar("kind", { length: 24 }).notNull().default("document"),
    status: varchar("status", { length: 24 }).notNull().default("ready"),
    textContent: text("text_content"),
    textLength: integer("text_length").notNull().default(0),
    meta: jsonb("meta"),
    extractionError: text("extraction_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("project_files_user_idx").on(table.userId, table.createdAt),
    index("project_files_project_idx").on(table.projectId),
  ],
);

export const usageEvents = pgTable(
  "usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 32 }).notNull(),
    provider: varchar("provider", { length: 32 }),
    modelId: varchar("model_id", { length: 120 }),
    conversationId: uuid("conversation_id"),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    estimatedCostUsd: numeric("estimated_cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    status: varchar("status", { length: 24 }).notNull().default("ok"),
    durationMs: integer("duration_ms"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("usage_events_user_created_idx").on(table.userId, table.createdAt),
    index("usage_events_kind_idx").on(table.kind, table.createdAt),
  ],
);

export const feedback = pgTable(
  "feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id"),
    rating: varchar("rating", { length: 8 }).notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("feedback_user_idx").on(table.userId, table.createdAt)],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plan: varchar("plan", { length: 24 }).notNull().default("free"),
    status: varchar("status", { length: 24 }).notNull().default("active"),
    provider: varchar("provider", { length: 24 }).notNull().default("none"),
    providerReference: varchar("provider_reference", { length: 160 }),
    amount: integer("amount"),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("subscriptions_user_idx").on(table.userId),
    uniqueIndex("subscriptions_provider_ref_key").on(table.provider, table.providerReference),
  ],
);

export const generatedImages = pgTable(
  "generated_images",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id"),
    prompt: text("prompt").notNull(),
    revisedPrompt: text("revised_prompt"),
    provider: varchar("provider", { length: 32 }).notNull(),
    modelId: varchar("model_id", { length: 120 }).notNull(),
    size: varchar("size", { length: 24 }),
    mimeType: varchar("mime_type", { length: 64 }).notNull().default("image/png"),
    storagePath: text("storage_path").notNull(),
    bytes: integer("bytes").notNull().default(0),
    status: varchar("status", { length: 24 }).notNull().default("ready"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("generated_images_user_idx").on(table.userId, table.createdAt)],
);

export const toolExecutions = pgTable(
  "tool_executions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id"),
    tool: varchar("tool", { length: 64 }).notNull(),
    input: jsonb("input"),
    output: jsonb("output"),
    status: varchar("status", { length: 24 }).notNull().default("ok"),
    durationMs: integer("duration_ms"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("tool_executions_user_idx").on(table.userId, table.createdAt)],
);

/** Platform-wide flags controlled from the admin dashboard (emergency shutdown, feature gates). */
export const platformFlags = pgTable("platform_flags", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Security / compliance audit trail. Never contains secrets or raw credentials. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id"),
    action: varchar("action", { length: 96 }).notNull(),
    entity: varchar("entity", { length: 64 }),
    entityId: varchar("entity_id", { length: 96 }),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
    meta: jsonb("meta"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_action_idx").on(table.action, table.createdAt),
    index("audit_logs_user_idx").on(table.userId, table.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Memory = typeof memories.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type ProjectFile = typeof projectFiles.$inferSelect;
export type UsageEvent = typeof usageEvents.$inferSelect;
export type GeneratedImage = typeof generatedImages.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
