import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { getPostHogRecordings } from "@/lib/admin/posthog";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const limit = Number.parseInt(
    request.nextUrl.searchParams.get("limit") ?? "25",
    10,
  );
  const distinctId =
    request.nextUrl.searchParams.get("distinct_id") ?? undefined;
  const data = await getPostHogRecordings({
    limit: Number.isFinite(limit) ? limit : 25,
    distinctId,
  });
  return adminJson(data);
}
