import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import {
  type AdminUserFilter,
  type AdminUserSort,
  getAdminUsers,
} from "@/lib/admin/queries";

const VALID_FILTERS = new Set<AdminUserFilter>([
  "all",
  "active",
  "banned",
  "admin",
  "google",
  "github",
  "credential",
]);
const VALID_SORTS = new Set<AdminUserSort>([
  "newest",
  "tokens",
  "tokens24h",
  "projects",
]);

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const { searchParams } = request.nextUrl;
  const search = searchParams.get("search") ?? "";
  const rawFilter = (searchParams.get("filter") ?? "all") as AdminUserFilter;
  const rawSort = (searchParams.get("sort") ?? "newest") as AdminUserSort;
  const page = Number.parseInt(searchParams.get("page") ?? "1", 10) || 1;
  const pageSize =
    Number.parseInt(searchParams.get("pageSize") ?? "25", 10) || 25;
  const cursor = searchParams.get("cursor");

  const filter: AdminUserFilter = VALID_FILTERS.has(rawFilter)
    ? rawFilter
    : "all";
  const sort: AdminUserSort = VALID_SORTS.has(rawSort) ? rawSort : "newest";

  try {
    const data = await getAdminUsers({
      search,
      filter,
      sort,
      page,
      pageSize,
      cursor,
    });
    return adminJson(data);
  } catch {
    return adminJson({ error: "Failed to load users" }, { status: 500 });
  }
}
