"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileJson,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/shadcn-ui/button";
import { Input } from "@/components/shadcn-ui/input";
import {
  AdminCard,
  formatNumber,
} from "@/features/admin/components/admin-primitives";
import type { AdminTokenAnalytics } from "@/lib/admin/queries";

type WatchlistUser = AdminTokenAnalytics["topUsers"][number];
type WatchlistFilter = "all" | "flagged" | "banned" | "normal";
type WatchlistSortCol =
  | "name"
  | "tokens1h"
  | "tokens24h"
  | "tokensInRange"
  | "requestsInRange";

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function TokenWatchlistClient({
  topUsers,
  days,
}: {
  topUsers: WatchlistUser[];
  days: number;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<WatchlistFilter>("all");
  const [sortCol, setSortCol] = useState<WatchlistSortCol>("tokensInRange");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = topUsers.filter((u) => {
      if (statusFilter === "flagged" && (!u.flagged || u.banned)) return false;
      if (statusFilter === "banned" && !u.banned) return false;
      if (statusFilter === "normal" && (u.banned || u.flagged)) return false;
      if (q) {
        return (
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.userId.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortCol === "name") {
        return (a.name || a.email).localeCompare(b.name || b.email) * dir;
      }
      return (a[sortCol] - b[sortCol]) * dir;
    });
  }, [topUsers, search, statusFilter, sortCol, sortDir]);

  const handleSort = (col: WatchlistSortCol) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir(col === "name" ? "asc" : "desc");
    }
  };

  const renderSortIcon = (col: WatchlistSortCol) => {
    if (sortCol !== col) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-foreground" />
    ) : (
      <ArrowDown className="h-3 w-3 text-foreground" />
    );
  };

  const exportCsv = () => {
    if (filteredAndSorted.length === 0) {
      toast.error("No rows to export");
      return;
    }
    const headers = [
      "User ID",
      "Name",
      "Email",
      "Last 1h Tokens",
      "Last 24h Tokens",
      `${days}d Total Tokens`,
      "Requests",
      "Status",
      "Flag Reason",
    ];
    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const u of filteredAndSorted) {
      lines.push(
        [
          u.userId,
          u.name,
          u.email,
          u.tokens1h,
          u.tokens24h,
          u.tokensInRange,
          u.requestsInRange,
          u.banned ? "banned" : u.flagged ? "flagged" : "normal",
          u.flagReason ?? "",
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
    a.download = `omnix-token-watchlist-${days}d-${sortCol}-${sortDir}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredAndSorted.length} watchlist row(s)`);
  };

  const exportJson = () => {
    if (filteredAndSorted.length === 0) {
      toast.error("No rows to export");
      return;
    }
    const blob = new Blob([JSON.stringify(filteredAndSorted, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `omnix-token-watchlist-${days}d-${sortCol}-${sortDir}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredAndSorted.length} row(s) as JSON`);
  };

  return (
    <AdminCard
      title={`Top Token Consumers & Abuse Watchlist (${filteredAndSorted.length})`}
      description="Filter, sort columns, and export the watchlist"
    >
      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Filter name, email, or user ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border bg-muted/40 p-0.5">
            {(["all", "flagged", "banned", "normal"] as WatchlistFilter[]).map(
              (f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium capitalize transition ${
                    statusFilter === f
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f}
                </button>
              ),
            )}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportCsv}
            className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportJson}
            className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </Button>
        </div>
      </div>

      {filteredAndSorted.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">
          {topUsers.length === 0
            ? "No token usage recorded in this period."
            : "No users matched your watchlist filters."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="pb-2 pr-3 font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("name")}
                    className="inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                  >
                    User
                    {renderSortIcon("name")}
                  </button>
                </th>
                <th className="pb-2 px-2 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("tokens1h")}
                    className="ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                  >
                    Last 1h
                    {renderSortIcon("tokens1h")}
                  </button>
                </th>
                <th className="pb-2 px-2 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("tokens24h")}
                    className="ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                  >
                    Last 24h
                    {renderSortIcon("tokens24h")}
                  </button>
                </th>
                <th className="pb-2 px-2 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("tokensInRange")}
                    className="ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                  >
                    {days}d Total
                    {renderSortIcon("tokensInRange")}
                  </button>
                </th>
                <th className="pb-2 px-2 text-right font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort("requestsInRange")}
                    className="ml-auto inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                  >
                    Requests
                    {renderSortIcon("requestsInRange")}
                  </button>
                </th>
                <th className="pb-2 px-2 font-medium">Alert</th>
                <th className="pb-2 pl-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredAndSorted.map((u) => (
                <tr
                  key={u.userId}
                  className={u.flagged ? "bg-destructive/5" : undefined}
                >
                  <td className="py-2.5 pr-3">
                    <div className="font-medium">{u.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {u.email}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                    {formatNumber(u.tokens1h)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                    {formatNumber(u.tokens24h)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums">
                    {formatNumber(u.tokensInRange)}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                    {u.requestsInRange}
                  </td>
                  <td className="px-2 py-2.5">
                    {u.banned ? (
                      <span className="rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                        Banned
                      </span>
                    ) : u.flagged ? (
                      <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                        {u.flagReason}
                      </span>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">
                        Normal
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    <Link
                      href={`/dashboard/admin/users/${encodeURIComponent(u.userId)}`}
                      className="rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted"
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminCard>
  );
}
