import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { getAdminTokenAnalytics } from "@/lib/admin/queries";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const days = Number.parseInt(
    request.nextUrl.searchParams.get("days") ?? "30",
    10,
  );
  try {
    const data = await getAdminTokenAnalytics(
      Number.isFinite(days) ? days : 30,
    );
    return adminJson(data);
  } catch {
    return adminJson(
      { error: "Failed to load token analytics" },
      { status: 500 },
    );
  }
}
