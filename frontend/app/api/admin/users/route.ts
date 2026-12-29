import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import {
  type AdminUserFilter,
  type AdminUserProjectsFilter,
  type AdminUserRoleFilter,
  type AdminUserSort,
  type AdminUserSortDir,
  type AdminUserVerifiedFilter,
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
  "name",
  "tokens",
  "tokens24h",
  "projects",
  "lastSeen",
]);
const VALID_VERIFIED = new Set<AdminUserVerifiedFilter>([
  "all",
  "verified",
  "unverified",
]);
const VALID_PROJECTS = new Set<AdminUserProjectsFilter>(["all", "yes", "no"]);
const VALID_ROLES = new Set<AdminUserRoleFilter>([
  "all",
  "user",
  "admin",
  "superadmin",
]);

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const { searchParams } = request.nextUrl;
  const search = searchParams.get("search") ?? "";
  const rawFilter = (searchParams.get("filter") ?? "all") as AdminUserFilter;
  const rawSort = (searchParams.get("sort") ?? "newest") as AdminUserSort;
  const rawSortDir = searchParams.get("sortDir");
  const rawVerified = (searchParams.get("verified") ??
    "all") as AdminUserVerifiedFilter;
  const rawHasProjects = (searchParams.get("hasProjects") ??
    "all") as AdminUserProjectsFilter;
  const rawRole = (searchParams.get("role") ?? "all") as AdminUserRoleFilter;
  const page = Number.parseInt(searchParams.get("page") ?? "1", 10) || 1;
  const pageSize =
    Number.parseInt(searchParams.get("pageSize") ?? "10", 10) || 10;
  const cursor = searchParams.get("cursor");

  const filter: AdminUserFilter = VALID_FILTERS.has(rawFilter)
    ? rawFilter
    : "all";
  const sort: AdminUserSort = VALID_SORTS.has(rawSort) ? rawSort : "newest";
  const sortDir: AdminUserSortDir = rawSortDir === "asc" ? "asc" : "desc";
  const verified: AdminUserVerifiedFilter = VALID_VERIFIED.has(rawVerified)
    ? rawVerified
    : "all";
  const hasProjects: AdminUserProjectsFilter = VALID_PROJECTS.has(
    rawHasProjects,
  )
    ? rawHasProjects
    : "all";
  const role: AdminUserRoleFilter = VALID_ROLES.has(rawRole) ? rawRole : "all";

  try {
    const data = await getAdminUsers({
      search,
      filter,
      sort,
      sortDir,
      verified,
      hasProjects,
      role,
      page,
      pageSize,
      cursor,
    });
    return adminJson(data);
  } catch {
    return adminJson({ error: "Failed to load users" }, { status: 500 });
  }
}
