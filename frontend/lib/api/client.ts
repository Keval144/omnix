import { authClient } from "@/lib/auth/client";
import type {
  ChatHistoryResponse,
  ChatSessionInfo,
  NotebookResponse,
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

export async function authenticatedJsonFetch<T>(
  input: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await authenticatedFetch(input, init);
  return response.json() as Promise<T>;
}

export async function generateNotebook(
  projectId: string,
): Promise<NotebookResponse> {
  const response = await authenticatedFetch("/notebook/generate", {
    method: "POST",
    body: JSON.stringify({ project_id: projectId }),
  });
  return response.json() as Promise<NotebookResponse>;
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

export async function getChatHistory(
  projectId: string,
  cursor?: string,
  limit: number = 20,
): Promise<ChatHistoryResponse> {
  const params = new URLSearchParams({ project_id: projectId });
  if (cursor) params.set("cursor", cursor);
  params.set("limit", limit.toString());

  return authenticatedJsonFetch<ChatHistoryResponse>(
    `/chat/history?${params.toString()}`,
  );
}

export async function getSessionInfo(
  sessionId: string,
): Promise<ChatSessionInfo> {
  return authenticatedJsonFetch<ChatSessionInfo>(
    `/chat/session-info/${sessionId}`,
  );
}
