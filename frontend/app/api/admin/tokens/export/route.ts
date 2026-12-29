import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { buildCsv, csvResponse } from "@/lib/admin/csv";
import { getAdminTokenAnalytics } from "@/lib/admin/queries";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const days =
    Number.parseInt(request.nextUrl.searchParams.get("days") ?? "30", 10) || 30;

  try {
    const data = await getAdminTokenAnalytics(days);
    const csv = buildCsv(
      [
        "User ID",
        "Name",
        "Email",
        "Status",
        "Tokens (1h)",
        "Tokens (24h)",
        `Tokens (${data.days}d)`,
        "Requests",
        "Flagged",
        "Flag Reason",
      ],
      data.topUsers.map((u) => [
        u.userId,
        u.name,
        u.email,
        u.banned ? "banned" : "active",
        u.tokens1h,
        u.tokens24h,
        u.tokensInRange,
        u.requestsInRange,
        u.flagged ? "true" : "false",
        u.flagReason ?? "",
      ]),
    );

    const stamp = new Date().toISOString().slice(0, 10);
    return csvResponse(csv, `omnix-token-usage-${data.days}d-${stamp}.csv`);
  } catch {
    return adminJson(
      { error: "Failed to export token usage CSV" },
      { status: 500 },
    );
  }
}
