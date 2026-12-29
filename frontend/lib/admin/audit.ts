import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm";
import { adminAuditLogs } from "@/drizzle/schema";
import {
  cachedAdminFetch,
  invalidateAdminRedisCache,
} from "@/lib/admin/redis-cache";
import { db } from "@/lib/db";

export interface AuditEntryInput {
  adminId: string;
  adminEmail: string;
  action: string;
  targetUserId?: string | null;
  targetEmail?: string | null;
  details?: Record<string, unknown> | null;
}

export async function recordAdminAudit(entry: AuditEntryInput): Promise<void> {
  // Always emit structured server log as fallback/observability trace.
  console.info(
    JSON.stringify({
      event: "admin_audit",
      ...entry,
      ts: new Date().toISOString(),
    }),
  );

  try {
    await db.insert(adminAuditLogs).values({
      id: randomUUID(),
      adminId: entry.adminId,
      adminEmail: entry.adminEmail,
      action: entry.action.slice(0, 64),
      targetUserId: entry.targetUserId ?? null,
      targetEmail: entry.targetEmail ?? null,
      details: entry.details ?? null,
    });
    await invalidateAdminRedisCache("audit:");
  } catch (err) {
    console.warn(
      JSON.stringify({
        event: "admin_audit_insert_failed",
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}

export interface AdminAuditLogRow {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetUserId: string | null;
  targetEmail: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export type AdminAuditSortDir = "asc" | "desc";

export interface AdminAuditQueryParams {
  action?: string;
  search?: string;
  from?: string;
  to?: string;
  sortDir?: AdminAuditSortDir;
  limit?: number;
}

function parseDateBound(
  raw: string | undefined,
  endOfDay: boolean,
): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const isoCandidate = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`
    : trimmed;
  const parsed = new Date(isoCandidate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export async function getCachedAdminAuditLogs(params?: AdminAuditQueryParams) {
  const key = `audit:${params?.action ?? "all"}:${params?.search ?? ""}:${params?.from ?? ""}:${params?.to ?? ""}:${params?.sortDir ?? "desc"}:${params?.limit ?? 150}`;
  return cachedAdminFetch(key, 60, () => getAdminAuditLogs(params));
}

export async function getAdminAuditLogs(
  params?: AdminAuditQueryParams,
): Promise<{ logs: AdminAuditLogRow[]; migrationNeeded: boolean }> {
  const limit = Math.min(500, Math.max(10, params?.limit ?? 150));
  const action = (params?.action ?? "").trim();
  const search = (params?.search ?? "").trim();
  const fromIso = parseDateBound(params?.from, false);
  const toIso = parseDateBound(params?.to, true);
  const sortDir: AdminAuditSortDir = params?.sortDir === "asc" ? "asc" : "desc";

  try {
    const conds: SQL[] = [];
    if (action && action !== "all") {
      conds.push(eq(adminAuditLogs.action, action));
    }
    if (search) {
      const pattern = `%${search}%`;
      const orCond = or(
        ilike(adminAuditLogs.adminEmail, pattern),
        ilike(adminAuditLogs.targetEmail, pattern),
        ilike(adminAuditLogs.targetUserId, pattern),
        ilike(adminAuditLogs.action, pattern),
      );
      if (orCond) conds.push(orCond);
    }
    if (fromIso) {
      conds.push(gte(adminAuditLogs.createdAt, fromIso));
    }
    if (toIso) {
      conds.push(lte(adminAuditLogs.createdAt, toIso));
    }

    const baseQuery = db
      .select({
        id: adminAuditLogs.id,
        adminId: adminAuditLogs.adminId,
        adminEmail: adminAuditLogs.adminEmail,
        action: adminAuditLogs.action,
        targetUserId: adminAuditLogs.targetUserId,
        targetEmail: adminAuditLogs.targetEmail,
        details: adminAuditLogs.details,
        createdAt: adminAuditLogs.createdAt,
      })
      .from(adminAuditLogs);

    const orderExpr =
      sortDir === "asc"
        ? asc(adminAuditLogs.createdAt)
        : desc(adminAuditLogs.createdAt);

    const rows =
      conds.length > 0
        ? await baseQuery
            .where(and(...conds))
            .orderBy(orderExpr)
            .limit(limit)
        : await baseQuery.orderBy(orderExpr).limit(limit);

    return {
      migrationNeeded: false,
      logs: rows.map((r) => ({
        ...r,
        details:
          r.details && typeof r.details === "object"
            ? (r.details as Record<string, unknown>)
            : null,
      })),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    const isMissingTable =
      msg.includes("admin_audit_logs") || msg.includes("42P01");
    if (isMissingTable) {
      return { logs: [], migrationNeeded: true };
    }
    throw err;
  }
}
