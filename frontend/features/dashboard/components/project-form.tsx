import { FolderPlus, Loader2, Sparkles, UploadCloud } from "lucide-react";
import { UploadProgressBar } from "@/components/common/upload-progress-bar";
import { Button } from "@/components/shadcn-ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shadcn-ui/card";
import { Input } from "@/components/shadcn-ui/input";
import { Label } from "@/components/shadcn-ui/label";
import { Textarea } from "@/components/shadcn-ui/textarea";
import {
  DATASET_FILE_ACCEPT,
  type SampleDatasetInfo,
  type UploadProgressInfo,
} from "@/lib/api";

export function ProjectForm({
  name,
  description,
  file,
  isSubmitting,
  uploadProgress,
  onCancelUpload,
  usedSlots,
  maxChats,
  samples = [],
  loadingSampleId = null,
  onNameChange,
  onDescriptionChange,
  onFileChange,
  onUseSample,
  onSubmit,
}: {
  name: string;
  description: string;
  file?: File | null;
  isSubmitting: boolean;
  uploadProgress?: UploadProgressInfo | null;
  onCancelUpload?: () => void;
  usedSlots: number;
  maxChats: number;
  samples?: SampleDatasetInfo[];
  loadingSampleId?: string | null;
  onNameChange: (v: string) => void;
  onDescriptionChange: (v: string) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUseSample?: (sampleId: string, sampleName: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const isDisabled =
    isSubmitting || loadingSampleId !== null || usedSlots >= maxChats;

  return (
    <Card className="flex h-full flex-col rounded-2xl border-border/80 bg-card transition-colors hover:border-primary/40 lg:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <FolderPlus className="h-4 w-4 shrink-0 text-primary" />
          <span>New Project</span>
        </CardTitle>
        <CardDescription>
          Upload CSV, Excel, Parquet, image/audio/video, or a .zip bundle (up to
          400 MB).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Project Name (Optional)</Label>
            <Input
              id="name"
              placeholder="e.g. Sales Data 2024 or Hymenoptera CV"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              disabled={isDisabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description (Optional)</Label>
            <Textarea
              id="description"
              placeholder="Brief description..."
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              disabled={isDisabled}
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="file">
              Dataset File <span className="text-primary">*</span>
            </Label>
            <Input
              id="file"
              type="file"
              accept={DATASET_FILE_ACCEPT}
              onChange={onFileChange}
              disabled={isDisabled}
              className="cursor-pointer file:mr-3 file:font-medium file:text-primary"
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
                onCancel={onCancelUpload}
                compact
              />
            )}
          </div>
          <Button type="submit" className="w-full" disabled={isDisabled}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {uploadProgress?.phase === "uploading"
                  ? `Uploading ${Math.round(uploadProgress.percent)}%...`
                  : "Creating..."}
              </>
            ) : (
              <>
                <UploadCloud className="mr-2 h-4 w-4" />
                Upload &amp; Create Project
              </>
            )}
          </Button>
          {samples.length > 0 && onUseSample && usedSlots < maxChats && (
            <div className="space-y-2 border-t pt-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                <Sparkles className="h-3 w-3 text-primary" />
                Or try a sample dataset
              </p>
              <div className="flex flex-wrap gap-1.5">
                {samples.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => onUseSample(sample.id, sample.name)}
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
          {usedSlots >= maxChats && (
            <p className="text-center text-xs text-destructive">
              You have reached the limit of {maxChats} chats.
            </p>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
