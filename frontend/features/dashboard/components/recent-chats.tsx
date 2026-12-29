"use client";

import { ChevronLeft, ChevronRight, MessageSquare, Search } from "lucide-react";
import { useMemo, useState } from "react";
import {
  EmptyState,
  LoadingSpinner,
} from "@/components/common/loading-spinner";
import { Button } from "@/components/shadcn-ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/shadcn-ui/card";
import { Input } from "@/components/shadcn-ui/input";
import { ProjectCard } from "@/features/dashboard/components/project-card";
import { MAX_CHATS } from "@/features/dashboard/constants";
import type { Project } from "@/lib/api";

type StatusFilter = "all" | "with_dataset" | "with_notebook" | "no_dataset";
const PAGE_SIZE = 5;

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
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (filter === "with_dataset" && !p.dataset_path) return false;
      if (filter === "with_notebook" && !p.notebook_path) return false;
      if (filter === "no_dataset" && p.dataset_path) return false;

      if (!q) return true;
      const displayName = (p.metadata?.name || "").toLowerCase();
      return (
        displayName.includes(q) ||
        p.project_slug.toLowerCase().includes(q) ||
        (p.dataset_file_name || "").toLowerCase().includes(q)
      );
    });
  }, [projects, searchQuery, filter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProjects.length / PAGE_SIZE),
  );
  const safePage = Math.min(page, totalPages);
  const paginatedProjects = filteredProjects.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const filters: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: "all", label: "All", count: projects.length },
    {
      key: "with_dataset",
      label: "Dataset Ready",
      count: projects.filter((p) => Boolean(p.dataset_path)).length,
    },
    {
      key: "with_notebook",
      label: "Notebook Ready",
      count: projects.filter((p) => Boolean(p.notebook_path)).length,
    },
    {
      key: "no_dataset",
      label: "No Dataset",
      count: projects.filter((p) => !p.dataset_path).length,
    },
  ];

  return (
    <Card className="flex h-full flex-col rounded-2xl border-border/80 bg-card transition-colors hover:border-primary/40 lg:col-span-3">
      <CardHeader className="space-y-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <MessageSquare className="h-4 w-4 shrink-0 text-primary" />
            <span>Recent Projects</span>
          </CardTitle>
          <CardDescription>
            {projects.length}/{MAX_CHATS} workspace slots used
          </CardDescription>
        </div>

        {projects.length > 0 && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-primary/80" />
              <Input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by name, slug, or dataset..."
                className="h-9 pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {filters.map((item) => {
                const active = filter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setFilter(item.key);
                      setPage(1);
                    }}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {item.label}{" "}
                    <span className="ml-0.5 opacity-80">({item.count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {isLoading ? (
          <LoadingSpinner />
        ) : projects.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            iconClassName="h-8 w-8 text-primary/70"
            title="No chats yet"
            description="Create your first project!"
          />
        ) : filteredProjects.length === 0 ? (
          <EmptyState
            icon={Search}
            iconClassName="h-8 w-8 text-primary/70"
            title="No matching projects"
            description="Try a different search term or status filter."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col divide-y">
              {paginatedProjects.map((project) => (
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

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                <span>
                  Page {safePage} of {totalPages} ({filteredProjects.length}{" "}
                  projects)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 cursor-pointer px-2"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 cursor-pointer px-2"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
