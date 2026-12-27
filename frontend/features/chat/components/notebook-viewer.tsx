"use client";

import {
  Check,
  Copy,
  Download,
  FileCode2,
  History,
  Loader2,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import {
  getNotebookDetail,
  type NotebookCell,
  type NotebookDetailResponse,
  type NotebookResponse,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import { downloadNotebookVersion } from "@/lib/hooks";

function cellSourceToString(source: NotebookCell["source"]): string {
  return Array.isArray(source) ? source.join("") : source || "";
}

function NotebookCodeCell({ code, index }: { code: string; index: number }) {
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
      <div className="flex items-center justify-between border-b bg-muted/50 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="font-mono">In [{index}] · python</span>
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
      <div className="px-3 py-2 text-xs [&_pre]:my-0 [&_div.relative]:my-0 [&_div.relative]:border-0 [&_div.relative]:bg-transparent [&_div.relative]:p-0 [&_button]:hidden [&_div.absolute.left-2]:hidden [&_pre.pt-6]:pt-0">
        <MarkdownContent content={`\`\`\`python\n${code}\n\`\`\``} />
      </div>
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

  const activeId =
    selectedNotebookId &&
    notebooks.some((n) => n.notebook_id === selectedNotebookId)
      ? selectedNotebookId
      : (notebooks[0]?.notebook_id ?? null);

  useEffect(() => {
    if (!activeId) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setIsLoadingDetail(true);
    getNotebookDetail(activeId)
      .then((data) => {
        if (!cancelled) setDetail(data);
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

  const handleDownloadActive = async () => {
    if (!detail) return;
    setIsDownloading(true);
    try {
      await downloadNotebookVersion(detail.notebook_id, detail.version);
    } finally {
      setIsDownloading(false);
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
              ? "Configure your target column and generate a structured Jupyter notebook you can inspect right here."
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
          <div className="flex items-center gap-2">
            {hasDataset && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                onClick={onOpenGenerateDialog}
                disabled={isGenerating}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Regenerate
              </Button>
            )}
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
              Download .ipynb
            </Button>
          </div>
        </div>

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
                      className="prose prose-sm max-w-none dark:prose-invert"
                    >
                      <MarkdownContent content={sourceText} />
                    </div>
                  );
                }
                if (cell.cell_type === "code") {
                  codeIndex += 1;
                  return (
                    <NotebookCodeCell
                      key={cellKey}
                      code={sourceText}
                      index={codeIndex}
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
