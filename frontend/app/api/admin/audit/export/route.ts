import type { NextRequest } from "next/server";
import { getAdminAuditLogs } from "@/lib/admin/audit";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { buildCsv, csvResponse } from "@/lib/admin/csv";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const action = request.nextUrl.searchParams.get("action") ?? "all";
  const search = request.nextUrl.searchParams.get("search") ?? "";

  try {
    const { logs, migrationNeeded } = await getAdminAuditLogs({
      action,
      search,
      limit: 500,
    });
    if (migrationNeeded) {
      return adminJson(
        { error: "Run Alembic migration to create admin_audit_logs first." },
        { status: 503 },
      );
    }

    const csv = buildCsv(
      ["Timestamp", "Admin", "Action", "Target Email", "Target ID", "Details"],
      logs.map((l) => [
        l.createdAt,
        l.adminEmail,
        l.action,
        l.targetEmail ?? "",
        l.targetUserId ?? "",
        l.details ? JSON.stringify(l.details) : "",
      ]),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    return csvResponse(csv, `omnix-audit-logs-${stamp}.csv`);
  } catch {
    return adminJson({ error: "Failed to export audit logs" }, { status: 500 });
  }
}
