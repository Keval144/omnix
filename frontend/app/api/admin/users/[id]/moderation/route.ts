import { eq } from "drizzle-orm";
import { z } from "zod";
import { session as sessionTable, user as userTable } from "@/drizzle/schema";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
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

  // Prevent admins from accidentally locking themselves out or banning another admin.
  if (id === guard.admin.id && payload.action === "ban") {
    return adminJson(
      { error: "You cannot ban your own admin account." },
      { status: 400 },
    );
  }

  const [target] = await db
    .select({ id: userTable.id, role: userTable.role })
    .from(userTable)
    .where(eq(userTable.id, id))
    .limit(1);

  if (!target) {
    return adminJson({ error: "User not found" }, { status: 404 });
  }

  if (target.role === "admin" && payload.action === "ban") {
    return adminJson(
      { error: "Cannot ban another admin account from the dashboard." },
      { status: 400 },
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
      await db
        .update(userTable)
        .set({
          banned: true,
          banReason: payload.reason || "Suspended by administrator",
          banExpires: expiresAt,
        })
        .where(eq(userTable.id, id));
      await db.delete(sessionTable).where(eq(sessionTable.userId, id));
      console.info(
        JSON.stringify({
          event: "admin_moderation",
          adminId: guard.admin.id,
          action: "ban",
          targetUserId: id,
          reason: payload.reason || null,
          expiresAt,
        }),
      );
      return adminJson({ ok: true, banned: true, banExpires: expiresAt });
    }

    if (payload.action === "unban") {
      await db
        .update(userTable)
        .set({ banned: false, banReason: null, banExpires: null })
        .where(eq(userTable.id, id));
      console.info(
        JSON.stringify({
          event: "admin_moderation",
          adminId: guard.admin.id,
          action: "unban",
          targetUserId: id,
        }),
      );
      return adminJson({ ok: true, banned: false });
    }

    // revoke_sessions
    await db.delete(sessionTable).where(eq(sessionTable.userId, id));
    console.info(
      JSON.stringify({
        event: "admin_moderation",
        adminId: guard.admin.id,
        action: "revoke_sessions",
        targetUserId: id,
      }),
    );
    return adminJson({ ok: true, revoked: true });
  } catch {
    return adminJson({ error: "Moderation action failed" }, { status: 500 });
  }
}
