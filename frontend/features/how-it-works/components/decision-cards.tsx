import { Check, Minus } from "lucide-react";

import type { TechnicalDecision } from "../data";

const categoryTone: Record<TechnicalDecision["category"], string> = {
  Retrieval: "border-primary/30 bg-primary/10 text-primary",
  Storage: "border-border bg-background text-foreground",
  "Data Layer": "border-border bg-background text-foreground",
  Security: "border-primary/30 bg-primary/10 text-primary",
  Performance: "border-border bg-background text-foreground",
  Reliability: "border-primary/30 bg-primary/10 text-primary",
};

export function DecisionCards({
  decisions,
}: {
  decisions: TechnicalDecision[];
}) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {decisions.map((decision, idx) => (
        <article
          key={decision.id}
          className="group flex flex-col rounded-2xl border border-border bg-card p-6 shadow-xs transition-colors hover:border-primary/35"
        >
          <div className="flex items-center justify-between gap-3">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${categoryTone[decision.category]}`}
            >
              {decision.category}
            </span>
            <span className="font-mono text-xs text-muted-foreground">
              ADR-{String(idx + 1).padStart(2, "0")}
            </span>
          </div>

          <h3 className="mt-4 text-lg font-semibold leading-snug tracking-tight transition-colors group-hover:text-primary">
            {decision.title}
          </h3>

          <div className="mt-3 rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2.5 text-sm">
            <p className="font-mono text-[10px] uppercase tracking-wider text-primary">
              Decision
            </p>
            <p className="mt-0.5 font-medium text-foreground">
              {decision.choice}
            </p>
            {decision.rejected ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Instead of: {decision.rejected}
              </p>
            ) : null}
          </div>

          <div className="mt-4 grid flex-1 gap-4 border-t border-border/60 pt-4 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-primary">
                <Check className="size-3.5" />
                Pros
              </p>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-foreground/85">
                {decision.pros.map((pro) => (
                  <li key={pro} className="flex items-start gap-1.5">
                    <Check className="mt-0.5 size-3 shrink-0 text-primary" />
                    <span>{pro}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <Minus className="size-3.5" />
                Cons
              </p>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                {decision.cons.map((con) => (
                  <li key={con} className="flex items-start gap-1.5">
                    <Minus className="mt-0.5 size-3 shrink-0 text-muted-foreground/80" />
                    <span>{con}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
