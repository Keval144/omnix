"use client";

import {
  ArrowRight,
  CheckCircle2,
  FileCode,
  Loader2,
  MessageSquare,
  MoreVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/shadcn-ui/dropdown-menu";
import { Input } from "@/components/shadcn-ui/input";
import { Label } from "@/components/shadcn-ui/label";
import { Skeleton } from "@/components/shadcn-ui/skeleton";
import type { Project } from "@/lib/api";
import { prefetchProjectWorkspace } from "@/lib/hooks";

interface ProjectCardProps {
  project: Project;
  isGenerating?: boolean;
  onGenerateNotebook?: (projectId: string) => void;
  onDownload?: (notebookPath: string) => void;
  onRename?: (projectId: string, name: string) => Promise<void>;
  onDelete?: (projectId: string) => Promise<void>;
}

export function ProjectCard({
  project,
  isGenerating = false,
  onGenerateNotebook,
  onDownload,
  onRename,
  onDelete,
}: ProjectCardProps) {
  const isComplete = !!(project.dataset_path && project.notebook_path);
  const chatName =
    project.metadata?.name || project.project_slug || "Untitled Chat";
  const date = new Date(project.created_at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [newName, setNewName] = useState(chatName);
  const [isMutating, setIsMutating] = useState(false);

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || !onRename) return;
    setIsMutating(true);
    try {
      await onRename(project.project_id, trimmed);
      setRenameOpen(false);
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!onDelete) return;
    setIsMutating(true);
    try {
      await onDelete(project.project_id);
      setDeleteOpen(false);
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
            isComplete
              ? "border-primary/35 bg-primary/14 text-primary"
              : "border-primary/20 bg-primary/8 text-primary/80"
          }`}
        >
          {isComplete ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <MessageSquare className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{chatName}</p>
          <p className="text-xs text-muted-foreground">{date}</p>
        </div>
      </div>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        {project.dataset_path &&
          !project.notebook_path &&
          onGenerateNotebook && (
            <Button
              variant="outline"
              size="sm"
              className="w-full gap-1 sm:w-auto"
              disabled={isGenerating}
              onClick={() => onGenerateNotebook(project.project_id)}
            >
              {isGenerating ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <FileCode className="h-3 w-3" />
              )}
              Make Notebook
            </Button>
          )}
        {project.notebook_path && onDownload && (
          <Button
            variant="outline"
            size="sm"
            className="w-full gap-1 sm:w-auto"
            onClick={() => {
              if (project.notebook_path) {
                onDownload(project.notebook_path);
              }
            }}
          >
            <FileCode className="h-3 w-3" />
            Download Notebook
          </Button>
        )}
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            className="flex-1 shrink-0 gap-1 sm:w-auto sm:flex-none"
            render={
              <Link
                href={`/dashboard/chat?project_id=${project.project_id}`}
                onPointerEnter={() =>
                  prefetchProjectWorkspace(
                    project.project_id,
                    Boolean(project.dataset_path),
                  )
                }
                onFocus={() =>
                  prefetchProjectWorkspace(
                    project.project_id,
                    Boolean(project.dataset_path),
                  )
                }
                onTouchStart={() =>
                  prefetchProjectWorkspace(
                    project.project_id,
                    Boolean(project.dataset_path),
                  )
                }
              />
            }
          >
            Open <ArrowRight className="h-3 w-3" />
          </Button>

          {(onRename || onDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`More actions for ${chatName}`}
                  >
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-40">
                {onRename && (
                  <DropdownMenuItem
                    onClick={() => {
                      setNewName(chatName);
                      setRenameOpen(true);
                    }}
                  >
                    <Pencil className="mr-2 h-3.5 w-3.5" />
                    Rename
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                    Delete
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Rename Project</DialogTitle>
            <DialogDescription>
              Give this project a clearer name.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRenameSubmit} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor={`rename-${project.project_id}`}>
                Project Name
              </Label>
              <Input
                id={`rename-${project.project_id}`}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={isMutating}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRenameOpen(false)}
                disabled={isMutating}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isMutating || !newName.trim()}>
                {isMutating && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Delete Project</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &ldquo;{chatName}&rdquo;? This
              will permanently remove its dataset, chat history, and generated
              notebooks.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDeleteOpen(false)}
              disabled={isMutating}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={isMutating}
            >
              {isMutating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ProjectCardSkeleton() {
  return (
    <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
        <div className="min-w-0 space-y-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-8 w-20" />
      </div>
    </div>
  );
}
