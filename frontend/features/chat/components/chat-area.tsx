"use client";

import { Bot } from "lucide-react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { Avatar, AvatarFallback } from "@/components/shadcn-ui/avatar";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { ChatInput } from "@/features/chat/components/chat-input";
import {
  ChatMessage,
  EmptyStateWithSuggestions,
} from "@/features/chat/components/chat-message";
import { authClient } from "@/lib/auth/client";
import type { Message, NotebookAction } from "@/lib/hooks";

export function ChatArea({
  input,
  onInputChange,
  onSubmit,
  isLoading,
  isLoadingHistory,
  hasMore,
  messages,
  hasDataset,
  scrollContainerRef,
  scrollRef,
  inputRef,
  onSuggestionClick,
  onStop,
  onRetry,
  onGenerateNotebookAction,
  columns,
  columnTypes,
  queuedPrompts,
  onRemoveQueued,
}: {
  input: string;
  onInputChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  isLoading: boolean;
  isLoadingHistory: boolean;
  hasMore: boolean;
  messages: Message[];
  hasDataset: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onSuggestionClick?: (suggestion: string) => void;
  onStop?: () => void;
  onRetry?: (messageId: string) => void;
  onGenerateNotebookAction?: (action: NotebookAction) => void;
  columns?: string[];
  columnTypes?: Record<string, string>;
  queuedPrompts?: string[];
  onRemoveQueued?: (index: number) => void;
}) {
  const { data: session } = authClient.useSession();
  const userImage = session?.user?.image ?? undefined;
  const userLabel = session?.user?.name || session?.user?.email || "";

  const lastMessage = messages[messages.length - 1];
  const hasStreamingTokens =
    lastMessage?.role === "assistant" &&
    lastMessage?.status === "STREAMING" &&
    lastMessage.content.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <ScrollArea
        className="min-h-0 flex-1 px-4 pt-5 pb-2 sm:px-6"
        viewportRef={scrollContainerRef}
      >
        <div
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-label="AI conversation messages"
          className="mx-auto flex w-full max-w-3xl flex-col gap-7 pb-4"
        >
          {isLoadingHistory && messages.length === 0 ? (
            <LoadingSpinner />
          ) : messages.length === 0 ? (
            <EmptyStateWithSuggestions
              hasDataset={hasDataset}
              onSuggestionClick={onSuggestionClick}
            />
          ) : (
            <>
              {isLoadingHistory && hasMore && (
                <LoadingSpinner size="sm" text="Loading older messages..." />
              )}
              {messages
                .filter(
                  (message) =>
                    !(
                      message.role === "assistant" &&
                      message.status === "STREAMING" &&
                      message.content.length === 0
                    ),
                )
                .map((message) => (
                  <ChatMessage
                    key={message.message_id}
                    message={message}
                    onRetry={onRetry}
                    onGenerateNotebookAction={onGenerateNotebookAction}
                    userImage={userImage}
                    userLabel={userLabel}
                  />
                ))}
              {isLoading && !hasStreamingTokens && (
                <div className="flex items-start gap-3">
                  <Avatar className="mt-0.5 h-7 w-7 shrink-0 border border-primary/25 bg-primary/10">
                    <AvatarFallback className="bg-primary/10 text-primary">
                      <Bot className="h-3.5 w-3.5" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex h-7 items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="font-medium">Thinking</span>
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

      <ChatInput
        value={input}
        onChange={onInputChange}
        onSubmit={onSubmit}
        disabled={isLoading}
        isStreaming={isLoading}
        onStop={onStop}
        inputRef={inputRef}
        columns={columns}
        columnTypes={columnTypes}
        queuedPrompts={queuedPrompts}
        onRemoveQueued={onRemoveQueued}
      />
    </div>
  );
}
