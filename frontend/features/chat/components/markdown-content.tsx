"use client";

import { Check, Copy } from "lucide-react";
import { isValidElement, type ReactNode, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";

/** Recursively extract plain text from ReactNode (handles rehype-highlight spans). */
function extractTextFromNode(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromNode).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextFromNode(node.props.children);
  }
  return "";
}

function CodeBlock({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const langMatch = /language-([^\s]+)/.exec(className || "");
  const language = langMatch?.[1] || "text";
  const rawText = extractTextFromNode(children).replace(/\n$/, "");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="relative my-3 w-full rounded-lg border bg-muted/40 p-4 font-mono text-sm text-foreground/90">
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? "Copied code" : "Copy code"}
        className="absolute right-2 top-2 inline-flex cursor-pointer items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs text-foreground/70 transition-colors hover:bg-muted-foreground/10"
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
      {language && language !== "text" && (
        <div className="absolute left-2 top-2 text-xs uppercase text-foreground/50">
          {language}
        </div>
      )}
      <pre
        className={`overflow-x-auto whitespace-pre-wrap wrap-break-word ${
          language && language !== "text" ? "pt-6" : ""
        }`}
      >
        <code className={className}>
          {typeof children === "string"
            ? children.replace(/\n$/, "")
            : children}
        </code>
      </pre>
    </div>
  );
}

export function MarkdownContent({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={isStreaming ? [] : [rehypeHighlight]}
      components={{
        pre({ children }) {
          return <>{children}</>;
        },
        code({ className, children, ...props }) {
          const isBlock = Boolean(
            className && /\b(language-|hljs)\b/.test(className),
          );
          if (!isBlock) {
            return (
              <code
                className="rounded bg-muted px-1 py-0.5 font-mono text-sm"
                {...props}
              >
                {children}
              </code>
            );
          }

          return <CodeBlock className={className}>{children}</CodeBlock>;
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
