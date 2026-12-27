"use client";

import {
  Bot,
  Check,
  Columns2,
  Copy,
  Database,
  ExternalLink,
  FileCode2,
  Globe,
  Loader2,
  Lock,
  MessageSquare,
  Share2,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import { ChatArea } from "@/features/chat/components/chat-area";
import { DatasetInspector } from "@/features/chat/components/dataset-inspector";
import { GenerateNotebookDialog } from "@/features/chat/components/generate-notebook-dialog";
import { NotebookViewer } from "@/features/chat/components/notebook-viewer";
import { ProjectSidebar } from "@/features/chat/components/project-sidebar";
import { trackEvent } from "@/lib/analytics";
import {
  disableProjectShare,
  enableProjectShare,
  loadSampleDataset,
  type NotebookGenerateOptions,
} from "@/lib/api";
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
  const [splitRatio, setSplitRatio] = useState(44);
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);
  const [isUpdatingShare, setIsUpdatingShare] = useState(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);
  const isDraggingSplitRef = useRef(false);
  const workspaceBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("omnix:workspace-split-ratio");
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 25 && parsed <= 75) {
          setSplitRatio(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);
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
      setSplitRatio(Math.min(75, Math.max(25, pct)));
    };
    const handlePointerUp = () => {
      if (!isDraggingSplitRef.current) return;
      isDraggingSplitRef.current = false;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      setSplitRatio((current) => {
        try {
          window.localStorage.setItem(
            "omnix:workspace-split-ratio",
            String(Math.round(current)),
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

  const shareUrl =
    project?.is_public && project?.share_token && typeof window !== "undefined"
      ? `${window.location.origin}/share/${project.share_token}`
      : "";

  const handleToggleShare = async (makePublic: boolean) => {
    if (!projectId) return;
    setIsUpdatingShare(true);
    try {
      if (makePublic) {
        await enableProjectShare(projectId);
        trackEvent("workspace_share_enabled");
        toast.success(
          "Share link enabled — only notebooks & chat are visible.",
        );
      } else {
        await disableProjectShare(projectId);
        trackEvent("workspace_share_disabled");
        toast.success("Workspace set to private — link revoked.");
      }
      await refreshProject();
    } catch (error) {
      handleApiError(error, "Failed to update sharing settings");
    } finally {
      setIsUpdatingShare(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareUrl(true);
      toast.success("Share link copied!");
      setTimeout(() => setCopiedShareUrl(false), 1800);
    } catch {
      toast.error("Unable to copy link");
    }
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
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-4 overflow-hidden py-2 pt-4 lg:flex-row lg:gap-0">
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

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background shadow-sm">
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

          <div className="flex flex-wrap items-center gap-2">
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
                      setActiveTab(
                        notebooks.length > 0 ? "notebook" : "dataset",
                      );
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

            <Button
              variant={project?.is_public ? "default" : "outline"}
              size="sm"
              className="h-8 shrink-0 cursor-pointer gap-1.5 text-xs"
              onClick={() => setIsShareDialogOpen(true)}
              title={
                project?.is_public
                  ? "Workspace is shareable (notebooks & chat only)"
                  : "Workspace is private"
              }
            >
              {project?.is_public ? (
                <Globe className="h-3.5 w-3.5" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              <span>{project?.is_public ? "Shared" : "Share"}</span>
            </Button>
          </div>
        </div>

        <div
          ref={workspaceBodyRef}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row"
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
              title="Drag to resize panes (double-click to reset)"
              onPointerDown={(e) => {
                e.preventDefault();
                isDraggingSplitRef.current = true;
                document.body.style.userSelect = "none";
                document.body.style.cursor = "col-resize";
              }}
              onDoubleClick={() => {
                setSplitRatio(50);
                try {
                  window.localStorage.setItem(
                    "omnix:workspace-split-ratio",
                    "50",
                  );
                } catch {
                  // ignore
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setSplitRatio((r) => Math.max(25, r - 3));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setSplitRatio((r) => Math.min(75, r + 3));
                }
              }}
              className="group relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-x bg-border/30 transition-colors hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none lg:flex"
            >
              <span className="h-10 w-0.5 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary" />
            </button>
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

      <Dialog open={isShareDialogOpen} onOpenChange={setIsShareDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {project?.is_public ? (
                <Globe className="h-4 w-4 text-primary" />
              ) : (
                <Lock className="h-4 w-4 text-muted-foreground" />
              )}
              Share this workspace
            </DialogTitle>
            <DialogDescription>
              Send a read-only link so others can view your notebooks and chat
              without signing in.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            {/* Access Status Card */}
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                project?.is_public
                  ? "border-primary/35 bg-primary/5"
                  : "border-border bg-muted/30"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    project?.is_public
                      ? "bg-primary/15 text-primary"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {project?.is_public ? (
                    <Globe className="h-4 w-4" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold">
                      {project?.is_public
                        ? "Anyone with the link can view"
                        : "Only you can access this"}
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        project?.is_public
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {project?.is_public ? "Link active" : "Private"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {project?.is_public
                      ? "Viewers can read notebooks & chat. Hidden from Google search."
                      : "Create a link whenever you're ready to share this workspace."}
                  </p>
                </div>
              </div>
            </div>

            {/* Clear "What viewers see" summary */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border bg-background p-2.5">
                <p className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Check className="h-3.5 w-3.5 text-primary" />
                  Visible
                </p>
                <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                  Notebook versions &amp; chat history
                </p>
              </div>
              <div className="rounded-lg border bg-background p-2.5">
                <p className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                  Always hidden
                </p>
                <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                  Your dataset, account &amp; editing
                </p>
              </div>
            </div>

            {/* Action Area */}
            {project?.is_public && shareUrl ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="Share link URL"
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-9 min-w-0 flex-1 rounded-md border bg-muted/40 px-3 font-mono text-xs text-foreground focus:border-primary focus:outline-none"
                  />
                  <Button
                    size="sm"
                    className="h-9 shrink-0 cursor-pointer gap-1.5"
                    onClick={handleCopyShareUrl}
                  >
                    {copiedShareUrl ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedShareUrl ? "Copied!" : "Copy link"}
                  </Button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    Preview shared page
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 cursor-pointer gap-1.5 px-2 text-xs text-muted-foreground hover:text-destructive"
                    disabled={isUpdatingShare}
                    onClick={() => handleToggleShare(false)}
                  >
                    {isUpdatingShare && (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    )}
                    Stop sharing
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                className="w-full cursor-pointer gap-2"
                disabled={isUpdatingShare}
                onClick={() => handleToggleShare(true)}
              >
                {isUpdatingShare ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Share2 className="h-4 w-4" />
                )}
                Create share link
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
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
