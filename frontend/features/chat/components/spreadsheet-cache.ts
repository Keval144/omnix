import type {
  DatasetCellEdit,
  DatasetCellValue,
  DatasetRowsResponse,
} from "@/lib/api";

export type ActiveCell = {
  kind: "existing" | "new";
  rowKey: number;
  displayRowIndex: number;
  colIndex: number;
  column: string;
};

export type PendingNewRow = {
  id: string;
  values: Record<string, DatasetCellValue>;
};

export type SaveBannerState = {
  message: string;
  prompt: string;
};

export type DraftSnapshot = {
  pendingEdits: Record<string, DatasetCellEdit>;
  deletedRows: number[];
  newRows: PendingNewRow[];
};

export const MAX_UNDO_HISTORY = 50;

export function cloneSnapshot(snap: DraftSnapshot): DraftSnapshot {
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

export function invalidateRowsCacheForProject(projectId: string) {
  const prefix = `${projectId}::`;
  for (const key of rowsMemoryCache.keys()) {
    if (key.startsWith(prefix)) {
      rowsMemoryCache.delete(key);
    }
  }
}

export function getCachedRows(key: string): DatasetRowsResponse | null {
  const entry = rowsMemoryCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    rowsMemoryCache.delete(key);
    return null;
  }
  return entry.data;
}

export function setCachedRows(key: string, data: DatasetRowsResponse) {
  if (rowsMemoryCache.size >= ROWS_CACHE_MAX_ENTRIES) {
    const firstKey = rowsMemoryCache.keys().next().value;
    if (firstKey) rowsMemoryCache.delete(firstKey);
  }
  rowsMemoryCache.set(key, {
    expiresAt: Date.now() + ROWS_CACHE_TTL_MS,
    data,
  });
}

export function formatCellDisplay(value: DatasetCellValue): string {
  if (value === null || value === undefined || value === "") return "";
  return String(value);
}

export function isMissingValue(value: DatasetCellValue): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  return false;
}

export function editKey(rowIndex: number, column: string): string {
  return `${rowIndex}::${column}`;
}
