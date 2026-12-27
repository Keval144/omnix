"use client";

import { Bot, MessageSquare, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/common/loading-spinner";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/shadcn-ui/avatar";
import { Button } from "@/components/shadcn-ui/button";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import { authClient } from "@/lib/auth/client";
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

export function ChatMessage({ message }: { message: Message }) {
  const isUser = message.role === "user";
  const { data: session } = authClient.useSession();
  const userImage = session?.user?.image ?? undefined;
  const userLabel = session?.user?.name || session?.user?.email || "";
  const userInitial = userLabel ? userLabel.charAt(0).toUpperCase() : "U";

  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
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
              ? "bg-primary text-primary-foreground"
              : "bg-muted text-foreground prose prose-sm max-w-none dark:prose-invert"
          }`}
        >
          {isUser ? (
            message.content
          ) : (
            <MarkdownContent content={message.content} />
          )}
        </div>
        <span className="text-[10px] text-muted-foreground">
          {message.created_at
            ? new Date(message.created_at).toLocaleTimeString()
            : "Now"}
        </span>
      </div>
    </div>
  );
}
