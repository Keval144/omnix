"use client";

import {
  Bot,
  Check,
  Copy,
  MessageSquare,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { memo, useState } from "react";
import { EmptyState } from "@/components/common/loading-spinner";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/shadcn-ui/avatar";
import { Button } from "@/components/shadcn-ui/button";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import type { Message } from "@/lib/hooks";

const ML_SUGGESTIONS = [
  "What ML models can I use for this data?",
  "Show data visualization and insights",
  "Generate predictions using this dataset",
  "Analyze correlations between features",
];

export function EmptyStateWithSuggestions({
  hasDataset,
  onSuggestionClick,
}: {
  hasDataset: boolean;
  onSuggestionClick?: (suggestion: string) => void;
}) {
  return (
    <EmptyState
      icon={MessageSquare}
      title="Send a message to start the conversation"
      action={
        hasDataset && (
          <div className="w-full max-w-2xl space-y-2">
            <p className="flex items-center justify-center gap-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="h-3 w-3" />
              Try asking:
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {ML_SUGGESTIONS.map((suggestion) => (
                <Button
                  key={suggestion}
                  variant="secondary"
                  size="sm"
                  className="max-w-full text-xs whitespace-normal text-left cursor-pointer"
                  onClick={() => onSuggestionClick?.(suggestion)}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        )
      }
    />
  );
}

export const ChatMessage = memo(function ChatMessage({
  message,
  onRetry,
  userImage,
  userLabel = "",
}: {
  message: Message;
  onRetry?: (messageId: string) => void;
  userImage?: string;
  userLabel?: string;
}) {
  const isUser = message.role === "user";
  const isStreaming = !isUser && message.status === "STREAMING";
  const isFailed = !isUser && message.status === "FAILED";
  const isCancelled = !isUser && message.status === "CANCELLED";
  const [copied, setCopied] = useState(false);

  const userInitial = userLabel ? userLabel.charAt(0).toUpperCase() : "U";

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className={`group flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <Avatar className="h-8 w-8 shrink-0">
        {isUser ? (
          <>
            {userImage && (
              <AvatarImage src={userImage} alt={userLabel || "User"} />
            )}
            <AvatarFallback>{userInitial}</AvatarFallback>
          </>
        ) : (
          <>
            <AvatarFallback>AI</AvatarFallback>
            <div className="flex h-full w-full items-center justify-center bg-primary text-primary-foreground">
              <Bot className="h-4 w-4" />
            </div>
          </>
        )}
      </Avatar>
      <div
        className={`flex min-w-0 max-w-[88%] flex-col gap-1 sm:max-w-[80%] ${
          isUser ? "items-end" : "items-start"
        }`}
      >
        <div
          className={`w-full rounded-2xl px-4 py-2.5 text-sm shadow-sm wrap-break-word ${
            isUser
              ? "bg-primary text-primary-foreground whitespace-pre-wrap"
              : isFailed
                ? "border border-destructive/40 bg-destructive/10 text-foreground prose prose-sm max-w-none dark:prose-invert"
                : "bg-muted text-foreground prose prose-sm max-w-none dark:prose-invert"
          }`}
        >
          {isUser ? (
            message.content
          ) : (
            <MarkdownContent
              content={message.content}
              isStreaming={isStreaming}
            />
          )}
        </div>
        <div className="flex items-center gap-2 px-1 text-[10px] text-muted-foreground">
          <span>
            {message.created_at
              ? new Date(message.created_at).toLocaleTimeString()
              : "Now"}
          </span>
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
          {message.content && (
            <button
              type="button"
              onClick={handleCopyMessage}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover:opacity-100 focus:opacity-100"
              aria-label="Copy message"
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
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 font-medium text-destructive hover:bg-destructive/10"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
