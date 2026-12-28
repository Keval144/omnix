import "server-only";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { user as userTable } from "@/drizzle/schema";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export interface VerifiedAdmin {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export async function isUserAdminInDb(userId: string): Promise<boolean> {
  if (!userId) return false;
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

    if (!row || row.role !== "admin") return false;
    if (row.banned) {
      if (!row.banExpires) return false;
      const exp = new Date(row.banExpires);
      if (Number.isNaN(exp.getTime()) || exp.getTime() > Date.now()) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function getVerifiedAdmin(): Promise<VerifiedAdmin | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) return null;

  const isAdmin = await isUserAdminInDb(session.user.id);
  if (!isAdmin) return null;

  return {
    id: session.user.id,
    name: session.user.name ?? "",
    email: session.user.email ?? "",
    image: session.user.image ?? null,
  };
}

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
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "private, no-store" } },
      ),
    };
  }

  const isAdmin = await isUserAdminInDb(session.user.id);
  if (!isAdmin) {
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
