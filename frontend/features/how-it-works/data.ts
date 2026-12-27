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
    value: "15",
    label: "Curated ML Guides",
    note: "Loaded in memory via BM25",
  },
  {
    value: "k=6",
    label: "Top Guides Retrieved",
    note: "Per notebook / RAG lookup",
  },
  {
    value: "300s",
    label: "Chat Cache TTL",
    note: "Optional Redis, max 50 msgs",
  },
  {
    value: "0",
    label: "Vector DB Services",
    note: "Zero PyTorch or Chroma",
  },
];

export const RAG_STAGES: RagStage[] = [
  {
    step: "01",
    title: "Startup Ingestion",
    code: "lifespan → asyncio.to_thread(_init_knowledge_sync)",
    description:
      "When FastAPI boots, it reads all 15 .txt guides from backend/knowledge/ off the event loop and indexes them once into process memory. There is no external seeding script or vector database container required.",
  },
  {
    step: "02",
    title: "Tokenization & Stats",
    code: 're.compile(r"[a-z0-9_]+")',
    description:
      "Each guide is lowercased and split into alphanumeric/underscore tokens. The store tracks term frequency per doc (_doc_tokens), document lengths (_doc_lengths), and document frequency across the corpus (_doc_freq).",
  },
  {
    step: "03",
    title: "BM25 Ranking",
    code: "k1 = 1.5, b = 0.75 · idf = log(1 + (N - df + 0.5) / (df + 0.5))",
    description:
      "At query time, search_documents(query, k=6) computes standard Okapi BM25 scores for every guide using exact term overlap weighted by rarity (IDF) and normalized by document length.",
  },
  {
    step: "04",
    title: "Context Assembly",
    code: 'context = "\\n".join(docs)',
    description:
      "The top-k ranked guides are joined into plain text and injected straight into the notebook generation prompt so the LLM follows proven ML pipeline patterns instead of improvising.",
  },
];

export const QUERY_EXAMPLES = [
  {
    key: '("classification", "tabular")',
    query:
      "classification pipeline tabular data machine learning preprocessing model training evaluation",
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
    sections: "Modular pipeline",
    highlights: "Image loading, transfer learning, evaluation",
  },
];

export const STORAGE_STORES: StorageStore[] = [
  {
    id: "pg-app",
    badge: "Primary DB",
    title: "PostgreSQL — App Schema",
    owner: "SQLAlchemy 2.0 Async + Alembic (backend/alembic/)",
    stores: [
      "Projects (capped at 10 per user, scoped by user_id)",
      "Dataset metadata, upload paths, and profiling summaries",
      "Chat sessions & ordered messages (seq_num + client_message_id)",
      "Notebook versions (up to 10/project) + token usage records",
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
      "Strictly separated from Alembic migrations so backend schema changes never touch auth tables.",
  },
  {
    id: "s3",
    badge: "Object Storage",
    title: "S3 / Tigris Buckets",
    owner: "Presigned PUT / GET URLs (utils/storage.py)",
    stores: [
      "Raw uploaded CSV and Excel (.xlsx) datasets",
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
    title: "Pure-Python BM25 instead of a vector database",
    choice: "In-memory BM25 inverted index (rag/vector_store.py)",
    rejected: "ChromaDB + PyTorch / embedding models",
    pros: [
      "Zero external DB containers, GPUs, or PyTorch dependencies",
      "Microsecond search latency and instant startup on 15 guides",
      "Exact matching works great for ML terms like XGBoost, SMOTE, RMSE, or ARIMA",
      "Idempotent, readable, ~95 lines of Python with zero black boxes",
    ],
    cons: [
      "Lexical matching can miss synonyms or paraphrased queries",
      "Re-indexed in each worker process's memory on startup",
      "Will eventually need hybrid/semantic search if the corpus grows to hundreds of docs",
    ],
  },
  {
    id: "presigned-s3",
    category: "Storage",
    title: "Direct-to-S3 presigned uploads with multipart fallback",
    choice: "POST /datasets/presign → browser PUT → POST /datasets/confirm",
    rejected: "Proxying all dataset bytes through FastAPI workers",
    pros: [
      "Large CSV/XLSX files never consume FastAPI RAM or request timeouts",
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
      "Only one PostgreSQL database to provision, back up, and monitor",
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
    choice: "asyncio.to_thread for dataset_analyzer.py & startup ingestion",
    rejected: "Running blocking pandas/openpyxl calls in async def routes",
    pros: [
      "Prevents one large CSV parse from freezing active SSE chat streams",
      "No extra Celery/worker fleet required for an MVP deployment",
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
    title: "Server-Sent Events (SSE) for live AI chat streaming",
    choice: "Unidirectional HTTP stream (POST /chat/message/stream)",
    rejected: "Full-duplex WebSockets",
    pros: [
      "Works over standard HTTP/HTTPS, proxies, and CDNs without upgrade issues",
      "Reuses standard Authorization Bearer headers natively",
      "Simpler backend lifecycle—no stateful WebSocket connection registry",
    ],
    cons: [
      "Unidirectional only (client cancels by aborting the fetch request)",
      "Not suited for high-frequency bidirectional binary events",
    ],
  },
  {
    id: "notebook-fallback",
    category: "Reliability",
    title: "LLM notebook generation with deterministic template fallback",
    choice: "JSON section prompt → nbformat validation → fallback template",
    rejected: "Returning raw LLM text or failing hard on malformed JSON",
    pros: [
      "Users always get a valid, openable .ipynb file for Jupyter or Colab",
      "Defensively strips markdown code fences before JSON parsing",
      "Section templates enforce consistent ML pipeline ordering",
    ],
    cons: [
      "Fallback output is more generic than a successful LLM generation",
      "Errors must be logged carefully so prompt regressions stay visible",
    ],
  },
  {
    id: "storage-fallback",
    category: "Reliability",
    title: "Postgres JSON fallback & no unsandboxed code execution",
    choice:
      "Save .ipynb JSON in Postgres without S3; keep execution_service unexposed",
    rejected: "Requiring S3 locally or running papermill inside FastAPI",
    pros: [
      "New contributors can run Omnix locally with just PostgreSQL",
      "Eliminates remote-code-execution risk from untrusted LLM Python code",
      "Secrets and other users' files remain completely isolated",
    ],
    cons: [
      "Storing large notebooks in Postgres increases table size over time",
      "In-browser notebook execution requires wiring a real sandbox (E2B / Modal / Firecracker)",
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
    ],
  },
  {
    title: "Pipelines by Problem Type",
    guides: [
      { name: "Classification", file: "classification_pipeline.txt" },
      { name: "Regression", file: "regression_pipeline.txt" },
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
