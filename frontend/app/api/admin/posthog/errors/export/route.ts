import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { buildCsv, csvResponse } from "@/lib/admin/csv";
import { getPostHogExceptions } from "@/lib/admin/posthog";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const days =
    Number.parseInt(request.nextUrl.searchParams.get("days") ?? "30", 10) || 30;

  const data = await getPostHogExceptions(days);
  if (!data.configured) {
    return adminJson(
      { error: data.error ?? "PostHog is not configured" },
      { status: 503 },
    );
  }
  if (data.error) {
    return adminJson({ error: data.error }, { status: 502 });
  }

  const csv = buildCsv(
    ["Error Message", "Events", "Affected Users", "Last Seen", "Session ID"],
    data.exceptions.map((ex) => [
      ex.message,
      ex.count,
      ex.users,
      ex.lastSeen,
      ex.sampleSessionId ?? "",
    ]),
  );

  const stamp = new Date().toISOString().slice(0, 10);
  return csvResponse(csv, `omnix-errors-${days}d-${stamp}.csv`);
}
