import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Cpu,
  Database,
  FileCode2,
  FileSpreadsheet,
  FileText,
  MessageSquare,
  NotebookPen,
  Sparkles,
  Zap,
} from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { Button } from "@/components/shadcn-ui/button";
import {
  HeroParallaxStage,
  RelayScrollController,
  ScrollParallax,
  ScrollReveal,
} from "@/features/landing/components/scroll-choreography";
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
import {
  Bm25FunnelSvg,
  OmnixMachineSvg,
  SandboxBoundarySvg,
} from "./illustrations";

const RAG_TIMINGS = [
  { from: "0.02", to: "0.24" },
  { from: "0.26", to: "0.48" },
  { from: "0.50", to: "0.72" },
  { from: "0.74", to: "0.96" },
];

const CTA_MARKS = [
  {
    icon: FileSpreadsheet,
    pos: "bottom-10 left-[6%] hidden lg:grid",
    rot: "-10deg",
    py: "-28px",
    pr: "12deg",
  },
  {
    icon: Sparkles,
    pos: "top-14 right-[8%] hidden lg:grid",
    rot: "8deg",
    py: "26px",
    pr: "-10deg",
  },
  {
    icon: FileCode2,
    pos: "bottom-16 right-[10%] hidden xl:grid",
    rot: "-6deg",
    py: "-24px",
    pr: "10deg",
  },
  {
    icon: Cpu,
    pos: "top-16 left-[9%] hidden xl:grid",
    rot: "9deg",
    py: "24px",
    pr: "-12deg",
  },
];

export function HowItWorksView() {
  return (
    <div className="relative overflow-x-clip">
      {/* Hero — Clean, balanced, crisp real-UI schematic */}
      <section className="relative overflow-x-clip px-5 pt-12 pb-20 sm:px-8 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 right-[-8%] h-[460px] w-[460px] rounded-full opacity-[0.08] blur-[120px] dark:opacity-[0.13]"
          style={{ background: "var(--primary)" }}
        />

        <div className="mx-auto max-w-[1200px]">
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-14">
            <div className="max-w-[540px]">
              <span className="animate-rise inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-medium text-primary">
                <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                Under the Hood · Zero Black Boxes
              </span>

              <h1
                className="landing-display animate-rise mt-6 text-[clamp(2.75rem,5.2vw,4.45rem)] font-semibold leading-[1.03] text-[var(--stage-fg)]"
                style={{ animationDelay: "60ms" }}
              >
                How Omnix turns messy CSVs into{" "}
                <span className="text-primary">clean notebooks.</span>
              </h1>

              <p
                className="animate-rise mt-5 text-base leading-relaxed text-[var(--stage-muted)] sm:text-[1.08rem]"
                style={{ animationDelay: "120ms" }}
              >
                No buzzword salad. No surprise vector bill. A quick, honest tour
                of our{" "}
                <strong className="font-semibold text-[var(--stage-fg)]">
                  BM25 brain, live chat, and browser Python
                </strong>
                .
              </p>

              <div
                className="animate-rise mt-8 flex flex-wrap items-center gap-3"
                style={{ animationDelay: "170ms" }}
              >
                <Button
                  className="group h-11 rounded-[10px] bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-none hover:opacity-90"
                  nativeButton={false}
                  render={<Link href="/sign-up" />}
                >
                  <span>Try it free</span>
                  <ArrowRight className="ml-1.5 size-4 transition-transform group-hover:translate-x-0.5" />
                </Button>
                <Button
                  variant="outline"
                  className="h-11 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-5 text-sm font-medium text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)]"
                  nativeButton={false}
                  render={<Link href="#rag" />}
                >
                  <span>Start reading</span>
                  <ArrowDown className="ml-1.5 size-3.5 text-[var(--stage-muted)]" />
                </Button>
              </div>
            </div>

            <HeroParallaxStage className="relative w-full">
              <div className="hero-drift-back">
                <OmnixMachineSvg />
              </div>
            </HeroParallaxStage>
          </div>

          {/* Crisp unified 4-column metric bar */}
          <div
            className="animate-rise mt-16 grid grid-cols-2 gap-y-6 rounded-[20px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-6 sm:p-7 md:grid-cols-4 md:divide-x md:divide-[var(--stage-border)]"
            style={{ animationDelay: "220ms" }}
          >
            {QUICK_METRICS.map((metric, idx) => (
              <div
                key={metric.label}
                className={idx === 0 ? "md:pr-6" : "md:px-6"}
              >
                <p className="font-mono text-2xl font-semibold tracking-tight text-[var(--stage-fg)] sm:text-[1.75rem]">
                  {metric.value}
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--stage-fg)]">
                  {metric.label}
                </p>
                <p className="mt-0.5 text-xs text-[var(--stage-dim)]">
                  {metric.note}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter 01 — Compact Sticky Scroll-Scrubbed BM25 Story */}
      <RelayScrollController
        id="rag"
        className="relay-compact border-t border-[var(--stage-border)] px-5 py-20 sm:px-8 lg:py-0"
      >
        <div className="relay-stage mx-auto w-full max-w-[1200px]">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-primary">
              <Zap className="size-3" />
              01 · The BM25 Brain
            </span>
            <h2 className="landing-display mt-5 text-[clamp(2.25rem,4.6vw,3.75rem)] font-semibold leading-[1.03] text-[var(--stage-fg)]">
              First, we grab the{" "}
              <span className="text-[var(--stage-dim)]">
                exact right guide.
              </span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--stage-muted)] sm:text-base">
              We skipped heavyweight PyTorch containers on purpose. At boot,
              FastAPI reads 22 curated{" "}
              <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                .txt
              </code>{" "}
              guides into a fast Okapi BM25 index (optional pgvector when{" "}
              <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                PGVECTOR_ENABLED=true
              </code>
              ).
            </p>
          </div>

          {/* Desktop 4-column track with single crisp progress rail */}
          <div className="mt-12 hidden lg:block">
            <div className="relative mb-6 px-[12.5%]">
              <div className="h-[2px] w-full rounded-full bg-[var(--stage-border-strong)]" />
              <div
                aria-hidden="true"
                className="relay-progress-line absolute top-0 left-[12.5%] h-[2px] w-[75%] rounded-full"
              />
            </div>

            <div className="grid grid-cols-4 gap-5">
              {RAG_STAGES.map((stage, idx) => {
                const timing = RAG_TIMINGS[idx];
                return (
                  <div
                    key={stage.step}
                    data-from={timing.from}
                    data-to={timing.to}
                    className="relay-step-timed flex h-full flex-col rounded-[20px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-5 shadow-[var(--stage-shadow)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex size-9 items-center justify-center rounded-xl border border-primary/35 bg-primary/12 font-mono text-xs font-semibold text-primary">
                        {stage.step}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--stage-dim)]">
                        {idx + 1} / 4
                      </span>
                    </div>
                    <h3 className="mt-4 text-[0.98rem] font-semibold tracking-tight text-[var(--stage-fg)]">
                      {stage.title}
                    </h3>
                    <code className="mt-2.5 block overflow-x-auto rounded-lg border border-[var(--stage-border)] bg-[var(--stage-elev)] px-2.5 py-2 font-mono text-[10.5px] leading-snug text-primary">
                      {stage.code}
                    </code>
                    <p className="mt-3 text-xs leading-relaxed text-[var(--stage-muted)]">
                      {stage.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile / tablet vertical reveal stack */}
          <div className="mx-auto mt-10 max-w-[600px] lg:hidden">
            {RAG_STAGES.map((stage, idx) => (
              <div key={`m-${stage.step}`}>
                {idx > 0 ? (
                  <span
                    aria-hidden="true"
                    className="relay-link ml-7 block h-6 w-[2px] bg-primary/50"
                  />
                ) : null}
                <div className="relay-step rounded-[20px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-5">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/35 bg-primary/12 font-mono text-xs font-semibold text-primary">
                      {stage.step}
                    </span>
                    <h3 className="text-sm font-semibold text-[var(--stage-fg)]">
                      {stage.title}
                    </h3>
                  </div>
                  <code className="mt-3 block overflow-x-auto rounded-lg border border-[var(--stage-border)] bg-[var(--stage-elev)] px-3 py-2 font-mono text-[10.5px] text-primary">
                    {stage.code}
                  </code>
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--stage-muted)]">
                    {stage.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </RelayScrollController>

      {/* BM25 Funnel + Formula + Aligned 18-Guide Grid */}
      <section className="border-t border-[var(--stage-border)] px-5 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-[1200px] space-y-12">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-stretch">
            <ScrollReveal>
              <Bm25FunnelSvg />
            </ScrollReveal>

            <ScrollReveal delay={80}>
              <div className="flex h-full flex-col justify-between rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-xs font-medium text-[var(--stage-fg)]">
                    backend/rag/vector_store.py
                  </p>
                  <span className="rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-elev)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--stage-muted)]">
                    The whole math
                  </span>
                </div>
                <pre className="overflow-x-auto rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] p-4 font-mono text-[11.5px] leading-relaxed text-[var(--stage-fg)]/90">
                  <code>{`k1 = 1.5
b = 0.75
for doc_id, chunks in _doc_chunks.items():
    for chunk in chunks:
        cl = chunk["length"] or 1
        for term in query_tokens:
            tf = chunk["tokens"].get(term, 0)
            if tf == 0: continue
            df = _chunk_freq.get(term, 0)
            idf = math.log(1 + (N - df + 0.5) / (df + 0.5))
            score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * cl / avg_cl)))`}</code>
                </pre>
              </div>
            </ScrollReveal>
          </div>

          <div className="grid gap-6 md:grid-cols-3 md:items-stretch">
            {GUIDE_GROUPS.map((group, idx) => (
              <ScrollReveal key={group.title} delay={idx * 70}>
                <div className="flex h-full flex-col rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-6">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--stage-border)] pb-3.5">
                    <h3 className="text-sm font-semibold tracking-tight text-[var(--stage-fg)]">
                      {group.title}
                    </h3>
                    <span className="rounded-full bg-primary/12 px-2.5 py-0.5 font-mono text-[10px] font-medium text-primary">
                      {group.guides.length}
                    </span>
                  </div>
                  <ul className="mt-4 space-y-3">
                    {group.guides.map((guide) => (
                      <li
                        key={guide.file}
                        className="flex items-start gap-2.5 text-sm"
                      >
                        <FileText className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <p className="font-medium leading-tight text-[var(--stage-fg)]">
                            {guide.name}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--stage-dim)]">
                            {guide.file}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter 02 — Query Translator & Dual Output Paths */}
      <section
        id="query-generation"
        className="scroll-mt-32 border-t border-[var(--stage-border)] px-5 py-20 sm:px-8 sm:py-28"
      >
        <div className="mx-auto max-w-[1200px]">
          <ScrollReveal className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-primary">
              <Sparkles className="size-3" />
              02 · Query &amp; Output Pipeline
            </span>
            <h2 className="landing-display mt-5 text-[clamp(2.25rem,4.8vw,3.9rem)] font-semibold leading-[1.03] text-[var(--stage-fg)]">
              Smart search, not{" "}
              <span className="text-[var(--stage-dim)]">hopeful guessing.</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--stage-muted)] sm:text-base">
              Vague prompts produce vague notebooks. So{" "}
              <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                rag_service.py
              </code>{" "}
              translates your dataset&apos;s{" "}
              <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                (problem_type, domain)
              </code>{" "}
              pair into a focused ML query before scoring a single chunk.
            </p>
          </ScrollReveal>

          <ScrollReveal delay={60}>
            <div className="mt-14 overflow-hidden rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)]">
              <div className="border-b border-[var(--stage-border)] bg-[var(--stage-elev)] px-6 py-3.5 font-mono text-xs text-[var(--stage-fg)]">
                RAG_QUERIES translation examples
              </div>
              <div className="divide-y divide-[var(--stage-border)]">
                {QUERY_EXAMPLES.map((row) => (
                  <div
                    key={row.key}
                    className="grid items-center gap-2.5 px-6 py-4 md:grid-cols-[260px_28px_1fr] md:gap-4"
                  >
                    <span className="w-fit rounded-full border border-primary/30 bg-primary/10 px-3 py-1 font-mono text-[11px] font-medium text-primary">
                      {row.key}
                    </span>
                    <ArrowRight
                      aria-hidden="true"
                      className="hidden size-4 text-[var(--stage-dim)] md:block"
                    />
                    <p className="min-w-0 font-mono text-xs leading-relaxed wrap-break-word text-[var(--stage-muted)]">
                      &quot;{row.query}&quot;
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </ScrollReveal>

          {/* Balanced side-by-side output cards */}
          <div className="mt-12 grid gap-6 md:grid-cols-2 md:items-stretch">
            <ScrollReveal>
              <div className="flex h-full flex-col rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-7 transition-colors hover:border-primary/40">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                      <MessageSquare className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-[var(--stage-fg)]">
                        Streaming Chat (SSE)
                      </h3>
                      <p className="font-mono text-[10.5px] text-[var(--stage-dim)]">
                        POST /chat/message/stream
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] text-primary">
                    live
                  </span>
                </div>

                <ol className="mt-6 space-y-3.5 text-sm leading-relaxed text-[var(--stage-muted)]">
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      1. Dedupe retries:
                    </strong>{" "}
                    checks{" "}
                    <code className="rounded bg-[var(--stage-card-muted)] px-1 py-0.5 font-mono text-[11px] text-[var(--stage-fg)]">
                      client_message_id
                    </code>{" "}
                    so flaky Wi-Fi never double-sends.
                  </li>
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      2. Rolling memory:
                    </strong>{" "}
                    pairs recent turns with a compressed summary past{" "}
                    <code className="rounded bg-[var(--stage-card-muted)] px-1 py-0.5 font-mono text-[11px] text-[var(--stage-fg)]">
                      SUMMARY_THRESHOLD
                    </code>
                    .
                  </li>
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      3. Ground &amp; stream:
                    </strong>{" "}
                    merges dataset stats + BM25 citations and streams from{" "}
                    <code className="rounded bg-[var(--stage-card-muted)] px-1 py-0.5 font-mono text-[11px] text-[var(--stage-fg)]">
                      gemini-3.5-flash-lite
                    </code>{" "}
                    with automatic fallbacks.
                  </li>
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      4. Save &amp; bust cache:
                    </strong>{" "}
                    logs tokens, persists ordered rows, and clears Redis.
                  </li>
                </ol>
              </div>
            </ScrollReveal>

            <ScrollReveal delay={80}>
              <div className="flex h-full flex-col rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-7 transition-colors hover:border-primary/40">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                      <NotebookPen className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-[var(--stage-fg)]">
                        Notebook Builder (.ipynb)
                      </h3>
                      <p className="font-mono text-[10.5px] text-[var(--stage-dim)]">
                        POST /notebook/generate
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-elev)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--stage-muted)]">
                    nbformat v4
                  </span>
                </div>

                <ol className="mt-6 space-y-3.5 text-sm leading-relaxed text-[var(--stage-muted)]">
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      1. Blueprint first:
                    </strong>{" "}
                    picks the matching outline from{" "}
                    <code className="rounded bg-[var(--stage-card-muted)] px-1 py-0.5 font-mono text-[11px] text-[var(--stage-fg)]">
                      NOTEBOOK_SECTIONS_TEMPLATES
                    </code>
                    .
                  </li>
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      2. Top-5 grounding:
                    </strong>{" "}
                    pulls 5 BM25 chunks (500-token budget) plus real column
                    profiles.
                  </li>
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      3. Safe JSON parse:
                    </strong>{" "}
                    strips stray markdown fences and validates section JSON.
                  </li>
                  <li>
                    <strong className="font-semibold text-[var(--stage-fg)]">
                      4. Never-fail fallback:
                    </strong>{" "}
                    builds clean cells via{" "}
                    <code className="rounded bg-[var(--stage-card-muted)] px-1 py-0.5 font-mono text-[11px] text-[var(--stage-fg)]">
                      nbformat
                    </code>{" "}
                    — falling back to a deterministic template if parsing
                    hiccups.
                  </li>
                </ol>
              </div>
            </ScrollReveal>
          </div>

          <ScrollReveal delay={80}>
            <div className="mt-10 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {NOTEBOOK_TEMPLATES.map((tpl) => (
                <div
                  key={tpl.type}
                  className="rounded-2xl border border-[var(--stage-border)] bg-[var(--stage-card)] p-4 transition-colors hover:border-primary/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-xs font-medium text-primary">
                      {tpl.type}
                    </code>
                    <span className="rounded-full bg-[var(--stage-card-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--stage-dim)]">
                      {tpl.sections}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--stage-muted)]">
                    {tpl.highlights}
                  </p>
                </div>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Chapter 03 — Storage & System Topology */}
      <section
        id="storage"
        className="scroll-mt-32 border-t border-[var(--stage-border)] px-5 py-20 sm:px-8 sm:py-28"
      >
        <div className="mx-auto max-w-[1200px]">
          <ScrollReveal className="mx-auto mb-14 max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-primary">
              <Database className="size-3" />
              03 · Storage &amp; Topology
            </span>
            <h2 className="landing-display mt-5 text-[clamp(2.25rem,4.8vw,3.9rem)] font-semibold leading-[1.03] text-[var(--stage-fg)]">
              Where everything{" "}
              <span className="text-primary">actually lives.</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--stage-muted)] sm:text-base">
              One PostgreSQL database, strictly split ORM ownership, optional
              presigned S3 uploads, and graceful fallbacks everywhere so local
              dev stays painless.
            </p>
          </ScrollReveal>

          <ScrollReveal delay={60}>
            <ArchitectureDiagram />
          </ScrollReveal>

          <div className="mt-10 grid gap-6 md:grid-cols-2 md:items-stretch">
            {STORAGE_STORES.map((store, idx) => (
              <ScrollReveal key={store.id} delay={(idx % 2) * 60}>
                <div className="flex h-full flex-col rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-6 transition-colors hover:border-primary/40">
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-primary">
                    <Database className="size-3" />
                    {store.badge}
                  </span>
                  <h3 className="mt-3.5 text-lg font-semibold tracking-tight text-[var(--stage-fg)]">
                    {store.title}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] text-[var(--stage-dim)]">
                    {store.owner}
                  </p>
                  <ul className="mt-4 flex-1 space-y-2 text-sm text-[var(--stage-fg)]/85">
                    {store.stores.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-5 border-t border-[var(--stage-border)] pt-3.5 text-xs leading-relaxed text-[var(--stage-muted)]">
                    {store.fallback}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Chapter 04 — Honest Engineering Trade-offs */}
      <section
        id="decisions"
        className="scroll-mt-32 border-t border-[var(--stage-border)] px-5 py-20 sm:px-8 sm:py-28"
      >
        <div className="mx-auto max-w-[1200px]">
          <ScrollReveal className="mx-auto mb-14 max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-primary">
              04 · Honest Trade-offs
            </span>
            <h2 className="landing-display mt-5 text-[clamp(2.25rem,4.8vw,3.9rem)] font-semibold leading-[1.03] text-[var(--stage-fg)]">
              Every shortcut we{" "}
              <span className="text-[var(--stage-dim)]">
                skipped on purpose.
              </span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--stage-muted)] sm:text-base">
              Real architecture is picking your headaches carefully. Here are
              the exact pros and cons behind every Omnix decision.
            </p>
          </ScrollReveal>

          <DecisionCards decisions={TECHNICAL_DECISIONS} />

          <ScrollReveal delay={80}>
            <div className="mt-10 flex flex-col items-center gap-8 rounded-[24px] border border-primary/35 bg-[var(--stage-card)] p-7 sm:p-8 lg:flex-row lg:items-center lg:gap-10">
              <SandboxBoundarySvg />
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-primary">
                  Security Boundary
                </span>
                <h3 className="mt-3 text-xl font-semibold tracking-tight text-[var(--stage-fg)]">
                  Untrusted Python never touches FastAPI.
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--stage-muted)]">
                  Primary execution runs right inside your browser tab via{" "}
                  <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                    Pyodide v0.27.4
                  </code>{" "}
                  (WASM) with inline Matplotlib/Seaborn charts. On the server,{" "}
                  <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                    execution_service.py
                  </code>{" "}
                  defaults to{" "}
                  <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                    disabled
                  </code>{" "}
                  and supports isolated{" "}
                  <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                    e2b
                  </code>{" "}
                  Firecracker microVMs (or opt-in local{" "}
                  <code className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--stage-fg)]">
                    subprocess
                  </code>{" "}
                  with resource limits and AST checks).
                </p>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="relative overflow-hidden border-t border-[var(--stage-border)] px-5 py-24 sm:px-8 sm:py-32">
        {CTA_MARKS.map(({ icon: Icon, pos, rot, py, pr }, idx) => (
          <ScrollParallax
            key={pos}
            className={`pointer-events-none absolute ${pos}`}
            style={{ "--py": py, "--pr": pr } as CSSProperties}
          >
            <div
              aria-hidden="true"
              className="squircle-tile parallax-tile grid size-20 place-items-center opacity-35 dark:opacity-25"
              style={{ "--tile-rot": rot } as CSSProperties}
            >
              <Icon
                className={
                  idx % 2 === 0
                    ? "size-8 text-primary"
                    : "size-8 text-[var(--stage-fg)]"
                }
                strokeWidth={1.6}
              />
            </div>
          </ScrollParallax>
        ))}

        <ScrollReveal className="relative z-10 mx-auto max-w-[820px] text-center">
          <h2 className="landing-display text-[clamp(2.5rem,6vw,5rem)] font-semibold leading-[1.02] text-[var(--stage-fg)]">
            Now go break a <span className="text-primary">CSV</span> with it.
          </h2>
          <p className="mx-auto mt-5 max-w-lg text-base text-[var(--stage-muted)]">
            Free to start with up to 10 projects, 3 one-click sample datasets,
            and clean downloadable notebooks.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              className="group h-12 w-full rounded-[10px] bg-primary px-8 text-[0.95rem] font-semibold text-primary-foreground shadow-none hover:opacity-90 sm:w-auto"
              nativeButton={false}
              render={<Link href="/sign-up" />}
            >
              <span>Get Started Free</span>
              <ArrowRight className="ml-1.5 size-4 transition-transform group-hover:translate-x-0.5" />
            </Button>
            <Button
              variant="outline"
              className="h-12 w-full rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-6 text-sm font-medium text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)] sm:w-auto"
              nativeButton={false}
              render={<Link href="/" />}
            >
              <ArrowLeft className="mr-1.5 size-4" />
              <span>Back to Home</span>
            </Button>
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
}
