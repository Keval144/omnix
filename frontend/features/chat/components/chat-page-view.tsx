"use client";

import {
  Bot,
  Columns2,
  Database,
  FileCode2,
  MessageSquare,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/loading-spinner";
import { ChatArea } from "@/features/chat/components/chat-area";
import { DatasetInspector } from "@/features/chat/components/dataset-inspector";
import { GenerateNotebookDialog } from "@/features/chat/components/generate-notebook-dialog";
import { NotebookViewer } from "@/features/chat/components/notebook-viewer";
import { OnboardingChecklist } from "@/features/chat/components/onboarding-checklist";
import { ProjectSidebar } from "@/features/chat/components/project-sidebar";
import { trackEvent } from "@/lib/analytics";
import { loadSampleDataset, type NotebookGenerateOptions } from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import {
  downloadFile,
  generateNotebookAction,
  useChat,
  useDatasetSummary,
  useProject,
  useProjectNotebooks,
  useSampleDatasets,
  useUploadDataset,
} from "@/lib/hooks";

type WorkspaceTab = "chat" | "dataset" | "notebook";

export function ChatPageView() {
  const searchParams = useSearchParams();
  const projectId = searchParams.get("project_id");

  const {
    project,
    isLoading: isLoadingProject,
    refresh: refreshProject,
  } = useProject(projectId);
  const {
    messages,
    isLoading,
    isLoadingHistory,
    hasMore,
    loadMore,
    sendMessage,
    stopGeneration,
    retryMessage,
    sessionInfo,
  } = useChat(projectId);

  const hasDataset = !!project?.dataset_path;
  const {
    dataset: datasetSummary,
    isLoading: isLoadingDataset,
    refresh: refreshDataset,
  } = useDatasetSummary(projectId, hasDataset);
  const { samples: sampleDatasets } = useSampleDatasets(!hasDataset);
  const {
    notebooks,
    isLoading: isLoadingNotebooks,
    refresh: refreshNotebooks,
  } = useProjectNotebooks(projectId);

  const { uploadDataset, isUploading: isUploadingDataset } = useUploadDataset();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("chat");
  const [splitView, setSplitView] = useState(false);
  const [splitRatio, setSplitRatio] = useState(46);
  const isDraggingSplitRef = useRef(false);
  const workspaceBodyRef = useRef<HTMLDivElement>(null);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(
    null,
  );
  const [isGenerateDialogOpen, setIsGenerateDialogOpen] = useState(false);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const lastMessageIdRef = useRef<string | null>(null);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const handleScroll = () => {
      if (!hasMore || isLoadingHistory) return;
      if (container.scrollTop < 100) {
        previousScrollHeightRef.current = container.scrollHeight;
        loadMore();
      }
    };

    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, [hasMore, isLoadingHistory, loadMore]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (
      !isLoadingHistory &&
      previousScrollHeightRef.current !== null &&
      container
    ) {
      const heightDiff =
        container.scrollHeight - previousScrollHeightRef.current;
      if (heightDiff > 0) {
        container.scrollTop += heightDiff;
      }
      previousScrollHeightRef.current = null;
    }
  }, [isLoadingHistory]);

  useEffect(() => {
    const latestMessageId = messages[messages.length - 1]?.message_id ?? null;
    if (latestMessageId && latestMessageId !== lastMessageIdRef.current) {
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    lastMessageIdRef.current = latestMessageId;
  }, [messages]);

  useEffect(() => {
    if (isLoading && activeTab === "chat") {
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isLoading, activeTab]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key?.toLowerCase() === "k") {
        e.preventDefault();
        setActiveTab("chat");
        requestAnimationFrame(() => inputRef.current?.focus());
      }
      if (e.key === "Escape" && activeTab === "chat") {
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isDraggingSplitRef.current || !workspaceBodyRef.current) return;
      const rect = workspaceBodyRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(72, Math.max(28, pct)));
    };
    const handlePointerUp = () => {
      isDraggingSplitRef.current = false;
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const msg = input.trim();
    setInput("");
    trackEvent("chat_message_sent", { has_dataset: hasDataset });
    await sendMessage(msg);
  };

  const handleGenerateNotebook = async (options: NotebookGenerateOptions) => {
    if (!projectId) return;
    setIsGenerating(true);
    try {
      const created = await generateNotebookAction(projectId, options);
      trackEvent("notebook_generated", {
        version: created.version,
        problem_type: options.problem_type || undefined,
      });
      toast.success(`Notebook v${created.version} generated!`);
      setIsGenerateDialogOpen(false);
      setSelectedNotebookId(created.notebook_id);
      setActiveTab("notebook");
      refreshProject();
      refreshNotebooks();
    } catch (error) {
      handleApiError(error, "Failed to generate notebook");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = async (path: string) => {
    try {
      await downloadFile(path);
    } catch {
      // Error handled in downloadFile
    }
  };

  const handleUploadDataset = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !projectId) return;

    try {
      await uploadDataset(projectId, file);
      trackEvent("dataset_uploaded", { file_type: file.type || undefined });
      toast.success("Dataset uploaded successfully!");
      refreshProject();
      refreshDataset();
    } catch (error) {
      handleApiError(error, "Failed to upload dataset");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleUseSampleDataset = async (sampleId: string) => {
    if (!projectId) return;
    setLoadingSampleId(sampleId);
    try {
      const uploaded = await loadSampleDataset(projectId, sampleId);
      trackEvent("sample_dataset_loaded", { sample_id: sampleId });
      toast.success(`Loaded sample dataset: ${uploaded.file_name}`);
      refreshProject();
      refreshDataset();
      setActiveTab("dataset");
    } catch (error) {
      handleApiError(error, "Failed to load sample dataset");
    } finally {
      setLoadingSampleId(null);
    }
  };

  const handleAskChatFromDataset = (prompt: string, autoSend = false) => {
    setActiveTab("chat");
    if (autoSend) {
      void sendMessage(prompt);
    } else {
      setInput(prompt);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const handleDatasetMutated = () => {
    refreshDataset();
    refreshProject();
  };

  if (!projectId) {
    return (
      <EmptyState
        icon={Bot}
        title="No Project Selected"
        description="Please create or select a project from the dashboard to start chatting."
      />
    );
  }

  const colCount = datasetSummary?.summary?.columns;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 py-2 pt-4 lg:flex-row lg:gap-0">
      <ProjectSidebar
        project={project}
        sessionInfo={sessionInfo}
        datasetSummary={datasetSummary}
        sampleDatasets={sampleDatasets}
        notebookCount={notebooks.length}
        isLoading={isLoadingProject}
        isGenerating={isGenerating}
        isUploading={isUploadingDataset}
        loadingSampleId={loadingSampleId}
        onGenerateNotebook={() => setIsGenerateDialogOpen(true)}
        onDownload={handleDownload}
        onUploadDataset={handleUploadDataset}
        onUseSampleDataset={handleUseSampleDataset}
        onOpenDatasetTab={() => setActiveTab("dataset")}
        onOpenNotebookTab={() => setActiveTab("notebook")}
        fileInputRef={fileInputRef}
      />

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="rounded-full bg-primary/10 p-1.5 text-primary">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold tracking-tight">
                {project?.metadata?.name || "Project Workspace"}
              </h2>
              <p className="truncate text-[11px] text-muted-foreground">
                {hasDataset
                  ? project?.dataset_file_name || "Dataset ready"
                  : "Upload or pick a sample dataset to begin"}
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Workspace views"
            className="inline-flex max-w-full items-center overflow-x-auto rounded-lg bg-muted p-0.5 text-xs"
          >
            <WorkspaceTabButton
              active={activeTab === "chat"}
              onClick={() => setActiveTab("chat")}
              icon={MessageSquare}
              label="Chat"
            />
            <WorkspaceTabButton
              active={activeTab === "dataset"}
              onClick={() => setActiveTab("dataset")}
              icon={Database}
              label="Dataset"
              badge={colCount ? `${colCount}` : undefined}
            />
            <WorkspaceTabButton
              active={activeTab === "notebook"}
              onClick={() => setActiveTab("notebook")}
              icon={FileCode2}
              label="Notebook"
              badge={notebooks.length > 0 ? `${notebooks.length}` : undefined}
            />
            <button
              type="button"
              onClick={() => {
                setSplitView((prev) => {
                  const next = !prev;
                  if (next && activeTab === "chat") {
                    setActiveTab(notebooks.length > 0 ? "notebook" : "dataset");
                  }
                  return next;
                });
              }}
              aria-pressed={splitView}
              title="Toggle resizable split-pane view"
              className={`hidden shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 font-medium transition-colors lg:inline-flex ${
                splitView
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Split</span>
            </button>
          </div>
        </div>

        <OnboardingChecklist
          hasDataset={hasDataset}
          hasMessages={messages.length > 0}
          hasNotebook={notebooks.length > 0}
          hasPublicShare={notebooks.some((n) => n.is_public)}
          onSelectStep={(step) => setActiveTab(step)}
        />

        <div
          ref={workspaceBodyRef}
          className="flex min-h-0 flex-1 flex-col lg:flex-row"
        >
          {(activeTab === "chat" || splitView) && (
            <div
              className="flex min-h-0 min-w-0 flex-1 flex-col"
              style={splitView ? { flex: `0 0 ${splitRatio}%` } : undefined}
            >
              <ChatArea
                input={input}
                onInputChange={setInput}
                onSubmit={handleSend}
                isLoading={isLoading}
                isLoadingHistory={isLoadingHistory}
                hasMore={hasMore}
                messages={messages}
                hasDataset={hasDataset}
                scrollContainerRef={scrollContainerRef}
                scrollRef={scrollRef}
                inputRef={inputRef}
                onSuggestionClick={setInput}
                onStop={stopGeneration}
                onRetry={retryMessage}
              />
            </div>
          )}

          {splitView && (
            <button
              type="button"
              aria-label="Resize split pane"
              title="Drag to resize panes"
              onPointerDown={() => {
                isDraggingSplitRef.current = true;
              }}
              className="hidden w-1.5 shrink-0 cursor-col-resize bg-border/60 transition-colors hover:bg-primary/60 focus-visible:bg-primary focus-visible:outline-none lg:block"
            />
          )}

          {(activeTab === "dataset" || (splitView && activeTab === "chat")) && (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <DatasetInspector
                projectId={projectId}
                dataset={datasetSummary}
                isLoading={isLoadingDataset}
                hasDataset={hasDataset}
                onAskChat={handleAskChatFromDataset}
                onDatasetMutated={handleDatasetMutated}
                onDownload={
                  project?.dataset_path
                    ? () => handleDownload(project.dataset_path as string)
                    : undefined
                }
              />
            </div>
          )}

          {activeTab === "notebook" && (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <NotebookViewer
                notebooks={notebooks}
                isLoadingList={isLoadingNotebooks}
                selectedNotebookId={selectedNotebookId}
                onSelectNotebook={setSelectedNotebookId}
                hasDataset={hasDataset}
                datasetSummary={datasetSummary}
                isGenerating={isGenerating}
                onOpenGenerateDialog={() => setIsGenerateDialogOpen(true)}
              />
            </div>
          )}
        </div>
      </div>

      <GenerateNotebookDialog
        open={isGenerateDialogOpen}
        onOpenChange={setIsGenerateDialogOpen}
        dataset={datasetSummary}
        isGenerating={isGenerating}
        onGenerate={handleGenerateNotebook}
      />
    </div>
  );
}

function WorkspaceTabButton({
  active,
  onClick,
  icon: Icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 font-medium transition-colors ${
        active
          ? "bg-background text-foreground shadow-xs"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
      {badge && (
        <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
          {badge}
        </span>
      )}
    </button>
  );
}
