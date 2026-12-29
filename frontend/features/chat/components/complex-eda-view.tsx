"use client";

import {
  AlertTriangle,
  AudioLines,
  BarChart3,
  Brain,
  CheckCircle2,
  Cpu,
  Download,
  Film,
  FlaskConical,
  GraduationCap,
  Image as ImageIcon,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sigma,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/shadcn-ui/button";
import { ScrollArea } from "@/components/shadcn-ui/scroll-area";
import type { DatasetEdaResponse } from "@/lib/api";

function BarList({
  items,
  accentClass = "bg-primary",
}: {
  items: { label: string; count: number; pct?: number }[];
  accentClass?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.count));
  return (
    <div className="space-y-2">
      {items.map((item) => (
        <div
          key={item.label}
          className="grid grid-cols-[120px_1fr_76px] items-center gap-2.5 text-xs"
        >
          <span className="truncate font-mono text-[11px] text-foreground">
            {item.label}
          </span>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full ${accentClass}`}
              style={{ width: `${(item.count / maxVal) * 100}%` }}
            />
          </div>
          <span className="text-right font-mono text-[11px] tabular-nums text-muted-foreground">
            {item.count.toLocaleString()}
            {item.pct != null ? ` (${item.pct}%)` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

function DeepMlQuizCard({
  quizzes,
}: {
  quizzes: NonNullable<DatasetEdaResponse["quizzes"]>;
}) {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const safeIdx = Math.min(idx, Math.max(0, quizzes.length - 1));
  const quiz = quizzes[safeIdx];
  if (!quiz) return null;
  const selected = answers[safeIdx] ?? null;

  return (
    <div className="rounded-xl border bg-card p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-primary" />
          <h4 className="text-sm font-semibold">
            Deep ML Diagnostic Check ({safeIdx + 1}/{quizzes.length})
          </h4>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 cursor-pointer px-2.5 text-[11px]"
            disabled={safeIdx <= 0}
            onClick={() => setIdx((v) => Math.max(0, v - 1))}
          >
            Prev
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 cursor-pointer px-2.5 text-[11px]"
            disabled={safeIdx >= quizzes.length - 1}
            onClick={() => setIdx((v) => Math.min(quizzes.length - 1, v + 1))}
          >
            Next
          </Button>
        </div>
      </div>
      <p className="mb-3 text-xs font-medium leading-relaxed text-foreground">
        {quiz.question}
      </p>
      <div className="space-y-2">
        {quiz.options.map((opt, optIdx) => {
          const isPicked = selected === optIdx;
          const isCorrect = optIdx === quiz.answerIndex;
          let cls =
            "border-border bg-background text-foreground hover:bg-muted/60";
          if (selected !== null) {
            if (isCorrect) {
              cls =
                "border-emerald-500/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200";
            } else if (isPicked) {
              cls =
                "border-red-500/60 bg-red-500/10 text-red-800 dark:text-red-200";
            } else {
              cls = "border-border/60 bg-muted/20 text-muted-foreground";
            }
          }
          return (
            <button
              key={opt}
              type="button"
              disabled={selected !== null}
              onClick={() =>
                setAnswers((prev) => ({ ...prev, [safeIdx]: optIdx }))
              }
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:cursor-default ${cls}`}
            >
              <span>{opt}</span>
              {selected !== null && isCorrect && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              )}
              {selected !== null && isPicked && !isCorrect && (
                <XCircle className="h-4 w-4 shrink-0 text-red-500" />
              )}
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <p className="mt-3 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
          <strong className="text-foreground">Why: </strong>
          {quiz.explanation}
        </p>
      )}
    </div>
  );
}

export function ComplexEdaView({
  eda,
  isRefreshing,
  onRefresh,
  onAskChat,
  onDownload,
}: {
  eda: DatasetEdaResponse;
  isRefreshing: boolean;
  onRefresh: () => void;
  onAskChat?: (prompt: string, autoSend?: boolean) => void;
  onDownload?: () => void;
}) {
  const modality = (eda.modality || eda.domain || "image").toLowerCase();
  const metrics = (eda.modality_metrics || {}) as Record<string, unknown>;
  const splitClass = (metrics.split_class_matrix || {}) as Record<
    string,
    Record<string, number>
  >;
  const splitNames = Object.keys(splitClass);
  const allLabels = Array.from(
    new Set(splitNames.flatMap((sp) => Object.keys(splitClass[sp] || {}))),
  ).sort();

  const resBuckets = (metrics.resolution_buckets || []) as {
    label: string;
    count: number;
  }[];
  const arBuckets = (metrics.aspect_ratio_buckets || []) as {
    label: string;
    count: number;
  }[];
  const durBuckets = (metrics.duration_buckets || []) as {
    label: string;
    count: number;
  }[];
  const fpsBuckets = (metrics.fps_buckets || []) as {
    label: string;
    count: number;
  }[];
  const channelModes = (metrics.channel_modes || {}) as Record<string, number>;
  const formats = (metrics.formats || {}) as Record<string, number>;
  const sampleRates = (metrics.sample_rates || {}) as Record<string, number>;
  const codecs = (metrics.codecs || {}) as Record<string, number>;
  const fileSizes = (metrics.file_size_stats_kb || null) as Record<
    string,
    number | null
  > | null;
  const dupAudit = (metrics.duplicate_audit || null) as {
    within_split_groups?: number;
    cross_split_groups?: number;
    examples?: { sha256: string; splits: string[]; paths: string[] }[];
  } | null;
  const compute = (metrics.compute_estimate || null) as {
    batch32_fp32_vram_mb?: number;
    batch16_amp_vram_mb?: number;
    recommended_device?: string;
  } | null;
  const framePlan = (metrics.frame_sampling_plan || null) as Record<
    string,
    string | number
  > | null;

  const ModalityIcon =
    modality === "audio"
      ? AudioLines
      : modality === "video"
        ? Film
        : modality === "array" || modality === "deep_learning"
          ? Brain
          : ImageIcon;

  const classesList = eda.target_distribution?.classes || [];
  const crossDups = dupAudit?.cross_split_groups ?? 0;

  return (
    <ScrollArea className="min-h-0 flex-1 bg-background">
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ModalityIcon className="h-4 w-4 text-primary" />
              <h2 className="truncate text-base font-semibold tracking-tight">
                {eda.file_name} — Deep ML EDA
              </h2>
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium uppercase text-primary">
                {modality}
              </span>
              {eda.technical_analysis.source === "ai" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  <Sparkles className="h-2.5 w-2.5" />
                  AI Review
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Modality-native pre-training diagnostics: split leakage, class
              balance, resolution/signal distributions, compute sizing &amp;
              PyTorch strategy. Browse individual files in the{" "}
              <strong className="text-foreground">Data</strong> tab.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onAskChat && (
              <Button
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                onClick={() =>
                  onAskChat(
                    `Review the Deep ML EDA for ${eda.file_name} (${modality}, ${eda.rows} assets). Design a production PyTorch training pipeline addressing the top leakage, imbalance, and augmentation risks.`,
                    true,
                  )
                }
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask AI Deep Review
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer gap-1.5 text-xs"
              disabled={isRefreshing}
              onClick={onRefresh}
            >
              {isRefreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Refresh
            </Button>
            {onDownload && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 cursor-pointer gap-1.5 text-xs"
                onClick={onDownload}
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Total Assets", value: eda.rows.toLocaleString() },
            {
              label: "Classes",
              value: String(eda.target_distribution?.unique_count || 0),
            },
            {
              label: "Imbalance",
              value: eda.target_distribution?.imbalance_ratio
                ? `${eda.target_distribution.imbalance_ratio}:1`
                : "—",
            },
            {
              label: "Readable",
              value: `${eda.completeness_pct.toFixed(1)}%`,
              highlight: true,
            },
            {
              label: "Corrupt",
              value: String(eda.total_missing_cells || 0),
              warn: (eda.total_missing_cells || 0) > 0,
            },
            {
              label: crossDups > 0 ? "Split Leaks" : "Duplicates",
              value: String(
                crossDups > 0 ? crossDups : eda.duplicate_rows || 0,
              ),
              warn: crossDups > 0 || (eda.duplicate_rows || 0) > 0,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border bg-card p-3.5 shadow-2xs"
            >
              <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                {stat.label}
              </p>
              <p
                className={`mt-1 font-mono text-lg font-semibold ${
                  stat.warn
                    ? "text-amber-600 dark:text-amber-400"
                    : stat.highlight
                      ? "text-primary"
                      : "text-foreground"
                }`}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* Executive AI Review + Hidden Risks + Next Experiments */}
        <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs leading-relaxed">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <Brain className="h-4 w-4 text-primary" />
                Principal ML Scientist Brief
              </span>
              <span className="rounded-full border bg-background px-2 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                {eda.technical_analysis.source}
              </span>
            </div>
            <p className="text-foreground">{eda.technical_analysis.summary}</p>
            {eda.technical_analysis.recommendation && (
              <p className="mt-2.5 rounded-lg bg-background/70 p-2.5 font-medium text-primary">
                Highest-leverage move: {eda.technical_analysis.recommendation}
              </p>
            )}
          </div>

          <div className="space-y-3">
            {eda.technical_analysis.hidden_risks &&
              eda.technical_analysis.hidden_risks.length > 0 && (
                <div className="rounded-xl border bg-card p-3.5">
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Hidden Deep ML Risks to Check
                  </p>
                  <ul className="space-y-1 text-[11px] text-muted-foreground">
                    {eda.technical_analysis.hidden_risks.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                </div>
              )}
            {eda.technical_analysis.next_experiments &&
              eda.technical_analysis.next_experiments.length > 0 && (
                <div className="rounded-xl border bg-card p-3.5">
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <FlaskConical className="h-3.5 w-3.5" />
                    Next Ablation Experiments
                  </p>
                  <ul className="space-y-1 text-[11px] text-muted-foreground">
                    {eda.technical_analysis.next_experiments.map((e) => (
                      <li key={e}>• {e}</li>
                    ))}
                  </ul>
                </div>
              )}
          </div>
        </section>

        {/* Data Quality & Leakage Findings */}
        {eda.insights.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">
              Pre-Training Integrity &amp; Leakage Audit
            </h3>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {eda.insights.map((insight, idx) => {
                const Icon =
                  insight.severity === "warn"
                    ? AlertTriangle
                    : insight.severity === "ok"
                      ? CheckCircle2
                      : Info;
                const borderClass =
                  insight.severity === "warn"
                    ? "border-l-amber-500"
                    : insight.severity === "ok"
                      ? "border-l-emerald-500"
                      : "border-l-sky-500";
                const iconClass =
                  insight.severity === "warn"
                    ? "text-amber-500"
                    : insight.severity === "ok"
                      ? "text-emerald-500"
                      : "text-sky-500";
                return (
                  <div
                    key={`${insight.title}-${idx}`}
                    className={`rounded-xl border border-l-4 bg-card p-4 ${borderClass}`}
                  >
                    <div className="flex items-start gap-2">
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`}
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-semibold">{insight.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {insight.detail}
                        </p>
                        <p className="text-[11px] font-medium text-foreground">
                          Fix: {insight.action}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Class Distribution & Split × Class Integrity Matrix */}
        <section className="grid gap-4 lg:grid-cols-2">
          {classesList.length > 0 && (
            <div className="rounded-xl border bg-card p-4">
              <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold">
                <BarChart3 className="h-3.5 w-3.5 text-primary" />
                Class Distribution ({classesList.length})
              </h3>
              <BarList items={classesList.slice(0, 14)} />
            </div>
          )}

          {splitNames.length > 0 && allLabels.length > 0 && (
            <div className="overflow-x-auto rounded-xl border bg-card p-4">
              <h3 className="mb-3 text-xs font-semibold">
                Split × Class Matrix (Leakage &amp; Coverage Check)
              </h3>
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                    <th className="py-1.5 pr-3">Class</th>
                    {splitNames.map((sp) => (
                      <th key={sp} className="px-2 py-1.5 text-right">
                        {sp}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y font-mono text-[11px]">
                  {allLabels.slice(0, 16).map((lbl) => (
                    <tr key={lbl}>
                      <td className="py-1.5 pr-3 font-sans font-medium">
                        {lbl}
                      </td>
                      {splitNames.map((sp) => {
                        const c = splitClass[sp]?.[lbl] ?? 0;
                        return (
                          <td
                            key={sp}
                            className={`px-2 py-1.5 text-right tabular-nums ${
                              c === 0
                                ? "font-semibold text-amber-600 dark:text-amber-400"
                                : "text-foreground"
                            }`}
                          >
                            {c}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Modality-Native Distributions */}
        {modality === "image" && (
          <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {resBuckets.length > 0 && (
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-3 text-xs font-semibold">
                  Resolution Buckets (max side)
                </h3>
                <BarList items={resBuckets} accentClass="bg-sky-500" />
              </div>
            )}
            {arBuckets.length > 0 && (
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-3 text-xs font-semibold">
                  Aspect Ratio Distribution
                </h3>
                <BarList items={arBuckets} accentClass="bg-violet-500" />
              </div>
            )}
            <div className="space-y-3 rounded-xl border bg-card p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                <Cpu className="h-3.5 w-3.5 text-primary" />
                Channels, Formats &amp; Compute Sizing
              </h3>
              {Object.keys(channelModes).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(channelModes).map(([m, c]) => (
                    <span
                      key={m}
                      className="rounded border bg-muted/40 px-2 py-0.5 font-mono text-[11px]"
                    >
                      {m}: {c}
                    </span>
                  ))}
                </div>
              )}
              {Object.keys(formats).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(formats).map(([f, c]) => (
                    <span
                      key={f}
                      className="rounded bg-secondary px-2 py-0.5 font-mono text-[10px] uppercase"
                    >
                      {f}: {c}
                    </span>
                  ))}
                </div>
              )}
              {fileSizes && (
                <p className="font-mono text-[11px] text-muted-foreground">
                  File size KB: min {fileSizes.min ?? "—"} · p50{" "}
                  {fileSizes.median ?? "—"} · p95 {fileSizes.p95 ?? "—"} · max{" "}
                  {fileSizes.max ?? "—"}
                </p>
              )}
              {compute && (
                <div className="rounded-lg bg-muted/40 p-2.5 text-[11px]">
                  <p className="font-medium text-foreground">
                    Est. VRAM: {compute.batch32_fp32_vram_mb} MB (bs=32 fp32) /{" "}
                    {compute.batch16_amp_vram_mb} MB (bs=16 AMP)
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {compute.recommended_device}
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        {modality === "audio" && (
          <section className="grid gap-4 md:grid-cols-2">
            {durBuckets.length > 0 && (
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-3 text-xs font-semibold">
                  Clip Duration Distribution
                </h3>
                <BarList items={durBuckets} accentClass="bg-emerald-500" />
                <p className="mt-2.5 text-[11px] text-muted-foreground">
                  Padding waste if padded to max:{" "}
                  <strong className="text-foreground">
                    {String(metrics.padding_waste_pct ?? 0)}%
                  </strong>{" "}
                  · Recommended window:{" "}
                  <strong className="text-foreground">
                    {String(metrics.recommended_max_sec ?? 5)}s @ 16 kHz
                  </strong>
                </p>
              </div>
            )}
            <div className="space-y-2.5 rounded-xl border bg-card p-4 text-xs">
              <h3 className="font-semibold">Sample Rates &amp; Codecs</h3>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(sampleRates).map(([sr, c]) => (
                  <span
                    key={sr}
                    className="rounded border bg-muted/40 px-2 py-0.5 font-mono text-[11px]"
                  >
                    {sr} Hz: {c}
                  </span>
                ))}
                {Object.entries(codecs).map(([cd, c]) => (
                  <span
                    key={cd}
                    className="rounded bg-secondary px-2 py-0.5 font-mono text-[11px] uppercase"
                  >
                    {cd}: {c}
                  </span>
                ))}
              </div>
            </div>
          </section>
        )}

        {modality === "video" && (
          <section className="grid gap-4 md:grid-cols-2">
            {fpsBuckets.length > 0 && (
              <div className="rounded-xl border bg-card p-4">
                <h3 className="mb-3 text-xs font-semibold">FPS Distribution</h3>
                <BarList items={fpsBuckets} accentClass="bg-amber-500" />
              </div>
            )}
            {framePlan && (
              <div className="space-y-2 rounded-xl border bg-card p-4 text-xs">
                <h3 className="font-semibold">
                  Recommended Sparse Frame Sampling Plan
                </h3>
                <p className="font-mono text-[11px] text-muted-foreground">
                  Frames/clip: {String(framePlan.num_frames_per_clip)} · Size:{" "}
                  {String(framePlan.img_size)}px · Grad Accum:{" "}
                  {String(framePlan.grad_accum_steps)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Decoder: {String(framePlan.decoder)}
                </p>
              </div>
            )}
          </section>
        )}

        {/* Cross-split duplicate evidence */}
        {dupAudit?.examples && dupAudit.examples.length > 0 && (
          <section className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
            <h3 className="mb-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
              Cross-Split Duplicate Evidence (showing {dupAudit.examples.length}
              )
            </h3>
            <div className="space-y-1.5 font-mono text-[11px]">
              {dupAudit.examples.map((ex) => (
                <div
                  key={ex.sha256}
                  className="rounded border border-amber-500/20 bg-background/60 p-2"
                >
                  <span className="font-semibold">{ex.sha256}</span> · splits:{" "}
                  {ex.splits.join(", ")} · {ex.paths.join(" | ")}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Decisions & Recommended Models */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">
            PyTorch Architecture &amp; Training Decisions
          </h3>
          <div className="grid gap-3 md:grid-cols-2">
            {eda.technical_analysis.decisions.map((dec) => (
              <div
                key={`${dec.topic}-${dec.choice}`}
                className="rounded-xl border bg-card p-4"
              >
                <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {dec.topic}
                </p>
                <p className="mt-1 text-sm font-semibold text-primary">
                  {dec.choice}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{dec.why}</p>
                <div className="mt-3 grid grid-cols-2 gap-3 border-t pt-2.5 text-[11px]">
                  <div>
                    <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Pros
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                      {dec.pros.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-red-600 dark:text-red-400">
                      Cons
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                      {dec.cons.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {eda.technical_analysis.models.map((model) => (
              <div key={model.name} className="rounded-xl border bg-card p-4">
                <p className="text-xs font-semibold">{model.name}</p>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  {model.when_to_use}
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2 border-t pt-2 text-[10px]">
                  <div>
                    <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Pros
                    </p>
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-3.5 text-muted-foreground">
                      {model.pros.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-red-600 dark:text-red-400">
                      Cons
                    </p>
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-3.5 text-muted-foreground">
                      {model.cons.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Quiz & Formula Glossary */}
        <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          {eda.quizzes && eda.quizzes.length > 0 && (
            <DeepMlQuizCard quizzes={eda.quizzes} />
          )}
          {eda.formulas && eda.formulas.length > 0 && (
            <div className="rounded-xl border bg-card p-5">
              <div className="mb-3 flex items-center gap-2">
                <Sigma className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-semibold">
                  Key {modality.toUpperCase()} Formulas
                </h4>
              </div>
              <div className="space-y-2.5">
                {eda.formulas.map((f) => (
                  <div
                    key={f.term}
                    className="rounded-lg border bg-muted/25 p-2.5"
                  >
                    <p className="text-[11px] font-semibold text-foreground">
                      {f.term}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-primary">
                      {f.formula}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {f.note}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </ScrollArea>
  );
}
