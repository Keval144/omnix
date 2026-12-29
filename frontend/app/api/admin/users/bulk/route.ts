import { inArray } from "drizzle-orm";
import { z } from "zod";
import { session as sessionTable, user as userTable } from "@/drizzle/schema";
import { notifyModerationDiscord } from "@/lib/admin/alerts";
import { recordAdminAudit } from "@/lib/admin/audit";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import {
  invalidateAdminRedisCache,
  invalidateFastApiUserOkCache,
} from "@/lib/admin/redis-cache";
import { db } from "@/lib/db";

const BulkSchema = z.object({
  action: z.enum(["revoke_sessions", "ban", "unban"]),
  userIds: z.array(z.string().trim().min(1).max(128)).min(1).max(100),
  reason: z.string().trim().max(300).optional(),
  expiresInHours: z
    .number()
    .int()
    .positive()
    .max(24 * 365 * 5)
    .nullable()
    .optional(),
});

export async function POST(request: Request) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return adminJson({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = BulkSchema.safeParse(body);
  if (!parsed.success) {
    return adminJson({ error: "Invalid bulk action payload" }, { status: 400 });
  }

  const { action, userIds, reason, expiresInHours } = parsed.data;
  const uniqueIds = Array.from(new Set(userIds));

  const targets = await db
    .select({ id: userTable.id, email: userTable.email, role: userTable.role })
    .from(userTable)
    .where(inArray(userTable.id, uniqueIds));

  const allowedIds: string[] = [];
  const skipped: Array<{ id: string; reason: string }> = [];

  for (const t of targets) {
    if (t.role === "superadmin" && t.id !== guard.admin.id) {
      skipped.push({ id: t.id, reason: "superadmin protected" });
      continue;
    }
    if (t.role === "admin" && !guard.admin.isSuperAdmin) {
      skipped.push({ id: t.id, reason: "admin requires superadmin" });
      continue;
    }
    if (action === "ban" && t.id === guard.admin.id) {
      skipped.push({ id: t.id, reason: "cannot ban self" });
      continue;
    }
    allowedIds.push(t.id);
  }

  if (allowedIds.length === 0) {
    return adminJson(
      {
        error: "No selected users are eligible for this action.",
        skipped,
      },
      { status: 400 },
    );
  }

  try {
    if (action === "revoke_sessions") {
      await db
        .delete(sessionTable)
        .where(inArray(sessionTable.userId, allowedIds));
    } else if (action === "ban") {
      const expiresAt =
        typeof expiresInHours === "number"
          ? new Date(Date.now() + expiresInHours * 3600_000).toISOString()
          : null;
      await db
        .update(userTable)
        .set({
          banned: true,
          banReason: reason || "Bulk suspension by administrator",
          banExpires: expiresAt,
        })
        .where(inArray(userTable.id, allowedIds));
      await db
        .delete(sessionTable)
        .where(inArray(sessionTable.userId, allowedIds));
      await Promise.all([
        invalidateAdminRedisCache("users:"),
        invalidateAdminRedisCache("overview:"),
        invalidateFastApiUserOkCache(allowedIds),
      ]);
    } else {
      await db
        .update(userTable)
        .set({ banned: false, banReason: null, banExpires: null })
        .where(inArray(userTable.id, allowedIds));
      await Promise.all([
        invalidateAdminRedisCache("users:"),
        invalidateAdminRedisCache("overview:"),
        invalidateFastApiUserOkCache(allowedIds),
      ]);
    }

    await recordAdminAudit({
      adminId: guard.admin.id,
      adminEmail: guard.admin.email,
      action: `bulk_${action}`,
      details: {
        count: allowedIds.length,
        skippedCount: skipped.length,
        reason: reason ?? null,
        userIds: allowedIds.slice(0, 50),
      },
    });

    if (action === "ban") {
      void notifyModerationDiscord({
        title: `Bulk Ban (${allowedIds.length} users)`,
        adminEmail: guard.admin.email,
        target: `${allowedIds.length} accounts`,
        detail: reason || "Bulk suspension by administrator",
        color: 0xef4444,
      });
    }

    return adminJson({
      ok: true,
      affected: allowedIds.length,
      skipped,
    });
  } catch {
    return adminJson({ error: "Bulk action failed" }, { status: 500 });
  }
}
