import "server-only";

import { sql } from "drizzle-orm";
import { cachedAdminFetch } from "@/lib/admin/redis-cache";
import { db } from "@/lib/db";

// Estimated blended cost per 1M tokens (USD) for rough abuse/spend tracking.
// Override cleanly via env later if needed.
export const ESTIMATED_COST_PER_MILLION_TOKENS_USD = 0.35;
export const ABUSE_HOURLY_TOKEN_THRESHOLD = 50_000;
export const ABUSE_DAILY_TOKEN_THRESHOLD = 200_000;

function toNum(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function toStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : v == null ? fallback : String(v);
}

export interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    newUsers24h: number;
    newUsers7d: number;
    bannedUsers: number;
    totalProjects: number;
    totalDatasets: number;
    totalNotebooks: number;
    tokens24h: number;
    tokens7d: number;
    tokens30d: number;
    tokensAllTime: number;
    estimatedCost30dUsd: number;
  };
  dailySeries: Array<{
    day: string;
    signups: number;
    tokens: number;
  }>;
  topConsumers: Array<{
    id: string;
    name: string;
    email: string;
    image: string | null;
    role: string | null;
    banned: boolean;
    providers: string[];
    tokens24h: number;
    tokens7d: number;
    tokensAllTime: number;
    projectsCount: number;
  }>;
  requestBreakdown: Array<{
    requestType: string;
    tokens: number;
    requests: number;
  }>;
}

export async function getAdminOverview(): Promise<AdminOverviewData> {
  const [kpiRes, seriesRes, topRes, reqRes] = await Promise.all([
    db.execute(sql`
      SELECT
        (SELECT COUNT(*) FROM "user")::int AS total_users,
        (SELECT COUNT(*) FROM "user" WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS new_users_24h,
        (SELECT COUNT(*) FROM "user" WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_users_7d,
        (SELECT COUNT(*) FROM "user" WHERE banned = true)::int AS banned_users,
        (SELECT COUNT(*) FROM projects)::int AS total_projects,
        (SELECT COUNT(*) FROM datasets)::int AS total_datasets,
        (SELECT COUNT(*) FROM notebooks)::int AS total_notebooks,
        (SELECT COALESCE(SUM(tokens_used), 0) FROM token_usage_logs WHERE created_at >= NOW() - INTERVAL '24 hours')::bigint AS tokens_24h,
        (SELECT COALESCE(SUM(tokens_used), 0) FROM token_usage_logs WHERE created_at >= NOW() - INTERVAL '7 days')::bigint AS tokens_7d,
        (SELECT COALESCE(SUM(tokens_used), 0) FROM token_usage_logs WHERE created_at >= NOW() - INTERVAL '30 days')::bigint AS tokens_30d,
        (SELECT COALESCE(SUM(total_tokens_used), 0) FROM user_project_tokens)::bigint AS tokens_all_time
    `),
    db.execute(sql`
      WITH days AS (
        SELECT generate_series(
          date_trunc('day', NOW() - INTERVAL '13 days'),
          date_trunc('day', NOW()),
          INTERVAL '1 day'
        ) AS day
      ),
      s AS (
        SELECT date_trunc('day', created_at) AS day, COUNT(*)::int AS signups
        FROM "user"
        WHERE created_at >= NOW() - INTERVAL '14 days'
        GROUP BY 1
      ),
      t AS (
        SELECT date_trunc('day', created_at) AS day, COALESCE(SUM(tokens_used), 0)::bigint AS tokens
        FROM token_usage_logs
        WHERE created_at >= NOW() - INTERVAL '14 days'
        GROUP BY 1
      )
      SELECT
        to_char(days.day, 'YYYY-MM-DD') AS day,
        COALESCE(s.signups, 0)::int AS signups,
        COALESCE(t.tokens, 0)::bigint AS tokens
      FROM days
      LEFT JOIN s ON s.day = days.day
      LEFT JOIN t ON t.day = days.day
      ORDER BY days.day ASC
    `),
    db.execute(sql`
      SELECT
        u.id,
        u.name,
        u.email,
        u.image,
        u.role,
        COALESCE(u.banned, false) AS banned,
        COALESCE(
          (SELECT array_agg(DISTINCT a.provider_id) FROM account a WHERE a.user_id = u.id),
          ARRAY[]::text[]
        ) AS providers,
        COALESCE(
          (SELECT SUM(l.tokens_used) FROM token_usage_logs l WHERE l.user_id = u.id AND l.created_at >= NOW() - INTERVAL '24 hours'),
          0
        )::bigint AS tokens_24h,
        COALESCE(
          (SELECT SUM(l.tokens_used) FROM token_usage_logs l WHERE l.user_id = u.id AND l.created_at >= NOW() - INTERVAL '7 days'),
          0
        )::bigint AS tokens_7d,
        COALESCE(
          (SELECT SUM(upt.total_tokens_used) FROM user_project_tokens upt WHERE upt.user_id = u.id),
          0
        )::bigint AS tokens_all_time,
        COALESCE(
          (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id),
          0
        )::int AS projects_count
      FROM "user" u
      ORDER BY tokens_all_time DESC, tokens_24h DESC, u.created_at DESC
      LIMIT 5
    `),
    db.execute(sql`
      SELECT
        request_type::text AS request_type,
        COALESCE(SUM(tokens_used), 0)::bigint AS tokens,
        COUNT(*)::int AS requests
      FROM token_usage_logs
      WHERE created_at >= NOW() - INTERVAL '30 days'
      GROUP BY request_type
      ORDER BY tokens DESC
    `),
  ]);

  const k = (kpiRes.rows[0] ?? {}) as Record<string, unknown>;
  const tokens30d = toNum(k.tokens_30d);

  return {
    kpis: {
      totalUsers: toNum(k.total_users),
      newUsers24h: toNum(k.new_users_24h),
      newUsers7d: toNum(k.new_users_7d),
      bannedUsers: toNum(k.banned_users),
      totalProjects: toNum(k.total_projects),
      totalDatasets: toNum(k.total_datasets),
      totalNotebooks: toNum(k.total_notebooks),
      tokens24h: toNum(k.tokens_24h),
      tokens7d: toNum(k.tokens_7d),
      tokens30d,
      tokensAllTime: toNum(k.tokens_all_time),
      estimatedCost30dUsd: Number(
        (
          (tokens30d / 1_000_000) *
          ESTIMATED_COST_PER_MILLION_TOKENS_USD
        ).toFixed(4),
      ),
    },
    dailySeries: (seriesRes.rows as Record<string, unknown>[]).map((r) => ({
      day: toStr(r.day),
      signups: toNum(r.signups),
      tokens: toNum(r.tokens),
    })),
    topConsumers: (topRes.rows as Record<string, unknown>[]).map((r) => ({
      id: toStr(r.id),
      name: toStr(r.name),
      email: toStr(r.email),
      image: typeof r.image === "string" ? r.image : null,
      role: typeof r.role === "string" ? r.role : null,
      banned: Boolean(r.banned),
      providers: Array.isArray(r.providers) ? r.providers.map(String) : [],
      tokens24h: toNum(r.tokens_24h),
      tokens7d: toNum(r.tokens_7d),
      tokensAllTime: toNum(r.tokens_all_time),
      projectsCount: toNum(r.projects_count),
    })),
    requestBreakdown: (reqRes.rows as Record<string, unknown>[]).map((r) => ({
      requestType: toStr(r.request_type),
      tokens: toNum(r.tokens),
      requests: toNum(r.requests),
    })),
  };
}

export interface AdminUserListItem {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string | null;
  banned: boolean;
  banReason: string | null;
  banExpires: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  providers: string[];
  projectsCount: number;
  datasetsCount: number;
  notebooksCount: number;
  tokens24h: number;
  tokens7d: number;
  tokensAllTime: number;
}

export type AdminUserFilter =
  | "all"
  | "active"
  | "banned"
  | "admin"
  | "google"
  | "github"
  | "credential";
export type AdminUserSort =
  | "newest"
  | "name"
  | "tokens"
  | "tokens24h"
  | "projects"
  | "lastSeen";
export type AdminUserSortDir = "asc" | "desc";
export type AdminUserVerifiedFilter = "all" | "verified" | "unverified";
export type AdminUserProjectsFilter = "all" | "yes" | "no";
export type AdminUserRoleFilter = "all" | "user" | "admin" | "superadmin";

export async function getAdminUsers(params: {
  search?: string;
  filter?: AdminUserFilter;
  sort?: AdminUserSort;
  sortDir?: AdminUserSortDir;
  verified?: AdminUserVerifiedFilter;
  hasProjects?: AdminUserProjectsFilter;
  role?: AdminUserRoleFilter;
  page?: number;
  pageSize?: number;
  cursor?: string | null;
}): Promise<{
  users: AdminUserListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  nextCursor: string | null;
}> {
  const search = (params.search ?? "").trim();
  const filter = params.filter ?? "all";
  const sort = params.sort ?? "newest";
  const sortDir: AdminUserSortDir = params.sortDir === "asc" ? "asc" : "desc";
  const verified = params.verified ?? "all";
  const hasProjects = params.hasProjects ?? "all";
  const role = params.role ?? "all";
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 10));
  const page = Math.max(1, params.page ?? 1);

  // Keyset cursor format: "<isoCreatedAt>|<userId>" (used when sort === "newest" && sortDir === "desc").
  let cursorCreatedAt: string | null = null;
  let cursorId: string | null = null;
  if (sort === "newest" && sortDir === "desc" && params.cursor) {
    const sep = params.cursor.indexOf("|");
    if (sep > 0 && sep < params.cursor.length - 1) {
      const ts = params.cursor.slice(0, sep);
      const id = params.cursor.slice(sep + 1);
      if (!Number.isNaN(Date.parse(ts)) && id.length <= 128) {
        cursorCreatedAt = ts;
        cursorId = id;
      }
    }
  }
  const useKeyset = Boolean(cursorCreatedAt && cursorId);
  const offset = useKeyset ? 0 : (page - 1) * pageSize;

  const conditions = [];
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      sql`(u.email ILIKE ${pattern} OR u.name ILIKE ${pattern} OR u.id ILIKE ${pattern})`,
    );
  }
  if (filter === "active") {
    conditions.push(sql`COALESCE(u.banned, false) = false`);
  } else if (filter === "banned") {
    conditions.push(sql`COALESCE(u.banned, false) = true`);
  } else if (filter === "admin") {
    conditions.push(sql`u.role IN ('admin', 'superadmin')`);
  } else if (
    filter === "google" ||
    filter === "github" ||
    filter === "credential"
  ) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM account a2 WHERE a2.user_id = u.id AND a2.provider_id = ${filter})`,
    );
  }
  if (verified === "verified") {
    conditions.push(sql`COALESCE(u.email_verified, false) = true`);
  } else if (verified === "unverified") {
    conditions.push(sql`COALESCE(u.email_verified, false) = false`);
  }
  if (hasProjects === "yes") {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM projects p2 WHERE p2.user_id = u.id)`,
    );
  } else if (hasProjects === "no") {
    conditions.push(
      sql`NOT EXISTS (SELECT 1 FROM projects p2 WHERE p2.user_id = u.id)`,
    );
  }
  if (role === "user") {
    conditions.push(sql`(u.role IS NULL OR u.role = 'user')`);
  } else if (role === "admin") {
    conditions.push(sql`u.role = 'admin'`);
  } else if (role === "superadmin") {
    conditions.push(sql`u.role = 'superadmin'`);
  }

  const baseConditions = [...conditions];
  if (useKeyset && cursorCreatedAt && cursorId) {
    conditions.push(
      sql`(u.created_at, u.id) < (${cursorCreatedAt}::timestamptz, ${cursorId})`,
    );
  }

  const countWhereClause =
    baseConditions.length > 0
      ? sql`WHERE ${sql.join(baseConditions, sql` AND `)}`
      : sql``;

  const whereClause =
    conditions.length > 0
      ? sql`WHERE ${sql.join(conditions, sql` AND `)}`
      : sql``;

  const isAsc = sortDir === "asc";
  const orderClause =
    sort === "tokens"
      ? isAsc
        ? sql`ORDER BY tokens_all_time ASC, u.created_at ASC, u.id ASC`
        : sql`ORDER BY tokens_all_time DESC, u.created_at DESC, u.id DESC`
      : sort === "tokens24h"
        ? isAsc
          ? sql`ORDER BY tokens_24h ASC, tokens_all_time ASC, u.id ASC`
          : sql`ORDER BY tokens_24h DESC, tokens_all_time DESC, u.id DESC`
        : sort === "projects"
          ? isAsc
            ? sql`ORDER BY projects_count ASC, u.created_at ASC, u.id ASC`
            : sql`ORDER BY projects_count DESC, u.created_at DESC, u.id DESC`
          : sort === "name"
            ? isAsc
              ? sql`ORDER BY LOWER(COALESCE(NULLIF(u.name, ''), u.email)) ASC, u.id ASC`
              : sql`ORDER BY LOWER(COALESCE(NULLIF(u.name, ''), u.email)) DESC, u.id DESC`
            : sort === "lastSeen"
              ? isAsc
                ? sql`ORDER BY last_seen_at ASC NULLS LAST, u.id ASC`
                : sql`ORDER BY last_seen_at DESC NULLS LAST, u.id DESC`
              : isAsc
                ? sql`ORDER BY u.created_at ASC, u.id ASC`
                : sql`ORDER BY u.created_at DESC, u.id DESC`;

  const [countRes, rowsRes] = await Promise.all([
    db.execute(sql`
      SELECT COUNT(*)::int AS total
      FROM "user" u
      ${countWhereClause}
    `),
    db.execute(sql`
      SELECT
        u.id,
        u.name,
        u.email,
        COALESCE(u.email_verified, false) AS email_verified,
        u.image,
        u.role,
        COALESCE(u.banned, false) AS banned,
        u.ban_reason,
        u.ban_expires,
        u.created_at,
        (SELECT MAX(s.created_at) FROM session s WHERE s.user_id = u.id) AS last_seen_at,
        COALESCE(
          (SELECT array_agg(DISTINCT a.provider_id) FROM account a WHERE a.user_id = u.id),
          ARRAY[]::text[]
        ) AS providers,
        COALESCE((SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id), 0)::int AS projects_count,
        COALESCE(
          (SELECT COUNT(*) FROM datasets d JOIN projects p ON d.project_id = p.project_id WHERE p.user_id = u.id),
          0
        )::int AS datasets_count,
        COALESCE(
          (SELECT COUNT(*) FROM notebooks n JOIN projects p ON n.project_id = p.project_id WHERE p.user_id = u.id),
          0
        )::int AS notebooks_count,
        COALESCE(
          (SELECT SUM(l.tokens_used) FROM token_usage_logs l WHERE l.user_id = u.id AND l.created_at >= NOW() - INTERVAL '24 hours'),
          0
        )::bigint AS tokens_24h,
        COALESCE(
          (SELECT SUM(l.tokens_used) FROM token_usage_logs l WHERE l.user_id = u.id AND l.created_at >= NOW() - INTERVAL '7 days'),
          0
        )::bigint AS tokens_7d,
        COALESCE(
          (SELECT SUM(upt.total_tokens_used) FROM user_project_tokens upt WHERE upt.user_id = u.id),
          0
        )::bigint AS tokens_all_time
      FROM "user" u
      ${whereClause}
      ${orderClause}
      LIMIT ${pageSize} OFFSET ${offset}
    `),
  ]);

  const total = toNum(
    (countRes.rows[0] as Record<string, unknown> | undefined)?.total,
  );
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const users = (rowsRes.rows as Record<string, unknown>[]).map((r) => ({
    id: toStr(r.id),
    name: toStr(r.name),
    email: toStr(r.email),
    emailVerified: Boolean(r.email_verified),
    image: typeof r.image === "string" ? r.image : null,
    role: typeof r.role === "string" ? r.role : null,
    banned: Boolean(r.banned),
    banReason: typeof r.ban_reason === "string" ? r.ban_reason : null,
    banExpires: r.ban_expires ? toStr(r.ban_expires) : null,
    createdAt: toStr(r.created_at),
    lastSeenAt: r.last_seen_at ? toStr(r.last_seen_at) : null,
    providers: Array.isArray(r.providers) ? r.providers.map(String) : [],
    projectsCount: toNum(r.projects_count),
    datasetsCount: toNum(r.datasets_count),
    notebooksCount: toNum(r.notebooks_count),
    tokens24h: toNum(r.tokens_24h),
    tokens7d: toNum(r.tokens_7d),
    tokensAllTime: toNum(r.tokens_all_time),
  }));

  const last = users.length === pageSize ? users[users.length - 1] : null;
  const nextCursor =
    sort === "newest" && sortDir === "desc" && last
      ? `${last.createdAt}|${last.id}`
      : null;

  return {
    users,
    total,
    page,
    pageSize,
    totalPages,
    nextCursor,
  };
}

export interface AdminUserDetail {
  user: AdminUserListItem;
  sessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: string;
    expiresAt: string;
  }>;
  projects: Array<{
    projectId: string;
    projectSlug: string;
    name: string | null;
    datasetFileName: string | null;
    notebooksCount: number;
    tokensUsed: number;
    createdAt: string;
  }>;
  recentLogs: Array<{
    id: string;
    projectId: string;
    requestType: string;
    tokensUsed: number;
    createdAt: string;
  }>;
}

export async function getAdminUserDetail(
  userId: string,
): Promise<AdminUserDetail | null> {
  const [userRes, sessionsRes, projectsRes, logsRes] = await Promise.all([
    db.execute(sql`
      SELECT
        u.id,
        u.name,
        u.email,
        COALESCE(u.email_verified, false) AS email_verified,
        u.image,
        u.role,
        COALESCE(u.banned, false) AS banned,
        u.ban_reason,
        u.ban_expires,
        u.created_at,
        (SELECT MAX(s.created_at) FROM session s WHERE s.user_id = u.id) AS last_seen_at,
        COALESCE(
          (SELECT array_agg(DISTINCT a.provider_id) FROM account a WHERE a.user_id = u.id),
          ARRAY[]::text[]
        ) AS providers,
        COALESCE((SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id), 0)::int AS projects_count,
        COALESCE(
          (SELECT COUNT(*) FROM datasets d JOIN projects p ON d.project_id = p.project_id WHERE p.user_id = u.id),
          0
        )::int AS datasets_count,
        COALESCE(
          (SELECT COUNT(*) FROM notebooks n JOIN projects p ON n.project_id = p.project_id WHERE p.user_id = u.id),
          0
        )::int AS notebooks_count,
        COALESCE(
          (SELECT SUM(l.tokens_used) FROM token_usage_logs l WHERE l.user_id = u.id AND l.created_at >= NOW() - INTERVAL '24 hours'),
          0
        )::bigint AS tokens_24h,
        COALESCE(
          (SELECT SUM(l.tokens_used) FROM token_usage_logs l WHERE l.user_id = u.id AND l.created_at >= NOW() - INTERVAL '7 days'),
          0
        )::bigint AS tokens_7d,
        COALESCE(
          (SELECT SUM(upt.total_tokens_used) FROM user_project_tokens upt WHERE upt.user_id = u.id),
          0
        )::bigint AS tokens_all_time
      FROM "user" u
      WHERE u.id = ${userId}
      LIMIT 1
    `),
    db.execute(sql`
      SELECT id, ip_address, user_agent, created_at, expires_at
      FROM session
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 20
    `),
    db.execute(sql`
      SELECT
        p.project_id,
        p.project_slug,
        p.metadata->>'name' AS name,
        p.dataset_file_name,
        COALESCE((SELECT COUNT(*) FROM notebooks n WHERE n.project_id = p.project_id), 0)::int AS notebooks_count,
        COALESCE((SELECT upt.total_tokens_used FROM user_project_tokens upt WHERE upt.project_id = p.project_id AND upt.user_id = p.user_id LIMIT 1), 0)::bigint AS tokens_used,
        p.created_at
      FROM projects p
      WHERE p.user_id = ${userId}
      ORDER BY tokens_used DESC, p.created_at DESC
      LIMIT 50
    `),
    db.execute(sql`
      SELECT id, project_id, request_type::text AS request_type, tokens_used, created_at
      FROM token_usage_logs
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 40
    `),
  ]);

  const r = userRes.rows[0] as Record<string, unknown> | undefined;
  if (!r) return null;

  return {
    user: {
      id: toStr(r.id),
      name: toStr(r.name),
      email: toStr(r.email),
      emailVerified: Boolean(r.email_verified),
      image: typeof r.image === "string" ? r.image : null,
      role: typeof r.role === "string" ? r.role : null,
      banned: Boolean(r.banned),
      banReason: typeof r.ban_reason === "string" ? r.ban_reason : null,
      banExpires: r.ban_expires ? toStr(r.ban_expires) : null,
      createdAt: toStr(r.created_at),
      lastSeenAt: r.last_seen_at ? toStr(r.last_seen_at) : null,
      providers: Array.isArray(r.providers) ? r.providers.map(String) : [],
      projectsCount: toNum(r.projects_count),
      datasetsCount: toNum(r.datasets_count),
      notebooksCount: toNum(r.notebooks_count),
      tokens24h: toNum(r.tokens_24h),
      tokens7d: toNum(r.tokens_7d),
      tokensAllTime: toNum(r.tokens_all_time),
    },
    sessions: (sessionsRes.rows as Record<string, unknown>[]).map((s) => ({
      id: toStr(s.id),
      ipAddress: typeof s.ip_address === "string" ? s.ip_address : null,
      userAgent: typeof s.user_agent === "string" ? s.user_agent : null,
      createdAt: toStr(s.created_at),
      expiresAt: toStr(s.expires_at),
    })),
    projects: (projectsRes.rows as Record<string, unknown>[]).map((p) => ({
      projectId: toStr(p.project_id),
      projectSlug: toStr(p.project_slug),
      name: typeof p.name === "string" ? p.name : null,
      datasetFileName:
        typeof p.dataset_file_name === "string" ? p.dataset_file_name : null,
      notebooksCount: toNum(p.notebooks_count),
      tokensUsed: toNum(p.tokens_used),
      createdAt: toStr(p.created_at),
    })),
    recentLogs: (logsRes.rows as Record<string, unknown>[]).map((l) => ({
      id: toStr(l.id),
      projectId: toStr(l.project_id),
      requestType: toStr(l.request_type),
      tokensUsed: toNum(l.tokens_used),
      createdAt: toStr(l.created_at),
    })),
  };
}

export interface AdminTokenAnalytics {
  days: number;
  totals: {
    tokensInRange: number;
    requestsInRange: number;
    activeUsersInRange: number;
    estimatedCostUsd: number;
  };
  breakdown: Array<{
    requestType: string;
    tokens: number;
    requests: number;
  }>;
  dailySeries: Array<{
    day: string;
    tokens: number;
    requests: number;
  }>;
  topUsers: Array<{
    userId: string;
    name: string;
    email: string;
    banned: boolean;
    tokensInRange: number;
    tokens24h: number;
    tokens1h: number;
    requestsInRange: number;
    flagged: boolean;
    flagReason: string | null;
  }>;
}

export async function getCachedAdminUserDetail(
  userId: string,
): Promise<AdminUserDetail | null> {
  return cachedAdminFetch(`user:${userId}:v1`, 30, () =>
    getAdminUserDetail(userId),
  );
}

export async function getCachedAdminOverview(): Promise<AdminOverviewData> {
  return cachedAdminFetch("overview:v1", 120, () => getAdminOverview());
}

export async function getCachedAdminUsersFirstPage() {
  return cachedAdminFetch("users:p1:s10:v1", 60, () =>
    getAdminUsers({ page: 1, pageSize: 10 }),
  );
}

export async function getCachedAdminTokenAnalytics(
  daysInput = 30,
): Promise<AdminTokenAnalytics> {
  const days = [1, 7, 30, 90].includes(daysInput) ? daysInput : 30;
  return cachedAdminFetch(`tokens:d${days}:v1`, 120, () =>
    getAdminTokenAnalytics(days),
  );
}

export async function getAdminTokenAnalytics(
  daysInput = 30,
): Promise<AdminTokenAnalytics> {
  const days = [1, 7, 30, 90].includes(daysInput) ? daysInput : 30;
  const intervalText = `${days} days`;

  const [totalsRes, breakdownRes, seriesRes, topUsersRes] = await Promise.all([
    db.execute(sql`
      SELECT
        COALESCE(SUM(tokens_used), 0)::bigint AS tokens_in_range,
        COUNT(*)::int AS requests_in_range,
        COUNT(DISTINCT user_id)::int AS active_users_in_range
      FROM token_usage_logs
      WHERE created_at >= NOW() - CAST(${intervalText} AS interval)
    `),
    db.execute(sql`
      SELECT
        request_type::text AS request_type,
        COALESCE(SUM(tokens_used), 0)::bigint AS tokens,
        COUNT(*)::int AS requests
      FROM token_usage_logs
      WHERE created_at >= NOW() - CAST(${intervalText} AS interval)
      GROUP BY request_type
      ORDER BY tokens DESC
    `),
    db.execute(sql`
      WITH d AS (
        SELECT generate_series(
          date_trunc('day', NOW() - CAST(${`${Math.max(1, days - 1)} days`} AS interval)),
          date_trunc('day', NOW()),
          INTERVAL '1 day'
        ) AS day
      ),
      agg AS (
        SELECT
          date_trunc('day', created_at) AS day,
          COALESCE(SUM(tokens_used), 0)::bigint AS tokens,
          COUNT(*)::int AS requests
        FROM token_usage_logs
        WHERE created_at >= NOW() - CAST(${intervalText} AS interval)
        GROUP BY 1
      )
      SELECT
        to_char(d.day, 'YYYY-MM-DD') AS day,
        COALESCE(agg.tokens, 0)::bigint AS tokens,
        COALESCE(agg.requests, 0)::int AS requests
      FROM d
      LEFT JOIN agg ON agg.day = d.day
      ORDER BY d.day ASC
    `),
    db.execute(sql`
      SELECT
        l.user_id,
        COALESCE(u.name, 'Unknown') AS name,
        COALESCE(u.email, l.user_id) AS email,
        COALESCE(u.banned, false) AS banned,
        COALESCE(SUM(l.tokens_used), 0)::bigint AS tokens_in_range,
        COALESCE(SUM(CASE WHEN l.created_at >= NOW() - INTERVAL '24 hours' THEN l.tokens_used ELSE 0 END), 0)::bigint AS tokens_24h,
        COALESCE(SUM(CASE WHEN l.created_at >= NOW() - INTERVAL '1 hour' THEN l.tokens_used ELSE 0 END), 0)::bigint AS tokens_1h,
        COUNT(*)::int AS requests_in_range
      FROM token_usage_logs l
      LEFT JOIN "user" u ON u.id = l.user_id
      WHERE l.created_at >= NOW() - CAST(${intervalText} AS interval)
      GROUP BY l.user_id, u.name, u.email, u.banned
      ORDER BY tokens_in_range DESC
      LIMIT 30
    `),
  ]);

  const t = (totalsRes.rows[0] ?? {}) as Record<string, unknown>;
  const tokensInRange = toNum(t.tokens_in_range);

  return {
    days,
    totals: {
      tokensInRange,
      requestsInRange: toNum(t.requests_in_range),
      activeUsersInRange: toNum(t.active_users_in_range),
      estimatedCostUsd: Number(
        (
          (tokensInRange / 1_000_000) *
          ESTIMATED_COST_PER_MILLION_TOKENS_USD
        ).toFixed(4),
      ),
    },
    breakdown: (breakdownRes.rows as Record<string, unknown>[]).map((r) => ({
      requestType: toStr(r.request_type),
      tokens: toNum(r.tokens),
      requests: toNum(r.requests),
    })),
    dailySeries: (seriesRes.rows as Record<string, unknown>[]).map((r) => ({
      day: toStr(r.day),
      tokens: toNum(r.tokens),
      requests: toNum(r.requests),
    })),
    topUsers: (topUsersRes.rows as Record<string, unknown>[]).map((r) => {
      const tokens1h = toNum(r.tokens_1h);
      const tokens24h = toNum(r.tokens_24h);
      let flagReason: string | null = null;
      if (tokens1h >= ABUSE_HOURLY_TOKEN_THRESHOLD) {
        flagReason = `High 1h spike (${tokens1h.toLocaleString()} tokens)`;
      } else if (tokens24h >= ABUSE_DAILY_TOKEN_THRESHOLD) {
        flagReason = `High 24h usage (${tokens24h.toLocaleString()} tokens)`;
      }
      return {
        userId: toStr(r.user_id),
        name: toStr(r.name),
        email: toStr(r.email),
        banned: Boolean(r.banned),
        tokensInRange: toNum(r.tokens_in_range),
        tokens24h,
        tokens1h,
        requestsInRange: toNum(r.requests_in_range),
        flagged: flagReason !== null,
        flagReason,
      };
    }),
  };
}
