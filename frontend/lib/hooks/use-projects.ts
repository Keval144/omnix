import useSWR, { mutate, preload } from "swr";
import {
  getCachedRows,
  invalidateRowsCacheForProject,
  setCachedRows,
} from "@/features/chat/components/spreadsheet-cache";
import {
  authenticatedFetch,
  authenticatedJsonFetch,
  type DatasetSummaryResponse,
  generateNotebook,
  getDatasetRows,
  getDatasetSummary,
  getProjectNotebooks,
  getSampleDatasets,
  type NotebookGenerateOptions,
  type NotebookResponse,
  type Project,
  type SampleDatasetInfo,
  type UploadDatasetOptions,
  uploadDatasetFile,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";
import { invalidateChatMemoryCache, prefetchChatHistory } from "./use-chat";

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
  uploadOptions?: UploadDatasetOptions,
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
      await uploadDatasetFile(projectRes.project_id, file, uploadOptions);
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
    invalidateChatMemoryCache(projectId);
    invalidateRowsCacheForProject(projectId);
    mutate(PROJECTS_KEY);
    mutate(`project-${projectId}`, null, false);
  } catch (error) {
    mutate(PROJECTS_KEY);
    throw new Error(handleApiError(error, "Failed to delete project"));
  }
}

export function useDatasetSummary(projectId: string | null, enabled = true) {
  const { data, isLoading, error } = useSWR<DatasetSummaryResponse | null>(
    projectId && enabled ? `dataset-summary-${projectId}` : null,
    () => (projectId ? getDatasetSummary(projectId) : null),
    { revalidateOnFocus: false, dedupingInterval: 15000 },
  );

  return {
    dataset: data ?? null,
    isLoading,
    error,
    refresh: () => projectId && mutate(`dataset-summary-${projectId}`),
  };
}

export function useSampleDatasets(enabled = true) {
  const { data, isLoading, error } = useSWR<SampleDatasetInfo[]>(
    enabled ? "sample-datasets" : null,
    getSampleDatasets,
    { revalidateOnFocus: false, dedupingInterval: 300000 },
  );

  return {
    samples: data ?? [],
    isLoading,
    error,
  };
}

export function useProjectNotebooks(projectId: string | null) {
  const { data, isLoading, error } = useSWR<NotebookResponse[]>(
    projectId ? `project-notebooks-${projectId}` : null,
    () => (projectId ? getProjectNotebooks(projectId) : []),
    { revalidateOnFocus: false, dedupingInterval: 10000 },
  );

  return {
    notebooks: data ?? [],
    isLoading,
    error,
    refresh: () => projectId && mutate(`project-notebooks-${projectId}`),
  };
}

const prefetchedProjectIds = new Set<string>();

/** Warm SWR cache for a project workspace on link hover/focus/touch. */
export function prefetchProjectWorkspace(
  projectId: string,
  hasDataset = false,
) {
  if (!projectId || prefetchedProjectIds.has(projectId)) return;
  if (typeof navigator !== "undefined") {
    const conn = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (conn?.saveData) return;
  }
  prefetchedProjectIds.add(projectId);
  void preload(`project-${projectId}`, () =>
    authenticatedJsonFetch<Project>(`/projects/${projectId}`),
  );
  void preload(`project-notebooks-${projectId}`, () =>
    getProjectNotebooks(projectId),
  );
  prefetchChatHistory(projectId);
  if (hasDataset) {
    void preload(`dataset-summary-${projectId}`, () =>
      getDatasetSummary(projectId),
    );
    const defaultRowsKey = `${projectId}::${JSON.stringify({
      page: 1,
      pageSize: 50,
      missingOnly: false,
      missingColumn: "",
      searchQuery: "",
      searchMode: "contains",
      columnFilters: [],
      sortBy: "",
      sortDir: "asc",
    })}`;
    if (!getCachedRows(defaultRowsKey)) {
      void getDatasetRows(projectId, { page: 1, pageSize: 50 })
        .then((data) => setCachedRows(defaultRowsKey, data))
        .catch(() => {
          // Best-effort prefetch
        });
    }
  }
  window.setTimeout(() => {
    prefetchedProjectIds.delete(projectId);
  }, 30_000);
}

export async function generateNotebookAction(
  projectId: string,
  options?: NotebookGenerateOptions,
) {
  try {
    const response = await generateNotebook(projectId, options);
    mutate(`project-notebooks-${projectId}`);
    mutate(`project-${projectId}`);
    return response;
  } catch (error) {
    throw new Error(handleApiError(error, "Failed to generate notebook"));
  }
}
