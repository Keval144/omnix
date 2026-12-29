import {
  Cpu,
  FileCode2,
  FileSpreadsheet,
  MessageSquare,
  Sparkles,
} from "lucide-react";
import type { CSSProperties } from "react";

/**
 * Crisp layered hero schematic for /how-it-works.
 * Built with real HTML/Tailwind cards + SVG animated bezier pipes so every
 * label renders razor-sharp at every screen size (no tiny SVG text).
 */
export function OmnixMachineSvg() {
  return (
    <div className="landing-device-frame relative mx-auto w-full max-w-[560px]">
      <div className="relative overflow-hidden rounded-[26px] border border-[var(--stage-border)] bg-[var(--stage-bg)] p-5 sm:p-6">
        {/* Soft emerald glow behind BM25 hub */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-48 w-48 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-20 blur-[70px]"
          style={{ background: "var(--primary)" }}
        />

        {/* Top chrome bar */}
        <div className="relative z-10 mb-5 flex items-center justify-between border-b border-[var(--stage-border)] pb-3 font-mono text-[10.5px] text-[var(--stage-dim)]">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-primary" />
            omnix_architecture
          </span>
          <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[10px] font-medium text-primary">
            end-to-end
          </span>
        </div>

        {/* Clean 3-column flow with animated SVG connector paths */}
        <div className="relative z-10 grid grid-cols-1 items-center gap-4 sm:grid-cols-[1fr_auto_1.08fr_auto_1fr] sm:gap-2">
          {/* Input: Dataset */}
          <div className="rounded-2xl border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-3.5 text-center shadow-sm">
            <div className="mx-auto flex size-10 items-center justify-center rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] text-primary">
              <FileSpreadsheet className="size-5" />
            </div>
            <p className="mt-2.5 text-xs font-semibold text-[var(--stage-fg)]">
              Dataset
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[var(--stage-dim)]">
              CSV · XLSX
            </p>
          </div>

          {/* Animated connector 1 */}
          <svg
            viewBox="0 0 36 16"
            className="mx-auto hidden h-4 w-7 shrink-0 sm:block"
            aria-hidden="true"
          >
            <line
              x1="0"
              y1="8"
              x2="28"
              y2="8"
              stroke="var(--primary)"
              strokeWidth="2"
              className="svg-flow-line"
            />
            <path
              d="M25 3l6 5-6 5"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          {/* Center Core: BM25 Hub */}
          <div className="rounded-2xl border border-primary/50 bg-primary/10 p-4 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Sparkles className="size-5" />
            </div>
            <p className="mt-2.5 text-sm font-semibold text-[var(--stage-fg)]">
              BM25 RAG
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-primary">
              22 ML &amp; DL guides
            </p>
            <div className="mt-2.5 flex justify-center gap-1">
              <span className="h-1 w-6 rounded-full bg-primary" />
              <span className="h-1 w-4 rounded-full bg-primary/50" />
              <span className="h-1 w-3 rounded-full bg-primary/30" />
            </div>
          </div>

          {/* Animated connector 2 (branches into 3 outputs) */}
          <svg
            viewBox="0 0 36 140"
            className="mx-auto hidden h-[132px] w-7 shrink-0 sm:block"
            aria-hidden="true"
          >
            <path
              d="M0 70 C 16 70, 14 22, 34 22"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="1.8"
              className="svg-flow-line"
            />
            <path
              d="M0 70 L 34 70"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="1.8"
              className="svg-flow-line"
            />
            <path
              d="M0 70 C 16 70, 14 118, 34 118"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="1.8"
              className="svg-flow-line"
            />
          </svg>

          {/* Right Outputs stack */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-1 sm:gap-2.5">
            {[
              { label: "SSE Chat", sub: "350 tok", icon: MessageSquare },
              { label: ".ipynb v4", sub: "500 tok", icon: FileCode2 },
              { label: "Pyodide", sub: "WASM", icon: Cpu },
            ].map((out) => {
              const Icon = out.icon;
              return (
                <div
                  key={out.label}
                  className="flex flex-col items-center gap-1.5 rounded-xl border border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-2.5 py-2.5 text-center sm:flex-row sm:gap-2.5 sm:text-left"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--stage-elev)] text-primary">
                    <Icon className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold leading-tight text-[var(--stage-fg)]">
                      {out.label}
                    </p>
                    <p className="font-mono text-[9.5px] text-[var(--stage-dim)]">
                      {out.sub}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer legend strip */}
        <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--stage-border)] pt-3.5 font-mono text-[10px] text-[var(--stage-dim)]">
          <span>Async FastAPI + Better-auth JWKS</span>
          <span className="text-primary">0 server exec()</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Clean BM25 ranking snapshot bar card.
 */
export function Bm25FunnelSvg() {
  const bars = [
    { label: "classification", w: 92, score: "8.4", top: true },
    { label: "feature_eng", w: 78, score: "7.1", top: true },
    { label: "model_eval", w: 71, score: "6.6", top: true },
    { label: "data_cleaning", w: 62, score: "5.2", top: true },
    { label: "tuning", w: 48, score: "4.0", top: true },
    { label: "nlp_pipeline", w: 18, score: "0.7", top: false },
  ];

  return (
    <div className="flex h-full flex-col justify-between rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--stage-fg)]">
            Live Ranking Snapshot
          </p>
          <p className="mt-0.5 text-xs text-[var(--stage-dim)]">
            Top 5 chunks kept under a 500-token budget · max_per_doc = 2
          </p>
        </div>
        <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] text-primary">
          k1=1.5 · b=0.75
        </span>
      </div>

      <div className="space-y-3">
        {bars.map((bar) => (
          <div
            key={bar.label}
            className="grid grid-cols-[124px_1fr_40px] items-center gap-3 font-mono text-[11px]"
          >
            <span
              className={
                bar.top ? "text-[var(--stage-fg)]" : "text-[var(--stage-dim)]"
              }
            >
              {bar.label}.txt
            </span>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--stage-border)]">
              <div
                className={
                  bar.top
                    ? "h-full rounded-full bg-primary transition-all duration-700"
                    : "h-full rounded-full bg-[var(--stage-border-strong)]"
                }
                style={{ width: `${bar.w}%` } as CSSProperties}
              />
            </div>
            <span
              className={`text-right tabular-nums ${
                bar.top ? "text-primary" : "text-[var(--stage-dim)]"
              }`}
            >
              {bar.score}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Security boundary diagram separating stateless FastAPI from browser WASM / E2B.
 */
export function SandboxBoundarySvg() {
  return (
    <svg
      viewBox="0 0 296 124"
      className="h-auto w-full max-w-[296px] shrink-0"
      role="img"
      aria-label="Security boundary diagram separating FastAPI from browser Pyodide WASM sandbox"
    >
      <rect
        x="6"
        y="16"
        width="108"
        height="92"
        rx="16"
        fill="var(--stage-elev)"
        stroke="var(--stage-border-strong)"
        strokeWidth="1.5"
      />
      <text
        x="60"
        y="49"
        textAnchor="middle"
        className="fill-[var(--stage-fg)] font-sans text-[12px] font-semibold"
      >
        FastAPI API
      </text>
      <text
        x="60"
        y="68"
        textAnchor="middle"
        className="fill-[var(--stage-dim)] font-mono text-[9.5px]"
      >
        No exec()
      </text>
      <text
        x="60"
        y="85"
        textAnchor="middle"
        className="fill-primary font-mono text-[9px]"
      >
        stateless
      </text>

      <line
        x1="140"
        y1="10"
        x2="140"
        y2="114"
        stroke="var(--primary)"
        strokeWidth="2"
        strokeDasharray="5 6"
      />
      <circle
        cx="140"
        cy="62"
        r="12"
        fill="var(--stage-card)"
        stroke="var(--primary)"
        strokeWidth="1.5"
      />
      <path
        d="M136 62l3 3 5-6"
        fill="none"
        stroke="var(--primary)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <rect
        x="166"
        y="16"
        width="124"
        height="92"
        rx="16"
        fill="var(--primary)"
        fillOpacity="0.08"
        stroke="var(--primary)"
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
      <text
        x="228"
        y="46"
        textAnchor="middle"
        className="fill-[var(--stage-fg)] font-sans text-[12px] font-semibold"
      >
        Browser Tab
      </text>
      <text
        x="228"
        y="65"
        textAnchor="middle"
        className="fill-primary font-mono text-[10px] font-semibold"
      >
        Pyodide v0.27.4
      </text>
      <text
        x="228"
        y="83"
        textAnchor="middle"
        className="fill-[var(--stage-muted)] font-mono text-[9px]"
      >
        or E2B microVM
      </text>
    </svg>
  );
}
