import { useCallback, useState } from "react";
import { uploadDatasetFile } from "@/lib/api";
import { handleApiError } from "@/lib/errors";

export function useUploadDataset() {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const uploadDataset = useCallback(async (projectId: string, file: File) => {
    setIsUploading(true);
    setError(null);

    try {
      return await uploadDatasetFile(projectId, file);
    } catch (err) {
      const errorMessage = handleApiError(err, "Failed to upload dataset");
      setError(new Error(errorMessage));
      throw err;
    } finally {
      setIsUploading(false);
    }
  }, []);

  return {
    uploadDataset,
    isUploading,
    error,
  };
}
