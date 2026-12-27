import useSWR, { mutate } from "swr";
import {
  authenticatedFetch,
  authenticatedJsonFetch,
  type Project,
  uploadDatasetFile,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";

const PROJECTS_KEY = "projects";

const fetchProjects = () => authenticatedJsonFetch<Project[]>(`/projects`);

export function useProjects() {
  const { data, isLoading, error } = useSWR<Project[]>(
    PROJECTS_KEY,
    fetchProjects,
    { revalidateOnFocus: false, dedupingInterval: 60000 },
  );

  return {
    projects: data ?? [],
    isLoading,
    error,
    refresh: () => mutate(PROJECTS_KEY),
  };
}

export function useProject(projectId: string | null) {
  const { data, isLoading, error } = useSWR<Project | null>(
    projectId ? `project-${projectId}` : null,
    () => authenticatedJsonFetch<Project>(`/projects/${projectId}`),
    { revalidateOnFocus: false, dedupingInterval: 30000 },
  );

  return {
    project: data,
    isLoading,
    error,
    refresh: () => projectId && mutate(`project-${projectId}`),
  };
}

export async function createProject(
  name: string,
  description: string,
  file?: File,
) {
  const tempId = `temp-${Date.now()}`;
  const optimisticProject: Project = {
    project_id: tempId,
    project_slug: "creating...",
    dataset_path: null,
    dataset_file_name: null,
    notebook_path: null,
    metadata: { name: name || file?.name, description, tags: [] },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  mutate(
    PROJECTS_KEY,
    (current: Project[] = []) => [...current, optimisticProject],
    false,
  );

  try {
    const projectRes = await authenticatedJsonFetch<{ project_id: string }>(
      "/projects",
      {
        method: "POST",
        body: JSON.stringify({
          metadata: { name: name || file?.name, description, tags: [] },
        }),
      },
    );

    if (file) {
      await uploadDatasetFile(projectRes.project_id, file);
    }

    mutate(PROJECTS_KEY);
    return projectRes;
  } catch (error) {
    mutate(PROJECTS_KEY);
    throw new Error(handleApiError(error, "Failed to create project"));
  }
}

export async function renameProject(
  projectId: string,
  name: string,
  description?: string,
) {
  mutate(
    PROJECTS_KEY,
    (current: Project[] = []) =>
      current.map((p) =>
        p.project_id === projectId
          ? {
              ...p,
              metadata: {
                ...p.metadata,
                name,
                ...(description !== undefined ? { description } : {}),
              },
            }
          : p,
      ),
    false,
  );

  try {
    const updated = await authenticatedJsonFetch<Project>(
      `/projects/${projectId}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          metadata: {
            name,
            ...(description !== undefined ? { description } : {}),
          },
        }),
      },
    );
    mutate(PROJECTS_KEY);
    mutate(`project-${projectId}`, updated, false);
    return updated;
  } catch (error) {
    mutate(PROJECTS_KEY);
    throw new Error(handleApiError(error, "Failed to rename project"));
  }
}

export async function deleteProject(projectId: string) {
  mutate(
    PROJECTS_KEY,
    (current: Project[] = []) =>
      current.filter((p) => p.project_id !== projectId),
    false,
  );

  try {
    await authenticatedFetch(`/projects/${projectId}`, {
      method: "DELETE",
    });
    mutate(PROJECTS_KEY);
    mutate(`project-${projectId}`, null, false);
  } catch (error) {
    mutate(PROJECTS_KEY);
    throw new Error(handleApiError(error, "Failed to delete project"));
  }
}

export async function generateNotebookAction(projectId: string) {
  try {
    const response = await authenticatedJsonFetch<{
      notebook_id: string;
      notebook_path: string;
    }>("/notebook/generate", {
      method: "POST",
      body: JSON.stringify({ project_id: projectId }),
    });
    return response;
  } catch (error) {
    throw new Error(handleApiError(error, "Failed to generate notebook"));
  }
}
