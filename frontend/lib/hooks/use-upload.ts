import { useCallback, useRef, useState } from "react";
import { type UploadProgressInfo, uploadDatasetFile } from "@/lib/api";
import { handleApiError } from "@/lib/errors";

export function useUploadDataset() {
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState<UploadProgressInfo | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  const cancelUpload = useCallback(() => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setIsUploading(false);
    setProgress(null);
  }, []);

  const uploadDataset = useCallback(async (projectId: string, file: File) => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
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
      resetTimerRef.current = window.setTimeout(() => {
        setProgress(null);
        resetTimerRef.current = null;
      }, 1200);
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
