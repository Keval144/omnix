import type { NextRequest } from "next/server";
import { type AdminAuditSortDir, getAdminAuditLogs } from "@/lib/admin/audit";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const sp = request.nextUrl.searchParams;
  const action = sp.get("action") ?? "all";
  const search = sp.get("search") ?? "";
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  const sortDir: AdminAuditSortDir =
    sp.get("sortDir") === "asc" ? "asc" : "desc";
  const limit = Number.parseInt(sp.get("limit") ?? "150", 10) || 150;

  try {
    const data = await getAdminAuditLogs({
      action,
      search,
      from,
      to,
      sortDir,
      limit,
    });
    return adminJson(data);
  } catch {
    return adminJson({ error: "Failed to load audit logs" }, { status: 500 });
  }
}
