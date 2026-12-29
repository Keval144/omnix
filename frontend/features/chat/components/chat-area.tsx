"use client";

import {
  AlertCircle,
  ArrowDown,
  Bot,
  ChevronDown,
  ChevronUp,
  Download,
  FlaskConical,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { useCurrentUser } from "@/components/providers/current-user-provider";
import { Avatar, AvatarFallback } from "@/components/shadcn-ui/avatar";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { ChatInput } from "@/features/chat/components/chat-input";
import {
  ChatMessage,
  EmptyStateWithSuggestions,
} from "@/features/chat/components/chat-message";
import type { Message, NotebookAction } from "@/lib/hooks";

function formatConversationMarkdown(
  messages: Message[],
  projectName?: string,
): string {
  const title = projectName?.trim() || "Omnix Chat Export";
  const lines: string[] = [
    `# ${title}`,
    "",
    `Exported ${new Date().toLocaleString()} · ${messages.length} messages`,
    "",
    "---",
    "",
  ];
  for (const msg of messages) {
    const label = msg.role === "user" ? "User" : "Omnix Assistant";
    const time = msg.created_at
      ? new Date(msg.created_at).toLocaleString()
      : "";
    lines.push(`## ${label}${time ? ` (${time})` : ""}`, "", msg.content, "");
    if (msg.sources && msg.sources.length > 0) {
      lines.push(
        `**Sources:** ${msg.sources.map((s) => s.title).join(", ")}`,
        "",
      );
    }
    lines.push("---", "");
  }
  return lines.join("\n");
}

export function ChatArea({
  input,
  onInputChange,
  onSubmit,
  isLoading,
  isLoadingHistory,
  historyError,
  onRetryHistory,
  hasMore,
  onLoadMore,
  messages,
  hasDataset,
  scrollContainerRef,
  scrollRef,
  inputRef,
  onSuggestionClick,
  onStop,
  onInterruptSend,
  onRetry,
  onEditMessage,
  onGenerateNotebookAction,
  onInspectDatasetColumn,
  columns,
  columnTypes,
  queuedPrompts,
  onRemoveQueued,
  onEditQueued,
  projectName,
}: {
  input: string;
  onInputChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isLoading: boolean;
  isLoadingHistory: boolean;
  historyError?: string | null;
  onRetryHistory?: () => void;
  hasMore: boolean;
  onLoadMore?: (count: number) => void;
  messages: Message[];
  hasDataset: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onSuggestionClick?: (suggestion: string) => void;
  onStop?: () => void;
  onInterruptSend?: (content: string) => void;
  onRetry?: (messageId: string) => void;
  onEditMessage?: (content: string) => void;
  onGenerateNotebookAction?: (action: NotebookAction) => void;
  onInspectDatasetColumn?: (column?: string | null) => void;
  columns?: string[];
  columnTypes?: Record<string, string>;
  queuedPrompts?: string[];
  onRemoveQueued?: (index: number) => void;
  onEditQueued?: (index: number) => void;
  projectName?: string;
}) {
  const currentUser = useCurrentUser();
  const userImage = currentUser?.avatar || undefined;
  const userLabel = currentUser?.name || currentUser?.email || "";

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const visibleMessages = useMemo(
    () =>
      messages.filter(
        (message) =>
          !(
            message.role === "assistant" &&
            message.status === "STREAMING" &&
            message.content.length === 0
          ),
      ),
    [messages],
  );

  const lastMessage = messages[messages.length - 1];
  const hasStreamingTokens =
    lastMessage?.role === "assistant" &&
    lastMessage?.status === "STREAMING" &&
    lastMessage.content.length > 0;
  const runningExperiments =
    lastMessage?.role === "assistant"
      ? lastMessage.runningExperiments
      : undefined;

  const matchedIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return visibleMessages
      .filter((m) => m.content.toLowerCase().includes(q))
      .map((m) => m.message_id);
  }, [searchQuery, visibleMessages]);

  const matchedIdSet = useMemo(() => new Set(matchedIds), [matchedIds]);
  const safeMatchIdx =
    matchedIds.length > 0 ? activeMatchIdx % matchedIds.length : 0;
  const activeMatchId = matchedIds[safeMatchIdx] ?? null;

  const scrollToMessageId = useCallback(
    (messageId: string) => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const target = container.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(messageId)}"]`,
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    [scrollContainerRef],
  );

  useEffect(() => {
    if (isSearchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [isSearchOpen]);

  useEffect(() => {
    setActiveMatchIdx(0);
    if (matchedIds.length > 0) {
      scrollToMessageId(matchedIds[0]);
    }
  }, [matchedIds, scrollToMessageId]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const updateScrollState = () => {
      const distanceFromBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      setShowScrollBottom(distanceFromBottom > 180);
    };

    updateScrollState();
    container.addEventListener("scroll", updateScrollState, { passive: true });
    return () => container.removeEventListener("scroll", updateScrollState);
  }, [scrollContainerRef]);

  const handleJumpMatch = (delta: number) => {
    if (matchedIds.length === 0) return;
    const next = (safeMatchIdx + delta + matchedIds.length) % matchedIds.length;
    setActiveMatchIdx(next);
    scrollToMessageId(matchedIds[next]);
  };

  const handleCloseSearch = () => {
    setIsSearchOpen(false);
    setSearchQuery("");
    setActiveMatchIdx(0);
  };

  const handleExportMarkdown = () => {
    if (visibleMessages.length === 0) return;
    const md = formatConversationMarkdown(visibleMessages, projectName);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const slug = (projectName || "omnix-chat")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    link.href = url;
    link.download = `${slug || "omnix-chat"}-transcript.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("Chat exported as Markdown.");
  };

  const handleScrollToBottom = () => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-background">
      {visibleMessages.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-background/80 px-4 py-1.5 sm:px-6">
          {isSearchOpen ? (
            <div className="flex flex-1 items-center gap-1.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") handleCloseSearch();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleJumpMatch(e.shiftKey ? -1 : 1);
                  }
                }}
                placeholder="Search messages..."
                aria-label="Search chat messages"
                className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/70"
              />
              {searchQuery.trim() && (
                <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                  {matchedIds.length === 0
                    ? "0 matches"
                    : `${safeMatchIdx + 1} / ${matchedIds.length}`}
                </span>
              )}
              <button
                type="button"
                disabled={matchedIds.length === 0}
                onClick={() => handleJumpMatch(-1)}
                aria-label="Previous match"
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={matchedIds.length === 0}
                onClick={() => handleJumpMatch(1)}
                aria-label="Next match"
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleCloseSearch}
                aria-label="Close search"
                className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <>
              <span className="text-[11px] font-medium text-muted-foreground/80">
                {visibleMessages.length}{" "}
                {visibleMessages.length === 1 ? "message" : "messages"}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsSearchOpen(true)}
                  aria-label="Search conversation"
                  title="Search conversation"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Search className="h-3 w-3" />
                  <span className="hidden sm:inline">Search</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  aria-label="Export chat as Markdown"
                  title="Export conversation as Markdown"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Download className="h-3 w-3" />
                  <span className="hidden sm:inline">Export</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <ScrollArea
        className="min-h-0 flex-1 overscroll-y-contain px-4 pt-5 pb-2 sm:px-6"
        viewportRef={scrollContainerRef}
      >
        <div
          role="log"
          aria-live="off"
          aria-label="AI conversation messages"
          className="mx-auto flex w-full max-w-3xl flex-col gap-7 pb-4"
        >
          {historyError && messages.length === 0 ? (
            <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-xl border border-destructive/35 bg-destructive/10 p-6 text-center">
              <AlertCircle className="h-6 w-6 text-destructive" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Couldn&apos;t load conversation history
                </p>
                <p className="text-xs text-muted-foreground">{historyError}</p>
              </div>
              {onRetryHistory && (
                <button
                  type="button"
                  onClick={onRetryHistory}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </button>
              )}
            </div>
          ) : isLoadingHistory && messages.length === 0 ? (
            <LoadingSpinner />
          ) : messages.length === 0 ? (
            <EmptyStateWithSuggestions
              hasDataset={hasDataset}
              onSuggestionClick={onSuggestionClick}
            />
          ) : (
            <>
              {hasMore && onLoadMore && (
                <div className="flex flex-wrap items-center justify-center gap-2 py-1">
                  {isLoadingHistory ? (
                    <LoadingSpinner
                      size="sm"
                      text="Loading older messages..."
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onLoadMore(10)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-[11px] font-medium text-foreground shadow-2xs transition-colors hover:bg-muted"
                      >
                        <ChevronUp className="h-3 w-3" />
                        Load previous 10
                      </button>
                      <button
                        type="button"
                        onClick={() => onLoadMore(25)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        Load 25
                      </button>
                    </>
                  )}
                </div>
              )}
              {visibleMessages.map((message) => (
                <ChatMessage
                  key={message.message_id}
                  message={message}
                  onRetry={onRetry}
                  onEditMessage={onEditMessage}
                  onGenerateNotebookAction={onGenerateNotebookAction}
                  onInspectDatasetColumn={onInspectDatasetColumn}
                  onFollowUpClick={onSuggestionClick}
                  userImage={userImage}
                  userLabel={userLabel}
                  isSearchMatch={matchedIdSet.has(message.message_id)}
                  isActiveSearchMatch={activeMatchId === message.message_id}
                />
              ))}
              {isLoading && !hasStreamingTokens && (
                <div className="flex items-start gap-3">
                  <Avatar className="mt-0.5 h-7 w-7 shrink-0 border border-primary/25 bg-primary/10">
                    <AvatarFallback className="bg-primary/10 text-primary">
                      {runningExperiments && runningExperiments.length > 0 ? (
                        <FlaskConical className="h-3.5 w-3.5" />
                      ) : (
                        <Bot className="h-3.5 w-3.5" />
                      )}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex h-7 items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="font-medium">
                      {runningExperiments && runningExperiments.length > 0
                        ? `Running experiment (${runningExperiments.join(", ")})`
                        : "Thinking"}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/70 [animation-delay:-0.2s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/70 [animation-delay:-0.1s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/70" />
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={scrollRef} />
        </div>
      </ScrollArea>

      {showScrollBottom && (
        <button
          type="button"
          onClick={handleScrollToBottom}
          aria-label="Scroll to latest message"
          title="Jump to latest message"
          className="absolute right-6 bottom-[124px] z-20 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/95 text-foreground shadow-md backdrop-blur transition-all hover:border-primary/50 hover:bg-primary/10 hover:text-primary active:scale-95"
        >
          <ArrowDown className="h-4 w-4" />
          {isLoading && (
            <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-primary ring-2 ring-background" />
          )}
        </button>
      )}

      <ChatInput
        value={input}
        onChange={onInputChange}
        onSubmit={onSubmit}
        disabled={isLoading}
        isStreaming={isLoading}
        onStop={onStop}
        onInterruptSend={onInterruptSend}
        inputRef={inputRef}
        columns={columns}
        columnTypes={columnTypes}
        queuedPrompts={queuedPrompts}
        onRemoveQueued={onRemoveQueued}
        onEditQueued={onEditQueued}
      />
    </div>
  );
}
