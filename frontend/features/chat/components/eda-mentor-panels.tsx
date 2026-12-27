"use client";

import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
  Sigma,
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

  return quizzes;
}

function QuizCard({ quiz, index }: { quiz: DatasetQuiz; index: number }) {
  const [selected, setSelected] = useState<number | null>(null);

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-2.5 flex items-start gap-2">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <p className="text-xs font-semibold leading-relaxed text-foreground">
          Q{index + 1}. {quiz.question}
        </p>
      </div>
      <div className="space-y-1.5">
        {quiz.options.map((opt, idx) => {
          const reveal = selected !== null;
          const isCorrect = idx === quiz.answerIndex;
          const isPicked = selected === idx;
          let cls =
            "border-border/80 bg-background hover:border-primary/40 hover:bg-primary/5";
          if (reveal && isCorrect) {
            cls =
              "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
          } else if (reveal && isPicked && !isCorrect) {
            cls = "border-destructive/60 bg-destructive/10 text-destructive";
          }
          return (
            <button
              key={opt}
              type="button"
              onClick={() => setSelected(idx)}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11.5px] transition-colors ${cls}`}
            >
              <span>
                <span className="mr-1.5 font-mono font-semibold opacity-70">
                  {String.fromCharCode(65 + idx)}.
                </span>
                {opt}
              </span>
              {reveal && isCorrect && (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              )}
              {reveal && isPicked && !isCorrect && (
                <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
              )}
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <p className="mt-2.5 rounded-lg bg-muted/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">Takeaway: </span>
          {quiz.explanation}
        </p>
      )}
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
        <div className="grid gap-3 lg:grid-cols-3">
          {quizzes.map((quiz, idx) => (
            <QuizCard key={quiz.question} quiz={quiz} index={idx} />
          ))}
        </div>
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
