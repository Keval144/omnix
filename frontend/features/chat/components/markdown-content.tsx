"use client";

import {
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  Sigma,
  WrapText,
  XCircle,
} from "lucide-react";
import {
  type ComponentProps,
  isValidElement,
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type RehypePlugins = NonNullable<
  ComponentProps<typeof ReactMarkdown>["rehypePlugins"]
>;

let cachedHighlightPlugin: RehypePlugins | null = null;
let highlightPluginPromise: Promise<RehypePlugins> | null = null;

function loadHighlightPlugin(): Promise<RehypePlugins> {
  if (cachedHighlightPlugin) return Promise.resolve(cachedHighlightPlugin);
  if (!highlightPluginPromise) {
    highlightPluginPromise = import("rehype-highlight")
      .then((mod) => {
        cachedHighlightPlugin = [mod.default] as RehypePlugins;
        return cachedHighlightPlugin;
      })
      .catch(() => {
        highlightPluginPromise = null;
        return [] as RehypePlugins;
      });
  }
  return highlightPluginPromise;
}

const FENCED_CODE_RE = /```[\w-]+/;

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

type QuizPayload = {
  question: string;
  options: string[];
  answerIndex?: number;
  answer?: number | string;
  explanation?: string;
};

function parseQuizPayload(raw: string): QuizPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<QuizPayload>;
    if (
      typeof parsed.question === "string" &&
      Array.isArray(parsed.options) &&
      parsed.options.length >= 2 &&
      parsed.options.every((o) => typeof o === "string")
    ) {
      return {
        question: parsed.question,
        options: parsed.options,
        answerIndex:
          typeof parsed.answerIndex === "number"
            ? parsed.answerIndex
            : typeof parsed.answer === "number"
              ? parsed.answer
              : undefined,
        answer: parsed.answer,
        explanation:
          typeof parsed.explanation === "string"
            ? parsed.explanation
            : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function QuizBlock({ quiz }: { quiz: QuizPayload }) {
  const [selected, setSelected] = useState<number | null>(null);
  const correctIdx =
    typeof quiz.answerIndex === "number"
      ? quiz.answerIndex
      : typeof quiz.answer === "string"
        ? quiz.options.findIndex(
            (opt) =>
              opt.trim().toLowerCase() ===
              quiz.answer?.toString().trim().toLowerCase(),
          )
        : -1;

  return (
    <div className="my-3.5 rounded-xl border border-primary/30 bg-primary/5 p-4 shadow-2xs">
      <div className="mb-2.5 flex items-start gap-2">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-sm font-semibold leading-snug text-foreground">
          {quiz.question}
        </p>
      </div>
      <div className="space-y-1.5">
        {quiz.options.map((option, idx) => {
          const isPicked = selected === idx;
          const isCorrect = correctIdx >= 0 && idx === correctIdx;
          const reveal = selected !== null;
          let stateCls =
            "border-border/80 bg-background hover:border-primary/50 hover:bg-primary/5";
          if (reveal && isCorrect) {
            stateCls =
              "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
          } else if (reveal && isPicked && !isCorrect) {
            stateCls =
              "border-destructive/60 bg-destructive/10 text-destructive";
          }
          return (
            <button
              key={option}
              type="button"
              disabled={reveal}
              onClick={() => {
                if (!reveal) setSelected(idx);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                reveal ? "cursor-default" : "cursor-pointer"
              } ${stateCls}`}
            >
              <span className="flex items-center gap-2">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border bg-muted/60 font-mono text-[10px]">
                  {String.fromCharCode(65 + idx)}
                </span>
                <span>{option}</span>
              </span>
              {reveal && isCorrect && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              )}
              {reveal && isPicked && !isCorrect && (
                <XCircle className="h-4 w-4 shrink-0 text-destructive" />
              )}
            </button>
          );
        })}
      </div>
      {selected !== null && quiz.explanation && (
        <p className="mt-3 rounded-lg border border-border/70 bg-background px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">Why: </span>
          {quiz.explanation}
        </p>
      )}
    </div>
  );
}

function FormulaBlock({ formula }: { formula: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formula);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-xl border border-primary/25 bg-card shadow-2xs">
      <div className="flex items-center justify-between border-b border-border/70 bg-primary/5 px-3 py-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-primary uppercase">
          <Sigma className="h-3.5 w-3.5" />
          Formula
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? "Copied formula" : "Copy formula"}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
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
      </div>
      <div className="overflow-x-auto px-4 py-3 text-center font-mono text-[14px] font-medium tracking-wide text-foreground">
        {formula}
      </div>
    </div>
  );
}

function CodeBlock({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const langMatch = /language-([^\s]+)/.exec(className || "");
  const language = langMatch?.[1] || "code";
  const rawText = extractTextFromNode(children).replace(/\n$/, "");

  if (language.toLowerCase() === "quiz") {
    const quiz = parseQuizPayload(rawText);
    if (quiz) return <QuizBlock quiz={quiz} />;
  }

  if (language.toLowerCase() === "math" || language.toLowerCase() === "latex") {
    return <FormulaBlock formula={rawText} />;
  }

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
    <div className="my-3.5 w-full overflow-hidden rounded-xl border border-border/80 bg-muted/40">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/60 px-3 py-1.5 text-[11px]">
        <span className="font-mono font-medium tracking-wide text-muted-foreground uppercase">
          {language}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setWrapped((prev) => !prev)}
            aria-pressed={wrapped}
            aria-label={wrapped ? "Disable word wrap" : "Enable word wrap"}
            title={wrapped ? "Disable word wrap" : "Enable word wrap"}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
              wrapped
                ? "bg-primary/15 text-primary"
                : "text-muted-foreground hover:bg-background hover:text-foreground"
            }`}
          >
            <WrapText className="h-3 w-3" />
            Wrap
          </button>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? "Copied code" : "Copy code"}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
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
        </div>
      </div>
      <pre
        className={`m-0 px-4 py-3 font-mono text-[13px] leading-6 text-foreground ${
          wrapped
            ? "overflow-x-hidden whitespace-pre-wrap break-words"
            : "overflow-x-auto whitespace-pre"
        }`}
      >
        <code className={className ? `hljs ${className}` : "hljs"}>
          {typeof children === "string"
            ? children.replace(/\n$/, "")
            : children}
        </code>
      </pre>
    </div>
  );
}

/** Promote standalone $$...$$ blocks into fenced ```math blocks for clean display cards. */
function normalizeMathBlocks(content: string): string {
  return content.replace(
    /\$\$\s*\n?([\s\S]*?)\n?\s*\$\$/g,
    (_, expr: string) => {
      return `\n\`\`\`math\n${expr.trim()}\n\`\`\`\n`;
    },
  );
}

/**
 * Split normalized markdown into top-level blocks while keeping fenced code blocks intact
 * so completed blocks stay memoized during SSE streaming.
 */
function splitMarkdownBlocks(markdown: string): string[] {
  const lines = markdown.split("\n");
  const blocks: string[] = [];
  let buffer: string[] = [];
  let inFence = false;
  let fenceChar = "";

  const flush = () => {
    const chunk = buffer.join("\n").trim();
    if (chunk) blocks.push(chunk);
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trimStart();
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar && trimmed.length >= 3) {
        inFence = false;
        fenceChar = "";
      }
      buffer.push(line);
      continue;
    }

    if (!inFence && trimmed === "") {
      flush();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return blocks;
}

const MARKDOWN_COMPONENTS: NonNullable<
  ComponentProps<typeof ReactMarkdown>["components"]
> = {
  pre({ children }) {
    return <>{children}</>;
  },
  h1({ children }) {
    return (
      <h1 className="mt-5 mb-2 text-lg font-semibold tracking-tight text-foreground">
        {children}
      </h1>
    );
  },
  h2({ children }) {
    return (
      <h2 className="mt-5 mb-2 text-[16px] font-semibold tracking-tight text-foreground">
        {children}
      </h2>
    );
  },
  h3({ children }) {
    return (
      <h3 className="mt-4 mb-1.5 text-[15px] font-semibold text-foreground">
        {children}
      </h3>
    );
  },
  p({ children }) {
    return <p className="leading-7 text-foreground/95">{children}</p>;
  },
  ul({ children }) {
    return (
      <ul className="my-2 ml-5 list-disc space-y-1.5 marker:text-primary/70">
        {children}
      </ul>
    );
  },
  ol({ children }) {
    return (
      <ol className="my-2 ml-5 list-decimal space-y-1.5 marker:font-medium marker:text-muted-foreground">
        {children}
      </ol>
    );
  },
  li({ children }) {
    return <li className="pl-1 leading-7">{children}</li>;
  },
  blockquote({ children }) {
    return (
      <blockquote className="my-3 border-l-2 border-primary/50 bg-primary/5 py-1.5 pr-3 pl-4 text-muted-foreground italic">
        {children}
      </blockquote>
    );
  },
  a({ href, children }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-primary underline decoration-primary/40 underline-offset-2 transition-colors hover:decoration-primary"
      >
        {children}
      </a>
    );
  },
  hr() {
    return <hr className="my-4 border-border/70" />;
  },
  table({ children }) {
    return (
      <div className="my-3.5 w-full overflow-x-auto rounded-xl border border-border/80 bg-card">
        <table className="w-full border-collapse text-left text-xs">
          {children}
        </table>
      </div>
    );
  },
  thead({ children }) {
    return (
      <thead className="border-b border-border/80 bg-muted/60 text-[11px] font-semibold text-muted-foreground uppercase">
        {children}
      </thead>
    );
  },
  tbody({ children }) {
    return <tbody className="divide-y divide-border/60">{children}</tbody>;
  },
  th({ children }) {
    return <th className="px-3 py-2 whitespace-nowrap">{children}</th>;
  },
  td({ children }) {
    return <td className="px-3 py-2 align-top">{children}</td>;
  },
  code({ className, children, ...props }) {
    const isBlock = Boolean(
      className && /\b(language-|hljs)\b/.test(className),
    );
    if (!isBlock) {
      return (
        <code
          className="rounded-md border border-border/60 bg-muted/75 px-1.5 py-0.5 font-mono text-[0.84em] font-medium text-foreground"
          {...props}
        >
          {children}
        </code>
      );
    }

    return <CodeBlock className={className}>{children}</CodeBlock>;
  },
};

const MemoMarkdownBlock = memo(function MemoMarkdownBlock({
  content,
  rehypePlugins,
}: {
  content: string;
  rehypePlugins: RehypePlugins;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={rehypePlugins}
      components={MARKDOWN_COMPONENTS}
    >
      {content}
    </ReactMarkdown>
  );
});

const EMPTY_PLUGINS: RehypePlugins = [];

export function MarkdownContent({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  const normalized = useMemo(() => normalizeMathBlocks(content), [content]);
  const blocks = useMemo(() => splitMarkdownBlocks(normalized), [normalized]);
  const needsHighlight = !isStreaming && FENCED_CODE_RE.test(normalized);
  const [rehypePlugins, setRehypePlugins] = useState<RehypePlugins>(() =>
    needsHighlight && cachedHighlightPlugin
      ? cachedHighlightPlugin
      : EMPTY_PLUGINS,
  );

  useEffect(() => {
    if (!needsHighlight) {
      setRehypePlugins(EMPTY_PLUGINS);
      return;
    }
    if (cachedHighlightPlugin) {
      setRehypePlugins(cachedHighlightPlugin);
      return;
    }
    let cancelled = false;
    void loadHighlightPlugin().then((plugins) => {
      if (!cancelled) setRehypePlugins(plugins);
    });
    return () => {
      cancelled = true;
    };
  }, [needsHighlight]);

  const activePlugins = isStreaming ? EMPTY_PLUGINS : rehypePlugins;

  return (
    <div className="space-y-3 text-[14.5px] leading-7 text-foreground [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      {blocks.length > 1 ? (
        blocks.map((block, idx) => (
          <MemoMarkdownBlock
            // Completed leading blocks keep stable text keys so streaming only re-parses the tail.
            key={
              idx < blocks.length - 1
                ? `b-${idx}-${block.slice(0, 32)}`
                : `tail-${idx}`
            }
            content={block}
            rehypePlugins={activePlugins}
          />
        ))
      ) : (
        <MemoMarkdownBlock content={normalized} rehypePlugins={activePlugins} />
      )}
    </div>
  );
}
