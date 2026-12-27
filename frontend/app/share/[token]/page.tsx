"use client";

import { Check, Copy, Database, FileCode2, Lock } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { Logo } from "@/components/common/logo";
import { Button } from "@/components/shadcn-ui/button";
import { MarkdownContent } from "@/features/chat/components/markdown-content";
import {
  getSharedNotebook,
  type NotebookCell,
  type SharedNotebookResponse,
} from "@/lib/api";

function cellSourceToString(source: NotebookCell["source"]): string {
  return Array.isArray(source) ? source.join("") : source || "";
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
      <div className="px-3 py-2 text-xs [&_pre]:my-0 [&_div.relative]:my-0 [&_div.relative]:border-0 [&_div.relative]:bg-transparent [&_div.relative]:p-0 [&_button]:hidden [&_div.absolute.left-2]:hidden [&_pre.pt-6]:pt-0">
        <MarkdownContent content={`\`\`\`python\n${code}\n\`\`\``} />
      </div>
    </div>
  );
}

export default function SharedNotebookPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;
  const [notebook, setNotebook] = useState<SharedNotebookResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setIsLoading(true);
    getSharedNotebook(token)
      .then((data) => {
        if (!cancelled) {
          setNotebook(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Shared notebook not found or link has been revoked.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingSpinner text="Loading shared notebook..." />
      </div>
    );
  }

  if (error || !notebook) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="rounded-full bg-muted p-4">
          <Lock className="h-6 w-6 text-muted-foreground" />
        </div>
        <h1 className="text-xl font-semibold">Notebook unavailable</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          {error || "This share link may have been revoked or expired."}
        </p>
        <Button render={<Link href="/" />} nativeButton={false} size="sm">
          Back to Omnix
        </Button>
      </div>
    );
  }

  const cells = notebook.content?.cells || [];
  let codeIndex = 0;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Link href="/" className="shrink-0">
              <Logo />
            </Link>
            <span className="hidden h-4 w-px bg-border sm:inline-block" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {notebook.project_name || notebook.project_slug}
              </p>
              <p className="truncate text-[11px] text-muted-foreground font-mono">
                notebook_v{notebook.version}.ipynb · Read-only share
              </p>
            </div>
          </div>
          <Button
            render={<Link href="/sign-up" />}
            nativeButton={false}
            size="sm"
            className="shrink-0"
          >
            Try Omnix free
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {notebook.dataset_summary && (
          <section className="rounded-xl border bg-muted/20 p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <Database className="h-4 w-4 text-primary" />
              <span>Dataset Summary</span>
              {notebook.dataset_file_name && (
                <span className="rounded bg-background px-2 py-0.5 font-mono text-xs text-muted-foreground border">
                  {notebook.dataset_file_name}
                </span>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="rounded-lg border bg-background p-2.5">
                <p className="text-muted-foreground">Rows</p>
                <p className="mt-0.5 font-mono text-sm font-semibold">
                  {notebook.dataset_summary.rows?.toLocaleString() ?? "—"}
                </p>
              </div>
              <div className="rounded-lg border bg-background p-2.5">
                <p className="text-muted-foreground">Columns</p>
                <p className="mt-0.5 font-mono text-sm font-semibold">
                  {notebook.dataset_summary.columns ?? "—"}
                </p>
              </div>
              <div className="rounded-lg border bg-background p-2.5">
                <p className="text-muted-foreground">Problem Type</p>
                <p className="mt-0.5 text-sm font-semibold capitalize">
                  {(
                    notebook.notebook_metadata?.problem_type ||
                    notebook.dataset_summary.problem_type ||
                    "ML"
                  ).replace(/_/g, " ")}
                </p>
              </div>
              <div className="rounded-lg border bg-background p-2.5">
                <p className="text-muted-foreground">Target</p>
                <p className="mt-0.5 truncate font-mono text-sm font-semibold">
                  {notebook.notebook_metadata?.target_column || "Auto"}
                </p>
              </div>
            </div>
          </section>
        )}

        <section className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <FileCode2 className="h-4 w-4" />
            <span>{cells.length} notebook cells</span>
          </div>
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
        </section>
      </main>
    </div>
  );
}
