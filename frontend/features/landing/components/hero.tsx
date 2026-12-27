import { Database, FileCode2, MessageSquare, Sparkles } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/shadcn-ui/button";

export function Hero() {
  return (
    <section className="relative flex flex-col items-center justify-center overflow-hidden bg-background px-4 py-16 text-center sm:px-6 sm:py-24">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          Dataset Inspector · In-Browser Notebook Viewer · 1-Click Samples
        </div>

        <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl md:text-6xl lg:text-7xl">
          <span className="text-primary">A Better Way</span>
          <br />
          to Build with Data
        </h1>

        <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:mt-6 sm:text-lg">
          Upload a CSV or Excel dataset, inspect its schema, chat with an AI
          assistant, and generate structured Jupyter (.ipynb) notebooks you can
          preview and export in minutes.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
          <Button
            className="h-11 w-full rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground hover:opacity-90 sm:w-auto"
            nativeButton={false}
            render={<Link href="/sign-up" />}
          >
            Get Started Free
          </Button>
          <Button
            variant="outline"
            className="h-11 w-full rounded-lg px-6 text-sm font-medium sm:w-auto"
            nativeButton={false}
            render={<Link href="#how-it-works" />}
          >
            See How It Works
          </Button>
        </div>

        <p className="mt-6 text-xs leading-6 text-muted-foreground sm:text-sm">
          15 curated ML guides | Target column picker | Version history (up to
          10)
        </p>
      </div>

      {/* Framed Product Preview */}
      <div className="mx-auto mt-12 w-full max-w-4xl text-left">
        <div className="overflow-hidden rounded-xl border bg-card shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
              </div>
              <span className="ml-2 font-mono text-xs text-muted-foreground">
                customer_churn.csv · notebook_v2.ipynb
              </span>
            </div>
            <div className="inline-flex items-center gap-1 rounded-md bg-background/80 p-0.5 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 rounded px-2 py-0.5">
                <MessageSquare className="h-3 w-3" />
                Chat
              </span>
              <span className="inline-flex items-center gap-1 rounded px-2 py-0.5">
                <Database className="h-3 w-3" />
                Dataset
              </span>
              <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                <FileCode2 className="h-3 w-3" />
                Notebook
              </span>
            </div>
          </div>

          <div className="grid gap-0 divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="space-y-3 bg-muted/15 p-4 text-xs">
              <p className="font-semibold uppercase tracking-wider text-muted-foreground text-[10px]">
                Dataset Profile
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border bg-background p-2">
                  <span className="text-[10px] text-muted-foreground">
                    Rows
                  </span>
                  <p className="font-mono font-semibold">40</p>
                </div>
                <div className="rounded-md border bg-background p-2">
                  <span className="text-[10px] text-muted-foreground">
                    Columns
                  </span>
                  <p className="font-mono font-semibold">9</p>
                </div>
              </div>
              <div className="space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span>tenure_months</span>
                  <span className="text-muted-foreground">int64</span>
                </div>
                <div className="flex justify-between">
                  <span>monthly_charges</span>
                  <span className="text-muted-foreground">float64</span>
                </div>
                <div className="flex justify-between">
                  <span>contract_type</span>
                  <span className="text-muted-foreground">object</span>
                </div>
                <div className="flex justify-between text-primary font-medium">
                  <span>Churn (target)</span>
                  <span>classification</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 p-4 md:col-span-2">
              <div className="text-xs font-medium text-foreground">
                ## Model Training — Random Forest Pipeline
              </div>
              <div className="overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground/90">
                <pre>{`X = df.drop(columns=["customer_id", "Churn"])
y = df["Churn"]

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, stratify=y, random_state=42
)

model = Pipeline([
    ("preprocessor", preprocessor),
    ("clf", RandomForestClassifier(n_estimators=200, random_state=42)),
])
model.fit(X_train, y_train)`}</pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
