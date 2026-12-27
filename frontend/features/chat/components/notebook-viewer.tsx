"use client";

import {
  Activity,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  History,
  Link2,
  Loader2,
  Play,
  Share2,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import {
  exportNotebookPython,
  getNotebookDetail,
  healNotebookCell,
  type NotebookCell,
  type NotebookDetailResponse,
  type NotebookResponse,
  revokeNotebookShare,
  shareNotebook,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import { downloadNotebookVersion } from "@/lib/hooks";
import {
  type CellExecutionResult,
  type ExtractedMetric,
  runNotebookCell,
} from "@/lib/pyodide/runner";

function cellSourceToString(source: NotebookCell["source"]): string {
  return Array.isArray(source) ? source.join("") : source || "";
}

function NotebookCodeCell({
  code,
  index,
  result,
  isRunning,
  isHealing,
  healNote,
  onRun,
  onHeal,
}: {
  code: string;
  index: number;
  result?: CellExecutionResult;
  isRunning: boolean;
  isHealing: boolean;
  healNote?: string;
  onRun: () => void;
  onHeal: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border bg-muted/30">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="font-mono">
          In [{index}] · python
          {result ? ` · ${result.durationMs}ms` : ""}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning || isHealing}
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-emerald-600 transition-colors hover:bg-background disabled:opacity-50 dark:text-emerald-400"
            title="Run cell in browser (Pyodide WebAssembly sandbox)"
          >
            {isRunning ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            Run
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-background hover:text-foreground"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-500" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy cell
              </>
            )}
          </button>
        </div>
      </div>

      <div className="px-3 py-2 text-xs [&_pre]:my-0 [&_div.relative]:my-0 [&_div.relative]:border-0 [&_div.relative]:bg-transparent [&_div.relative]:p-0 [&_button]:hidden [&_div.absolute.left-2]:hidden [&_pre.pt-6]:pt-0">
        <MarkdownContent content={`\`\`\`python\n${code}\n\`\`\``} />
      </div>

      {healNote && (
        <div className="border-t bg-primary/5 px-3 py-1.5 text-[11px] text-primary">
          <span className="inline-flex items-center gap-1 font-medium">
            <Wand2 className="h-3 w-3" />
            AI patched:
          </span>{" "}
          {healNote}
        </div>
      )}

      {result &&
        (result.stdout ||
          result.stderr ||
          result.images.length > 0 ||
          result.error) && (
          <div className="space-y-2 border-t bg-background/80 p-3 text-xs">
            {result.stdout && (
              <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] text-foreground">
                {result.stdout}
              </pre>
            )}
            {result.stderr && (
              <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] text-amber-600 dark:text-amber-400">
                {result.stderr}
              </pre>
            )}
            {result.images.length > 0 && (
              <div className="space-y-2">
                {result.images.map((src, imgIdx) => (
                  // biome-ignore lint/performance/noImgElement: base64 PNG from Pyodide matplotlib
                  <img
                    key={`${index}-${src.slice(-24)}`}
                    src={src}
                    alt={`Cell ${index} output plot ${imgIdx + 1}`}
                    className="h-auto max-h-96 max-w-full rounded-md border bg-white p-1"
                  />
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
                  Fix with AI & Re-run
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
  isGenerating,
  onOpenGenerateDialog,
}: {
  notebooks: NotebookResponse[];
  isLoadingList: boolean;
  selectedNotebookId: string | null;
  onSelectNotebook: (notebookId: string) => void;
  hasDataset: boolean;
  isGenerating: boolean;
  onOpenGenerateDialog: () => void;
}) {
  const [detail, setDetail] = useState<NotebookDetailResponse | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isExportingPy, setIsExportingPy] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(false);

  // P3: Pyodide sandbox execution + self-healing state
  const [cellCodes, setCellCodes] = useState<Record<number, string>>({});
  const [cellResults, setCellResults] = useState<
    Record<number, CellExecutionResult>
  >({});
  const [healNotes, setHealNotes] = useState<Record<number, string>>({});
  const [runningCellIdx, setRunningCellIdx] = useState<number | null>(null);
  const [healingCellIdx, setHealingCellIdx] = useState<number | null>(null);
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [autoHeal, setAutoHeal] = useState(true);
  const [sandboxStatus, setSandboxStatus] = useState<string | null>(null);

  const activeId =
    selectedNotebookId &&
    notebooks.some((n) => n.notebook_id === selectedNotebookId)
      ? selectedNotebookId
      : (notebooks[0]?.notebook_id ?? null);

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      setShareToken(null);
      setIsPublic(false);
      return;
    }

    let cancelled = false;
    setIsLoadingDetail(true);
    setCellResults({});
    setHealNotes({});
    setCellCodes({});
    getNotebookDetail(activeId)
      .then((data) => {
        if (!cancelled) {
          setDetail(data);
          setShareToken(data.share_token ?? null);
          setIsPublic(Boolean(data.is_public));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setDetail(null);
          handleApiError(error, "Failed to load notebook preview");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeId]);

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

  const handleDownloadActive = async () => {
    if (!detail) return;
    setIsDownloading(true);
    try {
      await downloadNotebookVersion(detail.notebook_id, detail.version);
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
      toast.success("Exported as Python script (.py)");
    } catch (error) {
      handleApiError(error, "Failed to export Python script");
    } finally {
      setIsExportingPy(false);
    }
  };

  const handleShareToggle = async () => {
    if (!detail) return;
    setIsSharing(true);
    try {
      const res = await shareNotebook(detail.notebook_id);
      setShareToken(res.share_token);
      setIsPublic(res.is_public);
      const shareUrl = `${window.location.origin}/share/${res.share_token}`;
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      toast.success("Public read-only share link copied!");
    } catch (error) {
      handleApiError(error, "Failed to create share link");
    } finally {
      setIsSharing(false);
    }
  };

  const handleRevokeShare = async () => {
    if (!detail) return;
    setIsSharing(true);
    try {
      await revokeNotebookShare(detail.notebook_id);
      setShareToken(null);
      setIsPublic(false);
      toast.success("Share link revoked");
    } catch (error) {
      handleApiError(error, "Failed to revoke share link");
    } finally {
      setIsSharing(false);
    }
  };

  const executeSingleCell = async (
    cellIdx: number,
    code: string,
    allowAutoHeal: boolean,
  ): Promise<CellExecutionResult | null> => {
    setRunningCellIdx(cellIdx);
    try {
      let currentCode = code;
      let result = await runNotebookCell(currentCode, setSandboxStatus);
      setCellResults((prev) => ({ ...prev, [cellIdx]: result }));

      if (allowAutoHeal && detail && result.error) {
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
            currentCode = heal.patched_source;
            setCellCodes((prev) => ({ ...prev, [cellIdx]: currentCode }));
            setHealNotes((prev) => ({ ...prev, [cellIdx]: heal.explanation }));
            setHealingCellIdx(null);
            result = await runNotebookCell(currentCode, setSandboxStatus);
            setCellResults((prev) => ({ ...prev, [cellIdx]: result }));
            if (!result.error) break;
          } catch (healErr) {
            setHealingCellIdx(null);
            handleApiError(healErr, "Auto-heal failed");
            break;
          }
        }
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
      setCellCodes((prev) => ({ ...prev, [cellIdx]: heal.patched_source }));
      setHealNotes((prev) => ({ ...prev, [cellIdx]: heal.explanation }));
      setHealingCellIdx(null);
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
    setIsRunningAll(true);
    try {
      let cIdx = 0;
      for (const cell of detail.content?.cells || []) {
        if (cell.cell_type !== "code") continue;
        cIdx += 1;
        const code = cellCodes[cIdx] ?? cellSourceToString(cell.source);
        await executeSingleCell(cIdx, code, autoHeal);
      }
    } finally {
      setIsRunningAll(false);
    }
  };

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
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      {/* Version History Rail */}
      <aside className="flex shrink-0 flex-col border-b bg-muted/20 md:w-56 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <History className="h-3.5 w-3.5" />
            Versions ({notebooks.length}/10)
          </span>
          {hasDataset && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 cursor-pointer px-2 text-[11px]"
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
        <div className="flex gap-1.5 overflow-x-auto p-2 md:flex-col md:overflow-x-visible md:overflow-y-auto">
          {notebooks.map((nb) => {
            const isSelected = nb.notebook_id === activeId;
            const meta = nb.notebook_metadata;
            return (
              <button
                key={nb.notebook_id}
                type="button"
                onClick={() => onSelectNotebook(nb.notebook_id)}
                className={`flex shrink-0 cursor-pointer flex-col items-start rounded-md border px-2.5 py-2 text-left text-xs transition-colors md:w-full ${
                  isSelected
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-transparent bg-background hover:border-border hover:bg-muted/50"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono font-semibold">v{nb.version}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(nb.created_at).toLocaleDateString()}
                  </span>
                </div>
                {meta?.target_column && (
                  <span className="mt-1 truncate text-[10px] text-muted-foreground">
                    target:{" "}
                    <span className="font-mono">{meta.target_column}</span>
                  </span>
                )}
                {meta?.problem_type && (
                  <span className="mt-0.5 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">
                    {meta.problem_type.replace(/_/g, " ")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Notebook Cell Viewer */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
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
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="mr-1 inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={autoHeal}
                onChange={(e) => setAutoHeal(e.target.checked)}
                className="accent-primary"
              />
              Auto-heal
            </label>
            <Button
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer gap-1.5 text-xs text-emerald-600 dark:text-emerald-400"
              disabled={!detail || isRunningAll || runningCellIdx !== null}
              onClick={handleRunAll}
              title="Execute all code cells in browser via Pyodide WebAssembly"
            >
              {isRunningAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Run All
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer gap-1.5 text-xs"
              disabled={!detail || isSharing}
              onClick={handleShareToggle}
              title="Create or copy read-only public share link"
            >
              {isPublic && shareToken ? (
                <Link2 className="h-3.5 w-3.5 text-primary" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              {isPublic ? "Copy Link" : "Share"}
            </Button>
            {isPublic && shareToken && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 cursor-pointer px-2 text-xs text-destructive hover:text-destructive"
                disabled={isSharing}
                onClick={handleRevokeShare}
                title="Revoke public share link"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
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

        {sandboxStatus && (
          <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            {sandboxStatus}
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

        <ScrollArea className="min-h-0 flex-1">
          {isLoadingDetail ? (
            <div className="flex items-center justify-center p-10">
              <LoadingSpinner size="sm" text="Rendering notebook cells..." />
            </div>
          ) : (
            <div className="space-y-4 p-4 sm:p-6">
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
                      className="prose prose-sm max-w-none wrap-break-word dark:prose-invert [&_table]:block [&_table]:overflow-x-auto"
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
                      healNote={healNotes[currentIdx]}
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
