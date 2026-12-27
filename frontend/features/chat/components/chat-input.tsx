"use client";

import { Send, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/shadcn-ui/button";
import { Textarea } from "@/components/shadcn-ui/textarea";

export function ChatInput({
  value,
  onChange,
  onSubmit,
  disabled,
  isStreaming = false,
  onStop,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  disabled: boolean;
  isStreaming?: boolean;
  onStop?: () => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const [shortcutLabel, setShortcutLabel] = useState("Ctrl+K");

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
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  useEffect(() => {
    if (!value && inputRef.current) {
      inputRef.current.style.height = "auto";
    }
  }, [value, inputRef]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSubmit(e as unknown as React.FormEvent);
      }
    }
  };

  return (
    <div className="border-t p-3 sm:p-4">
      <form
        onSubmit={onSubmit}
        className="mx-auto flex w-full max-w-4xl flex-row items-end gap-2"
      >
        <Textarea
          ref={inputRef}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            resizeTextarea(e.target);
          }}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={`Ask about your dataset... (${shortcutLabel} to focus, Shift+Enter for new line)`}
          className="min-h-10 max-h-44 min-w-0 flex-1 resize-none rounded-xl border-muted-foreground/20 px-3.5 py-2.5 text-sm leading-relaxed focus-visible:ring-primary/50"
          disabled={disabled}
        />
        {isStreaming && onStop ? (
          <Button
            type="button"
            variant="destructive"
            size="icon"
            className="h-10 w-10 shrink-0 cursor-pointer rounded-full transition-transform active:scale-95"
            onClick={onStop}
            title="Stop generating"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span className="sr-only">Stop generating</span>
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            className="h-10 w-10 shrink-0 cursor-pointer rounded-full transition-transform active:scale-95"
            disabled={disabled || !value.trim()}
          >
            <Send className="h-4 w-4" />
            <span className="sr-only">Send</span>
          </Button>
        )}
      </form>
    </div>
  );
}
