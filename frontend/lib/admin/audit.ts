import "server-only";

import { randomUUID } from "node:crypto";
import { desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { adminAuditLogs } from "@/drizzle/schema";
import { cachedAdminFetch } from "@/lib/admin/redis-cache";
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
    try {
      revalidateTag("admin-audit", { expire: 0 });
    } catch {
      // Ignore if invoked outside a cache-aware request context.
    }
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

export async function getCachedAdminAuditLogs(params?: {
  action?: string;
  search?: string;
  limit?: number;
}) {
  const key = `audit:${params?.action ?? "all"}:${params?.search ?? ""}:${params?.limit ?? 100}`;
  return cachedAdminFetch(key, 60, () => getAdminAuditLogs(params));
}

export async function getAdminAuditLogs(params?: {
  action?: string;
  search?: string;
  limit?: number;
}): Promise<{ logs: AdminAuditLogRow[]; migrationNeeded: boolean }> {
  const limit = Math.min(500, Math.max(10, params?.limit ?? 100));
  const action = (params?.action ?? "").trim();
  const search = (params?.search ?? "").trim();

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
        ilike(adminAuditLogs.action, pattern),
      );
      if (orCond) conds.push(orCond);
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

    const rows =
      conds.length === 1
        ? await baseQuery
            .where(conds[0])
            .orderBy(desc(adminAuditLogs.createdAt))
            .limit(limit)
        : conds.length > 1
          ? await baseQuery
              .where(conds[0])
              .orderBy(desc(adminAuditLogs.createdAt))
              .limit(limit)
          : await baseQuery
              .orderBy(desc(adminAuditLogs.createdAt))
              .limit(limit);

    // If both action & search are provided, refine in-memory to keep Drizzle typing minimal.
    const filtered =
      action && action !== "all" && search
        ? rows.filter((r) => {
            const q = search.toLowerCase();
            return (
              r.adminEmail.toLowerCase().includes(q) ||
              (r.targetEmail ?? "").toLowerCase().includes(q) ||
              r.action.toLowerCase().includes(q)
            );
          })
        : rows;

    return {
      migrationNeeded: false,
      logs: filtered.map((r) => ({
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
