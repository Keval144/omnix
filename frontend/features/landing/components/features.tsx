import {
  Check,
  Database,
  FileCode2,
  Link2,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { CSSProperties } from "react";

import { ProductPreview } from "./product-preview";
import { ScrollParallax, ScrollReveal } from "./scroll-choreography";

function ArtifactSchema() {
  const cols = [
    { name: "tenure_months", dtype: "int64", fill: 100 },
    { name: "monthly_charges", dtype: "float64", fill: 98 },
    { name: "total_charges", dtype: "float64", fill: 92 },
    { name: "contract_type", dtype: "object", fill: 100 },
    { name: "Churn ★", dtype: "target", fill: 100, target: true },
  ];

  return (
    <div className="space-y-3 font-mono text-[11px]">
      <div className="flex items-center justify-between text-[10px] text-[var(--stage-dim)]">
        <span>customer_churn.csv</span>
        <span className="text-primary">7,043 rows</span>
      </div>
      <div className="space-y-2.5 pt-1">
        {cols.map((col) => (
          <div key={col.name} className="space-y-1">
            <div className="flex items-center justify-between">
              <span
                className={
                  col.target
                    ? "font-semibold text-primary"
                    : "text-[var(--stage-fg)]"
                }
              >
                {col.name}
              </span>
              <span className="text-[10px] text-[var(--stage-dim)]">
                {col.dtype}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--stage-border)]">
              <div
                className={
                  col.fill < 95
                    ? "h-full rounded-full bg-amber-500/80"
                    : "h-full rounded-full bg-primary"
                }
                style={{ width: `${col.fill}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] p-2.5 text-[10px] text-[var(--stage-muted)]">
        Profiled asynchronously off the FastAPI event loop.
      </div>
    </div>
  );
}

function ArtifactChat() {
  return (
    <div className="space-y-3 text-xs">
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-primary px-3 py-2 text-[11.5px] font-medium text-primary-foreground">
          Which metric should I optimize?
        </div>
      </div>
      <div className="rounded-2xl rounded-tl-sm border border-[var(--stage-border)] bg-[var(--stage-elev)] p-3 text-[11.5px] leading-relaxed text-[var(--stage-muted)]">
        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] text-primary">
          <Sparkles className="size-3" />
          <span>model_evaluation.txt</span>
        </div>
        Churn is imbalanced (26.5% positive). Optimize{" "}
        <span className="font-mono text-[var(--stage-fg)]">ROC-AUC</span> and
        track <span className="font-mono text-[var(--stage-fg)]">F1-score</span>{" "}
        on a stratified holdout split.
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-[var(--stage-border)] bg-[var(--stage-card-muted)] px-3 py-2 font-mono text-[10px] text-[var(--stage-dim)]">
        <span className="size-1.5 rounded-full bg-primary" />
        <span>Streaming over SSE</span>
      </div>
    </div>
  );
}

function ArtifactPyodide() {
  return (
    <div className="space-y-3 font-mono text-[10.5px]">
      <div className="rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] p-3 leading-relaxed text-[var(--stage-fg)]/90">
        <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--stage-dim)]">
          <span>In [4]</span>
          <span className="text-primary">Python</span>
        </div>
        <pre className="overflow-hidden">
          <code>{`model.fit(X_train, y_train)
proba = model.predict_proba(X_test)
auc = roc_auc_score(y_test, proba[:, 1])
print(f"ROC-AUC: {auc:.3f}")`}</code>
        </pre>
      </div>
      <div className="rounded-xl border border-primary/25 bg-primary/10 p-3">
        <div className="flex items-center justify-between text-[10px] text-[var(--stage-muted)]">
          <span>stdout</span>
          <span className="text-primary">Pyodide v0.27.4</span>
        </div>
        <p className="mt-1.5 text-sm font-semibold text-primary">
          ROC-AUC: 0.874
        </p>
        <p className="mt-0.5 text-[10px] text-[var(--stage-dim)]">
          Executed in browser WASM · 2.4s
        </p>
      </div>
    </div>
  );
}

function ArtifactShare() {
  const versions = [
    { v: "v4", note: "Tuned Random Forest", current: true },
    { v: "v3", note: "Added class_weight", current: false },
    { v: "v2", note: "Pipeline imputation", current: false },
    { v: "v1", note: "Logistic baseline", current: false },
  ];

  return (
    <div className="space-y-2.5">
      {versions.map((item) => (
        <div
          key={item.v}
          className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs ${
            item.current
              ? "border-primary/35 bg-primary/10"
              : "border-[var(--stage-border)] bg-[var(--stage-elev)]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[11px] font-semibold text-primary">
              {item.v}
            </span>
            <span className="text-[11.5px] text-[var(--stage-fg)]">
              {item.note}
            </span>
          </div>
          {item.current ? <Check className="size-3.5 text-primary" /> : null}
        </div>
      ))}
      <div className="mt-3 flex items-center justify-between rounded-xl border border-[var(--stage-border-strong)] bg-[var(--stage-card-muted)] px-3 py-2 font-mono text-[10px] text-[var(--stage-muted)]">
        <span className="truncate">/share/9f2a…c81d</span>
        <Link2 className="size-3.5 shrink-0 text-primary" />
      </div>
    </div>
  );
}

const ARTIFACTS = [
  {
    caption: "Every column, type, and null rate.",
    icon: Database,
    offset: "lg:mt-12",
    rot: "-6deg",
    py: "30px",
    pr: "3deg",
    content: <ArtifactSchema />,
  },
  {
    caption: "Streaming answers backed by guides.",
    icon: Sparkles,
    offset: "lg:-mt-4",
    rot: "3deg",
    py: "-24px",
    pr: "-2.5deg",
    content: <ArtifactChat />,
  },
  {
    caption: "Run Python cells right in your browser.",
    icon: Terminal,
    offset: "lg:mt-16",
    rot: "-3deg",
    py: "34px",
    pr: "2.5deg",
    content: <ArtifactPyodide />,
  },
  {
    caption: "Up to 10 versions, one share link.",
    icon: FileCode2,
    offset: "lg:mt-0",
    rot: "5deg",
    py: "-20px",
    pr: "-3deg",
    content: <ArtifactShare />,
  },
];

export function FeaturesSection() {
  return (
    <section
      id="features"
      className="scroll-mt-20 overflow-x-clip px-4 py-20 sm:px-6 sm:py-28 lg:px-10"
    >
      <div className="mx-auto max-w-[1320px]">
        <ScrollReveal>
          <h2 className="landing-display text-center text-[clamp(2.4rem,5.6vw,4.7rem)] font-semibold text-[var(--stage-fg)]">
            <span className="block">One workspace from raw data</span>
            <span className="block text-[var(--stage-dim)]">
              to PyTorch &amp; ML notebooks
            </span>
          </h2>
        </ScrollReveal>

        {/* Staggered 4-frame showcase with exact t3.codes tilt & scroll glide */}
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4 lg:items-start lg:gap-5">
          {ARTIFACTS.map((item) => {
            const Icon = item.icon;
            return (
              <ScrollParallax
                key={item.caption}
                className={item.offset}
                style={
                  {
                    "--r": item.rot,
                    "--py": item.py,
                    "--pr": item.pr,
                  } as CSSProperties
                }
              >
                <figure className="parallax-card flex flex-col">
                  <div className="landing-device-frame">
                    <div className="min-h-[300px] rounded-[26px] border border-[var(--stage-border)] bg-[var(--stage-bg)] p-4">
                      <div className="mb-4 flex items-center justify-between">
                        <span className="inline-flex size-8 items-center justify-center rounded-xl border border-[var(--stage-border)] bg-[var(--stage-card)]">
                          <Icon className="size-4 text-primary" />
                        </span>
                        <span className="font-mono text-[10px] text-[var(--stage-dim)]">
                          Omnix
                        </span>
                      </div>
                      {item.content}
                    </div>
                  </div>
                  <figcaption className="mt-4 px-2 text-center text-sm font-medium tracking-tight text-[var(--stage-muted)] lg:text-left">
                    {item.caption}
                  </figcaption>
                </figure>
              </ScrollParallax>
            );
          })}
        </div>

        {/* Interactive live preview workbench */}
        <div id="workbench" className="scroll-mt-24 pt-24 sm:pt-28">
          <ScrollReveal>
            <div className="mx-auto max-w-2xl text-center">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-primary">
                Interactive Preview
              </p>
              <h3 className="landing-display mt-3 text-[clamp(2rem,4vw,3.15rem)] font-semibold text-[var(--stage-fg)]">
                Try the workspace right now
              </h3>
              <p className="mt-3 text-sm text-[var(--stage-muted)] sm:text-base">
                Switch sample datasets, stream grounded chat prompts, inspect
                column completeness, or toggle notebook versions.
              </p>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={100}>
            <ProductPreview />
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
