"use client";

import { ArrowUp, Clock, CornerDownLeft, Hash, Square, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type SlashCommand = {
  command: string;
  label: string;
  description: string;
  prompt: string;
};

const SLASH_COMMANDS: SlashCommand[] = [
  {
    command: "/eda",
    label: "Deep EDA",
    description: "Summarize distributions, skew, missingness & anomalies",
    prompt:
      "Give me a deep exploratory analysis of this dataset: key distributions, anomalies, missingness patterns, and surprising findings.",
  },
  {
    command: "/leakage",
    label: "Leakage Audit",
    description: "Check for target leakage, proxy bias & split traps",
    prompt:
      "Audit this dataset for subtle target leakage, spurious correlations, proxy/selection bias, and train/test split traps.",
  },
  {
    command: "/quiz",
    label: "Mentor Quiz",
    description: "Interactive clickable ML quiz based on my data",
    prompt:
      "Ask me 3 challenging interactive quiz questions based on my dataset using ```quiz JSON blocks so I can click to test my understanding.",
  },
  {
    command: "/formula",
    label: "Key Formula",
    description: "Explain the math & intuition behind the best metric",
    prompt:
      "Show me the exact ```math formula and intuition behind the best evaluation metric for this problem, plus a concrete failure case.",
  },
  {
    command: "/features",
    label: "Feature Ideas",
    description: "Brainstorm creative, high-signal engineered features",
    prompt:
      "Propose 5 creative, high-signal feature engineering ideas for this dataset, explain why each works, and give the Python snippet.",
  },
  {
    command: "/notebook",
    label: "Plan Notebook",
    description: "Design an end-to-end modeling pipeline strategy",
    prompt:
      "Design the strongest baseline vs. tuned ML pipeline for this dataset with preprocessing, validation strategy, and model choices.",
  },
];

export function ChatInput({
  value,
  onChange,
  onSubmit,
  disabled,
  isStreaming = false,
  onStop,
  inputRef,
  columns = [],
  columnTypes = {},
  queuedPrompts = [],
  onRemoveQueued,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  disabled: boolean;
  isStreaming?: boolean;
  onStop?: () => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  columns?: string[];
  columnTypes?: Record<string, string>;
  queuedPrompts?: string[];
  onRemoveQueued?: (index: number) => void;
}) {
  const [shortcutLabel, setShortcutLabel] = useState("Ctrl+K");
  const [activeIndex, setActiveIndex] = useState(0);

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
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.command.slice(1).includes(slashQuery) ||
        cmd.label.toLowerCase().includes(slashQuery),
    );
  }, [slashQuery]);

  // Detect active @column mention token at end of input
  const mentionMatch = useMemo(() => {
    if (slashQuery !== null || columns.length === 0) return null;
    const m = /(?:^|\s)@([A-Za-z0-9_.-]*)$/.exec(value);
    return m ? m[1].toLowerCase() : null;
  }, [value, slashQuery, columns.length]);

  const matchedColumns = useMemo(() => {
    if (mentionMatch === null) return [];
    return columns
      .filter((col) => col.toLowerCase().includes(mentionMatch))
      .slice(0, 8);
  }, [columns, mentionMatch]);

  const menuOpen = matchedSlashCommands.length > 0 || matchedColumns.length > 0;
  const menuMode = matchedSlashCommands.length > 0 ? "slash" : "mention";
  const menuCount =
    menuMode === "slash" ? matchedSlashCommands.length : matchedColumns.length;
  const safeActiveIndex =
    menuCount > 0 && activeIndex < menuCount ? activeIndex : 0;

  const applySlashCommand = (cmd: SlashCommand) => {
    onChange(cmd.prompt);
    inputRef.current?.focus();
    window.setTimeout(() => resizeTextarea(inputRef.current), 0);
  };

  const applyColumnMention = (col: string) => {
    const next = value.replace(/@([A-Za-z0-9_.-]*)$/, `@${col} `);
    onChange(next);
    inputRef.current?.focus();
    window.setTimeout(() => resizeTextarea(inputRef.current), 0);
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
        } else {
          onChange(value.replace(/@([A-Za-z0-9_.-]*)$/, ""));
        }
        return;
      }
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
    <div className="bg-linear-to-t from-background via-background/95 to-transparent px-3 pt-2 pb-3 sm:px-5 sm:pb-4">
      <form onSubmit={onSubmit} className="relative mx-auto w-full max-w-3xl">
        {/* Queued follow-up prompts */}
        {queuedPrompts.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground">
              <Clock className="h-3 w-3 text-primary" />
              Queued ({queuedPrompts.length})
            </span>
            {queuedPrompts.map((item, idx) => (
              <span
                key={`${item.slice(0, 20)}-${idx}`}
                className="inline-flex max-w-64 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/5 px-2.5 py-0.5 text-[11px] text-foreground"
              >
                <span className="truncate">{item}</span>
                {onRemoveQueued && (
                  <button
                    type="button"
                    onClick={() => onRemoveQueued(idx)}
                    aria-label="Remove queued prompt"
                    className="cursor-pointer text-muted-foreground hover:text-foreground"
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
            <p className="px-2 py-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              {menuMode === "slash" ? "Commands" : "Target / Mention Column"}
            </p>
            <div className="max-h-56 overflow-y-auto">
              {menuMode === "slash"
                ? matchedSlashCommands.map((cmd, idx) => (
                    <button
                      key={cmd.command}
                      type="button"
                      onClick={() => applySlashCommand(cmd)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                        idx === safeActiveIndex
                          ? "bg-primary/10 text-foreground"
                          : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                          {cmd.command}
                        </span>
                        <span className="truncate text-[11.5px] text-muted-foreground">
                          {cmd.description}
                        </span>
                      </span>
                      <CornerDownLeft className="h-3 w-3 shrink-0 opacity-50" />
                    </button>
                  ))
                : matchedColumns.map((col, idx) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => applyColumnMention(col)}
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
              resizeTextarea(e.target);
            }}
            onKeyDown={handleKeyDown}
            rows={1}
            placeholder={
              isStreaming
                ? "Type to queue your next prompt..."
                : "Ask anything... try /quiz, /formula, or @column"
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
            ) : (
              <span className="font-mono text-[10.5px] text-muted-foreground/60">
                {value.length.toLocaleString()} chars
              </span>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-2">
              {isStreaming && value.trim() && (
                <button
                  type="submit"
                  aria-label="Queue next prompt"
                  title="Queue follow-up prompt (Enter)"
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3 text-[11.5px] font-semibold whitespace-nowrap text-primary-foreground shadow-xs transition-all hover:opacity-90 active:scale-95"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>Queue next</span>
                </button>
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
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-background text-foreground shadow-2xs transition-all hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive active:scale-95"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSendOrQueue}
                  aria-label="Send message"
                  title="Send message (Enter)"
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all active:scale-95 ${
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
