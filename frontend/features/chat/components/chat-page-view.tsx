"use client";

import { Bot } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/loading-spinner";
import { ChatArea } from "@/features/chat/components/chat-area";
import { ProjectSidebar } from "@/features/chat/components/project-sidebar";
import { handleApiError } from "@/lib/errors";
import {
  downloadFile,
  generateNotebookAction,
  useChat,
  useProject,
  useUploadDataset,
} from "@/lib/hooks";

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
    sessionInfo,
  } = useChat(projectId);

  const { uploadDataset, isUploading: isUploadingDataset } = useUploadDataset();

  const [input, setInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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
    if (isLoading) {
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isLoading]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === "Escape") {
        inputRef.current?.blur();
        setInput("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    const msg = input.trim();
    setInput("");
    await sendMessage(msg);
  };

  const handleGenerateNotebook = async () => {
    if (!projectId) return;
    setIsGenerating(true);
    try {
      await generateNotebookAction(projectId);
      toast.success("Notebook generated successfully!");
      refreshProject();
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
      toast.success("Dataset uploaded successfully!");
      refreshProject();
    } catch (error) {
      handleApiError(error, "Failed to upload dataset");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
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

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 py-2 pt-4 lg:flex-row lg:gap-0">
      <ProjectSidebar
        project={project}
        sessionInfo={sessionInfo}
        isLoading={isLoadingProject}
        isGenerating={isGenerating}
        isUploading={isUploadingDataset}
        onGenerateNotebook={handleGenerateNotebook}
        onDownload={handleDownload}
        onUploadDataset={handleUploadDataset}
        fileInputRef={fileInputRef}
      />

      <ChatArea
        input={input}
        onInputChange={setInput}
        onSubmit={handleSend}
        isLoading={isLoading}
        isLoadingHistory={isLoadingHistory}
        hasMore={hasMore}
        messages={messages}
        hasDataset={!!project?.dataset_path}
        scrollContainerRef={scrollContainerRef}
        scrollRef={scrollRef}
        inputRef={inputRef}
        onSuggestionClick={setInput}
      />
    </div>
  );
}
