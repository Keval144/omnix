"use client";

import {
  Activity,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  History,
  Loader2,
  Pencil,
  Play,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { LineDiffView } from "@/features/chat/components/diff-view";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import { trackEvent } from "@/lib/analytics";
import {
  type DatasetSummaryResponse,
  downloadDatasetBlob,
  exportNotebookPython,
  getDatasetEda,
  getNotebookDetail,
  healNotebookCell,
  type NotebookCell,
  type NotebookDetailResponse,
  type NotebookResponse,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import { downloadNotebookVersion } from "@/lib/hooks";
import {
  type CellExecutionResult,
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

function NotebookCodeCell({
  code,
  index,
  result,
  isRunning,
  isHealing,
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
  healNote?: string;
  preHealCode?: string;
  onRun: () => void;
  onHeal: () => void;
  onCodeChange: (nextCode: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(code);
  const [showHealDiff, setShowHealDiff] = useState(false);

  useEffect(() => {
    if (!isEditing) setDraft(code);
  }, [code, isEditing]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const commitEdit = () => {
    onCodeChange(draft);
    setIsEditing(false);
  };

  return (
    <div className="overflow-hidden rounded-lg border bg-muted/30 focus-within:ring-2 focus-within:ring-primary/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="font-mono">
          In [{index}] · python
          {result ? ` · ${result.durationMs}ms` : ""}
        </span>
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
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-background hover:text-foreground"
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
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-emerald-600 transition-colors hover:bg-background disabled:opacity-50 dark:text-emerald-400"
            title="Run cell in browser (Pyodide WebAssembly sandbox)"
            aria-label={`Run cell ${index}`}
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
                Copy cell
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
        <div className="px-3 py-2 text-xs [&_pre]:my-0 [&_div.relative]:my-0 [&_div.relative]:border-0 [&_div.relative]:bg-transparent [&_div.relative]:p-0 [&_button]:hidden [&_div.absolute.left-2]:hidden [&_pre.pt-6]:pt-0">
          <MarkdownContent content={`\`\`\`python\n${code}\n\`\`\``} />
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
                  <figure key={`${index}-${src.slice(-24)}`} className="m-0">
                    {/* biome-ignore lint/performance/noImgElement: base64 PNG from Pyodide matplotlib */}
                    <img
                      src={src}
                      alt={`Cell ${index} generated matplotlib chart ${imgIdx + 1}${result.stdout ? `: ${result.stdout.slice(0, 120)}` : ""}`}
                      className="h-auto max-h-96 max-w-full rounded-md border bg-white p-1"
                    />
                    <figcaption className="mt-1">
                      <details className="text-[11px] text-muted-foreground">
                        <summary className="cursor-pointer hover:text-foreground">
                          Chart {imgIdx + 1} text alternative
                        </summary>
                        <p className="mt-1 rounded border bg-muted/40 p-2 font-mono whitespace-pre-wrap">
                          {result.stdout?.trim() ||
                            `Matplotlib plot generated by Python cell ${index}. Review the cell code above for plotted series and axis labels.`}
                        </p>
                      </details>
                    </figcaption>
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
  const [prevDetail, setPrevDetail] = useState<NotebookDetailResponse | null>(
    null,
  );
  const [showVersionDiff, setShowVersionDiff] = useState(false);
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

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setIsLoadingDetail(true);
    setCellResults({});
    setHealNotes({});
    setCellCodes({});
    setPreHealCodes({});
    setShowVersionDiff(false);
    setPrevDetail(null);
    getNotebookDetail(activeId)
      .then((data) => {
        if (!cancelled) {
          setDetail(data);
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

  const allImages = useMemo<string[]>(() => {
    const imgs: string[] = [];
    for (const res of Object.values(cellResults)) {
      imgs.push(...res.images);
    }
    return imgs;
  }, [cellResults]);

  const activeIdx = uniqueNotebooks.findIndex(
    (n) => n.notebook_id === activeId,
  );
  const previousNotebook =
    activeIdx >= 0 && activeIdx + 1 < uniqueNotebooks.length
      ? uniqueNotebooks[activeIdx + 1]
      : null;

  const handleToggleVersionDiff = async () => {
    if (showVersionDiff) {
      setShowVersionDiff(false);
      return;
    }
    if (!previousNotebook) return;
    if (
      !prevDetail ||
      prevDetail.notebook_id !== previousNotebook.notebook_id
    ) {
      try {
        const data = await getNotebookDetail(previousNotebook.notebook_id);
        setPrevDetail(data);
      } catch (err) {
        handleApiError(err, "Failed to load previous version for diff");
        return;
      }
    }
    setShowVersionDiff(true);
  };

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
    await handleDownloadActive();
    trackEvent("notebook_opened_colab", { version: detail.version });
    window.open(
      "https://colab.research.google.com/#create=true",
      "_blank",
      "noopener,noreferrer",
    );
    toast.success(
      "Notebook downloaded — upload it in Google Colab (File → Upload notebook).",
    );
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

  const executeSingleCell = async (
    cellIdx: number,
    code: string,
    allowAutoHeal: boolean,
  ): Promise<CellExecutionResult | null> => {
    setRunningCellIdx(cellIdx);
    setLiveAnnouncement(`Running cell ${cellIdx}`);
    try {
      if (datasetSummary?.project_id && datasetSummary?.file_name) {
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
    <div
      ref={containerRef}
      className="flex min-h-0 flex-1 flex-col md:flex-row"
    >
      {/* Version History Rail (resizable on desktop) */}
      <aside
        className="flex shrink-0 flex-col border-b bg-muted/20 md:w-[var(--version-rail-width)] md:border-b-0"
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
        <div className="flex gap-1.5 overflow-x-auto p-2 md:flex-col md:overflow-x-hidden md:overflow-y-auto">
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
                className={`flex min-w-[168px] max-w-[220px] shrink-0 cursor-pointer flex-col items-start overflow-hidden rounded-md border px-2.5 py-2 text-left text-xs transition-colors md:w-full md:min-w-0 md:max-w-full ${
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
        className="group relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-r bg-border/30 transition-colors hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none md:flex"
      >
        <span className="h-8 w-0.5 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary" />
      </button>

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
            {previousNotebook && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                disabled={!detail}
                onClick={handleToggleVersionDiff}
                title={`Compare v${detail?.version} with v${previousNotebook.version}`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                {showVersionDiff
                  ? "Hide Diff"
                  : `Diff v${previousNotebook.version}`}
              </Button>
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

        <output aria-live="polite" className="sr-only">
          {liveAnnouncement}
        </output>

        {sandboxStatus && (
          <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            {sandboxStatus}
          </div>
        )}

        {showVersionDiff && prevDetail && detail && (
          <div className="border-b bg-muted/20 p-3">
            <LineDiffView
              before={(prevDetail.content?.cells || [])
                .filter((c) => c.cell_type === "code")
                .map((c) => cellSourceToString(c.source))
                .join("\n\n# --- cell ---\n\n")}
              after={(detail.content?.cells || [])
                .filter((c) => c.cell_type === "code")
                .map((c) => cellSourceToString(c.source))
                .join("\n\n# --- cell ---\n\n")}
              beforeLabel={`v${prevDetail.version}`}
              afterLabel={`v${detail.version}`}
            />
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
