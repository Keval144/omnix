import {
  ArrowUp,
  CheckCircle2,
  Database,
  FileCode2,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Terminal,
} from "lucide-react";

import { RelayScrollController } from "./scroll-choreography";

const STEPS = [
  {
    key: "bm25",
    lane: "AI Chat",
    title: "BM25",
    detail: "Retrieves from 18 curated ML guides",
    icon: Sparkles,
    accent: "text-primary",
    from: "0.08",
    to: "0.24",
    area: "lg:col-[2/4] lg:row-start-2",
  },
  {
    key: "assistant",
    lane: "AI Chat",
    title: "Assistant",
    detail: "Streams grounded SSE guidance",
    icon: Sparkles,
    accent: "text-[var(--stage-fg)]",
    from: "0.28",
    to: "0.44",
    area: "lg:col-[4/6] lg:row-start-2",
  },
  {
    key: "generator",
    lane: "AI Chat",
    title: "Generator",
    detail: "Builds versioned .ipynb (v1–v10)",
    icon: FileCode2,
    accent: "text-primary",
    from: "0.48",
    to: "0.64",
    area: "lg:col-[6/8] lg:row-start-2",
  },
  {
    key: "pyodide",
    lane: "Notebook",
    title: "Pyodide",
    detail: "Runs Python cells right in WASM",
    icon: Terminal,
    accent: "text-amber-500",
    from: "0.68",
    to: "0.84",
    area: "lg:col-[7/9] lg:row-start-3",
  },
  {
    key: "done",
    lane: "Export",
    title: "Done",
    detail: "Download .ipynb / .py or share link",
    icon: CheckCircle2,
    accent: "text-primary",
    from: "0.86",
    to: "1.0",
    area: "lg:col-[8/11] lg:row-start-1",
    isDone: true,
  },
];

export function WorkflowSection() {
  return (
    <RelayScrollController
      id="how-it-works"
      className="px-4 py-16 sm:px-6 lg:px-10"
    >
      <div className="relay-stage mx-auto max-w-[1260px]">
        <h2 className="landing-display text-center text-[clamp(2.5rem,6vw,5.1rem)] font-semibold text-[var(--stage-fg)]">
          <span className="block">Use your data, chat,</span>
          <span className="block lg:ml-[0.55em]">and notebooks together</span>
        </h2>

        {/* Desktop sticky scroll-scrubbed grid matching t3.codes `.relay` */}
        <div className="mt-10 hidden lg:grid lg:grid-cols-[116px_repeat(9,minmax(0,1fr))] lg:grid-rows-[210px_118px_118px]">
          {/* Horizontal lane labels & hairlines */}
          <div className="col-span-full row-start-1 flex items-center border-t border-[var(--stage-border)]">
            <span className="w-[108px] font-mono text-xs font-semibold text-[var(--stage-fg)]">
              Dataset
            </span>
          </div>
          <div className="col-span-full row-start-2 flex items-center border-t border-[var(--stage-border)]">
            <span className="w-[108px] font-mono text-xs font-semibold text-[var(--stage-fg)]">
              AI Chat
            </span>
          </div>
          <div className="col-span-full row-start-3 flex items-center border-t border-[var(--stage-border)]">
            <span className="w-[108px] font-mono text-xs font-semibold text-[var(--stage-fg)]">
              Notebook
            </span>
          </div>

          {/* Animated SVG/CSS wires drawn by scroll `--p` */}
          <div
            aria-hidden="true"
            className="pointer-events-none relative col-[2/11] row-[1/4]"
          >
            {/* A: Composer down into BM25 */}
            <i
              data-from="0.00"
              data-to="0.12"
              className="relay-wire relay-wire-v absolute"
              style={{
                left: "11.11%",
                top: "152px",
                height: "117px",
              }}
            />
            {/* B: BM25 right into Assistant */}
            <i
              data-from="0.20"
              data-to="0.32"
              className="relay-wire relay-wire-h absolute"
              style={{
                left: "21.2%",
                top: "269px",
                width: "2.2%",
              }}
            />
            {/* C: Assistant right into Generator */}
            <i
              data-from="0.40"
              data-to="0.52"
              className="relay-wire relay-wire-h absolute"
              style={{
                left: "43.4%",
                top: "269px",
                width: "2.2%",
              }}
            />
            {/* D: Generator down into Pyodide */}
            <i
              data-from="0.60"
              data-to="0.72"
              className="relay-wire relay-wire-v absolute"
              style={{
                left: "61.1%",
                top: "269px",
                height: "118px",
              }}
            />
            {/* E: Pyodide shooting UP into Done card */}
            <i
              data-from="0.78"
              data-to="0.90"
              className="relay-wire relay-wire-v-up absolute"
              style={{
                left: "72.2%",
                top: "105px",
                height: "282px",
              }}
            />
          </div>

          {/* Row 1 left: Composer bubble */}
          <div className="relay-composer z-10 col-[2/7] row-start-1 self-center px-2">
            <div className="rounded-[24px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-5 shadow-[var(--stage-shadow)]">
              <p className="text-[1.12rem] leading-[1.58] tracking-tight text-[var(--stage-fg)]">
                Profile{" "}
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--stage-border-strong)] bg-[var(--stage-card-muted)] px-2 py-0.5 font-mono text-[0.78em] text-[var(--stage-fg)]">
                  <FileSpreadsheet className="size-3 text-primary" />
                  customer_churn.csv
                </span>
                , predict{" "}
                <span className="inline-flex items-center rounded-md border border-primary/35 bg-primary/12 px-2 py-0.5 font-mono text-[0.78em] text-primary">
                  Churn
                </span>{" "}
                with{" "}
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--stage-border-strong)] bg-[var(--stage-card-muted)] px-2 py-0.5 font-mono text-[0.78em] text-[var(--stage-fg)]">
                  <Sparkles className="size-3 text-primary" />
                  classification_pipeline.txt
                </span>
              </p>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--stage-border)] pt-3">
                <span className="inline-flex size-7 items-center justify-center rounded-full border border-[var(--stage-border)] text-[var(--stage-dim)]">
                  <Plus className="size-3.5" />
                </span>
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--stage-muted)]">
                    <Sparkles className="size-3 text-primary" />
                    Gemini Flash
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground"
                  >
                    <ArrowUp className="size-3.5" strokeWidth={2.5} />
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Timed step cards flying in sequentially on scroll */}
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.key}
                data-from={step.from}
                data-to={step.to}
                className={`relay-step-timed z-10 self-center px-2 ${step.area}`}
              >
                <div
                  className={`flex items-center gap-3 rounded-2xl border p-3.5 shadow-[var(--stage-shadow)] ${
                    step.isDone
                      ? "border-primary/45 bg-[var(--stage-card)]"
                      : "border-[var(--stage-border-strong)] bg-[var(--stage-card)]"
                  }`}
                >
                  <div
                    className={`flex size-10 shrink-0 items-center justify-center rounded-[25%] border ${
                      step.isDone
                        ? "border-primary/30 bg-primary/15"
                        : "border-[var(--stage-border)] bg-[var(--stage-card-muted)]"
                    }`}
                  >
                    <Icon className={`size-4 ${step.accent}`} />
                  </div>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-semibold ${
                        step.isDone ? "text-primary" : "text-[var(--stage-fg)]"
                      }`}
                    >
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--stage-muted)]">
                      {step.detail}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Mobile / tablet vertical scroll-reveal timeline */}
        <div className="mx-auto mt-10 max-w-[600px] lg:hidden">
          <div className="relay-step rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-5">
            <div className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[var(--stage-dim)]">
              <Database className="size-3.5 text-primary" />
              <span>Dataset</span>
            </div>
            <p className="text-base leading-relaxed text-[var(--stage-fg)]">
              Profile{" "}
              <span className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs">
                customer_churn.csv
              </span>
              , predict{" "}
              <span className="rounded bg-primary/12 px-1.5 py-0.5 font-mono text-xs text-primary">
                Churn
              </span>{" "}
              using{" "}
              <span className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-xs">
                classification_pipeline.txt
              </span>
            </p>
          </div>

          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div key={`m-${step.key}`}>
                <span
                  aria-hidden="true"
                  className="relay-link ml-9 block h-8 w-[2px] bg-primary/50"
                />
                <div
                  className={`relay-step flex items-center gap-3.5 rounded-2xl border p-4 ${
                    step.isDone
                      ? "border-primary/45 bg-[var(--stage-card)]"
                      : "border-[var(--stage-border-strong)] bg-[var(--stage-card)]"
                  }`}
                >
                  <div
                    className={`flex size-10 shrink-0 items-center justify-center rounded-[25%] border ${
                      step.isDone
                        ? "border-primary/30 bg-primary/15"
                        : "border-[var(--stage-border)] bg-[var(--stage-card-muted)]"
                    }`}
                  >
                    <Icon className={`size-4 ${step.accent}`} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        className={`text-sm font-semibold ${
                          step.isDone
                            ? "text-primary"
                            : "text-[var(--stage-fg)]"
                        }`}
                      >
                        {step.title}
                      </p>
                      <span className="font-mono text-[10px] text-[var(--stage-dim)]">
                        {step.lane}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--stage-muted)]">
                      {step.detail}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </RelayScrollController>
  );
}
