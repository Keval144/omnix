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
  createContext,
  isValidElement,
  memo,
  type ReactNode,
  useContext,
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
  const readableFormula = useMemo(
    () => formatLatexExpression(formula),
    [formula],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(readableFormula);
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
        {readableFormula}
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
  const hideHeader = useContext(HideCodeHeaderContext);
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

  if (hideHeader) {
    return (
      <div className="w-full overflow-hidden">
        <pre className="m-0 overflow-x-auto bg-transparent p-0 font-mono text-[12.5px] leading-relaxed text-foreground">
          <code className={className}>{children}</code>
        </pre>
      </div>
    );
  }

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

const LATEX_SYMBOL_MAP: Array<[RegExp, string]> = [
  [/\\left\b|\\right\b/g, ""],
  [/\\(?:,|;|!)/g, " "],
  [/\\q?quad\b/g, "  "],
  [/\\%/g, "%"],
  [/\\times\b/g, "×"],
  [/\\cdot\b/g, "·"],
  [/\\div\b/g, "÷"],
  [/\\pm\b/g, "±"],
  [/\\mp\b/g, "∓"],
  [/\\leq?\b/g, "≤"],
  [/\\geq?\b/g, "≥"],
  [/\\neq?\b/g, "≠"],
  [/\\approx\b/g, "≈"],
  [/\\equiv\b/g, "≡"],
  [/\\sim\b/g, "∼"],
  [/\\infty\b/g, "∞"],
  [/\\sum\b/g, "∑"],
  [/\\prod\b/g, "∏"],
  [/\\int\b/g, "∫"],
  [/\\partial\b/g, "∂"],
  [/\\nabla\b/g, "∇"],
  [/\\in\b/g, "∈"],
  [/\\notin\b/g, "∉"],
  [/\\subset\b/g, "⊂"],
  [/\\cup\b/g, "∪"],
  [/\\cap\b/g, "∩"],
  [/\\Rightarrow\b/g, "⇒"],
  [/\\leftrightarrow\b/g, "↔"],
  [/\\(?:to|rightarrow)\b/g, "→"],
  [/\\leftarrow\b/g, "←"],
  [/\\alpha\b/g, "α"],
  [/\\beta\b/g, "β"],
  [/\\gamma\b/g, "γ"],
  [/\\delta\b/g, "δ"],
  [/\\(?:var)?epsilon\b/g, "ε"],
  [/\\theta\b/g, "θ"],
  [/\\lambda\b/g, "λ"],
  [/\\mu\b/g, "μ"],
  [/\\sigma\b/g, "σ"],
  [/\\Sigma\b/g, "Σ"],
  [/\\pi\b/g, "π"],
  [/\\(?:var)?phi\b/g, "φ"],
  [/\\omega\b/g, "ω"],
  [/\\bar\{([^{}]+)\}/g, "$1̄"],
  [/\\hat\{([^{}]+)\}/g, "$1̂"],
  [/\\log\b/g, "log"],
  [/\\ln\b/g, "ln"],
  [/\\exp\b/g, "exp"],
  [/\\max\b/g, "max"],
  [/\\min\b/g, "min"],
];

const INLINE_MATH_SIGNAL_RE = /\\[a-zA-Z]+|[=^_×÷±≤≥≠≈<>]/;

/** Convert raw LaTeX expressions into clean, human-readable Unicode math. */
function formatLatexExpression(raw: string): string {
  let out = raw.trim();

  // Unwrap \text{...}, \mathrm{...}, \mathbf{...}, etc.
  for (let i = 0; i < 3; i++) {
    const next = out.replace(
      /\\(?:text|mathrm|mathbf|mathit|operatorname|mathcal|mathbb)\{([^{}]*)\}/g,
      "$1",
    );
    if (next === out) break;
    out = next;
  }

  // Convert \frac{a}{b} -> (a) / (b) (supports simple nesting).
  for (let i = 0; i < 3; i++) {
    const next = out.replace(
      /\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g,
      "($1) / ($2)",
    );
    if (next === out) break;
    out = next;
  }

  // Convert \sqrt{x} -> √(x).
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");

  for (const [pattern, replacement] of LATEX_SYMBOL_MAP) {
    out = out.replace(pattern, replacement);
  }

  // Clean common superscripts & braced exponents/subscripts.
  out = out
    .replace(/\^\{2\}|\^2\b/g, "²")
    .replace(/\^\{3\}|\^3\b/g, "³")
    .replace(/\^\{n\}|\^n\b/g, "ⁿ")
    .replace(/\^\{([^{}]+)\}/g, "^($1)")
    .replace(/_\{([^{}]+)\}/g, "_$1")
    .replace(/\{([^{}]+)\}/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  return out;
}

/**
 * Promote standalone $$...$$ blocks into ```math cards and convert inline $...$
 * LaTeX into readable Unicode math without touching code blocks or currency values.
 */
function normalizeMathBlocks(content: string): string {
  // Split around fenced code blocks and inline code spans so code is never altered.
  const segments = content.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((segment) => {
      if (segment.startsWith("```") || segment.startsWith("`")) {
        return segment;
      }
      const withDisplayMath = segment.replace(
        /\$\$\s*\n?([\s\S]*?)\n?\s*\$\$/g,
        (_, expr: string) => `\n\`\`\`math\n${expr.trim()}\n\`\`\`\n`,
      );
      const withParenDisplay = withDisplayMath.replace(
        /\\\[\s*\n?([\s\S]*?)\n?\s*\\\]/g,
        (_, expr: string) => `\n\`\`\`math\n${expr.trim()}\n\`\`\`\n`,
      );
      const withParenInline = withParenDisplay.replace(
        /\\\(([^\n]+?)\\\)/g,
        (_, expr: string) => formatLatexExpression(expr),
      );
      return withParenInline.replace(
        /(^|[^$\\])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g,
        (full, prefix: string, expr: string) => {
          if (!INLINE_MATH_SIGNAL_RE.test(expr)) {
            return full;
          }
          return `${prefix}${formatLatexExpression(expr)}`;
        },
      );
    })
    .join("");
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
const HideCodeHeaderContext = createContext(false);

export function MarkdownContent({
  content,
  isStreaming = false,
  hideCodeHeader = false,
}: {
  content: string;
  isStreaming?: boolean;
  hideCodeHeader?: boolean;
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
    <HideCodeHeaderContext.Provider value={hideCodeHeader}>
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
          <MemoMarkdownBlock
            content={normalized}
            rehypePlugins={activePlugins}
          />
        )}
      </div>
    </HideCodeHeaderContext.Provider>
  );
}
