"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileJson,
  Loader2,
  RotateCcw,
  ScrollText,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/shadcn-ui/button";
import { Input } from "@/components/shadcn-ui/input";
import {
  AdminCard,
  formatRelativeDate,
} from "@/features/admin/components/admin-primitives";
import type { AdminAuditLogRow, AdminAuditSortDir } from "@/lib/admin/audit";

const ACTION_FILTERS = [
  "all",
  "ban",
  "unban",
  "revoke_sessions",
  "bulk_ban",
  "bulk_unban",
  "bulk_revoke_sessions",
  "role_change",
  "impersonate_start",
  "impersonate_stop",
  "discord_test",
  "discord_spike_check",
];

type AuditSortCol = "createdAt" | "adminEmail" | "action" | "target";

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function AuditLogsClient({
  initialLogs,
  initialAction = "all",
  initialSearch = "",
  initialFrom = "",
  initialTo = "",
}: {
  initialLogs: AdminAuditLogRow[];
  initialAction?: string;
  initialSearch?: string;
  initialFrom?: string;
  initialTo?: string;
}) {
  const [logs, setLogs] = useState<AdminAuditLogRow[]>(initialLogs);
  const [action, setAction] = useState(initialAction);
  const [search, setSearch] = useState(initialSearch);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [sortCol, setSortCol] = useState<AuditSortCol>("createdAt");
  const [sortDir, setSortDir] = useState<AdminAuditSortDir>("desc");
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const fetchLogs = useCallback(
    async (opts: {
      action: string;
      search: string;
      from: string;
      to: string;
      sortDir: AdminAuditSortDir;
    }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          action: opts.action,
          search: opts.search,
          from: opts.from,
          to: opts.to,
          sortDir: opts.sortDir,
          limit: "250",
        });
        const res = await fetch(`/api/admin/audit?${qs.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { logs?: AdminAuditLogRow[] };
        setLogs(Array.isArray(data.logs) ? data.logs : []);
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void fetchLogs({
        action,
        search,
        from,
        to,
        sortDir,
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [action, search, from, to, sortDir, fetchLogs]);

  const sortedLogs = useMemo(() => {
    const copy = [...logs];
    const dir = sortDir === "asc" ? 1 : -1;
    copy.sort((a, b) => {
      if (sortCol === "adminEmail") {
        return a.adminEmail.localeCompare(b.adminEmail) * dir;
      }
      if (sortCol === "action") {
        return a.action.localeCompare(b.action) * dir;
      }
      if (sortCol === "target") {
        const ta = a.targetEmail ?? a.targetUserId ?? "";
        const tb = b.targetEmail ?? b.targetUserId ?? "";
        return ta.localeCompare(tb) * dir;
      }
      return (
        (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
        dir
      );
    });
    return copy;
  }, [logs, sortCol, sortDir]);

  const handleSort = (col: AuditSortCol) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir(col === "createdAt" ? "desc" : "asc");
    }
  };

  const renderSortIcon = (col: AuditSortCol) => {
    if (sortCol !== col) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-foreground" />
    ) : (
      <ArrowDown className="h-3 w-3 text-foreground" />
    );
  };

  const hasFilters =
    action !== "all" ||
    Boolean(search.trim()) ||
    Boolean(from) ||
    Boolean(to) ||
    sortCol !== "createdAt" ||
    sortDir !== "desc";

  const resetFilters = () => {
    setAction("all");
    setSearch("");
    setFrom("");
    setTo("");
    setSortCol("createdAt");
    setSortDir("desc");
  };

  const exportLoadedCsv = () => {
    if (sortedLogs.length === 0) {
      toast.error("No audit events to export");
      return;
    }
    const headers = [
      "Timestamp",
      "Admin",
      "Action",
      "Target Email",
      "Target ID",
      "Details",
    ];
    const lines = [headers.map(escapeCsvCell).join(",")];
    for (const l of sortedLogs) {
      lines.push(
        [
          l.createdAt,
          l.adminEmail,
          l.action,
          l.targetEmail ?? "",
          l.targetUserId ?? "",
          l.details ? JSON.stringify(l.details) : "",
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
    a.download = `omnix-audit-loaded-${sortCol}-${sortDir}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${sortedLogs.length} audit event(s) as CSV`);
  };

  const exportLoadedJson = () => {
    if (sortedLogs.length === 0) {
      toast.error("No audit events to export");
      return;
    }
    const blob = new Blob([JSON.stringify(sortedLogs, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `omnix-audit-loaded-${sortCol}-${sortDir}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${sortedLogs.length} audit event(s) as JSON`);
  };

  const exportAllHref = `/api/admin/audit/export?${new URLSearchParams({
    action,
    search,
    from,
    to,
    sortDir,
  }).toString()}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search admin, target, ID, or action..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="audit-from" className="text-muted-foreground">
              From
            </label>
            <Input
              id="audit-from"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-8 w-auto text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <label htmlFor="audit-to" className="text-muted-foreground">
              To
            </label>
            <Input
              id="audit-to"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-8 w-auto text-xs"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportLoadedCsv}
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
            className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </Button>
          <a
            href={exportAllHref}
            download
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
          >
            <Download className="h-3.5 w-3.5" />
            Export All CSV
          </a>

          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="h-8 cursor-pointer gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </Button>
          )}
        </div>
      </div>

      <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border bg-muted/40 p-1 sm:flex-wrap sm:overflow-visible">
        {ACTION_FILTERS.map((af) => {
          const active = af === action;
          return (
            <button
              key={af}
              type="button"
              onClick={() => setAction(af)}
              className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {af.replaceAll("_", " ")}
            </button>
          );
        })}
      </div>

      <AdminCard
        title={`Recent Events (${sortedLogs.length})`}
        description={
          loading
            ? "Updating events..."
            : `Sorted by ${sortCol} (${sortDir.toUpperCase()})`
        }
      >
        {loading && sortedLogs.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading audit events...
          </div>
        ) : sortedLogs.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            <ScrollText className="mx-auto mb-2 h-6 w-6 opacity-40" />
            No audit events matched your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="pb-2 pr-3 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort("createdAt")}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                    >
                      When
                      {renderSortIcon("createdAt")}
                    </button>
                  </th>
                  <th className="pb-2 px-2 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort("adminEmail")}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                    >
                      Admin
                      {renderSortIcon("adminEmail")}
                    </button>
                  </th>
                  <th className="pb-2 px-2 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort("action")}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                    >
                      Action
                      {renderSortIcon("action")}
                    </button>
                  </th>
                  <th className="pb-2 px-2 font-medium">
                    <button
                      type="button"
                      onClick={() => handleSort("target")}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase transition hover:text-foreground"
                    >
                      Target
                      {renderSortIcon("target")}
                    </button>
                  </th>
                  <th className="pb-2 pl-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sortedLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-muted/30">
                    <td
                      className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground"
                      title={new Date(l.createdAt).toLocaleString()}
                    >
                      {formatRelativeDate(l.createdAt)}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px]">
                      {l.adminEmail}
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px]">
                        {l.action}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-muted-foreground">
                      {l.targetEmail || l.targetUserId || "—"}
                    </td>
                    <td className="max-w-xs truncate py-2.5 pl-2 font-mono text-[10px] text-muted-foreground">
                      {l.details ? JSON.stringify(l.details) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>
    </div>
  );
}
