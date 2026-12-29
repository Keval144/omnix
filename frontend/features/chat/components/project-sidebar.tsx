"use client";

import {
  AudioLines,
  Brain,
  Database,
  Download,
  Eye,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  Film,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { UploadProgressBar } from "@/components/common/upload-progress-bar";
import { Button } from "@/components/shadcn-ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/shadcn-ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/shadcn-ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/shadcn-ui/sheet";
import {
  type ChatSessionInfo,
  DATASET_FILE_ACCEPT,
  type DatasetSummaryResponse,
  type Project,
  type SampleDatasetInfo,
  type UploadProgressInfo,
} from "@/lib/api";
import {
  MODALITY_TASK_OPTIONS,
  MODALITY_UI_COPY,
  resolveEffectiveModality,
} from "@/lib/modality";

type ProjectSidebarProps = {
  project?: Project | null;
  sessionInfo: ChatSessionInfo | null;
  datasetSummary?: DatasetSummaryResponse | null;
  sampleDatasets: SampleDatasetInfo[];
  notebookCount: number;
  isLoading: boolean;
  isGenerating: boolean;
  isUploading: boolean;
  uploadProgress?: UploadProgressInfo | null;
  onCancelUpload?: () => void;
  loadingSampleId: string | null;
  onGenerateNotebook: () => void;
  onDownload: (path: string) => void;
  onUploadDataset: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUseSampleDataset: (sampleId: string) => void;
  onOpenDatasetTab: () => void;
  onOpenNotebookTab: () => void;
  onUpdateProjectTask?: (updates: {
    target_column?: string | null;
    problem_type?: string | null;
  }) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
};

const AUTO_SELECT_VALUE = "__auto__";

const PROBLEM_TYPE_OPTIONS = [
  { value: AUTO_SELECT_VALUE, label: "Auto-detect" },
  { value: "classification", label: "Classification" },
  { value: "regression", label: "Regression" },
  { value: "time_series_forecasting", label: "Time Series" },
  { value: "clustering", label: "Clustering" },
  { value: "nlp", label: "NLP" },
  { value: "deep_learning", label: "Deep Learning" },
  { value: "computer_vision", label: "Computer Vision" },
  { value: "audio", label: "Audio / Speech" },
  { value: "video", label: "Video / Temporal" },
];

export function ProjectSidebar({
  project,
  sessionInfo,
  datasetSummary,
  sampleDatasets,
  notebookCount,
  isLoading,
  isGenerating,
  isUploading,
  uploadProgress,
  onCancelUpload,
  loadingSampleId,
  onGenerateNotebook,
  onDownload,
  onUploadDataset,
  onUseSampleDataset,
  onOpenDatasetTab,
  onOpenNotebookTab,
  onUpdateProjectTask,
  fileInputRef,
  mobileOpen = false,
  onMobileOpenChange,
}: ProjectSidebarProps) {
  if (isLoading) {
    return (
      <div className="hidden xl:block xl:w-72 xl:shrink-0 xl:pr-3">
        <Card className="h-full border p-4">
          <LoadingSpinner size="sm" />
        </Card>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="hidden xl:block xl:w-72 xl:shrink-0 xl:pr-3">
        <Card className="h-full border p-4">
          <p className="text-xs text-muted-foreground">No project found</p>
        </Card>
      </div>
    );
  }

  const detailsProps = {
    project,
    sessionInfo,
    datasetSummary,
    sampleDatasets,
    notebookCount,
    isGenerating,
    isUploading,
    uploadProgress,
    onCancelUpload,
    loadingSampleId,
    onGenerateNotebook,
    onDownload,
    onUploadDataset,
    onUseSampleDataset,
    onOpenDatasetTab: () => {
      onOpenDatasetTab();
      onMobileOpenChange?.(false);
    },
    onOpenNotebookTab: () => {
      onOpenNotebookTab();
      onMobileOpenChange?.(false);
    },
    onUpdateProjectTask,
    fileInputRef,
  };

  return (
    <>
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent
          side="right"
          className="flex w-[min(22rem,92vw)] flex-col gap-0 p-0 xl:hidden"
        >
          <SheetHeader className="border-b px-4 py-3.5 text-left">
            <SheetTitle className="text-sm font-semibold">
              Project Info
            </SheetTitle>
            <SheetDescription className="sr-only">
              View task settings, dataset summary, and notebook actions.
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto overscroll-y-contain p-4">
            <ProjectDetails {...detailsProps} />
          </div>
        </SheetContent>
      </Sheet>

      <div className="hidden xl:block xl:w-72 xl:shrink-0 xl:pr-3">
        <Card className="h-full overflow-y-auto border">
          <CardHeader className="border-b pb-3">
            <CardTitle className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Project Info
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <ProjectDetails {...detailsProps} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function ProjectDetails({
  project,
  sessionInfo,
  datasetSummary,
  sampleDatasets,
  notebookCount,
  isGenerating,
  isUploading,
  uploadProgress,
  onCancelUpload,
  loadingSampleId,
  onGenerateNotebook,
  onDownload,
  onUploadDataset,
  onUseSampleDataset,
  onOpenDatasetTab,
  onOpenNotebookTab,
  onUpdateProjectTask,
  fileInputRef,
}: Omit<ProjectSidebarProps, "isLoading" | "project"> & { project: Project }) {
  const summary = datasetSummary?.summary;
  const modality = resolveEffectiveModality(
    datasetSummary,
    project.dataset_file_name,
  );
  const isComplex = modality !== "tabular";
  const uiCopy = MODALITY_UI_COPY[modality];
  const taskOptions = MODALITY_TASK_OPTIONS[modality];
  const availableColumns = summary?.column_names ?? [];
  const classDistribution = Object.entries(summary?.class_distribution || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const activeTarget =
    project.metadata?.target_column ?? summary?.suggested_target_column ?? "";
  const activeProblemType =
    project.metadata?.problem_type ?? summary?.problem_type ?? "";
  const resolvedProblemValue = activeProblemType || AUTO_SELECT_VALUE;
  const activeProblemTypeLabel =
    resolvedProblemValue === AUTO_SELECT_VALUE
      ? "Auto-detect"
      : (taskOptions.find((opt) => opt.value === resolvedProblemValue)?.label ??
        PROBLEM_TYPE_OPTIONS.find((opt) => opt.value === resolvedProblemValue)
          ?.label ??
        resolvedProblemValue.replace(/_/g, " "));
  const activeTargetLabel =
    activeTarget ||
    (availableColumns.length === 0 ? "Upload dataset first" : "Auto-detect");
  const ModalityIcon =
    modality === "image"
      ? ImageIcon
      : modality === "audio"
        ? AudioLines
        : modality === "video"
          ? Film
          : modality === "array"
            ? Brain
            : modality === "archive"
              ? FileArchive
              : FileSpreadsheet;

  return (
    <>
      <div className="space-y-1.5">
        <h2 className="text-base leading-snug font-semibold tracking-tight text-foreground wrap-break-word">
          {project.metadata?.name || "Untitled"}
        </h2>
        {project.metadata?.description && (
          <p className="text-xs leading-relaxed text-muted-foreground wrap-break-word">
            {project.metadata.description}
          </p>
        )}
        {project.metadata?.tags && project.metadata.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {project.metadata.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-secondary-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2.5 border-t pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            {isComplex ? "Task & Classes" : "Task & Target"}
          </h3>
          {isComplex && (
            <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-primary">
              {uiCopy.badge}
            </span>
          )}
        </div>
        <div className="space-y-2.5 rounded-lg border bg-muted/30 p-2.5 text-xs">
          <div className="space-y-1">
            <label
              htmlFor="sidebar-problem-type"
              className="block text-[11px] font-medium text-muted-foreground"
            >
              {uiCopy.taskLabel}
            </label>
            <Select
              value={resolvedProblemValue}
              onValueChange={(value) => {
                if (typeof value !== "string") return;
                onUpdateProjectTask?.({
                  problem_type: value === AUTO_SELECT_VALUE ? null : value,
                });
              }}
              disabled={!onUpdateProjectTask}
            >
              <SelectTrigger
                id="sidebar-problem-type"
                size="sm"
                className="w-full cursor-pointer bg-background text-xs text-foreground"
              >
                <span className="truncate">{activeProblemTypeLabel}</span>
              </SelectTrigger>
              <SelectContent align="start">
                <SelectItem value={AUTO_SELECT_VALUE}>Auto-detect</SelectItem>
                {(isComplex ? taskOptions : PROBLEM_TYPE_OPTIONS.slice(1)).map(
                  (opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>
          {isComplex ? (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">
                {uiCopy.targetLabel}
              </p>
              {classDistribution.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {classDistribution.map(([label, count]) => (
                    <span
                      key={label}
                      className="rounded border bg-background px-1.5 py-0.5 font-mono text-[10px]"
                    >
                      {label}{" "}
                      <span className="text-muted-foreground">({count})</span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  {datasetSummary?.asset_count
                    ? `${datasetSummary.asset_count} assets detected`
                    : "Auto-detected from bundle"}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              <label
                htmlFor="sidebar-target-col"
                className="block text-[11px] font-medium text-muted-foreground"
              >
                Target Column
              </label>
              <Select
                value={activeTarget || AUTO_SELECT_VALUE}
                onValueChange={(value) => {
                  if (typeof value !== "string") return;
                  onUpdateProjectTask?.({
                    target_column: value === AUTO_SELECT_VALUE ? null : value,
                  });
                }}
                disabled={!onUpdateProjectTask || availableColumns.length === 0}
              >
                <SelectTrigger
                  id="sidebar-target-col"
                  size="sm"
                  className="w-full cursor-pointer bg-background font-mono text-xs text-foreground"
                >
                  <span className="truncate">{activeTargetLabel}</span>
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value={AUTO_SELECT_VALUE} className="font-sans">
                    {availableColumns.length === 0
                      ? "Upload dataset first"
                      : "Auto-detect"}
                  </SelectItem>
                  {availableColumns.map((col) => (
                    <SelectItem key={col} value={col} className="font-mono">
                      {col}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <p className="text-[11px] leading-snug text-muted-foreground">
            {uiCopy.chatHint}
          </p>
        </div>
      </div>

      <div className="space-y-2.5 border-t pt-3.5">
        <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Dataset
        </h3>
        {uploadProgress && (
          <UploadProgressBar
            progress={uploadProgress}
            onCancel={onCancelUpload}
            compact
          />
        )}
        {project.dataset_path ? (
          <div className="space-y-2">
            <div className="flex flex-col gap-1 rounded-md border bg-muted/30 p-2.5 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <ModalityIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="font-semibold">
                  {isComplex ? `${uiCopy.badge} Ready` : "Ready"}
                </span>
              </div>
              {project.dataset_file_name && (
                <span
                  className="truncate font-medium text-foreground"
                  title={project.dataset_file_name}
                >
                  {project.dataset_file_name}
                </span>
              )}
              {summary && (
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {isComplex
                    ? `${(datasetSummary?.asset_count ?? summary.asset_count ?? summary.rows ?? 0).toLocaleString()} ${
                        modality === "image"
                          ? "images"
                          : modality === "audio"
                            ? "clips"
                            : modality === "video"
                              ? "videos"
                              : "assets"
                      }${
                        classDistribution.length > 0
                          ? ` · ${classDistribution.length} classes`
                          : ""
                      }`
                    : `${summary.rows.toLocaleString()} rows · ${summary.columns} cols`}
                </span>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full cursor-pointer justify-start gap-2 text-xs"
              onClick={onOpenDatasetTab}
            >
              <Database className="h-3.5 w-3.5" />
              Inspect Dataset
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <input
              type="file"
              accept={DATASET_FILE_ACCEPT}
              className="hidden"
              ref={fileInputRef}
              onChange={onUploadDataset}
            />
            <Button
              variant="outline"
              size="sm"
              className="w-full cursor-pointer justify-start gap-2 text-xs"
              disabled={isUploading || !!loadingSampleId}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              Upload Data / .zip (400 MB)
            </Button>
            {uploadProgress && (
              <UploadProgressBar
                progress={uploadProgress}
                onCancel={onCancelUpload}
                compact
              />
            )}

            {sampleDatasets.length > 0 && (
              <div className="space-y-1.5 border-t pt-2.5">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Or try a sample dataset
                </p>
                <div className="space-y-1.5">
                  {sampleDatasets.map((sample) => {
                    const isThisLoading = loadingSampleId === sample.id;
                    return (
                      <button
                        key={sample.id}
                        type="button"
                        disabled={isUploading || !!loadingSampleId}
                        onClick={() => onUseSampleDataset(sample.id)}
                        className="flex w-full cursor-pointer flex-col items-start rounded-md border bg-background px-2.5 py-2 text-left transition-colors hover:border-primary/50 hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {sample.name}
                          </span>
                          {isThisLoading ? (
                            <Loader2 className="h-3 w-3 animate-spin text-primary" />
                          ) : (
                            <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                              {sample.problem_type}
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                          {sample.rows} rows · {sample.columns} cols · target:{" "}
                          <span className="font-mono text-foreground/80">
                            {sample.target_column}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2.5 border-t pt-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Notebook
          </h3>
          {notebookCount > 0 && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
              {notebookCount} {notebookCount === 1 ? "version" : "versions"}
            </span>
          )}
        </div>
        {project.dataset_path ? (
          <div className="space-y-1.5">
            <Button
              variant="default"
              size="sm"
              className="w-full cursor-pointer justify-start gap-2 text-xs"
              disabled={isGenerating}
              onClick={onGenerateNotebook}
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {notebookCount > 0 ? "Generate New Version" : "Generate Notebook"}
            </Button>
            {notebookCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="w-full cursor-pointer justify-start gap-2 text-xs"
                onClick={onOpenNotebookTab}
              >
                <Eye className="h-3.5 w-3.5" />
                View Notebook & History
              </Button>
            )}
            {project.notebook_path && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full cursor-pointer justify-start gap-2 text-xs"
                onClick={() => onDownload(project.notebook_path as string)}
              >
                <Download className="h-3.5 w-3.5" />
                Download Latest (.ipynb)
              </Button>
            )}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <FileCode className="h-3.5 w-3.5 shrink-0" />
            Upload or load a dataset first
          </p>
        )}
      </div>

      {sessionInfo && (
        <div className="space-y-2 border-t pt-3.5">
          <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Session Stats
          </h3>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Tokens Used</span>
            <span className="font-mono font-semibold tabular-nums text-foreground">
              {sessionInfo.total_tokens_used.toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
