import { useCallback, useRef, useState } from "react";
import { type UploadProgressInfo, uploadDatasetFile } from "@/lib/api";
import { handleApiError } from "@/lib/errors";

export function useUploadDataset() {
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState<UploadProgressInfo | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cancelUpload = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsUploading(false);
    setProgress(null);
  }, []);

  const uploadDataset = useCallback(async (projectId: string, file: File) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsUploading(true);
    setError(null);
    setProgress({
      phase: "preparing",
      fileName: file.name,
      loadedBytes: 0,
      totalBytes: file.size,
      percent: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
    });

    try {
      return await uploadDatasetFile(projectId, file, {
        onProgress: (info) => setProgress(info),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError(null);
        throw err;
      }
      const errorMessage = handleApiError(err, "Failed to upload dataset");
      setError(new Error(errorMessage));
      throw err;
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsUploading(false);
      window.setTimeout(() => setProgress(null), 1200);
    }
  }, []);

  return {
    uploadDataset,
    cancelUpload,
    progress,
    isUploading,
    error,
  };
}
