export type Project = {
  project_id: string;
  project_slug: string;
  dataset_path: string | null;
  dataset_file_name: string | null;
  notebook_path: string | null;
  metadata?: { name?: string; description?: string; tags?: string[] };
  share_token?: string | null;
  is_public?: boolean;
  created_at: string;
  updated_at: string;
};

export type ProjectShareResponse = {
  project_id: string;
  share_token: string | null;
  is_public: boolean;
};

export type SharedNotebookVersionItem = {
  version: number;
  problem_type?: string | null;
  target_column?: string | null;
  created_at: string;
  content: NotebookContent;
};

export type SharedChatMessageItem = {
  role: "user" | "assistant" | string;
  content: string;
  created_at: string;
};

export type SharedProjectResponse = {
  project_name: string;
  notebooks: SharedNotebookVersionItem[];
  messages: SharedChatMessageItem[];
};

export type NotebookMetadata = {
  source_dataset?: string;
  target_column?: string;
  problem_type?: string;
  description?: string;
  instructions?: string;
  [key: string]: unknown;
};

export type NotebookCell = {
  cell_type: "markdown" | "code" | "raw" | string;
  source: string | string[];
  metadata?: Record<string, unknown>;
  outputs?: unknown[];
  execution_count?: number | null;
};

export type NotebookContent = {
  nbformat: number;
  nbformat_minor?: number;
  metadata?: Record<string, unknown>;
  cells: NotebookCell[];
};

export type NotebookGenerateOptions = {
  target_column?: string | null;
  problem_type?: string | null;
  instructions?: string | null;
};

export type NotebookResponse = {
  notebook_id: string;
  project_id: string;
  notebook_path: string;
  version: number;
  notebook_metadata?: NotebookMetadata | null;
  share_token?: string | null;
  is_public?: boolean;
  created_at: string;
};

export type NotebookDetailResponse = NotebookResponse & {
  content: NotebookContent;
};

export type NotebookShareResponse = {
  notebook_id: string;
  share_token: string;
  is_public: boolean;
};

export type SharedNotebookResponse = {
  notebook_id: string;
  project_slug: string;
  project_name?: string | null;
  version: number;
  notebook_metadata?: NotebookMetadata | null;
  dataset_file_name?: string | null;
  dataset_summary?: DatasetSummaryData | null;
  created_at: string;
  content: NotebookContent;
};

export type PublicGalleryItem = {
  notebook_id: string;
  share_token: string;
  project_slug: string;
  project_name?: string | null;
  version: number;
  problem_type?: string | null;
  target_column?: string | null;
  dataset_file_name?: string | null;
  rows?: number | null;
  columns?: number | null;
  created_at: string;
};

export type NotebookHealResponse = {
  cell_index: number;
  patched_source: string;
  explanation: string;
};

export type NotebookDownloadUrlResponse = {
  download_url: string | null;
  filename: string;
  expires_in: number;
};

export type DatasetNumericColumnStats = {
  count: number;
  unique: number;
  mean: number;
  std: number;
  min: number;
  median: number;
  max: number;
};

export type DatasetSummaryData = {
  rows: number;
  columns: number;
  column_names: string[];
  column_types: Record<string, string>;
  missing_values: Record<string, number>;
  sample_rows: Record<string, string | number | boolean | null>[];
  problem_type?: string;
  domain?: string;
  complexity?: string;
  suggested_target_column?: string;
  suggested_target_reason?: string;
  numeric_summary?: Record<string, DatasetNumericColumnStats>;
};

export type DatasetSummaryResponse = {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_size: number;
  file_type: string;
  status: string;
  uploaded_at: string;
  summary: DatasetSummaryData | null;
};

export type DatasetCellValue = string | number | boolean | null;

export type DatasetRowRecord = {
  row_index: number;
  values: Record<string, DatasetCellValue>;
};

export type DatasetRowsResponse = {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_type: string;
  columns: string[];
  column_types: Record<string, string>;
  missing_counts: Record<string, number>;
  total_rows: number;
  filtered_rows: number;
  total_missing_rows: number;
  page: number;
  page_size: number;
  total_pages: number;
  rows: DatasetRowRecord[];
  truncated: boolean;
};

export type DatasetCellEdit = {
  row_index: number;
  column: string;
  value: DatasetCellValue;
};

export type DatasetRowAppend = {
  values: Record<string, DatasetCellValue>;
};

export type DatasetEditRequest = {
  edits?: DatasetCellEdit[];
  delete_rows?: number[];
  add_rows?: DatasetRowAppend[];
};

export type DatasetEditResponse = {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_size: number;
  applied_edits: number;
  deleted_rows: number;
  added_rows: number;
  summary: DatasetSummaryData;
};

export type SampleDatasetInfo = {
  id: string;
  name: string;
  description: string;
  file_name: string;
  rows: number;
  columns: number;
  problem_type: string;
  target_column: string;
};

export type DatasetUploadResponse = {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_path: string;
  file_size: number;
  file_type: string;
  uploaded_at: string;
  summary?: Record<string, unknown> | null;
};

export type DatasetPresignResponse = {
  use_direct_upload: boolean;
  upload_url: string | null;
  storage_key: string | null;
  content_type: string | null;
  expires_in: number;
};

export type ChatMessageResponse = {
  message_id: string;
  session_id: string;
  project_id?: string | null;
  seq_num?: number;
  role: "user" | "assistant";
  status?: "STREAMING" | "COMPLETED" | "FAILED" | "CANCELLED";
  content: string;
  created_at: string;
};

export type ChatHistoryResponse = {
  items: ChatMessageResponse[];
  next_cursor: string | null;
  has_more: boolean;
};

export type ChatSessionInfo = {
  session_id: string;
  project_id: string;
  created_at: string;
  total_tokens_used: number;
  message_count?: number;
  last_message_at?: string | null;
  project_metadata: Record<string, unknown> | null;
};
