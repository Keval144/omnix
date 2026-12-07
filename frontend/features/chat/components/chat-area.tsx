"use client";

import { Bot, Loader2 } from "lucide-react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { Avatar, AvatarFallback } from "@/components/shadcn-ui/avatar";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { ChatInput } from "@/features/chat/components/chat-input";
import {
  ChatMessage,
  EmptyStateWithSuggestions,
} from "@/features/chat/components/chat-message";
import type { Message } from "@/lib/hooks";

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
  inputRef: React.RefObject<HTMLInputElement | null>;
  onSuggestionClick?: (suggestion: string) => void;
}) {
  return (
    <div className="flex flex-1 min-h-0 flex-col rounded-lg border bg-background shadow-sm">
      <ChatHeader />

      <ScrollArea
        className="min-h-0 flex-1 px-4 py-4 sm:px-5"
        viewportRef={scrollContainerRef}
      >
        <div className="flex flex-col gap-6">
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
              {messages.map((message) => (
                <ChatMessage key={message.message_id} message={message} />
              ))}
              {isLoading && (
                <div className="flex gap-3">
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarFallback>AI</AvatarFallback>
                    <div className="flex h-full w-full items-center justify-center bg-primary text-primary-foreground">
                      <Bot className="h-4 w-4" />
                    </div>
                  </Avatar>
                  <div className="flex max-w-[88%] flex-col gap-1 sm:max-w-[80%]">
                    <div className="rounded-2xl bg-muted px-4 py-3">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">
                          Thinking
                        </span>
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      </div>
                    </div>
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
        inputRef={inputRef}
      />
    </div>
  );
}

function ChatHeader() {
  return (
    <div className="border-b px-4 py-4 sm:px-6">
      <div className="flex items-center gap-3">
        <div className="rounded-full bg-primary/10 p-2 text-primary">
          <Bot className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h2 className="font-semibold tracking-tight">Project Assistant</h2>
          <p className="text-xs text-muted-foreground">
            Ask anything about your dataset
          </p>
        </div>
      </div>
    </div>
  );
}
