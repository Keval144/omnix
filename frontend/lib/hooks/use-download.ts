import {
  downloadNotebook as downloadNotebookApi,
  downloadNotebookById as downloadNotebookByIdApi,
  getNotebookDownloadUrl,
} from "@/lib/api";
import { handleApiError } from "@/lib/errors";

function triggerBrowserDownload(href: string, filename: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadFile(notebookPath: string): Promise<void> {
  const fallbackName = notebookPath.split("/").pop() || "notebook.ipynb";
  try {
    const presigned = await getNotebookDownloadUrl(notebookPath);
    if (presigned.download_url) {
      triggerBrowserDownload(
        presigned.download_url,
        presigned.filename || fallbackName,
      );
      return;
    }

    const blob = await downloadNotebookApi(notebookPath);
    const url = URL.createObjectURL(blob);
    try {
      triggerBrowserDownload(url, presigned.filename || fallbackName);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (error) {
    handleApiError(error, "Failed to download file");
    throw error;
  }
}

export async function downloadNotebookVersion(
  notebookId: string,
  version: number,
): Promise<void> {
  const fallbackName = `notebook_v${version}.ipynb`;
  try {
    const blob = await downloadNotebookByIdApi(notebookId);
    const url = URL.createObjectURL(blob);
    try {
      triggerBrowserDownload(url, fallbackName);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (error) {
    handleApiError(error, "Failed to download notebook version");
    throw error;
  }
}
