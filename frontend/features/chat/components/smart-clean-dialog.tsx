"use client";

import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Info,
  Loader2,
  Sparkles,
  TriangleAlert,
  Wand2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import {
  applyDatasetCleaning,
  type CleaningActionSpec,
  type CleaningApplyResponse,
  type CleaningAuditResponse,
  type CleaningPreviewResponse,
  getCleaningAudit,
  previewDatasetCleaning,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";

const MANUAL_OPS: { value: string; label: string; needsCol: boolean }[] = [
  {
    value: "drop_duplicates",
    label: "Drop exact duplicate rows",
    needsCol: false,
  },
  {
    value: "impute_nulls",
    label: "Fill missing values (median / mode / mean)",
    needsCol: true,
  },
  {
    value: "trim_normalize_text",
    label: "Trim whitespace & normalize case",
    needsCol: true,
  },
  {
    value: "replace_sentinels",
    label: "Replace sentinels (-999, 'unknown', 'N/A')",
    needsCol: true,
  },
  {
    value: "parse_numeric_strings",
    label: "Parse currency / % strings as numbers",
    needsCol: true,
  },
  {
    value: "cap_outliers_iqr",
    label: "Cap outliers (1.5× IQR winsorize)",
    needsCol: true,
  },
  {
    value: "drop_invalid_range",
    label: "Drop rows outside min/max range",
    needsCol: true,
  },
  { value: "cap_range", label: "Clip column to min/max range", needsCol: true },
  { value: "drop_column", label: "Drop column", needsCol: true },
];

export function SmartCleanDialog({
  open,
  onOpenChange,
  projectId,
  columns,
  onCleaned,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  columns: string[];
  onCleaned: (res: CleaningApplyResponse) => void;
}) {
  const [audit, setAudit] = useState<CleaningAuditResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeAction, setActiveAction] = useState<CleaningActionSpec | null>(
    null,
  );
  const [preview, setPreview] = useState<CleaningPreviewResponse | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  // Manual transform state
  const [manualOp, setManualOp] = useState("impute_nulls");
  const [manualCol, setManualCol] = useState(columns[0] || "");
  const [manualStrategy, setManualStrategy] = useState("median");
  const [manualCase, setManualCase] = useState("title");
  const [manualMin, setManualMin] = useState("");
  const [manualMax, setManualMax] = useState("");

  useEffect(() => {
    if (open && !manualCol && columns.length > 0) {
      setManualCol(columns[0]);
    }
  }, [open, manualCol, columns]);

  const loadAudit = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await getCleaningAudit(projectId);
      setAudit(data);
    } catch (err) {
      handleApiError(err, "Failed to audit dataset quality");
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (open) {
      setPreview(null);
      setActiveAction(null);
      void loadAudit();
    }
  }, [open, loadAudit]);

  const runPreview = async (action: CleaningActionSpec) => {
    setActiveAction(action);
    setIsPreviewing(true);
    setPreview(null);
    try {
      const res = await previewDatasetCleaning(projectId, action);
      setPreview(res);
    } catch (err) {
      handleApiError(err, "Could not preview cleaning operation");
    } finally {
      setIsPreviewing(false);
    }
  };

  const runApply = async (action: CleaningActionSpec) => {
    setIsApplying(true);
    try {
      const res = await applyDatasetCleaning(projectId, action);
      toast.success(res.summary_note || "Cleaning step applied");
      setPreview(null);
      setActiveAction(null);
      onCleaned(res);
      await loadAudit();
    } catch (err) {
      handleApiError(err, "Failed to apply cleaning step");
    } finally {
      setIsApplying(false);
    }
  };

  const buildManualAction = (): CleaningActionSpec => {
    const params: Record<string, unknown> = {};
    if (manualOp === "impute_nulls") params.strategy = manualStrategy;
    if (manualOp === "trim_normalize_text") params.case = manualCase;
    if (manualOp === "drop_invalid_range" || manualOp === "cap_range") {
      if (manualMin.trim() !== "") params.min_val = Number(manualMin);
      if (manualMax.trim() !== "") params.max_val = Number(manualMax);
    }
    const spec = MANUAL_OPS.find((o) => o.value === manualOp);
    return {
      op: manualOp,
      column: spec?.needsCol ? manualCol : null,
      params,
    };
  };

  const selectedOpMeta = MANUAL_OPS.find((o) => o.value === manualOp);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-primary" />
            Smart Data Clean
            {audit && (
              <span
                className={`ml-auto rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  audit.score >= 85
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : audit.score >= 60
                      ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                      : "bg-destructive/15 text-destructive"
                }`}
              >
                Health {audit.score}/100
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            Preview before/after changes before applying. Every step saves a
            reversible recipe and keeps your original file intact.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Scanning for domain traps, sentinels, outliers &amp; formatting
              issues...
            </div>
          ) : audit && audit.traps.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              No major automated data traps detected across{" "}
              {audit.total_rows.toLocaleString()} rows.
            </div>
          ) : (
            audit && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Detected Data Traps ({audit.traps.length})
                </p>
                {audit.traps.map((trap) => {
                  const SevIcon =
                    trap.severity === "error"
                      ? AlertCircle
                      : trap.severity === "warn"
                        ? TriangleAlert
                        : Info;
                  const sevClass =
                    trap.severity === "error"
                      ? "border-destructive/30 bg-destructive/[0.04]"
                      : trap.severity === "warn"
                        ? "border-amber-500/30 bg-amber-500/[0.04]"
                        : "border-border/80 bg-muted/30";
                  return (
                    <div
                      key={trap.id}
                      className={`flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3 ${sevClass}`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <SevIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span>{trap.title}</span>
                        </p>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {trap.detail}
                        </p>
                      </div>
                      {trap.suggested_action && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 cursor-pointer gap-1 px-2 text-[11px]"
                            disabled={isPreviewing || isApplying}
                            onClick={() =>
                              trap.suggested_action &&
                              runPreview(trap.suggested_action)
                            }
                          >
                            <Eye className="h-3 w-3" />
                            Preview
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 cursor-pointer gap-1 px-2 text-[11px]"
                            disabled={isPreviewing || isApplying}
                            onClick={() =>
                              trap.suggested_action &&
                              runApply(trap.suggested_action)
                            }
                          >
                            <Sparkles className="h-3 w-3" />
                            Fix
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* Preview diff box */}
          {isPreviewing && (
            <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              Computing preview diff...
            </div>
          )}

          {preview && activeAction && (
            <div className="space-y-2 rounded-xl border border-primary/35 bg-primary/[0.04] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-foreground">
                    Preview: {preview.summary_note}
                  </p>
                  <p className="font-mono text-[10.5px] text-muted-foreground">
                    Rows: {preview.total_rows_before.toLocaleString()} →{" "}
                    {preview.total_rows_after.toLocaleString()} · Cols:{" "}
                    {preview.cols_before} → {preview.cols_after}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 cursor-pointer gap-1 px-2.5 text-[11px]"
                  disabled={isApplying}
                  onClick={() => runApply(activeAction)}
                >
                  {isApplying ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  Apply change
                </Button>
              </div>
              {preview.sample_diff.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-border/70 bg-background">
                  <table className="w-full text-left font-mono text-[10.5px]">
                    <thead className="border-b bg-muted/40 text-muted-foreground">
                      <tr>
                        <th className="px-2 py-1">Row</th>
                        <th className="px-2 py-1">Before</th>
                        <th className="px-2 py-1">After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {preview.sample_diff.map((d) => (
                        <tr key={`${d.row_index}-${d.column}`}>
                          <td className="px-2 py-1 text-muted-foreground">
                            #{d.row_index + 1}
                          </td>
                          <td className="px-2 py-1 text-destructive line-through">
                            {d.before === null ? "null" : String(d.before)}
                          </td>
                          <td className="px-2 py-1 text-emerald-700 dark:text-emerald-300">
                            {d.after === null ? "null" : String(d.after)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <pre className="overflow-x-auto rounded-lg border border-border/60 bg-background p-2 font-mono text-[10.5px] text-foreground">
                {preview.pandas_code}
              </pre>
            </div>
          )}

          {/* Manual cleaning transform */}
          <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5">
            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Custom Transform
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <select
                value={manualOp}
                onChange={(e) => setManualOp(e.target.value)}
                aria-label="Cleaning operation"
                className="h-8 rounded-md border bg-background px-2 text-xs text-foreground"
              >
                {MANUAL_OPS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              {selectedOpMeta?.needsCol && (
                <select
                  value={manualCol}
                  onChange={(e) => setManualCol(e.target.value)}
                  aria-label="Target column"
                  className="h-8 rounded-md border bg-background px-2 text-xs text-foreground"
                >
                  {columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {manualOp === "impute_nulls" && (
              <select
                value={manualStrategy}
                onChange={(e) => setManualStrategy(e.target.value)}
                aria-label="Imputation strategy"
                className="h-8 w-full rounded-md border bg-background px-2 text-xs text-foreground sm:w-48"
              >
                <option value="median">Median</option>
                <option value="mean">Mean</option>
                <option value="mode">Mode</option>
                <option value="drop_rows">Drop rows</option>
              </select>
            )}
            {manualOp === "trim_normalize_text" && (
              <select
                value={manualCase}
                onChange={(e) => setManualCase(e.target.value)}
                aria-label="Case normalization"
                className="h-8 w-full rounded-md border bg-background px-2 text-xs text-foreground sm:w-48"
              >
                <option value="none">Trim spaces only</option>
                <option value="title">Title Case</option>
                <option value="lower">lowercase</option>
                <option value="upper">UPPERCASE</option>
              </select>
            )}
            {(manualOp === "drop_invalid_range" ||
              manualOp === "cap_range") && (
              <div className="flex gap-2">
                <input
                  type="number"
                  value={manualMin}
                  onChange={(e) => setManualMin(e.target.value)}
                  placeholder="Min (optional)"
                  className="h-8 w-36 rounded-md border bg-background px-2 text-xs text-foreground"
                />
                <input
                  type="number"
                  value={manualMax}
                  onChange={(e) => setManualMax(e.target.value)}
                  placeholder="Max (optional)"
                  className="h-8 w-36 rounded-md border bg-background px-2 text-xs text-foreground"
                />
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 cursor-pointer gap-1 px-2.5 text-[11px]"
                disabled={isPreviewing || isApplying}
                onClick={() => runPreview(buildManualAction())}
              >
                <Eye className="h-3 w-3" />
                Preview
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 cursor-pointer gap-1 px-2.5 text-[11px]"
                disabled={isPreviewing || isApplying}
                onClick={() => runApply(buildManualAction())}
              >
                <Sparkles className="h-3 w-3" />
                Apply
              </Button>
            </div>
          </div>

          {audit?.cleaning_recipe && audit.cleaning_recipe.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Applied Cleaning Recipe ({audit.cleaning_recipe.length})
              </p>
              <ul className="space-y-1 text-[11px] text-muted-foreground">
                {audit.cleaning_recipe.map((step, idx) => (
                  <li
                    key={`${step.op}-${step.column ?? "all"}-${idx}`}
                    className="rounded-lg border border-border/60 bg-background px-2.5 py-1.5"
                  >
                    <span className="font-medium text-foreground">
                      {idx + 1}. {step.summary_note}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
