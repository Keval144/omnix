"use client";

import {
  BookmarkCheck,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MessageSquare,
  Pencil,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { memo, useState } from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/shadcn-ui/avatar";
import { Button } from "@/components/shadcn-ui/button";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import {
  ExperimentBadge,
  VerifiedAnswerCard,
} from "@/features/chat/components/verified-answer-card";
import type { Message, NotebookAction } from "@/lib/hooks";

const ML_SUGGESTIONS = [
  "What hidden traps or leakage risks should I watch for in this data?",
  "Design the strongest baseline vs. tuned ML strategy here",
  "Suggest creative feature engineering ideas and explain why they help",
  "Teach me the intuition behind the best metric for this problem",
];

export function EmptyStateWithSuggestions({
  hasDataset,
  onSuggestionClick,
}: {
  hasDataset: boolean;
  onSuggestionClick?: (suggestion: string) => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center px-2 py-12 text-center sm:py-20">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-xs">
        <Sparkles className="h-5 w-5" />
      </div>
      <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
        {hasDataset
          ? "What should we uncover in your data?"
          : "Ask anything about ML, stats, or data science"}
      </h2>
      <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
        Brainstorm creative hypotheses, debug subtle ML pitfalls, learn concepts
        deeply, or plan your next notebook.
      </p>

      {hasDataset && (
        <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
          {ML_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onSuggestionClick?.(suggestion)}
              className="group flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/80 bg-card p-3.5 text-left text-xs leading-relaxed text-muted-foreground shadow-2xs transition-all hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
            >
              <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/70 transition-colors group-hover:text-primary" />
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const ChatMessage = memo(function ChatMessage({
  message,
  onRetry,
  onEditMessage,
  onGenerateNotebookAction,
  onInspectDatasetColumn,
  onFollowUpClick,
  userImage,
  userLabel = "",
  isSearchMatch = false,
  isActiveSearchMatch = false,
}: {
  message: Message;
  onRetry?: (messageId: string) => void;
  onEditMessage?: (content: string) => void;
  onGenerateNotebookAction?: (action: NotebookAction) => void;
  onInspectDatasetColumn?: (column?: string | null) => void;
  onFollowUpClick?: (prompt: string) => void;
  userImage?: string;
  userLabel?: string;
  isSearchMatch?: boolean;
  isActiveSearchMatch?: boolean;
}) {
  const isUser = message.role === "user";
  const isStreaming = !isUser && message.status === "STREAMING";
  const isFailed = !isUser && message.status === "FAILED";
  const isCancelled = !isUser && message.status === "CANCELLED";
  const [copied, setCopied] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const userInitial = userLabel ? userLabel.charAt(0).toUpperCase() : "U";
  const matchRingClass = isActiveSearchMatch
    ? "rounded-2xl ring-2 ring-primary/70 ring-offset-2 ring-offset-background"
    : isSearchMatch
      ? "rounded-2xl ring-1 ring-primary/35 ring-offset-2 ring-offset-background"
      : "";

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (isUser) {
    return (
      <div
        data-message-id={message.message_id}
        className={`group flex justify-end gap-2.5 transition-shadow ${matchRingClass}`}
      >
        <div className="flex max-w-[85%] min-w-0 flex-col items-end gap-1 sm:max-w-[75%]">
          <div className="w-fit max-w-full rounded-[20px] rounded-br-md bg-primary px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap wrap-break-word text-primary-foreground shadow-xs">
            {message.content}
          </div>
          <div className="flex items-center gap-2 px-1 text-[10.5px] text-muted-foreground/75">
            {message.content && onEditMessage && (
              <button
                type="button"
                onClick={() => onEditMessage(message.content)}
                aria-label="Edit and resend message"
                title="Load into composer to edit"
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 opacity-100 transition-opacity hover:bg-muted hover:text-foreground lg:px-1 lg:py-0.5 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
            )}
            {message.content && (
              <button
                type="button"
                onClick={handleCopyMessage}
                aria-label="Copy message"
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 opacity-100 transition-opacity hover:bg-muted hover:text-foreground lg:px-1 lg:py-0.5 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            )}
            <span>
              {message.created_at
                ? new Date(message.created_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Now"}
            </span>
          </div>
        </div>
        <Avatar className="mt-0.5 h-7 w-7 shrink-0 border border-border/70">
          {userImage && (
            <AvatarImage src={userImage} alt={userLabel || "User"} />
          )}
          <AvatarFallback className="bg-muted text-[11px] font-semibold text-foreground">
            {userInitial}
          </AvatarFallback>
        </Avatar>
      </div>
    );
  }

  return (
    <div
      data-message-id={message.message_id}
      className={`group flex items-start gap-3 transition-shadow ${matchRingClass}`}
    >
      <Avatar className="mt-0.5 h-7 w-7 shrink-0 border border-primary/25 bg-primary/10">
        <AvatarFallback className="bg-primary/10 text-primary">
          <Bot className="h-3.5 w-3.5" />
        </AvatarFallback>
      </Avatar>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {message.datasetQueries && message.datasetQueries.length > 0 && (
          <div className="flex flex-col">
            {message.datasetQueries.map((q, idx) => (
              <VerifiedAnswerCard
                key={`${message.message_id}-q-${idx}`}
                query={q}
                onInspectColumn={onInspectDatasetColumn}
              />
            ))}
          </div>
        )}
        {message.experimentResults && (
          <ExperimentBadge payload={message.experimentResults} />
        )}
        <div
          className={`min-w-0 max-w-none text-[14.5px] leading-7 text-foreground wrap-break-word ${
            isFailed
              ? "rounded-xl border border-destructive/35 bg-destructive/10 px-4 py-3"
              : ""
          }`}
        >
          <MarkdownContent
            content={message.content}
            isStreaming={isStreaming}
          />
          {isStreaming && (
            <span
              aria-hidden="true"
              className="ml-0.5 inline-block h-4 w-1.5 translate-y-[2px] animate-pulse rounded-[1px] bg-primary/80"
            />
          )}
        </div>

        {message.notebookAction && onGenerateNotebookAction && (
          <div className="mt-1 w-full rounded-xl border border-primary/30 bg-primary/5 p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Generate Notebook v{message.notebookAction.next_version}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {message.notebookAction.summary}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="shrink-0 cursor-pointer"
                onClick={() =>
                  onGenerateNotebookAction(
                    message.notebookAction as NotebookAction,
                  )
                }
              >
                <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                Generate v{message.notebookAction.next_version}
              </Button>
            </div>
            {message.notebookAction.preferences &&
              message.notebookAction.preferences.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {message.notebookAction.preferences.map((pref) => (
                    <span
                      key={pref}
                      className="rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                    >
                      {pref}
                    </span>
                  ))}
                </div>
              )}
          </div>
        )}

        {message.preferenceUpdate &&
          (message.preferenceUpdate.added.length > 0 ||
            message.preferenceUpdate.removed.length > 0) && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {message.preferenceUpdate.added.map((pref) => (
                <span
                  key={`add-${pref}`}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300"
                >
                  <BookmarkCheck className="h-3 w-3 shrink-0" />
                  Saved: {pref}
                </span>
              ))}
              {message.preferenceUpdate.removed.map((pref) => (
                <span
                  key={`rm-${pref}`}
                  className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/70 px-2.5 py-0.5 text-[10.5px] font-medium text-muted-foreground line-through"
                >
                  {pref}
                </span>
              ))}
            </div>
          )}

        {message.sources && message.sources.length > 0 && (
          <div className="mt-1 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setSourcesOpen((prev) => !prev)}
              aria-expanded={sourcesOpen}
              className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-primary/35 hover:text-foreground"
            >
              <BookOpen className="h-3 w-3 text-primary" />
              <span>
                {message.sources.length}{" "}
                {message.sources.length === 1 ? "source" : "sources"}
              </span>
              {sourcesOpen ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
            {sourcesOpen && (
              <div className="flex flex-wrap gap-1.5 pl-0.5">
                {message.sources.map((source) => (
                  <span
                    key={source.doc_id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1 text-[11px] text-foreground shadow-2xs"
                  >
                    <BookOpen className="h-3 w-3 shrink-0 text-primary/80" />
                    <span className="truncate">{source.title}</span>
                    {typeof source.score === "number" && (
                      <span className="rounded bg-muted px-1 py-0.5 font-mono text-[9.5px] text-muted-foreground">
                        {Math.round(source.score * 100) / 100}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {!isStreaming &&
          !isFailed &&
          onFollowUpClick &&
          message.datasetQueries &&
          message.datasetQueries.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1.5">
              {[
                "Add this validation check to the next notebook",
                "How should I clean these rows without introducing leakage?",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => onFollowUpClick(chip)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/80 bg-muted/40 px-2.5 py-0.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                >
                  <Sparkles className="h-2.5 w-2.5 text-primary" />
                  {chip}
                </button>
              ))}
            </div>
          )}

        <div
          className={`flex items-center gap-2 pt-0.5 text-[10.5px] text-muted-foreground/75 transition-opacity ${
            isFailed || isCancelled
              ? "opacity-100"
              : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100"
          }`}
        >
          {message.content && (
            <button
              type="button"
              onClick={handleCopyMessage}
              aria-label="Copy response"
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-muted hover:text-foreground"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  Copy
                </>
              )}
            </button>
          )}
          {isFailed && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(message.message_id)}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-medium text-destructive hover:bg-destructive/10"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </button>
          )}
          {!isFailed && !isStreaming && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(message.message_id)}
              aria-label="Regenerate response"
              title="Regenerate response"
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-muted hover:text-foreground"
            >
              <RefreshCw className="h-3 w-3" />
              Regenerate
            </button>
          )}
          {isCancelled && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium">
              Stopped
            </span>
          )}
          {isFailed && (
            <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
              Failed
            </span>
          )}
          <span>
            {message.created_at
              ? new Date(message.created_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "Now"}
          </span>
        </div>
      </div>
    </div>
  );
});
