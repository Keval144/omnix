import { MessageSquare } from "lucide-react";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shadcn-ui/card";
import { ProjectCard } from "@/features/dashboard/components/project-card";
import { MAX_CHATS } from "@/features/dashboard/constants";
import type { Project } from "@/lib/api";

export function RecentChatsCard({
  projects,
  isLoading,
  generatingId,
  onGenerateNotebook,
  onDownload,
  onRename,
  onDelete,
}: {
  projects: Project[];
  isLoading: boolean;
  generatingId: string | null;
  onGenerateNotebook: (id: string) => void;
  onDownload: (path: string) => void;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  return (
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5" /> Recent Chats
        </CardTitle>
        <CardDescription>Your last {MAX_CHATS} chat projects</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <LoadingSpinner />
        ) : projects.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No chats yet"
            description="Create your first project!"
          />
        ) : (
          <div className="flex flex-col divide-y">
            {projects.map((project) => (
              <ProjectCard
                key={project.project_id}
                project={project}
                isGenerating={generatingId === project.project_id}
                onGenerateNotebook={onGenerateNotebook}
                onDownload={onDownload}
                onRename={onRename}
                onDelete={onDelete}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
