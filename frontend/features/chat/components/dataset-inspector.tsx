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
} from "lucide-react";
import { useState } from "react";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { DatasetSpreadsheet } from "@/features/chat/components/dataset-spreadsheet";
import {
  buildOverallMissingDataPrompt,
  getMissingColumnsSummary,
  getSuggestionsForColumn,
} from "@/features/chat/components/missing-data-suggestions";
import type { DatasetEditResponse, DatasetSummaryResponse } from "@/lib/api";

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
          description="Upload a CSV or Excel file, or pick a sample dataset from the sidebar to inspect, edit, and clean its data."
        />
      </div>
    );
  }

  const summary = dataset.summary;
  const columns = summary?.column_names || [];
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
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
                ? ` · ${summary.rows.toLocaleString()} rows × ${summary.columns.toLocaleString()} cols`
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
                value={summary.columns.toLocaleString()}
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

            <section className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Column Schema ({columns.length})
              </h4>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Column</th>
                      <th className="px-3 py-2 font-medium">Type</th>
                      <th className="px-3 py-2 font-medium">Missing</th>
                      <th className="px-3 py-2 text-right font-medium">
                        Notebook Suggestion
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {columns.map((col) => {
                      const dtype = summary.column_types?.[col] || "unknown";
                      const missing = summary.missing_values?.[col] || 0;
                      const pct =
                        summary.rows > 0
                          ? Math.min(
                              100,
                              Math.round((missing / summary.rows) * 100),
                            )
                          : 0;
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
                          <td className="px-3 py-2 font-mono font-medium">
                            {col}
                          </td>
                          <td className="px-3 py-2">
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              {dtype}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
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
                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full rounded-full bg-amber-500"
                                    style={{ width: `${Math.max(pct, 4)}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">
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
                              <span className="text-[11px] text-muted-foreground/60">
                                Complete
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
