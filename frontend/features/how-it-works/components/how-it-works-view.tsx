import {
  ArrowLeft,
  ArrowRight,
  Database,
  FileText,
  MessageSquare,
  NotebookPen,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/shadcn-ui/button";
import {
  GUIDE_GROUPS,
  NOTEBOOK_TEMPLATES,
  QUERY_EXAMPLES,
  QUICK_METRICS,
  RAG_STAGES,
  STORAGE_STORES,
  TECHNICAL_DECISIONS,
} from "../data";
import { ArchitectureDiagram } from "./architecture-diagram";
import { DecisionCards } from "./decision-cards";

export function HowItWorksView() {
  return (
    <div className="relative overflow-x-clip">
      {/* Band 1: Hero (bg-background + subtle dot grid) */}
      <section className="relative bg-background">
        <div
          aria-hidden="true"
          className="auth-dot-grid pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-60"
        />

        <div className="relative mx-auto max-w-5xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24 md:pb-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-primary">
              Architecture &amp; Engineering
            </span>

            <h1 className="mt-6 font-display text-4xl font-semibold leading-[1.08] text-balance sm:text-5xl md:text-6xl">
              How Omnix <span className="text-primary">actually works</span>
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              A clear, honest walkthrough of how we implemented RAG, how we
              store your data, how queries and notebooks are generated, and the
              pros and cons of every technical decision.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-2.5">
              <Button
                className="h-9 rounded-lg px-4"
                nativeButton={false}
                render={<Link href="#rag" />}
              >
                RAG Pipeline
              </Button>
              <Button
                className="h-9 rounded-lg px-4"
                variant="outline"
                nativeButton={false}
                render={<Link href="#query-generation" />}
              >
                Query &amp; Generation
              </Button>
              <Button
                className="h-9 rounded-lg px-4"
                variant="outline"
                nativeButton={false}
                render={<Link href="#storage" />}
              >
                Data Storage
              </Button>
              <Button
                className="h-9 rounded-lg px-4"
                variant="outline"
                nativeButton={false}
                render={<Link href="#decisions" />}
              >
                Pros &amp; Cons
              </Button>
            </div>
          </div>

          <div className="mt-14 grid grid-cols-2 gap-4 rounded-2xl border border-border bg-card/80 p-5 shadow-xs sm:p-6 md:grid-cols-4">
            {QUICK_METRICS.map((metric) => (
              <div key={metric.label} className="space-y-1">
                <p className="font-mono text-2xl font-semibold text-foreground sm:text-3xl">
                  {metric.value}
                </p>
                <p className="text-sm font-medium text-foreground">
                  {metric.label}
                </p>
                <p className="text-xs text-muted-foreground">{metric.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Band 2: How We Implemented RAG (light green) */}
      <section
        id="rag"
        className="scroll-mt-20 border-y border-border/60 bg-[#FBFDFB] dark:bg-muted/30"
      >
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 md:py-24">
          <div className="max-w-2xl">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              01 · Retrieval-Augmented Generation
            </span>
            <h2 className="mt-3 text-3xl font-light tracking-tight sm:text-4xl">
              How we implemented <span className="font-medium">BM25 RAG</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              We deliberately skipped mandatory vector databases like ChromaDB
              and PyTorch. Omnix runs a pure-Python, chunked Okapi BM25 index in{" "}
              <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs">
                backend/rag/vector_store.py
              </code>{" "}
              over 18 curated ML pipeline guides, with optional pgvector support
              when{" "}
              <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs">
                PGVECTOR_ENABLED=true
              </code>
              .
            </p>
          </div>

          <ol className="mt-10 grid gap-4 md:grid-cols-2">
            {RAG_STAGES.map((stage) => (
              <li
                key={stage.step}
                className="rounded-2xl border border-border bg-card p-5 shadow-xs sm:p-6"
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 font-mono text-xs font-semibold text-primary">
                    {stage.step}
                  </span>
                  <h3 className="text-base font-semibold tracking-tight text-foreground">
                    {stage.title}
                  </h3>
                </div>
                <code className="mt-3 block overflow-x-auto rounded-lg border border-border/70 bg-muted/60 px-3 py-2 font-mono text-[11px] text-primary">
                  {stage.code}
                </code>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  {stage.description}
                </p>
              </li>
            ))}
          </ol>

          {/* Compact BM25 formula / pseudocode block */}
          <div className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <p className="font-mono text-xs font-medium text-foreground">
                backend/rag/vector_store.py
              </p>
              <span className="rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] text-primary">
                Pure Python · Chunked · Token-budgeted
              </span>
            </div>
            <pre className="overflow-x-auto rounded-xl bg-muted/60 p-4 font-mono text-xs leading-relaxed text-foreground">
              <code>{`k1 = 1.5
b = 0.75
for doc_id, chunks in _doc_chunks.items():
    for chunk in chunks:
        cl = chunk["length"] or 1
        score = 0.0
        for term in query_tokens:
            tf = chunk["tokens"].get(term, 0)
            if tf == 0:
                continue
            df = _chunk_freq.get(term, 0)
            idf = math.log(1.0 + (num_chunks - df + 0.5) / (df + 0.5))
            denom = tf + k1 * (1.0 - b + b * (cl / avg_cl))
            score += idf * ((tf * (k1 + 1.0)) / denom)`}</code>
            </pre>
          </div>

          {/* 18 Guides */}
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {GUIDE_GROUPS.map((group) => (
              <div
                key={group.title}
                className="rounded-2xl border border-border bg-card p-5"
              >
                <h3 className="text-sm font-semibold tracking-tight text-foreground">
                  {group.title}
                </h3>
                <ul className="mt-3.5 space-y-2">
                  {group.guides.map((guide) => (
                    <li
                      key={guide.file}
                      className="flex items-start gap-2 text-sm"
                    >
                      <FileText className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <p className="font-medium leading-tight text-foreground">
                          {guide.name}
                        </p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {guide.file}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Band 3: How It Generates Queries, Chat & Notebooks (bg-background) */}
      <section id="query-generation" className="scroll-mt-20 bg-background">
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 md:py-24">
          <div className="max-w-2xl">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              02 · Query &amp; Output Pipeline
            </span>
            <h2 className="mt-3 text-3xl font-light tracking-tight sm:text-4xl">
              How it generates{" "}
              <span className="font-medium">queries, chat &amp; notebooks</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Instead of sending vague user text directly to search,{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                backend/services/rag_service.py
              </code>{" "}
              maps the dataset&apos;s{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                (problem_type, domain)
              </code>{" "}
              pair into a curated domain query before scoring guides with BM25.
            </p>
          </div>

          {/* Query mapping table */}
          <div className="mt-10 overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="border-b border-border/70 bg-muted/40 px-5 py-3.5">
              <p className="font-mono text-xs font-medium text-foreground">
                RAG_QUERIES lookup examples (fallback constructs{" "}
                <span className="text-primary">
                  &quot;{"{problem} {domain} machine learning pipeline..."}
                  &quot;
                </span>
                )
              </p>
            </div>
            <div className="divide-y divide-border/60">
              {QUERY_EXAMPLES.map((row) => (
                <div
                  key={row.key}
                  className="grid gap-2 px-5 py-3.5 sm:grid-cols-[240px_1fr] sm:items-center sm:gap-4"
                >
                  <code className="font-mono text-xs font-medium text-primary">
                    {row.key}
                  </code>
                  <p className="min-w-0 font-mono text-xs wrap-break-word text-muted-foreground">
                    &quot;{row.query}&quot;
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Two generation paths */}
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                  <MessageSquare className="size-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold tracking-tight">
                    AI Chat Generation (SSE)
                  </h3>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    POST /chat/message/stream
                  </p>
                </div>
              </div>
              <ol className="mt-5 space-y-2.5 text-sm leading-relaxed text-muted-foreground">
                <li>
                  <span className="font-medium text-foreground">
                    1. Idempotency check:
                  </span>{" "}
                  deduplicates retries using{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    client_message_id
                  </code>
                  .
                </li>
                <li>
                  <span className="font-medium text-foreground">
                    2. Rolling memory:
                  </span>{" "}
                  combines recent messages with a compressed summary once
                  history crosses{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    SUMMARY_THRESHOLD
                  </code>
                  .
                </li>
                <li>
                  <span className="font-medium text-foreground">
                    3. Grounded prompt &amp; stream:
                  </span>{" "}
                  merges dataset summary, BM25 citations (
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    search_guide_citations()
                  </code>
                  ), and history in{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    build_chat_prompt()
                  </code>{" "}
                  and streams from{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    gemini-3.5-flash-lite
                  </code>{" "}
                  with automatic fallback models.
                </li>
                <li>
                  <span className="font-medium text-foreground">
                    4. Persist &amp; invalidate:
                  </span>{" "}
                  records token usage, saves ordered messages, and invalidates
                  Redis cache.
                </li>
              </ol>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                  <NotebookPen className="size-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold tracking-tight">
                    Notebook Generation (.ipynb)
                  </h3>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    POST /notebook/generate
                  </p>
                </div>
              </div>
              <ol className="mt-5 space-y-2.5 text-sm leading-relaxed text-muted-foreground">
                <li>
                  <span className="font-medium text-foreground">
                    1. Pick section template:
                  </span>{" "}
                  selects the structured blueprint from{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    NOTEBOOK_SECTIONS_TEMPLATES
                  </code>
                  .
                </li>
                <li>
                  <span className="font-medium text-foreground">
                    2. Ground with BM25:
                  </span>{" "}
                  calls{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    retrieve_ml_context_with_citations()
                  </code>{" "}
                  (top 5 chunks, 500-token budget) plus the analyzed dataset
                  summary.
                </li>
                <li>
                  <span className="font-medium text-foreground">
                    3. Parse JSON safely:
                  </span>{" "}
                  strips optional markdown code fences and parses structured
                  section JSON from the LLM response.
                </li>
                <li>
                  <span className="font-medium text-foreground">
                    4. Build &amp; fallback:
                  </span>{" "}
                  assembles cells via{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                    nbformat
                  </code>
                  ; if parsing fails, uses a deterministic template so downloads
                  always work.
                </li>
              </ol>
            </div>
          </div>

          {/* Template strip */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {NOTEBOOK_TEMPLATES.map((tpl) => (
              <div
                key={tpl.type}
                className="rounded-xl border border-border/80 bg-muted/25 px-4 py-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-xs font-medium text-primary">
                    {tpl.type}
                  </code>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {tpl.sections}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {tpl.highlights}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Band 4: How We Store Data (light green) */}
      <section
        id="storage"
        className="scroll-mt-20 border-y border-border/60 bg-[#FBFDFB] dark:bg-muted/30"
      >
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 md:py-24">
          <div className="mb-10 max-w-2xl">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              03 · Storage &amp; System Topology
            </span>
            <h2 className="mt-3 text-3xl font-light tracking-tight sm:text-4xl">
              How we <span className="font-medium">store &amp; move data</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Relational data lives in one PostgreSQL database with split ORM
              ownership. Heavy files go directly to S3-compatible storage when
              configured, with clean fallbacks for local development.
            </p>
          </div>

          <ArchitectureDiagram />

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {STORAGE_STORES.map((store) => (
              <div
                key={store.id}
                className="rounded-2xl border border-border bg-card p-6 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-primary">
                    <Database className="size-3" />
                    {store.badge}
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-semibold tracking-tight text-foreground">
                  {store.title}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                  {store.owner}
                </p>
                <ul className="mt-4 space-y-1.5 text-sm text-foreground/85">
                  {store.stores.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 border-t border-border/60 pt-3 text-xs leading-relaxed text-muted-foreground">
                  {store.fallback}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Band 5: Technical Decisions — Pros & Cons (white) */}
      <section id="decisions" className="scroll-mt-20 bg-background">
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 md:py-24">
          <div className="mb-12 max-w-2xl">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              04 · Engineering Decisions
            </span>
            <h2 className="mt-3 text-3xl font-light tracking-tight sm:text-4xl">
              Technical <span className="font-medium">pros &amp; cons</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Every architectural choice solves one constraint while accepting
              another. Here are the exact trade-offs behind Omnix.
            </p>
          </div>

          <DecisionCards decisions={TECHNICAL_DECISIONS} />

          <div className="mt-10 flex flex-col gap-3 rounded-2xl border border-primary/25 bg-card p-6 shadow-xs sm:flex-row sm:items-start sm:gap-4">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
              <ShieldAlert className="size-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold tracking-tight text-foreground">
                Execution &amp; security boundary: Pyodide WASM + optional E2B
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Untrusted LLM-generated Python is never executed inside the
                FastAPI web process. Primary execution runs safely in the
                user&apos;s browser via{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  Pyodide v0.27.4
                </code>{" "}
                (WASM) with inline Matplotlib/Seaborn charts and DataFrame
                tables. On the backend,{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  execution_service.py
                </code>{" "}
                defaults to{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  disabled
                </code>{" "}
                and supports isolated{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  e2b
                </code>{" "}
                Firecracker microVMs (or opt-in local{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  subprocess
                </code>{" "}
                with resource limits and AST checks). Notebooks can also be
                healed with AI, exported as{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  .ipynb
                </code>{" "}
                /{" "}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                  .py
                </code>
                , or shared via revocable links and the public gallery.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Band 6: Bottom CTA (light green) */}
      <section className="border-y border-border/60 bg-[#FBFDFB] dark:bg-muted/30">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-6 px-4 py-14 sm:flex-row sm:items-center sm:px-6 md:py-16">
          <div>
            <h2 className="text-2xl font-medium tracking-tight">
              Ready to try it on your own dataset?
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Free to start with up to 10 projects and downloadable Jupyter
              notebooks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/" />}
            >
              <ArrowLeft className="mr-1.5 size-4" />
              Home
            </Button>
            <Button nativeButton={false} render={<Link href="/sign-up" />}>
              Get Started
              <ArrowRight className="ml-1.5 size-4" />
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
