import "server-only";

import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { cache } from "react";
import { user as userTable } from "@/drizzle/schema";
import { db } from "@/lib/db";
import { getSession } from "@/lib/get-session";

export type AdminRole = "admin" | "superadmin";

export interface VerifiedAdmin {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: AdminRole;
  isSuperAdmin: boolean;
}

export interface ImpersonationState {
  active: boolean;
  impersonatedBy: string | null;
  adminEmail: string | null;
  adminName: string | null;
}

export function isAdminRole(
  role: string | null | undefined,
): role is AdminRole {
  return role === "admin" || role === "superadmin";
}

export function isBanActive(
  banned: boolean | null | undefined,
  banExpires: string | null | undefined,
): boolean {
  if (!banned) return false;
  if (!banExpires) return true;
  const exp = new Date(banExpires);
  return Number.isNaN(exp.getTime()) || exp.getTime() > Date.now();
}

export interface UserBanState {
  banned: boolean;
  reason: string | null;
  expiresAt: string | null;
}

export const getUserBanState = cache(
  async (userId: string): Promise<UserBanState> => {
    if (!userId) return { banned: false, reason: null, expiresAt: null };
    try {
      const [row] = await db
        .select({
          banned: userTable.banned,
          banReason: userTable.banReason,
          banExpires: userTable.banExpires,
        })
        .from(userTable)
        .where(eq(userTable.id, userId))
        .limit(1);

      if (!row || !isBanActive(row.banned, row.banExpires)) {
        return { banned: false, reason: null, expiresAt: null };
      }

      return {
        banned: true,
        reason: row.banReason ?? null,
        expiresAt: row.banExpires ?? null,
      };
    } catch {
      return { banned: false, reason: null, expiresAt: null };
    }
  },
);

export const getUserAdminRoleInDb = cache(
  async (userId: string): Promise<AdminRole | null> => {
    if (!userId) return null;
    try {
      const [row] = await db
        .select({
          role: userTable.role,
          banned: userTable.banned,
          banExpires: userTable.banExpires,
        })
        .from(userTable)
        .where(eq(userTable.id, userId))
        .limit(1);

      if (!row || !isAdminRole(row.role)) return null;
      if (isBanActive(row.banned, row.banExpires)) return null;
      return row.role;
    } catch {
      return null;
    }
  },
);

export async function isUserAdminInDb(userId: string): Promise<boolean> {
  return (await getUserAdminRoleInDb(userId)) !== null;
}

export function getSessionImpersonatedBy(
  sessionObj: { impersonatedBy?: string | null } | null | undefined,
): string | null {
  const val = sessionObj?.impersonatedBy;
  return typeof val === "string" && val.length > 0 ? val : null;
}

export async function getImpersonationStateFromSession(
  impersonatedBy: string | null | undefined,
): Promise<ImpersonationState> {
  if (!impersonatedBy) {
    return {
      active: false,
      impersonatedBy: null,
      adminEmail: null,
      adminName: null,
    };
  }
  try {
    const [adminRow] = await db
      .select({
        name: userTable.name,
        email: userTable.email,
        role: userTable.role,
        banned: userTable.banned,
        banExpires: userTable.banExpires,
      })
      .from(userTable)
      .where(eq(userTable.id, impersonatedBy))
      .limit(1);

    const stillActiveAdmin =
      adminRow != null &&
      isAdminRole(adminRow.role) &&
      !isBanActive(adminRow.banned, adminRow.banExpires);

    if (!stillActiveAdmin || !adminRow) {
      return {
        active: false,
        impersonatedBy: null,
        adminEmail: null,
        adminName: null,
      };
    }

    return {
      active: true,
      impersonatedBy,
      adminEmail: adminRow.email,
      adminName: adminRow.name,
    };
  } catch {
    return {
      active: false,
      impersonatedBy: null,
      adminEmail: null,
      adminName: null,
    };
  }
}

export const getVerifiedAdmin = cache(
  async (): Promise<VerifiedAdmin | null> => {
    const session = await getSession();
    if (!session?.user?.id) return null;
    if (
      getSessionImpersonatedBy(
        session.session as { impersonatedBy?: string | null },
      )
    ) {
      return null;
    }

    const role = await getUserAdminRoleInDb(session.user.id);
    if (!role) return null;

    return {
      id: session.user.id,
      name: session.user.name ?? "",
      email: session.user.email ?? "",
      image: session.user.image ?? null,
      role,
      isSuperAdmin: role === "superadmin",
    };
  },
);

export async function requireAdminPage(): Promise<VerifiedAdmin> {
  const admin = await getVerifiedAdmin();
  if (!admin) {
    notFound();
  }
  return admin;
}

export async function requireAdminApi(): Promise<
  { ok: true; admin: VerifiedAdmin } | { ok: false; response: NextResponse }
> {
  const session = await getSession();
  if (!session?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "private, no-store" } },
      ),
    };
  }
  if (
    getSessionImpersonatedBy(
      session.session as { impersonatedBy?: string | null },
    )
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Stop impersonating and return to your admin account to perform admin actions.",
        },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      ),
    };
  }

  const role = await getUserAdminRoleInDb(session.user.id);
  if (!role) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden" },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      ),
    };
  }

  return {
    ok: true,
    admin: {
      id: session.user.id,
      name: session.user.name ?? "",
      email: session.user.email ?? "",
      image: session.user.image ?? null,
      role,
      isSuperAdmin: role === "superadmin",
    },
  };
}

export function adminJson(data: unknown, init?: { status?: number }) {
  return NextResponse.json(data, {
    status: init?.status ?? 200,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
