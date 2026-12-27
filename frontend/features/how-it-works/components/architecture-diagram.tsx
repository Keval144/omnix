import {
  ArrowDown,
  ArrowRight,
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
      className={`rounded-xl border p-4 transition-colors ${
        accent
          ? "border-primary/40 bg-primary/5"
          : "border-border bg-card/80 hover:border-primary/30"
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg border ${
            accent
              ? "border-primary/30 bg-primary/10 text-primary"
              : "border-border bg-muted/60 text-foreground"
          }`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-tight text-foreground">
            {title}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          <p className="mt-2 font-mono text-[11px] text-primary/90">{meta}</p>
        </div>
      </div>
    </div>
  );
}

function FlowArrow({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-1 text-muted-foreground lg:flex-row lg:px-1 lg:py-0">
      <ArrowDown className="size-4 text-primary/70 lg:hidden" />
      <ArrowRight className="hidden size-4 text-primary/70 lg:block" />
      {label ? (
        <span className="font-mono text-[10px] tracking-wide uppercase text-muted-foreground">
          {label}
        </span>
      ) : null}
    </div>
  );
}

export function ArchitectureDiagram() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-muted/20 p-5 sm:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
            System Topology
          </p>
          <h3 className="mt-1 text-lg font-medium tracking-tight">
            Request, upload, and notebook generation paths
          </h3>
        </div>
        <span className="rounded-full border border-border bg-background px-3 py-1 font-mono text-[11px] text-muted-foreground">
          Stateless API · Scoped per user_id
        </span>
      </div>

      {/* Primary horizontal request flow */}
      <div className="grid items-center gap-2 lg:grid-cols-[1fr_auto_1fr_auto_1.2fr]">
        <DiagramNode
          icon={<Globe className="size-4" />}
          title="Browser / Next.js 16"
          subtitle="React 19, Pyodide WASM runner, SSE chat & grid UI"
          meta="Pyodide v0.27.4 · Direct PUT"
        />

        <FlowArrow label="JWT" />

        <DiagramNode
          icon={<ShieldCheck className="size-4" />}
          title="Better-auth"
          subtitle="Email, Google & GitHub OAuth issuer"
          meta="JWKS · Drizzle ORM"
        />

        <FlowArrow label="Verify" />

        <DiagramNode
          accent
          icon={<Cpu className="size-4" />}
          title="FastAPI Backend"
          subtitle="Async routers, services, GZip & Pydantic validation"
          meta="SSE · asyncio.to_thread"
        />
      </div>

      {/* Connector down from FastAPI to services */}
      <div className="my-4 flex items-center justify-center">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px w-12 bg-border sm:w-24" />
          <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-primary/80">
            <ArrowDown className="size-3.5" />
            Internal Services &amp; Backing Stores
          </span>
          <span className="h-px w-12 bg-border sm:w-24" />
        </div>
      </div>

      {/* Secondary tier */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DiagramNode
          icon={<BookOpen className="size-4" />}
          title="BM25 Retriever"
          subtitle="Chunked in-memory index over 18 ML .txt guides"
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
        <div className="flex flex-col items-start justify-between gap-2 rounded-xl border border-dashed border-border/90 bg-background/60 px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-sm">
            <Zap className="size-4 shrink-0 text-primary" />
            <span className="text-xs text-muted-foreground">
              <strong className="font-medium text-foreground">
                Optional Redis / Upstash
              </strong>{" "}
              — caches recent chat sessions when REDIS_URL is set.
            </span>
          </div>
          <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
            TTL 300s · 50 msgs
          </span>
        </div>

        <div className="flex flex-col items-start justify-between gap-2 rounded-xl border border-dashed border-border/90 bg-background/60 px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-sm">
            <ShieldCheck className="size-4 shrink-0 text-primary" />
            <span className="text-xs text-muted-foreground">
              <strong className="font-medium text-foreground">
                Optional E2B Sandbox
              </strong>{" "}
              — Firecracker microVMs for server-side cell execution.
            </span>
          </div>
          <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
            Default: disabled
          </span>
        </div>
      </div>
    </div>
  );
}
