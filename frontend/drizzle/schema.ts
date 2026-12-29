import {
  bigint,
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const chatRole = pgEnum("chat_role", ["user", "assistant"]);

export const verification = pgTable(
  "verification",
  {
    id: text().primaryKey().notNull(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp("expires_at", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("verification_identifier_idx").using(
      "btree",
      table.identifier.asc().nullsLast().op("text_ops"),
    ),
  ],
);

export const user = pgTable(
  "user",
  {
    id: text().primaryKey().notNull(),
    name: text().notNull(),
    email: text().notNull(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text(),
    createdAt: timestamp("created_at", { mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { mode: "string" })
      .defaultNow()
      .notNull(),
    role: text(),
    banned: boolean().default(false),
    banReason: text("ban_reason"),
    banExpires: timestamp("ban_expires", { mode: "string" }),
  },
  (table) => [unique("user_email_unique").on(table.email)],
);

export const account = pgTable(
  "account",
  {
    id: text().primaryKey().notNull(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      mode: "string",
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      mode: "string",
    }),
    scope: text(),
    password: text(),
    createdAt: timestamp("created_at", { mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { mode: "string" }).notNull(),
  },
  (table) => [
    index("account_userId_idx").using(
      "btree",
      table.userId.asc().nullsLast().op("text_ops"),
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [user.id],
      name: "account_user_id_user_id_fk",
    }).onDelete("cascade"),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text().primaryKey().notNull(),
    expiresAt: timestamp("expires_at", { mode: "string" }).notNull(),
    token: text().notNull(),
    createdAt: timestamp("created_at", { mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { mode: "string" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull(),
    impersonatedBy: text("impersonated_by"),
  },
  (table) => [
    index("session_userId_idx").using(
      "btree",
      table.userId.asc().nullsLast().op("text_ops"),
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [user.id],
      name: "session_user_id_user_id_fk",
    }).onDelete("cascade"),
    unique("session_token_unique").on(table.token),
  ],
);

export const alembicVersion = pgTable("alembic_version", {
  versionNum: varchar("version_num", { length: 32 }).primaryKey().notNull(),
});

export const projects = pgTable(
  "projects",
  {
    projectId: uuid("project_id").primaryKey().notNull(),
    userId: varchar("user_id").notNull(),
    projectSlug: varchar("project_slug", { length: 255 }).notNull(),
    datasetPath: text("dataset_path"),
    notebookPath: text("notebook_path"),
    metadata: jsonb(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ix_projects_created_at").using(
      "btree",
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    index("ix_projects_user_id").using(
      "btree",
      table.userId.asc().nullsLast().op("text_ops"),
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [user.id],
      name: "projects_user_id_fkey",
    }).onDelete("cascade"),
    unique("projects_project_slug_key").on(table.projectSlug),
  ],
);

export const datasets = pgTable(
  "datasets",
  {
    datasetId: uuid("dataset_id").primaryKey().notNull(),
    projectId: uuid("project_id").notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    filePath: text("file_path").notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    fileSize: bigint("file_size", { mode: "number" }).notNull(),
    fileType: varchar("file_type", { length: 50 }).notNull(),
    summary: jsonb(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ix_datasets_project_id").using(
      "btree",
      table.projectId.asc().nullsLast().op("uuid_ops"),
    ),
    index("ix_datasets_uploaded_at").using(
      "btree",
      table.uploadedAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.projectId],
      name: "datasets_project_id_fkey",
    }).onDelete("cascade"),
  ],
);

export const notebooks = pgTable(
  "notebooks",
  {
    notebookId: uuid("notebook_id").primaryKey().notNull(),
    projectId: uuid("project_id").notNull(),
    notebookPath: text("notebook_path").notNull(),
    version: integer().notNull(),
    notebookMetadata: jsonb("notebook_metadata"),
    content: jsonb(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ix_notebooks_created_at").using(
      "btree",
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    index("ix_notebooks_project_id").using(
      "btree",
      table.projectId.asc().nullsLast().op("uuid_ops"),
    ),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.projectId],
      name: "notebooks_project_id_fkey",
    }).onDelete("cascade"),
  ],
);

export const chatSessions = pgTable(
  "chat_sessions",
  {
    sessionId: uuid("session_id").primaryKey().notNull(),
    projectId: uuid("project_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
    messageCount: integer("message_count").default(0).notNull(),
    lastMessageAt: timestamp("last_message_at", {
      withTimezone: true,
      mode: "string",
    }),
    summary: text(),
    summaryMessageCount: integer("summary_message_count").default(0).notNull(),
  },
  (table) => [
    index("ix_chat_sessions_created_at").using(
      "btree",
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    index("ix_chat_sessions_project_id").using(
      "btree",
      table.projectId.asc().nullsLast().op("uuid_ops"),
    ),
    index("ix_chat_sessions_project_created").using(
      "btree",
      table.projectId.asc().nullsLast().op("uuid_ops"),
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.projectId],
      name: "chat_sessions_project_id_fkey",
    }).onDelete("cascade"),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    messageId: uuid("message_id").primaryKey().notNull(),
    sessionId: uuid("session_id").notNull(),
    projectId: uuid("project_id"),
    seqNum: integer("seq_num").default(0).notNull(),
    role: chatRole().notNull(),
    status: varchar("status", { length: 20 }).default("COMPLETED").notNull(),
    clientMessageId: varchar("client_message_id", { length: 128 }),
    content: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ix_chat_messages_created_at").using(
      "btree",
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    index("ix_chat_messages_session_id").using(
      "btree",
      table.sessionId.asc().nullsLast().op("uuid_ops"),
    ),
    index("ix_chat_messages_session_seq").using(
      "btree",
      table.sessionId.asc().nullsLast().op("uuid_ops"),
      table.seqNum.asc().nullsLast().op("int4_ops"),
    ),
    index("ix_chat_messages_session_created_msg").using(
      "btree",
      table.sessionId.asc().nullsLast().op("uuid_ops"),
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
      table.messageId.asc().nullsLast().op("uuid_ops"),
    ),
    index("ix_chat_messages_project_created").using(
      "btree",
      table.projectId.asc().nullsLast().op("uuid_ops"),
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
      table.messageId.asc().nullsLast().op("uuid_ops"),
    ),
    unique("uq_chat_messages_session_client_id").on(
      table.sessionId,
      table.clientMessageId,
    ),
    foreignKey({
      columns: [table.sessionId],
      foreignColumns: [chatSessions.sessionId],
      name: "chat_messages_session_id_fkey",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.projectId],
      name: "chat_messages_project_id_fkey",
    }).onDelete("cascade"),
  ],
);

export const jwks = pgTable("jwks", {
  id: text().primaryKey().notNull(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at", { mode: "string" }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { mode: "string" }),
});

export const tokenRequestType = pgEnum("token_request_type", [
  "CHAT",
  "SUMMARY",
  "NOTEBOOK",
  "HEAL",
  "EDA",
]);

export const userProjectTokens = pgTable(
  "user_project_tokens",
  {
    id: uuid().primaryKey().notNull(),
    userId: varchar("user_id", { length: 255 }).notNull(),
    projectId: uuid("project_id").notNull(),
    totalTokensUsed: integer("total_tokens_used").notNull(),
    lastUpdated: timestamp("last_updated", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ix_user_project_tokens_user_id").using(
      "btree",
      table.userId.asc().nullsLast().op("text_ops"),
    ),
    index("ix_user_project_tokens_project_id").using(
      "btree",
      table.projectId.asc().nullsLast().op("uuid_ops"),
    ),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.projectId],
      name: "user_project_tokens_project_id_fkey",
    }).onDelete("cascade"),
    unique("uq_user_project_tokens").on(table.userId, table.projectId),
  ],
);

export const tokenUsageLogs = pgTable(
  "token_usage_logs",
  {
    id: uuid().primaryKey().notNull(),
    userId: varchar("user_id", { length: 255 }).notNull(),
    projectId: uuid("project_id").notNull(),
    requestType: tokenRequestType("request_type").notNull(),
    tokensUsed: integer("tokens_used").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ix_token_usage_logs_user_id").using(
      "btree",
      table.userId.asc().nullsLast().op("text_ops"),
    ),
    index("ix_token_usage_logs_project_id").using(
      "btree",
      table.projectId.asc().nullsLast().op("uuid_ops"),
    ),
    index("ix_token_usage_logs_created_at").using(
      "btree",
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.projectId],
      name: "token_usage_logs_project_id_fkey",
    }).onDelete("cascade"),
  ],
);

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid().primaryKey().notNull(),
    adminId: varchar("admin_id", { length: 255 }).notNull(),
    adminEmail: varchar("admin_email", { length: 255 }).notNull(),
    action: varchar("action", { length: 64 }).notNull(),
    targetUserId: varchar("target_user_id", { length: 255 }),
    targetEmail: varchar("target_email", { length: 255 }),
    details: jsonb(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ix_admin_audit_logs_created_at").using(
      "btree",
      table.createdAt.asc().nullsLast().op("timestamptz_ops"),
    ),
    index("ix_admin_audit_logs_admin_id").using(
      "btree",
      table.adminId.asc().nullsLast().op("text_ops"),
    ),
    index("ix_admin_audit_logs_target_user_id").using(
      "btree",
      table.targetUserId.asc().nullsLast().op("text_ops"),
    ),
    index("ix_admin_audit_logs_action").using(
      "btree",
      table.action.asc().nullsLast().op("text_ops"),
    ),
  ],
);
