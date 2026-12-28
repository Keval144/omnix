"use client";

import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Loader2,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import {
  ColumnFilterPopover,
  formatFilterChipLabel,
} from "@/features/chat/components/column-filter-popover";
import { ColumnVisibilityPopover } from "@/features/chat/components/column-visibility-popover";
import {
  buildCleanedDataSyncPrompt,
  buildOverallMissingDataPrompt,
  getExcelColumnLetter,
  getMissingColumnsSummary,
  getSuggestionsForColumn,
} from "@/features/chat/components/missing-data-suggestions";
import {
  type DatasetCellEdit,
  type DatasetCellValue,
  type DatasetColumnFilter,
  type DatasetEditResponse,
  type DatasetRowRecord,
  type DatasetRowsResponse,
  type DatasetSearchMode,
  editDatasetCells,
  getDatasetRows,
  revertDatasetToOriginal,
} from "@/lib/api";
import {
  consumePendingDatasetCommand,
  type DatasetCommandName,
  registerCommandActions,
} from "@/lib/command-actions";
import { handleApiError } from "@/lib/errors";

type ActiveCell = {
  kind: "existing" | "new";
  rowKey: number; // orig row_index for existing, temp index for new
  displayRowIndex: number; // index inside rendered combined rows array
  colIndex: number;
  column: string;
};

type PendingNewRow = {
  id: string;
  values: Record<string, DatasetCellValue>;
};

type SaveBannerState = {
  message: string;
  prompt: string;
};

type DraftSnapshot = {
  pendingEdits: Record<string, DatasetCellEdit>;
  deletedRows: number[];
  newRows: PendingNewRow[];
};

const MAX_UNDO_HISTORY = 50;

function cloneSnapshot(snap: DraftSnapshot): DraftSnapshot {
  return {
    pendingEdits: Object.fromEntries(
      Object.entries(snap.pendingEdits).map(([k, v]) => [k, { ...v }]),
    ),
    deletedRows: [...snap.deletedRows],
    newRows: snap.newRows.map((row) => ({
      id: row.id,
      values: { ...row.values },
    })),
  };
}

const ROWS_CACHE_TTL_MS = 5 * 60 * 1000;
const ROWS_CACHE_MAX_ENTRIES = 40;
const rowsMemoryCache = new Map<
  string,
  { expiresAt: number; data: DatasetRowsResponse }
>();

function invalidateRowsCacheForProject(projectId: string) {
  const prefix = `${projectId}::`;
  for (const key of rowsMemoryCache.keys()) {
    if (key.startsWith(prefix)) {
      rowsMemoryCache.delete(key);
    }
  }
}

function getCachedRows(key: string): DatasetRowsResponse | null {
  const entry = rowsMemoryCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    rowsMemoryCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedRows(key: string, data: DatasetRowsResponse) {
  if (rowsMemoryCache.size >= ROWS_CACHE_MAX_ENTRIES) {
    const firstKey = rowsMemoryCache.keys().next().value;
    if (firstKey) rowsMemoryCache.delete(firstKey);
  }
  rowsMemoryCache.set(key, {
    expiresAt: Date.now() + ROWS_CACHE_TTL_MS,
    data,
  });
}

function formatCellDisplay(value: DatasetCellValue): string {
  if (value === null || value === undefined || value === "") return "";
  return String(value);
}

function isMissingValue(value: DatasetCellValue): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  return false;
}

function editKey(rowIndex: number, column: string): string {
  return `${rowIndex}::${column}`;
}

export function DatasetSpreadsheet({
  projectId,
  fileName,
  onAskChat,
  onDatasetMutated,
  onDownload,
}: {
  projectId: string;
  fileName: string;
  onAskChat: (prompt: string, autoSend?: boolean) => void;
  onDatasetMutated: (result: DatasetEditResponse) => void;
  onDownload?: () => void;
}) {
  const [grid, setGrid] = useState<DatasetRowsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [missingOnly, setMissingOnly] = useState(false);
  const [missingColumn, setMissingColumn] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<DatasetSearchMode>("contains");
  const [columnFilters, setColumnFilters] = useState<DatasetColumnFilter[]>([]);
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [hiddenColumnList, setHiddenColumnList] = useState<string[]>([]);

  // Restore saved column visibility preferences for this project
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`omnix:hidden-cols:${projectId}`);
      if (!raw) {
        setHiddenColumnList([]);
        return;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setHiddenColumnList(
          parsed.filter((item): item is string => typeof item === "string"),
        );
      } else {
        setHiddenColumnList([]);
      }
    } catch {
      setHiddenColumnList([]);
    }
  }, [projectId]);

  const persistHiddenColumns = useCallback(
    (next: string[]) => {
      try {
        if (next.length === 0) {
          window.localStorage.removeItem(`omnix:hidden-cols:${projectId}`);
        } else {
          window.localStorage.setItem(
            `omnix:hidden-cols:${projectId}`,
            JSON.stringify(next),
          );
        }
      } catch {
        // ignore storage quota/privacy errors
      }
    },
    [projectId],
  );

  // Pending unsaved changes + full undo/redo history
  const [pendingEdits, setPendingEdits] = useState<
    Record<string, DatasetCellEdit>
  >({});
  const [deletedRows, setDeletedRows] = useState<number[]>([]);
  const [newRows, setNewRows] = useState<PendingNewRow[]>([]);
  const [undoStack, setUndoStack] = useState<DraftSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<DraftSnapshot[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isReverting, setIsReverting] = useState(false);
  const [isRevertDialogOpen, setIsRevertDialogOpen] = useState(false);
  const [saveBanner, setSaveBanner] = useState<SaveBannerState | null>(null);
  const [columnsOpenSignal, setColumnsOpenSignal] = useState(0);

  // Active cell & inline editing
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);
  const [editingCellKey, setEditingCellKey] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");
  const [suggestionCol, setSuggestionCol] = useState<string | null>(null);

  const inlineInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false });
  const refreshCounterRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const newRowCounterRef = useRef(0);
  const lastCoalesceKeyRef = useRef<string | null>(null);
  const draftStateRef = useRef<DraftSnapshot>({
    pendingEdits: {},
    deletedRows: [],
    newRows: [],
  });
  draftStateRef.current = { pendingEdits, deletedRows, newRows };

  const pushUndoSnapshot = useCallback((coalesceKey?: string) => {
    if (coalesceKey && lastCoalesceKeyRef.current === coalesceKey) {
      return;
    }
    lastCoalesceKeyRef.current = coalesceKey ?? null;
    const snap = cloneSnapshot(draftStateRef.current);
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), snap]);
    setRedoStack([]);
  }, []);

  const clearHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
    lastCoalesceKeyRef.current = null;
  }, []);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    const current = cloneSnapshot(draftStateRef.current);
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), current]);
    setPendingEdits(previous.pendingEdits);
    setDeletedRows(previous.deletedRows);
    setNewRows(previous.newRows);
    setEditingCellKey(null);
    lastCoalesceKeyRef.current = null;
  }, [undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = cloneSnapshot(draftStateRef.current);
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_HISTORY - 1)), current]);
    setPendingEdits(next.pendingEdits);
    setDeletedRows(next.deletedRows);
    setNewRows(next.newRows);
    setEditingCellKey(null);
    lastCoalesceKeyRef.current = null;
  }, [redoStack]);

  // Reset draft & undo/redo history when switching projects.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally reset draft when projectId changes
  useEffect(() => {
    setPendingEdits({});
    setDeletedRows([]);
    setNewRows([]);
    setEditingCellKey(null);
    setActiveCell(null);
    setSaveBanner(null);
    clearHistory();
  }, [projectId, clearHistory]);

  const updateScrollEdges = useCallback(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setScrollEdges((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    );
  }, []);

  useEffect(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    updateScrollEdges();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => updateScrollEdges())
        : null;
    ro?.observe(el);
    window.addEventListener("resize", updateScrollEdges);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateScrollEdges);
    };
  }, [updateScrollEdges]);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchRows = useCallback(
    async (opts?: { silent?: boolean; force?: boolean }) => {
      const cacheKey = `${projectId}::${JSON.stringify({
        page,
        pageSize,
        missingOnly: missingOnly || Boolean(missingColumn),
        missingColumn: missingColumn ?? "",
        searchQuery,
        searchMode,
        columnFilters,
        sortBy: sortBy ?? "",
        sortDir,
      })}`;
      if (!opts?.force) {
        const cached = getCachedRows(cacheKey);
        if (cached) {
          setGrid(cached);
          hasLoadedOnceRef.current = true;
          setIsLoading(false);
          setIsFetching(false);
          return;
        }
      }

      const requestId = ++refreshCounterRef.current;
      if (opts?.silent) {
        setIsFetching(true);
      } else {
        setIsLoading(true);
      }
      try {
        const data = await getDatasetRows(projectId, {
          page,
          pageSize,
          missingOnly: missingOnly || Boolean(missingColumn),
          missingColumn,
          search: searchQuery,
          searchMode,
          filters: columnFilters,
          sortBy,
          sortDir,
        });
        setCachedRows(cacheKey, data);
        if (requestId === refreshCounterRef.current) {
          setGrid(data);
          hasLoadedOnceRef.current = true;
          // Prefetch next page into memory cache so pagination feels instant.
          if (data.page < data.total_pages) {
            const nextPage = data.page + 1;
            const nextCacheKey = `${projectId}::${JSON.stringify({
              page: nextPage,
              pageSize,
              missingOnly: missingOnly || Boolean(missingColumn),
              missingColumn: missingColumn ?? "",
              searchQuery,
              searchMode,
              columnFilters,
              sortBy: sortBy ?? "",
              sortDir,
            })}`;
            if (!getCachedRows(nextCacheKey)) {
              void getDatasetRows(projectId, {
                page: nextPage,
                pageSize,
                missingOnly: missingOnly || Boolean(missingColumn),
                missingColumn,
                search: searchQuery,
                searchMode,
                filters: columnFilters,
                sortBy,
                sortDir,
              })
                .then((nextData) => setCachedRows(nextCacheKey, nextData))
                .catch(() => {
                  // Best-effort prefetch
                });
            }
          }
        }
      } catch (error) {
        if (requestId === refreshCounterRef.current) {
          handleApiError(error, "Failed to load dataset rows");
        }
      } finally {
        if (requestId === refreshCounterRef.current) {
          setIsLoading(false);
          setIsFetching(false);
        }
      }
    },
    [
      projectId,
      page,
      pageSize,
      missingOnly,
      missingColumn,
      searchQuery,
      searchMode,
      columnFilters,
      sortBy,
      sortDir,
    ],
  );

  useEffect(() => {
    fetchRows({ silent: hasLoadedOnceRef.current });
  }, [fetchRows]);

  const columns = grid?.columns ?? [];
  const columnIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    columns.forEach((col, idx) => {
      map.set(col, idx);
    });
    return map;
  }, [columns]);
  const hiddenColumns = useMemo(() => {
    const valid = new Set(columns);
    const set = new Set<string>();
    for (const col of hiddenColumnList) {
      if (valid.has(col)) set.add(col);
    }
    // Always keep at least one column visible if dataset has columns.
    if (columns.length > 0 && set.size >= columns.length) {
      set.delete(columns[0]);
    }
    return set;
  }, [columns, hiddenColumnList]);
  const visibleColumns = useMemo(
    () => columns.filter((col) => !hiddenColumns.has(col)),
    [columns, hiddenColumns],
  );
  const hiddenColumnCount = columns.length - visibleColumns.length;

  const toggleColumnVisibility = useCallback(
    (column: string) => {
      setHiddenColumnList((prev) => {
        const valid = new Set(columns);
        const current = prev.filter((c) => valid.has(c));
        const isHidden = current.includes(column);
        let next: string[];
        if (isHidden) {
          next = current.filter((c) => c !== column);
        } else {
          // Never allow hiding the last visible column.
          if (columns.length - current.length <= 1) return prev;
          next = [...current, column];
        }
        persistHiddenColumns(next);
        return next;
      });
      setActiveCell((prev) => (prev?.column === column ? null : prev));
      setEditingCellKey((prev) => (prev?.endsWith(`-${column}`) ? null : prev));
    },
    [columns, persistHiddenColumns],
  );

  const showAllColumns = useCallback(() => {
    setHiddenColumnList([]);
    persistHiddenColumns([]);
  }, [persistHiddenColumns]);

  const hideOtherColumns = useCallback(
    (keepColumn: string) => {
      const next = columns.filter((col) => col !== keepColumn);
      setHiddenColumnList(next);
      persistHiddenColumns(next);
      setActiveCell((prev) =>
        prev && prev.column !== keepColumn ? null : prev,
      );
      setEditingCellKey((prev) =>
        prev && !prev.endsWith(`-${keepColumn}`) ? null : prev,
      );
    },
    [columns, persistHiddenColumns],
  );

  const rows: DatasetRowRecord[] = grid?.rows ?? [];
  const deletedSet = useMemo(() => new Set(deletedRows), [deletedRows]);
  const filterByColumn = useMemo(() => {
    const map = new Map<string, DatasetColumnFilter>();
    for (const f of columnFilters) {
      map.set(f.column, f);
    }
    return map;
  }, [columnFilters]);
  const filteredColumnNames = useMemo(() => {
    const set = new Set<string>(filterByColumn.keys());
    if (missingColumn) set.add(missingColumn);
    return set;
  }, [filterByColumn, missingColumn]);

  const applyColumnFilter = useCallback((filter: DatasetColumnFilter) => {
    setColumnFilters((prev) => {
      const rest = prev.filter((f) => f.column !== filter.column);
      return [...rest, filter];
    });
    setPage(1);
  }, []);

  const clearColumnFilter = useCallback((column: string) => {
    setColumnFilters((prev) => prev.filter((f) => f.column !== column));
    setPage(1);
  }, []);

  const clearAllFilters = useCallback(() => {
    setColumnFilters([]);
    setMissingOnly(false);
    setMissingColumn(null);
    setSearchInput("");
    setSearchQuery("");
    setSearchMode("contains");
    setPage(1);
  }, []);

  const hasActiveFilters =
    columnFilters.length > 0 || missingOnly || Boolean(missingColumn);

  const missingSummary = useMemo(() => {
    if (!grid) return [];
    return getMissingColumnsSummary(
      grid.missing_counts,
      grid.column_types,
      grid.total_rows,
    );
  }, [grid]);

  const pendingChangeCount =
    Object.keys(pendingEdits).length + deletedRows.length + newRows.length;

  const getCellValue = useCallback(
    (
      kind: "existing" | "new",
      rowKey: number,
      column: string,
      original: DatasetCellValue,
    ): DatasetCellValue => {
      if (kind === "new") {
        return newRows[rowKey]?.values[column] ?? null;
      }
      const key = editKey(rowKey, column);
      if (key in pendingEdits) {
        return pendingEdits[key].value;
      }
      return original;
    },
    [newRows, pendingEdits],
  );

  const stageCellEdit = useCallback(
    (
      kind: "existing" | "new",
      rowKey: number,
      column: string,
      rawValue: string,
      originalValue: DatasetCellValue,
      coalesceKey?: string,
    ) => {
      const normalized: DatasetCellValue =
        rawValue.trim() === "" ? null : rawValue;

      if (kind === "new") {
        const currentNewVal = newRows[rowKey]?.values[column] ?? null;
        if (
          formatCellDisplay(currentNewVal) === formatCellDisplay(normalized)
        ) {
          return;
        }
        pushUndoSnapshot(coalesceKey);
        setNewRows((prev) =>
          prev.map((row, idx) =>
            idx === rowKey
              ? { ...row, values: { ...row.values, [column]: normalized } }
              : row,
          ),
        );
        return;
      }

      const key = editKey(rowKey, column);
      const currentVal =
        key in pendingEdits ? pendingEdits[key].value : originalValue;
      const originalStr = formatCellDisplay(originalValue);
      const currentStr = formatCellDisplay(currentVal);
      const newStr = formatCellDisplay(normalized);
      if (newStr === currentStr) return;

      pushUndoSnapshot(coalesceKey);
      setPendingEdits((prev) => {
        if (newStr === originalStr) {
          if (!(key in prev)) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        }
        return {
          ...prev,
          [key]: { row_index: rowKey, column, value: normalized },
        };
      });
    },
    [newRows, pendingEdits, pushUndoSnapshot],
  );

  const getRowOriginalValue = useCallback(
    (kind: "existing" | "new", rowKey: number, column: string) => {
      if (kind === "new") return newRows[rowKey]?.values[column] ?? null;
      const found = rows.find((r) => r.row_index === rowKey);
      return found?.values[column] ?? null;
    },
    [newRows, rows],
  );

  const beginEdit = useCallback(
    (cell: ActiveCell, initialText?: string) => {
      const original = getRowOriginalValue(cell.kind, cell.rowKey, cell.column);
      const currentVal = getCellValue(
        cell.kind,
        cell.rowKey,
        cell.column,
        original,
      );
      setActiveCell(cell);
      setEditingCellKey(`${cell.kind}-${cell.rowKey}-${cell.column}`);
      setEditingDraft(
        initialText !== undefined ? initialText : formatCellDisplay(currentVal),
      );
      requestAnimationFrame(() => {
        inlineInputRef.current?.focus();
        if (initialText === undefined) {
          inlineInputRef.current?.select();
        }
      });
    },
    [getCellValue, getRowOriginalValue],
  );

  const commitEdit = useCallback(
    (cell: ActiveCell | null, nextDraft: string) => {
      if (!cell) return;
      const original = getRowOriginalValue(cell.kind, cell.rowKey, cell.column);
      stageCellEdit(cell.kind, cell.rowKey, cell.column, nextDraft, original);
      setEditingCellKey(null);
    },
    [getRowOriginalValue, stageCellEdit],
  );

  const moveActiveCell = useCallback(
    (deltaRow: number, deltaCol: number) => {
      if (!activeCell || visibleColumns.length === 0) return;
      const totalRendered = rows.length + newRows.length;
      if (totalRendered === 0) return;

      const currentColIdx = visibleColumns.indexOf(activeCell.column);
      let nextRowIdx = activeCell.displayRowIndex + deltaRow;
      let nextColIdx =
        (currentColIdx >= 0 ? currentColIdx : activeCell.colIndex) + deltaCol;

      if (nextColIdx >= visibleColumns.length) {
        nextColIdx = 0;
        nextRowIdx += 1;
      } else if (nextColIdx < 0) {
        nextColIdx = visibleColumns.length - 1;
        nextRowIdx -= 1;
      }

      nextRowIdx = Math.max(0, Math.min(totalRendered - 1, nextRowIdx));
      const column = visibleColumns[nextColIdx];

      if (nextRowIdx < rows.length) {
        setActiveCell({
          kind: "existing",
          rowKey: rows[nextRowIdx].row_index,
          displayRowIndex: nextRowIdx,
          colIndex: nextColIdx,
          column,
        });
      } else {
        const newIdx = nextRowIdx - rows.length;
        setActiveCell({
          kind: "new",
          rowKey: newIdx,
          displayRowIndex: nextRowIdx,
          colIndex: nextColIdx,
          column,
        });
      }
    },
    [activeCell, visibleColumns, newRows.length, rows],
  );

  const handleSave = useCallback(async () => {
    if (pendingChangeCount === 0 || isSaving) return;
    setIsSaving(true);
    try {
      const edits = Object.values(pendingEdits);
      const result = await editDatasetCells(projectId, {
        edits,
        delete_rows: deletedRows,
        add_rows: newRows.map((row) => ({ values: row.values })),
      });
      setPendingEdits({});
      setDeletedRows([]);
      setNewRows([]);
      setEditingCellKey(null);
      clearHistory();

      const remainingMissing = Object.values(
        result.summary?.missing_values || {},
      ).reduce((acc, c) => acc + c, 0);

      toast.success(
        `Saved ${result.applied_edits} edit(s)${
          result.deleted_rows ? `, deleted ${result.deleted_rows} row(s)` : ""
        }${result.added_rows ? `, added ${result.added_rows} row(s)` : ""}`,
      );

      setSaveBanner({
        message:
          remainingMissing === 0
            ? "Dataset saved — all missing values are resolved!"
            : `Dataset saved — ${remainingMissing.toLocaleString()} missing cell(s) remaining.`,
        prompt: buildCleanedDataSyncPrompt(
          result.file_name,
          result.applied_edits,
          result.deleted_rows,
          result.added_rows,
          remainingMissing,
        ),
      });

      invalidateRowsCacheForProject(projectId);
      onDatasetMutated(result);
      await fetchRows({ silent: true, force: true });
    } catch (error) {
      handleApiError(error, "Failed to save dataset edits");
    } finally {
      setIsSaving(false);
    }
  }, [
    clearHistory,
    deletedRows,
    fetchRows,
    isSaving,
    newRows,
    onDatasetMutated,
    pendingChangeCount,
    pendingEdits,
    projectId,
  ]);

  const handleDiscard = () => {
    setPendingEdits({});
    setDeletedRows([]);
    setNewRows([]);
    setEditingCellKey(null);
    clearHistory();
    toast.message("Discarded unsaved changes");
  };

  const handleRevertToOriginal = useCallback(async () => {
    if (isReverting) return;
    setIsReverting(true);
    try {
      const result = await revertDatasetToOriginal(projectId);
      setPendingEdits({});
      setDeletedRows([]);
      setNewRows([]);
      setEditingCellKey(null);
      clearHistory();
      setIsRevertDialogOpen(false);
      setSaveBanner(null);
      invalidateRowsCacheForProject(projectId);
      onDatasetMutated(result);
      await fetchRows({ silent: true, force: true });
      toast.success("Reverted dataset to the original uploaded file");
    } catch (error) {
      handleApiError(error, "Failed to revert dataset to original file");
    } finally {
      setIsReverting(false);
    }
  }, [clearHistory, fetchRows, isReverting, onDatasetMutated, projectId]);

  const handleAddRow = () => {
    pushUndoSnapshot();
    const blank: Record<string, DatasetCellValue> = {};
    for (const col of columns) {
      blank[col] = null;
    }
    const id = `new-row-${++newRowCounterRef.current}`;
    setNewRows((prev) => {
      const next = [...prev, { id, values: blank }];
      const newIdx = next.length - 1;
      if (visibleColumns.length > 0) {
        setActiveCell({
          kind: "new",
          rowKey: newIdx,
          displayRowIndex: rows.length + newIdx,
          colIndex: 0,
          column: visibleColumns[0],
        });
      }
      return next;
    });
    requestAnimationFrame(() => {
      tableContainerRef.current?.scrollTo({
        top: tableContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    });
  };

  const toggleDeleteRow = (rowIndex: number) => {
    pushUndoSnapshot();
    setDeletedRows((prev) =>
      prev.includes(rowIndex)
        ? prev.filter((r) => r !== rowIndex)
        : [...prev, rowIndex],
    );
  };

  const handleSort = (col: string) => {
    if (sortBy === col) {
      if (sortDir === "asc") {
        setSortDir("desc");
      } else {
        setSortBy(null);
        setSortDir("asc");
      }
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  // Global Cmd/Ctrl+S, Undo (Cmd/Ctrl+Z), Redo (Cmd/Ctrl+Shift+Z / Ctrl+Y)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key?.toLowerCase();
      if (key === "s") {
        if (pendingChangeCount > 0) {
          e.preventDefault();
          handleSave();
        }
        return;
      }
      // Keep native undo/redo when actively typing in a text input or textarea.
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || target?.isContentEditable) {
        return;
      }
      if (key === "z" && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        if (redoStack.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleRedo,
    handleSave,
    handleUndo,
    pendingChangeCount,
    redoStack.length,
    undoStack.length,
  ]);

  // Listen to Command Palette dataset commands.
  useEffect(() => {
    const execute = (command: DatasetCommandName) => {
      if (command === "focus-search") {
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (command === "open-columns") {
        setColumnsOpenSignal((n) => n + 1);
      } else if (command === "toggle-missing") {
        setMissingOnly((prev) => {
          const next = !prev;
          if (!next) setMissingColumn(null);
          return next;
        });
        setPage(1);
      } else if (command === "undo") {
        handleUndo();
      } else if (command === "redo") {
        handleRedo();
      } else if (command === "revert" && grid?.can_revert) {
        setIsRevertDialogOpen(true);
      }
    };

    const onCommand = (e: Event) => {
      const cmd = (e as CustomEvent<{ command?: DatasetCommandName }>).detail
        ?.command;
      if (cmd) execute(cmd);
    };
    window.addEventListener("omnix:dataset-command", onCommand);
    const pending = consumePendingDatasetCommand();
    if (pending) execute(pending);
    return () => window.removeEventListener("omnix:dataset-command", onCommand);
  }, [grid?.can_revert, handleRedo, handleUndo]);

  // Register live dataset undo/redo/revert actions into the Command Palette.
  useEffect(() => {
    return registerCommandActions("dataset-grid", [
      {
        id: "ds-toggle-missing",
        label: missingOnly
          ? "Show All Dataset Rows"
          : "Filter Missing-Value Rows",
        description: "Toggle rows containing missing/empty cells",
        group: "Dataset",
        icon: AlertCircle,
        action: () => {
          setMissingOnly((prev) => {
            const next = !prev;
            if (!next) setMissingColumn(null);
            return next;
          });
          setPage(1);
        },
      },
      {
        id: "ds-undo",
        label: "Undo Dataset Edit",
        description: "Revert the last staged cell or row change",
        group: "Dataset",
        shortcut: "⌘/Ctrl+Z",
        icon: Undo2,
        disabled: undoStack.length === 0,
        action: handleUndo,
      },
      {
        id: "ds-redo",
        label: "Redo Dataset Edit",
        description: "Re-apply the last undone dataset change",
        group: "Dataset",
        shortcut: "⌘/Ctrl+⇧+Z",
        icon: Redo2,
        disabled: redoStack.length === 0,
        action: handleRedo,
      },
      {
        id: "ds-revert-original",
        label: "Revert Dataset to Original Upload",
        description: "Restore the original CSV/Excel file before saved edits",
        group: "Dataset",
        icon: History,
        disabled: !grid?.can_revert,
        action: () => setIsRevertDialogOpen(true),
      },
    ]);
  }, [
    grid?.can_revert,
    handleRedo,
    handleUndo,
    missingOnly,
    redoStack.length,
    undoStack.length,
  ]);

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!activeCell || editingCellKey) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      moveActiveCell(1, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      moveActiveCell(-1, 0);
    } else if (e.key === "ArrowRight" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      moveActiveCell(0, 1);
    } else if (e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey)) {
      e.preventDefault();
      moveActiveCell(0, -1);
    } else if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      beginEdit(activeCell);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      const orig = getRowOriginalValue(
        activeCell.kind,
        activeCell.rowKey,
        activeCell.column,
      );
      stageCellEdit(
        activeCell.kind,
        activeCell.rowKey,
        activeCell.column,
        "",
        orig,
      );
    }
  };

  const activeCellValue: DatasetCellValue = activeCell
    ? getCellValue(
        activeCell.kind,
        activeCell.rowKey,
        activeCell.column,
        getRowOriginalValue(
          activeCell.kind,
          activeCell.rowKey,
          activeCell.column,
        ),
      )
    : null;

  const activeCellMissingInfo = activeCell
    ? missingSummary.find((m) => m.column === activeCell.column)
    : undefined;

  const activeCellCoord = activeCell
    ? `${getExcelColumnLetter(
        columnIndexMap.get(activeCell.column) ?? activeCell.colIndex,
      )}${
        activeCell.kind === "existing"
          ? activeCell.rowKey + 1
          : (grid?.total_rows ?? 0) + activeCell.rowKey + 1
      }`
    : "—";

  const activeSuggestionInfo = suggestionCol
    ? missingSummary.find((m) => m.column === suggestionCol)
    : missingSummary[0];

  const activeSuggestions = activeSuggestionInfo
    ? getSuggestionsForColumn(activeSuggestionInfo)
    : [];

  const startRowNumber = grid
    ? grid.filtered_rows === 0
      ? 0
      : (grid.page - 1) * grid.page_size + 1
    : 0;
  const endRowNumber = grid
    ? Math.min(grid.page * grid.page_size, grid.filtered_rows)
    : 0;

  if (isLoading && !grid) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <LoadingSpinner text="Loading spreadsheet..." />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden">
      {/* Spontaneous AI Missing Data Suggestion Bar */}
      {missingSummary.length > 0 && !saveBanner && (
        <div className="flex flex-col gap-2 border-b bg-amber-50/70 px-3 py-2.5 sm:px-4 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Sparkles className="h-3 w-3" />
              </span>
              <span className="truncate font-medium text-amber-950 dark:text-amber-200">
                {(grid?.total_missing_rows ?? 0).toLocaleString()} row
                {(grid?.total_missing_rows ?? 0) === 1 ? "" : "s"} have missing
                data across {missingSummary.length} column
                {missingSummary.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMissingOnly((prev) => {
                    const next = !prev;
                    if (!next) setMissingColumn(null);
                    return next;
                  });
                  setPage(1);
                }}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  missingOnly || missingColumn
                    ? "border-amber-500 bg-amber-500 text-white"
                    : "border-amber-300 bg-background text-amber-900 hover:bg-amber-100/80 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-900/40"
                }`}
              >
                <AlertCircle className="h-3 w-3" />
                {missingOnly || missingColumn
                  ? "Showing Missing Only"
                  : "View Missing Only"}
              </button>
              <button
                type="button"
                onClick={() =>
                  onAskChat(
                    buildOverallMissingDataPrompt(
                      fileName,
                      missingSummary,
                      grid?.total_missing_rows ?? 0,
                      grid?.total_rows ?? 0,
                    ),
                    true,
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground shadow-xs transition-opacity hover:opacity-90"
              >
                <Sparkles className="h-3 w-3" />
                Ask AI to fix notebook
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {missingSummary.slice(0, 6).map((info) => {
              const isSelected = missingColumn === info.column;
              return (
                <button
                  key={info.column}
                  type="button"
                  onClick={() => {
                    setSuggestionCol(info.column);
                    setMissingColumn((prev) =>
                      prev === info.column ? null : info.column,
                    );
                    setMissingOnly(false);
                    setPage(1);
                  }}
                  title={`Click to show only rows missing '${info.column}'`}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                    isSelected
                      ? "border-amber-500 bg-amber-500/20 font-medium text-amber-950 dark:text-amber-100"
                      : "border-amber-200/80 bg-background/80 text-muted-foreground hover:border-amber-400 hover:text-foreground dark:border-amber-900/70"
                  }`}
                >
                  <span className="font-mono text-foreground">
                    {info.column}
                  </span>
                  <span className="text-amber-600 dark:text-amber-400">
                    {info.count.toLocaleString()} ({info.pct}%)
                  </span>
                </button>
              );
            })}

            {activeSuggestionInfo && activeSuggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 sm:ml-auto">
                <span className="text-[10px] text-muted-foreground">
                  Try for{" "}
                  <code className="font-mono">
                    {activeSuggestionInfo.column}
                  </code>
                  :
                </span>
                {activeSuggestions.slice(0, 2).map((suggestion) => (
                  <button
                    key={suggestion.id}
                    type="button"
                    onClick={() => onAskChat(suggestion.prompt, true)}
                    title={suggestion.hint}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary transition-colors hover:bg-primary/20"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    {suggestion.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Post-save banner offering spontaneous chat/notebook sync */}
      {saveBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-emerald-50/80 px-3 py-2 text-xs sm:px-4 dark:bg-emerald-950/25">
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="font-medium">{saveBanner.message}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onAskChat(saveBanner.prompt, true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
            >
              <Sparkles className="h-3 w-3" />
              Suggest notebook update
            </button>
            <button
              type="button"
              onClick={() => setSaveBanner(null)}
              aria-label="Dismiss banner"
              className="cursor-pointer rounded p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Spreadsheet Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/20 px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border bg-background p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setMissingOnly(false);
                setMissingColumn(null);
                setPage(1);
              }}
              className={`cursor-pointer rounded px-2 py-1 font-medium transition-colors ${
                !missingOnly && !missingColumn
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All ({(grid?.total_rows ?? 0).toLocaleString()})
            </button>
            <button
              type="button"
              onClick={() => {
                setMissingOnly(true);
                setMissingColumn(null);
                setPage(1);
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
                missingOnly || missingColumn
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>Missing</span>
              <span
                className={`rounded px-1 font-mono text-[10px] ${
                  (grid?.total_missing_rows ?? 0) > 0
                    ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {(grid?.total_missing_rows ?? 0).toLocaleString()}
              </span>
            </button>
          </div>

          {missingColumn && (
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <span>col: {missingColumn}</span>
              <button
                type="button"
                onClick={() => {
                  setMissingColumn(null);
                  setPage(1);
                }}
                className="cursor-pointer hover:text-foreground"
                aria-label="Clear column filter"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}

          <div className="flex items-center overflow-hidden rounded-md border bg-background focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/30">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  searchMode === "regex"
                    ? "Regex search..."
                    : searchMode === "exact"
                      ? "Exact match..."
                      : "Search values..."
                }
                className="h-7 w-36 bg-transparent pr-6 pl-7 text-xs outline-none sm:w-44"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <div className="flex items-center border-l bg-muted/40 px-0.5 text-[10px]">
              {(
                [
                  { mode: "exact", label: "ab", title: "Exact match" },
                  { mode: "regex", label: ".*", title: "Regex search" },
                ] as const
              ).map((opt) => {
                const active = searchMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    title={opt.title}
                    aria-pressed={active}
                    onClick={() => {
                      setSearchMode((prev) =>
                        prev === opt.mode ? "contains" : opt.mode,
                      );
                      setPage(1);
                    }}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-mono font-semibold transition-colors ${
                      active
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isFetching && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(undoStack.length > 0 || redoStack.length > 0) && (
            <div className="inline-flex items-center rounded-md border bg-background p-0.5">
              <button
                type="button"
                disabled={undoStack.length === 0 || isSaving}
                onClick={handleUndo}
                title={
                  undoStack.length > 0
                    ? `Undo (${undoStack.length}) — Ctrl/Cmd+Z`
                    : "Nothing to undo"
                }
                aria-label="Undo dataset change"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Undo2 className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0 || isSaving}
                onClick={handleRedo}
                title={
                  redoStack.length > 0
                    ? `Redo (${redoStack.length}) — Ctrl/Cmd+Shift+Z`
                    : "Nothing to redo"
                }
                aria-label="Redo dataset change"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Redo2 className="h-3 w-3" />
              </button>
            </div>
          )}

          <ColumnVisibilityPopover
            columns={columns}
            columnTypes={grid?.column_types ?? {}}
            hiddenColumns={hiddenColumns}
            missingCounts={grid?.missing_counts}
            filteredColumns={filteredColumnNames}
            onToggleColumn={toggleColumnVisibility}
            onShowAll={showAllColumns}
            onHideOthers={hideOtherColumns}
            externalOpenSignal={columnsOpenSignal}
          />

          <button
            type="button"
            onClick={handleAddRow}
            disabled={columns.length === 0 || Boolean(grid?.truncated)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border bg-background px-2 text-[11px] font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3 w-3" />
            Row
          </button>

          {grid?.can_revert && (
            <button
              type="button"
              disabled={isReverting || isSaving}
              onClick={() => setIsRevertDialogOpen(true)}
              title="Restore the original uploaded file (discards saved edits)"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-amber-300/80 bg-amber-50/70 px-2 text-[11px] font-medium text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/50"
            >
              {isReverting ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <History className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">Original</span>
            </button>
          )}

          {pendingChangeCount > 0 && (
            <>
              <button
                type="button"
                onClick={handleDiscard}
                disabled={isSaving}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border bg-background px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Discard
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 text-[11px] font-medium text-primary-foreground shadow-xs hover:opacity-90 disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Save className="h-3 w-3" />
                )}
                Save ({pendingChangeCount})
              </button>
            </>
          )}

          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              title="Download dataset"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border bg-background px-2 text-[11px] font-medium hover:bg-muted"
            >
              <Download className="h-3 w-3" />
              <span className="hidden sm:inline">Export</span>
            </button>
          )}
        </div>
      </div>

      {/* Active Filter / Hidden Columns Chips Bar */}
      {(hasActiveFilters || hiddenColumnCount > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 border-b bg-primary/5 px-3 py-1.5 text-[11px] sm:px-4">
          <span className="font-medium text-muted-foreground">
            {hasActiveFilters ? "Filters:" : "View:"}
          </span>
          {hiddenColumnCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 font-medium text-muted-foreground shadow-2xs">
              <span>
                {hiddenColumnCount} column{hiddenColumnCount === 1 ? "" : "s"}{" "}
                hidden
              </span>
              <button
                type="button"
                onClick={showAllColumns}
                className="cursor-pointer font-medium text-primary hover:underline"
              >
                Show all
              </button>
            </span>
          )}
          {missingOnly && !missingColumn && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Any missing value
              <button
                type="button"
                onClick={() => {
                  setMissingOnly(false);
                  setPage(1);
                }}
                aria-label="Remove missing filter"
                className="cursor-pointer hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
          {columnFilters.map((filter) => (
            <span
              key={filter.column}
              className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background px-2 py-0.5 font-mono text-[10px] font-medium text-foreground shadow-2xs"
            >
              <span>{formatFilterChipLabel(filter)}</span>
              <button
                type="button"
                onClick={() => clearColumnFilter(filter.column)}
                aria-label={`Remove filter for ${filter.column}`}
                className="cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-1 cursor-pointer text-[11px] font-medium text-primary hover:underline"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      {/* Excel-like Formula / Active Cell Bar */}
      <div className="flex items-center gap-2 border-b bg-background px-3 py-1.5 text-xs sm:px-4">
        <span className="inline-flex h-6 min-w-12 items-center justify-center rounded border bg-muted/60 px-2 font-mono text-[11px] font-semibold text-foreground">
          {activeCellCoord}
        </span>
        <span className="font-mono text-[11px] text-muted-foreground">fx</span>
        <input
          type="text"
          disabled={!activeCell || Boolean(grid?.truncated)}
          value={activeCell ? formatCellDisplay(activeCellValue) : ""}
          placeholder={
            activeCell
              ? "Type value (empty = missing/NULL)..."
              : "Select a cell to view or edit"
          }
          onChange={(e) => {
            if (!activeCell) return;
            const orig = getRowOriginalValue(
              activeCell.kind,
              activeCell.rowKey,
              activeCell.column,
            );
            stageCellEdit(
              activeCell.kind,
              activeCell.rowKey,
              activeCell.column,
              e.target.value,
              orig,
              `fx:${activeCell.kind}:${activeCell.rowKey}:${activeCell.column}`,
            );
          }}
          onBlur={() => {
            lastCoalesceKeyRef.current = null;
          }}
          className="h-6 min-w-0 flex-1 rounded border border-transparent bg-muted/30 px-2 font-mono text-xs outline-none focus:border-primary focus:bg-background disabled:opacity-60"
        />
        {activeCell && (
          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              {grid?.column_types[activeCell.column] || "unknown"}
            </span>
            {isMissingValue(activeCellValue) && activeCellMissingInfo && (
              <button
                type="button"
                onClick={() => {
                  const s = getSuggestionsForColumn(activeCellMissingInfo)[0];
                  if (s) onAskChat(s.prompt, true);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary hover:bg-primary/20"
              >
                <Sparkles className="h-2.5 w-2.5" />
                Ask AI to fill {activeCell.column}
              </button>
            )}
          </div>
        )}
      </div>

      {grid?.truncated && (
        <div className="border-b bg-amber-50 px-4 py-1.5 text-[11px] text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          Showing first {grid.total_rows.toLocaleString()} rows. Inline editing
          is disabled for very large files — download to edit locally.
        </div>
      )}

      {/* Excel-like Grid Viewport */}
      <div className="relative flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden">
        {scrollEdges.left && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-14 z-30 w-4 bg-gradient-to-r from-black/10 to-transparent dark:from-black/35"
          />
        )}
        {scrollEdges.right && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-30 w-6 bg-gradient-to-l from-black/10 to-transparent dark:from-black/35"
          />
        )}
        <div
          ref={tableContainerRef}
          role="application"
          aria-label="Editable dataset spreadsheet"
          onKeyDown={handleGridKeyDown}
          onScroll={updateScrollEdges}
          className="min-h-0 min-w-0 w-full flex-1 overflow-x-auto overflow-y-auto overscroll-x-contain bg-background outline-none"
        >
          <table className="w-max min-w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-20 bg-muted/95 backdrop-blur-xs">
              <tr>
                <th
                  className={`sticky left-0 z-30 w-14 border-r border-b bg-muted px-2 py-2 text-center font-mono text-[10px] font-medium text-muted-foreground sm:py-1.5 ${
                    scrollEdges.left
                      ? "shadow-[2px_0_6px_-2px_rgba(0,0,0,0.18)]"
                      : ""
                  }`}
                >
                  #
                </th>
                {visibleColumns.map((col) => {
                  const origColIdx = columnIndexMap.get(col) ?? 0;
                  const missingCount = grid?.missing_counts[col] ?? 0;
                  const isSorted = sortBy === col;
                  const dtype = grid?.column_types[col] || "";
                  const activeColFilter = filterByColumn.get(col);
                  const isColFiltered =
                    missingColumn === col || Boolean(activeColFilter);
                  return (
                    <th
                      key={col}
                      className={`group min-w-32 max-w-64 border-r border-b px-2 py-1 align-top transition-colors ${
                        missingColumn === col
                          ? "bg-amber-100/70 dark:bg-amber-950/40"
                          : activeColFilter
                            ? "bg-primary/10"
                            : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-muted-foreground/70">
                        <span className="font-mono">
                          {getExcelColumnLetter(origColIdx)}
                        </span>
                        <span className="truncate font-mono">{dtype}</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleSort(col)}
                          className="flex min-h-8 min-w-0 cursor-pointer items-center gap-1 truncate font-mono text-[11px] font-semibold text-foreground hover:text-primary sm:min-h-0"
                          title={`Sort by ${col}`}
                        >
                          <span className="truncate">{col}</span>
                          {isSorted ? (
                            sortDir === "asc" ? (
                              <ArrowUp className="h-3 w-3 shrink-0 text-primary" />
                            ) : (
                              <ArrowDown className="h-3 w-3 shrink-0 text-primary" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 shrink-0 opacity-40 transition-opacity sm:opacity-0 sm:group-hover:opacity-60" />
                          )}
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <ColumnFilterPopover
                            column={col}
                            dtype={dtype}
                            uniqueValues={grid?.column_values?.[col] ?? []}
                            activeFilter={activeColFilter}
                            onApply={applyColumnFilter}
                            onClear={clearColumnFilter}
                          />
                          {missingCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setSuggestionCol(col);
                                setMissingColumn((prev) =>
                                  prev === col ? null : col,
                                );
                                setMissingOnly(false);
                                setPage(1);
                              }}
                              title={`${missingCount} missing — click to filter`}
                              className={`shrink-0 cursor-pointer rounded px-1 py-0.5 font-mono text-[9px] font-semibold transition-colors ${
                                isColFiltered && missingColumn === col
                                  ? "bg-amber-500/35 text-amber-800 dark:text-amber-200"
                                  : "bg-amber-500/20 text-amber-700 hover:bg-amber-500/30 dark:text-amber-300"
                              }`}
                            >
                              {missingCount}
                            </button>
                          )}
                        </div>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 && newRows.length === 0 && (
                <tr>
                  <td
                    colSpan={Math.max(1, visibleColumns.length + 1)}
                    className="px-6 py-14 text-center text-xs text-muted-foreground"
                  >
                    {missingOnly || missingColumn
                      ? "No missing values match this filter. Great job!"
                      : "No rows match your search query."}
                  </td>
                </tr>
              )}

              {rows.map((row, rIdx) => {
                const isDeleted = deletedSet.has(row.row_index);
                return (
                  <tr
                    key={`existing-${row.row_index}`}
                    className={`group/row transition-colors ${
                      isDeleted
                        ? "bg-red-50/70 line-through opacity-60 dark:bg-red-950/25"
                        : rIdx % 2 === 1
                          ? "bg-muted/15 hover:bg-muted/35"
                          : "hover:bg-muted/35"
                    }`}
                  >
                    <td
                      className={`sticky left-0 z-10 w-14 border-r border-b bg-muted px-1.5 py-0 text-center font-mono text-[10px] tabular-nums text-muted-foreground ${
                        scrollEdges.left
                          ? "shadow-[2px_0_6px_-2px_rgba(0,0,0,0.14)]"
                          : ""
                      }`}
                    >
                      <div className="flex h-9 items-center justify-between gap-1 sm:h-7">
                        <span className="flex-1 text-center">
                          {row.row_index + 1}
                        </span>
                        {!grid?.truncated && (
                          <button
                            type="button"
                            onClick={() => toggleDeleteRow(row.row_index)}
                            title={
                              isDeleted
                                ? "Restore row"
                                : "Mark row for deletion"
                            }
                            className={`cursor-pointer rounded p-1 transition-opacity sm:p-0.5 ${
                              isDeleted
                                ? "text-red-600 opacity-100 hover:bg-red-100 dark:text-red-400"
                                : "opacity-100 hover:bg-red-100 hover:text-red-600 sm:opacity-0 sm:group-hover/row:opacity-100 dark:hover:bg-red-950/50"
                            }`}
                          >
                            {isDeleted ? (
                              <Undo2 className="h-3 w-3" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>

                    {visibleColumns.map((col, colIdx) => {
                      const original = row.values[col] ?? null;
                      const key = editKey(row.row_index, col);
                      const isDirty = key in pendingEdits;
                      const displayValue = isDirty
                        ? pendingEdits[key].value
                        : original;
                      const isMissing = isMissingValue(displayValue);
                      const isActive =
                        activeCell?.kind === "existing" &&
                        activeCell.rowKey === row.row_index &&
                        activeCell.column === col;
                      const cellEditId = `existing-${row.row_index}-${col}`;
                      const isEditing = editingCellKey === cellEditId;

                      return (
                        <td
                          key={col}
                          onClick={() =>
                            !isDeleted &&
                            setActiveCell({
                              kind: "existing",
                              rowKey: row.row_index,
                              displayRowIndex: rIdx,
                              colIndex: colIdx,
                              column: col,
                            })
                          }
                          onKeyDown={(e) => {
                            if (
                              !isDeleted &&
                              !grid?.truncated &&
                              (e.key === "Enter" || e.key === "F2") &&
                              !isEditing
                            ) {
                              e.preventDefault();
                              beginEdit({
                                kind: "existing",
                                rowKey: row.row_index,
                                displayRowIndex: rIdx,
                                colIndex: colIdx,
                                column: col,
                              });
                            }
                          }}
                          onDoubleClick={() => {
                            if (isDeleted || grid?.truncated) return;
                            beginEdit({
                              kind: "existing",
                              rowKey: row.row_index,
                              displayRowIndex: rIdx,
                              colIndex: colIdx,
                              column: col,
                            });
                          }}
                          className={`relative h-7 max-w-64 border-r border-b p-0 font-mono text-xs ${
                            isDirty
                              ? "bg-emerald-50/70 dark:bg-emerald-950/30"
                              : isMissing
                                ? "bg-amber-50/75 dark:bg-amber-950/25"
                                : ""
                          } ${
                            isActive
                              ? "z-10 ring-2 ring-inset ring-primary"
                              : ""
                          }`}
                        >
                          {isDirty && (
                            <span
                              title="Unsaved edit"
                              className="pointer-events-none absolute top-0 right-0 h-0 w-0 border-t-[6px] border-l-[6px] border-t-emerald-500 border-l-transparent"
                            />
                          )}
                          {isEditing ? (
                            <input
                              ref={inlineInputRef}
                              type="text"
                              value={editingDraft}
                              onChange={(e) => setEditingDraft(e.target.value)}
                              onBlur={() =>
                                commitEdit(activeCell, editingDraft)
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitEdit(activeCell, editingDraft);
                                  moveActiveCell(1, 0);
                                } else if (e.key === "Tab") {
                                  e.preventDefault();
                                  commitEdit(activeCell, editingDraft);
                                  moveActiveCell(0, e.shiftKey ? -1 : 1);
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  setEditingCellKey(null);
                                }
                              }}
                              className="h-7 w-full bg-background px-2 font-mono text-xs outline-none"
                            />
                          ) : (
                            <div
                              className="flex h-7 items-center truncate px-2"
                              title={
                                isMissing
                                  ? "Missing value — double-click to edit"
                                  : String(displayValue)
                              }
                            >
                              {isMissing ? (
                                <span className="italic text-[11px] text-amber-600/80 dark:text-amber-400/80">
                                  empty
                                </span>
                              ) : (
                                <span className="truncate">
                                  {String(displayValue)}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}

              {/* Pending newly added rows */}
              {newRows.map((newRow, nIdx) => (
                <tr
                  key={newRow.id}
                  className="bg-emerald-50/50 dark:bg-emerald-950/20"
                >
                  <td
                    className={`sticky left-0 z-10 w-14 border-r border-b bg-emerald-100 px-1.5 py-0 text-center font-mono text-[10px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 ${
                      scrollEdges.left
                        ? "shadow-[2px_0_6px_-2px_rgba(0,0,0,0.14)]"
                        : ""
                    }`}
                  >
                    <div className="flex h-9 items-center justify-between gap-1 sm:h-7">
                      <span className="flex-1">+</span>
                      <button
                        type="button"
                        onClick={() => {
                          pushUndoSnapshot();
                          setNewRows((prev) =>
                            prev.filter((r) => r.id !== newRow.id),
                          );
                        }}
                        title="Remove new row"
                        className="cursor-pointer rounded p-0.5 hover:bg-emerald-200 dark:hover:bg-emerald-900"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                  {visibleColumns.map((col, colIdx) => {
                    const val = newRow.values[col] ?? null;
                    const isMissing = isMissingValue(val);
                    const displayRowIndex = rows.length + nIdx;
                    const isActive =
                      activeCell?.kind === "new" &&
                      activeCell.rowKey === nIdx &&
                      activeCell.column === col;
                    const cellEditId = `new-${nIdx}-${col}`;
                    const isEditing = editingCellKey === cellEditId;
                    return (
                      <td
                        key={col}
                        onClick={() =>
                          setActiveCell({
                            kind: "new",
                            rowKey: nIdx,
                            displayRowIndex,
                            colIndex: colIdx,
                            column: col,
                          })
                        }
                        onKeyDown={(e) => {
                          if (
                            (e.key === "Enter" || e.key === "F2") &&
                            !isEditing
                          ) {
                            e.preventDefault();
                            beginEdit({
                              kind: "new",
                              rowKey: nIdx,
                              displayRowIndex,
                              colIndex: colIdx,
                              column: col,
                            });
                          }
                        }}
                        onDoubleClick={() =>
                          beginEdit({
                            kind: "new",
                            rowKey: nIdx,
                            displayRowIndex,
                            colIndex: colIdx,
                            column: col,
                          })
                        }
                        className={`relative h-7 max-w-64 border-r border-b p-0 font-mono text-xs ${
                          isActive ? "z-10 ring-2 ring-inset ring-primary" : ""
                        }`}
                      >
                        {isEditing ? (
                          <input
                            ref={inlineInputRef}
                            type="text"
                            value={editingDraft}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            onBlur={() => commitEdit(activeCell, editingDraft)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitEdit(activeCell, editingDraft);
                                moveActiveCell(1, 0);
                              } else if (e.key === "Tab") {
                                e.preventDefault();
                                commitEdit(activeCell, editingDraft);
                                moveActiveCell(0, e.shiftKey ? -1 : 1);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setEditingCellKey(null);
                              }
                            }}
                            className="h-7 w-full bg-background px-2 font-mono text-xs outline-none"
                          />
                        ) : (
                          <div className="flex h-7 items-center truncate px-2">
                            {isMissing ? (
                              <span className="italic text-[11px] text-emerald-700/60 dark:text-emerald-400/60">
                                new
                              </span>
                            ) : (
                              <span className="truncate">{String(val)}</span>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination & Shortcuts Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground sm:px-4">
        <div className="flex items-center gap-3">
          <span>
            Showing{" "}
            <strong className="font-medium text-foreground">
              {startRowNumber.toLocaleString()}–{endRowNumber.toLocaleString()}
            </strong>{" "}
            of{" "}
            <strong className="font-medium text-foreground">
              {(grid?.filtered_rows ?? 0).toLocaleString()}
            </strong>
            {grid && grid.filtered_rows !== grid.total_rows
              ? ` (filtered from ${grid.total_rows.toLocaleString()})`
              : ""}
          </span>
          <span className="hidden text-[10px] text-muted-foreground/70 lg:inline">
            Arrows navigate · Enter/Dbl-click edit · Tab next · Del clear ·
            Cmd+Z undo · Cmd+S save
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            aria-label="Rows per page"
            className="h-6 rounded border bg-background px-1.5 text-[11px] outline-none"
          >
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
          </select>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!grid || grid.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border bg-background hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-14 text-center font-mono text-[11px] text-foreground">
              {grid?.page ?? 1} / {grid?.total_pages ?? 1}
            </span>
            <button
              type="button"
              disabled={!grid || grid.page >= grid.total_pages}
              onClick={() =>
                setPage((p) => Math.min(grid?.total_pages ?? 1, p + 1))
              }
              aria-label="Next page"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border bg-background hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:w-9"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
      <Dialog open={isRevertDialogOpen} onOpenChange={setIsRevertDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Revert to original file?
            </DialogTitle>
            <DialogDescription>
              This restores <strong>{fileName}</strong> to the exact file you
              originally uploaded. All saved inline cell edits, added rows, and
              row deletions will be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
              disabled={isReverting}
              onClick={() => setIsRevertDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="cursor-pointer gap-1.5"
              disabled={isReverting}
              onClick={handleRevertToOriginal}
            >
              {isReverting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <History className="h-3.5 w-3.5" />
              )}
              Revert to original
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
