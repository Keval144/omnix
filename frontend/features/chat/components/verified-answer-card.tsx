"use client";

import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  FlaskConical,
  Table2,
  Terminal,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import type { DatasetQueryResult, ExperimentResultsPayload } from "@/lib/api";

function formatCell(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "number") {
    return Number.isInteger(val)
      ? val.toLocaleString()
      : val.toFixed(4).replace(/\.?0+$/, "");
  }
  if (typeof val === "boolean") return val ? "true" : "false";
  return String(val);
}

export function VerifiedAnswerCard({
  query,
  onInspectColumn,
}: {
  query: DatasetQueryResult;
  onInspectColumn?: (column?: string | null) => void;
}) {
  const [codeOpen, setCodeOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"sql" | "py" | null>(null);

  const handleCopy = async (text: string, key: "sql" | "py") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      // Clipboard unavailable
    }
  };

  if (query.error) {
    return (
      <div className="mb-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{query.label || "Query execution failed"}</span>
        </div>
        <p className="mt-1 font-mono text-[11px] text-muted-foreground break-words">
          {query.error}
        </p>
        {query.sql && (
          <pre className="mt-2 overflow-x-auto rounded-lg border border-border/60 bg-background/70 p-2 font-mono text-[10.5px] text-foreground">
            {query.sql}
          </pre>
        )}
      </div>
    );
  }

  const hasValueCounts =
    Array.isArray(query.value_counts) && query.value_counts.length > 0;
  const missingEntries = query.missing_by_column
    ? Object.entries(query.missing_by_column)
    : [];
  const sampleRows = Array.isArray(query.sample_rows) ? query.sample_rows : [];
  const tableColumns =
    Array.isArray(query.columns) && query.columns.length > 0
      ? query.columns
      : sampleRows.length > 0
        ? Object.keys(sampleRows[0])
        : [];
  const maxVcCount = hasValueCounts
    ? Math.max(...(query.value_counts?.map((v) => v.count) || [1]), 1)
    : 1;
  const maxMissCount =
    missingEntries.length > 0
      ? Math.max(...missingEntries.map(([, v]) => v.count), 1)
      : 1;

  return (
    <div className="mb-2 overflow-hidden rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
              <Database className="h-2.5 w-2.5" />
              Verified on data
            </span>
            {query.label && (
              <span className="truncate text-[11px] font-medium text-muted-foreground">
                {query.label}
              </span>
            )}
            {typeof query.duration_ms === "number" && (
              <span className="font-mono text-[10px] text-muted-foreground/80">
                {query.duration_ms} ms
              </span>
            )}
          </div>
          {query.answer_headline && (
            <p className="text-sm font-semibold tracking-tight text-foreground">
              {query.answer_headline}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onInspectColumn && (
            <button
              type="button"
              onClick={() => onInspectColumn(query.column)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border/80 bg-background px-2 py-1 text-[10.5px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <Table2 className="h-3 w-3 text-primary" />
              Data tab
            </button>
          )}
          {(query.sql || query.pandas_code) && (
            <button
              type="button"
              onClick={() => setCodeOpen((prev) => !prev)}
              aria-expanded={codeOpen}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border/80 bg-background px-2 py-1 text-[10.5px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <Code2 className="h-3 w-3 text-primary" />
              Code
              {codeOpen ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          )}
        </div>
      </div>

      {hasValueCounts && (
        <div className="space-y-1 border-t border-border/60 bg-background/50 px-3.5 py-2.5">
          {(query.value_counts ?? []).slice(0, 8).map((entry) => (
            <div
              key={String(entry.value)}
              className="flex items-center gap-2 text-[11px]"
            >
              <span className="w-28 shrink-0 truncate font-medium text-foreground">
                {String(entry.value)}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/75"
                  style={{
                    width: `${Math.max(2, (entry.count / maxVcCount) * 100)}%`,
                  }}
                />
              </div>
              <span className="w-24 shrink-0 text-right font-mono text-[10.5px] text-muted-foreground">
                {entry.count.toLocaleString()} ({entry.pct}%)
              </span>
            </div>
          ))}
        </div>
      )}

      {missingEntries.length > 0 && (
        <div className="space-y-1 border-t border-border/60 bg-background/50 px-3.5 py-2.5">
          {missingEntries.slice(0, 8).map(([col, info]) => (
            <div key={col} className="flex items-center gap-2 text-[11px]">
              <span className="w-32 shrink-0 truncate font-mono font-medium text-foreground">
                {col}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-amber-500/80"
                  style={{
                    width: `${Math.max(2, (info.count / maxMissCount) * 100)}%`,
                  }}
                />
              </div>
              <span className="w-24 shrink-0 text-right font-mono text-[10.5px] text-muted-foreground">
                {info.count.toLocaleString()} ({info.pct}%)
              </span>
            </div>
          ))}
        </div>
      )}

      {sampleRows.length > 0 && tableColumns.length > 0 && (
        <div className="overflow-x-auto border-t border-border/60 bg-background/60">
          <table className="w-full text-left font-mono text-[10.5px]">
            <thead className="border-b border-border/60 bg-muted/50 text-muted-foreground">
              <tr>
                {tableColumns.slice(0, 8).map((col) => (
                  <th
                    key={col}
                    className="max-w-[160px] truncate px-2.5 py-1.5 font-semibold"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {sampleRows.slice(0, 6).map((row, idx) => {
                const rowKey = `${idx}-${tableColumns
                  .slice(0, 3)
                  .map((c) => String(row[c] ?? ""))
                  .join("|")}`;
                return (
                  <tr key={rowKey} className="hover:bg-muted/30">
                    {tableColumns.slice(0, 8).map((col) => (
                      <td
                        key={col}
                        className="max-w-[160px] truncate px-2.5 py-1 text-foreground"
                      >
                        {formatCell(row[col])}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {(sampleRows.length > 6 || query.truncated) && (
            <p className="px-2.5 py-1 text-[10px] text-muted-foreground">
              Showing {Math.min(6, sampleRows.length)} preview row(s)
              {query.truncated ? " (truncated)" : ""}.
            </p>
          )}
        </div>
      )}

      {codeOpen && (query.sql || query.pandas_code) && (
        <div className="space-y-2 border-t border-border/60 bg-muted/30 px-3.5 py-2.5 text-[11px]">
          {query.sql && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-muted-foreground uppercase">
                  <Database className="h-2.5 w-2.5" />
                  Executed SQL (DuckDB)
                </span>
                <button
                  type="button"
                  onClick={() => query.sql && handleCopy(query.sql, "sql")}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-background hover:text-foreground"
                >
                  {copiedKey === "sql" ? (
                    <>
                      <Check className="h-2.5 w-2.5 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-2.5 w-2.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border/70 bg-background p-2 font-mono text-[10.5px] leading-relaxed text-foreground">
                {query.sql}
              </pre>
            </div>
          )}
          {query.pandas_code && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-muted-foreground uppercase">
                  <Terminal className="h-2.5 w-2.5" />
                  Equivalent Python (pandas)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    query.pandas_code && handleCopy(query.pandas_code, "py")
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-background hover:text-foreground"
                >
                  {copiedKey === "py" ? (
                    <>
                      <Check className="h-2.5 w-2.5 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-2.5 w-2.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border/70 bg-background p-2 font-mono text-[10.5px] leading-relaxed text-foreground">
                {query.pandas_code}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ExperimentBadge({
  payload,
}: {
  payload: ExperimentResultsPayload;
}) {
  const keys = Object.keys(payload || {}).filter(
    (k) => !["runtime_ms", "rows_used", "target_column", "errors"].includes(k),
  );
  if (keys.length === 0) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-[11px]">
      <FlaskConical className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span className="font-semibold text-foreground">
        Executed experiments:
      </span>
      {keys.map((key) => (
        <span
          key={key}
          className="rounded-full border border-border/70 bg-background px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
        >
          {key.replace(/_/g, " ")}
        </span>
      ))}
      {typeof payload.rows_used === "number" && (
        <span className="ml-auto font-mono text-[10px] text-muted-foreground">
          {payload.rows_used.toLocaleString()} rows
        </span>
      )}
    </div>
  );
}
