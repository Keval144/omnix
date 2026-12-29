"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ProjectForm } from "@/features/dashboard/components/project-form";
import { RecentChatsCard } from "@/features/dashboard/components/recent-chats";
import { StatsGrid } from "@/features/dashboard/components/stats-grid";
import { MAX_CHATS } from "@/features/dashboard/constants";
import { trackEvent } from "@/lib/analytics";
import { loadSampleDataset } from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import {
  createProject,
  deleteProject,
  downloadFile,
  generateNotebookAction,
  renameProject,
  useProjects,
  useSampleDatasets,
} from "@/lib/hooks";

export function DashboardView() {
  const router = useRouter();
  const { projects, isLoading, refresh } = useProjects();
  const { samples } = useSampleDatasets(projects.length < MAX_CHATS);

  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);

  const completedCount = projects.filter(
    (p) => p.dataset_path && p.notebook_path,
  ).length;
  const recentProjects = projects.slice(0, MAX_CHATS);
  const usedSlots = projects.length;
  const recentProject = recentProjects[0];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) setFile(e.target.files[0]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      toast.error("Please select a file to upload");
      return;
    }

    setIsSubmitting(true);
    try {
      const project = await createProject(name, description, file);
      trackEvent("project_created", {
        source: "dashboard",
        has_initial_file: true,
      });
      toast.success("Project created successfully!");
      refresh();
      router.push(`/dashboard/chat?project_id=${project.project_id}`);
    } catch (error) {
      handleApiError(error, "Failed to create project");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUseSample = async (sampleId: string, sampleName: string) => {
    setLoadingSampleId(sampleId);
    try {
      const project = await createProject(
        name.trim() || sampleName,
        description,
      );
      await loadSampleDataset(project.project_id, sampleId);
      trackEvent("project_created", {
        source: "dashboard",
        has_initial_file: true,
      });
      trackEvent("sample_dataset_loaded", { sample_id: sampleId });
      toast.success(`Loaded ${sampleName}!`);
      refresh();
      router.push(`/dashboard/chat?project_id=${project.project_id}`);
    } catch (error) {
      handleApiError(error, "Failed to launch sample project");
    } finally {
      setLoadingSampleId(null);
    }
  };

  const handleGenerateNotebook = async (projectId: string) => {
    setGeneratingId(projectId);
    try {
      await generateNotebookAction(projectId);
      toast.success("Notebook generated successfully!");
      refresh();
    } catch (error) {
      handleApiError(error, "Failed to generate notebook");
    } finally {
      setGeneratingId(null);
    }
  };

  const handleDownload = async (notebookPath: string) => {
    try {
      await downloadFile(notebookPath);
    } catch {
      // Error handled in downloadFile
    }
  };

  const handleRename = async (projectId: string, nextName: string) => {
    try {
      await renameProject(projectId, nextName);
      toast.success("Project renamed");
    } catch (error) {
      handleApiError(error, "Failed to rename project");
      throw error;
    }
  };

  const handleDelete = async (projectId: string) => {
    try {
      await deleteProject(projectId);
      toast.success("Project deleted");
    } catch (error) {
      handleApiError(error, "Failed to delete project");
      throw error;
    }
  };

  return (
    <div className="flex-1 min-h-0 space-y-4 overflow-y-auto p-3 pt-4 sm:space-y-6 sm:p-6 sm:pt-6 lg:p-8">
      <div>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Dashboard
        </h2>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
          Manage your datasets, notebooks, and active workspaces.
        </p>
      </div>

      <StatsGrid
        projects={projects}
        usedSlots={usedSlots}
        completedCount={completedCount}
        recentProject={recentProject}
      />

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-5">
        <ProjectForm
          name={name}
          description={description}
          isSubmitting={isSubmitting}
          usedSlots={usedSlots}
          maxChats={MAX_CHATS}
          samples={samples}
          loadingSampleId={loadingSampleId}
          onNameChange={setName}
          onDescriptionChange={setDescription}
          onFileChange={handleFileChange}
          onUseSample={handleUseSample}
          onSubmit={handleSubmit}
        />

        <RecentChatsCard
          projects={recentProjects}
          isLoading={isLoading}
          generatingId={generatingId}
          onGenerateNotebook={handleGenerateNotebook}
          onDownload={handleDownload}
          onRename={handleRename}
          onDelete={handleDelete}
        />
      </div>
    </div>
  );
}
