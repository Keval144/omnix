"use client";

import type { ComponentType } from "react";
import { useSyncExternalStore } from "react";

export type CommandPaletteGroup =
  | "Admin"
  | "Workspace"
  | "Projects"
  | "Dataset"
  | "Notebook"
  | "Navigation"
  | "Preferences";

export type CommandPaletteAction = {
  id: string;
  label: string;
  description?: string;
  group?: CommandPaletteGroup;
  shortcut?: string;
  icon?: ComponentType<{ className?: string }>;
  disabled?: boolean;
  action: () => void;
};

type Listener = () => void;

const sources = new Map<string, CommandPaletteAction[]>();
const listeners = new Set<Listener>();
let snapshot: CommandPaletteAction[] = [];

function rebuildSnapshot() {
  const next: CommandPaletteAction[] = [];
  for (const list of sources.values()) {
    for (const item of list) {
      next.push(item);
    }
  }
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

export function registerCommandActions(
  sourceId: string,
  actions: CommandPaletteAction[],
): () => void {
  sources.set(sourceId, actions);
  rebuildSnapshot();
  return () => {
    sources.delete(sourceId);
    rebuildSnapshot();
  };
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): CommandPaletteAction[] {
  return snapshot;
}

const EMPTY_ACTIONS: CommandPaletteAction[] = [];

export function useCommandActions(): CommandPaletteAction[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_ACTIONS);
}

// Cross-tab pending commands so e.g. "Run All Cells" works even when invoked from the Chat tab.
export type NotebookCommandName = "run-all" | "download-ipynb" | "export-py";
export type DatasetCommandName =
  | "focus-search"
  | "open-columns"
  | "toggle-missing"
  | "undo"
  | "redo"
  | "revert";

let pendingNotebookCommand: NotebookCommandName | null = null;
let pendingDatasetCommand: DatasetCommandName | null = null;

export function dispatchNotebookCommand(command: NotebookCommandName) {
  if (typeof window === "undefined") return;
  pendingNotebookCommand = command;
  window.dispatchEvent(
    new CustomEvent("omnix:notebook-command", { detail: { command } }),
  );
}

export function consumePendingNotebookCommand(): NotebookCommandName | null {
  const cmd = pendingNotebookCommand;
  pendingNotebookCommand = null;
  return cmd;
}

export function dispatchDatasetCommand(command: DatasetCommandName) {
  if (typeof window === "undefined") return;
  pendingDatasetCommand = command;
  window.dispatchEvent(
    new CustomEvent("omnix:dataset-command", { detail: { command } }),
  );
}

export function consumePendingDatasetCommand(): DatasetCommandName | null {
  const cmd = pendingDatasetCommand;
  pendingDatasetCommand = null;
  return cmd;
}

export function openCommandPalette() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("omnix:open-command-palette"));
}
