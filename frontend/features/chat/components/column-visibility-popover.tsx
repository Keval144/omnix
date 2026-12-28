"use client";

import { Check, Columns3, Eye, EyeOff, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getExcelColumnLetter } from "@/features/chat/components/missing-data-suggestions";

export function ColumnVisibilityPopover({
  columns,
  columnTypes,
  hiddenColumns,
  missingCounts,
  filteredColumns,
  onToggleColumn,
  onShowAll,
  onHideOthers,
  externalOpenSignal,
}: {
  columns: string[];
  columnTypes: Record<string, string>;
  hiddenColumns: Set<string>;
  missingCounts?: Record<string, number>;
  filteredColumns?: Set<string>;
  onToggleColumn: (column: string) => void;
  onShowAll: () => void;
  onHideOthers: (keepColumn: string) => void;
  externalOpenSignal?: number;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const visibleCount = useMemo(
    () => columns.filter((col) => !hiddenColumns.has(col)).length,
    [columns, hiddenColumns],
  );
  const hiddenCount = columns.length - visibleCount;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return columns
      .map((col, idx) => ({ col, idx }))
      .filter(({ col }) => !q || col.toLowerCase().includes(q));
  }, [columns, search]);

  const openAtTrigger = () => {
    setSearch("");
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const popoverWidth = 280;
      const left = Math.max(
        8,
        Math.min(
          rect.right - popoverWidth,
          window.innerWidth - popoverWidth - 8,
        ),
      );
      const estimatedHeight = 360;
      const top =
        rect.bottom + 6 + estimatedHeight > window.innerHeight &&
        rect.top > estimatedHeight
          ? Math.max(8, rect.top - estimatedHeight - 6)
          : Math.min(window.innerHeight - 16, rect.bottom + 6);
      setCoords({ top, left });
    }
    setOpen(true);
  };

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    openAtTrigger();
  };

  const lastOpenSignalRef = useRef(externalOpenSignal ?? 0);
  useEffect(() => {
    if (
      externalOpenSignal &&
      externalOpenSignal !== lastOpenSignalRef.current &&
      columns.length > 0
    ) {
      lastOpenSignalRef.current = externalOpenSignal;
      setSearch("");
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect) {
        const popoverWidth = 280;
        const left = Math.max(
          8,
          Math.min(
            rect.right - popoverWidth,
            window.innerWidth - popoverWidth - 8,
          ),
        );
        const estimatedHeight = 360;
        const top =
          rect.bottom + 6 + estimatedHeight > window.innerHeight &&
          rect.top > estimatedHeight
            ? Math.max(8, rect.top - estimatedHeight - 6)
            : Math.min(window.innerHeight - 16, rect.bottom + 6);
        setCoords({ top, left });
      }
      setOpen(true);
    }
  }, [externalOpenSignal, columns.length]);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => searchInputRef.current?.focus());

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    const onScrollOrResize = (e: Event) => {
      if (
        e.type === "scroll" &&
        popoverRef.current?.contains(e.target as Node | null)
      ) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  if (columns.length === 0) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Choose which columns to show or hide"
        className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
          hiddenCount > 0
            ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
            : "bg-background hover:bg-muted"
        }`}
      >
        <Columns3 className="h-3 w-3" />
        <span>Columns</span>
        {hiddenCount > 0 && (
          <span className="rounded bg-primary/15 px-1 font-mono text-[10px]">
            {visibleCount}/{columns.length}
          </span>
        )}
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Toggle visible columns"
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-50 w-70 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg"
          >
            <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Columns3 className="h-3.5 w-3.5 text-primary" />
                <span>Columns</span>
                <span className="font-mono text-[10px] font-normal text-muted-foreground">
                  {visibleCount}/{columns.length} shown
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close columns menu"
                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {columns.length > 5 && (
              <div className="border-b px-2.5 py-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Find column..."
                    aria-label="Filter column list"
                    className="h-7 w-full rounded-md border bg-background pr-6 pl-6 text-xs outline-none focus:border-primary"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear column search"
                      className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-b bg-muted/20 px-2.5 py-1.5 text-[11px]">
              <button
                type="button"
                disabled={hiddenCount === 0}
                onClick={onShowAll}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-medium text-primary hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Eye className="h-3 w-3" />
                Show all
              </button>
              <button
                type="button"
                onClick={() => {
                  const first = filteredItems[0]?.col ?? columns[0];
                  if (first) onHideOthers(first);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                title="Hide all columns except the first shown item"
              >
                <EyeOff className="h-3 w-3" />
                Only first
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto p-1.5">
              {filteredItems.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                  No columns match &ldquo;{search}&rdquo;.
                </p>
              ) : (
                filteredItems.map(({ col, idx }) => {
                  const isVisible = !hiddenColumns.has(col);
                  const isLastVisible = isVisible && visibleCount <= 1;
                  const dtype = columnTypes[col] || "";
                  const missing = missingCounts?.[col] ?? 0;
                  const hasFilter = filteredColumns?.has(col) ?? false;

                  return (
                    <button
                      key={col}
                      type="button"
                      disabled={isLastVisible}
                      onClick={() => onToggleColumn(col)}
                      title={
                        isLastVisible
                          ? "At least one column must stay visible"
                          : isVisible
                            ? `Hide ${col}`
                            : `Show ${col}`
                      }
                      className={`group flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                        isLastVisible
                          ? "cursor-not-allowed opacity-70"
                          : "cursor-pointer hover:bg-accent"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            isVisible
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-input bg-background"
                          }`}
                        >
                          {isVisible && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className="w-4 shrink-0 font-mono text-[10px] text-muted-foreground">
                          {getExcelColumnLetter(idx)}
                        </span>
                        <span
                          className={`truncate font-mono text-[11px] ${
                            isVisible
                              ? "font-medium text-foreground"
                              : "text-muted-foreground line-through"
                          }`}
                        >
                          {col}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        {hasFilter && (
                          <span
                            title="Has active filter"
                            className="h-1.5 w-1.5 rounded-full bg-primary"
                          />
                        )}
                        {missing > 0 && (
                          <span className="rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-700 dark:text-amber-300">
                            {missing}
                          </span>
                        )}
                        {dtype && (
                          <span className="hidden font-mono text-[9.5px] text-muted-foreground sm:inline">
                            {dtype}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
