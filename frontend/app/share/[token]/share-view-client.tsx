"use client";

import {
  BarChart3,
  Bot,
  Check,
  Columns2,
  Copy,
  FileCode2,
  History,
  Lock,
  MessageSquare,
  User,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { Logo } from "@/components/common/logo";
import { ThemeSwitch } from "@/components/common/theme-switch";
import { Button } from "@/components/shadcn-ui/button";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import {
  ApiClientError,
  getSharedProject,
  type NotebookCell,
  type SharedProjectResponse,
} from "@/lib/api";

const EdaView = dynamic(
  () =>
    import("@/features/chat/components/eda-view").then((mod) => mod.EdaView),
  {
    loading: () => (
      <div className="flex h-full min-h-48 items-center justify-center">
        <LoadingSpinner size="md" />
      </div>
    ),
  },
);

function cellSourceToString(source: NotebookCell["source"]): string {
  if (Array.isArray(source)) {
    return source
      .map((part) => (typeof part === "string" ? part : ""))
      .join("");
  }
  return typeof source === "string" ? source : "";
}

function SharedCodeCell({ code, index }: { code: string; index: number }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border bg-muted/30">
      <div className="flex items-center justify-between border-b bg-muted/50 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="font-mono">In [{index}] · python</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-background hover:text-foreground"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-500" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy cell
            </>
          )}
        </button>
      </div>
      <div className="px-3 py-2 text-xs">
        <MarkdownContent
          hideCodeHeader
          content={`\`\`\`python\n${code}\n\`\`\``}
        />
      </div>
    </div>
  );
}

export function ShareViewClient({
  initialData = null,
}: {
  initialData?: SharedProjectResponse | null;
} = {}) {
  const params = useParams<{ token: string }>();
  const searchParams = useSearchParams();
  const token = params?.token;
  const initialTab = searchParams?.get("tab") === "eda" ? "eda" : "notebook";
  const [data, setData] = useState<SharedProjectResponse | null>(initialData);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(!initialData);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(
    initialData?.notebooks[0]?.version ?? null,
  );
  const [activeTab, setActiveTab] = useState<"notebook" | "eda" | "chat">(
    initialTab,
  );
  const [splitView, setSplitView] = useState(initialTab !== "eda");
  const [splitRatio, setSplitRatio] = useState(38);
  const [versionRailWidth, setVersionRailWidth] = useState(196);

  const isDraggingSplitRef = useRef(false);
  const isDraggingRailRef = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const nbContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!token || initialData) return;
    let cancelled = false;
    setIsLoading(true);
    getSharedProject(token)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setSelectedVersion(res.notebooks[0]?.version ?? null);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setError(
            err instanceof Error
              ? err.message
              : "This shared workspace is private or the link has been revoked.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, initialData]);

  // Health check on tab visibility change + 60s interval (avoids 12 req/min polling storm).
  useEffect(() => {
    if (!token || !data || error) return;
    let cancelled = false;

    const checkAccess = async () => {
      if (document.hidden || cancelled) return;
      try {
        await getSharedProject(token);
      } catch (err) {
        if (cancelled) return;
        const isRevoked =
          err instanceof ApiClientError &&
          (err.status === 404 || err.status === 403 || err.status === 410);
        if (isRevoked) {
          setData(null);
          setError(
            "This shared workspace is no longer public. The owner has made it private.",
          );
        }
      }
    };

    const intervalId = window.setInterval(checkAccess, 60_000);
    document.addEventListener("visibilitychange", checkAccess);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", checkAccess);
    };
  }, [token, data, error]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (isDraggingSplitRef.current && bodyRef.current) {
        const rect = bodyRef.current.getBoundingClientRect();
        if (rect.width > 0) {
          const pct = ((e.clientX - rect.left) / rect.width) * 100;
          setSplitRatio(Math.min(68, Math.max(22, pct)));
        }
      }
      if (isDraggingRailRef.current && nbContainerRef.current) {
        const rect = nbContainerRef.current.getBoundingClientRect();
        const next = Math.round(
          Math.min(360, Math.max(140, e.clientX - rect.left)),
        );
        setVersionRailWidth(next);
      }
    };
    const handlePointerUp = () => {
      if (isDraggingSplitRef.current || isDraggingRailRef.current) {
        isDraggingSplitRef.current = false;
        isDraggingRailRef.current = false;
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
      }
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

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingSpinner text="Loading shared workspace..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="rounded-full bg-muted p-4">
          <Lock className="h-6 w-6 text-muted-foreground" />
        </div>
        <h1 className="text-xl font-semibold">Workspace is private</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          {error ||
            "This link is private, invalid, or has been revoked by its owner."}
        </p>
        <Button render={<Link href="/" />} nativeButton={false} size="sm">
          Back to Omnix
        </Button>
      </div>
    );
  }

  const activeNotebook =
    data.notebooks.find((nb) => nb.version === selectedVersion) ??
    data.notebooks[0] ??
    null;
  const cells = activeNotebook?.content?.cells || [];
  let codeIndex = 0;

  return (
    <div className="flex h-screen min-h-0 flex-col bg-background">
      <header className="shrink-0 border-b bg-background/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Link href="/" className="shrink-0">
              <Logo />
            </Link>
            <span className="hidden h-4 w-px bg-border sm:inline-block" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {data.project_name}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                Read-only share · notebooks &amp; chat only
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Shared view tabs"
              className="inline-flex items-center rounded-lg bg-muted p-0.5 text-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "chat"}
                onClick={() => setActiveTab("chat")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors lg:hidden ${
                  activeTab === "chat"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "notebook"}
                onClick={() => setActiveTab("notebook")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors lg:hidden ${
                  activeTab === "notebook"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Notebooks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "eda"}
                onClick={() => setActiveTab("eda")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  activeTab === "eda"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                EDA
              </button>
              <button
                type="button"
                onClick={() => setSplitView((prev) => !prev)}
                aria-pressed={splitView}
                className={`hidden cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors lg:inline-flex ${
                  splitView
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Split
              </button>
            </div>
            <ThemeSwitch variant="outline" className="h-8 w-8 shrink-0" />
            <Button
              render={<Link href="/sign-up" />}
              nativeButton={false}
              size="sm"
              className="hidden h-8 shrink-0 sm:inline-flex"
            >
              Try Omnix
            </Button>
          </div>
        </div>
      </header>

      <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Chat Column */}
        <section
          className={`flex min-h-0 min-w-0 flex-1 flex-col border-r ${
            activeTab === "eda"
              ? "hidden"
              : splitView
                ? activeTab === "chat"
                  ? "flex"
                  : "hidden lg:flex"
                : activeTab === "chat"
                  ? "flex"
                  : "hidden"
          }`}
          style={
            splitView && activeTab !== "eda"
              ? { flex: `0 0 ${splitRatio}%` }
              : undefined
          }
        >
          <div className="flex shrink-0 items-center gap-2 border-b bg-muted/20 px-4 py-2 text-xs font-semibold text-muted-foreground">
            <MessageSquare className="h-3.5 w-3.5" />
            Chat ({data.messages.length})
          </div>
          <ScrollArea className="min-h-0 flex-1">
            {data.messages.length === 0 ? (
              <div className="flex h-full min-h-48 items-center justify-center p-6 text-center text-xs text-muted-foreground">
                No chat messages in this shared workspace.
              </div>
            ) : (
              <div className="space-y-4 p-4">
                {data.messages.map((msg, idx) => {
                  const isUser = msg.role.toLowerCase() === "user";
                  return (
                    <div
                      key={`${msg.created_at}-${idx}`}
                      className={`flex gap-2.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
                    >
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                          isUser
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {isUser ? (
                          <User className="h-3.5 w-3.5" />
                        ) : (
                          <Bot className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div
                        className={`min-w-0 max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm wrap-break-word ${
                          isUser
                            ? "bg-primary text-primary-foreground"
                            : msg.status === "FAILED"
                              ? "border border-destructive/40 bg-destructive/10 text-foreground prose prose-sm max-w-none dark:prose-invert"
                              : "prose prose-sm max-w-none bg-muted/60 dark:prose-invert"
                        }`}
                      >
                        {isUser ? (
                          <p className="m-0 whitespace-pre-wrap">
                            {msg.content}
                          </p>
                        ) : msg.content.trim() ? (
                          <MarkdownContent content={msg.content} />
                        ) : (
                          <p className="m-0 text-xs italic text-muted-foreground">
                            No reply recorded for this message.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </section>

        {splitView && (
          <button
            type="button"
            aria-label="Resize split pane"
            title="Drag to resize chat and notebook panes"
            onPointerDown={(e) => {
              e.preventDefault();
              isDraggingSplitRef.current = true;
              document.body.style.userSelect = "none";
              document.body.style.cursor = "col-resize";
            }}
            onDoubleClick={() => setSplitRatio(40)}
            className="group relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-border/30 transition-colors hover:bg-primary/40 lg:flex"
          >
            <span className="h-10 w-0.5 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary" />
          </button>
        )}

        {/* Notebook Versions Column */}
        <section
          ref={nbContainerRef}
          className={`flex min-h-0 min-w-0 flex-1 flex-col md:flex-row ${
            splitView
              ? activeTab === "notebook"
                ? "flex"
                : activeTab === "eda"
                  ? "hidden"
                  : "hidden lg:flex"
              : activeTab === "notebook"
                ? "flex"
                : "hidden"
          }`}
        >
          {/* Resizable Version Rail */}
          <aside
            className="flex shrink-0 flex-col border-b bg-muted/20 md:w-[var(--shared-version-rail-width)] md:border-b-0"
            style={
              {
                "--shared-version-rail-width": `${versionRailWidth}px`,
              } as React.CSSProperties
            }
          >
            <div className="flex items-center gap-1.5 border-b px-3 py-2 text-xs font-semibold text-muted-foreground">
              <History className="h-3.5 w-3.5" />
              Versions ({data.notebooks.length})
            </div>
            <div className="flex gap-1.5 overflow-x-auto p-2 md:flex-col md:overflow-x-visible md:overflow-y-auto">
              {data.notebooks.map((nb) => {
                const isSelected = nb.version === activeNotebook?.version;
                return (
                  <button
                    key={nb.version}
                    type="button"
                    onClick={() => setSelectedVersion(nb.version)}
                    className={`flex shrink-0 cursor-pointer flex-col items-start rounded-md border px-2.5 py-2 text-left text-xs transition-colors md:w-full ${
                      isSelected
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-transparent bg-background hover:border-border hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-mono font-semibold">
                        v{nb.version}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(nb.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    {nb.target_column && (
                      <span className="mt-1 truncate text-[10px] text-muted-foreground">
                        target:{" "}
                        <span className="font-mono">{nb.target_column}</span>
                      </span>
                    )}
                    {nb.problem_type && (
                      <span className="mt-0.5 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">
                        {nb.problem_type.replace(/_/g, " ")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          <button
            type="button"
            aria-label="Resize versions column"
            title="Drag to resize versions column"
            onPointerDown={(e) => {
              e.preventDefault();
              isDraggingRailRef.current = true;
              document.body.style.userSelect = "none";
              document.body.style.cursor = "col-resize";
            }}
            onDoubleClick={() => setVersionRailWidth(196)}
            className="group relative hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-r bg-border/30 transition-colors hover:bg-primary/40 md:flex"
          >
            <span className="h-8 w-0.5 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary" />
          </button>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b px-4 py-2 text-xs text-muted-foreground">
              <span className="font-mono font-medium text-foreground">
                {activeNotebook
                  ? `notebook_v${activeNotebook.version}.ipynb`
                  : "No notebooks"}
              </span>
              <span>{cells.length} cells</span>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              {!activeNotebook ? (
                <div className="flex h-full min-h-48 items-center justify-center p-6 text-center text-xs text-muted-foreground">
                  No notebook versions have been generated yet.
                </div>
              ) : (
                <div className="space-y-4 p-4 sm:p-6">
                  {cells.map((cell) => {
                    const sourceText = cellSourceToString(cell.source);
                    const cellKey =
                      typeof (cell as { id?: string }).id === "string"
                        ? (cell as { id?: string }).id
                        : `${cell.cell_type}-${sourceText.slice(0, 64)}-${sourceText.length}`;
                    if (cell.cell_type === "markdown") {
                      return (
                        <div
                          key={cellKey}
                          className="prose prose-sm max-w-none wrap-break-word dark:prose-invert [&_table]:block [&_table]:overflow-x-auto"
                        >
                          <MarkdownContent content={sourceText} />
                        </div>
                      );
                    }
                    if (cell.cell_type === "code") {
                      codeIndex += 1;
                      return (
                        <SharedCodeCell
                          key={cellKey}
                          code={sourceText}
                          index={codeIndex}
                        />
                      );
                    }
                    return (
                      <pre
                        key={cellKey}
                        className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs"
                      >
                        {sourceText}
                      </pre>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>
        </section>

        {activeTab === "eda" && (
          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            <EdaView shareToken={token} />
          </section>
        )}
      </div>
    </div>
  );
}
