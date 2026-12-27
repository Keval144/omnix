"use client";

import {
  Database,
  Download,
  Eye,
  FileCode,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/shadcn-ui/accordion";
import { Button } from "@/components/shadcn-ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/shadcn-ui/card";
import type {
  ChatSessionInfo,
  DatasetSummaryResponse,
  Project,
  SampleDatasetInfo,
} from "@/lib/api";

type ProjectSidebarProps = {
  project?: Project | null;
  sessionInfo: ChatSessionInfo | null;
  datasetSummary?: DatasetSummaryResponse | null;
  sampleDatasets: SampleDatasetInfo[];
  notebookCount: number;
  isLoading: boolean;
  isGenerating: boolean;
  isUploading: boolean;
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
};

const PROBLEM_TYPE_OPTIONS = [
  { value: "", label: "Auto-detect" },
  { value: "classification", label: "Classification" },
  { value: "regression", label: "Regression" },
  { value: "time_series_forecasting", label: "Time Series" },
  { value: "clustering", label: "Clustering" },
  { value: "nlp", label: "NLP" },
  { value: "deep_learning", label: "Deep Learning" },
  { value: "computer_vision", label: "Computer Vision" },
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
  loadingSampleId,
  onGenerateNotebook,
  onDownload,
  onUploadDataset,
  onUseSampleDataset,
  onOpenDatasetTab,
  onOpenNotebookTab,
  onUpdateProjectTask,
  fileInputRef,
}: ProjectSidebarProps) {
  if (isLoading) {
    return (
      <div className="w-full lg:w-72 lg:shrink-0 lg:px-2 lg:pr-3">
        <Card className="h-full border p-4">
          <LoadingSpinner size="sm" />
        </Card>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="w-full lg:w-72 lg:shrink-0 lg:px-2 lg:pr-3">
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
    loadingSampleId,
    onGenerateNotebook,
    onDownload,
    onUploadDataset,
    onUseSampleDataset,
    onOpenDatasetTab,
    onOpenNotebookTab,
    onUpdateProjectTask,
    fileInputRef,
  };

  return (
    <div className="w-full lg:w-72 lg:shrink-0 lg:px-2 lg:pr-3">
      <Card className="gap-0 rounded-lg border py-0 shadow-xs lg:hidden">
        <Accordion className="w-full">
          <AccordionItem value="project" className="border-b-0">
            <AccordionTrigger className="px-3 py-2 text-xs font-semibold hover:no-underline">
              <div className="flex min-w-0 flex-1 items-center justify-between gap-2 pr-2">
                <span className="truncate">Project Details</span>
                <span className="shrink-0 truncate font-mono text-[11px] font-normal tabular-nums text-muted-foreground">
                  {project.dataset_path && datasetSummary?.summary
                    ? `${datasetSummary.summary.rows.toLocaleString()}×${datasetSummary.summary.columns}`
                    : "No dataset"}
                  {notebookCount > 0 ? ` · ${notebookCount} nb` : ""}
                </span>
              </div>
            </AccordionTrigger>
            <AccordionContent className="max-h-[40vh] space-y-4 overflow-y-auto border-t px-3 pt-3 pb-3.5">
              <ProjectDetails {...detailsProps} />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </Card>

      <Card className="hidden h-full overflow-y-auto border lg:block">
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
  const availableColumns = summary?.column_names ?? [];
  const activeTarget =
    project.metadata?.target_column ?? summary?.suggested_target_column ?? "";
  const activeProblemType =
    project.metadata?.problem_type ?? summary?.problem_type ?? "";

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
        <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Task &amp; Target
        </h3>
        <div className="space-y-2.5 rounded-md border bg-muted/25 p-2.5 text-xs">
          <div className="space-y-1">
            <label
              htmlFor="sidebar-problem-type"
              className="block text-[11px] font-medium text-foreground/80"
            >
              Problem Type
            </label>
            <select
              id="sidebar-problem-type"
              value={activeProblemType}
              onChange={(e) =>
                onUpdateProjectTask?.({
                  problem_type: e.target.value || null,
                })
              }
              disabled={!onUpdateProjectTask}
              className="h-7 w-full rounded border bg-background px-2 text-xs text-foreground outline-none focus:border-primary disabled:opacity-70"
            >
              {PROBLEM_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value || "auto"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label
              htmlFor="sidebar-target-col"
              className="block text-[11px] font-medium text-foreground/80"
            >
              Target Column
            </label>
            <select
              id="sidebar-target-col"
              value={activeTarget}
              onChange={(e) =>
                onUpdateProjectTask?.({
                  target_column: e.target.value || null,
                })
              }
              disabled={!onUpdateProjectTask || availableColumns.length === 0}
              className="h-7 w-full rounded border bg-background px-2 font-mono text-xs text-foreground outline-none focus:border-primary disabled:opacity-70"
            >
              <option value="">
                {availableColumns.length === 0
                  ? "Upload dataset first"
                  : "Auto-detect"}
              </option>
              {availableColumns.map((col) => (
                <option key={col} value={col}>
                  {col}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground/80">
            Or tell chat: &ldquo;switch to regression&rdquo;
          </p>
        </div>
      </div>

      <div className="space-y-2.5 border-t pt-3.5">
        <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Dataset
        </h3>
        {project.dataset_path ? (
          <div className="space-y-2">
            <div className="flex flex-col gap-1 rounded-md border bg-muted/30 p-2.5 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                <span className="font-semibold">Ready</span>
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
                  {summary.rows.toLocaleString()} rows · {summary.columns} cols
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
              accept=".csv,.xls,.xlsx"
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
              Upload CSV / Excel
            </Button>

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
