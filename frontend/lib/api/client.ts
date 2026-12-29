import { authClient } from "@/lib/auth/client";
import type {
  ChatHistoryResponse,
  ChatSessionInfo,
  CleaningActionSpec,
  CleaningApplyResponse,
  CleaningAuditResponse,
  CleaningPreviewResponse,
  DatasetAssetsResponse,
  DatasetColumnFilter,
  DatasetEdaResponse,
  DatasetEditRequest,
  DatasetEditResponse,
  DatasetPresignResponse,
  DatasetRowsResponse,
  DatasetSearchMode,
  DatasetSummaryResponse,
  DatasetUploadResponse,
  NotebookDetailResponse,
  NotebookDownloadUrlResponse,
  NotebookGenerateOptions,
  NotebookHealResponse,
  NotebookResponse,
  NotebookShareResponse,
  ProjectShareResponse,
  SampleDatasetInfo,
  SharedNotebookResponse,
  SharedProjectResponse,
  UploadProgressInfo,
} from "./types";

const TOKEN_REFRESH_BUFFER_MS = 30_000;
const FALLBACK_TOKEN_TTL_MS = 5 * 60 * 1000;

let cachedToken: { value: string; expiresAt: number } | null = null;
let pendingTokenRequest: Promise<string> | null = null;

function decodeJwtExpiration(token: string): number {
  try {
    const [, payload] = token.split(".");
    if (!payload) return Date.now() + FALLBACK_TOKEN_TTL_MS;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "=",
    );
    const parsed = JSON.parse(atob(padded)) as { exp?: number };
    return typeof parsed.exp === "number"
      ? parsed.exp * 1000
      : Date.now() + FALLBACK_TOKEN_TTL_MS;
  } catch {
    return Date.now() + FALLBACK_TOKEN_TTL_MS;
  }
}

export function clearAuthTokenCache() {
  cachedToken = null;
  pendingTokenRequest = null;
}

async function getAuthToken(): Promise<string> {
  if (
    cachedToken &&
    Date.now() < cachedToken.expiresAt - TOKEN_REFRESH_BUFFER_MS
  ) {
    return cachedToken.value;
  }

  if (pendingTokenRequest) {
    return pendingTokenRequest;
  }

  pendingTokenRequest = (async () => {
    const { data, error } = await authClient.token();

    if (error || !data?.token) {
      throw new Error(error?.message ?? "Failed to retrieve auth token");
    }

    cachedToken = {
      value: data.token,
      expiresAt: decodeJwtExpiration(data.token),
    };
    return data.token;
  })().finally(() => {
    pendingTokenRequest = null;
  });

  return pendingTokenRequest;
}

function getApiUrl() {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;

  if (!apiUrl) {
    throw new Error("NEXT_PUBLIC_API_URL is not set");
  }

  return apiUrl;
}

export class ApiClientError extends Error {
  status: number;
  response: Response;

  constructor(message: string, response: Response) {
    super(message);
    this.name = "ApiClientError";
    this.status = response.status;
    this.response = response;
  }
}

async function performAuthenticatedRequest(
  input: string,
  init: RequestInit,
  token: string,
) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);

  if (
    init.body &&
    !headers.has("Content-Type") &&
    !(init.body instanceof FormData)
  ) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(`${getApiUrl()}${input}`, {
    ...init,
    headers,
  });
}

export async function authenticatedFetch(
  input: string,
  init: RequestInit = {},
) {
  let token = await getAuthToken();
  let response = await performAuthenticatedRequest(input, init, token);

  if (response.status === 401) {
    clearAuthTokenCache();
    token = await getAuthToken();
    response = await performAuthenticatedRequest(input, init, token);
  }

  if (!response.ok) {
    throw new ApiClientError(
      `API request failed with status ${response.status}`,
      response,
    );
  }

  return response;
}

const inflightJsonGets = new Map<string, Promise<unknown>>();

export async function authenticatedJsonFetch<T>(
  input: string,
  init: RequestInit = {},
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const canCoalesce = method === "GET" && !init.signal && !init.body;

  if (!canCoalesce) {
    const response = await authenticatedFetch(input, init);
    return response.json() as Promise<T>;
  }

  const existing = inflightJsonGets.get(input);
  if (existing) {
    return existing as Promise<T>;
  }

  const pending = (async () => {
    const response = await authenticatedFetch(input, init);
    return (await response.json()) as T;
  })().finally(() => {
    inflightJsonGets.delete(input);
  });

  inflightJsonGets.set(input, pending);
  return pending;
}

export async function generateNotebook(
  projectId: string,
  options?: NotebookGenerateOptions,
): Promise<NotebookResponse> {
  const payload: Record<string, string> = { project_id: projectId };
  if (options?.target_column) payload.target_column = options.target_column;
  if (options?.problem_type) payload.problem_type = options.problem_type;
  if (options?.instructions) payload.instructions = options.instructions;

  const response = await authenticatedFetch("/notebook/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return response.json() as Promise<NotebookResponse>;
}

export async function getProjectNotebooks(
  projectId: string,
): Promise<NotebookResponse[]> {
  return authenticatedJsonFetch<NotebookResponse[]>(
    `/notebook/project/${projectId}`,
    {
      method: "GET",
    },
  );
}

export async function getNotebookDetail(
  notebookId: string,
): Promise<NotebookDetailResponse> {
  return authenticatedJsonFetch<NotebookDetailResponse>(
    `/notebook/${notebookId}`,
    {
      method: "GET",
    },
  );
}

export async function downloadNotebookById(notebookId: string): Promise<Blob> {
  const response = await authenticatedFetch(
    `/notebook/${notebookId}/download`,
    {
      method: "GET",
    },
  );
  return response.blob();
}

export async function getDatasetSummary(
  projectId: string,
): Promise<DatasetSummaryResponse> {
  return authenticatedJsonFetch<DatasetSummaryResponse>(
    `/datasets/${projectId}/summary`,
    {
      method: "GET",
    },
  );
}

export async function getDatasetRows(
  projectId: string,
  options: {
    page?: number;
    pageSize?: number;
    missingOnly?: boolean;
    missingColumn?: string | null;
    search?: string;
    searchMode?: DatasetSearchMode;
    filters?: DatasetColumnFilter[];
    sortBy?: string | null;
    sortDir?: "asc" | "desc";
  } = {},
): Promise<DatasetRowsResponse> {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.pageSize) params.set("page_size", String(options.pageSize));
  if (options.missingOnly) params.set("missing_only", "true");
  if (options.missingColumn)
    params.set("missing_column", options.missingColumn);
  if (options.search?.trim()) {
    params.set("search", options.search.trim());
    if (options.searchMode && options.searchMode !== "contains") {
      params.set("search_mode", options.searchMode);
    }
  }
  if (options.filters && options.filters.length > 0) {
    params.set("filters", JSON.stringify(options.filters));
  }
  if (options.sortBy) params.set("sort_by", options.sortBy);
  if (options.sortDir) params.set("sort_dir", options.sortDir);

  const query = params.toString();
  return authenticatedJsonFetch<DatasetRowsResponse>(
    `/datasets/${projectId}/rows${query ? `?${query}` : ""}`,
    { method: "GET" },
  );
}

export async function editDatasetCells(
  projectId: string,
  payload: DatasetEditRequest,
): Promise<DatasetEditResponse> {
  return authenticatedJsonFetch<DatasetEditResponse>(
    `/datasets/${projectId}/cells`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export async function revertDatasetToOriginal(
  projectId: string,
): Promise<DatasetEditResponse> {
  return authenticatedJsonFetch<DatasetEditResponse>(
    `/datasets/${projectId}/revert`,
    {
      method: "POST",
    },
  );
}

export async function getSampleDatasets(): Promise<SampleDatasetInfo[]> {
  return authenticatedJsonFetch<SampleDatasetInfo[]>("/datasets/samples", {
    method: "GET",
  });
}

export async function loadSampleDataset(
  projectId: string,
  sampleId: string,
): Promise<DatasetUploadResponse> {
  return authenticatedJsonFetch<DatasetUploadResponse>("/datasets/use-sample", {
    method: "POST",
    body: JSON.stringify({ project_id: projectId, sample_id: sampleId }),
  });
}

export async function getNotebookDownloadUrl(
  notebookPath: string,
): Promise<NotebookDownloadUrlResponse> {
  const encodedPath = encodeURIComponent(notebookPath);
  return authenticatedJsonFetch<NotebookDownloadUrlResponse>(
    `/notebook/download-url?notebook_path=${encodedPath}`,
    {
      method: "GET",
    },
  );
}

export async function downloadNotebook(notebookPath: string): Promise<Blob> {
  const encodedPath = encodeURIComponent(notebookPath);
  const response = await authenticatedFetch(
    `/notebook/download?notebook_path=${encodedPath}`,
    {
      method: "GET",
    },
  );
  return response.blob();
}

export async function exportNotebookColab(notebookId: string): Promise<Blob> {
  const response = await authenticatedFetch(
    `/notebook/${notebookId}/export-colab`,
    { method: "GET" },
  );
  return response.blob();
}

export async function getDatasetAssets(
  projectId: string,
  params?: {
    page?: number;
    pageSize?: number;
    label?: string | null;
    flag?: string | null;
    search?: string | null;
    prefix?: string | null;
  },
): Promise<DatasetAssetsResponse> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set("page", String(params.page));
  if (params?.pageSize) qs.set("page_size", String(params.pageSize));
  if (params?.label) qs.set("label", params.label);
  if (params?.flag) qs.set("flag", params.flag);
  if (params?.search) qs.set("search", params.search);
  if (params?.prefix) qs.set("prefix", params.prefix);
  const query = qs.toString();
  return authenticatedJsonFetch<DatasetAssetsResponse>(
    `/datasets/${projectId}/assets${query ? `?${query}` : ""}`,
  );
}

export async function fetchDatasetMediaPreviewBlob(
  projectId: string,
  memberPath?: string | null,
): Promise<Blob> {
  const qs = memberPath ? `?path=${encodeURIComponent(memberPath)}` : "";
  const response = await authenticatedFetch(
    `/datasets/${projectId}/media-preview${qs}`,
    { method: "GET" },
  );
  return response.blob();
}

export async function exportNotebookPython(notebookId: string): Promise<Blob> {
  const response = await authenticatedFetch(
    `/notebook/${notebookId}/export-py`,
    { method: "GET" },
  );
  return response.blob();
}

export async function downloadDatasetBlob(projectId: string): Promise<Blob> {
  const response = await authenticatedFetch(`/datasets/${projectId}/download`, {
    method: "GET",
  });
  return response.blob();
}

export async function shareNotebook(
  notebookId: string,
): Promise<NotebookShareResponse> {
  return authenticatedJsonFetch<NotebookShareResponse>(
    `/notebook/${notebookId}/share`,
    { method: "POST" },
  );
}

export async function revokeNotebookShare(notebookId: string): Promise<void> {
  await authenticatedFetch(`/notebook/${notebookId}/share`, {
    method: "DELETE",
  });
}

export async function enableProjectShare(
  projectId: string,
): Promise<ProjectShareResponse> {
  return authenticatedJsonFetch<ProjectShareResponse>(
    `/projects/${projectId}/share`,
    { method: "POST" },
  );
}

export async function updateProjectMetadata(
  projectId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await authenticatedJsonFetch(`/projects/${projectId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ metadata }),
  });
}

export async function disableProjectShare(
  projectId: string,
): Promise<ProjectShareResponse> {
  return authenticatedJsonFetch<ProjectShareResponse>(
    `/projects/${projectId}/share`,
    { method: "DELETE" },
  );
}

export async function getSharedProject(
  shareToken: string,
): Promise<SharedProjectResponse> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const response = await fetch(
    `${baseUrl.replace(/\/$/, "")}/projects/shared/${encodeURIComponent(shareToken)}`,
    { method: "GET", cache: "no-store" },
  );
  if (!response.ok) {
    throw new ApiClientError(
      "This shared workspace is private or the link has been revoked.",
      response,
    );
  }
  return response.json() as Promise<SharedProjectResponse>;
}

export async function getSharedNotebook(
  shareToken: string,
): Promise<SharedNotebookResponse> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const response = await fetch(
    `${baseUrl.replace(/\/$/, "")}/notebook/shared/${encodeURIComponent(shareToken)}`,
    { method: "GET", cache: "no-store" },
  );
  if (!response.ok) {
    throw new ApiClientError(
      "Shared notebook not found or link has been revoked",
      response,
    );
  }
  return response.json() as Promise<SharedNotebookResponse>;
}

export async function healNotebookCell(
  notebookId: string,
  payload: { cell_index: number; source: string; traceback: string },
): Promise<NotebookHealResponse> {
  return authenticatedJsonFetch<NotebookHealResponse>(
    `/notebook/${notebookId}/heal`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export type UploadDatasetOptions = {
  onProgress?: (progress: UploadProgressInfo) => void;
  signal?: AbortSignal;
};

function createProgressTracker(
  fileName: string,
  totalBytes: number,
  modality: string | undefined,
  onProgress?: (progress: UploadProgressInfo) => void,
) {
  const startTime = Date.now();
  return (phase: UploadProgressInfo["phase"], loadedBytes: number) => {
    if (!onProgress) return;
    const elapsedSec = Math.max((Date.now() - startTime) / 1000, 0.05);
    const speed = phase === "uploading" ? loadedBytes / elapsedSec : 0;
    const remaining = Math.max(totalBytes - loadedBytes, 0);
    const eta = phase === "uploading" && speed > 0 ? remaining / speed : null;
    const percent =
      phase === "done"
        ? 100
        : totalBytes > 0
          ? Math.min(99, (loadedBytes / totalBytes) * 100)
          : 0;
    onProgress({
      phase,
      fileName,
      modality,
      loadedBytes,
      totalBytes,
      percent,
      speedBytesPerSec: speed,
      etaSeconds: eta,
    });
  };
}

function xhrUpload(
  url: string,
  method: "PUT" | "POST",
  body: Document | XMLHttpRequestBodyInit,
  headers: Record<string, string>,
  onBytes: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onBytes(event.loaded, event.total);
      }
    };

    xhr.onload = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve({ status: xhr.status, responseText: xhr.responseText || "" });
    };

    xhr.onerror = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(new Error("Network error during dataset upload."));
    };

    xhr.onabort = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    xhr.send(body);
  });
}

export async function uploadDatasetFile(
  projectId: string,
  file: File,
  options?: UploadDatasetOptions,
): Promise<DatasetUploadResponse> {
  const initialEmit = createProgressTracker(
    file.name,
    file.size,
    undefined,
    options?.onProgress,
  );
  initialEmit("preparing", 0);

  const presign = await authenticatedJsonFetch<DatasetPresignResponse>(
    "/datasets/presign",
    {
      method: "POST",
      body: JSON.stringify({
        project_id: projectId,
        file_name: file.name,
        file_size: file.size,
        content_type: file.type || null,
      }),
      signal: options?.signal,
    },
  );

  const emit = createProgressTracker(
    file.name,
    file.size,
    presign.modality,
    options?.onProgress,
  );

  if (presign.use_direct_upload && presign.upload_url && presign.storage_key) {
    const contentType =
      presign.content_type || file.type || "application/octet-stream";

    if (options?.onProgress) {
      const result = await xhrUpload(
        presign.upload_url,
        "PUT",
        file,
        { "Content-Type": contentType },
        (loaded) => emit("uploading", loaded),
        options.signal,
      );
      if (result.status < 200 || result.status >= 300) {
        throw new Error(
          `Direct object storage upload failed with status ${result.status}`,
        );
      }
    } else {
      const uploadResponse = await fetch(presign.upload_url, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
        signal: options?.signal,
      });

      if (!uploadResponse.ok) {
        throw new ApiClientError(
          `Direct object storage upload failed with status ${uploadResponse.status}`,
          uploadResponse,
        );
      }
    }

    emit("confirming", file.size);
    const confirmed = await authenticatedJsonFetch<DatasetUploadResponse>(
      "/datasets/confirm",
      {
        method: "POST",
        body: JSON.stringify({
          project_id: projectId,
          storage_key: presign.storage_key,
          file_name: file.name,
          file_size: file.size,
        }),
        signal: options?.signal,
      },
    );
    emit("done", file.size);
    return confirmed;
  }

  const formData = new FormData();
  formData.append("project_id", projectId);
  formData.append("file", file);

  if (options?.onProgress) {
    const token = await getAuthToken();
    const baseUrl = (
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
    ).replace(/\/$/, "");
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const result = await xhrUpload(
      `${baseUrl}/datasets/upload`,
      "POST",
      formData,
      headers,
      (loaded) => emit("uploading", loaded),
      options.signal,
    );
    if (result.status < 200 || result.status >= 300) {
      let detail = `Upload failed with status ${result.status}`;
      try {
        const parsed = JSON.parse(result.responseText);
        if (parsed?.detail) detail = String(parsed.detail);
      } catch {
        // ignore parse failure
      }
      throw new Error(detail);
    }
    emit("done", file.size);
    return JSON.parse(result.responseText) as DatasetUploadResponse;
  }

  return authenticatedJsonFetch<DatasetUploadResponse>("/datasets/upload", {
    method: "POST",
    body: formData,
    signal: options?.signal,
  });
}

export async function getDatasetEda(
  projectId: string,
  options?: { targetColumn?: string | null; includeAi?: boolean },
): Promise<DatasetEdaResponse> {
  const params = new URLSearchParams();
  if (options?.targetColumn) params.set("target_column", options.targetColumn);
  if (options?.includeAi === false) params.set("include_ai", "false");
  const qs = params.toString();
  return authenticatedJsonFetch<DatasetEdaResponse>(
    `/datasets/${projectId}/eda${qs ? `?${qs}` : ""}`,
  );
}

export async function getSharedDatasetEda(
  shareToken: string,
  options?: { targetColumn?: string | null; includeAi?: boolean },
): Promise<DatasetEdaResponse> {
  const params = new URLSearchParams();
  if (options?.targetColumn) params.set("target_column", options.targetColumn);
  if (options?.includeAi === false) params.set("include_ai", "false");
  const qs = params.toString();
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const response = await fetch(
    `${baseUrl.replace(/\/$/, "")}/datasets/shared/${encodeURIComponent(shareToken)}/eda${qs ? `?${qs}` : ""}`,
    { method: "GET", cache: "no-store" },
  );
  if (!response.ok) {
    throw new ApiClientError(
      "Shared EDA report is unavailable or private.",
      response,
    );
  }
  return (await response.json()) as DatasetEdaResponse;
}

export async function getChatHistory(
  projectId: string,
  cursor?: string,
  limit: number = 20,
  signal?: AbortSignal,
): Promise<ChatHistoryResponse> {
  const params = new URLSearchParams({ project_id: projectId });
  if (cursor) params.set("cursor", cursor);
  params.set("limit", limit.toString());

  return authenticatedJsonFetch<ChatHistoryResponse>(
    `/chat/history?${params.toString()}`,
    { signal },
  );
}

export async function getSessionInfo(
  sessionId: string,
): Promise<ChatSessionInfo> {
  return authenticatedJsonFetch<ChatSessionInfo>(
    `/chat/session-info/${sessionId}`,
  );
}

export async function getCleaningAudit(
  projectId: string,
): Promise<CleaningAuditResponse> {
  return authenticatedJsonFetch<CleaningAuditResponse>(
    `/datasets/${projectId}/cleaning/audit`,
  );
}

export async function previewDatasetCleaning(
  projectId: string,
  action: CleaningActionSpec,
): Promise<CleaningPreviewResponse> {
  return authenticatedJsonFetch<CleaningPreviewResponse>(
    `/datasets/${projectId}/cleaning/preview`,
    {
      method: "POST",
      body: JSON.stringify(action),
    },
  );
}

export async function applyDatasetCleaning(
  projectId: string,
  action: CleaningActionSpec,
): Promise<CleaningApplyResponse> {
  return authenticatedJsonFetch<CleaningApplyResponse>(
    `/datasets/${projectId}/cleaning/apply`,
    {
      method: "POST",
      body: JSON.stringify(action),
    },
  );
}
