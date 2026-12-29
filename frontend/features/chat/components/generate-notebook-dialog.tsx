"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import { Label } from "@/components/shadcn-ui/label";
import { Textarea } from "@/components/shadcn-ui/textarea";
import type {
  DatasetSummaryResponse,
  NotebookGenerateOptions,
} from "@/lib/api";
import {
  MODALITY_TASK_OPTIONS,
  MODALITY_UI_COPY,
  resolveEffectiveModality,
} from "@/lib/modality";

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

export function GenerateNotebookDialog({
  open,
  onOpenChange,
  dataset,
  isGenerating,
  onGenerate,
  initialOptions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dataset: DatasetSummaryResponse | null;
  isGenerating: boolean;
  onGenerate: (options: NotebookGenerateOptions) => Promise<void>;
  initialOptions?: NotebookGenerateOptions | null;
}) {
  const modality = resolveEffectiveModality(dataset);
  const isComplex = modality !== "tabular";
  const uiCopy = MODALITY_UI_COPY[modality];
  const taskOptions = MODALITY_TASK_OPTIONS[modality];
  const summary = dataset?.summary;

  const { columns, wasUnsplit } = resolveDisplayColumns(
    summary?.column_names || [],
  );
  const aiSuggestedTarget = summary?.suggested_target_column || "";
  const aiSuggestedReason = summary?.suggested_target_reason || "";
  const autoTarget =
    aiSuggestedTarget ||
    (columns.length > 0 ? columns[columns.length - 1] : "");

  const detectedClasses = Object.entries(summary?.class_distribution || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  const [targetColumn, setTargetColumn] = useState("");
  const [problemType, setProblemType] = useState("");
  const [instructions, setInstructions] = useState("");

  useEffect(() => {
    if (open) {
      setTargetColumn(initialOptions?.target_column || "");
      setProblemType(initialOptions?.problem_type || "");
      setInstructions(initialOptions?.instructions || "");
    }
  }, [open, initialOptions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onGenerate({
      target_column: isComplex ? null : targetColumn || null,
      problem_type: problemType || null,
      instructions: instructions.trim() || null,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <span>{uiCopy.dialogTitle}</span>
              {isComplex && (
                <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-primary">
                  {uiCopy.badge}
                </span>
              )}
            </DialogTitle>
            <DialogDescription>{uiCopy.dialogDesc}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {isComplex ? (
              <div className="space-y-1.5 rounded-lg border bg-muted/35 p-3 text-xs">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {uiCopy.targetLabel}
                </p>
                {detectedClasses.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {detectedClasses.map(([label, count]) => (
                      <span
                        key={label}
                        className="rounded-md border bg-background px-2 py-0.5 font-mono text-[11px]"
                      >
                        {label}{" "}
                        <span className="text-muted-foreground">({count})</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-foreground">
                    Auto-detected from{" "}
                    <span className="font-mono">
                      {dataset?.file_name || "uploaded bundle"}
                    </span>
                    {dataset?.asset_count
                      ? ` (${dataset.asset_count} assets)`
                      : ""}
                  </p>
                )}
                {summary?.suggested_models &&
                  summary.suggested_models.length > 0 && (
                    <p className="pt-1 text-[11px] text-muted-foreground">
                      Suggested PyTorch stack:{" "}
                      <span className="font-mono text-foreground">
                        {summary.suggested_models.join(", ")}
                      </span>
                    </p>
                  )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="target-column" className="text-xs">
                  {uiCopy.targetLabel}
                </Label>
                <select
                  id="target-column"
                  value={targetColumn}
                  onChange={(e) => setTargetColumn(e.target.value)}
                  disabled={isGenerating}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">
                    {autoTarget
                      ? aiSuggestedTarget
                        ? `AI suggested: ${autoTarget}`
                        : `Auto-detect (${autoTarget})`
                      : "Auto-detect (last column)"}
                  </option>
                  {columns.map((col) => (
                    <option key={col} value={col}>
                      {col}
                      {col === aiSuggestedTarget ? " ★" : ""}
                      {!wasUnsplit && summary?.column_types?.[col]
                        ? ` (${summary.column_types[col]})`
                        : ""}
                    </option>
                  ))}
                </select>
                {!targetColumn && aiSuggestedReason && (
                  <p className="text-[11px] text-muted-foreground">
                    {aiSuggestedReason}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="problem-type" className="text-xs">
                {uiCopy.taskLabel}
              </Label>
              <select
                id="problem-type"
                value={problemType}
                onChange={(e) => setProblemType(e.target.value)}
                disabled={isGenerating}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">
                  Auto-detect ({taskOptions[0]?.label || "PyTorch"})
                </option>
                {taskOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nb-instructions" className="text-xs">
                Optional Instructions
              </Label>
              <Textarea
                id="nb-instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={uiCopy.placeholder}
                rows={3}
                disabled={isGenerating}
                className="resize-none text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => onOpenChange(false)}
              disabled={isGenerating}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="cursor-pointer gap-1.5"
              disabled={isGenerating}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Generate Notebook
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
