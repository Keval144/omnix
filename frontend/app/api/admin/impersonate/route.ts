import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { user as userTable } from "@/drizzle/schema";
import { recordAdminAudit } from "@/lib/admin/audit";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

const ImpersonateSchema = z.object({
  userId: z.string().trim().min(1).max(128),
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

  const parsed = ImpersonateSchema.safeParse(body);
  if (!parsed.success) {
    return adminJson({ error: "Invalid user ID" }, { status: 400 });
  }

  const targetUserId = parsed.data.userId;
  if (targetUserId === guard.admin.id) {
    return adminJson(
      { error: "You are already signed in as this account." },
      { status: 400 },
    );
  }

  const [target] = await db
    .select({
      id: userTable.id,
      email: userTable.email,
      name: userTable.name,
      role: userTable.role,
      banned: userTable.banned,
    })
    .from(userTable)
    .where(eq(userTable.id, targetUserId))
    .limit(1);

  if (!target) {
    return adminJson({ error: "User not found" }, { status: 404 });
  }
  if (target.banned) {
    return adminJson(
      { error: "Cannot impersonate a banned user." },
      { status: 400 },
    );
  }
  if (target.role === "superadmin") {
    return adminJson(
      { error: "Superadmin accounts cannot be impersonated." },
      { status: 403 },
    );
  }
  if (target.role === "admin" && !guard.admin.isSuperAdmin) {
    return adminJson(
      { error: "Only a superadmin can impersonate an admin account." },
      { status: 403 },
    );
  }

  try {
    await auth.api.impersonateUser({
      body: { userId: targetUserId },
      headers: await headers(),
    });
    await recordAdminAudit({
      adminId: guard.admin.id,
      adminEmail: guard.admin.email,
      action: "impersonate_start",
      targetUserId,
      targetEmail: target.email,
    });
    return adminJson({
      ok: true,
      user: { id: target.id, email: target.email, name: target.name },
    });
  } catch (err) {
    const status =
      typeof (err as { statusCode?: unknown })?.statusCode === "number"
        ? (err as { statusCode: number }).statusCode
        : 500;
    const message =
      err instanceof Error && err.message
        ? err.message
        : "Failed to impersonate user";
    return adminJson({ error: message }, { status });
  }
}
