"use client";

import {
  Check,
  Copy,
  Database,
  FileCode2,
  MessageSquare,
  Send,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type TabId = "chat" | "dataset" | "notebook";
type SampleId = "churn" | "titanic" | "housing";
type NotebookVersion = "v1" | "v2";

interface ColumnInfo {
  name: string;
  dtype: string;
  missingPct: number;
  isTarget?: boolean;
}

interface SampleDataset {
  id: SampleId;
  fileName: string;
  rows: number;
  cols: number;
  task: string;
  target: string;
  columns: ColumnInfo[];
  prompts: { label: string; answer: string }[];
  notebooks: Record<
    NotebookVersion,
    { heading: string; note: string; code: string; guide: string }
  >;
}

const SAMPLES: Record<SampleId, SampleDataset> = {
  churn: {
    id: "churn",
    fileName: "customer_churn.csv",
    rows: 7043,
    cols: 9,
    task: "classification",
    target: "Churn",
    columns: [
      { name: "tenure_months", dtype: "int64", missingPct: 0 },
      { name: "monthly_charges", dtype: "float64", missingPct: 2 },
      { name: "contract_type", dtype: "object", missingPct: 0 },
      { name: "total_charges", dtype: "float64", missingPct: 8 },
      { name: "Churn", dtype: "int64", missingPct: 0, isTarget: true },
    ],
    prompts: [
      {
        label: "Best baseline model?",
        answer:
          "Start with a stratified Random Forest inside a scikit-learn Pipeline. It handles mixed numeric + categorical features cleanly, resists overfitting, and gives feature importances for tenure_months and contract_type.",
      },
      {
        label: "Handle missing values?",
        answer:
          "Impute total_charges with the median and monthly_charges with the group median by contract_type. Fit SimpleImputer strictly inside the Pipeline to prevent test-set leakage.",
      },
      {
        label: "Which metric matters?",
        answer:
          "Because churn is imbalanced, track ROC-AUC and F1-score for the positive class rather than raw accuracy alone. Print classification_report on the held-out 20% split.",
      },
    ],
    notebooks: {
      v1: {
        heading: "## Baseline — Logistic Regression",
        note: "Quick benchmark before tree-based tuning",
        guide: "classification_pipeline.txt",
        code: `X = df.drop(columns=["customer_id", "Churn"])
y = df["Churn"]

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, stratify=y, random_state=42
)

baseline = Pipeline([
    ("preprocessor", preprocessor),
    ("clf", LogisticRegression(max_iter=1000)),
])
baseline.fit(X_train, y_train)
print("ROC-AUC:", roc_auc_score(y_test, baseline.predict_proba(X_test)[:, 1]))`,
      },
      v2: {
        heading: "## Model Training — Random Forest Pipeline",
        note: "Class-balanced ensemble with stratified split",
        guide: "classification_pipeline.txt",
        code: `X = df.drop(columns=["customer_id", "Churn"])
y = df["Churn"]

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, stratify=y, random_state=42
)

model = Pipeline([
    ("preprocessor", preprocessor),
    ("clf", RandomForestClassifier(
        n_estimators=200, class_weight="balanced", random_state=42
    )),
])
model.fit(X_train, y_train)`,
      },
    },
  },
  titanic: {
    id: "titanic",
    fileName: "titanic.csv",
    rows: 891,
    cols: 12,
    task: "classification",
    target: "Survived",
    columns: [
      { name: "Pclass", dtype: "int64", missingPct: 0 },
      { name: "Sex", dtype: "object", missingPct: 0 },
      { name: "Age", dtype: "float64", missingPct: 20 },
      { name: "Fare", dtype: "float64", missingPct: 0 },
      { name: "Survived", dtype: "int64", missingPct: 0, isTarget: true },
    ],
    prompts: [
      {
        label: "What about missing Age?",
        answer:
          "Age is missing in ~20% of rows. Impute it with the median grouped by Pclass and Sex, and add an age_missing binary indicator column so tree models can capture missingness.",
      },
      {
        label: "Useful feature ideas?",
        answer:
          "Create family_size = SibSp + Parch + 1, an is_alone flag, and extract honorific titles (Mr, Mrs, Miss, Master) from the Name column before encoding.",
      },
      {
        label: "Avoid leakage?",
        answer:
          "Split train/test first, then fit OneHotEncoder and SimpleImputer only on X_train using ColumnTransformer inside your sklearn Pipeline.",
      },
    ],
    notebooks: {
      v1: {
        heading: "## Baseline — Decision Tree",
        note: "Simple interpretable starter model",
        guide: "exploratory_data_analysis.txt",
        code: `features = ["Pclass", "Sex", "Age", "Fare"]
X_train, X_test, y_train, y_test = train_test_split(
    df[features], df["Survived"],
    test_size=0.2, stratify=df["Survived"], random_state=42
)

pipe = Pipeline([
    ("prep", preprocessor),
    ("clf", DecisionTreeClassifier(max_depth=4, random_state=42)),
])
pipe.fit(X_train, y_train)`,
      },
      v2: {
        heading: "## Feature Engineered — Gradient Boosting",
        note: "Includes family_size and stratified CV check",
        guide: "feature_engineering.txt",
        code: `df["family_size"] = df["SibSp"] + df["Parch"] + 1
df["is_alone"] = (df["family_size"] == 1).astype(int)

model = Pipeline([
    ("prep", preprocessor),
    ("clf", GradientBoostingClassifier(
        n_estimators=150, learning_rate=0.05, random_state=42
    )),
])
scores = cross_val_score(model, X_train, y_train, cv=5, scoring="roc_auc")
print(f"5-Fold CV ROC-AUC: {scores.mean():.3f}")`,
      },
    },
  },
  housing: {
    id: "housing",
    fileName: "housing_prices.csv",
    rows: 1460,
    cols: 10,
    task: "regression",
    target: "SalePrice",
    columns: [
      { name: "LotArea", dtype: "int64", missingPct: 0 },
      { name: "OverallQual", dtype: "int64", missingPct: 0 },
      { name: "GrLivArea", dtype: "int64", missingPct: 0 },
      { name: "LotFrontage", dtype: "float64", missingPct: 18 },
      { name: "SalePrice", dtype: "float64", missingPct: 0, isTarget: true },
    ],
    prompts: [
      {
        label: "Should I log-transform?",
        answer:
          "Yes—SalePrice is right-skewed. Train on np.log1p(y) and convert predictions back with np.expm1() so large luxury homes don't dominate the squared error loss.",
      },
      {
        label: "Which evaluation metric?",
        answer:
          "Report RMSE, MAE, and R² on the original dollar scale, plus a residual plot to verify errors stay centered across price brackets.",
      },
      {
        label: "Handle LotFrontage?",
        answer:
          "LotFrontage has ~18% missing values. Median imputation inside the Pipeline is a solid default, and you can also test a missingness indicator flag.",
      },
    ],
    notebooks: {
      v1: {
        heading: "## Baseline — Ridge Regression",
        note: "Regularized linear model on log target",
        guide: "regression_pipeline.txt",
        code: `X = df.drop(columns=["SalePrice"])
y = np.log1p(df["SalePrice"])

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42
)

ridge = Pipeline([
    ("prep", preprocessor),
    ("reg", Ridge(alpha=10.0)),
])
ridge.fit(X_train, y_train)`,
      },
      v2: {
        heading: "## Tuned — HistGradientBoosting Regressor",
        note: "Non-linear pipeline with RMSE & R² reporting",
        guide: "model_evaluation.txt",
        code: `model = Pipeline([
    ("prep", preprocessor),
    ("reg", HistGradientBoostingRegressor(
        max_iter=300, learning_rate=0.05, random_state=42
    )),
])
model.fit(X_train, y_train)
preds = np.expm1(model.predict(X_test))
rmse = root_mean_squared_error(np.expm1(y_test), preds)
print(f"RMSE: \${rmse:,.0f}")`,
      },
    },
  },
};

const TABS: { id: TabId; label: string; icon: typeof MessageSquare }[] = [
  { id: "chat", label: "Chat", icon: MessageSquare },
  { id: "dataset", label: "Dataset", icon: Database },
  { id: "notebook", label: "Notebook", icon: FileCode2 },
];

export function ProductPreview() {
  const [sampleId, setSampleId] = useState<SampleId>("churn");
  const [activeTab, setActiveTab] = useState<TabId>("notebook");
  const [version, setVersion] = useState<NotebookVersion>("v2");
  const [copied, setCopied] = useState(false);

  const [selectedPromptIdx, setSelectedPromptIdx] = useState(0);
  const [streamedText, setStreamedText] = useState(
    SAMPLES.churn.prompts[0].answer,
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const timerRef = useRef<number | null>(null);

  const sample = SAMPLES[sampleId];
  const notebook = sample.notebooks[version];

  const stopStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const triggerPromptStream = (targetSample: SampleDataset, idx: number) => {
    stopStream();
    const full = targetSample.prompts[idx]?.answer ?? "";
    setSelectedPromptIdx(idx);
    setStreamedText("");
    setIsStreaming(true);

    let cursor = 0;
    timerRef.current = window.setInterval(() => {
      cursor += 4;
      if (cursor >= full.length) {
        setStreamedText(full);
        setIsStreaming(false);
        stopStream();
        return;
      }
      setStreamedText(full.slice(0, cursor));
    }, 18);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const handleSampleChange = (id: SampleId) => {
    setSampleId(id);
    setCopied(false);
    if (activeTab === "chat") {
      triggerPromptStream(SAMPLES[id], 0);
    } else {
      stopStream();
      setIsStreaming(false);
      setSelectedPromptIdx(0);
      setStreamedText(SAMPLES[id].prompts[0].answer);
    }
  };

  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab);
    if (tab === "chat" && !isStreaming) {
      triggerPromptStream(sample, selectedPromptIdx);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(notebook.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in insecure contexts
    }
  };

  return (
    <div className="mx-auto mt-10 w-full max-w-[1040px] text-left">
      <div className="overflow-hidden rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] shadow-[var(--stage-shadow)]">
        {/* Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--stage-border)] bg-[var(--stage-elev)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex shrink-0 gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[var(--stage-border-strong)]" />
              <span className="size-2.5 rounded-full bg-[var(--stage-border-strong)]" />
              <span className="size-2.5 rounded-full bg-primary/70" />
            </div>
            <span className="ml-1 truncate font-mono text-xs text-[var(--stage-dim)]">
              {sample.fileName} · notebook_{version}.ipynb
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Workspace preview tabs"
            className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-[var(--stage-border)] bg-[var(--stage-bg)] p-0.5 text-[11px]"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleTabChange(tab.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 font-medium transition-colors",
                    isActive
                      ? "bg-primary/14 text-primary"
                      : "text-[var(--stage-dim)] hover:text-[var(--stage-fg)]",
                  )}
                >
                  <Icon className="size-3" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="grid divide-y divide-[var(--stage-border)] md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* Left rail */}
          <div className="flex flex-col justify-between gap-4 bg-[var(--stage-elev)] p-5 text-xs">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--stage-dim)]">
                  Dataset Profile
                </p>
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-primary">
                  <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                  Live
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(SAMPLES) as SampleId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSampleChange(id)}
                    className={cn(
                      "cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[10.5px] transition-colors",
                      sampleId === id
                        ? "border-primary/45 bg-primary/12 font-medium text-primary"
                        : "border-[var(--stage-border)] bg-[var(--stage-card)] text-[var(--stage-muted)] hover:border-[var(--stage-border-strong)] hover:text-[var(--stage-fg)]",
                    )}
                  >
                    {id}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[var(--stage-border)] bg-[var(--stage-bg)] p-3">
                  <span className="font-mono text-[10px] text-[var(--stage-dim)]">
                    Rows
                  </span>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--stage-fg)]">
                    {sample.rows.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--stage-border)] bg-[var(--stage-bg)] p-3">
                  <span className="font-mono text-[10px] text-[var(--stage-dim)]">
                    Columns
                  </span>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[var(--stage-fg)]">
                    {sample.cols}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 font-mono text-[11px]">
                {sample.columns.map((col) => (
                  <div
                    key={col.name}
                    className={cn(
                      "flex items-center justify-between rounded-md px-2 py-1",
                      col.isTarget
                        ? "bg-primary/12 font-medium text-primary"
                        : "text-[var(--stage-muted)]",
                    )}
                  >
                    <span className="truncate">
                      {col.name}
                      {col.isTarget ? " (target)" : ""}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 pl-2 text-[10px]",
                        col.isTarget
                          ? "text-primary"
                          : "text-[var(--stage-dim)]",
                      )}
                    >
                      {col.isTarget ? sample.task : col.dtype}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <p className="border-t border-[var(--stage-border)] pt-3 text-[10.5px] text-[var(--stage-dim)]">
              Built-in samples ready to try in one click after sign-up.
            </p>
          </div>

          {/* Right pane */}
          <div className="min-h-[300px] bg-[var(--stage-card)] p-5 md:col-span-2">
            {activeTab === "notebook" ? (
              <div
                key={`nb-${sampleId}-${version}`}
                className="animate-in fade-in slide-in-from-bottom-1 space-y-4 duration-200"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[var(--stage-fg)]">
                      {notebook.heading}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--stage-muted)]">
                      {notebook.note} · grounded in{" "}
                      <span className="font-mono text-primary">
                        {notebook.guide}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[var(--stage-border)] bg-[var(--stage-bg)] p-0.5 font-mono text-[10.5px]">
                      {(["v1", "v2"] as NotebookVersion[]).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setVersion(v)}
                          className={cn(
                            "cursor-pointer rounded-md px-2.5 py-0.5 transition-colors",
                            version === v
                              ? "bg-primary/14 font-semibold text-primary"
                              : "text-[var(--stage-dim)] hover:text-[var(--stage-fg)]",
                          )}
                        >
                          {v}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--stage-border-strong)] bg-[var(--stage-bg)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--stage-muted)] transition-colors hover:border-primary/45 hover:text-[var(--stage-fg)]"
                    >
                      {copied ? (
                        <>
                          <Check className="size-3 text-primary" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] p-4 font-mono text-[11.5px] leading-relaxed text-[var(--stage-fg)]/90">
                  <div className="mb-2 flex items-center justify-between text-[10px] text-[var(--stage-dim)]">
                    <span>In [3]: Python</span>
                    <span className="text-primary">nbformat v4</span>
                  </div>
                  <pre>
                    <code>{notebook.code}</code>
                  </pre>
                </div>
              </div>
            ) : null}

            {activeTab === "chat" ? (
              <div
                key={`chat-${sampleId}`}
                className="animate-in fade-in slide-in-from-bottom-1 flex h-full flex-col justify-between gap-4 duration-200"
              >
                <div className="space-y-3">
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-4 py-2.5 text-xs font-medium text-primary-foreground">
                      {sample.prompts[selectedPromptIdx]?.label}
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                      <Sparkles className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-[var(--stage-border)] bg-[var(--stage-elev)] px-4 py-3 text-xs leading-relaxed text-[var(--stage-fg)]/90">
                      <div className="mb-1.5 flex items-center gap-2 font-mono text-[10px] text-[var(--stage-dim)]">
                        <span>Omnix Assistant</span>
                        <span className="text-primary">
                          {isStreaming ? "streaming SSE..." : "complete"}
                        </span>
                      </div>
                      <p>
                        {streamedText}
                        {isStreaming ? (
                          <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-primary align-middle" />
                        ) : null}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-[var(--stage-border)] pt-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--stage-dim)]">
                    Try asking
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {sample.prompts.map((prompt, idx) => (
                      <button
                        key={prompt.label}
                        type="button"
                        onClick={() => triggerPromptStream(sample, idx)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] transition-colors",
                          selectedPromptIdx === idx
                            ? "border-primary/45 bg-primary/12 font-medium text-primary"
                            : "border-[var(--stage-border)] bg-[var(--stage-bg)] text-[var(--stage-muted)] hover:border-[var(--stage-border-strong)] hover:text-[var(--stage-fg)]",
                        )}
                      >
                        <Send className="size-2.5" />
                        {prompt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {activeTab === "dataset" ? (
              <div
                key={`ds-${sampleId}`}
                className="animate-in fade-in slide-in-from-bottom-1 space-y-4 duration-200"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[var(--stage-fg)]">
                      Schema &amp; Missing Values Inspector
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--stage-muted)]">
                      Profiled off the event loop via{" "}
                      <span className="font-mono text-primary">
                        dataset_analyzer.py
                      </span>
                    </p>
                  </div>
                  <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] text-primary">
                    {sample.task}
                  </span>
                </div>

                <div className="space-y-3 rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] p-4">
                  {sample.columns.map((col) => {
                    const completeness = 100 - col.missingPct;
                    return (
                      <div key={col.name} className="space-y-1.5">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span
                            className={cn(
                              "font-medium",
                              col.isTarget
                                ? "text-primary"
                                : "text-[var(--stage-fg)]",
                            )}
                          >
                            {col.name}
                            {col.isTarget ? " ★" : ""}
                          </span>
                          <span className="text-[10px] text-[var(--stage-dim)]">
                            {col.dtype} ·{" "}
                            {col.missingPct > 0
                              ? `${col.missingPct}% missing`
                              : "100% filled"}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--stage-border)]">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-500 ease-out",
                              col.missingPct > 10
                                ? "bg-amber-500/80"
                                : "bg-primary",
                            )}
                            style={{ width: `${completeness}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
