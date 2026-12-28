import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { getPostHogAnalytics } from "@/lib/admin/posthog";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const days = Number.parseInt(
    request.nextUrl.searchParams.get("days") ?? "30",
    10,
  );
  const data = await getPostHogAnalytics(Number.isFinite(days) ? days : 30);
  return adminJson(data);
}
