"use client";

import { Check, Filter, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DatasetColumnFilter, DatasetFilterOp } from "@/lib/api";

const NUMERIC_DTYPE_RE = /^(int|uint|float|double|decimal|numeric|number)/i;

const TEXT_OPS: Array<{ value: DatasetFilterOp; label: string }> = [
  { value: "contains", label: "Contains" },
  { value: "equals", label: "Equals" },
  { value: "not_equals", label: "Not equals" },
  { value: "starts_with", label: "Starts with" },
  { value: "is_missing", label: "Is missing" },
  { value: "is_not_missing", label: "Is not missing" },
];

const NUMERIC_OPS: Array<{ value: DatasetFilterOp; label: string }> = [
  { value: "eq", label: "=" },
  { value: "neq", label: "!=" },
  { value: "gt", label: ">" },
  { value: "gte", label: ">=" },
  { value: "lt", label: "<" },
  { value: "lte", label: "<=" },
  { value: "between", label: "Between" },
  { value: "is_missing", label: "Is missing" },
  { value: "is_not_missing", label: "Is not missing" },
];

const OP_LABELS: Record<DatasetFilterOp, string> = {
  contains: "contains",
  equals: "=",
  not_equals: "!=",
  starts_with: "starts with",
  in: "in",
  eq: "=",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  between: "between",
  is_missing: "is missing",
  is_not_missing: "is not missing",
};

export function isNumericColumnType(dtype: string): boolean {
  return NUMERIC_DTYPE_RE.test(dtype.trim());
}

export function formatFilterChipLabel(filter: DatasetColumnFilter): string {
  const opLabel = OP_LABELS[filter.op] ?? filter.op;
  if (filter.op === "is_missing" || filter.op === "is_not_missing") {
    return `${filter.column} ${opLabel}`;
  }
  if (filter.op === "between") {
    return `${filter.column} ${filter.value ?? ""}–${filter.value2 ?? ""}`;
  }
  if (filter.op === "in") {
    const vals = filter.values ?? [];
    if (vals.length <= 2) {
      return `${filter.column} in [${vals.join(", ")}]`;
    }
    return `${filter.column} in [${vals.slice(0, 2).join(", ")} +${vals.length - 2}]`;
  }
  return `${filter.column} ${opLabel} ${filter.value ?? ""}`;
}

export function ColumnFilterPopover({
  column,
  dtype,
  uniqueValues,
  activeFilter,
  onApply,
  onClear,
}: {
  column: string;
  dtype: string;
  uniqueValues: string[];
  activeFilter?: DatasetColumnFilter;
  onApply: (filter: DatasetColumnFilter) => void;
  onClear: (column: string) => void;
}) {
  const isNumeric = isNumericColumnType(dtype);
  const ops = isNumeric ? NUMERIC_OPS : TEXT_OPS;
  const defaultOp: DatasetFilterOp = isNumeric ? "eq" : "contains";

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );
  const [op, setOp] = useState<DatasetFilterOp>(activeFilter?.op ?? defaultOp);
  const [value, setValue] = useState(activeFilter?.value ?? "");
  const [value2, setValue2] = useState(activeFilter?.value2 ?? "");
  const [selectedValues, setSelectedValues] = useState<string[]>(
    activeFilter?.op === "in" ? (activeFilter.values ?? []) : [],
  );
  const [valueSearch, setValueSearch] = useState("");

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const openPopover = () => {
    setOp(
      activeFilter?.op === "in" ? defaultOp : (activeFilter?.op ?? defaultOp),
    );
    setValue(activeFilter?.value ?? "");
    setValue2(activeFilter?.value2 ?? "");
    setSelectedValues(
      activeFilter?.op === "in" ? (activeFilter.values ?? []) : [],
    );
    setValueSearch("");

    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const popoverWidth = 256;
      const left = Math.max(
        8,
        Math.min(
          rect.right - popoverWidth,
          window.innerWidth - popoverWidth - 8,
        ),
      );
      const top = Math.min(rect.bottom + 6, window.innerHeight - 360);
      setCoords({ top, left });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const filteredUniqueValues = useMemo(() => {
    const q = valueSearch.trim().toLowerCase();
    if (!q) return uniqueValues;
    return uniqueValues.filter((v) => v.toLowerCase().includes(q));
  }, [uniqueValues, valueSearch]);

  const toggleValue = (val: string) => {
    setSelectedValues((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val],
    );
  };

  const handleApply = () => {
    if (selectedValues.length > 0 && !isNumeric) {
      onApply({ column, op: "in", values: selectedValues });
      setOpen(false);
      return;
    }
    if (op === "is_missing" || op === "is_not_missing") {
      onApply({ column, op });
      setOpen(false);
      return;
    }
    if (op === "between") {
      if (!value.trim() || !value2.trim()) return;
      onApply({ column, op, value: value.trim(), value2: value2.trim() });
      setOpen(false);
      return;
    }
    if (!value.trim()) {
      onClear(column);
      setOpen(false);
      return;
    }
    onApply({ column, op, value: value.trim() });
    setOpen(false);
  };

  const isNullOp = op === "is_missing" || op === "is_not_missing";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (open) {
            setOpen(false);
          } else {
            openPopover();
          }
        }}
        title={
          activeFilter
            ? `Filtered: ${formatFilterChipLabel(activeFilter)}`
            : `Filter ${column}`
        }
        aria-label={`Filter ${column}`}
        className={`shrink-0 cursor-pointer rounded p-0.5 transition-colors ${
          activeFilter
            ? "bg-primary/15 text-primary hover:bg-primary/25"
            : "text-muted-foreground/70 opacity-100 hover:bg-muted hover:text-foreground md:opacity-0 md:group-hover:opacity-100"
        }`}
      >
        <Filter className="h-3 w-3" />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`Filter ${column}`}
            style={{ top: coords.top, left: coords.left }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") {
                e.preventDefault();
                handleApply();
              }
            }}
            className="fixed z-50 w-64 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold">
                  {column}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {isNumeric ? "Numeric" : "Text / Categorical"} filter (
                  {dtype || "unknown"})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close filter"
                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-2">
              <select
                value={op}
                onChange={(e) => {
                  setOp(e.target.value as DatasetFilterOp);
                  if (!isNumeric) setSelectedValues([]);
                }}
                aria-label="Filter operator"
                className="h-8 w-full rounded-md border bg-background px-2 text-xs outline-none focus:border-primary"
              >
                {ops.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>

              {!isNullOp && op !== "between" && (
                <input
                  type={isNumeric ? "number" : "text"}
                  step={isNumeric ? "any" : undefined}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    if (!isNumeric) setSelectedValues([]);
                  }}
                  placeholder={isNumeric ? "Enter number..." : "Enter value..."}
                  className="h-8 w-full rounded-md border bg-background px-2 text-xs outline-none focus:border-primary"
                />
              )}

              {op === "between" && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="any"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="Min"
                    className="h-8 w-full rounded-md border bg-background px-2 text-xs outline-none focus:border-primary"
                  />
                  <span className="text-[11px] text-muted-foreground">to</span>
                  <input
                    type="number"
                    step="any"
                    value={value2}
                    onChange={(e) => setValue2(e.target.value)}
                    placeholder="Max"
                    className="h-8 w-full rounded-md border bg-background px-2 text-xs outline-none focus:border-primary"
                  />
                </div>
              )}

              {!isNumeric && uniqueValues.length > 0 && (
                <div className="border-t pt-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[10px] font-medium text-muted-foreground">
                      Quick values
                    </span>
                    {selectedValues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedValues([])}
                        className="cursor-pointer text-[10px] text-primary hover:underline"
                      >
                        Uncheck ({selectedValues.length})
                      </button>
                    )}
                  </div>
                  {uniqueValues.length > 6 && (
                    <input
                      type="text"
                      value={valueSearch}
                      onChange={(e) => setValueSearch(e.target.value)}
                      placeholder="Find value..."
                      className="mb-1.5 h-7 w-full rounded border bg-background px-2 text-[11px] outline-none focus:border-primary"
                    />
                  )}
                  <div className="max-h-32 space-y-0.5 overflow-y-auto pr-1">
                    {filteredUniqueValues.map((val) => {
                      const checked = selectedValues.includes(val);
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => toggleValue(val)}
                          className={`flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] transition-colors ${
                            checked
                              ? "bg-primary/10 text-primary"
                              : "hover:bg-muted"
                          }`}
                        >
                          <span
                            className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                              checked
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-muted-foreground/40"
                            }`}
                          >
                            {checked && <Check className="h-2.5 w-2.5" />}
                          </span>
                          <span className="truncate font-mono">{val}</span>
                        </button>
                      );
                    })}
                    {filteredUniqueValues.length === 0 && (
                      <p className="py-1 text-center text-[10px] text-muted-foreground">
                        No matching values
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t pt-2.5">
              <button
                type="button"
                onClick={() => {
                  onClear(column);
                  setOpen(false);
                }}
                className="cursor-pointer rounded px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="cursor-pointer rounded-md bg-primary px-3 py-1 text-[11px] font-medium text-primary-foreground hover:opacity-90"
              >
                Apply
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
