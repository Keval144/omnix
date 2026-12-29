export type Project = {
  project_id: string;
  project_slug: string;
  dataset_path: string | null;
  dataset_file_name: string | null;
  notebook_path: string | null;
  metadata?: {
    name?: string;
    description?: string;
    tags?: string[];
    notebook_preferences?: string[];
    target_column?: string | null;
    problem_type?: string | null;
  };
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
  status?: string | null;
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

export type DatasetModality =
  | "tabular"
  | "array"
  | "image"
  | "audio"
  | "video"
  | "archive";

export const DATASET_FILE_ACCEPT =
  ".csv,.xls,.xlsx,.parquet,.jsonl,.npy,.npz,.h5,.zip,.png,.jpg,.jpeg,.webp,.wav,.flac,.mp3,.ogg,.m4a,.mp4,.mov,.webm,.mkv";

export const MAX_COMPLEX_UPLOAD_BYTES = 400 * 1024 * 1024; // 400 MiB

export type UploadPhase = "preparing" | "uploading" | "confirming" | "done";

export type UploadProgressInfo = {
  phase: UploadPhase;
  fileName: string;
  modality?: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
};

export type DatasetAssetItem = {
  asset_id: string;
  name: string;
  path: string;
  modality: string;
  label?: string | null;
  size_bytes: number;
  width?: number | null;
  height?: number | null;
  channels?: number | null;
  duration_s?: number | null;
  sample_rate?: number | null;
  fps?: number | null;
  codec?: string | null;
  flags: string[];
  metadata: Record<string, unknown>;
};

export type DatasetAssetsResponse = {
  dataset_id: string;
  project_id: string;
  modality: string;
  total_assets: number;
  filtered_assets: number;
  page: number;
  page_size: number;
  total_pages: number;
  labels: Record<string, number>;
  folders?: Record<string, number>;
  assets: DatasetAssetItem[];
};

export type DatasetSummaryData = {
  rows: number;
  columns: number;
  column_names?: string[];
  column_types?: Record<string, string>;
  missing_values?: Record<string, number>;
  sample_rows?: Record<string, string | number | boolean | null>[];
  problem_type?: string;
  domain?: string;
  modality?: string;
  complexity?: string;
  suggested_target_column?: string;
  suggested_target_reason?: string;
  numeric_summary?: Record<string, DatasetNumericColumnStats>;
  // Complex / multimodal fields
  asset_count?: number;
  class_distribution?: Record<string, number>;
  corrupt_count?: number;
  duplicate_count?: number;
  top_resolutions?: Record<string, number>;
  resolution_stats?: Record<string, number | null>;
  formats?: Record<string, number>;
  total_duration_s?: number;
  duration_stats?: Record<string, number | null>;
  sample_rates?: Record<string, number>;
  channels?: Record<string, number>;
  codecs?: Record<string, number>;
  clipping_count?: number;
  silent_count?: number;
  avg_fps?: number | null;
  vfr_count?: number;
  no_audio_count?: number;
  estimated_vram_mb?: number;
  dtype_summary?: Record<string, number>;
  arrays?: Array<{
    name: string;
    shape: number[];
    dtype: string;
    elements: number;
    nan_count: number;
    inf_count: number;
    min: number | null;
    max: number | null;
    mean: number | null;
    std: number | null;
    estimated_vram_mb: number;
  }>;
  advisor?: {
    recommendation: "neural_network" | "gbdt_first" | string;
    confidence: string;
    suggested_models: string[];
    reasons: string[];
  };
  suggested_models?: string[];
  archive_stats?: {
    file_count: number;
    total_compressed_bytes: number;
    total_uncompressed_bytes: number;
    metadata_entries: string[];
  };
  warnings?: string[];
};

export type DatasetSummaryResponse = {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_size: number;
  file_type: string;
  modality?: string;
  asset_count?: number | null;
  manifest_path?: string | null;
  status: string;
  uploaded_at: string;
  summary: DatasetSummaryData | null;
  can_revert?: boolean;
};

export type DatasetCellValue = string | number | boolean | null;

export type DatasetRowRecord = {
  row_index: number;
  values: Record<string, DatasetCellValue>;
};

export type DatasetSearchMode = "contains" | "exact" | "regex";

export type DatasetFilterOp =
  | "contains"
  | "equals"
  | "not_equals"
  | "starts_with"
  | "in"
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "is_missing"
  | "is_not_missing";

export type DatasetColumnFilter = {
  column: string;
  op: DatasetFilterOp;
  value?: string;
  value2?: string;
  values?: string[];
};

export type DatasetRowsResponse = {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_type: string;
  columns: string[];
  column_types: Record<string, string>;
  missing_counts: Record<string, number>;
  column_values?: Record<string, string[]>;
  total_rows: number;
  filtered_rows: number;
  total_missing_rows: number;
  page: number;
  page_size: number;
  total_pages: number;
  rows: DatasetRowRecord[];
  truncated: boolean;
  can_revert?: boolean;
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
  can_revert?: boolean;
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
  modality?: string;
  asset_count?: number | null;
  manifest_path?: string | null;
  uploaded_at: string;
  summary?: Record<string, unknown> | null;
};

export type DatasetPresignResponse = {
  use_direct_upload: boolean;
  upload_url: string | null;
  storage_key: string | null;
  content_type: string | null;
  expires_in: number;
  modality?: string;
  max_upload_bytes?: number;
};

export type DatasetQueryResult = {
  operation: string;
  label?: string;
  answer_headline?: string;
  sql?: string;
  pandas_code?: string;
  total_rows?: number;
  matching_rows?: number | null;
  match_pct?: number | null;
  logic?: string;
  filters?: string[];
  column?: string | null;
  columns?: string[];
  unique_count?: number;
  missing_count?: number;
  missing_pct?: number;
  missing_by_column?: Record<string, { count: number; pct: number }>;
  value_counts?: { value: unknown; count: number; pct: number }[];
  summary?: Record<string, unknown>;
  sample_rows?: Record<string, unknown>[];
  row_count?: number;
  truncated?: boolean;
  duration_ms?: number;
  error?: string;
};

export type ExperimentResultsPayload = Record<string, unknown> & {
  rows_used?: number;
  runtime_ms?: number;
  target_column?: string;
};

export type ChatMessageMetadata = {
  notebook_action?: {
    next_version: number;
    title: string;
    summary: string;
    instructions?: string | null;
    preferences?: string[];
    target_column?: string | null;
    problem_type?: string | null;
  };
  preference_update?: {
    added: string[];
    removed: string[];
  };
  sources?: {
    doc_id: string;
    title: string;
    score?: number;
  }[];
  project_task_updated?: {
    target_column?: string | null;
    problem_type?: string | null;
  };
  dataset_queries?: DatasetQueryResult[];
  experiment_results?: ExperimentResultsPayload;
};

export type ChatMessageResponse = {
  message_id: string;
  session_id: string;
  project_id?: string | null;
  seq_num?: number;
  role: "user" | "assistant";
  status?: "STREAMING" | "COMPLETED" | "FAILED" | "CANCELLED";
  content: string;
  metadata?: ChatMessageMetadata | null;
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

export type EdaTopValue = {
  value: string;
  count: number;
  pct: number;
};

export type EdaColumnProfile = {
  name: string;
  dtype: string;
  semantic_type:
    | "numeric"
    | "binary"
    | "categorical"
    | "datetime"
    | "id"
    | "text";
  non_null_count: number;
  missing_count: number;
  missing_pct: number;
  unique_count: number;
  cardinality_pct: number;
  zero_count: number | null;
  skewness: number | null;
  outlier_count: number;
  min: number | null;
  q25: number | null;
  median: number | null;
  mean: number | null;
  std: number | null;
  q75: number | null;
  max: number | null;
  top_values: EdaTopValue[];
  recommended_action: string;
};

export type EdaCorrelationBlock = {
  columns: string[];
  matrix: number[][];
  top_target_correlations: { column: string; r: number }[];
  multicollinear_pairs: { col_a: string; col_b: string; r: number }[];
};

export type EdaTargetDistribution = {
  column: string | null;
  kind: "classification" | "regression" | "empty" | "unknown";
  total?: number;
  unique_count?: number;
  classes: { label: string; count: number; pct: number }[];
  imbalance_ratio: number | null;
  min?: number | null;
  median?: number | null;
  mean?: number | null;
  std?: number | null;
  max?: number | null;
  skewness?: number | null;
};

export type EdaInsight = {
  severity: "ok" | "info" | "warn";
  title: string;
  detail: string;
  action: string;
};

export type EdaDecisionCard = {
  topic: string;
  choice: string;
  why: string;
  where: string;
  pros: string[];
  cons: string[];
};

export type EdaModelCard = {
  name: string;
  when_to_use: string;
  pros: string[];
  cons: string[];
};

export type DatasetEdaResponse = {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_size?: number;
  modality?: string;
  is_complex_modality?: boolean;
  rows: number;
  columns: number;
  delimiter?: string | null;
  truncated: boolean;
  duplicate_rows: number;
  duplicate_pct: number;
  memory_kb: number;
  total_missing_cells: number;
  completeness_pct: number;
  problem_type: string;
  domain: string;
  complexity: string;
  target_column: string | null;
  target_reason: string | null;
  class_distribution?: Record<string, number>;
  modality_metrics?: Record<string, unknown>;
  target_distribution: EdaTargetDistribution;
  column_profiles: EdaColumnProfile[];
  correlation: EdaCorrelationBlock;
  insights: EdaInsight[];
  technical_analysis: {
    summary: string;
    recommendation?: string;
    source: "ai" | "deterministic";
    tokens_used: number;
    hidden_risks?: string[];
    next_experiments?: string[];
    decisions: EdaDecisionCard[];
    models: EdaModelCard[];
  };
  quizzes?: {
    question: string;
    options: string[];
    answerIndex: number;
    explanation: string;
  }[];
  formulas?: {
    term: string;
    formula: string;
    note: string;
  }[];
  sample_rows: Record<string, string | number | boolean | null>[];
};

export type CleaningActionSpec = {
  op: string;
  column?: string | null;
  params?: Record<string, unknown>;
};

export type DataTrapItem = {
  id: string;
  severity: "error" | "warn" | "info";
  category: string;
  column?: string | null;
  title: string;
  detail: string;
  affected_rows: number;
  affected_pct: number;
  suggested_action?: CleaningActionSpec | null;
};

export type CleaningRecipeStep = {
  op: string;
  column?: string | null;
  summary_note: string;
  pandas_code: string;
};

export type CleaningAuditResponse = {
  score: number;
  total_rows: number;
  total_cols: number;
  traps: DataTrapItem[];
  cleaning_recipe?: CleaningRecipeStep[];
  can_revert?: boolean;
};

export type CleaningPreviewResponse = {
  op: string;
  column?: string | null;
  affected_rows: number;
  total_rows_before: number;
  total_rows_after: number;
  cols_before: number;
  cols_after: number;
  sample_diff: {
    row_index: number;
    column: string;
    before: unknown;
    after: unknown;
  }[];
  pandas_code: string;
  summary_note: string;
};

export type CleaningApplyResponse = CleaningPreviewResponse & {
  dataset_id: string;
  project_id: string;
  file_name: string;
  file_size: number;
  summary: DatasetSummaryData;
  cleaning_recipe: CleaningRecipeStep[];
  can_revert: boolean;
};
