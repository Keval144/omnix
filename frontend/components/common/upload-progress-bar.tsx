"use client";

import { CheckCircle2, FileArchive, Loader2, X } from "lucide-react";
import { Button } from "@/components/shadcn-ui/button";
import type { UploadProgressInfo } from "@/lib/api";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "";
  if (seconds < 60) return `${Math.ceil(seconds)}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  return `${mins}m ${secs}s left`;
}

const PHASE_LABELS: Record<UploadProgressInfo["phase"], string> = {
  preparing: "Preparing upload...",
  uploading: "Uploading",
  confirming: "Verifying & queuing profiler...",
  done: "Upload complete",
};

export function UploadProgressBar({
  progress,
  onCancel,
  compact = false,
}: {
  progress: UploadProgressInfo | null;
  onCancel?: () => void;
  compact?: boolean;
}) {
  if (!progress) return null;

  const pct = Math.max(0, Math.min(100, Math.round(progress.percent)));
  const speedText =
    progress.speedBytesPerSec > 0
      ? `${formatBytes(progress.speedBytesPerSec)}/s`
      : "";
  const etaText =
    progress.phase === "uploading" ? formatEta(progress.etaSeconds) : "";
  const isIndeterminate =
    progress.phase === "preparing" || progress.phase === "confirming";

  return (
    <output
      aria-live="polite"
      aria-label={`Upload progress: ${pct}%`}
      className={`block w-full rounded-lg border border-border bg-muted/40 ${
        compact ? "p-2.5" : "p-3"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {progress.phase === "done" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          ) : isIndeterminate ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
          ) : (
            <FileArchive className="h-4 w-4 shrink-0 text-primary" />
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-foreground">
              {progress.fileName}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {PHASE_LABELS[progress.phase]}
              {progress.modality && progress.modality !== "tabular" ? (
                <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-primary">
                  {progress.modality}
                </span>
              ) : null}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
            {pct}%
          </span>
          {onCancel &&
            (progress.phase === "preparing" ||
              progress.phase === "uploading") && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 cursor-pointer text-muted-foreground hover:text-destructive"
                onClick={onCancel}
                aria-label="Cancel upload"
                title="Cancel upload"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
        </div>
      </div>

      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className={`h-full rounded-full bg-primary transition-[width] duration-150 ease-out ${
            isIndeterminate ? "animate-pulse" : ""
          }`}
          style={{ width: `${isIndeterminate && pct < 15 ? 100 : pct}%` }}
        />
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
        <span>
          {formatBytes(progress.loadedBytes)} /{" "}
          {formatBytes(progress.totalBytes)}
        </span>
        <span className="flex items-center gap-2">
          {speedText ? <span>{speedText}</span> : null}
          {etaText ? <span>· {etaText}</span> : null}
        </span>
      </div>
    </output>
  );
}
