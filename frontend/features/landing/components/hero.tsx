import {
  ArrowRight,
  BookOpen,
  Code2,
  Cpu,
  FileCode2,
  FileSpreadsheet,
  GitBranch,
  Play,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { Button } from "@/components/shadcn-ui/button";
import { HeroParallaxStage } from "./scroll-choreography";

function Laurel({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="currentColor"
      viewBox="0 0 36 86"
    >
      <path d="M29 82c-5-8-10-18-12-30-2-12-1-24 2-36l2 1c-3 11-4 23-2 34 2 11 6 21 12 29l-2 2Z" />
      <ellipse cx="14" cy="14" rx="4.5" ry="9" transform="rotate(-24 14 14)" />
      <ellipse cx="11" cy="28" rx="4.5" ry="9" transform="rotate(-38 11 28)" />
      <ellipse cx="10" cy="43" rx="4.5" ry="9" transform="rotate(-48 10 43)" />
      <ellipse cx="13" cy="58" rx="4.5" ry="9" transform="rotate(-56 13 58)" />
      <ellipse
        cx="20"
        cy="72"
        rx="4.5"
        ry="8.5"
        transform="rotate(-64 20 72)"
      />
      <ellipse cx="24" cy="20" rx="3.8" ry="7.5" transform="rotate(24 24 20)" />
      <ellipse cx="22" cy="35" rx="3.8" ry="7.5" transform="rotate(14 22 35)" />
      <ellipse cx="22" cy="50" rx="3.8" ry="7.5" transform="rotate(6 22 50)" />
      <ellipse cx="25" cy="64" rx="3.8" ry="7.5" transform="rotate(-4 25 64)" />
    </svg>
  );
}

const FLOATING_MARKS = [
  {
    label: "CSV / ZIP",
    icon: FileSpreadsheet,
    className: "left-[6%] top-[6%] size-20 sm:size-24 lg:left-[2%] lg:top-[3%]",
    iconClass: "size-8 text-primary sm:size-10",
    rot: "-9deg",
    delay: "60ms",
    mx: "-44px",
    my: "110px",
    mr: "-26deg",
  },
  {
    label: "PyTorch / DL",
    icon: Sparkles,
    className:
      "left-[29%] top-[19%] size-16 sm:size-20 lg:left-[24%] lg:top-[18%]",
    iconClass: "size-7 text-[var(--stage-fg)] sm:size-8",
    rot: "7deg",
    delay: "140ms",
    mx: "-18px",
    my: "155px",
    mr: "28deg",
  },
  {
    label: "20 Guides",
    icon: BookOpen,
    className:
      "right-[6%] top-[2%] size-14 sm:size-16 lg:right-[2%] lg:top-[1%]",
    iconClass: "size-6 text-[var(--stage-fg)] sm:size-7",
    rot: "11deg",
    delay: "210ms",
    mx: "32px",
    my: "130px",
    mr: "34deg",
  },
  {
    label: "Notebook",
    icon: FileCode2,
    className:
      "bottom-[18%] -left-[2%] hidden size-14 sm:grid sm:size-16 lg:-left-[5%]",
    iconClass: "size-6 text-primary",
    rot: "-12deg",
    delay: "280ms",
    mx: "-52px",
    my: "85px",
    mr: "-22deg",
  },
  {
    label: "Pyodide",
    icon: Cpu,
    className:
      "-bottom-[2%] right-[1%] size-20 sm:size-24 lg:-bottom-[3%] lg:-right-[1%]",
    iconClass: "size-9 text-primary sm:size-10",
    rot: "8deg",
    delay: "340ms",
    mx: "46px",
    my: "165px",
    mr: "18deg",
  },
];

const HERO_THREADS = [
  {
    file: "hymenoptera_data.zip",
    title: "PyTorch ResNet50 + Grad-CAM",
    status: "GPU",
    statusClass: "text-primary",
    time: "2m",
  },
  {
    file: "customer_churn.csv",
    title: "Random Forest baseline pipeline",
    status: "Done",
    statusClass: "text-[var(--stage-muted)]",
    time: "14m",
  },
  {
    file: "speech_commands.zip",
    title: "torchaudio SpecAugment + AST",
    status: "v2",
    statusClass: "text-amber-500",
    time: "28m",
  },
  {
    file: "retail_sales.xlsx",
    title: "Inspect missing dates & schema",
    status: "EDA",
    statusClass: "text-[var(--stage-dim)]",
    time: "1h",
  },
];

export function Hero() {
  return (
    <section className="relative overflow-x-clip px-4 pt-10 pb-20 sm:px-6 sm:pt-14 sm:pb-24 lg:px-10 lg:pt-16 lg:pb-28">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-[-10%] h-[520px] w-[520px] rounded-full opacity-[0.09] blur-[120px] dark:opacity-[0.14]"
        style={{ background: "var(--primary)" }}
      />

      <div className="mx-auto grid max-w-[1320px] items-center gap-14 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)] lg:gap-10">
        {/* Left editorial column */}
        <div className="relative z-10 max-w-[560px]">
          <h1 className="landing-display animate-rise text-[clamp(3.15rem,6.4vw,5.4rem)] font-semibold text-[var(--stage-fg)]">
            <span className="block">The better way</span>
            <span className="block">to build with</span>
            <span className="block text-primary">your data.</span>
          </h1>

          <p
            className="animate-rise mt-7 max-w-[460px] text-[1.05rem] leading-relaxed text-[var(--stage-muted)] sm:text-[1.125rem]"
            style={{ animationDelay: "70ms" }}
          >
            Upload CSV, Excel, image, audio, video, or{" "}
            <span className="font-mono text-[0.95em] text-[var(--stage-fg)]">
              .zip
            </span>{" "}
            datasets—then ship grounded{" "}
            <strong className="font-semibold text-[var(--stage-fg)]">
              PyTorch &amp; ML notebooks
            </strong>{" "}
            in minutes.
          </p>

          <div
            className="animate-rise mt-8 max-w-[420px] space-y-2.5"
            style={{ animationDelay: "130ms" }}
          >
            <Button
              className="group h-12 w-full rounded-[10px] bg-primary text-[0.95rem] font-semibold text-primary-foreground shadow-none transition-opacity hover:opacity-90"
              nativeButton={false}
              render={<Link href="/sign-up" />}
            >
              <span>Get Started Free</span>
              <ArrowRight className="ml-1.5 size-4 transition-transform group-hover:translate-x-0.5" />
            </Button>

            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="outline"
                className="h-10 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-2 text-xs font-medium text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)] sm:text-[0.8rem]"
                nativeButton={false}
                render={<Link href="/how-it-works" />}
              >
                <BookOpen className="size-3.5 text-[var(--stage-muted)]" />
                <span>Docs</span>
              </Button>
              <Button
                variant="outline"
                className="h-10 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-2 text-xs font-medium text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)] sm:text-[0.8rem]"
                nativeButton={false}
                render={<Link href="#workbench" />}
              >
                <Play className="size-3 text-primary" />
                <span>Preview</span>
              </Button>
              <Button
                variant="outline"
                className="h-10 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-2 text-xs font-medium text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)] sm:text-[0.8rem]"
                nativeButton={false}
                render={<Link href="/sign-in" />}
              >
                <Code2 className="size-3.5 text-[var(--stage-muted)]" />
                <span>Sign in</span>
              </Button>
            </div>
          </div>

          <div
            className="animate-rise mt-8 max-w-[420px] pt-1"
            style={{ animationDelay: "190ms" }}
          >
            <div className="inline-flex items-center justify-center gap-2.5 rounded-full border border-[var(--stage-border)] bg-[var(--stage-card)]/70 px-3.5 py-1.5 text-center sm:justify-start">
              <Laurel className="h-8 w-3.5 shrink-0 text-[var(--stage-fg)]/75" />
              <div className="leading-tight">
                <p className="text-xs font-semibold tracking-tight text-[var(--stage-fg)] sm:text-[13px]">
                  22 ML &amp; DL Guides
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-[var(--stage-dim)]">
                  BM25 Grounded · PyTorch · Pyodide WASM · Free
                </p>
              </div>
              <Laurel className="h-8 w-3.5 shrink-0 -scale-x-100 text-[var(--stage-fg)]/75" />
            </div>

            <p className="mt-4 text-center text-sm leading-relaxed text-[var(--stage-muted)] sm:text-left sm:pl-1">
              <span className="text-[var(--stage-fg)]">
                Up to 10 free projects.
              </span>{" "}
              400 MiB multimodal{" "}
              <span className="font-mono text-xs text-primary">.zip</span>{" "}
              bundles, 50 MiB tabular uploads, versioned{" "}
              <span className="font-mono text-xs text-primary">.ipynb</span>{" "}
              history, and 1-click Colab GPU export.
            </p>
          </div>
        </div>

        {/* Right overlapping angled collage with scroll-driven cascade */}
        <HeroParallaxStage className="relative mx-auto w-full max-w-[700px] pt-14 pb-10 lg:mx-0 lg:max-w-none lg:pt-8 lg:pb-12">
          {/* Background tilted workspace desktop card */}
          <div
            className="hero-drift-back relative ml-auto w-[96%] overflow-hidden rounded-2xl border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-0 shadow-[var(--stage-shadow)] lg:w-[92%] lg:translate-y-16"
            style={{ minHeight: 360 }}
          >
            <div className="flex items-center justify-between border-b border-[var(--stage-border)] bg-[var(--stage-card-muted)] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--stage-fg)]">
                <span className="inline-flex size-2 rounded-full bg-primary" />
                <span>Omnix Workspace</span>
                <span className="hidden font-mono text-[10px] text-[var(--stage-dim)] sm:inline">
                  / dashboard / churn
                </span>
              </div>
              <span className="font-mono text-[10px] text-[var(--stage-dim)]">
                nbformat v4
              </span>
            </div>

            <div className="grid grid-cols-1 divide-y divide-[var(--stage-border)] sm:grid-cols-[200px_1fr] sm:divide-x sm:divide-y-0">
              <div className="space-y-1.5 bg-[var(--stage-elev)] p-3">
                <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-wider text-[var(--stage-dim)]">
                  Projects (4 / 10)
                </p>
                {HERO_THREADS.map((item, idx) => (
                  <div
                    key={item.file}
                    className={`rounded-lg border px-2.5 py-2 ${
                      idx === 0
                        ? "border-primary/30 bg-primary/10"
                        : "border-transparent bg-transparent"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[10px] text-[var(--stage-dim)]">
                        {item.file}
                      </span>
                      <span
                        className={`shrink-0 font-mono text-[10px] font-medium ${item.statusClass}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-[var(--stage-fg)]">
                      {item.title}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-3 p-4">
                <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--stage-dim)]">
                  <Sparkles className="size-3 text-primary" />
                  <span>Grounded in classification_pipeline.txt</span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--stage-muted)]">
                  Target{" "}
                  <span className="rounded bg-[var(--stage-card-muted)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--stage-fg)]">
                    Churn
                  </span>{" "}
                  is imbalanced (26.5% positive). Using stratified 80/20 split
                  with median imputation strictly inside the Pipeline.
                </p>
                <div className="overflow-hidden rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] p-3 font-mono text-[10.5px] leading-relaxed text-[var(--stage-fg)]/85">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--stage-dim)]">
                    <span>In [2]: preprocess.py</span>
                    <span className="text-primary">ready</span>
                  </div>
                  <pre className="overflow-hidden">
                    <code>{`pipe = Pipeline([
  ("prep", ColumnTransformer(...)),
  ("clf", RandomForestClassifier(
    n_estimators=200,
    class_weight="balanced",
  )),
])`}</code>
                  </pre>
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--stage-dim)]">
                  <GitBranch className="size-3 text-primary" />
                  <span>notebook_v2.ipynb · 8 cells generated</span>
                </div>
              </div>
            </div>
          </div>

          {/* Overlapping hardware-framed floating runner card */}
          <div className="landing-device-frame hero-drift-phone relative z-20 mx-auto -mt-12 w-[275px] sm:w-[300px] lg:absolute lg:top-[14%] lg:right-[3%] lg:mt-0">
            <div className="overflow-hidden rounded-[26px] border border-[var(--stage-border)] bg-[var(--stage-bg)] p-4">
              <div className="flex items-center justify-between font-mono text-[10px] text-[var(--stage-dim)]">
                <span className="font-sans text-xs font-semibold text-[var(--stage-fg)]">
                  Omnix Run
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[9.5px] font-medium text-primary">
                  <span className="size-1.5 rounded-full bg-primary" />
                  WASM
                </span>
              </div>

              <div className="mt-3.5 space-y-2">
                {[
                  {
                    title: "Profile customer_churn.csv",
                    sub: "7,043 rows · 9 cols",
                    tag: "Done",
                    tone: "text-primary",
                  },
                  {
                    title: "Impute total_charges median",
                    sub: "8% nulls filled in Pipeline",
                    tag: "Done",
                    tone: "text-primary",
                  },
                  {
                    title: "Train RandomForest (v2)",
                    sub: "Stratified 80/20 split",
                    tag: "2.4s",
                    tone: "text-amber-500",
                  },
                ].map((row) => (
                  <div
                    key={row.title}
                    className="rounded-xl border border-[var(--stage-border)] bg-[var(--stage-card)] px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11.5px] font-medium text-[var(--stage-fg)]">
                        {row.title}
                      </span>
                      <span
                        className={`shrink-0 font-mono text-[10px] font-medium ${row.tone}`}
                      >
                        {row.tag}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] text-[var(--stage-dim)]">
                      {row.sub}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-xl border border-primary/25 bg-primary/10 p-3 font-mono">
                <div className="flex items-center justify-between text-[10px] text-[var(--stage-muted)]">
                  <span>stdout · Pyodide v0.27.4</span>
                  <span className="text-primary">✓ 0 err</span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-xs text-[var(--stage-fg)]">
                    ROC-AUC
                  </span>
                  <span className="text-lg font-semibold tabular-nums text-primary">
                    0.874
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Floating scroll-cascading squircle marks */}
          {FLOATING_MARKS.map((mark) => {
            const Icon = mark.icon;
            return (
              <div
                key={mark.label}
                aria-hidden="true"
                className={`hero-drift-mark pointer-events-auto absolute z-30 ${mark.className}`}
                style={
                  {
                    "--tile-rot": mark.rot,
                    "--mx": mark.mx,
                    "--my": mark.my,
                    "--mr": mark.mr,
                  } as CSSProperties
                }
                title={mark.label}
              >
                <div
                  className="squircle-tile animate-mark-in grid size-full place-items-center"
                  style={
                    {
                      "--tile-rot": "0deg",
                      animationDelay: mark.delay,
                    } as CSSProperties
                  }
                >
                  <Icon className={mark.iconClass} strokeWidth={1.75} />
                </div>
              </div>
            );
          })}
        </HeroParallaxStage>
      </div>
    </section>
  );
}
