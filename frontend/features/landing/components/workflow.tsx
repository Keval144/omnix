import { Download, MessageSquare, UploadCloud } from "lucide-react";

const steps = [
  {
    num: "01",
    icon: UploadCloud,
    title: "Upload or Pick a Sample",
    desc: "Drop in a CSV or Excel file—or start instantly with Titanic, Housing Prices, or Customer Churn. Omnix profiles rows, types, and missing values automatically.",
  },
  {
    num: "02",
    icon: MessageSquare,
    title: "Chat with Context",
    desc: "Ask questions about correlations, feature engineering, or model tradeoffs. Responses stay grounded in your dataset schema and 15 curated ML guides.",
  },
  {
    num: "03",
    icon: Download,
    title: "Inspect & Export .ipynb",
    desc: "Choose your target column and task type, preview every markdown and Python cell right in your browser, compare up to 10 versions, and download.",
  },
];

export function WorkflowSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-t px-4 py-20 sm:px-6 md:py-28 lg:px-12"
    >
      <div className="mx-auto max-w-6xl">
        <div className="mb-14 max-w-xl sm:mb-16">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-primary">
            How It Works
          </span>
          <h2 className="mt-4 text-3xl font-light tracking-tight sm:text-4xl md:text-5xl">
            From raw CSV to
            <br />
            <span className="font-medium">runnable notebook</span>
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="relative flex flex-col rounded-xl border bg-card p-6 transition-colors hover:border-primary/40"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-sm text-muted-foreground/70">
                    {step.num}
                  </span>
                </div>
                <h3 className="mt-5 text-lg font-medium tracking-tight">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {step.desc}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
