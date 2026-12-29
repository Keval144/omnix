import {
  ArrowDown,
  BookOpen,
  Cpu,
  Database,
  Globe,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

interface NodeCardProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  meta: string;
  accent?: boolean;
}

function DiagramNode({ icon, title, subtitle, meta, accent }: NodeCardProps) {
  return (
    <div
      className={`rounded-2xl border p-4 transition-colors ${
        accent
          ? "border-primary/45 bg-primary/10"
          : "border-[var(--stage-border)] bg-[var(--stage-elev)] hover:border-primary/40"
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex size-9 shrink-0 items-center justify-center rounded-xl border ${
            accent
              ? "border-primary/35 bg-primary/15 text-primary"
              : "border-[var(--stage-border)] bg-[var(--stage-card)] text-[var(--stage-fg)]"
          }`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-tight text-[var(--stage-fg)]">
            {title}
          </p>
          <p className="mt-0.5 text-xs text-[var(--stage-muted)]">{subtitle}</p>
          <p className="mt-2 font-mono text-[11px] text-primary">{meta}</p>
        </div>
      </div>
    </div>
  );
}

function FlowConnector({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-1 lg:px-1 lg:py-0">
      <svg
        viewBox="0 0 64 16"
        className="hidden h-4 w-14 lg:block"
        aria-hidden="true"
      >
        <line
          x1="2"
          y1="8"
          x2="56"
          y2="8"
          stroke="var(--primary)"
          strokeWidth="2"
          className="svg-flow-line"
        />
        <path
          d="M52 3l6 5-6 5"
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <ArrowDown className="size-4 text-primary lg:hidden" />
      <span className="rounded-full border border-[var(--stage-border)] bg-[var(--stage-card-muted)] px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-[var(--stage-dim)]">
        {label}
      </span>
    </div>
  );
}

export function ArchitectureDiagram() {
  return (
    <div className="overflow-hidden rounded-[24px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-5 shadow-[var(--stage-shadow)] sm:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--stage-border)] pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
            System Topology
          </p>
          <h3 className="mt-1 text-lg font-semibold tracking-tight text-[var(--stage-fg)]">
            Request, upload, and notebook generation paths
          </h3>
        </div>
        <span className="rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-elev)] px-3 py-1 font-mono text-[11px] text-[var(--stage-muted)]">
          Stateless API · Scoped per user_id
        </span>
      </div>

      {/* Primary flow with animated SVG connectors */}
      <div className="grid items-center gap-2 lg:grid-cols-[1fr_auto_1fr_auto_1.2fr]">
        <DiagramNode
          icon={<Globe className="size-4" />}
          title="Browser / Next.js 16"
          subtitle="React 19, Pyodide WASM runner, SSE chat & grid UI"
          meta="Pyodide v0.27.4 · Direct PUT"
        />

        <FlowConnector label="JWT" />

        <DiagramNode
          icon={<ShieldCheck className="size-4" />}
          title="Better-auth"
          subtitle="Email, Google & GitHub OAuth issuer"
          meta="JWKS · Drizzle ORM"
        />

        <FlowConnector label="Verify" />

        <DiagramNode
          accent
          icon={<Cpu className="size-4" />}
          title="FastAPI Backend"
          subtitle="Async routers, services, GZip & Pydantic validation"
          meta="SSE · asyncio.to_thread"
        />
      </div>

      {/* Down connector */}
      <div className="my-5 flex items-center justify-center">
        <div className="flex items-center gap-3">
          <span className="h-px w-12 bg-[var(--stage-border-strong)] sm:w-28" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-primary">
            <ArrowDown className="size-3" />
            Internal Services &amp; Backing Stores
          </span>
          <span className="h-px w-12 bg-[var(--stage-border-strong)] sm:w-28" />
        </div>
      </div>

      {/* Secondary tier */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DiagramNode
          icon={<BookOpen className="size-4" />}
          title="BM25 Retriever"
          subtitle="Chunked in-memory index over 22 ML & DL .txt guides"
          meta="k1=1.5 · b=0.75 · opt pgvector"
        />
        <DiagramNode
          icon={<Sparkles className="size-4" />}
          title="LLM Client"
          subtitle="OpenAI-compatible async HTTP + fallback list"
          meta="gemini-3.8-flash · 3.5-lite"
        />
        <DiagramNode
          icon={<Database className="size-4" />}
          title="PostgreSQL"
          subtitle="Projects, datasets, EDA, chats, notebook JSON"
          meta="SQLAlchemy · Alembic"
        />
        <DiagramNode
          icon={<HardDrive className="size-4" />}
          title="S3 / Tigris"
          subtitle="Presigned direct uploads & .ipynb exports"
          meta="Optional · Fallback"
        />
      </div>

      {/* Optional cache & sandbox strip */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col items-start justify-between gap-2 rounded-2xl border border-dashed border-[var(--stage-border-strong)] bg-[var(--stage-elev)] px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-sm">
            <Zap className="size-4 shrink-0 text-primary" />
            <span className="text-xs text-[var(--stage-muted)]">
              <strong className="font-medium text-[var(--stage-fg)]">
                Optional Redis / Upstash
              </strong>{" "}
              — caches recent chat sessions when REDIS_URL is set.
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-[var(--stage-card-muted)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--stage-dim)]">
            TTL 300s · 50 msgs
          </span>
        </div>

        <div className="flex flex-col items-start justify-between gap-2 rounded-2xl border border-dashed border-[var(--stage-border-strong)] bg-[var(--stage-elev)] px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-sm">
            <ShieldCheck className="size-4 shrink-0 text-primary" />
            <span className="text-xs text-[var(--stage-muted)]">
              <strong className="font-medium text-[var(--stage-fg)]">
                Optional E2B Sandbox
              </strong>{" "}
              — Firecracker microVMs for server-side cell execution.
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-[var(--stage-card-muted)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--stage-dim)]">
            Default: disabled
          </span>
        </div>
      </div>
    </div>
  );
}
