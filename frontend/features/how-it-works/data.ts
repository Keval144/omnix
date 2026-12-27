export interface WorkflowStep {
  step: string;
  title: string;
  summary: string;
  detail: string;
  endpoint?: string;
}

export interface StorageStore {
  id: string;
  badge: string;
  title: string;
  owner: string;
  stores: string[];
  fallback: string;
}

export interface RagStage {
  step: string;
  title: string;
  code: string;
  description: string;
}

export interface TechnicalDecision {
  id: string;
  category:
    | "Retrieval"
    | "Storage"
    | "Data Layer"
    | "Security"
    | "Performance"
    | "Reliability";
  title: string;
  choice: string;
  rejected?: string;
  pros: string[];
  cons: string[];
}

export interface GuideGroup {
  title: string;
  guides: { name: string; file: string }[];
}

export const QUICK_METRICS = [
  {
    value: "18",
    label: "Curated ML Guides",
    note: "Chunked in memory via BM25",
  },
  {
    value: "k=5 / k=3",
    label: "Budgeted Retrieval",
    note: "500 tok notebook · 350 tok chat",
  },
  {
    value: "v0.27.4",
    label: "Pyodide WASM",
    note: "In-browser Python execution",
  },
  {
    value: "50 MiB",
    label: "Upload Limit",
    note: "CSV, XLS & XLSX + 3 samples",
  },
];

export const RAG_STAGES: RagStage[] = [
  {
    step: "01",
    title: "Startup Ingestion & Chunking",
    code: "lifespan → asyncio.to_thread(_init_knowledge_sync) · max 1,400 chars",
    description:
      "When FastAPI boots, it reads all 18 .txt guides from backend/knowledge/ off the event loop and splits them into heading-aligned section chunks (~350 tokens max) once in process memory. Optional pgvector is supported when PGVECTOR_ENABLED=true.",
  },
  {
    step: "02",
    title: "Tokenization & Corpus Stats",
    code: 're.compile(r"[a-z0-9_]+")',
    description:
      "Each chunk and document is lowercased and split into alphanumeric/underscore tokens. The store tracks term frequency, chunk/document lengths, tags, and document frequency across the corpus.",
  },
  {
    step: "03",
    title: "BM25 Ranking & Dedupe",
    code: "k1 = 1.5, b = 0.75 · idf = log(1 + (N - df + 0.5) / (df + 0.5))",
    description:
      "At query time, search_chunks_with_budget() scores chunks with Okapi BM25, caps how many chunks come from the same guide (max_per_doc=2 for notebooks, 1 for chat), and stops once the token budget is reached.",
  },
  {
    step: "04",
    title: "Grounded Context & Citations",
    code: "notebook: k=5 (500 tok) · chat: k=3 (350 tok)",
    description:
      "Top-ranked sections are assembled with title and section headers and injected directly into notebook and chat prompts—returning lightweight citation metadata alongside grounded snippets.",
  },
];

export const QUERY_EXAMPLES = [
  {
    key: '("classification", "tabular")',
    query:
      "classification pipeline tabular data machine learning preprocessing model training evaluation",
  },
  {
    key: '("clustering", "tabular")',
    query: "clustering unsupervised segmentation kmeans dbscan silhouette pca",
  },
  {
    key: '("anomaly_detection", "tabular")',
    query:
      "anomaly detection outlier isolation forest precision recall tabular",
  },
  {
    key: '("regression", "time_series")',
    query:
      "time series forecasting regression ARIMA Prophet LSTM model training prediction",
  },
  {
    key: '("classification", "nlp")',
    query:
      "NLP text classification sentiment analysis transformer BERT preprocessing model training",
  },
  {
    key: '("classification", "computer_vision")',
    query:
      "computer vision CNN image classification transfer learning ResNet VGG training",
  },
];

export const NOTEBOOK_TEMPLATES = [
  {
    type: "tabular_classification",
    sections: "11 sections",
    highlights: "Class distribution, preprocessing, training, evaluation",
  },
  {
    type: "tabular_regression",
    sections: "12 sections",
    highlights: "Target distribution, residual analysis, visualization",
  },
  {
    type: "nlp",
    sections: "11 sections",
    highlights: "Text cleaning, tokenization, vectorization / embeddings",
  },
  {
    type: "time_series",
    sections: "12 sections",
    highlights: "Decomposition, time-based split, forecasting",
  },
  {
    type: "deep_learning",
    sections: "11 sections",
    highlights: "Architecture, compilation, callbacks & early stopping",
  },
  {
    type: "computer_vision",
    sections: "10 sections",
    highlights: "Image preprocessing, augmentation, model training & eval",
  },
  {
    type: "text_generation",
    sections: "11 sections",
    highlights: "Vocabulary, sequence creation, LM architecture & generation",
  },
  {
    type: "default",
    sections: "10 sections",
    highlights: "General-purpose EDA, preprocessing, training & evaluation",
  },
];

export const STORAGE_STORES: StorageStore[] = [
  {
    id: "pg-app",
    badge: "Primary DB",
    title: "PostgreSQL — App Schema",
    owner: "SQLAlchemy 2.0 Async + Alembic (backend/alembic/)",
    stores: [
      "Projects (capped at 10 per user, scoped by user_id) + share tokens",
      "Dataset metadata, upload paths, profiling summaries & EDA payloads",
      "Chat sessions & ordered messages (seq_num + client_message_id)",
      "Versioned notebooks, gallery/share metadata & token usage records",
    ],
    fallback:
      "Also acts as the notebook storage fallback (notebook.content JSON) whenever S3 environment variables are unset.",
  },
  {
    id: "pg-auth",
    badge: "Identity DB",
    title: "PostgreSQL — Auth Schema",
    owner: "Better-auth + Drizzle ORM (frontend/drizzle/)",
    stores: [
      "User accounts & OAuth provider links (Google, GitHub)",
      "Active sessions & email/password credentials",
      "JWKS signing keys exposed at /api/auth/jwks",
    ],
    fallback:
      "Strictly separated from Alembic migrations and guarded by scripts/check_schema_ownership.py.",
  },
  {
    id: "s3",
    badge: "Object Storage",
    title: "S3 / Tigris Buckets",
    owner: "Presigned PUT / GET URLs (utils/storage.py)",
    stores: [
      "Raw uploaded CSV, XLS, and XLSX datasets (up to 50 MiB)",
      "Generated Jupyter notebook (.ipynb) artifacts",
    ],
    fallback:
      "Optional in local dev: datasets fall back to multipart upload and notebooks persist as JSON inside PostgreSQL.",
  },
  {
    id: "redis",
    badge: "Hot Cache",
    title: "Redis / Upstash",
    owner: "Optional cache layer (utils/chat_cache.py)",
    stores: [
      "Recent chat history per session (max 50 messages)",
      "TTL-bounded cache entries (default: 300 seconds)",
    ],
    fallback:
      "Invalidated on every new message. When REDIS_URL is not configured, reads go cleanly to PostgreSQL.",
  },
];

export const TECHNICAL_DECISIONS: TechnicalDecision[] = [
  {
    id: "bm25-rag",
    category: "Retrieval",
    title: "Token-budgeted BM25 chunking by default (optional pgvector)",
    choice: "In-memory BM25 over section chunks (rag/vector_store.py)",
    rejected: "Mandatory ChromaDB + PyTorch / embedding containers",
    pros: [
      "Zero external DB containers, GPUs, or PyTorch dependencies by default",
      "Microsecond search latency and instant startup on 18 curated guides",
      "Section-level chunking + max_per_doc keeps prompts compact and diverse",
      "Optional pgvector store available behind PGVECTOR_ENABLED=true",
    ],
    cons: [
      "Lexical matching can miss synonyms or paraphrased queries",
      "Re-indexed in each worker process's memory on startup",
      "Semantic/hybrid search requires enabling pgvector and an embedding API",
    ],
  },
  {
    id: "pyodide-exec",
    category: "Security",
    title: "Browser-side Pyodide WASM + opt-in E2B microVMs",
    choice:
      "Pyodide v0.27.4 in the browser; server sandbox defaults to disabled",
    rejected: "Executing LLM-generated Python directly inside FastAPI",
    pros: [
      "Zero backend remote-code-execution risk and zero server GPU/RAM cost",
      "Runs NumPy, Pandas, Matplotlib, Seaborn & scikit-learn right in the tab",
      "Optional E2B Firecracker microVMs (EXECUTION_SANDBOX_MODE=e2b) when needed",
    ],
    cons: [
      "First run downloads the WASM runtime and Python packages from CDN",
      "Large datasets or heavy deep learning workloads are bounded by browser RAM",
      "Opt-in server subprocess mode is strictly for trusted local development",
    ],
  },
  {
    id: "presigned-s3",
    category: "Storage",
    title: "Direct-to-S3 presigned uploads with multipart fallback",
    choice: "POST /datasets/presign → browser PUT → POST /datasets/confirm",
    rejected: "Proxying all dataset bytes through FastAPI workers",
    pros: [
      "Large CSV/XLS/XLSX files never consume FastAPI RAM or request timeouts",
      "Faster uploads directly from the browser to edge object storage",
      "Seamless multipart fallback when S3 credentials aren't configured",
    ],
    cons: [
      "Requires a two-step handshake (presign then confirm) on the client",
      "Needs proper bucket CORS configuration for browser PUT requests",
      "Orphaned objects can exist if a user closes the tab before confirm",
    ],
  },
  {
    id: "dual-orm",
    category: "Data Layer",
    title: "Dual ORM split: Drizzle for auth, SQLAlchemy for app data",
    choice: "Shared PostgreSQL with isolated migration ownership",
    rejected:
      "Forcing Better-auth tables into Alembic or rewriting auth in Python",
    pros: [
      "Better-auth stays native and idiomatic with TypeScript + Drizzle",
      "Backend services stay clean with SQLAlchemy 2.0 async + Alembic",
      "Enforced automatically by scripts/check_schema_ownership.py",
    ],
    cons: [
      "Two migration toolchains to keep straight during schema work",
      "Developers must never let Alembic auto-generate drops for auth tables",
      "Cross-schema joins are avoided in favor of scoping by user_id",
    ],
  },
  {
    id: "jwks-auth",
    category: "Security",
    title: "Stateless JWKS JWT verification across services",
    choice: "FastAPI verifies Better-auth JWTs via BETTER_AUTH_JWKS_URL",
    rejected: "Database session lookup on every API request",
    pros: [
      "FastAPI stays stateless and decoupled from frontend session internals",
      "Issuer and audience checks are derived strictly from BETTER_AUTH_URL",
      "Every DB query is scoped by current_user.user_id from the verified token",
    ],
    cons: [
      "Revoked sessions remain valid until short-lived JWT expiry",
      "Requires FastAPI to reach the JWKS endpoint (cached in memory)",
      "Slightly more initial setup than a monolith cookie check",
    ],
  },
  {
    id: "async-offload",
    category: "Performance",
    title: "Thread-offloaded pandas profiling off the event loop",
    choice: "asyncio.to_thread for dataset_analyzer, EDA & startup ingestion",
    rejected: "Running blocking pandas/openpyxl calls in async def routes",
    pros: [
      "Prevents one large CSV parse from freezing active SSE chat streams",
      "No extra Celery/worker fleet required for deployment",
      "Keeps deployment simple with a single FastAPI service",
    ],
    cons: [
      "Shares worker memory and Python GIL limits under heavy CPU load",
      "Very large (multi-GB) datasets would benefit from isolated job queues",
    ],
  },
  {
    id: "sse-streaming",
    category: "Performance",
    title: "SSE streaming with GZip exclusion & model fallback chain",
    choice: "POST /chat/message/stream + gemini-3.5-flash-lite & fallbacks",
    rejected: "Full-duplex WebSockets or single-model hard failures",
    pros: [
      "Works over standard HTTP/HTTPS with native Bearer auth headers",
      "GZipMiddleware compresses JSON payloads while excluding text/event-stream",
      "Automatic fallback across configured Gemini Flash Lite models on errors",
    ],
    cons: [
      "Unidirectional only (client cancels by aborting the fetch request)",
      "Not suited for high-frequency bidirectional binary events",
    ],
  },
  {
    id: "notebook-fallback",
    category: "Reliability",
    title: "Versioned notebooks, AI cell healing & template fallback",
    choice: "JSON section prompt → nbformat validation → fallback template",
    rejected: "Returning raw LLM text or failing hard on malformed JSON",
    pros: [
      "Users always get a valid .ipynb or .py export for Jupyter or Colab",
      "AI cell healing (POST /notebook/{id}/heal) fixes execution errors in place",
      "Versioned storage + revocable public share links and gallery support",
    ],
    cons: [
      "Fallback output is more generic than a successful LLM generation",
      "Errors must be logged carefully so prompt regressions stay visible",
    ],
  },
];

export const GUIDE_GROUPS: GuideGroup[] = [
  {
    title: "Core Workflow",
    guides: [
      {
        name: "Exploratory Data Analysis",
        file: "exploratory_data_analysis.txt",
      },
      { name: "Data Cleaning", file: "data_cleaning.txt" },
      { name: "Feature Engineering", file: "feature_engineering.txt" },
      { name: "Model Selection", file: "model_selection.txt" },
      { name: "Model Training", file: "model_training.txt" },
      { name: "Hyperparameter Tuning", file: "hyperparameter_tuning.txt" },
    ],
  },
  {
    title: "Pipelines by Problem Type",
    guides: [
      { name: "Classification", file: "classification_pipeline.txt" },
      { name: "Regression", file: "regression_pipeline.txt" },
      { name: "Clustering", file: "clustering_pipeline.txt" },
      { name: "Anomaly Detection", file: "anomaly_detection_pipeline.txt" },
      { name: "Time Series", file: "time_series_pipeline.txt" },
      { name: "NLP", file: "nlp_pipeline.txt" },
      { name: "Computer Vision", file: "computer_vision_pipeline.txt" },
      { name: "Deep Learning", file: "deep_learning_pipeline.txt" },
    ],
  },
  {
    title: "Evaluation & Delivery",
    guides: [
      { name: "Model Evaluation", file: "model_evaluation.txt" },
      { name: "Testing & Validation", file: "testing_and_validation.txt" },
      { name: "Deployment Notes", file: "deployment_notes.txt" },
      { name: "End-to-End Example", file: "end_to_end_example.txt" },
    ],
  },
];
