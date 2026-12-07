"use client";

import {
  Download,
  FileCode,
  FileSpreadsheet,
  Loader2,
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
import type { ChatSessionInfo, Project } from "@/lib/api";

type ProjectSidebarProps = {
  project?: Project | null;
  sessionInfo: ChatSessionInfo | null;
  isLoading: boolean;
  isGenerating: boolean;
  isUploading: boolean;
  onGenerateNotebook: () => void;
  onDownload: (path: string) => void;
  onUploadDataset: (e: React.ChangeEvent<HTMLInputElement>) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
};

export function ProjectSidebar({
  project,
  sessionInfo,
  isLoading,
  isGenerating,
  isUploading,
  onGenerateNotebook,
  onDownload,
  onUploadDataset,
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
    isGenerating,
    isUploading,
    onGenerateNotebook,
    onDownload,
    onUploadDataset,
    fileInputRef,
  };

  return (
    <div className="w-full lg:w-72 lg:shrink-0 lg:px-2 lg:pr-3">
      <Card className="border lg:hidden">
        <Accordion className="w-full" defaultValue={["project"]}>
          <AccordionItem value="project">
            <AccordionTrigger className="px-4 text-sm font-medium">
              Project Details
            </AccordionTrigger>
            <AccordionContent className="px-4 pb-4 space-y-4">
              <ProjectDetails {...detailsProps} />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </Card>

      <Card className="hidden lg:block h-full border">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Project Info</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ProjectDetails {...detailsProps} />
        </CardContent>
      </Card>
    </div>
  );
}

function ProjectDetails({
  project,
  sessionInfo,
  isGenerating,
  isUploading,
  onGenerateNotebook,
  onDownload,
  onUploadDataset,
  fileInputRef,
}: Omit<ProjectSidebarProps, "isLoading" | "project"> & { project: Project }) {
  return (
    <>
      <div className="space-y-2">
        <p className="text-sm font-medium wrap-break-word">
          {project.metadata?.name || "Untitled"}
        </p>
        {project.metadata?.description && (
          <p className="text-xs text-muted-foreground wrap-break-word">
            {project.metadata.description}
          </p>
        )}
        {project.metadata?.tags && project.metadata.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {project.metadata.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-secondary-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Dataset</p>
        {project.dataset_path ? (
          <div className="flex flex-col gap-1 text-xs text-green-600">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-3 w-3 shrink-0" />
              <span>Uploaded</span>
            </div>
            {project.dataset_file_name && (
              <span
                className="text-muted-foreground truncate"
                title={project.dataset_file_name}
              >
                {project.dataset_file_name}
              </span>
            )}
          </div>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">No dataset</p>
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
              className="w-full justify-start gap-2 text-xs cursor-pointer"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {isUploading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Upload className="h-3 w-3" />
              )}
              Upload Dataset
            </Button>
          </>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Notebook</p>
        {project.notebook_path ? (
          (() => {
            const notebookPath = project.notebook_path;
            return (
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2 text-xs cursor-pointer"
                onClick={() => onDownload(notebookPath)}
              >
                <Download className="h-3 w-3" />
                Download Notebook
              </Button>
            );
          })()
        ) : project.dataset_path ? (
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start gap-2 text-xs cursor-pointer"
            disabled={isGenerating}
            onClick={onGenerateNotebook}
          >
            {isGenerating ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <FileCode className="h-3 w-3" />
            )}
            Generate Notebook
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Upload dataset first</p>
        )}
      </div>

      {sessionInfo && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-xs font-medium text-muted-foreground">
            Session Stats
          </p>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Tokens Used:</span>
            <span className="font-medium">
              {sessionInfo.total_tokens_used.toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
