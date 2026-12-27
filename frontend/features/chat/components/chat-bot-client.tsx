"use client";

import { ArrowUpIcon, Bot, Plus, User } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/shadcn-ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/shadcn-ui/input-group";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { Separator } from "@/components/shadcn-ui/separator";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import { authenticatedJsonFetch } from "@/lib/api";
import { handleApiError } from "@/lib/errors";

type BackendMessage = {
  message_id: string;
  session_id: string;
  role: "USER" | "ASSISTANT" | "user" | "assistant";
  content: string;
  created_at: string;
};

type ChatMessage = {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
};

type ChatSession = {
  session_id: string;
  project_id: string;
};

type ChatResponse = {
  session_id: string;
  messages: BackendMessage[];
};

function normalizeRole(role?: BackendMessage["role"]): ChatMessage["role"] {
  return (role ?? "").toLowerCase() === "user" ? "user" : "assistant";
}

function mapMessage(message: BackendMessage): ChatMessage {
  return {
    id: message.message_id,
    sessionId: message.session_id,
    role: normalizeRole(message.role),
    content: message.content,
  };
}

export default function ChatBotClient({ chatId }: { chatId?: string }) {
  const params = useParams();
  const [isPending, setIsPending] = useState(false);
  const [isResolving, setIsResolving] = useState(true);
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const resolvedChatId = chatId || (params.id as string);

  useEffect(() => {
    async function resolveChatContext() {
      setIsResolving(true);

      try {
        const session = await authenticatedJsonFetch<ChatSession>(
          `/chat/session/${resolvedChatId}`,
        );
        setProjectId(session.project_id);
        setSessionId(session.session_id);

        const page = await authenticatedJsonFetch<{ items: BackendMessage[] }>(
          `/chat/messages?session_id=${session.session_id}`,
        );
        setMessages(page.items.reverse().map(mapMessage));
        return;
      } catch {
        setProjectId(resolvedChatId);
        setSessionId(null);
        setMessages([]);
      } finally {
        setIsResolving(false);
      }
    }

    resolveChatContext();
  }, [resolvedChatId]);

  useEffect(() => {
    if (messages.length > 0 || isPending) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isPending]);

  const handleSendMessage = async () => {
    if (!inputValue.trim() || isPending || !projectId) return;

    const content = inputValue.trim();
    const optimisticUserMessage: ChatMessage = {
      id: `temp-user-${Date.now()}`,
      sessionId: sessionId || "pending",
      role: "user",
      content,
    };

    setMessages((prev) => [...prev, optimisticUserMessage]);
    setInputValue("");
    setIsPending(true);

    try {
      const result = await authenticatedJsonFetch<ChatResponse>(
        "/chat/message",
        {
          method: "POST",
          body: JSON.stringify({
            project_id: projectId,
            content,
            ...(sessionId ? { session_id: sessionId } : {}),
          }),
        },
      );

      setSessionId(result.session_id);
      setMessages((prev) =>
        prev
          .filter((message) => message.id !== optimisticUserMessage.id)
          .concat(result.messages.map(mapMessage)),
      );
    } catch (error) {
      handleApiError(error, "Failed to send message");
      setMessages((prev) =>
        prev.filter((message) => message.id !== optimisticUserMessage.id),
      );
      setInputValue(content);
    } finally {
      setIsPending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="mx-auto flex w-full flex-1 min-h-0 flex-col px-3 py-4 sm:px-4 sm:py-6">
        <ScrollArea className="flex-1 min-h-0">
          {!isResolving && messages.length === 0 && (
            <div className="flex h-full min-h-75 items-center justify-center px-4 text-center">
              <div className="max-w-md space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                  <Bot className="h-6 w-6 text-primary" />
                </div>
                <h3 className="text-lg font-medium">Start a conversation</h3>
                <p className="text-sm text-muted-foreground">
                  Ask questions about your data and get an LLM response from the
                  project assistant
                </p>
              </div>
            </div>
          )}
          <div className="space-y-6 pb-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 sm:gap-4 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    msg.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted"
                  }`}
                >
                  {msg.role === "user" ? (
                    <User className="h-4 w-4" />
                  ) : (
                    <Bot className="h-4 w-4" />
                  )}
                </div>

                <div
                  className={`flex min-w-0 max-w-[88%] flex-col gap-2 sm:max-w-[80%] ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`w-full rounded-2xl px-4 py-3 wrap-break-word ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "prose prose-sm max-w-none bg-muted dark:prose-invert"
                    }`}
                  >
                    {msg.role === "user" ? (
                      msg.content
                    ) : (
                      <MarkdownContent content={msg.content} />
                    )}
                  </div>
                </div>
              </div>
            ))}

            {(isPending || isResolving) && (
              <div className="flex gap-3 sm:gap-4">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="flex max-w-[88%] flex-col gap-2 sm:max-w-[80%]">
                  <div className="rounded-2xl bg-muted px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="flex space-x-1">
                        <div className="h-2 w-2 animate-bounce rounded-full bg-current"></div>
                        <div
                          className="h-2 w-2 animate-bounce rounded-full bg-current"
                          style={{ animationDelay: "0.1s" }}
                        ></div>
                        <div
                          className="h-2 w-2 animate-bounce rounded-full bg-current"
                          style={{ animationDelay: "0.2s" }}
                        ></div>
                      </div>
                      <span className="text-sm">
                        {isResolving
                          ? "Loading chat..."
                          : "Generating response..."}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>
      </div>

      <div className="shrink-0 border-t bg-background/95 p-3 backdrop-blur sm:p-4">
        <div className="mx-auto max-w-4xl">
          <InputGroup className="h-auto min-h-10 shadow-sm">
            <InputGroupTextarea
              placeholder="Ask a question about your data..."
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isPending || isResolving}
            />

            <InputGroupAddon align="block-end">
              <InputGroupButton
                variant="outline"
                className="rounded-full"
                size="icon-xs"
                disabled
              >
                <Plus />
              </InputGroupButton>

              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <InputGroupButton variant="ghost" disabled>
                      {process.env.NEXT_PUBLIC_LLM_LABEL || "Gemini"}
                    </InputGroupButton>
                  }
                />
                <DropdownMenuContent side="top" align="start">
                  <DropdownMenuItem>
                    {process.env.NEXT_PUBLIC_LLM_LABEL || "Gemini"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <InputGroupText className="ml-auto hidden sm:inline-flex">
                Live
              </InputGroupText>
              <Separator
                orientation="vertical"
                className="hidden h-4 sm:block"
              />
              <InputGroupButton
                variant="default"
                className="rounded-full"
                size="icon-xs"
                disabled={
                  isPending || isResolving || !inputValue.trim() || !projectId
                }
                onClick={handleSendMessage}
              >
                <ArrowUpIcon />
                <span className="sr-only">Send</span>
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </div>
      </div>
    </div>
  );
}
