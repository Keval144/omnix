import { Check, Minus } from "lucide-react";

import { ScrollReveal } from "@/features/landing/components/scroll-choreography";
import type { TechnicalDecision } from "../data";

const categoryTone: Record<TechnicalDecision["category"], string> = {
  Retrieval: "border-primary/30 bg-primary/10 text-primary",
  Storage:
    "border-[var(--stage-border-strong)] bg-[var(--stage-elev)] text-[var(--stage-fg)]",
  "Data Layer":
    "border-[var(--stage-border-strong)] bg-[var(--stage-elev)] text-[var(--stage-fg)]",
  Security: "border-primary/30 bg-primary/10 text-primary",
  Performance:
    "border-[var(--stage-border-strong)] bg-[var(--stage-elev)] text-[var(--stage-fg)]",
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
        <ScrollReveal key={decision.id} delay={(idx % 2) * 70}>
          <article className="group flex h-full flex-col rounded-[22px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45">
            <div className="flex items-center justify-between gap-3">
              <span
                className={`inline-flex items-center rounded-full border px-3 py-0.5 font-mono text-[11px] font-medium ${categoryTone[decision.category]}`}
              >
                {decision.category}
              </span>
              <span className="rounded-full bg-[var(--stage-card-muted)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--stage-dim)]">
                ADR-{String(idx + 1).padStart(2, "0")}
              </span>
            </div>

            <h3 className="mt-4 text-lg font-semibold leading-snug tracking-tight text-[var(--stage-fg)] transition-colors group-hover:text-primary">
              {decision.title}
            </h3>

            <div className="mt-3 rounded-xl border border-[var(--stage-border)] bg-[var(--stage-elev)] px-4 py-3 text-sm">
              <p className="font-mono text-[10px] uppercase tracking-wider text-primary">
                We picked
              </p>
              <p className="mt-0.5 font-medium text-[var(--stage-fg)]">
                {decision.choice}
              </p>
              {decision.rejected ? (
                <p className="mt-1 text-xs text-[var(--stage-muted)]">
                  Instead of: {decision.rejected}
                </p>
              ) : null}
            </div>

            <div className="mt-4 grid flex-1 gap-4 border-t border-[var(--stage-border)] pt-4 sm:grid-cols-2">
              <div>
                <p className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-primary">
                  <Check className="size-3.5" />
                  Wins
                </p>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--stage-fg)]/85">
                  {decision.pros.map((pro) => (
                    <li key={pro} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 size-3 shrink-0 text-primary" />
                      <span>{pro}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--stage-dim)]">
                  <Minus className="size-3.5" />
                  Trade-offs
                </p>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--stage-muted)]">
                  {decision.cons.map((con) => (
                    <li key={con} className="flex items-start gap-1.5">
                      <Minus className="mt-0.5 size-3 shrink-0 text-[var(--stage-dim)]" />
                      <span>{con}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </article>
        </ScrollReveal>
      ))}
    </div>
  );
}
