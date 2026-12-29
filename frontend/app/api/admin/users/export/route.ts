import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { buildCsv, csvResponse } from "@/lib/admin/csv";
import {
  type AdminUserFilter,
  type AdminUserListItem,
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

const MAX_EXPORT_ROWS = 5000;
const EXPORT_PAGE_SIZE = 100;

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
    const collected: AdminUserListItem[] = [];
    let page = 1;
    let totalPages = 1;

    while (page <= totalPages && collected.length < MAX_EXPORT_ROWS) {
      const batch = await getAdminUsers({
        search,
        filter,
        sort,
        sortDir,
        verified,
        hasProjects,
        role,
        page,
        pageSize: EXPORT_PAGE_SIZE,
      });
      collected.push(...batch.users);
      totalPages = batch.totalPages;
      if (batch.users.length === 0) break;
      page += 1;
    }

    const csv = buildCsv(
      [
        "ID",
        "Name",
        "Email",
        "Email Verified",
        "Role",
        "Status",
        "Ban Reason",
        "Ban Expires",
        "Auth Providers",
        "Projects",
        "Datasets",
        "Notebooks",
        "Tokens (24h)",
        "Tokens (7d)",
        "Tokens (All-Time)",
        "Joined At",
        "Last Seen At",
      ],
      collected
        .slice(0, MAX_EXPORT_ROWS)
        .map((u) => [
          u.id,
          u.name,
          u.email,
          u.emailVerified ? "true" : "false",
          u.role ?? "user",
          u.banned ? "banned" : "active",
          u.banReason ?? "",
          u.banExpires ?? "",
          u.providers.join("|") || "email",
          u.projectsCount,
          u.datasetsCount,
          u.notebooksCount,
          u.tokens24h,
          u.tokens7d,
          u.tokensAllTime,
          u.createdAt,
          u.lastSeenAt ?? "",
        ]),
    );

    const stamp = new Date().toISOString().slice(0, 10);
    return csvResponse(
      csv,
      `omnix-users-${filter}-${sort}-${sortDir}-${stamp}.csv`,
    );
  } catch {
    return adminJson({ error: "Failed to export users CSV" }, { status: 500 });
  }
}
