import { eq } from "drizzle-orm";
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

const ModerationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ban"),
    reason: z.string().trim().max(300).optional(),
    expiresInHours: z
      .number()
      .int()
      .positive()
      .max(24 * 365 * 5)
      .nullable()
      .optional(),
  }),
  z.object({
    action: z.literal("unban"),
  }),
  z.object({
    action: z.literal("revoke_sessions"),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!id || id.length > 128) {
    return adminJson({ error: "Invalid user ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return adminJson({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ModerationSchema.safeParse(body);
  if (!parsed.success) {
    return adminJson({ error: "Invalid moderation payload" }, { status: 400 });
  }

  const payload = parsed.data;

  if (id === guard.admin.id && payload.action === "ban") {
    return adminJson(
      { error: "You cannot ban your own account." },
      { status: 400 },
    );
  }

  const [target] = await db
    .select({ id: userTable.id, email: userTable.email, role: userTable.role })
    .from(userTable)
    .where(eq(userTable.id, id))
    .limit(1);

  if (!target) {
    return adminJson({ error: "User not found" }, { status: 404 });
  }

  // Nobody can moderate a superadmin account.
  if (target.role === "superadmin" && id !== guard.admin.id) {
    return adminJson(
      { error: "Superadmin accounts cannot be banned or modified." },
      { status: 403 },
    );
  }

  // Regular admins cannot ban/revoke other admins; only superadmin can.
  if (target.role === "admin" && !guard.admin.isSuperAdmin) {
    return adminJson(
      { error: "Only a superadmin can moderate admin accounts." },
      { status: 403 },
    );
  }

  try {
    if (payload.action === "ban") {
      const expiresAt =
        typeof payload.expiresInHours === "number"
          ? new Date(
              Date.now() + payload.expiresInHours * 3600_000,
            ).toISOString()
          : null;
      const reason = payload.reason || "Suspended by administrator";
      await db
        .update(userTable)
        .set({ banned: true, banReason: reason, banExpires: expiresAt })
        .where(eq(userTable.id, id));
      await db.delete(sessionTable).where(eq(sessionTable.userId, id));
      await Promise.all([
        invalidateAdminRedisCache("users:"),
        invalidateAdminRedisCache("overview:"),
        invalidateAdminRedisCache(`user:${id}`),
        invalidateFastApiUserOkCache([id]),
      ]);

      await recordAdminAudit({
        adminId: guard.admin.id,
        adminEmail: guard.admin.email,
        action: "ban",
        targetUserId: id,
        targetEmail: target.email,
        details: { reason, expiresAt, targetRole: target.role ?? "user" },
      });
      void notifyModerationDiscord({
        title: "User Banned",
        adminEmail: guard.admin.email,
        target: target.email,
        detail: `Reason: ${reason}${expiresAt ? ` · Expires: ${expiresAt}` : " · Permanent"}`,
        color: 0xef4444,
      });

      return adminJson({ ok: true, banned: true, banExpires: expiresAt });
    }

    if (payload.action === "unban") {
      await db
        .update(userTable)
        .set({ banned: false, banReason: null, banExpires: null })
        .where(eq(userTable.id, id));
      await Promise.all([
        invalidateAdminRedisCache("users:"),
        invalidateAdminRedisCache("overview:"),
        invalidateAdminRedisCache(`user:${id}`),
        invalidateFastApiUserOkCache([id]),
      ]);

      await recordAdminAudit({
        adminId: guard.admin.id,
        adminEmail: guard.admin.email,
        action: "unban",
        targetUserId: id,
        targetEmail: target.email,
      });
      void notifyModerationDiscord({
        title: "User Unbanned",
        adminEmail: guard.admin.email,
        target: target.email,
        color: 0x10b981,
      });

      return adminJson({ ok: true, banned: false });
    }

    // revoke_sessions
    await db.delete(sessionTable).where(eq(sessionTable.userId, id));
    await recordAdminAudit({
      adminId: guard.admin.id,
      adminEmail: guard.admin.email,
      action: "revoke_sessions",
      targetUserId: id,
      targetEmail: target.email,
    });
    return adminJson({ ok: true, revoked: true });
  } catch {
    return adminJson({ error: "Moderation action failed" }, { status: 500 });
  }
}
