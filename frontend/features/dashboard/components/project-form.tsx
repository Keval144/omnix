import { Loader2, UploadCloud } from "lucide-react";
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

export function ProjectForm({
  name,
  description,
  isSubmitting,
  usedSlots,
  maxChats,
  onNameChange,
  onDescriptionChange,
  onFileChange,
  onSubmit,
}: {
  name: string;
  description: string;
  isSubmitting: boolean;
  usedSlots: number;
  maxChats: number;
  onNameChange: (v: string) => void;
  onDescriptionChange: (v: string) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const isDisabled = isSubmitting || usedSlots >= maxChats;

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>New Project</CardTitle>
        <CardDescription>Upload a dataset to start a new chat.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Project Name (Optional)</Label>
            <Input
              id="name"
              placeholder="e.g. Sales Data 2024"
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
              Dataset File <span className="text-red-500">*</span>
            </Label>
            <Input
              id="file"
              type="file"
              onChange={onFileChange}
              disabled={isDisabled}
              className="cursor-pointer"
            />
          </div>
          <Button type="submit" className="w-full" disabled={isDisabled}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                <UploadCloud className="mr-2 h-4 w-4" />
                Upload &amp; Create Project
              </>
            )}
          </Button>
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
