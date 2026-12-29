"use client";

import {
  BarChart3,
  Bot,
  Check,
  Columns2,
  Columns3,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  Filter,
  Globe,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  Share2,
  Sparkles,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import { ChatArea } from "@/features/chat/components/chat-area";
import { ProjectSidebar } from "@/features/chat/components/project-sidebar";
import { trackEvent } from "@/lib/analytics";
import {
  disableProjectShare,
  enableProjectShare,
  loadSampleDataset,
  type NotebookGenerateOptions,
  updateProjectMetadata,
} from "@/lib/api";
import {
  dispatchDatasetCommand,
  dispatchNotebookCommand,
  registerCommandActions,
} from "@/lib/command-actions";
import { handleApiError } from "@/lib/errors";
import {
  downloadFile,
  generateNotebookAction,
  type NotebookAction,
  useChat,
  useDatasetSummary,
  useProject,
  useProjectNotebooks,
  useSampleDatasets,
  useUploadDataset,
} from "@/lib/hooks";
import { resolveEffectiveModality } from "@/lib/modality";

const TabLoadingFallback = () => (
  <div className="flex h-full min-h-48 items-center justify-center">
    <LoadingSpinner size="md" />
  </div>
);

const preloadDatasetInspector = () =>
  import("@/features/chat/components/dataset-inspector");
const preloadEdaView = () => import("@/features/chat/components/eda-view");
const preloadNotebookViewer = () =>
  import("@/features/chat/components/notebook-viewer");

let pyodidePreconnected = false;
function preconnectPyodideCdn() {
  if (pyodidePreconnected || typeof document === "undefined") return;
  pyodidePreconnected = true;
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = "https://cdn.jsdelivr.net";
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

const DatasetInspector = dynamic(
  () => preloadDatasetInspector().then((mod) => mod.DatasetInspector),
  { loading: TabLoadingFallback },
);

const EdaView = dynamic(() => preloadEdaView().then((mod) => mod.EdaView), {
  loading: TabLoadingFallback,
});

const NotebookViewer = dynamic(
  () => preloadNotebookViewer().then((mod) => mod.NotebookViewer),
  { loading: TabLoadingFallback },
);

const GenerateNotebookDialog = dynamic(() =>
  import("@/features/chat/components/generate-notebook-dialog").then(
    (mod) => mod.GenerateNotebookDialog,
  ),
);

type WorkspaceTab = "chat" | "dataset" | "eda" | "notebook";

export function ChatPageView({
  projectIdOverride,
}: {
  projectIdOverride?: string;
} = {}) {
  const searchParams = useSearchParams();
  const projectId = projectIdOverride ?? searchParams.get("project_id");

  const {
    project,
    isLoading: isLoadingProject,
    refresh: refreshProject,
  } = useProject(projectId);
  const {
    messages,
    isLoading,
    isLoadingHistory,
    historyError,
    retryHistory,
    hasMore,
    loadMore,
    sendMessage,
    stopGeneration,
    retryMessage,
    sessionInfo,
  } = useChat(projectId, {
    onProjectTaskUpdated: () => {
      refreshProject();
    },
    onPreferencesUpdated: () => {
      refreshProject();
    },
  });

  const hasDataset = !!project?.dataset_path;
  const {
    dataset: datasetSummary,
    isLoading: isLoadingDataset,
    refresh: refreshDataset,
  } = useDatasetSummary(projectId, hasDataset);
  const { samples: sampleDatasets } = useSampleDatasets(
    !isLoadingProject && !hasDataset,
  );
  const {
    notebooks,
    isLoading: isLoadingNotebooks,
    refresh: refreshNotebooks,
  } = useProjectNotebooks(projectId);

  const {
    uploadDataset,
    cancelUpload,
    progress: uploadProgress,
    isUploading: isUploadingDataset,
  } = useUploadDataset();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("chat");
  const [visitedTabs, setVisitedTabs] = useState<Set<WorkspaceTab>>(
    () => new Set(["chat"]),
  );
  useEffect(() => {
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);
  const [splitView, setSplitView] = useState(false);
  const [splitRatio, setSplitRatio] = useState(44);
  const [isProjectInfoOpen, setIsProjectInfoOpen] = useState(false);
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
  const [prefilledNotebookOptions, setPrefilledNotebookOptions] =
    useState<NotebookGenerateOptions | null>(null);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const lastMessageIdRef = useRef<string | null>(null);

  // Chat history pagination is strictly explicit (button-driven); never auto-fetch on scroll.
  const handleExplicitLoadMore = useCallback(
    (count: number) => {
      if (!hasMore || isLoadingHistory) return;
      const container = scrollContainerRef.current;
      if (container) {
        previousScrollHeightRef.current = container.scrollHeight;
      }
      void loadMore(count);
    },
    [hasMore, isLoadingHistory, loadMore],
  );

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
    const lastMsg = messages[messages.length - 1];
    const latestMessageId = lastMsg?.message_id ?? null;
    if (latestMessageId && latestMessageId !== lastMessageIdRef.current) {
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    } else if (
      lastMsg?.role === "assistant" &&
      lastMsg.status === "STREAMING" &&
      activeTab === "chat"
    ) {
      const container = scrollContainerRef.current;
      if (container) {
        const dist =
          container.scrollHeight - container.scrollTop - container.clientHeight;
        if (dist < 140) {
          scrollRef.current?.scrollIntoView({ behavior: "auto" });
        }
      }
    }
    lastMessageIdRef.current = latestMessageId;
  }, [messages, activeTab]);

  useEffect(() => {
    if (isLoading && activeTab === "chat") {
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isLoading, activeTab]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd/Ctrl+K belongs to CommandPalette globally; Cmd/Ctrl+/ jumps to chat composer.
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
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

  const MAX_QUEUED_PROMPTS = 2;
  const [queuedPrompts, setQueuedPrompts] = useState<string[]>([]);

  // Auto-send the next queued prompt as soon as streaming finishes.
  useEffect(() => {
    if (isLoading || queuedPrompts.length === 0) return;
    const [nextPrompt, ...rest] = queuedPrompts;
    setQueuedPrompts(rest);
    if (nextPrompt?.trim()) {
      trackEvent("chat_message_sent", {
        has_dataset: hasDataset,
        from_queue: true,
      });
      void sendMessage(nextPrompt.trim());
    }
  }, [isLoading, queuedPrompts, sendMessage, hasDataset]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const msg = input.trim();
    if (isLoading) {
      if (queuedPrompts.length >= MAX_QUEUED_PROMPTS) {
        toast.warning(
          `Queue is full (max ${MAX_QUEUED_PROMPTS}). Edit or cancel one, or use Ctrl+Enter to interrupt.`,
        );
        return;
      }
      setInput("");
      setQueuedPrompts((prev) => [...prev, msg]);
      toast.success("Prompt queued — will send automatically when ready.");
      return;
    }
    setInput("");
    trackEvent("chat_message_sent", { has_dataset: hasDataset });
    await sendMessage(msg);
  };

  const handleInterruptSend = (content: string) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    setInput("");
    // Place at front of queue and abort current stream; auto-send effect fires cleanly when stopped.
    setQueuedPrompts((prev) => [trimmed, ...prev]);
    stopGeneration();
    toast.info("Interrupting current response and sending now...");
  };

  const handleEditQueued = (idx: number) => {
    const target = queuedPrompts[idx];
    if (target === undefined) return;
    setQueuedPrompts((prev) => prev.filter((_, i) => i !== idx));
    setInput(target);
    requestAnimationFrame(() => inputRef.current?.focus());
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
      if (error instanceof DOMException && error.name === "AbortError") {
        toast.info("Upload cancelled");
      } else {
        handleApiError(error, "Failed to upload dataset");
      }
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

  const handleShareEda = async () => {
    if (!projectId) return;
    try {
      let shareToken = project?.share_token;
      if (!project?.is_public || !shareToken) {
        const res = await enableProjectShare(projectId);
        shareToken = res.share_token;
        trackEvent("workspace_share_enabled");
        await refreshProject();
      }
      if (!shareToken) {
        toast.error("Could not generate share link for EDA");
        return;
      }
      const edaShareUrl = `${window.location.origin}/share/${shareToken}?tab=eda`;
      await navigator.clipboard.writeText(edaShareUrl);
      toast.success("EDA share link copied! Anyone with the link can view it.");
    } catch (error) {
      handleApiError(error, "Failed to share EDA report");
    }
  };

  const openGenerateRef = useRef<() => void>(() => {});
  openGenerateRef.current = () => {
    setIsGenerateDialogOpen(true);
  };

  useEffect(() => {
    if (!projectId) return;
    return registerCommandActions("workspace", [
      {
        id: "ws-tab-chat",
        label: "Switch to Chat",
        description: "Open the AI data science assistant",
        group: "Workspace",
        icon: MessageSquare,
        action: () => setActiveTab("chat"),
      },
      {
        id: "ws-tab-dataset",
        label: "Switch to Dataset",
        description: "Inspect, filter, and edit dataset rows",
        group: "Workspace",
        icon: Database,
        action: () => setActiveTab("dataset"),
      },
      {
        id: "ws-tab-eda",
        label: "Switch to EDA",
        description: "View distributions, correlations, and insights",
        group: "Workspace",
        icon: BarChart3,
        action: () => setActiveTab("eda"),
      },
      {
        id: "ws-tab-notebook",
        label: "Switch to Notebook",
        description: "Open generated Jupyter notebooks",
        group: "Workspace",
        icon: FileCode2,
        action: () => setActiveTab("notebook"),
      },
      {
        id: "ws-split-view",
        label: splitView ? "Exit Split View" : "Toggle Split View",
        description: "View Chat and Dataset side by side",
        group: "Workspace",
        icon: Columns2,
        action: () => {
          setSplitView((prev) => {
            const next = !prev;
            if (next) setActiveTab("chat");
            return next;
          });
        },
      },
      {
        id: "ws-data-filters",
        label: "Open Dataset Filters / Search",
        description: "Jump to spreadsheet search and row filters",
        group: "Dataset",
        icon: Filter,
        disabled: !hasDataset,
        action: () => {
          if (!splitView) setActiveTab("dataset");
          dispatchDatasetCommand("focus-search");
        },
      },
      {
        id: "ws-data-columns",
        label: "Show / Hide Dataset Columns",
        description: "Choose which spreadsheet columns are visible",
        group: "Dataset",
        icon: Columns3,
        disabled: !hasDataset,
        action: () => {
          if (!splitView) setActiveTab("dataset");
          dispatchDatasetCommand("open-columns");
        },
      },
      {
        id: "ws-nb-generate",
        label: "Generate New Notebook",
        description: "Create a new .ipynb version for this project",
        group: "Notebook",
        icon: Sparkles,
        disabled: !hasDataset,
        action: () => openGenerateRef.current(),
      },
      {
        id: "ws-nb-run-all",
        label: "Run All Notebook Cells",
        description: "Execute every code cell in the browser Pyodide sandbox",
        group: "Notebook",
        icon: Play,
        disabled: notebooks.length === 0,
        action: () => {
          setActiveTab("notebook");
          dispatchNotebookCommand("run-all");
        },
      },
      {
        id: "ws-nb-download-ipynb",
        label: "Download Notebook (.ipynb)",
        description: "Save the active Jupyter notebook file",
        group: "Notebook",
        icon: Download,
        disabled: notebooks.length === 0,
        action: () => {
          setActiveTab("notebook");
          dispatchNotebookCommand("download-ipynb");
        },
      },
      {
        id: "ws-nb-export-py",
        label: "Export Notebook as Python (.py)",
        description: "Download the active notebook as a runnable script",
        group: "Notebook",
        icon: FileCode2,
        disabled: notebooks.length === 0,
        action: () => {
          setActiveTab("notebook");
          dispatchNotebookCommand("export-py");
        },
      },
    ]);
  }, [projectId, splitView, hasDataset, notebooks.length]);

  useEffect(() => {
    if (!hasDataset || typeof window === "undefined") return;
    const conn = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (conn?.saveData) return;

    let idleId: number | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const warm = () => {
      void preloadDatasetInspector();
      void preloadEdaView();
      void preloadNotebookViewer();
    };
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(warm, { timeout: 3000 });
    } else {
      timeoutId = setTimeout(warm, 1800);
    }
    return () => {
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [hasDataset]);

  if (!projectId) {
    return (
      <EmptyState
        icon={Bot}
        title="No Project Selected"
        description="Please create or select a project from the dashboard to start chatting."
      />
    );
  }

  const datasetModality = resolveEffectiveModality(
    datasetSummary,
    project?.dataset_file_name,
  );
  const colCount =
    datasetModality === "tabular"
      ? datasetSummary?.summary?.columns
      : (datasetSummary?.asset_count ??
        datasetSummary?.summary?.asset_count ??
        undefined);

  const openGenerateDialogWithPreferences = () => {
    const projectPrefs = Array.isArray(project?.metadata?.notebook_preferences)
      ? project.metadata.notebook_preferences
      : [];
    const sessionMeta = sessionInfo?.project_metadata as
      | { notebook_preferences?: string[] }
      | null
      | undefined;
    const sessionPrefs = Array.isArray(sessionMeta?.notebook_preferences)
      ? sessionMeta.notebook_preferences
      : [];
    const latestChatPrefs =
      [...messages].reverse().find((m) => m.notebookAction?.preferences?.length)
        ?.notebookAction?.preferences ?? [];

    const merged: string[] = [];
    const seen = new Set<string>();
    for (const raw of [...projectPrefs, ...sessionPrefs, ...latestChatPrefs]) {
      const clean = String(raw || "").trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        merged.push(clean);
      }
    }

    setPrefilledNotebookOptions(
      merged.length > 0
        ? {
            target_column: null,
            problem_type: null,
            instructions:
              merged.length === 1
                ? merged[0]
                : merged.map((p) => `- ${p}`).join("\n"),
          }
        : null,
    );
    setIsGenerateDialogOpen(true);
  };

  const handlePrefetchTab = (tab: WorkspaceTab) => {
    if (tab === "dataset") void preloadDatasetInspector();
    if (tab === "eda") void preloadEdaView();
    if (tab === "notebook") {
      void preloadNotebookViewer();
      preconnectPyodideCdn();
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden pt-2 xl:flex-row xl:pt-3">
      <ProjectSidebar
        project={project}
        sessionInfo={sessionInfo}
        datasetSummary={datasetSummary}
        sampleDatasets={sampleDatasets}
        notebookCount={notebooks.length}
        isLoading={isLoadingProject}
        isGenerating={isGenerating}
        isUploading={isUploadingDataset}
        uploadProgress={uploadProgress}
        onCancelUpload={cancelUpload}
        loadingSampleId={loadingSampleId}
        onGenerateNotebook={openGenerateDialogWithPreferences}
        onDownload={handleDownload}
        onUploadDataset={handleUploadDataset}
        onUseSampleDataset={handleUseSampleDataset}
        onOpenDatasetTab={() => setActiveTab("dataset")}
        onOpenNotebookTab={() => setActiveTab("notebook")}
        mobileOpen={isProjectInfoOpen}
        onMobileOpenChange={setIsProjectInfoOpen}
        onUpdateProjectTask={async (updates) => {
          if (!projectId) return;
          try {
            await updateProjectMetadata(projectId, updates);
            await refreshProject();
            toast.success("Updated project task settings");
          } catch (error) {
            handleApiError(error, "Failed to update task settings");
          }
        }}
        fileInputRef={fileInputRef}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background shadow-sm">
        <div className="flex h-13 shrink-0 flex-nowrap items-center justify-between gap-2 border-b px-3 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="hidden shrink-0 rounded-full bg-primary/10 p-1.5 text-primary sm:flex">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold tracking-tight">
                {project?.metadata?.name || "Project Workspace"}
              </h2>
              <p className="hidden truncate text-[11px] text-muted-foreground sm:block">
                {hasDataset
                  ? project?.dataset_file_name || "Dataset ready"
                  : "Upload or pick a sample dataset to begin"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div
              role="tablist"
              aria-label="Workspace views"
              className="hidden items-center rounded-lg bg-muted p-0.5 text-xs md:inline-flex"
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
                onPrefetch={() => handlePrefetchTab("dataset")}
                icon={Database}
                label="Data"
                badge={colCount ? `${colCount}` : undefined}
              />
              <WorkspaceTabButton
                active={activeTab === "eda"}
                onClick={() => setActiveTab("eda")}
                onPrefetch={() => handlePrefetchTab("eda")}
                icon={BarChart3}
                label="EDA"
              />
              <WorkspaceTabButton
                active={activeTab === "notebook"}
                onClick={() => setActiveTab("notebook")}
                onPrefetch={() => handlePrefetchTab("notebook")}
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
                className={`hidden shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 font-medium transition-colors xl:inline-flex ${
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
              variant="outline"
              size="sm"
              className="h-9 shrink-0 cursor-pointer gap-1.5 px-2.5 text-xs sm:h-8 xl:hidden"
              onClick={() => setIsProjectInfoOpen(true)}
              aria-label="Open project info"
              title="Project info, dataset & notebook actions"
            >
              <Info className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Info</span>
            </Button>

            <Button
              variant={project?.is_public ? "default" : "outline"}
              size="sm"
              className="h-9 shrink-0 cursor-pointer gap-1.5 px-2.5 text-xs sm:h-8"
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
              <span className="hidden sm:inline">
                {project?.is_public ? "Shared" : "Share"}
              </span>
            </Button>
          </div>
        </div>

        <div
          ref={workspaceBodyRef}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden xl:flex-row"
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
                historyError={historyError}
                onRetryHistory={retryHistory}
                hasMore={hasMore}
                onLoadMore={handleExplicitLoadMore}
                messages={messages}
                hasDataset={hasDataset}
                scrollContainerRef={scrollContainerRef}
                scrollRef={scrollRef}
                inputRef={inputRef}
                onSuggestionClick={setInput}
                onStop={stopGeneration}
                onInterruptSend={handleInterruptSend}
                onRetry={retryMessage}
                onEditMessage={(content) => {
                  setInput(content);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                projectName={project?.metadata?.name}
                columns={datasetSummary?.summary?.column_names ?? []}
                columnTypes={datasetSummary?.summary?.column_types ?? {}}
                queuedPrompts={queuedPrompts}
                onRemoveQueued={(idx) =>
                  setQueuedPrompts((prev) => prev.filter((_, i) => i !== idx))
                }
                onEditQueued={handleEditQueued}
                onGenerateNotebookAction={(action: NotebookAction) => {
                  setPrefilledNotebookOptions({
                    target_column: action.target_column || null,
                    problem_type: action.problem_type || null,
                    instructions: action.instructions || null,
                  });
                  setIsGenerateDialogOpen(true);
                }}
                onInspectDatasetColumn={
                  hasDataset ? () => setActiveTab("dataset") : undefined
                }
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
              className="group relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-x bg-border/30 transition-colors hover:bg-primary/40 focus-visible:bg-primary/50 focus-visible:outline-none xl:flex"
            >
              <span className="h-10 w-0.5 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary" />
            </button>
          )}

          <div
            className={
              activeTab === "dataset" || (splitView && activeTab === "chat")
                ? "flex min-h-0 min-w-0 flex-1 flex-col"
                : "hidden"
            }
          >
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

          {visitedTabs.has("eda") && (
            <div
              className={
                activeTab === "eda"
                  ? "flex min-h-0 min-w-0 flex-1 flex-col"
                  : "hidden"
              }
            >
              <EdaView
                projectId={projectId}
                dataset={datasetSummary}
                hasDataset={hasDataset}
                onShareEda={handleShareEda}
                onAskChat={handleAskChatFromDataset}
                onDownload={
                  project?.dataset_path
                    ? () => handleDownload(project.dataset_path as string)
                    : undefined
                }
              />
            </div>
          )}

          <div
            className={
              activeTab === "notebook"
                ? "flex min-h-0 min-w-0 flex-1 flex-col"
                : "hidden"
            }
          >
            <NotebookViewer
              notebooks={notebooks}
              isLoadingList={isLoadingNotebooks}
              selectedNotebookId={selectedNotebookId}
              onSelectNotebook={setSelectedNotebookId}
              hasDataset={hasDataset}
              datasetSummary={datasetSummary}
              isGenerating={isGenerating}
              onOpenGenerateDialog={openGenerateDialogWithPreferences}
              onOpenEda={() => setActiveTab("eda")}
            />
          </div>
        </div>
      </div>

      <GenerateNotebookDialog
        open={isGenerateDialogOpen}
        onOpenChange={(open) => {
          setIsGenerateDialogOpen(open);
          if (!open) setPrefilledNotebookOptions(null);
        }}
        dataset={datasetSummary}
        isGenerating={isGenerating}
        onGenerate={handleGenerateNotebook}
        initialOptions={prefilledNotebookOptions}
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
      {/* Mobile sticky thumb-zone tab bar */}
      <div
        role="tablist"
        aria-label="Mobile workspace views"
        className="mt-2 grid shrink-0 grid-cols-4 gap-1 rounded-lg border bg-background/95 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-xs md:hidden"
      >
        <MobileWorkspaceTabButton
          active={activeTab === "chat"}
          onClick={() => setActiveTab("chat")}
          icon={MessageSquare}
          label="Chat"
        />
        <MobileWorkspaceTabButton
          active={activeTab === "dataset"}
          onClick={() => setActiveTab("dataset")}
          onPrefetch={() => handlePrefetchTab("dataset")}
          icon={Database}
          label="Data"
          badge={colCount ? `${colCount}` : undefined}
        />
        <MobileWorkspaceTabButton
          active={activeTab === "eda"}
          onClick={() => setActiveTab("eda")}
          onPrefetch={() => handlePrefetchTab("eda")}
          icon={BarChart3}
          label="EDA"
        />
        <MobileWorkspaceTabButton
          active={activeTab === "notebook"}
          onClick={() => setActiveTab("notebook")}
          onPrefetch={() => handlePrefetchTab("notebook")}
          icon={FileCode2}
          label="Notebook"
          badge={notebooks.length > 0 ? `${notebooks.length}` : undefined}
        />
      </div>
    </div>
  );
}

function WorkspaceTabButton({
  active,
  onClick,
  onPrefetch,
  icon: Icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  onPrefetch?: () => void;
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
      onPointerEnter={onPrefetch}
      onFocus={onPrefetch}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 font-medium transition-colors ${
        active
          ? "bg-background text-foreground shadow-xs"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
      {badge && (
        <span className="hidden rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary xl:inline-block">
          {badge}
        </span>
      )}
    </button>
  );
}

function MobileWorkspaceTabButton({
  active,
  onClick,
  onPrefetch,
  icon: Icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  onPrefetch?: () => void;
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
      onPointerEnter={onPrefetch}
      onTouchStart={onPrefetch}
      className={`relative flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[10.5px] font-medium transition-colors ${
        active
          ? "bg-primary/12 text-primary"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      }`}
    >
      <div className="relative flex items-center justify-center">
        <Icon className="h-4 w-4" />
        {badge && (
          <span className="absolute -top-1.5 -right-3 rounded-full bg-primary/15 px-1 font-mono text-[9px] leading-tight font-semibold text-primary">
            {badge}
          </span>
        )}
      </div>
      <span className="truncate">{label}</span>
    </button>
  );
}
