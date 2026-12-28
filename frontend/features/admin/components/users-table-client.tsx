"use client";

import { ChevronLeft, ChevronRight, Loader2, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/shadcn-ui/avatar";
import { Button } from "@/components/shadcn-ui/button";
import { Input } from "@/components/shadcn-ui/input";
import {
  formatNumber,
  formatRelativeDate,
} from "@/features/admin/components/admin-primitives";
import type {
  AdminUserFilter,
  AdminUserListItem,
  AdminUserSort,
} from "@/lib/admin/queries";

const FILTER_OPTIONS: Array<{ value: AdminUserFilter; label: string }> = [
  { value: "all", label: "All Users" },
  { value: "active", label: "Active" },
  { value: "banned", label: "Banned" },
  { value: "admin", label: "Admins" },
  { value: "google", label: "Google" },
  { value: "github", label: "GitHub" },
  { value: "credential", label: "Email" },
];

export function UsersTableClient({
  initialUsers,
  initialTotal,
  initialTotalPages,
}: {
  initialUsers: AdminUserListItem[];
  initialTotal: number;
  initialTotalPages: number;
}) {
  const [users, setUsers] = useState<AdminUserListItem[]>(initialUsers);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(initialTotalPages);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AdminUserFilter>("all");
  const [sort, setSort] = useState<AdminUserSort>("newest");
  const [loading, setLoading] = useState(false);

  const fetchUsers = useCallback(
    async (opts: {
      search: string;
      filter: AdminUserFilter;
      sort: AdminUserSort;
      page: number;
    }) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          search: opts.search,
          filter: opts.filter,
          sort: opts.sort,
          page: String(opts.page),
          pageSize: "25",
        });
        const res = await fetch(`/api/admin/users?${qs.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          users: AdminUserListItem[];
          total: number;
          totalPages: number;
        };
        setUsers(data.users);
        setTotal(data.total);
        setTotalPages(data.totalPages);
      } finally {
        setLoading(false);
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
      void fetchUsers({ search, filter, sort, page });
    }, 250);
    return () => clearTimeout(timer);
  }, [search, filter, sort, page, fetchUsers, mounted]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search name, email, or user ID..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-muted/40 p-0.5">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setPage(1);
                  setFilter(opt.value);
                }}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  filter === opt.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort users"
            value={sort}
            onChange={(e) => {
              setPage(1);
              setSort(e.target.value as AdminUserSort);
            }}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="newest">Newest signups</option>
            <option value="tokens24h">Most tokens (24h)</option>
            <option value="tokens">Most tokens (all-time)</option>
            <option value="projects">Most projects</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-3 py-3 font-medium">Auth</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 text-right font-medium">Projects</th>
              <th className="px-3 py-3 text-right font-medium">Tokens (24h)</th>
              <th className="px-3 py-3 text-right font-medium">All-Time</th>
              <th className="px-3 py-3 font-medium">Joined</th>
              <th className="px-3 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading && users.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="py-10 text-center text-muted-foreground"
                >
                  No users matched your filters.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="transition hover:bg-muted/30">
                  <td className="px-4 py-3">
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
                      {u.role === "admin" && (
                        <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                          Admin
                        </span>
                      )}
                      {u.banned ? (
                        <span className="rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                          Banned
                        </span>
                      ) : (
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          Active
                        </span>
                      )}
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
                    <Link
                      href={`/dashboard/admin/users/${encodeURIComponent(u.id)}`}
                      className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {total.toLocaleString()} user{total === 1 ? "" : "s"} · Page {page} of{" "}
          {totalPages}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-8 gap-1 px-2.5"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="h-8 gap-1 px-2.5"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
