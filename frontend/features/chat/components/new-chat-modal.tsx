"use client";

import { Loader2, PlusCircle, Sparkles, UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { UploadProgressBar } from "@/components/common/upload-progress-bar";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/shadcn-ui/dialog";
import { Input } from "@/components/shadcn-ui/input";
import { Label } from "@/components/shadcn-ui/label";
import { Textarea } from "@/components/shadcn-ui/textarea";
import { MAX_CHATS } from "@/features/dashboard/constants";
import { trackEvent } from "@/lib/analytics";
import {
  DATASET_FILE_ACCEPT,
  loadSampleDataset,
  MAX_COMPLEX_UPLOAD_BYTES,
  type UploadProgressInfo,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import { createProject, useProjects, useSampleDatasets } from "@/lib/hooks";

function deriveProjectName(name: string, file: File | null): string {
  const trimmed = name.trim();
  if (trimmed) return trimmed;
  if (file) {
    return file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  }
  return "New Workspace";
}

export function NewChatModal({
  onChatCreated,
}: {
  onChatCreated?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [uploadProgress, setUploadProgress] =
    useState<UploadProgressInfo | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const router = useRouter();

  const { projects } = useProjects();
  const { samples } = useSampleDatasets(open);
  const isLimitReached = projects.length >= MAX_CHATS;
  const isBusy = isLoading || loadingSampleId !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLimitReached) {
      toast.error(`You can only create up to ${MAX_CHATS} chats`);
      return;
    }
    if (!name.trim() && !file) {
      toast.error("Enter a name, attach a dataset, or pick a sample below");
      return;
    }

    if (file && file.size > MAX_COMPLEX_UPLOAD_BYTES) {
      toast.error("File exceeds the 400 MiB upload limit.");
      return;
    }

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setIsLoading(true);
    try {
      const resolvedName = deriveProjectName(name, file);
      const project = await createProject(
        resolvedName,
        description,
        file ?? undefined,
        file
          ? {
              onProgress: (info) => setUploadProgress(info),
              signal: controller.signal,
            }
          : undefined,
      );
      trackEvent("project_created", {
        source: "modal",
        has_initial_file: Boolean(file),
      });

      toast.success("Workspace created!");
      setOpen(false);
      setName("");
      setDescription("");
      setFile(null);
      setUploadProgress(null);
      onChatCreated?.();
      router.push(`/dashboard/chat?project_id=${project.project_id}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        toast.info("Upload cancelled");
      } else {
        toast.error("Failed to create chat");
      }
    } finally {
      uploadAbortRef.current = null;
      setIsLoading(false);
      setUploadProgress(null);
    }
  };

  const handleStartWithSample = async (
    sampleId: string,
    sampleName: string,
  ) => {
    if (isLimitReached) {
      toast.error(`You can only create up to ${MAX_CHATS} chats`);
      return;
    }
    setLoadingSampleId(sampleId);
    try {
      const project = await createProject(
        name.trim() || sampleName,
        description,
      );
      await loadSampleDataset(project.project_id, sampleId);
      trackEvent("project_created", {
        source: "modal",
        has_initial_file: true,
      });
      trackEvent("sample_dataset_loaded", { sample_id: sampleId });
      toast.success(`Loaded ${sampleName}!`);
      setOpen(false);
      setName("");
      setDescription("");
      setFile(null);
      onChatCreated?.();
      router.push(`/dashboard/chat?project_id=${project.project_id}`);
    } catch (error) {
      handleApiError(error, "Failed to start sample workspace");
    } finally {
      setLoadingSampleId(null);
    }
  };

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen && isLimitReached) {
      toast.error(
        `You can only create up to ${MAX_CHATS} chats. Delete an existing chat to create a new one.`,
      );
      return;
    }
    setOpen(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        className="inline-flex w-full cursor-pointer items-center justify-start gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
        disabled={isLimitReached}
      >
        <PlusCircle className="h-4 w-4" />
        {isLimitReached ? `Max ${MAX_CHATS} chats reached` : "New Chat"}
      </DialogTrigger>
      <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Create New Workspace</DialogTitle>
          <DialogDescription>
            Drop a CSV/Excel, Parquet, image/audio/video file, or .zip bundle
            (up to 400 MB), or launch a 1-click sample dataset.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="name">
              Workspace Name{" "}
              <span className="font-normal text-muted-foreground">
                (Optional with file)
              </span>
            </Label>
            <Input
              id="name"
              placeholder="e.g. Sales Analysis"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isBusy}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description (Optional)</Label>
            <Textarea
              id="description"
              placeholder="What do you want to explore?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isBusy}
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dataset" className="flex items-center gap-1.5">
              <UploadCloud className="h-4 w-4 text-muted-foreground" />
              Dataset File (Optional)
            </Label>
            <Input
              id="dataset"
              type="file"
              accept={DATASET_FILE_ACCEPT}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              disabled={isBusy}
              className="cursor-pointer"
            />
            {file && !uploadProgress && (
              <p className="truncate text-xs text-muted-foreground">
                Selected: {file.name} ({(file.size / (1024 * 1024)).toFixed(1)}{" "}
                MB)
              </p>
            )}
            {uploadProgress && (
              <UploadProgressBar
                progress={uploadProgress}
                onCancel={() => uploadAbortRef.current?.abort()}
                compact
              />
            )}
          </div>

          {samples.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                <Sparkles className="h-3 w-3 text-primary" />
                Or launch a sample in 1 click
              </p>
              <div className="flex flex-wrap gap-1.5">
                {samples.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleStartWithSample(sample.id, sample.name)
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loadingSampleId === sample.id && (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    )}
                    <span>{sample.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={isBusy}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isBusy || (!name.trim() && !file)}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Workspace
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
