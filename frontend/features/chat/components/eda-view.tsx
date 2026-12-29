"use client";

import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Info,
  Loader2,
  RefreshCw,
  Share2,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { ComplexDatasetInspector } from "@/features/chat/components/complex-dataset-inspector";
import { EdaMentorPanels } from "@/features/chat/components/eda-mentor-panels";
import {
  type DatasetEdaResponse,
  type DatasetSummaryResponse,
  getDatasetEda,
  getSharedDatasetEda,
  type NotebookDetailResponse,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import { buildEdaHtmlReport } from "@/lib/reports/eda-report";

function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  if (Math.abs(value) >= 1000) {
    return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

function corrFill(r: number): string {
  const clamped = Math.max(-1, Math.min(1, r));
  if (clamped >= 0) {
    const alpha = 0.1 + clamped * 0.72;
    return `rgba(34, 197, 94, ${alpha.toFixed(2)})`;
  }
  const alpha = 0.1 + Math.abs(clamped) * 0.72;
  return `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
}

function CorrelationHeatmap({ eda }: { eda: DatasetEdaResponse }) {
  const { columns, matrix } = eda.correlation;
  if (!columns || columns.length < 2 || !matrix || matrix.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Not enough numeric columns to compute a Pearson correlation heatmap.
      </p>
    );
  }

  const n = columns.length;
  const cell = n <= 8 ? 54 : n <= 12 ? 46 : 40;
  const labelW = 108;
  const labelH = 88;
  const width = labelW + n * cell + 16;
  const height = labelH + n * cell + 16;

  return (
    <div className="overflow-x-auto">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Pearson correlation heatmap"
        className="block"
      >
        {columns.map((c, j) => {
          const x = labelW + j * cell + cell / 2;
          const y = labelH - 10;
          const short = c.length > 13 ? `${c.slice(0, 12)}…` : c;
          return (
            <text
              key={`col-${c}`}
              x={x}
              y={y}
              transform={`rotate(-40 ${x} ${y})`}
              textAnchor="start"
              className="fill-muted-foreground font-mono text-[10px]"
            >
              {short}
            </text>
          );
        })}
        {columns.map((c, i) => {
          const y = labelH + i * cell + cell / 2 + 4;
          const short = c.length > 14 ? `${c.slice(0, 13)}…` : c;
          return (
            <text
              key={`row-${c}`}
              x={labelW - 10}
              y={y}
              textAnchor="end"
              className="fill-muted-foreground font-mono text-[10px]"
            >
              {short}
            </text>
          );
        })}
        {columns.map((rowCol, i) =>
          columns.map((colName, j) => {
            const r = matrix[i]?.[j] ?? 0;
            const x = labelW + j * cell;
            const y = labelH + i * cell;
            const strong = Math.abs(r) >= 0.48;
            return (
              <g key={`${rowCol}-${colName}`}>
                <rect
                  x={x}
                  y={y}
                  width={cell - 2}
                  height={cell - 2}
                  rx={4}
                  fill={corrFill(r)}
                >
                  <title>
                    {rowCol} vs {colName}: r = {r.toFixed(3)}
                  </title>
                </rect>
                <text
                  x={x + (cell - 2) / 2}
                  y={y + (cell - 2) / 2 + 4}
                  textAnchor="middle"
                  className={`font-mono text-[10px] font-semibold ${
                    strong ? "fill-white" : "fill-foreground"
                  }`}
                >
                  {r.toFixed(2)}
                </text>
              </g>
            );
          }),
        )}
      </svg>
      <div className="mt-2 flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
        <span>-1.0</span>
        <div
          className="h-2 max-w-[200px] flex-1 rounded-full"
          style={{
            background:
              "linear-gradient(90deg, rgba(239,68,68,0.82), rgba(148,163,184,0.22), rgba(34,197,94,0.82))",
          }}
        />
        <span>+1.0</span>
      </div>
    </div>
  );
}

import { resolveEffectiveModality } from "@/lib/modality";

export function EdaView({
  projectId,
  shareToken,
  dataset,
  notebook,
  hasDataset = true,
  onShareEda,
  onAskChat,
  onDownload,
}: {
  projectId?: string;
  shareToken?: string;
  dataset?: DatasetSummaryResponse | null;
  notebook?: NotebookDetailResponse | null;
  hasDataset?: boolean;
  onShareEda?: () => Promise<void> | void;
  onAskChat?: (prompt: string, autoSend?: boolean) => void;
  onDownload?: () => void;
}) {
  const rawTarget =
    typeof notebook?.notebook_metadata?.target_column === "string"
      ? notebook.notebook_metadata.target_column
      : null;
  const cleanTarget =
    rawTarget && ![";", "\t", "|"].some((d) => rawTarget.includes(d))
      ? rawTarget
      : null;

  const edaModality = resolveEffectiveModality(dataset);
  const canFetch =
    edaModality === "tabular" &&
    Boolean(shareToken || (projectId && hasDataset));
  const swrKey = canFetch
    ? shareToken
      ? ["eda-shared", shareToken, cleanTarget ?? ""]
      : [
          "eda",
          projectId as string,
          cleanTarget ?? "",
          dataset?.dataset_id ?? "",
        ]
    : null;

  const {
    data: eda,
    error: swrError,
    isLoading,
    isValidating,
    mutate,
  } = useSWR<DatasetEdaResponse>(
    swrKey,
    async () => {
      try {
        return shareToken
          ? await getSharedDatasetEda(shareToken, {
              targetColumn: cleanTarget,
              includeAi: true,
            })
          : await getDatasetEda(projectId as string, {
              targetColumn: cleanTarget,
              includeAi: true,
            });
      } catch (err) {
        if (!shareToken) {
          handleApiError(err, "Failed to compute EDA report");
        }
        throw err;
      }
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 60_000,
    },
  );

  const [isSharing, setIsSharing] = useState(false);
  const isRefreshing = isValidating && !isLoading;
  const error =
    swrError instanceof Error
      ? swrError.message
      : swrError
        ? "Failed to load EDA report."
        : null;

  const loadEda = async (_opts?: { refresh?: boolean }) => {
    await mutate();
  };

  if (edaModality !== "tabular" && dataset && projectId) {
    return (
      <ComplexDatasetInspector
        projectId={projectId}
        dataset={dataset}
        onAskChat={onAskChat ?? (() => {})}
        onDownload={onDownload}
      />
    );
  }

  const handleDownloadHtml = () => {
    if (!eda) return;
    const html = buildEdaHtmlReport({
      notebook:
        notebook ??
        ({
          notebook_id: "",
          project_id: eda.project_id,
          version: 1,
          created_at: new Date().toISOString(),
          content: { cells: [] },
          notebook_metadata: {
            source_dataset: eda.file_name,
            problem_type: eda.problem_type,
            target_column: eda.target_column,
          },
        } as unknown as NotebookDetailResponse),
      dataset,
      eda,
      metrics: [],
      images: [],
    });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `omnix_eda_report_${eda.file_name.replace(/\.[^.]+$/, "")}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success("Downloaded EDA HTML report (with Light/Dark toggle)");
  };

  const handleShareClick = async () => {
    if (!onShareEda) return;
    setIsSharing(true);
    try {
      await onShareEda();
    } finally {
      setIsSharing(false);
    }
  };

  if (!shareToken && !hasDataset) {
    return (
      <div className="flex h-full min-h-64 flex-col items-center justify-center p-8 text-center">
        <BarChart3 className="mb-3 h-10 w-10 text-muted-foreground/50" />
        <h3 className="text-sm font-semibold">No dataset uploaded yet</h3>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
          Upload a CSV or Excel dataset to explore its distributions,
          correlations, missingness, and AI-powered recommendations here.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-full min-h-64 flex-col items-center justify-center gap-2 p-8 text-center">
        <LoadingSpinner size="md" />
        <p className="text-xs text-muted-foreground">
          Computing deep EDA, correlation heatmap &amp; column profiles...
        </p>
      </div>
    );
  }

  if (error || !eda) {
    return (
      <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 p-8 text-center">
        <AlertTriangle className="h-8 w-8 text-amber-500" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold">EDA report unavailable</h3>
          <p className="max-w-md text-xs text-muted-foreground">
            {error || "Could not load exploratory data analysis."}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="cursor-pointer gap-1.5 text-xs"
          onClick={() => void loadEda({ refresh: true })}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      </div>
    );
  }

  const missingCols = eda.column_profiles.filter((p) => p.missing_count > 0);
  const topCorr = eda.correlation.top_target_correlations ?? [];
  const hasDecisions = eda.technical_analysis.decisions.length > 0;
  const hasModels = eda.technical_analysis.models.length > 0;

  return (
    <ScrollArea className="min-h-0 flex-1 bg-background">
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <h2 className="truncate text-base font-semibold tracking-tight">
                {eda.file_name} — Deep EDA
              </h2>
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                {eda.problem_type.replace(/_/g, " ")}
              </span>
              {eda.target_column && (
                <span className="rounded-full border bg-muted px-2 py-0.5 font-mono text-[11px] text-foreground">
                  target: {eda.target_column}
                </span>
              )}
              {eda.technical_analysis.source === "ai" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  <Sparkles className="h-2.5 w-2.5" />
                  AI insights
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Interactive exploratory data analysis directly in Omnix — follows
              your light/dark theme automatically (press{" "}
              <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">
                D
              </kbd>{" "}
              to switch).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer gap-1.5 text-xs"
              disabled={isRefreshing}
              onClick={() => void loadEda({ refresh: true })}
            >
              {isRefreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Refresh
            </Button>
            {onShareEda && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                disabled={isSharing}
                onClick={() => void handleShareClick()}
              >
                {isSharing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                Share EDA
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer gap-1.5 text-xs"
              onClick={handleDownloadHtml}
              title="Optional offline HTML export with Light/Dark mode"
            >
              <Download className="h-3.5 w-3.5" />
              HTML
            </Button>
          </div>
        </div>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Rows", value: eda.rows.toLocaleString() },
            { label: "Columns", value: eda.columns.toLocaleString() },
            {
              label: "Completeness",
              value: `${eda.completeness_pct.toFixed(1)}%`,
              highlight: true,
            },
            {
              label: "Missing Cells",
              value: eda.total_missing_cells.toLocaleString(),
            },
            {
              label: "Duplicates",
              value: `${eda.duplicate_rows.toLocaleString()} (${eda.duplicate_pct}%)`,
            },
            {
              label: "Memory Est.",
              value: `${eda.memory_kb.toLocaleString()} KB`,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border bg-card p-3.5 shadow-2xs"
            >
              <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                {stat.label}
              </p>
              <p
                className={`mt-1 font-mono text-lg font-semibold ${
                  stat.highlight ? "text-primary" : "text-foreground"
                }`}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* Data Quality Findings */}
        {eda.insights.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">
              Data Quality Findings &amp; Risks
            </h3>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {eda.insights.map((insight, idx) => {
                const Icon =
                  insight.severity === "warn"
                    ? AlertTriangle
                    : insight.severity === "ok"
                      ? CheckCircle2
                      : Info;
                const borderClass =
                  insight.severity === "warn"
                    ? "border-l-amber-500"
                    : insight.severity === "ok"
                      ? "border-l-emerald-500"
                      : "border-l-sky-500";
                const iconClass =
                  insight.severity === "warn"
                    ? "text-amber-500"
                    : insight.severity === "ok"
                      ? "text-emerald-500"
                      : "text-sky-500";
                return (
                  <div
                    key={`${insight.title}-${idx}`}
                    className={`rounded-xl border border-l-4 bg-card p-4 ${borderClass}`}
                  >
                    <div className="flex items-start gap-2">
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`}
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-semibold">{insight.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {insight.detail}
                        </p>
                        <p className="text-[11px] font-medium text-foreground">
                          Action: {insight.action}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Correlation Heatmap + Target Correlations */}
        {eda.correlation.columns.length >= 2 && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">
              Correlation Heatmap (Pearson r)
            </h3>
            <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
              <div className="rounded-xl border bg-card p-4">
                <CorrelationHeatmap eda={eda} />
              </div>
              <div className="rounded-xl border bg-card p-4">
                <h4 className="mb-3 text-xs font-semibold text-muted-foreground uppercase">
                  Strongest Target Signals
                </h4>
                {topCorr.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No numeric correlations computed for the target column.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {topCorr.slice(0, 10).map((item) => {
                      const pct = Math.min(100, Math.abs(item.r) * 100);
                      const isPos = item.r >= 0;
                      return (
                        <div
                          key={item.column}
                          className="grid grid-cols-[110px_1fr_52px] items-center gap-2 text-xs"
                        >
                          <span className="truncate font-mono text-[11px]">
                            {item.column}
                          </span>
                          <div className="h-2 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full ${
                                isPos ? "bg-emerald-500" : "bg-red-500"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-right font-mono text-[11px] text-muted-foreground">
                            {item.r >= 0 ? "+" : ""}
                            {item.r.toFixed(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Missing Values Breakdown */}
        {missingCols.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">
              Missing Values Breakdown ({missingCols.length} columns)
            </h3>
            <div className="rounded-xl border bg-card p-4">
              <div className="space-y-2.5">
                {missingCols.map((col) => (
                  <div
                    key={col.name}
                    className="grid grid-cols-[140px_1fr_90px] items-center gap-3 text-xs"
                  >
                    <span className="truncate font-mono text-[11px]">
                      {col.name}
                    </span>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          col.missing_pct >= 20 ? "bg-red-500" : "bg-amber-500"
                        }`}
                        style={{ width: `${Math.min(100, col.missing_pct)}%` }}
                      />
                    </div>
                    <span className="text-right font-mono text-[11px] text-muted-foreground">
                      {col.missing_count.toLocaleString()} ({col.missing_pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Technical Analysis */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              Technical Analysis &amp; Strategy
            </h3>
            <span className="rounded-full border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground uppercase">
              {eda.technical_analysis.source}
            </span>
          </div>
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs leading-relaxed text-foreground">
            <p>{eda.technical_analysis.summary}</p>
            {eda.technical_analysis.recommendation && (
              <p className="mt-2 font-medium text-primary">
                Recommendation: {eda.technical_analysis.recommendation}
              </p>
            )}
          </div>
          {hasDecisions && (
            <div className="grid gap-3 md:grid-cols-2">
              {eda.technical_analysis.decisions.map((dec) => (
                <div
                  key={`${dec.topic}-${dec.choice}`}
                  className="rounded-xl border bg-card p-4"
                >
                  <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {dec.topic}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-primary">
                    {dec.choice}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {dec.why}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3 border-t pt-2.5 text-[11px]">
                    <div>
                      <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Pros
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                        {dec.pros.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-red-600 dark:text-red-400">
                        Cons
                      </p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                        {dec.cons.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {hasModels && (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {eda.technical_analysis.models.map((model) => (
                <div key={model.name} className="rounded-xl border bg-card p-4">
                  <p className="text-xs font-semibold">{model.name}</p>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {model.when_to_use}
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 border-t pt-2 text-[10px]">
                    <div>
                      <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Pros
                      </p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-3.5 text-muted-foreground">
                        {model.pros.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-red-600 dark:text-red-400">
                        Cons
                      </p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-3.5 text-muted-foreground">
                        {model.cons.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Leakage Detective, Mentor Quiz & ML Formula Glossary */}
        <EdaMentorPanels eda={eda} />

        {/* Column Profiles Table */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">
            Column-by-Column Profile ({eda.column_profiles.length} columns)
          </h3>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b bg-muted/50 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  <th className="px-3 py-2">Column / Type</th>
                  <th className="px-3 py-2 text-right">Missing</th>
                  <th className="px-3 py-2 text-right">Unique</th>
                  <th className="px-3 py-2 text-right">Min / Med / Max</th>
                  <th className="px-3 py-2 text-right">Mean ± Std</th>
                  <th className="px-3 py-2 text-right">Skew / Outliers</th>
                  <th className="px-3 py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {eda.column_profiles.map((col) => (
                  <tr key={col.name} className="hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <p className="font-mono text-[11px] font-semibold">
                        {col.name}
                      </p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {col.dtype} · {col.semantic_type}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px]">
                      {col.missing_count.toLocaleString()}{" "}
                      <span className="text-muted-foreground">
                        ({col.missing_pct}%)
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px]">
                      {col.unique_count.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px]">
                      {col.semantic_type === "numeric"
                        ? `${fmt(col.min)} / ${fmt(col.median)} / ${fmt(col.max)}`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px]">
                      {col.semantic_type === "numeric"
                        ? `${fmt(col.mean)} ± ${fmt(col.std)}`
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px]">
                      {col.semantic_type === "numeric"
                        ? `${fmt(col.skewness)} / ${col.outlier_count}`
                        : "—"}
                    </td>
                    <td className="max-w-xs px-3 py-2 text-[11px] text-muted-foreground">
                      {col.recommended_action}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </ScrollArea>
  );
}
