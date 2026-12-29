"use client";

import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileCode2,
  FolderOpen,
  Share2,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { StatsCard } from "@/features/dashboard/components/stats-card";
import { MAX_CHATS } from "@/features/dashboard/constants";
import type { Project } from "@/lib/api";
import { prefetchProjectWorkspace } from "@/lib/hooks";

function formatRelativeTime(iso: string | undefined): string {
  if (!iso) return "No activity yet";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "—";
  const mins = Math.floor((Date.now() - ts) / 60_000);
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `Updated ${days}d ago`;
  return `Updated ${new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

export function StatsGrid({
  projects,
  usedSlots,
  completedCount,
  recentProject,
}: {
  projects: Project[];
  usedSlots: number;
  completedCount: number;
  recentProject?: Project;
}) {
  const datasetCount = projects.filter((p) => Boolean(p.dataset_path)).length;
  const notebookCount = projects.filter((p) => Boolean(p.notebook_path)).length;
  const publicCount = projects.filter((p) => Boolean(p.is_public)).length;
  const awaitingDataset = projects.filter((p) => !p.dataset_path).length;
  const awaitingNotebook = projects.filter(
    (p) => Boolean(p.dataset_path) && !p.notebook_path,
  ).length;

  const datasetPct = usedSlots > 0 ? (datasetCount / usedSlots) * 100 : 0;
  const completionPct = usedSlots > 0 ? (completedCount / usedSlots) * 100 : 0;
  const publicPct = usedSlots > 0 ? (publicCount / usedSlots) * 100 : 0;
  const remaining = Math.max(0, MAX_CHATS - usedSlots);

  const taskCounts = new Map<string, number>();
  for (const p of projects) {
    const t = p.metadata?.problem_type?.trim();
    if (!t) continue;
    taskCounts.set(t, (taskCounts.get(t) ?? 0) + 1);
  }
  const tasks = [...taskCounts.entries()].sort((a, b) => b[1] - a[1]);

  const latestLabel =
    recentProject?.metadata?.name ||
    recentProject?.project_slug ||
    "Latest project";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatsCard
          title="Workspace Slots"
          value={usedSlots}
          max={MAX_CHATS}
          icon={FolderOpen}
          description={`${remaining} slot${remaining === 1 ? "" : "s"} remaining`}
        />
        <StatsCard
          title="Datasets Ready"
          value={datasetCount}
          progress={datasetPct}
          icon={Database}
          description={
            usedSlots > 0
              ? `${Math.round(datasetPct)}% of projects have data`
              : "Upload CSV, Excel, or .zip to begin"
          }
        />
        <StatsCard
          title="Notebooks Generated"
          value={notebookCount}
          progress={completionPct}
          icon={FileCode2}
          description={
            usedSlots > 0
              ? `${completedCount} complete (${Math.round(completionPct)}%)`
              : "Generate exportable .ipynb"
          }
        />
        <StatsCard
          title="Public Shares"
          value={publicCount}
          progress={publicPct}
          icon={Share2}
          description={formatRelativeTime(recentProject?.updated_at)}
        />
      </div>

      {projects.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
              Pipeline
            </span>
            <span>
              <strong className="font-mono text-foreground">
                {awaitingDataset}
              </strong>{" "}
              need dataset
            </span>
            <span>
              <strong className="font-mono text-foreground">
                {awaitingNotebook}
              </strong>{" "}
              ready for notebook
            </span>
            <span>
              <strong className="font-mono text-primary">
                {completedCount}
              </strong>{" "}
              complete
            </span>

            {tasks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-border/70 sm:border-l sm:pl-4">
                <Sparkles className="h-3 w-3 text-primary" />
                {tasks.map(([task, count]) => (
                  <span
                    key={task}
                    className="rounded-full border border-border/80 bg-muted/45 px-2.5 py-0.5 font-mono text-[10.5px] text-foreground"
                  >
                    {task}{" "}
                    <span className="text-muted-foreground">({count})</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {recentProject && (
            <Link
              href={`/dashboard/chat?project_id=${recentProject.project_id}`}
              onPointerEnter={() =>
                prefetchProjectWorkspace(
                  recentProject.project_id,
                  Boolean(recentProject.dataset_path),
                )
              }
              onFocus={() =>
                prefetchProjectWorkspace(
                  recentProject.project_id,
                  Boolean(recentProject.dataset_path),
                )
              }
              onTouchStart={() =>
                prefetchProjectWorkspace(
                  recentProject.project_id,
                  Boolean(recentProject.dataset_path),
                )
              }
              className="group inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border/80 bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:bg-primary/10 hover:text-primary"
            >
              <span className="max-w-[160px] truncate">
                Resume {latestLabel}
              </span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
