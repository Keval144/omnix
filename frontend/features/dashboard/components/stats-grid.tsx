import { CheckCircle2, Clock, FolderOpen } from "lucide-react";
import { StatsCard } from "@/features/dashboard/components/stats-card";
import { MAX_CHATS } from "@/features/dashboard/constants";
import type { Project } from "@/lib/api";

export function StatsGrid({
  usedSlots,
  completedCount,
  recentProject,
}: {
  usedSlots: number;
  completedCount: number;
  recentProject?: Project;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <StatsCard
        title="Chats Used"
        value={usedSlots}
        max={MAX_CHATS}
        icon={FolderOpen}
        description={`${MAX_CHATS - usedSlots} slot${MAX_CHATS - usedSlots !== 1 ? "s" : ""} remaining`}
      />
      <StatsCard
        title="Completed Chats"
        value={completedCount}
        max={MAX_CHATS}
        icon={CheckCircle2}
        description="Chat is complete once dataset + notebook are both present"
        variant="success"
      />
      <StatsCard
        title="Most Recent Chat"
        value={
          recentProject?.metadata?.name ?? recentProject?.project_slug ?? "-"
        }
        icon={Clock}
      />
    </div>
  );
}
