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

  // Interactive Chat streaming state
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
    <div className="mx-auto mt-12 w-full max-w-4xl text-left">
      <div className="group/frame overflow-hidden rounded-2xl border border-border bg-card shadow-lg transition-shadow duration-300 hover:shadow-xl">
        {/* Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 gap-1.5" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-red-400/80 transition-transform duration-200 group-hover/frame:scale-110" />
              <span className="size-2.5 rounded-full bg-amber-400/80 transition-transform delay-75 duration-200 group-hover/frame:scale-110" />
              <span className="size-2.5 rounded-full bg-emerald-400/80 transition-transform delay-150 duration-200 group-hover/frame:scale-110" />
            </div>
            <span className="ml-1 truncate font-mono text-xs text-muted-foreground">
              {sample.fileName} · notebook_{version}.ipynb
            </span>
          </div>

          {/* Interactive Tabs */}
          <div
            role="tablist"
            aria-label="Workspace preview tabs"
            className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-border/70 bg-background/90 p-0.5 text-[11px]"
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
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-all duration-200",
                    isActive
                      ? "bg-primary/12 text-primary shadow-2xs"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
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
        <div className="grid gap-0 divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* Left rail: Interactive dataset switcher + summary */}
          <div className="flex flex-col justify-between gap-4 bg-[#FBFDFB] p-4 text-xs dark:bg-muted/20">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Dataset Profile
                </p>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-primary">
                  <span className="size-1.5 animate-pulse rounded-full bg-primary" />
                  Live
                </span>
              </div>

              {/* Sample pills */}
              <div className="flex flex-wrap gap-1">
                {(Object.keys(SAMPLES) as SampleId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSampleChange(id)}
                    className={cn(
                      "cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[10px] transition-colors",
                      sampleId === id
                        ? "border-primary/40 bg-primary/10 font-medium text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground",
                    )}
                  >
                    {id}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-border bg-background p-2 transition-colors">
                  <span className="text-[10px] text-muted-foreground">
                    Rows
                  </span>
                  <p className="font-mono text-sm font-semibold tabular-nums">
                    {sample.rows.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-background p-2 transition-colors">
                  <span className="text-[10px] text-muted-foreground">
                    Columns
                  </span>
                  <p className="font-mono text-sm font-semibold tabular-nums">
                    {sample.cols}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 font-mono text-[11px]">
                {sample.columns.map((col) => (
                  <div
                    key={col.name}
                    className={cn(
                      "flex items-center justify-between rounded px-1.5 py-0.5 transition-colors",
                      col.isTarget
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-foreground/85 hover:bg-muted/60",
                    )}
                  >
                    <span className="truncate">
                      {col.name}
                      {col.isTarget ? " (target)" : ""}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 pl-2 text-[10px]",
                        col.isTarget ? "text-primary" : "text-muted-foreground",
                      )}
                    >
                      {col.isTarget ? sample.task : col.dtype}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <p className="border-t border-border/60 pt-2.5 text-[10px] text-muted-foreground">
              Click tabs or sample datasets to explore the workspace flow.
            </p>
          </div>

          {/* Right pane: Animated tab content */}
          <div className="min-h-[268px] p-4 md:col-span-2">
            {activeTab === "notebook" ? (
              <div
                key={`nb-${sampleId}-${version}`}
                className="animate-in fade-in slide-in-from-bottom-1 space-y-3 duration-200"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-foreground">
                      {notebook.heading}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {notebook.note} · grounded in{" "}
                      <span className="font-mono text-primary">
                        {notebook.guide}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 font-mono text-[10px]">
                      {(["v1", "v2"] as NotebookVersion[]).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setVersion(v)}
                          className={cn(
                            "cursor-pointer rounded px-2 py-0.5 transition-colors",
                            version === v
                              ? "bg-background font-semibold text-primary shadow-2xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {v}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2 py-1 font-mono text-[10px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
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

                <div className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground/90">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] text-muted-foreground">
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
                className="animate-in fade-in slide-in-from-bottom-1 flex h-full flex-col justify-between gap-3 duration-200"
              >
                <div className="space-y-3">
                  {/* User message */}
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2 text-xs text-primary-foreground">
                      {sample.prompts[selectedPromptIdx]?.label}
                    </div>
                  </div>

                  {/* Streaming assistant message */}
                  <div className="flex items-start gap-2.5">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                      <Sparkles className="size-3.5" />
                    </div>
                    <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-border bg-muted/35 px-3.5 py-2.5 text-xs leading-relaxed text-foreground/90">
                      <div className="mb-1 flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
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

                {/* Clickable prompt chips */}
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Try asking
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {sample.prompts.map((prompt, idx) => (
                      <button
                        key={prompt.label}
                        type="button"
                        onClick={() => triggerPromptStream(sample, idx)}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                          selectedPromptIdx === idx
                            ? "border-primary/40 bg-primary/10 font-medium text-primary"
                            : "border-border bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground",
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
                className="animate-in fade-in slide-in-from-bottom-1 space-y-3 duration-200"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      Schema &amp; Missing Values Inspector
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Profiled off the event loop via{" "}
                      <span className="font-mono text-primary">
                        dataset_analyzer.py
                      </span>
                    </p>
                  </div>
                  <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
                    {sample.task}
                  </span>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-muted/25 p-3.5">
                  {sample.columns.map((col) => {
                    const completeness = 100 - col.missingPct;
                    return (
                      <div key={col.name} className="space-y-1">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span
                            className={cn(
                              "font-medium",
                              col.isTarget ? "text-primary" : "text-foreground",
                            )}
                          >
                            {col.name}
                            {col.isTarget ? " ★" : ""}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {col.dtype} ·{" "}
                            {col.missingPct > 0
                              ? `${col.missingPct}% missing`
                              : "100% filled"}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/60">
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
