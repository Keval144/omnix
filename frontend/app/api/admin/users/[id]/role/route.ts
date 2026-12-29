import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { user as userTable } from "@/drizzle/schema";
import { notifyModerationDiscord } from "@/lib/admin/alerts";
import { recordAdminAudit } from "@/lib/admin/audit";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { invalidateAdminRedisCache } from "@/lib/admin/redis-cache";
import { db } from "@/lib/db";

const RoleSchema = z.object({
  role: z.enum(["admin", "user"]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  if (!guard.admin.isSuperAdmin) {
    return adminJson(
      { error: "Only a superadmin can grant or revoke admin roles." },
      { status: 403 },
    );
  }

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

  const parsed = RoleSchema.safeParse(body);
  if (!parsed.success) {
    return adminJson({ error: "Invalid role payload" }, { status: 400 });
  }

  const { role } = parsed.data;

  const [target] = await db
    .select({ id: userTable.id, email: userTable.email, role: userTable.role })
    .from(userTable)
    .where(eq(userTable.id, id))
    .limit(1);

  if (!target) {
    return adminJson({ error: "User not found" }, { status: 404 });
  }

  // Superadmin accounts can NEVER be demoted from the API or UI.
  if (target.role === "superadmin") {
    return adminJson(
      { error: "Superadmin accounts cannot be demoted or modified." },
      { status: 403 },
    );
  }

  if (id === guard.admin.id && role !== "admin") {
    return adminJson(
      { error: "You cannot remove your own admin access." },
      { status: 400 },
    );
  }

  if (target.role === "admin" && role === "user") {
    const [adminCountRow] = await db
      .select({ value: count() })
      .from(userTable)
      .where(eq(userTable.role, "admin"));
    const [superCountRow] = await db
      .select({ value: count() })
      .from(userTable)
      .where(eq(userTable.role, "superadmin"));
    if (
      Number(adminCountRow?.value ?? 0) + Number(superCountRow?.value ?? 0) <=
      1
    ) {
      return adminJson(
        { error: "Cannot demote the last remaining privileged account." },
        { status: 400 },
      );
    }
  }

  try {
    await db.update(userTable).set({ role }).where(eq(userTable.id, id));
    await Promise.all([
      invalidateAdminRedisCache("users:"),
      invalidateAdminRedisCache("overview:"),
      invalidateAdminRedisCache(`user:${id}`),
    ]);

    await recordAdminAudit({
      adminId: guard.admin.id,
      adminEmail: guard.admin.email,
      action: "role_change",
      targetUserId: id,
      targetEmail: target.email,
      details: { previousRole: target.role ?? "user", newRole: role },
    });

    void notifyModerationDiscord({
      title: role === "admin" ? "Admin Role Granted" : "Admin Role Removed",
      adminEmail: guard.admin.email,
      target: target.email,
      detail: `${target.role ?? "user"} -> ${role}`,
      color: role === "admin" ? 0x6366f1 : 0xf59e0b,
    });

    return adminJson({ ok: true, role });
  } catch {
    return adminJson({ error: "Failed to update user role" }, { status: 500 });
  }
}
