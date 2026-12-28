"use client";

import {
  ArrowUp,
  BookOpen,
  Clock,
  Code2,
  CornerDownLeft,
  FlaskConical,
  Hash,
  Pencil,
  Search,
  Sparkles,
  Square,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

type SlashCategory = "Explore" | "Clean" | "Model" | "Learn" | "Output";

type SlashCommand = {
  command: string;
  label: string;
  category: SlashCategory;
  description: string;
  prompt: string;
};

const CATEGORY_ICON: Record<SlashCategory, typeof Search> = {
  Explore: Search,
  Clean: Wrench,
  Model: FlaskConical,
  Learn: BookOpen,
  Output: Code2,
};

const CATEGORY_ORDER: SlashCategory[] = [
  "Explore",
  "Clean",
  "Model",
  "Learn",
  "Output",
];

const SLASH_COMMANDS: SlashCommand[] = [
  // Explore
  {
    command: "/eda",
    label: "Deep EDA",
    category: "Explore",
    description: "Summarize distributions, skew, missingness & anomalies",
    prompt:
      "Give me a deep exploratory analysis of this dataset: key distributions, anomalies, missingness patterns, and surprising findings.",
  },
  {
    command: "/outliers",
    label: "Outlier Hunt",
    category: "Explore",
    description: "Spot extreme values & decide whether to cap, drop, or keep",
    prompt:
      "Identify potential outliers in this dataset (IQR, z-score, and domain sanity checks). Explain which ones are likely errors vs. real signal and how to handle them.",
  },
  {
    command: "/corr",
    label: "Correlations",
    category: "Explore",
    description: "Find strongest relationships, collinearity & VIF risks",
    prompt:
      "Analyze feature correlations and multicollinearity risks in this dataset. Highlight redundant pairs, non-linear signals to check, and columns worth inspecting closely.",
  },
  {
    command: "/leakage",
    label: "Leakage Audit",
    category: "Explore",
    description: "Check for target leakage, proxy bias & split traps",
    prompt:
      "Audit this dataset for subtle target leakage, spurious correlations, proxy/selection bias, and train/test split traps.",
  },

  // Clean & Engineer
  {
    command: "/missing",
    label: "Missing Values",
    category: "Clean",
    description: "Column-by-column imputation plan + Python code",
    prompt:
      "Create a column-by-column strategy for handling missing values in this dataset (MCAR/MAR/MNAR considerations, imputation choice, and missingness indicator flags) with Python code.",
  },
  {
    command: "/encode",
    label: "Encoding Plan",
    category: "Clean",
    description: "Pick one-hot, ordinal, target, or frequency encoding",
    prompt:
      "Recommend the best encoding strategy for every categorical column in this dataset (one-hot, ordinal, target, or frequency encoding) considering cardinality and leakage.",
  },
  {
    command: "/features",
    label: "Feature Ideas",
    category: "Clean",
    description: "Brainstorm creative, high-signal engineered features",
    prompt:
      "Propose 5 creative, high-signal feature engineering ideas for this dataset, explain why each works, and give the Python snippet.",
  },
  {
    command: "/imbalance",
    label: "Class Balance",
    category: "Clean",
    description: "Handle skewed targets with weights, resampling & thresholds",
    prompt:
      "Check whether this problem has class imbalance or target skew. Recommend appropriate class weights, resampling (SMOTE/undersampling), threshold tuning, and metrics.",
  },

  // Modeling
  {
    command: "/baseline",
    label: "Baseline Model",
    category: "Model",
    description: "Fast, leak-free starter model & CV benchmark",
    prompt:
      "Give me a clean, leak-free baseline modeling script for this dataset using scikit-learn Pipelines with cross-validation so I can establish an honest benchmark.",
  },
  {
    command: "/compare",
    label: "Compare Models",
    category: "Model",
    description: "Compare linear, tree, boosting & other model families",
    prompt:
      "Compare the top 4 model families suited for this dataset (strengths, weaknesses, scaling/encoding needs, speed, and interpretability) and recommend the best order to try them.",
  },
  {
    command: "/tune",
    label: "Hyperparameters",
    category: "Model",
    description: "Focused tuning plan & Optuna/GridSearch space",
    prompt:
      "Design a high-impact hyperparameter tuning plan for this dataset: which parameters matter most, sensible search ranges, early stopping, and a ready-to-run Python snippet.",
  },
  {
    command: "/validate",
    label: "CV Strategy",
    category: "Model",
    description: "Pick Stratified, Group, or TimeSeries split correctly",
    prompt:
      "Recommend the safest cross-validation strategy for this dataset (e.g. StratifiedKFold, GroupKFold, TimeSeriesSplit) and explain what subtle bugs to avoid when splitting.",
  },
  {
    command: "/metrics",
    label: "Metric Guide",
    category: "Model",
    description: "Choose the right metric, trade-offs & failure cases",
    prompt:
      "Recommend the primary and secondary evaluation metrics for this problem, explain their business trade-offs, and show a concrete case where the wrong metric misleads.",
  },
  {
    command: "/errors",
    label: "Error Analysis",
    category: "Model",
    description: "Diagnose failure slices, residuals & hard examples",
    prompt:
      "Give me a systematic error analysis plan and Python snippet for inspecting the worst predictions, slice performance across subgroups, and turning errors into better features.",
  },

  // Learn
  {
    command: "/quiz",
    label: "Mentor Quiz",
    category: "Learn",
    description: "Interactive clickable ML quiz based on my data",
    prompt:
      "Ask me 3 challenging interactive quiz questions based on my dataset using ```quiz JSON blocks so I can click to test my understanding.",
  },
  {
    command: "/formula",
    label: "Key Formula",
    category: "Learn",
    description: "Explain the math & intuition behind the best metric",
    prompt:
      "Show me the exact ```math formula and intuition behind the best evaluation metric for this problem, plus a concrete failure case.",
  },
  {
    command: "/explain",
    label: "Explain Simply",
    category: "Learn",
    description: "Intuitive, jargon-free explanation of the key concept",
    prompt:
      "Explain the most important modeling concept or statistical pitfall in this dataset in simple, intuitive terms with a concrete analogy and a tiny example.",
  },
  {
    command: "/cheatsheet",
    label: "Cheat Sheet",
    category: "Learn",
    description: "Concise checklist & key takeaways for this dataset",
    prompt:
      "Create a crisp one-screen ML cheat sheet tailored to this dataset: data quirks, top preprocessing steps, best validation split, target metric, and recommended models.",
  },

  // Output
  {
    command: "/notebook",
    label: "Plan Notebook",
    category: "Output",
    description: "Design an end-to-end modeling pipeline strategy",
    prompt:
      "Design the strongest baseline vs. tuned ML pipeline for this dataset with preprocessing, validation strategy, and model choices.",
  },
  {
    command: "/code",
    label: "Python Snippet",
    category: "Output",
    description: "Clean, copy-paste Python code using my columns",
    prompt:
      "Write a clean, well-commented, copy-paste Python snippet using pandas/scikit-learn referencing my actual dataset columns to preprocess and inspect the data.",
  },
  {
    command: "/report",
    label: "Executive Summary",
    category: "Output",
    description: "Stakeholder-ready readout with risks & next steps",
    prompt:
      "Write a concise, non-technical executive summary of what we know about this dataset, key risks or data quality limitations, and the top 3 recommended next steps.",
  },
];

export function ChatInput({
  value,
  onChange,
  onSubmit,
  disabled,
  isStreaming = false,
  onStop,
  onInterruptSend,
  inputRef,
  columns = [],
  columnTypes = {},
  queuedPrompts = [],
  onRemoveQueued,
  onEditQueued,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  disabled: boolean;
  isStreaming?: boolean;
  onStop?: () => void;
  onInterruptSend?: (content: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  columns?: string[];
  columnTypes?: Record<string, string>;
  queuedPrompts?: string[];
  onRemoveQueued?: (index: number) => void;
  onEditQueued?: (index: number) => void;
}) {
  const [shortcutLabel, setShortcutLabel] = useState("Ctrl+K");
  const [activeIndex, setActiveIndex] = useState(0);
  const [cursorPos, setCursorPos] = useState<number>(value.length);
  const menuListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      typeof navigator !== "undefined" &&
      /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent)
    ) {
      setShortcutLabel("⌘K");
    }
  }, []);

  const resizeTextarea = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  useEffect(() => {
    if (!value && inputRef.current) {
      inputRef.current.style.height = "auto";
    }
  }, [value, inputRef]);

  // Detect active /slash command menu (only at start of input without spaces)
  const slashQuery = useMemo(() => {
    if (
      value.startsWith("/") &&
      !value.includes(" ") &&
      !value.includes("\n")
    ) {
      return value.slice(1).toLowerCase();
    }
    return null;
  }, [value]);

  const matchedSlashCommands = useMemo(() => {
    if (slashQuery === null) return [];
    const filtered = SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.command.slice(1).includes(slashQuery) ||
        cmd.label.toLowerCase().includes(slashQuery) ||
        cmd.description.toLowerCase().includes(slashQuery) ||
        cmd.category.toLowerCase().includes(slashQuery),
    );
    // Keep category ordering consistent so headers stay grouped.
    return [...filtered].sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category),
    );
  }, [slashQuery]);

  // Detect active @column mention token immediately before the cursor (works mid-sentence too).
  const mentionContext = useMemo(() => {
    if (slashQuery !== null || columns.length === 0) return null;
    const safePos = Math.min(cursorPos, value.length);
    const beforeCursor = value.slice(0, safePos);
    const m = /(?:^|[\s(,[{])@([A-Za-z0-9_.-]*)$/.exec(beforeCursor);
    if (!m) return null;
    const query = m[1];
    return {
      query: query.toLowerCase(),
      start: safePos - query.length - 1,
      end: safePos,
    };
  }, [value, cursorPos, slashQuery, columns.length]);

  const matchedColumns = useMemo(() => {
    if (!mentionContext) return [];
    return columns
      .filter((col) => col.toLowerCase().includes(mentionContext.query))
      .slice(0, 8);
  }, [columns, mentionContext]);

  const menuOpen = matchedSlashCommands.length > 0 || matchedColumns.length > 0;
  const menuMode = matchedSlashCommands.length > 0 ? "slash" : "mention";
  const menuCount =
    menuMode === "slash" ? matchedSlashCommands.length : matchedColumns.length;
  const safeActiveIndex =
    menuCount > 0 && activeIndex < menuCount ? activeIndex : 0;

  // Keep the highlighted command/column scrolled into view during arrow navigation.
  useEffect(() => {
    if (!menuOpen || !menuListRef.current) return;
    const activeEl = menuListRef.current.querySelector<HTMLElement>(
      `[data-menu-idx="${safeActiveIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [menuOpen, safeActiveIndex]);

  const applySlashCommand = (cmd: SlashCommand) => {
    onChange(cmd.prompt);
    inputRef.current?.focus();
    window.setTimeout(() => resizeTextarea(inputRef.current), 0);
  };

  const applyColumnMention = (col: string) => {
    if (!mentionContext) return;
    const insert = `@${col} `;
    const next =
      value.slice(0, mentionContext.start) +
      insert +
      value.slice(mentionContext.end);
    const nextPos = mentionContext.start + insert.length;
    onChange(next);
    setCursorPos(nextPos);
    window.setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
      resizeTextarea(el);
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (menuOpen && menuCount > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % menuCount);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + menuCount) % menuCount);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        if (menuMode === "slash") {
          const picked = matchedSlashCommands[safeActiveIndex];
          if (picked) applySlashCommand(picked);
        } else {
          const picked = matchedColumns[safeActiveIndex];
          if (picked) applyColumnMention(picked);
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (menuMode === "slash") {
          onChange("");
        } else if (mentionContext) {
          const next =
            value.slice(0, mentionContext.start) +
            value.slice(mentionContext.end);
          onChange(next);
          setCursorPos(mentionContext.start);
        }
        return;
      }
    }

    if (
      e.key === "Enter" &&
      (e.ctrlKey || e.metaKey) &&
      isStreaming &&
      value.trim()
    ) {
      e.preventDefault();
      if (onInterruptSend) {
        onInterruptSend(value.trim());
      } else {
        onStop?.();
        onSubmit(e as unknown as React.FormEvent);
      }
      return;
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (value.trim()) {
        onSubmit(e as unknown as React.FormEvent);
      }
    }
  };

  const canSendOrQueue = Boolean(value.trim()) && (!disabled || isStreaming);

  return (
    <div className="bg-linear-to-t from-background via-background/95 to-transparent px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 md:pb-3.5">
      <form onSubmit={onSubmit} className="relative mx-auto w-full max-w-3xl">
        {/* Queued follow-up prompts */}
        {queuedPrompts.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground">
              <Clock className="h-3 w-3 text-primary" />
              Queued ({queuedPrompts.length}/2)
            </span>
            {queuedPrompts.map((item, idx) => (
              <span
                key={`${item.slice(0, 20)}-${idx}`}
                className="inline-flex max-w-80 items-center gap-1 rounded-full border border-primary/25 bg-primary/5 py-0.5 pr-1.5 pl-2.5 text-[11px] text-foreground"
              >
                <span className="truncate" title={item}>
                  {item}
                </span>
                {onEditQueued && (
                  <button
                    type="button"
                    onClick={() => onEditQueued(idx)}
                    aria-label="Edit queued prompt"
                    title="Edit queued prompt"
                    className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                  >
                    <Pencil className="h-2.5 w-2.5" />
                  </button>
                )}
                {onRemoveQueued && (
                  <button
                    type="button"
                    onClick={() => onRemoveQueued(idx)}
                    aria-label="Cancel queued prompt"
                    title="Cancel queued prompt"
                    className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}

        {/* Autocomplete popup for /slash commands and @column mentions */}
        {menuOpen && (
          <div
            role="listbox"
            aria-label={
              menuMode === "slash" ? "Slash commands" : "Dataset columns"
            }
            className="absolute right-0 bottom-full left-0 z-30 mb-2 overflow-hidden rounded-xl border border-border/80 bg-popover p-1.5 shadow-lg"
          >
            <div className="flex items-center justify-between px-2 py-1">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                {menuMode === "slash" ? (
                  <>
                    <Sparkles className="h-3 w-3 text-primary" />
                    Commands ({matchedSlashCommands.length})
                  </>
                ) : (
                  "Target / Mention Column"
                )}
              </p>
              <span className="hidden text-[10px] text-muted-foreground/75 sm:inline">
                ↑↓ navigate · ↵ select · esc close
              </span>
            </div>
            <div
              ref={menuListRef}
              className="max-h-[min(18rem,42dvh)] overflow-y-auto pr-0.5"
            >
              {menuMode === "slash"
                ? matchedSlashCommands.map((cmd, idx) => {
                    const prevCategory =
                      idx > 0
                        ? matchedSlashCommands[idx - 1]?.category
                        : undefined;
                    const showCategoryHeader = cmd.category !== prevCategory;
                    const Icon = CATEGORY_ICON[cmd.category];
                    return (
                      <div key={cmd.command}>
                        {showCategoryHeader && (
                          <div className="mt-1.5 flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-muted-foreground/80 uppercase first:mt-0">
                            <Icon className="h-3 w-3 text-primary/75" />
                            <span>{cmd.category}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          data-menu-idx={idx}
                          onClick={() => applySlashCommand(cmd)}
                          onMouseEnter={() => setActiveIndex(idx)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                            idx === safeActiveIndex
                              ? "bg-primary/10 text-foreground"
                              : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                              {cmd.command}
                            </span>
                            <span className="shrink-0 text-[11.5px] font-medium text-foreground">
                              {cmd.label}
                            </span>
                            <span className="hidden truncate text-[11px] text-muted-foreground sm:inline">
                              — {cmd.description}
                            </span>
                          </span>
                          <CornerDownLeft className="h-3 w-3 shrink-0 opacity-50" />
                        </button>
                      </div>
                    );
                  })
                : matchedColumns.map((col, idx) => (
                    <button
                      key={col}
                      type="button"
                      data-menu-idx={idx}
                      onClick={() => applyColumnMention(col)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        idx === safeActiveIndex
                          ? "bg-primary/10 text-foreground"
                          : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5 font-mono text-[11.5px] font-medium text-foreground">
                        <Hash className="h-3 w-3 shrink-0 text-primary" />
                        <span className="truncate">{col}</span>
                      </span>
                      {columnTypes[col] && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {columnTypes[col]}
                        </span>
                      )}
                    </button>
                  ))}
            </div>
          </div>
        )}

        <div className="flex flex-col rounded-[22px] border border-border/80 bg-card shadow-sm transition-[border-color,box-shadow] duration-150 focus-within:border-primary/45 focus-within:shadow-md focus-within:ring-4 focus-within:ring-primary/10">
          <textarea
            ref={inputRef}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setCursorPos(e.target.selectionStart ?? e.target.value.length);
              resizeTextarea(e.target);
            }}
            onClick={(e) =>
              setCursorPos(e.currentTarget.selectionStart ?? value.length)
            }
            onKeyUp={(e) =>
              setCursorPos(e.currentTarget.selectionStart ?? value.length)
            }
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={
              isStreaming
                ? "Type to queue your next prompt..."
                : "Ask anything... try /eda, /leakage, /features, /notebook, or @column"
            }
            aria-label="Message Omnix"
            disabled={disabled && !isStreaming}
            className="max-h-[220px] min-h-[44px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1.5 text-[14.5px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/75 disabled:cursor-not-allowed disabled:opacity-60"
          />

          <div className="flex items-center justify-between gap-3 px-3 pt-1 pb-2.5">
            {value.length === 0 ? (
              <div className="hidden min-w-0 items-center gap-2 text-[11px] text-muted-foreground/75 sm:flex">
                <span className="inline-flex shrink-0 items-center gap-1">
                  <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                    {shortcutLabel}
                  </kbd>
                  <span>focus</span>
                </span>
                <span className="text-border">·</span>
                <span className="inline-flex shrink-0 items-center gap-1">
                  <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                    /
                  </kbd>
                  <span>commands</span>
                </span>
                {columns.length > 0 && (
                  <>
                    <span className="text-border">·</span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                        @
                      </kbd>
                      <span>column</span>
                    </span>
                  </>
                )}
                <span className="text-border">·</span>
                <span className="inline-flex shrink-0 items-center gap-1">
                  <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                    ⇧↵
                  </kbd>
                  <span>new line</span>
                </span>
              </div>
            ) : isStreaming ? (
              <span className="hidden items-center gap-1.5 text-[10.5px] text-muted-foreground/75 sm:inline-flex">
                <kbd className="rounded border border-border/80 bg-muted/60 px-1 py-0.5 font-mono text-[10px]">
                  ↵
                </kbd>
                queue
                <span className="text-border">·</span>
                <kbd className="rounded border border-border/80 bg-muted/60 px-1 py-0.5 font-mono text-[10px]">
                  {shortcutLabel === "⌘K" ? "⌘↵" : "Ctrl+↵"}
                </kbd>
                interrupt
              </span>
            ) : (
              <span className="font-mono text-[10.5px] text-muted-foreground/60">
                {value.length.toLocaleString()} chars
              </span>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-2">
              {isStreaming && value.trim() && (
                <>
                  {onInterruptSend && (
                    <button
                      type="button"
                      onClick={() => onInterruptSend(value.trim())}
                      aria-label="Interrupt and send immediately"
                      title={`Interrupt current response and send now (${shortcutLabel === "⌘K" ? "⌘+Enter" : "Ctrl+Enter"})`}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 text-[11.5px] font-semibold whitespace-nowrap text-amber-700 transition-all hover:bg-amber-500/20 active:scale-95 dark:text-amber-300"
                    >
                      <Zap className="h-3.5 w-3.5 shrink-0" />
                      <span>Interrupt</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    aria-label="Queue next prompt"
                    title="Queue follow-up prompt (Enter)"
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3 text-[11.5px] font-semibold whitespace-nowrap text-primary-foreground shadow-xs transition-all hover:opacity-90 active:scale-95"
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span>Queue</span>
                  </button>
                </>
              )}
              {isStreaming && value.trim() && onStop && (
                <span
                  aria-hidden="true"
                  className="h-4 w-px shrink-0 bg-border"
                />
              )}
              {isStreaming && onStop ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onStop();
                  }}
                  aria-label="Stop generating"
                  title="Stop generating"
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-background text-foreground shadow-2xs transition-all hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive active:scale-95 sm:h-8 sm:w-8"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSendOrQueue}
                  aria-label="Send message"
                  title="Send message (Enter)"
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 sm:h-8 sm:w-8 ${
                    canSendOrQueue
                      ? "cursor-pointer bg-primary text-primary-foreground shadow-xs hover:opacity-90"
                      : "cursor-not-allowed bg-muted text-muted-foreground/60"
                  }`}
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </div>
        <p className="mt-1.5 text-center text-[10.5px] text-muted-foreground/65">
          Omnix can make mistakes — verify critical code and metrics before use.
        </p>
      </form>
    </div>
  );
}
