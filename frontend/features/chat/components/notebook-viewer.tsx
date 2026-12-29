"use client";

import {
  Activity,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  History,
  Loader2,
  MoreHorizontal,
  Pencil,
  Play,
  Sparkles,
  Square,
  Table2,
  Wand2,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shadcn-ui/dropdown-menu";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { LineDiffView } from "@/features/chat/components/diff-view";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import { StdoutRenderer } from "@/features/chat/components/stdout-renderer";
import { trackEvent } from "@/lib/analytics";
import {
  type DatasetSummaryResponse,
  downloadDatasetBlob,
  exportNotebookColab,
  exportNotebookPython,
  getDatasetEda,
  getNotebookDetail,
  healNotebookCell,
  type NotebookCell,
  type NotebookDetailResponse,
  type NotebookResponse,
} from "@/lib/api";
import {
  consumePendingNotebookCommand,
  type NotebookCommandName,
} from "@/lib/command-actions";
import { handleApiError } from "@/lib/errors";
import { downloadNotebookVersion } from "@/lib/hooks";
import { resolveEffectiveModality } from "@/lib/modality";
import {
  type CellExecutionResult,
  type CellTable,
  type ExtractedMetric,
  mountDatasetInPyodide,
  runNotebookCell,
} from "@/lib/pyodide/runner";
import { buildEdaHtmlReport } from "@/lib/reports/eda-report";

function cellSourceToString(source: NotebookCell["source"]): string {
  if (Array.isArray(source)) {
    return source
      .map((part) => (typeof part === "string" ? part : ""))
      .join("");
  }
  return typeof source === "string" ? source : "";
}

type NotebookExecState = {
  cellResults: Record<number, CellExecutionResult>;
  healNotes: Record<number, string>;
  cellCodes: Record<number, string>;
  preHealCodes: Record<number, string>;
};

const MAX_NB_EXEC_CACHE = 12;
const notebookExecCache = new Map<string, NotebookExecState>();

function saveNotebookExecState(notebookId: string, state: NotebookExecState) {
  if (notebookExecCache.has(notebookId)) {
    notebookExecCache.delete(notebookId);
  } else if (notebookExecCache.size >= MAX_NB_EXEC_CACHE) {
    const oldest = notebookExecCache.keys().next().value;
    if (oldest) notebookExecCache.delete(oldest);
  }
  notebookExecCache.set(notebookId, state);
}

function formatCellValue(value: string | number | boolean | null): string {
  if (value === null) return "NaN";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "number") {
    if (Number.isInteger(value)) return value.toLocaleString();
    return Number(value.toFixed(4)).toString();
  }
  return value;
}

function formatTableAsMarkdown(table: CellTable): string {
  const indexHeader = table.indexName || "#";
  const headers = [indexHeader, ...table.columns];
  const separator = headers.map(() => "---");
  const lines = [
    `| ${headers.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...table.rows.map((row, rIdx) => {
      const cells = [
        table.index[rIdx] ?? String(rIdx),
        ...row.map((val) => formatCellValue(val)),
      ];
      return `| ${cells.join(" | ")} |`;
    }),
  ];
  if (table.truncated) {
    lines.push(
      `_(Showing ${table.rows.length} of ${table.totalRows.toLocaleString()} rows × ${table.totalCols.toLocaleString()} cols)_`,
    );
  }
  return lines.join("\n");
}

function formatCellOutputForCopy(result: CellExecutionResult): string {
  const parts: string[] = [];
  if (result.stdout?.trim()) {
    parts.push(result.stdout.trimEnd());
  }
  if (result.tables && result.tables.length > 0) {
    for (const table of result.tables) {
      parts.push(formatTableAsMarkdown(table));
    }
  }
  if (result.stderr?.trim()) {
    parts.push(`[stderr]\n${result.stderr.trimEnd()}`);
  }
  if (result.error?.trim()) {
    parts.push(`[error]\n${result.error.trimEnd()}`);
  }
  return parts.join("\n\n");
}

function NotebookDataTable({ table }: { table: CellTable }) {
  const [copiedTsv, setCopiedTsv] = useState(false);

  const handleCopyTsv = async () => {
    const header = [table.indexName ?? "", ...table.columns].join("\t");
    const body = table.rows.map((row, rIdx) =>
      [
        table.index[rIdx] ?? "",
        ...row.map((cell) => (cell === null ? "" : String(cell))),
      ].join("\t"),
    );
    try {
      await navigator.clipboard.writeText([header, ...body].join("\n"));
      setCopiedTsv(true);
      setTimeout(() => setCopiedTsv(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-border/80 bg-card shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/50 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <Table2 className="h-3.5 w-3.5 text-primary" />
          <span className="capitalize">{table.kind}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-normal text-muted-foreground">
            {table.totalRows.toLocaleString()} rows ×{" "}
            {table.totalCols.toLocaleString()} cols
          </span>
        </span>
        <div className="flex items-center gap-2">
          {table.truncated && (
            <span className="text-[10.5px] text-muted-foreground">
              Showing {table.rows.length} of {table.totalRows.toLocaleString()}{" "}
              rows
              {table.totalCols > table.columns.length
                ? ` · ${table.columns.length}/${table.totalCols} cols`
                : ""}
            </span>
          )}
          <button
            type="button"
            onClick={handleCopyTsv}
            aria-label="Copy table as TSV"
            title="Copy table for Excel or Google Sheets"
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          >
            {copiedTsv ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      <div className="max-h-80 overflow-auto">
        <table className="w-full border-collapse text-left text-[11.5px]">
          <thead className="sticky top-0 z-10 border-b border-border/80 bg-muted/95 text-[11px] font-semibold text-foreground backdrop-blur">
            <tr>
              <th className="sticky left-0 z-20 border-r border-border/60 bg-muted/95 px-2.5 py-1.5 font-mono text-[10.5px] font-medium text-muted-foreground whitespace-nowrap">
                {table.indexName || "#"}
              </th>
              {table.columns.map((col, cIdx) => {
                const sampleVal = table.rows.find((r) => r[cIdx] !== null)?.[
                  cIdx
                ];
                const isNumeric = typeof sampleVal === "number";
                return (
                  <th
                    key={col}
                    className={`px-3 py-1.5 whitespace-nowrap ${
                      isNumeric ? "text-right" : "text-left"
                    }`}
                  >
                    {col}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {table.rows.map((row, rIdx) => {
              const rowKey = table.index[rIdx] ?? `row-${rIdx}`;
              return (
                <tr
                  key={rowKey}
                  className="transition-colors odd:bg-background even:bg-muted/25 hover:bg-primary/5"
                >
                  <td className="sticky left-0 border-r border-border/50 bg-muted/60 px-2.5 py-1.5 font-mono text-[10.5px] font-medium text-muted-foreground whitespace-nowrap">
                    {table.index[rIdx] ?? rIdx}
                  </td>
                  {row.map((val, cIdx) => {
                    const isNumeric = typeof val === "number";
                    const isNull = val === null;
                    const colKey = table.columns[cIdx] ?? `col-${cIdx}`;
                    return (
                      <td
                        key={`${rowKey}:${colKey}`}
                        className={`max-w-[260px] truncate px-3 py-1.5 whitespace-nowrap ${
                          isNumeric ? "text-right font-mono tabular-nums" : ""
                        }`}
                        title={isNull ? "Missing (NaN)" : String(val)}
                      >
                        {isNull ? (
                          <span className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground/80 italic">
                            NaN
                          </span>
                        ) : (
                          formatCellValue(val)
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NotebookCodeCell({
  code,
  index,
  result,
  isRunning,
  isHealing,
  isQueued,
  healNote,
  preHealCode,
  onRun,
  onHeal,
  onCodeChange,
}: {
  code: string;
  index: number;
  result?: CellExecutionResult;
  isRunning: boolean;
  isHealing: boolean;
  isQueued?: boolean;
  healNote?: string;
  preHealCode?: string;
  onRun: () => void;
  onHeal: () => void;
  onCodeChange: (nextCode: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copiedStdout, setCopiedStdout] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(code);
  const [showHealDiff, setShowHealDiff] = useState(false);
  const cellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isEditing) setDraft(code);
  }, [code, isEditing]);

  useEffect(() => {
    if (isRunning) {
      cellRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isRunning]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleCopyStdout = async () => {
    if (!result) return;
    const text = formatCellOutputForCopy(result);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStdout(true);
      toast.success(`Copied Out [${index}]`);
      setTimeout(() => setCopiedStdout(false), 1500);
    } catch {
      toast.error("Unable to copy output");
    }
  };

  const commitEdit = () => {
    onCodeChange(draft);
    setIsEditing(false);
  };

  const hasError = Boolean(result?.error);
  const hasCopyableOutput = Boolean(
    result &&
      (result.stdout?.trim() ||
        result.stderr?.trim() ||
        result.tables.length > 0 ||
        result.error?.trim()),
  );
  const hasOutput = Boolean(
    result &&
      (result.stdout ||
        result.stderr ||
        result.tables.length > 0 ||
        result.images.length > 0 ||
        result.error),
  );

  const wrapperClass = isRunning
    ? "border-primary border-l-4 border-l-primary bg-primary/[0.03] shadow-sm ring-2 ring-primary/20"
    : isHealing
      ? "border-amber-500/70 border-l-4 border-l-amber-500 bg-amber-500/[0.03] shadow-sm ring-2 ring-amber-500/20"
      : hasError
        ? "border-destructive/50 border-l-4 border-l-destructive bg-muted/30"
        : result
          ? "border-border border-l-4 border-l-emerald-500/80 bg-muted/30"
          : isQueued
            ? "border-border border-l-4 border-l-primary/40 bg-muted/20"
            : "border-border bg-muted/30";

  return (
    <div
      ref={cellRef}
      data-cell-index={index}
      className={`min-w-0 max-w-full overflow-hidden rounded-lg border transition-all duration-150 focus-within:ring-2 focus-within:ring-primary/40 ${wrapperClass}`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px] ${
          isRunning
            ? "bg-primary/10 text-foreground"
            : isHealing
              ? "bg-amber-500/10 text-foreground"
              : "bg-muted/50 text-muted-foreground"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-medium">
            In [{isRunning ? "*" : index}]
          </span>
          <span className="text-muted-foreground/60">·</span>
          <span className="font-mono text-[10.5px] opacity-80">python</span>

          {isRunning && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              Running...
            </span>
          )}
          {!isRunning && isHealing && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-semibold text-white">
              <Wand2 className="h-2.5 w-2.5 animate-pulse" />
              Auto-healing...
            </span>
          )}
          {!isRunning && !isHealing && isQueued && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              <Clock className="h-2.5 w-2.5" />
              Queued
            </span>
          )}
          {!isRunning && !isHealing && !isQueued && result && !hasError && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-2.5 w-2.5" />
              {result.durationMs}ms
            </span>
          )}
          {!isRunning && !isHealing && !isQueued && hasError && (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-semibold text-destructive">
              <XCircle className="h-2.5 w-2.5" />
              Error
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (isEditing) {
                commitEdit();
              } else {
                setDraft(code);
                setIsEditing(true);
              }
            }}
            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded px-2 py-1 transition-colors hover:bg-background hover:text-foreground xl:min-h-0 xl:px-1.5 xl:py-0.5"
            aria-label={isEditing ? `Save cell ${index}` : `Edit cell ${index}`}
          >
            {isEditing ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" />
                Save
              </>
            ) : (
              <>
                <Pencil className="h-3 w-3" />
                Edit
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              const targetCode = isEditing ? draft : code;
              if (isEditing) {
                onCodeChange(draft);
                setIsEditing(false);
              }
              if (targetCode !== code) onCodeChange(targetCode);
              onRun();
            }}
            disabled={isRunning || isHealing}
            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded px-2 py-1 font-medium text-emerald-600 transition-colors hover:bg-background disabled:opacity-50 dark:text-emerald-400 xl:min-h-0 xl:px-1.5 xl:py-0.5"
            title="Run cell in browser (Pyodide WebAssembly sandbox)"
            aria-label={`Run cell ${index}`}
          >
            {isRunning ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            {isRunning ? "Running" : "Run"}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded px-2 py-1 transition-colors hover:bg-background hover:text-foreground xl:min-h-0 xl:px-1.5 xl:py-0.5"
            aria-label={`Copy cell ${index}`}
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      {isEditing ? (
        <div className="p-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraft(code);
                setIsEditing(false);
              } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                commitEdit();
                onRun();
              }
            }}
            aria-label={`Edit Python code for cell ${index}`}
            spellCheck={false}
            rows={Math.max(4, draft.split("\n").length + 1)}
            className="w-full resize-y rounded-md border bg-background p-2.5 font-mono text-xs leading-relaxed text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <p className="mt-1 px-1 text-[10px] text-muted-foreground">
            Press Ctrl/⌘+Enter to save &amp; run, or Esc to cancel.
          </p>
        </div>
      ) : (
        <div className="min-w-0 max-w-full overflow-x-auto px-3 py-2 text-xs">
          <MarkdownContent
            hideCodeHeader
            content={`\`\`\`python\n${code}\n\`\`\``}
          />
        </div>
      )}

      {healNote && (
        <div className="space-y-2 border-t bg-primary/5 px-3 py-1.5 text-[11px] text-primary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="inline-flex items-center gap-1 font-medium">
                <Wand2 className="h-3 w-3" />
                AI patched:
              </span>{" "}
              {healNote}
            </span>
            {preHealCode && preHealCode !== code && (
              <button
                type="button"
                onClick={() => setShowHealDiff((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-primary/30 bg-background px-1.5 py-0.5 text-[10px] font-medium hover:bg-primary/10"
              >
                <GitCompareArrows className="h-3 w-3" />
                {showHealDiff ? "Hide diff" : "Show diff"}
              </button>
            )}
          </div>
          {showHealDiff && preHealCode && (
            <LineDiffView
              before={preHealCode}
              after={code}
              beforeLabel="Original"
              afterLabel="AI Patched"
            />
          )}
        </div>
      )}

      {hasOutput && result && (
        <div className="space-y-2.5 border-t bg-background/90 p-3 text-xs">
          <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-muted-foreground">
            <span>Out [{index}]</span>
            {hasCopyableOutput && (
              <button
                type="button"
                onClick={handleCopyStdout}
                aria-label={`Copy output for cell ${index}`}
                title="Copy stdout, tables, stderr, and errors"
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-sans text-[10.5px] transition-colors hover:bg-muted hover:text-foreground"
              >
                {copiedStdout ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy output
                  </>
                )}
              </button>
            )}
          </div>

          {result.stdout && <StdoutRenderer stdout={result.stdout} />}

          {result.tables && result.tables.length > 0 && (
            <div className="space-y-2.5">
              {result.tables.map((table, tIdx) => (
                <NotebookDataTable
                  key={`${index}-table-${tIdx}-${table.totalRows}`}
                  table={table}
                />
              ))}
            </div>
          )}

          {result.stderr && (
            <pre className="max-h-48 overflow-auto rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-amber-700 dark:text-amber-300">
              {result.stderr}
            </pre>
          )}

          {result.images.length > 0 && (
            <div className="space-y-2">
              {result.images.map((src, imgIdx) => (
                <figure key={`${index}-${src.slice(-24)}`} className="m-0">
                  {/* biome-ignore lint/performance/noImgElement: base64 PNG from Pyodide matplotlib */}
                  <img
                    src={src}
                    alt={`Chart ${imgIdx + 1} from cell ${index}`}
                    className="h-auto max-h-96 max-w-full rounded-md border bg-white p-1"
                  />
                </figure>
              ))}
            </div>
          )}

          {result.error && (
            <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5">
              <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] text-destructive">
                {result.error}
              </pre>
              <Button
                size="sm"
                variant="outline"
                className="h-7 cursor-pointer gap-1.5 text-[11px]"
                onClick={onHeal}
                disabled={isHealing || isRunning}
              >
                {isHealing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Wand2 className="h-3 w-3" />
                )}
                Fix with AI &amp; Re-run
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function NotebookViewer({
  notebooks,
  isLoadingList,
  selectedNotebookId,
  onSelectNotebook,
  hasDataset,
  datasetSummary,
  isGenerating,
  onOpenGenerateDialog,
  onOpenEda,
}: {
  notebooks: NotebookResponse[];
  isLoadingList: boolean;
  selectedNotebookId: string | null;
  onSelectNotebook: (notebookId: string) => void;
  hasDataset: boolean;
  datasetSummary?: DatasetSummaryResponse | null;
  isGenerating: boolean;
  onOpenGenerateDialog: () => void;
  onOpenEda?: () => void;
}) {
  const [detail, setDetail] = useState<NotebookDetailResponse | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isExportingPy, setIsExportingPy] = useState(false);
  const [isExportingEda, setIsExportingEda] = useState(false);

  // Resizable version history rail (desktop)
  const [versionRailWidth, setVersionRailWidth] = useState(224);
  const isDraggingRailRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(
        "omnix:notebook-version-rail-width",
      );
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 152 && parsed <= 440) {
          setVersionRailWidth(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isDraggingRailRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const next = Math.round(
        Math.min(440, Math.max(152, e.clientX - rect.left)),
      );
      setVersionRailWidth(next);
    };
    const handlePointerUp = () => {
      if (!isDraggingRailRef.current) return;
      isDraggingRailRef.current = false;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      setVersionRailWidth((current) => {
        try {
          window.localStorage.setItem(
            "omnix:notebook-version-rail-width",
            String(current),
          );
        } catch {
          // ignore storage errors
        }
        return current;
      });
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, []);

  // P3: Pyodide sandbox execution + self-healing state
  const [cellCodes, setCellCodes] = useState<Record<number, string>>({});
  const [preHealCodes, setPreHealCodes] = useState<Record<number, string>>({});
  const [cellResults, setCellResults] = useState<
    Record<number, CellExecutionResult>
  >({});
  const [healNotes, setHealNotes] = useState<Record<number, string>>({});
  const [runningCellIdx, setRunningCellIdx] = useState<number | null>(null);
  const [healingCellIdx, setHealingCellIdx] = useState<number | null>(null);
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [queuedCells, setQueuedCells] = useState<number[]>([]);
  const [runAllProgress, setRunAllProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const stopRunAllRef = useRef(false);
  const [autoHeal, setAutoHeal] = useState(true);
  const [sandboxStatus, setSandboxStatus] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const uniqueNotebooks = useMemo(() => {
    const seen = new Set<number>();
    const out: NotebookResponse[] = [];
    for (const nb of notebooks) {
      if (seen.has(nb.version)) continue;
      seen.add(nb.version);
      out.push(nb);
    }
    return out;
  }, [notebooks]);

  const activeId =
    selectedNotebookId &&
    uniqueNotebooks.some((n) => n.notebook_id === selectedNotebookId)
      ? selectedNotebookId
      : (uniqueNotebooks[0]?.notebook_id ?? null);

  const {
    data: swrDetail,
    isLoading: isSwrLoadingDetail,
    error: swrDetailError,
  } = useSWR<NotebookDetailResponse>(
    activeId ? ["notebook-detail", activeId] : null,
    () => getNotebookDetail(activeId as string),
    {
      revalidateIfStale: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      keepPreviousData: false,
    },
  );

  useEffect(() => {
    setDetail(swrDetail ?? null);
    setIsLoadingDetail(Boolean(activeId && isSwrLoadingDetail && !swrDetail));
  }, [activeId, swrDetail, isSwrLoadingDetail]);

  useEffect(() => {
    if (swrDetailError) {
      handleApiError(swrDetailError, "Failed to load notebook preview");
    }
  }, [swrDetailError]);

  useEffect(() => {
    if (!activeId) {
      setCellResults({});
      setHealNotes({});
      setCellCodes({});
      setPreHealCodes({});
      return;
    }
    const saved = notebookExecCache.get(activeId);
    if (saved) {
      setCellResults(saved.cellResults);
      setHealNotes(saved.healNotes);
      setCellCodes(saved.cellCodes);
      setPreHealCodes(saved.preHealCodes);
    } else {
      setCellResults({});
      setHealNotes({});
      setCellCodes({});
      setPreHealCodes({});
    }
  }, [activeId]);

  useEffect(() => {
    if (!activeId) return;
    if (
      Object.keys(cellResults).length === 0 &&
      Object.keys(healNotes).length === 0 &&
      Object.keys(cellCodes).length === 0 &&
      Object.keys(preHealCodes).length === 0
    ) {
      return;
    }
    saveNotebookExecState(activeId, {
      cellResults,
      healNotes,
      cellCodes,
      preHealCodes,
    });
  }, [activeId, cellResults, healNotes, cellCodes, preHealCodes]);

  const allMetrics = useMemo<ExtractedMetric[]>(() => {
    const map = new Map<string, string>();
    for (const res of Object.values(cellResults)) {
      for (const m of res.metrics) {
        map.set(m.label, m.value);
      }
    }
    return Array.from(map.entries()).map(([label, value]) => ({
      label,
      value,
    }));
  }, [cellResults]);

  const allImages = useMemo<string[]>(() => {
    const imgs: string[] = [];
    for (const res of Object.values(cellResults)) {
      imgs.push(...res.images);
    }
    return imgs;
  }, [cellResults]);

  const handleExportEdaReport = async () => {
    if (!detail || isExportingEda) return;
    setIsExportingEda(true);
    try {
      const rawTarget =
        typeof detail.notebook_metadata?.target_column === "string"
          ? detail.notebook_metadata.target_column
          : null;
      // Avoid passing a legacy unsplit semicolon string to the backend.
      const cleanTarget =
        rawTarget && ![";", "\t", "|"].some((d) => rawTarget.includes(d))
          ? rawTarget
          : null;
      const eda = await getDatasetEda(detail.project_id, {
        targetColumn: cleanTarget,
        includeAi: true,
      });
      const html = buildEdaHtmlReport({
        notebook: detail,
        dataset: datasetSummary,
        eda,
        metrics: allMetrics,
        images: allImages,
      });
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `omnix_eda_report_v${detail.version}.html`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      trackEvent("eda_report_exported", {
        version: detail.version,
        ai_enriched: eda.technical_analysis.source === "ai",
      });
      toast.success("Exported Deep EDA HTML report with heatmap & analysis");
    } catch (error) {
      handleApiError(error, "Failed to generate EDA report");
    } finally {
      setIsExportingEda(false);
    }
  };

  const handleOpenInColab = async () => {
    if (!detail) return;
    setIsDownloading(true);
    try {
      const blob = await exportNotebookColab(detail.notebook_id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `notebook_v${detail.version}_colab_gpu.ipynb`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      trackEvent("notebook_opened_colab", { version: detail.version });
      window.open(
        "https://colab.research.google.com/#create=true",
        "_blank",
        "noopener,noreferrer",
      );
      toast.success(
        "GPU-ready notebook downloaded (T4 + dataset cell included) — upload it in Google Colab.",
      );
    } catch (error) {
      handleApiError(error, "Failed to export Colab GPU notebook");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadActive = async () => {
    if (!detail) return;
    setIsDownloading(true);
    try {
      await downloadNotebookVersion(detail.notebook_id, detail.version);
      trackEvent("notebook_downloaded", { version: detail.version });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleExportPy = async () => {
    if (!detail) return;
    setIsExportingPy(true);
    try {
      const blob = await exportNotebookPython(detail.notebook_id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `notebook_v${detail.version}.py`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      trackEvent("notebook_exported_py", { version: detail.version });
      toast.success("Exported as Python script (.py)");
    } catch (error) {
      handleApiError(error, "Failed to export Python script");
    } finally {
      setIsExportingPy(false);
    }
  };

  const datasetModality = resolveEffectiveModality(datasetSummary);
  const isComplexModality = datasetModality !== "tabular";

  const executeSingleCell = async (
    cellIdx: number,
    code: string,
    allowAutoHeal: boolean,
  ): Promise<CellExecutionResult | null> => {
    setRunningCellIdx(cellIdx);
    setLiveAnnouncement(`Running cell ${cellIdx}`);
    try {
      if (
        !isComplexModality &&
        datasetSummary?.project_id &&
        datasetSummary?.file_name
      ) {
        const datasetKey = `${datasetSummary.dataset_id}:${datasetSummary.file_name}`;
        await mountDatasetInPyodide(
          datasetKey,
          datasetSummary.file_name,
          async () => {
            const blob = await downloadDatasetBlob(datasetSummary.project_id);
            return new Uint8Array(await blob.arrayBuffer());
          },
          setSandboxStatus,
        );
      } else if (isComplexModality) {
        setSandboxStatus(
          "Running without mounting large multimodal archive (use Colab GPU for PyTorch training)...",
        );
      }

      let currentCode = code;
      let result = await runNotebookCell(currentCode, setSandboxStatus);
      trackEvent("notebook_run_pyodide", {
        cell_index: cellIdx,
        has_error: Boolean(result.error),
      });
      setCellResults((prev) => ({ ...prev, [cellIdx]: result }));

      if (allowAutoHeal && detail && result.error) {
        setLiveAnnouncement(`Cell ${cellIdx} failed. Starting auto-heal.`);
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          setHealingCellIdx(cellIdx);
          setSandboxStatus(
            `Auto-healing cell ${cellIdx} (attempt ${attempt}/2)...`,
          );
          try {
            const heal = await healNotebookCell(detail.notebook_id, {
              cell_index: cellIdx,
              source: currentCode,
              traceback: result.error,
            });
            setPreHealCodes((prev) =>
              prev[cellIdx] ? prev : { ...prev, [cellIdx]: currentCode },
            );
            currentCode = heal.patched_source;
            setCellCodes((prev) => ({ ...prev, [cellIdx]: currentCode }));
            setHealNotes((prev) => ({ ...prev, [cellIdx]: heal.explanation }));
            setHealingCellIdx(null);
            result = await runNotebookCell(currentCode, setSandboxStatus);
            setCellResults((prev) => ({ ...prev, [cellIdx]: result }));
            if (!result.error) {
              setLiveAnnouncement(`Cell ${cellIdx} healed and succeeded.`);
              break;
            }
          } catch (healErr) {
            setHealingCellIdx(null);
            handleApiError(healErr, "Auto-heal failed");
            break;
          }
        }
      } else if (!result.error) {
        setLiveAnnouncement(
          `Cell ${cellIdx} completed in ${result.durationMs}ms.`,
        );
      } else {
        setLiveAnnouncement(`Cell ${cellIdx} finished with an error.`);
      }
      return result;
    } catch (err) {
      handleApiError(err, "Pyodide execution failed");
      return null;
    } finally {
      setRunningCellIdx(null);
      setHealingCellIdx(null);
      setSandboxStatus(null);
    }
  };

  const handleHealAndRerun = async (cellIdx: number, source: string) => {
    if (!detail) return;
    const prevErr = cellResults[cellIdx]?.error;
    if (!prevErr) return;

    setHealingCellIdx(cellIdx);
    try {
      const heal = await healNotebookCell(detail.notebook_id, {
        cell_index: cellIdx,
        source,
        traceback: prevErr,
      });
      setPreHealCodes((prev) =>
        prev[cellIdx] ? prev : { ...prev, [cellIdx]: source },
      );
      setCellCodes((prev) => ({ ...prev, [cellIdx]: heal.patched_source }));
      setHealNotes((prev) => ({ ...prev, [cellIdx]: heal.explanation }));
      trackEvent("notebook_cell_healed", {
        cell_index: cellIdx,
        mode: "manual",
      });
      setHealingCellIdx(null);
      setLiveAnnouncement(`Cell ${cellIdx} patched with AI. Re-running.`);
      await executeSingleCell(cellIdx, heal.patched_source, false);
      toast.success("Cell patched and re-executed");
    } catch (err) {
      handleApiError(err, "Failed to heal cell");
    } finally {
      setHealingCellIdx(null);
    }
  };

  const handleRunAll = async () => {
    if (!detail) return;
    const codeIndices: number[] = [];
    let cIdx = 0;
    for (const cell of detail.content?.cells || []) {
      if (cell.cell_type !== "code") continue;
      cIdx += 1;
      codeIndices.push(cIdx);
    }
    if (codeIndices.length === 0) return;

    stopRunAllRef.current = false;
    setIsRunningAll(true);
    setQueuedCells(codeIndices);
    setRunAllProgress({ done: 0, total: codeIndices.length });

    try {
      let completed = 0;
      for (const idx of codeIndices) {
        if (stopRunAllRef.current) {
          setLiveAnnouncement("Stopped Run All.");
          toast.info("Stopped remaining cells.");
          break;
        }
        setQueuedCells((prev) => prev.filter((item) => item !== idx));
        const code =
          cellCodes[idx] ??
          cellSourceToString(
            (detail.content?.cells || []).filter((c) => c.cell_type === "code")[
              idx - 1
            ]?.source ?? "",
          );
        await executeSingleCell(idx, code, autoHeal);
        completed += 1;
        setRunAllProgress({ done: completed, total: codeIndices.length });
      }
    } finally {
      setIsRunningAll(false);
      setQueuedCells([]);
      setRunAllProgress(null);
      stopRunAllRef.current = false;
    }
  };

  const handleStopRunAll = () => {
    stopRunAllRef.current = true;
    setQueuedCells([]);
  };

  const handleClearOutputs = () => {
    setCellResults({});
    setHealNotes({});
    toast.success("Cleared all cell outputs.");
  };

  const handleCopyAllOutputs = async () => {
    const entries = Object.entries(cellResults)
      .map(([idx, res]) => [Number(idx), res] as const)
      .sort(([a], [b]) => a - b);

    const sections: string[] = [];
    for (const [idx, res] of entries) {
      const formatted = formatCellOutputForCopy(res);
      if (formatted) {
        sections.push(`### Out [${idx}]\n\n${formatted}`);
      }
    }
    if (sections.length === 0) {
      toast.info("No text or table outputs to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(sections.join("\n\n---\n\n"));
      toast.success(
        `Copied outputs from ${sections.length} ${sections.length === 1 ? "cell" : "cells"}.`,
      );
    } catch {
      toast.error("Unable to copy outputs");
    }
  };

  const hasAnyResults = Object.keys(cellResults).length > 0;

  // Keep latest handlers in refs for Command Palette cross-tab triggers.
  const commandHandlersRef = useRef({
    runAll: handleRunAll,
    download: handleDownloadActive,
    exportPy: handleExportPy,
    hasDetail: Boolean(detail),
    isRunningAll,
  });
  commandHandlersRef.current = {
    runAll: handleRunAll,
    download: handleDownloadActive,
    exportPy: handleExportPy,
    hasDetail: Boolean(detail),
    isRunningAll,
  };

  useEffect(() => {
    const execute = (command: NotebookCommandName) => {
      const h = commandHandlersRef.current;
      if (!h.hasDetail) return;
      if (command === "run-all") {
        if (!h.isRunningAll) void h.runAll();
      } else if (command === "download-ipynb") {
        void h.download();
      } else if (command === "export-py") {
        void h.exportPy();
      }
    };

    const onCommand = (e: Event) => {
      const detailObj = (e as CustomEvent<{ command?: NotebookCommandName }>)
        .detail;
      if (detailObj?.command) {
        execute(detailObj.command);
      }
    };

    window.addEventListener("omnix:notebook-command", onCommand);
    if (commandHandlersRef.current.hasDetail) {
      const pending = consumePendingNotebookCommand();
      if (pending) execute(pending);
    }
    return () => {
      window.removeEventListener("omnix:notebook-command", onCommand);
    };
  }, []);

  useEffect(() => {
    if (!detail) return;
    const pending = consumePendingNotebookCommand();
    if (!pending) return;
    const h = commandHandlersRef.current;
    if (pending === "run-all") {
      if (!h.isRunningAll) void h.runAll();
    } else if (pending === "download-ipynb") {
      void h.download();
    } else if (pending === "export-py") {
      void h.exportPy();
    }
  }, [detail]);

  if (isLoadingList) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <LoadingSpinner text="Loading notebook versions..." />
      </div>
    );
  }

  if (notebooks.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <EmptyState
          icon={FileCode2}
          title="No notebooks generated yet"
          description={
            hasDataset
              ? "Configure your target column and generate a structured Jupyter notebook you can inspect, run in-browser, and share."
              : "Upload a dataset or pick a sample dataset first, then generate a notebook."
          }
          action={
            hasDataset ? (
              <Button
                size="sm"
                className="cursor-pointer gap-2"
                onClick={onOpenGenerateDialog}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Generate Notebook
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  const cells = detail?.content?.cells || [];
  let codeIndex = 0;

  return (
    <div
      ref={containerRef}
      className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-x-hidden xl:flex-row"
    >
      {/* Version History Rail (horizontal strip on mobile/iPad, resizable sidebar on xl desktop) */}
      <aside
        className="flex min-w-0 shrink-0 flex-col border-b bg-muted/20 xl:w-[var(--version-rail-width)] xl:border-b-0"
        style={
          {
            "--version-rail-width": `${versionRailWidth}px`,
          } as React.CSSProperties
        }
      >
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <History className="h-3.5 w-3.5" />
            Versions ({uniqueNotebooks.length}/10)
          </span>
          {hasDataset && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 cursor-pointer px-2.5 text-[11px] xl:h-6 xl:px-2"
              onClick={onOpenGenerateDialog}
              disabled={isGenerating}
            >
              {isGenerating ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                "+ New"
              )}
            </Button>
          )}
        </div>
        <div className="flex gap-1.5 overflow-x-auto p-2 xl:flex-col xl:overflow-x-hidden xl:overflow-y-auto">
          {uniqueNotebooks.map((nb) => {
            const isSelected = nb.notebook_id === activeId;
            const meta = nb.notebook_metadata;
            const versionDescription =
              (typeof meta?.description === "string" &&
                meta.description.trim()) ||
              (typeof meta?.instructions === "string" &&
                meta.instructions.trim()) ||
              (meta?.source_dataset
                ? `${(meta.problem_type || "ML").replace(/_/g, " ")} notebook for ${meta.source_dataset}`
                : "");
            return (
              <button
                key={nb.notebook_id}
                type="button"
                onClick={() => onSelectNotebook(nb.notebook_id)}
                className={`flex min-w-[168px] max-w-[220px] shrink-0 cursor-pointer flex-col items-start overflow-hidden rounded-md border px-2.5 py-2 text-left text-xs transition-colors xl:w-full xl:min-w-0 xl:max-w-full ${
                  isSelected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-transparent bg-background hover:border-border hover:bg-muted/50"
                }`}
              >
                <div className="flex w-full min-w-0 items-center justify-between gap-2">
                  <span className="shrink-0 font-mono font-semibold">
                    v{nb.version}
                  </span>
                  <span className="truncate text-[10px] text-muted-foreground">
                    {new Date(nb.created_at).toLocaleDateString()}
                  </span>
                </div>
                {versionDescription && (
                  <p
                    className="mt-1 line-clamp-2 w-full min-w-0 break-words text-[10px] leading-snug text-muted-foreground"
                    title={versionDescription}
                  >
                    {versionDescription}
                  </p>
                )}
                {meta?.target_column && (
                  <span
                    className="mt-1 w-full min-w-0 truncate text-[10px] text-muted-foreground"
                    title={`Target: ${meta.target_column}`}
                  >
                    target:{" "}
                    <span className="font-mono text-foreground/80">
                      {meta.target_column}
                    </span>
                  </span>
                )}
                {meta?.problem_type && (
                  <span className="mt-1 max-w-full truncate rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">
                    {meta.problem_type.replace(/_/g, " ")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Resizable divider handle between versions rail and notebook cells */}
      <button
        type="button"
        aria-label="Resize versions column"
        title="Drag to resize versions column (double-click to reset)"
        onPointerDown={(e) => {
          e.preventDefault();
          isDraggingRailRef.current = true;
          document.body.style.userSelect = "none";
          document.body.style.cursor = "col-resize";
        }}
        onDoubleClick={() => {
          setVersionRailWidth(224);
          try {
            window.localStorage.setItem(
              "omnix:notebook-version-rail-width",
              "224",
            );
          } catch {
            // ignore
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            setVersionRailWidth((w) => Math.max(152, w - 16));
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            setVersionRailWidth((w) => Math.min(440, w + 16));
          }
        }}
        className="group relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-r bg-border/30 transition-colors hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none xl:flex"
      >
        <span className="h-8 w-0.5 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary" />
      </button>

      {/* Notebook Cell Viewer */}
      <div className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2 xl:flex-wrap xl:px-4 xl:py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium font-mono">
              {detail ? `notebook_v${detail.version}.ipynb` : "Loading..."}
            </p>
            {detail?.notebook_metadata?.source_dataset && (
              <p className="truncate text-[11px] text-muted-foreground">
                Source: {detail.notebook_metadata.source_dataset}
                {detail.notebook_metadata.target_column
                  ? ` · Target: ${detail.notebook_metadata.target_column}`
                  : ""}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 xl:flex-wrap">
            <label className="mr-1 hidden cursor-pointer items-center gap-1 text-[11px] text-muted-foreground xl:inline-flex">
              <input
                type="checkbox"
                checked={autoHeal}
                onChange={(e) => setAutoHeal(e.target.checked)}
                className="accent-primary"
              />
              Auto-heal
            </label>
            {isRunningAll ? (
              <Button
                variant="outline"
                size="sm"
                className="h-9 cursor-pointer gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive xl:h-8"
                onClick={handleStopRunAll}
                title="Stop after the currently running cell finishes"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-9 cursor-pointer gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 xl:h-8"
                disabled={!detail || runningCellIdx !== null}
                onClick={handleRunAll}
                title="Execute all code cells in browser via Pyodide WebAssembly"
              >
                <Play className="h-3.5 w-3.5" />
                Run All
              </Button>
            )}

            {/* Mobile & iPad overflow menu for secondary notebook actions */}
            <div className="xl:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 w-9 cursor-pointer p-0"
                      aria-label="More notebook actions"
                    />
                  }
                >
                  <MoreHorizontal className="h-4 w-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => setAutoHeal((v) => !v)}>
                    <Wand2 className="h-3.5 w-3.5" />
                    Auto-heal: {autoHeal ? "On" : "Off"}
                  </DropdownMenuItem>
                  {hasAnyResults && !isRunningAll && (
                    <>
                      <DropdownMenuItem onClick={handleCopyAllOutputs}>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Outputs
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={runningCellIdx !== null}
                        onClick={handleClearOutputs}
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        Clear Outputs
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={!detail || isExportingEda}
                    onClick={() => {
                      if (onOpenEda) onOpenEda();
                      else void handleExportEdaReport();
                    }}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    EDA Report
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!detail || isDownloading}
                    onClick={handleOpenInColab}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Colab
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!detail || isExportingPy}
                    onClick={handleExportPy}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Export .py
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!detail || isDownloading}
                    onClick={handleDownloadActive}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .ipynb
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="hidden items-center gap-1.5 xl:flex xl:flex-wrap">
              {hasAnyResults && !isRunningAll && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 cursor-pointer gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                    onClick={handleCopyAllOutputs}
                    title="Copy all cell outputs (stdout, tables, stderr, errors) as Markdown"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Outputs
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 cursor-pointer gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                    disabled={runningCellIdx !== null}
                    onClick={handleClearOutputs}
                    title="Clear all cell outputs"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Clear
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                disabled={!detail || isExportingEda}
                onClick={() => {
                  if (onOpenEda) {
                    onOpenEda();
                  } else {
                    void handleExportEdaReport();
                  }
                }}
                title={
                  onOpenEda
                    ? "Open interactive EDA report in Omnix"
                    : "Generate deep standalone EDA report with correlation heatmap & AI technical analysis"
                }
              >
                {isExportingEda ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                )}
                EDA
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                disabled={!detail || isDownloading}
                onClick={handleOpenInColab}
                title="Download .ipynb and open Google Colab"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Colab
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                disabled={!detail || isExportingPy}
                onClick={handleExportPy}
              >
                {isExportingPy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                .py
              </Button>
              <Button
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                disabled={!detail || isDownloading}
                onClick={handleDownloadActive}
              >
                {isDownloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                .ipynb
              </Button>
            </div>
          </div>
        </div>

        <output aria-live="polite" className="sr-only">
          {liveAnnouncement}
        </output>

        {isComplexModality && detail && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-800 dark:text-amber-200">
            <span>
              PyTorch / {datasetModality} notebook detected — large archives are
              not auto-downloaded into browser Pyodide WASM. Run on a free T4
              GPU in Google Colab.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 cursor-pointer gap-1 border-amber-500/40 bg-background/80 px-2 text-[10.5px] text-foreground hover:bg-background"
              disabled={isDownloading}
              onClick={handleOpenInColab}
            >
              <ExternalLink className="h-3 w-3" />
              Open in Colab (GPU)
            </Button>
          </div>
        )}

        {(sandboxStatus || (isRunningAll && runAllProgress)) && (
          <div className="space-y-1.5 border-b bg-primary/5 px-4 py-2 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-medium text-foreground">
                <Loader2 className="h-3 w-3 animate-spin text-primary" />
                {runningCellIdx !== null
                  ? `Running cell ${runningCellIdx}${runAllProgress ? ` of ${runAllProgress.total}` : ""}`
                  : sandboxStatus}
                {runningCellIdx !== null && sandboxStatus && (
                  <span className="font-normal text-muted-foreground">
                    · {sandboxStatus}
                  </span>
                )}
              </span>
              {runAllProgress && (
                <span className="font-mono text-[10.5px] text-muted-foreground">
                  {runAllProgress.done}/{runAllProgress.total} completed
                </span>
              )}
            </div>
            {runAllProgress && runAllProgress.total > 0 && (
              <div className="h-1 w-full overflow-hidden rounded-full bg-primary/15">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{
                    width: `${Math.round(
                      ((runAllProgress.done +
                        (runningCellIdx !== null ? 0.5 : 0)) /
                        runAllProgress.total) *
                        100,
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {allMetrics.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-emerald-500/5 px-4 py-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <Activity className="h-3.5 w-3.5" />
              Metrics
            </span>
            {allMetrics.map((m) => (
              <span
                key={m.label}
                className="rounded-md border border-emerald-500/30 bg-background px-2 py-0.5 font-mono text-[11px]"
              >
                <span className="text-muted-foreground">{m.label}: </span>
                <span className="font-semibold text-foreground">{m.value}</span>
              </span>
            ))}
          </div>
        )}

        <ScrollArea className="min-h-0 min-w-0 flex-1">
          {isLoadingDetail ? (
            <div className="flex items-center justify-center p-10">
              <LoadingSpinner size="sm" text="Rendering notebook cells..." />
            </div>
          ) : (
            <div className="min-w-0 max-w-full space-y-4 p-3 sm:p-5 xl:p-6">
              {cells.map((cell) => {
                const sourceText = cellSourceToString(cell.source);
                const cellKey =
                  typeof (cell as { id?: string }).id === "string"
                    ? (cell as { id?: string }).id
                    : `${cell.cell_type}-${sourceText.slice(0, 64)}-${sourceText.length}`;
                if (cell.cell_type === "markdown") {
                  return (
                    <div
                      key={cellKey}
                      className="prose prose-sm min-w-0 max-w-none overflow-x-auto wrap-break-word dark:prose-invert [&_table]:block [&_table]:overflow-x-auto"
                    >
                      <MarkdownContent content={sourceText} />
                    </div>
                  );
                }
                if (cell.cell_type === "code") {
                  codeIndex += 1;
                  const currentIdx = codeIndex;
                  const effectiveCode = cellCodes[currentIdx] ?? sourceText;
                  return (
                    <NotebookCodeCell
                      key={cellKey}
                      code={effectiveCode}
                      index={currentIdx}
                      result={cellResults[currentIdx]}
                      isRunning={runningCellIdx === currentIdx}
                      isHealing={healingCellIdx === currentIdx}
                      isQueued={queuedCells.includes(currentIdx)}
                      healNote={healNotes[currentIdx]}
                      preHealCode={preHealCodes[currentIdx]}
                      onCodeChange={(nextCode) =>
                        setCellCodes((prev) => ({
                          ...prev,
                          [currentIdx]: nextCode,
                        }))
                      }
                      onRun={() =>
                        void executeSingleCell(
                          currentIdx,
                          effectiveCode,
                          autoHeal,
                        )
                      }
                      onHeal={() =>
                        void handleHealAndRerun(currentIdx, effectiveCode)
                      }
                    />
                  );
                }
                return (
                  <pre
                    key={cellKey}
                    className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs"
                  >
                    {sourceText}
                  </pre>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}
