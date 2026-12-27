"use client";

import {
  AlertCircle,
  Columns3,
  Database,
  FileSpreadsheet,
  Rows3,
  Sparkles,
} from "lucide-react";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import type { DatasetSummaryResponse } from "@/lib/api";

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
  dataset,
  isLoading,
  hasDataset,
}: {
  dataset: DatasetSummaryResponse | null;
  isLoading: boolean;
  hasDataset: boolean;
}) {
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
          description="Upload a CSV or Excel file, or pick a sample dataset from the sidebar to inspect its schema and sample rows."
        />
      </div>
    );
  }

  const summary = dataset.summary;
  if (!summary) {
    return (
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
    );
  }

  const columns = summary.column_names || [];
  const totalMissing = Object.values(summary.missing_values || {}).reduce(
    (acc, count) => acc + count,
    0,
  );
  const sampleRows = summary.sample_rows || [];

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold">
              {dataset.file_name}
            </h3>
            <p className="text-xs text-muted-foreground">
              {dataset.file_type.toUpperCase()} ·{" "}
              {formatFileSize(dataset.file_size)} · Uploaded{" "}
              {new Date(dataset.uploaded_at).toLocaleDateString()}
            </p>
          </div>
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
            label="Missing Values"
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
                  return (
                    <tr key={col} className="hover:bg-muted/30">
                      <td className="px-3 py-2 font-mono font-medium">{col}</td>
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
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {sampleRows.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Sample Rows (first {sampleRows.length})
            </h4>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium text-muted-foreground/70">
                      #
                    </th>
                    {columns.map((col) => (
                      <th
                        key={col}
                        className="whitespace-nowrap px-3 py-2 font-mono font-medium"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {sampleRows.map((row, rowIndex) => (
                    <tr
                      key={`row-${rowIndex}-${String(row[columns[0]] ?? "")}`}
                      className="hover:bg-muted/30"
                    >
                      <td className="px-3 py-1.5 font-mono text-muted-foreground/60">
                        {rowIndex + 1}
                      </td>
                      {columns.map((col) => {
                        const value = row[col];
                        const isNull =
                          value === null || value === undefined || value === "";
                        return (
                          <td
                            key={col}
                            className="max-w-48 truncate whitespace-nowrap px-3 py-1.5 font-mono"
                            title={isNull ? "null" : String(value)}
                          >
                            {isNull ? (
                              <span className="italic text-muted-foreground/50">
                                null
                              </span>
                            ) : (
                              String(value)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </ScrollArea>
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
