"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  Sigma,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { DatasetEdaResponse } from "@/lib/api";

type LeakageAlert = {
  severity: "high" | "medium" | "ok";
  title: string;
  detail: string;
  fix: string;
};

type DatasetQuiz = {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

const FORMULA_GLOSSARY = [
  {
    term: "ROC-AUC",
    formula: "P(score(pos) > score(neg))",
    note: "Threshold-independent ranking quality; ideal for imbalanced binary targets.",
  },
  {
    term: "IQR Outliers",
    formula: "x < Q1 − 1.5·IQR  or  x > Q3 + 1.5·IQR",
    note: "Robust fence for spotting extreme numeric readings without assuming normality.",
  },
  {
    term: "Pearson r",
    formula: "cov(X, Y) / (σ_X · σ_Y)",
    note: "Measures linear strength between −1 and +1; blind to non-linear curves.",
  },
  {
    term: "F1 Score",
    formula: "2 · (P · R) / (P + R)",
    note: "Harmonic mean of precision & recall — penalizes models that ignore rare classes.",
  },
  {
    term: "Skewness",
    formula: "E[((X − μ) / σ)³]",
    note: "|skew| > 1 suggests heavy tails; try log1p transform for linear/neural models.",
  },
  {
    term: "Target Leakage",
    formula: "|r(feature, y)| → 1.0 (suspicious)",
    note: "Information unavailable at prediction time sneaks into training features.",
  },
];

function computeLeakageAlerts(eda: DatasetEdaResponse): LeakageAlert[] {
  const alerts: LeakageAlert[] = [];

  // 1. Suspiciously high correlation with target
  const topCorr = eda.correlation.top_target_correlations ?? [];
  const nearPerfect = topCorr.filter((c) => Math.abs(c.r) >= 0.85);
  for (const item of nearPerfect.slice(0, 3)) {
    alerts.push({
      severity: "high",
      title: `Possible Target Leakage: ${item.column} (r = ${item.r.toFixed(2)})`,
      detail: `Feature "${item.column}" correlates almost linearly with target "${eda.target_column}".`,
      fix: "Confirm this feature is genuinely known at prediction time; drop it if it's a post-outcome proxy.",
    });
  }

  // 2. Duplicate rows causing train/test leakage
  if (eda.duplicate_rows > 0) {
    alerts.push({
      severity: eda.duplicate_pct >= 5 ? "high" : "medium",
      title: `Duplicate Rows Detected (${eda.duplicate_rows.toLocaleString()} · ${eda.duplicate_pct}%)`,
      detail:
        "Duplicates across train/test splits inflate validation metrics and hide overfitting.",
      fix: "Deduplicate before splitting, or group identical entities via GroupKFold.",
    });
  }

  // 3. ID-like columns
  const idCols = eda.column_profiles.filter((c) => c.semantic_type === "id");
  if (idCols.length > 0) {
    alerts.push({
      severity: "medium",
      title: `ID-Like Columns Found (${idCols.map((c) => c.name).join(", ")})`,
      detail:
        "Unique identifiers carry no generalizable signal and can cause trees to memorize rows.",
      fix: "Drop ID columns before modeling unless used strictly for grouping/joining.",
    });
  }

  // 4. Class imbalance
  const imbalance = eda.target_distribution?.imbalance_ratio;
  if (imbalance && imbalance >= 3) {
    alerts.push({
      severity: imbalance >= 10 ? "high" : "medium",
      title: `Class Imbalance (${imbalance.toFixed(1)}:1 ratio)`,
      detail:
        "Accuracy alone will look artificially high by favoring the majority class.",
      fix: "Use StratifiedKFold, class weights, and optimize F1 / PR-AUC instead of accuracy.",
    });
  }

  // 5. Severe missingness
  const heavyMissing = eda.column_profiles.filter((c) => c.missing_pct >= 25);
  if (heavyMissing.length > 0) {
    alerts.push({
      severity: "medium",
      title: `High Missingness in ${heavyMissing.length} Column(s)`,
      detail: `Columns ≥25% missing: ${heavyMissing
        .slice(0, 4)
        .map((c) => `${c.name} (${c.missing_pct}%)`)
        .join(", ")}.`,
      fix: "Add a binary missingness indicator flag before imputing so signal isn't lost.",
    });
  }

  // 6. Multicollinearity pairs
  const multi = eda.correlation.multicollinear_pairs ?? [];
  if (multi.length > 0) {
    const first = multi[0];
    alerts.push({
      severity: "medium",
      title: `Multicollinearity (${multi.length} pair${multi.length === 1 ? "" : "s"})`,
      detail: `"${first.col_a}" and "${first.col_b}" move together (r = ${first.r.toFixed(2)}), destabilizing linear weights.`,
      fix: "Drop one redundant feature, combine them into a ratio/diff, or use Ridge/tree models.",
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      severity: "ok",
      title: "No obvious leakage or imbalance red flags",
      detail:
        "Correlation bounds, duplicate rate, and class balance look healthy on this snapshot.",
      fix: "Still verify temporal order and fit all scalers/imputers inside train-only Pipelines.",
    });
  }

  return alerts;
}

function buildDatasetQuizzes(eda: DatasetEdaResponse): DatasetQuiz[] {
  const quizzes: DatasetQuiz[] = [];
  const target = eda.target_column || "the target";
  const isClass = eda.problem_type.toLowerCase().includes("class");

  quizzes.push({
    question: `For "${eda.file_name}" (${eda.problem_type.replace(/_/g, " ")}), when should you fit missing-value imputation or scaling?`,
    options: [
      "On the entire dataset before train_test_split for consistency",
      "Inside a Pipeline fit ONLY on the training split",
      "Only on the test set right before scoring",
      "Skip it — models always handle missing values natively",
    ],
    answerIndex: 1,
    explanation:
      "Fitting imputers or scalers on the full dataset leaks test-set mean/median/variance into training. Wrapping them inside a scikit-learn Pipeline fit on train prevents leakage.",
  });

  if (eda.duplicate_rows > 0) {
    quizzes.push({
      question: `Your dataset has ${eda.duplicate_rows.toLocaleString()} duplicate row(s). What happens if you split randomly without deduplicating?`,
      options: [
        "Training becomes slower with zero metric impact",
        "Identical rows appear in train and test, inflating validation scores",
        "Test accuracy drops artificially to zero",
        "scikit-learn raises a DuplicateError automatically",
      ],
      answerIndex: 1,
      explanation:
        "Random splits place copies of the same record in both train and test, rewarding memorization rather than real generalization.",
    });
  } else {
    quizzes.push({
      question: isClass
        ? `Why is checking class balance on "${target}" critical before trusting Accuracy?`
        : `For continuous target "${target}", why inspect skewness and outliers before choosing RMSE?`,
      options: isClass
        ? [
            "A dummy majority-class predictor can score high accuracy while missing rare cases",
            "Accuracy only works when there are more than 10 classes",
            "Imbalanced targets break Logistic Regression syntax",
            "Stratified splits are only for regression tasks",
          ]
        : [
            "RMSE squares errors, so a few extreme outliers can dominate the entire score",
            "RMSE only accepts integer target values",
            "MAE cannot be computed on skewed distributions",
            "R² always equals 1.0 when targets are skewed",
          ],
      answerIndex: 0,
      explanation: isClass
        ? "On skewed classes, Accuracy hides poor recall on the minority class. Pairing StratifiedKFold with F1 or PR-AUC exposes real performance."
        : "Because RMSE squares residuals, extreme outliers pull optimization heavily. Compare RMSE alongside MAE and check residual plots.",
    });
  }

  const top = eda.correlation.top_target_correlations?.[0];
  if (top) {
    quizzes.push({
      question: `"${top.column}" has the strongest linear correlation with "${target}" (r = ${top.r.toFixed(2)}). What does that NOT guarantee?`,
      options: [
        "That it has numeric values",
        "That it is safe to use in production or causes the outcome",
        "That Pearson r lies between −1 and +1",
        "That it can be plotted on a heatmap",
      ],
      answerIndex: 1,
      explanation:
        "High correlation can reflect spurious confounding or target leakage (information unavailable at prediction time). Always test causality and availability.",
    });
  }

  // Ensure at least 3 quiz questions are always shown, even without numeric correlations.
  if (quizzes.length < 3) {
    const idCol = eda.column_profiles.find((c) => c.semantic_type === "id");
    quizzes.push(
      idCol
        ? {
            question: `Column "${idCol.name}" looks like a unique ID. What usually happens if you leave it in a tree model?`,
            options: [
              "It improves generalization on brand-new users",
              "The model can memorize row identifiers and overfit",
              "It automatically scales all other columns",
              "Nothing — ID columns are ignored by default",
            ],
            answerIndex: 1,
            explanation:
              "High-cardinality identifiers have no real predictive pattern for unseen data, so models split on them to memorize training rows.",
          }
        : {
            question: `Before trusting a single train/test score on "${eda.file_name}" (${eda.rows.toLocaleString()} rows), what is the strongest validation upgrade?`,
            options: [
              "Train and evaluate on the exact same dataset",
              "Use k-fold cross-validation to measure score variance across splits",
              "Keep re-splitting random seeds until the highest score appears",
              "Drop half the features randomly before scoring",
            ],
            answerIndex: 1,
            explanation:
              "Cross-validation shows both average performance and stability across folds, preventing you from being fooled by one lucky split.",
          },
    );
  }

  return quizzes;
}

function playQuizFeedbackSound(isCorrect: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isCorrect ? "sine" : "triangle";
    osc.frequency.setValueAtTime(isCorrect ? 523.25 : 220, ctx.currentTime);
    if (isCorrect) {
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.1);
    } else {
      osc.frequency.exponentialRampToValueAtTime(165, ctx.currentTime + 0.14);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    // Web Audio unavailable
  }
}

function QuizStepper({ quizzes }: { quizzes: DatasetQuiz[] }) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [soundOn, setSoundOn] = useState(true);

  const total = quizzes.length;
  const safeIdx = Math.min(currentIdx, Math.max(0, total - 1));
  const quiz = quizzes[safeIdx];
  if (!quiz) return null;

  const selected = answers[safeIdx] ?? null;
  const answeredCount = Object.keys(answers).length;

  const handleSelect = (idx: number) => {
    if (selected !== null) return;
    setAnswers((prev) => ({ ...prev, [safeIdx]: idx }));
    if (soundOn) {
      playQuizFeedbackSound(idx === quiz.answerIndex);
    }
  };

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-2xs sm:p-6">
      {/* Header matching Check your understanding layout */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-primary" />
          <h4 className="text-base font-semibold tracking-tight text-foreground">
            Check your understanding
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {answeredCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setAnswers({});
                setCurrentIdx(0);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Restart
            </button>
          )}
          <button
            type="button"
            onClick={() => setSoundOn((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-pressed={soundOn}
          >
            {soundOn ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>{soundOn ? "Sound on" : "Muted"}</span>
          </button>
          <span className="rounded-full border border-border/80 bg-background px-2.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
            {safeIdx + 1}/{total}
          </span>
        </div>
      </div>

      {/* Segmented progress bar */}
      <div
        className="mt-4 grid gap-2"
        style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
      >
        {quizzes.map((q, i) => {
          const isCurrent = i === safeIdx;
          const isAnswered = answers[i] !== undefined;
          const isRight = isAnswered && answers[i] === q.answerIndex;
          const segClass = isCurrent
            ? "bg-primary"
            : isAnswered
              ? isRight
                ? "bg-emerald-500/80"
                : "bg-destructive/80"
              : "bg-muted";
          return (
            <button
              key={q.question}
              type="button"
              aria-label={`Go to question ${i + 1}`}
              onClick={() => setCurrentIdx(i)}
              className={`h-1 cursor-pointer rounded-full transition-colors ${segClass}`}
            />
          );
        })}
      </div>

      {/* Question */}
      <p className="mt-5 mb-4 text-sm font-semibold leading-snug text-foreground">
        <span className="mr-1.5 font-mono text-muted-foreground">
          {safeIdx + 1}.
        </span>
        {quiz.question}
      </p>

      {/* Options */}
      <div className="space-y-2.5">
        {quiz.options.map((opt, idx) => {
          const reveal = selected !== null;
          const isCorrect = idx === quiz.answerIndex;
          const isPicked = selected === idx;
          let cls =
            "border-border/80 bg-background text-foreground hover:border-primary/45 hover:bg-primary/5";
          if (reveal && isCorrect) {
            cls =
              "border-emerald-500/70 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
          } else if (reveal && isPicked && !isCorrect) {
            cls = "border-destructive/70 bg-destructive/10 text-destructive";
          }
          return (
            <button
              key={opt}
              type="button"
              disabled={reveal}
              onClick={() => handleSelect(idx)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-xs font-medium transition-colors sm:text-[13px] ${
                reveal ? "cursor-default" : "cursor-pointer"
              } ${cls}`}
            >
              <span>{opt}</span>
              {reveal && isCorrect && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              )}
              {reveal && isPicked && !isCorrect && (
                <XCircle className="h-4 w-4 shrink-0 text-destructive" />
              )}
            </button>
          );
        })}
      </div>

      {selected !== null && (
        <p className="mt-3.5 rounded-xl border border-border/70 bg-muted/40 px-4 py-2.5 text-xs leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">Why: </span>
          {quiz.explanation}
        </p>
      )}

      {/* Footer Back / Next */}
      <div className="mt-5 flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={safeIdx === 0}
          onClick={() => setCurrentIdx((prev) => Math.max(0, prev - 1))}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-muted/50 px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <button
          type="button"
          disabled={safeIdx >= total - 1}
          onClick={() => setCurrentIdx((prev) => Math.min(total - 1, prev + 1))}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function EdaMentorPanels({ eda }: { eda: DatasetEdaResponse }) {
  const alerts = useMemo(() => computeLeakageAlerts(eda), [eda]);
  const quizzes = useMemo(() => buildDatasetQuizzes(eda), [eda]);

  return (
    <>
      {/* Target Leakage & Bias Detective (O07) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">
            Target Leakage &amp; Bias Detective
          </h3>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {alerts.map((alert) => {
            const borderCls =
              alert.severity === "high"
                ? "border-l-red-500"
                : alert.severity === "medium"
                  ? "border-l-amber-500"
                  : "border-l-emerald-500";
            const Icon = alert.severity === "ok" ? CheckCircle2 : AlertTriangle;
            const iconCls =
              alert.severity === "high"
                ? "text-red-500"
                : alert.severity === "medium"
                  ? "text-amber-500"
                  : "text-emerald-500";
            return (
              <div
                key={alert.title}
                className={`rounded-xl border border-l-4 bg-card p-4 ${borderCls}`}
              >
                <div className="flex items-start gap-2">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
                  <div className="space-y-1">
                    <p className="text-xs font-semibold">{alert.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {alert.detail}
                    </p>
                    <p className="text-[11px] font-medium text-foreground">
                      Fix: {alert.fix}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dataset-Grounded Mentor Quiz (O11) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">
            Quick Mentor Check (Based on Your Data)
          </h3>
        </div>
        <QuizStepper quizzes={quizzes} />
      </section>

      {/* Formula & ML Glossary Peeks (O14) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sigma className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">
            Key ML Formulas &amp; Intuition
          </h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FORMULA_GLOSSARY.map((item) => (
            <div key={item.term} className="rounded-xl border bg-card p-3.5">
              <p className="text-xs font-semibold text-foreground">
                {item.term}
              </p>
              <code className="mt-1.5 block rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1.5 font-mono text-[11px] font-medium text-primary">
                {item.formula}
              </code>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                {item.note}
              </p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
