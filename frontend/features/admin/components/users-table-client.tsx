"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  Loader2,
  LogOut,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/shadcn-ui/avatar";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import { Input } from "@/components/shadcn-ui/input";
import { Skeleton } from "@/components/shadcn-ui/skeleton";
import {
  formatNumber,
  formatRelativeDate,
} from "@/features/admin/components/admin-primitives";
import type {
  AdminUserFilter,
  AdminUserListItem,
  AdminUserProjectsFilter,
  AdminUserRoleFilter,
  AdminUserSort,
  AdminUserSortDir,
  AdminUserVerifiedFilter,
} from "@/lib/admin/queries";
import { clearAuthTokenCache } from "@/lib/api";

const FILTER_OPTIONS: Array<{ value: AdminUserFilter; label: string }> = [
  { value: "all", label: "All Users" },
  { value: "active", label: "Active" },
  { value: "banned", label: "Banned" },
  { value: "admin", label: "Admins" },
  { value: "google", label: "Google" },
  { value: "github", label: "GitHub" },
  { value: "credential", label: "Email" },
];

const PAGE_SIZE_PRESETS = [10, 15, 20] as const;

const USERS_CACHE_TTL_MS = 30_000;
const usersQueryCache = new Map<
  string,
  {
    expiresAt: number;
    data: {
      users: AdminUserListItem[];
      total: number;
      totalPages: number;
      page: number;
      nextCursor: string | null;
    };
  }
>();

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function renderBanStatusBadge(u: AdminUserListItem) {
  if (!u.banned) {
    return (
      <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
        Active
      </span>
    );
  }
  if (!u.banExpires) {
    return (
      <span
        title={u.banReason ? `Permanent ban: ${u.banReason}` : "Permanent ban"}
        className="rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive"
      >
        Banned
      </span>
    );
  }
  const exp = new Date(u.banExpires);
  const valid = !Number.isNaN(exp.getTime());
  const expired = valid && exp.getTime() <= Date.now();
  const formatted = valid ? exp.toLocaleString() : u.banExpires;
  const shortDate = valid
    ? new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
      }).format(exp)
    : u.banExpires;
  const tip = [
    expired ? "Ban expired" : `Banned until ${formatted}`,
    u.banReason ? `Reason: ${u.banReason}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  if (expired) {
    return (
      <span
        title={tip}
        className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400"
      >
        Ban expired
      </span>
    );
  }
  return (
    <span
      title={tip}
      className="rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive"
    >
      Banned · {shortDate}
    </span>
  );
}

export function UsersTableClient({
  initialUsers,
  initialTotal,
  initialTotalPages,
  initialNextCursor = null,
  currentAdminId,
  currentAdminIsSuperAdmin = false,
}: {
  initialUsers: AdminUserListItem[];
  initialTotal: number;
  initialTotalPages: number;
  initialNextCursor?: string | null;
  currentAdminId: string;
  currentAdminIsSuperAdmin?: boolean;
}) {
  const [users, setUsers] = useState<AdminUserListItem[]>(initialUsers);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [customMode, setCustomMode] = useState(false);
  const [customSizeInput, setCustomSizeInput] = useState("10");
  const [nextCursor, setNextCursor] = useState<string | null>(
    initialNextCursor,
  );
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AdminUserFilter>("all");
  const [sort, setSort] = useState<AdminUserSort>("newest");
  const [sortDir, setSortDir] = useState<AdminUserSortDir>("desc");
  const [verifiedFilter, setVerifiedFilter] =
    useState<AdminUserVerifiedFilter>("all");
  const [projectsFilter, setProjectsFilter] =
    useState<AdminUserProjectsFilter>("all");
  const [roleFilter, setRoleFilter] = useState<AdminUserRoleFilter>("all");
  const [showSmartFilters, setShowSmartFilters] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkBanOpen, setBulkBanOpen] = useState(false);
  const [bulkReason, setBulkReason] = useState("");
  const sentinelRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const appendAbortRef = useRef<AbortController | null>(null);

  const activeSmartFilterCount =
    (verifiedFilter !== "all" ? 1 : 0) +
    (projectsFilter !== "all" ? 1 : 0) +
    (roleFilter !== "all" ? 1 : 0);

  const hasAnyFilter =
    Boolean(search.trim()) ||
    filter !== "all" ||
    activeSmartFilterCount > 0 ||
    sort !== "newest" ||
    sortDir !== "desc";

  const hasMore =
    sort === "newest" && sortDir === "desc"
      ? Boolean(nextCursor) || (page < totalPages && users.length < total)
      : page < totalPages && users.length < total;
  const allLoadedSelected =
    users.length > 0 && users.every((u) => selectedIds.has(u.id));

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      appendAbortRef.current?.abort();
    };
  }, []);

  const fetchUsers = useCallback(
    async (opts: {
      search: string;
      filter: AdminUserFilter;
      sort: AdminUserSort;
      sortDir: AdminUserSortDir;
      verified: AdminUserVerifiedFilter;
      hasProjects: AdminUserProjectsFilter;
      role: AdminUserRoleFilter;
      page: number;
      pageSize: number;
      cursor?: string | null;
      append: boolean;
    }) => {
      const qs = new URLSearchParams({
        search: opts.search,
        filter: opts.filter,
        sort: opts.sort,
        sortDir: opts.sortDir,
        verified: opts.verified,
        hasProjects: opts.hasProjects,
        role: opts.role,
        page: String(opts.page),
        pageSize: String(opts.pageSize),
      });
      if (
        opts.append &&
        opts.sort === "newest" &&
        opts.sortDir === "desc" &&
        opts.cursor
      ) {
        qs.set("cursor", opts.cursor);
      }
      const cacheKey = qs.toString();

      if (!opts.append) {
        appendAbortRef.current?.abort();
        const cached = usersQueryCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          abortRef.current?.abort();
          setLoading(false);
          setTotal(cached.data.total);
          setTotalPages(cached.data.totalPages);
          setPage(cached.data.page);
          setNextCursor(cached.data.nextCursor);
          setUsers(cached.data.users);
          setSelectedIds(new Set());
          return;
        }
      }

      let signal: AbortSignal;
      if (opts.append) {
        appendAbortRef.current?.abort();
        const controller = new AbortController();
        appendAbortRef.current = controller;
        signal = controller.signal;
        setLoadingMore(true);
      } else {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        signal = controller.signal;
        setLoading(true);
      }

      try {
        const res = await fetch(`/api/admin/users?${cacheKey}`, {
          signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          users: AdminUserListItem[];
          total: number;
          totalPages: number;
          page: number;
          nextCursor?: string | null;
        };
        const resolvedCursor = data.nextCursor ?? null;
        if (!opts.append) {
          if (usersQueryCache.size > 40) {
            const firstKey = usersQueryCache.keys().next().value;
            if (firstKey) usersQueryCache.delete(firstKey);
          }
          usersQueryCache.set(cacheKey, {
            expiresAt: Date.now() + USERS_CACHE_TTL_MS,
            data: { ...data, nextCursor: resolvedCursor },
          });
        }
        setTotal(data.total);
        setTotalPages(data.totalPages);
        setPage(data.page);
        setNextCursor(resolvedCursor);
        if (opts.append) {
          setUsers((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const next = data.users.filter((item) => !seen.has(item.id));
            return [...prev, ...next];
          });
        } else {
          setUsers(data.users);
          setSelectedIds(new Set());
        }
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
      } finally {
        if (!signal.aborted) {
          if (opts.append) {
            setLoadingMore(false);
          } else {
            setLoading(false);
          }
        }
      }
    },
    [],
  );

  // Debounced search/filter/sort refetch (skip initial mount).
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (!mounted) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => {
      void fetchUsers({
        search,
        filter,
        sort,
        sortDir,
        verified: verifiedFilter,
        hasProjects: projectsFilter,
        role: roleFilter,
        page: 1,
        pageSize,
        append: false,
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [
    search,
    filter,
    sort,
    sortDir,
    verifiedFilter,
    projectsFilter,
    roleFilter,
    pageSize,
    fetchUsers,
    mounted,
  ]);

  const applyPageSize = (nextSize: number) => {
    const clamped = Math.min(100, Math.max(1, Math.floor(nextSize)));
    setPageSize(clamped);
    setCustomSizeInput(String(clamped));
    setPage(1);
    setNextCursor(null);
    usersQueryCache.clear();
  };

  const handleCustomSizeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(customSizeInput, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
      toast.error("Enter a custom amount between 1 and 100");
      return;
    }
    applyPageSize(parsed);
  };

  const goToPage = (targetPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, targetPage));
    if (clamped === page && !loading) return;
    void fetchUsers({
      search,
      filter,
      sort,
      sortDir,
      verified: verifiedFilter,
      hasProjects: projectsFilter,
      role: roleFilter,
      page: clamped,
      pageSize,
      append: false,
    });
  };

  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return;
    void fetchUsers({
      search,
      filter,
      sort,
      sortDir,
      verified: verifiedFilter,
      hasProjects: projectsFilter,
      role: roleFilter,
      page: page + 1,
      pageSize,
      cursor: sort === "newest" && sortDir === "desc" ? nextCursor : null,
      append: true,
    });
  }, [
    loading,
    loadingMore,
    hasMore,
    fetchUsers,
    search,
    filter,
    sort,
    sortDir,
    verifiedFilter,
    projectsFilter,
    roleFilter,
    page,
    pageSize,
    nextCursor,
  ]);

  const handleSortColumn = (col: AdminUserSort) => {
    if (sort === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSort(col);
      setSortDir(col === "name" ? "asc" : "desc");
    }
  };

  const resetFilters = () => {
    setSearch("");
    setFilter("all");
    setVerifiedFilter("all");
    setProjectsFilter("all");
    setRoleFilter("all");
    setSort("newest");
    setSortDir("desc");
  };

  const renderSortIcon = (col: AdminUserSort) => {
    if (sort !== col) {
      return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-foreground" />
    ) : (
      <ArrowDown className="h-3 w-3 text-foreground" />
    );
  };

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allLoadedSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(users.map((u) => u.id)));
    }
  };

  const exportUsersCsv = (rows: AdminUserListItem[], filename: string) => {
    if (rows.length === 0) {
      toast.error("No users to export");
      return;
    }
    const headers = [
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
    ];
    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const u of rows) {
      lines.push(
        [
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
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}\r\n`], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportSelectedCsv = () => {
    const chosen = users.filter((u) => selectedIds.has(u.id));
    if (chosen.length === 0) return;
    exportUsersCsv(
      chosen,
      `omnix-selected-users-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    toast.success(`Exported ${chosen.length} selected user(s)`);
  };

  const exportLoadedCsv = () => {
    exportUsersCsv(
      users,
      `omnix-loaded-users-${sort}-${sortDir}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (users.length > 0) {
      toast.success(`Exported ${users.length} loaded user(s) as CSV`);
    }
  };

  const exportLoadedJson = () => {
    if (users.length === 0) {
      toast.error("No users to export");
      return;
    }
    const blob = new Blob([JSON.stringify(users, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `omnix-loaded-users-${sort}-${sortDir}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${users.length} loaded user(s) as JSON`);
  };

  const runBulkAction = async (
    action: "revoke_sessions" | "ban",
    reason?: string,
  ) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/users/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          userIds: ids,
          reason: reason?.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        affected?: number;
        skipped?: Array<{ id: string; reason: string }>;
      };
      if (!res.ok) {
        toast.error(data.error ?? "Bulk action failed");
        return;
      }
      const skipMsg =
        data.skipped && data.skipped.length > 0
          ? ` (${data.skipped.length} protected/skipped)`
          : "";
      toast.success(
        action === "ban"
          ? `Banned ${data.affected ?? 0} user(s)${skipMsg}`
          : `Revoked sessions for ${data.affected ?? 0} user(s)${skipMsg}`,
      );
      setBulkBanOpen(false);
      setBulkReason("");
      setSelectedIds(new Set());
      usersQueryCache.clear();
      void fetchUsers({
        search,
        filter,
        sort,
        sortDir,
        verified: verifiedFilter,
        hasProjects: projectsFilter,
        role: roleFilter,
        page: 1,
        pageSize,
        append: false,
      });
    } catch {
      toast.error("Network error running bulk action");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleImpersonate = async (target: AdminUserListItem) => {
    setImpersonatingId(target.id);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: target.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Failed to impersonate user");
        setImpersonatingId(null);
        return;
      }
      clearAuthTokenCache();
      toast.success(`Now viewing as ${target.email}`);
      window.location.assign("/dashboard");
    } catch {
      toast.error("Network error starting impersonation");
      setImpersonatingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search name, email, or user ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border bg-muted/40 p-0.5 sm:flex-wrap sm:overflow-visible">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFilter(opt.value)}
                className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  filter === opt.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Sort users"
              value={sort}
              onChange={(e) => {
                const next = e.target.value as AdminUserSort;
                setSort(next);
                setSortDir(next === "name" ? "asc" : "desc");
              }}
              className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:flex-none"
            >
              <option value="newest">Joined date</option>
              <option value="name">Name</option>
              <option value="lastSeen">Last seen</option>
              <option value="tokens24h">Tokens (24h)</option>
              <option value="tokens">Tokens (all-time)</option>
              <option value="projects">Projects</option>
            </select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setSortDir((prev) => (prev === "asc" ? "desc" : "asc"))
              }
              title={`Sort direction: ${sortDir === "asc" ? "Ascending" : "Descending"}`}
              aria-label={`Toggle sort direction (currently ${sortDir})`}
              className="h-8 cursor-pointer gap-1 px-2 text-xs"
            >
              {sortDir === "asc" ? (
                <ArrowUp className="h-3.5 w-3.5" />
              ) : (
                <ArrowDown className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline uppercase">{sortDir}</span>
            </Button>

            <Button
              type="button"
              variant={
                showSmartFilters || activeSmartFilterCount > 0
                  ? "secondary"
                  : "outline"
              }
              size="sm"
              onClick={() => setShowSmartFilters((v) => !v)}
              className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters
              {activeSmartFilterCount > 0 && (
                <span className="rounded-full bg-primary px-1.5 py-0.2 text-[10px] font-semibold text-primary-foreground">
                  {activeSmartFilterCount}
                </span>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={exportLoadedCsv}
              title="Export currently loaded & sorted rows as CSV"
              className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Loaded CSV
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={exportLoadedJson}
              title="Export currently loaded & sorted rows as JSON"
              className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON
            </Button>

            <a
              href={`/api/admin/users/export?${new URLSearchParams({
                search,
                filter,
                sort,
                sortDir,
                verified: verifiedFilter,
                hasProjects: projectsFilter,
                role: roleFilter,
              }).toString()}`}
              download
              title="Export all matching rows from server (up to 5,000)"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-input bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" />
              Export All CSV
            </a>
          </div>
        </div>
      </div>

      {(showSmartFilters || activeSmartFilterCount > 0 || hasAnyFilter) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/25 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Role:</span>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(e.target.value as AdminUserRoleFilter)
              }
              className="h-7 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="all">Any role</option>
              <option value="user">Standard user</option>
              <option value="admin">Admin</option>
              <option value="superadmin">Superadmin</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Email:</span>
            <select
              aria-label="Filter by email verification"
              value={verifiedFilter}
              onChange={(e) =>
                setVerifiedFilter(e.target.value as AdminUserVerifiedFilter)
              }
              className="h-7 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="all">Any status</option>
              <option value="verified">Verified</option>
              <option value="unverified">Unverified</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Projects:</span>
            <select
              aria-label="Filter by project ownership"
              value={projectsFilter}
              onChange={(e) =>
                setProjectsFilter(e.target.value as AdminUserProjectsFilter)
              }
              className="h-7 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <option value="all">Any</option>
              <option value="yes">Has projects</option>
              <option value="no">No projects</option>
            </select>
          </div>

          {hasAnyFilter && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="ml-auto h-7 cursor-pointer gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Reset all
            </Button>
          )}
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2 text-xs">
          <span className="font-medium">
            {selectedIds.size} user{selectedIds.size === 1 ? "" : "s"} selected
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={exportSelectedCsv}
              className="h-7 cursor-pointer gap-1 px-2.5 text-[11px]"
            >
              <Download className="h-3 w-3" />
              Export Selected
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => void runBulkAction("revoke_sessions")}
              className="h-7 cursor-pointer gap-1 px-2.5 text-[11px]"
            >
              <LogOut className="h-3 w-3" />
              Revoke Sessions
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setBulkBanOpen(true)}
              className="h-7 cursor-pointer gap-1 px-2.5 text-[11px]"
            >
              <Ban className="h-3 w-3" />
              Ban Selected
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setSelectedIds(new Set())}
              className="h-7 cursor-pointer px-2 text-[11px]"
            >
              <X className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}

      {/* Mobile card list */}
      <div className="space-y-2.5 md:hidden">
        {loading && users.length === 0 ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
              key={i}
              className="space-y-3 rounded-xl border bg-card p-3.5"
            >
              <div className="flex items-center gap-2.5">
                <Skeleton className="h-4 w-4 shrink-0 rounded" />
                <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-32 max-w-full" />
                  <Skeleton className="h-3 w-44 max-w-full" />
                </div>
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-5 w-14 rounded" />
                <Skeleton className="h-5 w-14 rounded" />
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-7 w-16 rounded-md" />
              </div>
            </div>
          ))
        ) : users.length === 0 ? (
          <div className="rounded-xl border bg-card py-10 text-center text-xs text-muted-foreground">
            No users matched your filters.
          </div>
        ) : (
          users.map((u) => {
            const canImpersonate =
              u.id !== currentAdminId &&
              !u.banned &&
              u.role !== "superadmin" &&
              (u.role !== "admin" || currentAdminIsSuperAdmin);
            const checked = selectedIds.has(u.id);
            return (
              <div
                key={u.id}
                className={`space-y-2.5 rounded-xl border bg-card p-3.5 text-xs transition ${
                  checked ? "border-primary/40 bg-primary/5" : ""
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select ${u.email}`}
                    checked={checked}
                    onChange={() => toggleSelect(u.id)}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-primary"
                  />
                  <Avatar className="h-8 w-8 shrink-0 rounded-lg">
                    <AvatarImage src={u.image ?? undefined} />
                    <AvatarFallback className="text-[11px]">
                      {(u.name || u.email).charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">
                      {u.name || "Unnamed"}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {u.email}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {u.role === "superadmin" && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      Superadmin
                    </span>
                  )}
                  {u.role === "admin" && (
                    <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      Admin
                    </span>
                  )}
                  {renderBanStatusBadge(u)}
                  {(u.providers.length > 0 ? u.providers : ["email"]).map(
                    (p) => (
                      <span
                        key={p}
                        className="rounded border bg-muted/50 px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground"
                      >
                        {p === "credential" ? "email" : p}
                      </span>
                    ),
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 px-2.5 py-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="font-sans text-[10px] text-muted-foreground">
                      Projects
                    </div>
                    <div className="font-medium">{u.projectsCount}</div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-muted-foreground">
                      24h Tok
                    </div>
                    <div className="font-medium">
                      {formatNumber(u.tokens24h)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[10px] text-muted-foreground">
                      All-Time
                    </div>
                    <div className="font-medium">
                      {formatNumber(u.tokensAllTime)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] text-muted-foreground">
                    Joined {formatRelativeDate(u.createdAt)}
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    {canImpersonate && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={impersonatingId !== null}
                        onClick={() => void handleImpersonate(u)}
                        className="h-7 cursor-pointer gap-1 px-2 text-[11px]"
                      >
                        {impersonatingId === u.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <UserCheck className="h-3 w-3" />
                        )}
                        Use as
                      </Button>
                    )}
                    <Link
                      href={`/dashboard/admin/users/${encodeURIComponent(u.id)}`}
                      className="inline-flex h-7 items-center rounded-md border px-2.5 text-xs font-medium hover:bg-muted"
                    >
                      Inspect
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="border-b bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="w-9 px-3 py-3">
                <input
                  type="checkbox"
                  aria-label="Select all loaded users"
                  checked={allLoadedSelected}
                  onChange={toggleSelectAll}
                  className="h-3.5 w-3.5 cursor-pointer rounded border-input accent-primary"
                />
              </th>
              <th className="px-3 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => handleSortColumn("name")}
                  className="inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                >
                  User
                  {renderSortIcon("name")}
                </button>
              </th>
              <th className="px-3 py-3 font-medium">Auth</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 text-right font-medium">
                <button
                  type="button"
                  onClick={() => handleSortColumn("projects")}
                  className="ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                >
                  Projects
                  {renderSortIcon("projects")}
                </button>
              </th>
              <th className="px-3 py-3 text-right font-medium">
                <button
                  type="button"
                  onClick={() => handleSortColumn("tokens24h")}
                  className="ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                >
                  Tokens (24h)
                  {renderSortIcon("tokens24h")}
                </button>
              </th>
              <th className="px-3 py-3 text-right font-medium">
                <button
                  type="button"
                  onClick={() => handleSortColumn("tokens")}
                  className="ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                >
                  All-Time
                  {renderSortIcon("tokens")}
                </button>
              </th>
              <th className="px-3 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => handleSortColumn("newest")}
                  className="inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                >
                  Joined
                  {renderSortIcon("newest")}
                </button>
              </th>
              <th className="px-3 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading && users.length === 0 ? (
              Array.from({ length: 6 }).map((_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
                <tr key={i}>
                  <td className="px-3 py-3">
                    <Skeleton className="h-3.5 w-3.5 rounded" />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2.5">
                      <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                      <div className="space-y-1.5">
                        <Skeleton className="h-3.5 w-28" />
                        <Skeleton className="h-3 w-40" />
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-5 w-12 rounded" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-5 w-14 rounded" />
                  </td>
                  <td className="px-3 py-3 text-right">
                    <Skeleton className="ml-auto h-3.5 w-8" />
                  </td>
                  <td className="px-3 py-3 text-right">
                    <Skeleton className="ml-auto h-3.5 w-12" />
                  </td>
                  <td className="px-3 py-3 text-right">
                    <Skeleton className="ml-auto h-3.5 w-12" />
                  </td>
                  <td className="px-3 py-3">
                    <Skeleton className="h-3.5 w-14" />
                  </td>
                  <td className="px-3 py-3 text-right">
                    <Skeleton className="ml-auto h-7 w-16 rounded-md" />
                  </td>
                </tr>
              ))
            ) : users.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="py-10 text-center text-muted-foreground"
                >
                  No users matched your filters.
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const canImpersonate =
                  u.id !== currentAdminId &&
                  !u.banned &&
                  u.role !== "superadmin" &&
                  (u.role !== "admin" || currentAdminIsSuperAdmin);
                const checked = selectedIds.has(u.id);
                return (
                  <tr
                    key={u.id}
                    className={`transition hover:bg-muted/30 ${
                      checked ? "bg-primary/5" : ""
                    }`}
                  >
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${u.email}`}
                        checked={checked}
                        onChange={() => toggleSelect(u.id)}
                        className="h-3.5 w-3.5 cursor-pointer rounded border-input accent-primary"
                      />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar className="h-8 w-8 rounded-lg">
                          <AvatarImage src={u.image ?? undefined} />
                          <AvatarFallback className="text-[11px]">
                            {(u.name || u.email).charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {u.name || "Unnamed"}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {u.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(u.providers.length > 0 ? u.providers : ["email"]).map(
                          (p) => (
                            <span
                              key={p}
                              className="rounded border bg-muted/50 px-1.5 py-0.5 text-[10px] capitalize text-muted-foreground"
                            >
                              {p === "credential" ? "email" : p}
                            </span>
                          ),
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {u.role === "superadmin" && (
                          <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            Superadmin
                          </span>
                        )}
                        {u.role === "admin" && (
                          <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            Admin
                          </span>
                        )}
                        {renderBanStatusBadge(u)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {u.projectsCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(u.tokens24h)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatNumber(u.tokensAllTime)}
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {formatRelativeDate(u.createdAt)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canImpersonate && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={impersonatingId !== null}
                            onClick={() => void handleImpersonate(u)}
                            title={`Use Omnix as ${u.email}`}
                            className="h-7 cursor-pointer gap-1 px-2 text-[11px]"
                          >
                            {impersonatingId === u.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <UserCheck className="h-3 w-3" />
                            )}
                            Use as
                          </Button>
                        )}
                        <Link
                          href={`/dashboard/admin/users/${encodeURIComponent(u.id)}`}
                          className="inline-flex h-7 items-center rounded-md border px-2.5 text-xs font-medium hover:bg-muted"
                        >
                          Inspect
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div
        ref={sentinelRef}
        className="flex flex-col gap-3 rounded-xl border bg-card/60 px-3.5 py-2.5 text-xs text-muted-foreground lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Showing{" "}
            <span className="font-medium text-foreground">
              {users.length.toLocaleString()}
            </span>{" "}
            of{" "}
            <span className="font-medium text-foreground">
              {total.toLocaleString()}
            </span>{" "}
            user{total === 1 ? "" : "s"}
            {loading ? " · Updating..." : ""}
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Per page:</span>
            <div className="flex items-center gap-0.5 rounded-lg border bg-muted/40 p-0.5">
              {PAGE_SIZE_PRESETS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setCustomMode(false);
                    applyPageSize(size);
                  }}
                  className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    !customMode && pageSize === size
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {size}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setCustomMode(true);
                  setCustomSizeInput(String(pageSize));
                }}
                className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  customMode ||
                  !PAGE_SIZE_PRESETS.includes(
                    pageSize as (typeof PAGE_SIZE_PRESETS)[number],
                  )
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Custom
              </button>
            </div>
            {(customMode ||
              !PAGE_SIZE_PRESETS.includes(
                pageSize as (typeof PAGE_SIZE_PRESETS)[number],
              )) && (
              <form
                onSubmit={handleCustomSizeSubmit}
                className="flex items-center gap-1"
              >
                <Input
                  type="number"
                  min={1}
                  max={100}
                  aria-label="Custom users per page"
                  value={customSizeInput}
                  onChange={(e) => setCustomSizeInput(e.target.value)}
                  className="h-7 w-16 px-2 text-xs tabular-nums"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="h-7 cursor-pointer px-2 text-[11px]"
                >
                  Apply
                </Button>
              </form>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => goToPage(page - 1)}
                aria-label="Previous page"
                className="h-8 w-8 cursor-pointer p-0"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="px-2 text-[11px] font-medium tabular-nums text-foreground">
                Page {page} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => goToPage(page + 1)}
                aria-label="Next page"
                className="h-8 w-8 cursor-pointer p-0"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}

          {hasMore ? (
            <Button
              variant="outline"
              size="sm"
              disabled={loadingMore || loading}
              onClick={loadMore}
              className="h-8 cursor-pointer gap-1.5 px-3"
            >
              {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {loadingMore ? "Loading more..." : "Load more"}
            </Button>
          ) : total > 0 ? (
            <span className="text-[11px]">All users loaded</span>
          ) : null}
        </div>
      </div>

      <Dialog
        open={bulkBanOpen}
        onOpenChange={(o) => !bulkBusy && setBulkBanOpen(o)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ban {selectedIds.size} selected user(s)?</DialogTitle>
            <DialogDescription>
              Protected accounts (superadmins, your own account, and admins if
              you are not a superadmin) are automatically skipped.
            </DialogDescription>
          </DialogHeader>
          <div className="my-3 space-y-1.5">
            <label
              htmlFor="bulk-ban-reason"
              className="text-xs font-medium text-muted-foreground"
            >
              Reason (optional)
            </label>
            <Input
              id="bulk-ban-reason"
              placeholder="e.g. Automated abuse wave"
              maxLength={300}
              value={bulkReason}
              onChange={(e) => setBulkReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setBulkBanOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={bulkBusy}
              onClick={() => void runBulkAction("ban", bulkReason)}
              className="gap-1.5"
            >
              {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Bulk Ban
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
