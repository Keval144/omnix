"use client";

import {
  AlertCircle,
  Columns3,
  Database,
  FileSpreadsheet,
  LayoutList,
  Rows3,
  Sparkles,
  Table2,
  Target,
} from "lucide-react";
import { useState } from "react";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { ComplexDatasetInspector } from "@/features/chat/components/complex-dataset-inspector";
import { DatasetSpreadsheet } from "@/features/chat/components/dataset-spreadsheet";
import {
  buildOverallMissingDataPrompt,
  getMissingColumnsSummary,
  getSuggestionsForColumn,
} from "@/features/chat/components/missing-data-suggestions";
import type { DatasetEditResponse, DatasetSummaryResponse } from "@/lib/api";
import { resolveEffectiveModality } from "@/lib/modality";

type DatasetViewMode = "spreadsheet" | "schema";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatLabel(value?: string): string {
  if (!value) return "—";
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function resolveDisplayColumns(columnNames: string[]): {
  columns: string[];
  wasUnsplit: boolean;
} {
  if (columnNames.length === 1 && typeof columnNames[0] === "string") {
    const raw = columnNames[0];
    for (const delim of [";", "\t", "|"]) {
      if (raw.includes(delim)) {
        const parts = raw
          .split(delim)
          .map((p) => p.trim())
          .filter(Boolean);
        if (parts.length > 1) {
          return { columns: parts, wasUnsplit: true };
        }
      }
    }
  }
  return { columns: columnNames, wasUnsplit: false };
}

function formatStat(val: number): string {
  if (!Number.isFinite(val)) return "—";
  if (Math.abs(val) >= 1000) {
    return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  return Number.isInteger(val) ? String(val) : val.toFixed(2);
}

export function DatasetInspector({
  projectId,
  dataset,
  isLoading,
  hasDataset,
  onAskChat,
  onDatasetMutated,
  onDownload,
}: {
  projectId: string;
  dataset: DatasetSummaryResponse | null;
  isLoading: boolean;
  hasDataset: boolean;
  onAskChat: (prompt: string, autoSend?: boolean) => void;
  onDatasetMutated: (result: DatasetEditResponse) => void;
  onDownload?: () => void;
}) {
  const [viewMode, setViewMode] = useState<DatasetViewMode>("spreadsheet");

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <LoadingSpinner text="Loading dataset profile..." />
      </div>
    );
  }

  if (!hasDataset || !dataset) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <EmptyState
          icon={FileSpreadsheet}
          title="No dataset loaded"
          description="Upload a CSV, Excel, Parquet, image/audio/video file, or .zip bundle (up to 400 MB) to inspect and model."
        />
      </div>
    );
  }

  const datasetModality = resolveEffectiveModality(dataset);
  if (datasetModality !== "tabular") {
    return (
      <ComplexDatasetInspector
        projectId={projectId}
        dataset={dataset}
        onAskChat={onAskChat}
        onDownload={onDownload}
      />
    );
  }

  const summary = dataset.summary;
  const { columns, wasUnsplit } = resolveDisplayColumns(
    summary?.column_names || [],
  );
  const effectiveColumnCount = wasUnsplit
    ? columns.length
    : (summary?.columns ?? columns.length);
  const totalMissing = Object.values(summary?.missing_values || {}).reduce(
    (acc, count) => acc + count,
    0,
  );
  const missingCols = summary
    ? getMissingColumnsSummary(
        summary.missing_values || {},
        summary.column_types || {},
        summary.rows,
      )
    : [];
  const suggestedTarget = summary?.suggested_target_column;
  const suggestedTargetReason = summary?.suggested_target_reason;
  const numericEntries = Object.entries(summary?.numeric_summary || {});

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Compact Header & Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <h3 className="truncate text-xs font-semibold sm:text-sm">
              {dataset.file_name}
            </h3>
            <p className="truncate text-[11px] text-muted-foreground">
              {dataset.file_type.toUpperCase()} ·{" "}
              {formatFileSize(dataset.file_size)}
              {summary
                ? ` · ${summary.rows.toLocaleString()} rows × ${effectiveColumnCount.toLocaleString()} cols`
                : ""}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center rounded-md bg-muted p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setViewMode("spreadsheet")}
            className={`inline-flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
              viewMode === "spreadsheet"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Table2 className="h-3 w-3" />
            <span>Spreadsheet</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("schema")}
            className={`inline-flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
              viewMode === "schema"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <LayoutList className="h-3 w-3" />
            <span>Schema & Profile</span>
            {totalMissing > 0 && (
              <span className="rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-700 dark:text-amber-300">
                {totalMissing}
              </span>
            )}
          </button>
        </div>
      </div>

      {viewMode === "spreadsheet" ? (
        <DatasetSpreadsheet
          projectId={projectId}
          fileName={dataset.file_name}
          onAskChat={onAskChat}
          onDatasetMutated={onDatasetMutated}
          onDownload={onDownload}
        />
      ) : !summary ? (
        <div className="flex flex-1 items-center justify-center p-8">
          <EmptyState
            icon={AlertCircle}
            title={
              dataset.status?.toUpperCase() === "PROCESSING"
                ? "Analyzing dataset..."
                : "Summary not available"
            }
            description={
              dataset.status?.toUpperCase() === "PROCESSING"
                ? "We're computing column types, missing values, and sample rows. Check back in a moment."
                : "Re-upload the dataset to generate a fresh schema profile."
            }
          />
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-6 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {summary.problem_type && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                    <Sparkles className="h-3 w-3" />
                    {formatLabel(summary.problem_type)}
                  </span>
                )}
                {summary.domain && (
                  <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">
                    {formatLabel(summary.domain)}
                  </span>
                )}
                {summary.complexity && (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                    {formatLabel(summary.complexity)}
                  </span>
                )}
              </div>

              {missingCols.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onAskChat(
                      buildOverallMissingDataPrompt(
                        dataset.file_name,
                        missingCols,
                        missingCols.reduce((acc, c) => acc + c.count, 0),
                        summary.rows,
                      ),
                      true,
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-xs hover:opacity-90"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Suggest smarter fill in Chat
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile
                icon={Rows3}
                label="Rows"
                value={summary.rows.toLocaleString()}
              />
              <StatTile
                icon={Columns3}
                label="Columns"
                value={effectiveColumnCount.toLocaleString()}
              />
              <StatTile
                icon={AlertCircle}
                label="Missing Cells"
                value={totalMissing.toLocaleString()}
              />
              <StatTile
                icon={Database}
                label="Task"
                value={formatLabel(summary.problem_type)}
              />
            </div>

            {suggestedTarget && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/25 bg-primary/5 p-3.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
                    <Target className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                        AI Suggested Target
                      </span>
                      <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground shadow-2xs ring-1 ring-border">
                        {suggestedTarget}
                      </code>
                    </div>
                    {suggestedTargetReason && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {suggestedTargetReason}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onAskChat(
                      `Analyze '${suggestedTarget}' as the target column for '${dataset.file_name}' and recommend the best ML approach, preprocessing steps, and evaluation metrics.`,
                      true,
                    )
                  }
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-primary/30 bg-background px-2.5 py-1.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                >
                  <Sparkles className="h-3 w-3" />
                  Ask AI about target
                </button>
              </div>
            )}

            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Column Schema ({columns.length})
                </h4>
                {wasUnsplit && (
                  <span className="text-[11px] text-amber-600 dark:text-amber-400">
                    Split from delimited header — refresh or re-upload for full
                    per-column stats
                  </span>
                )}
              </div>
              <div className="w-full overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead className="border-b bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="w-[34%] px-3 py-2 font-medium">Column</th>
                      <th className="w-[16%] px-3 py-2 font-medium">Type</th>
                      <th className="w-[24%] px-3 py-2 font-medium">Missing</th>
                      <th className="w-[26%] px-3 py-2 text-right font-medium">
                        Notebook Suggestion
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {columns.map((col) => {
                      const dtype = wasUnsplit
                        ? "—"
                        : summary.column_types?.[col] || "unknown";
                      const missing = wasUnsplit
                        ? 0
                        : summary.missing_values?.[col] || 0;
                      const pct =
                        !wasUnsplit && summary.rows > 0
                          ? Math.min(
                              100,
                              Math.round((missing / summary.rows) * 100),
                            )
                          : 0;
                      const isTarget = suggestedTarget === col;
                      const suggestion =
                        missing > 0
                          ? getSuggestionsForColumn({
                              column: col,
                              count: missing,
                              pct,
                              dtype,
                            })[0]
                          : null;
                      return (
                        <tr key={col} className="hover:bg-muted/30">
                          <td className="max-w-[240px] px-3 py-2 align-middle">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="truncate font-mono font-medium text-foreground"
                                title={col}
                              >
                                {col}
                              </span>
                              {isTarget && (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                  <Target className="h-2.5 w-2.5" />
                                  Target
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <span className="inline-block rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              {dtype}
                            </span>
                          </td>
                          <td className="px-3 py-2 align-middle">
                            <div className="flex items-center gap-2 tabular-nums">
                              <span
                                className={
                                  missing > 0
                                    ? "font-medium text-amber-600 dark:text-amber-400"
                                    : "text-muted-foreground"
                                }
                              >
                                {missing.toLocaleString()} ({pct}%)
                              </span>
                              {missing > 0 && (
                                <div className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full rounded-full bg-amber-500"
                                    style={{ width: `${Math.max(pct, 4)}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right align-middle">
                            {suggestion ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onAskChat(suggestion.prompt, true)
                                }
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/20"
                              >
                                <Sparkles className="h-3 w-3" />
                                {suggestion.label}
                              </button>
                            ) : (
                              <span className="text-[11px] text-muted-foreground/70">
                                {isTarget ? "Target column" : "Complete"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {numericEntries.length > 0 && (
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Numeric Feature Summary ({numericEntries.length})
                </h4>
                <div className="w-full overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[600px] border-collapse text-left text-xs tabular-nums">
                    <thead className="border-b bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Column</th>
                        <th className="px-3 py-2 text-right font-medium">
                          Unique
                        </th>
                        <th className="px-3 py-2 text-right font-medium">
                          Min
                        </th>
                        <th className="px-3 py-2 text-right font-medium">
                          Median
                        </th>
                        <th className="px-3 py-2 text-right font-medium">
                          Mean
                        </th>
                        <th className="px-3 py-2 text-right font-medium">
                          Std
                        </th>
                        <th className="px-3 py-2 text-right font-medium">
                          Max
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {numericEntries.map(([col, stats]) => (
                        <tr key={col} className="hover:bg-muted/30">
                          <td
                            className="max-w-[180px] truncate px-3 py-2 font-mono font-medium"
                            title={col}
                          >
                            {col}
                          </td>
                          <td className="px-3 py-2 text-right text-muted-foreground">
                            {stats.unique.toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {formatStat(stats.min)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {formatStat(stats.median)}
                          </td>
                          <td className="px-3 py-2 text-right font-medium">
                            {formatStat(stats.mean)}
                          </td>
                          <td className="px-3 py-2 text-right text-muted-foreground">
                            {formatStat(stats.std)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {formatStat(stats.max)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
        <span>{label}</span>
      </div>
      <p className="mt-1 truncate text-sm font-semibold">{value}</p>
    </div>
  );
}
