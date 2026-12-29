import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/shadcn-ui/button";
import { ScrollReveal } from "./scroll-choreography";

const INCLUDED = [
  "Up to 10 free projects per account",
  "400 MiB .zip multimodal & 50 MiB CSV/Excel uploads",
  "20 curated ML & PyTorch DL guides via BM25",
  "Versioned .ipynb history (up to 10)",
  "In-browser Pyodide WASM + 1-click Colab GPU export",
  "Revocable public share links (/share)",
];

export function FreePricing() {
  return (
    <section
      id="pricing"
      className="scroll-mt-20 border-t border-[var(--stage-border)] px-4 py-20 sm:px-6 sm:py-28 lg:px-10"
    >
      <div className="mx-auto grid max-w-[1260px] items-center gap-14 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-16">
        <ScrollReveal>
          <div className="rounded-[24px] border border-[var(--stage-border-strong)] bg-[var(--stage-card)] p-7 sm:p-9">
            <div className="flex items-baseline justify-between gap-4 border-b border-[var(--stage-border)] pb-6">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
                  Free Plan
                </p>
                <p className="landing-display mt-2 text-5xl font-semibold text-[var(--stage-fg)] sm:text-6xl">
                  $0
                </p>
              </div>
              <span className="font-mono text-xs text-[var(--stage-dim)]">
                No card required
              </span>
            </div>

            <ul className="mt-7 space-y-3.5">
              {INCLUDED.map((item) => (
                <li
                  key={item}
                  className="flex items-center gap-3 text-sm text-[var(--stage-muted)]"
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/14 text-primary">
                    <Check className="size-3" strokeWidth={2.5} />
                  </span>
                  <span className="text-[var(--stage-fg)]">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </ScrollReveal>

        <ScrollReveal delay={120}>
          <div>
            <h2 className="landing-display text-[clamp(2.5rem,5vw,4.35rem)] font-semibold text-[var(--stage-fg)]">
              <span className="block">If you want to run it</span>
              <span className="block">anywhere, export it.</span>
            </h2>

            <p className="mt-6 text-lg font-medium text-[var(--stage-fg)]">
              Standard notebooks, zero lock-in.
            </p>

            <p className="mt-4 max-w-[540px] text-[0.98rem] leading-relaxed text-[var(--stage-muted)]">
              <strong className="font-semibold text-[var(--stage-fg)]">
                Export clean .ipynb.
              </strong>{" "}
              Open in Jupyter, VS Code, or Google Colab with zero proprietary
              wrappers.{" "}
              <strong className="font-semibold text-[var(--stage-fg)]">
                Export standalone .py.
              </strong>{" "}
              Drop your pipeline straight into a repo or CI job.{" "}
              <strong className="font-semibold text-[var(--stage-fg)]">
                Run in the browser.
              </strong>{" "}
              Execute Python cells directly inside Pyodide WASM when you just
              want fast answers.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                className="group h-11 rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-6 text-sm font-medium text-[var(--stage-fg)] shadow-none hover:border-primary/50 hover:bg-[var(--stage-card-muted)]"
                nativeButton={false}
                render={<Link href="/sign-up" />}
              >
                <span>Create free account</span>
                <ArrowRight className="ml-1.5 size-4 transition-transform group-hover:translate-x-0.5" />
              </Button>
              <Button
                variant="ghost"
                className="h-11 rounded-[10px] px-4 text-sm text-[var(--stage-muted)] hover:bg-[var(--stage-card-muted)] hover:text-[var(--stage-fg)]"
                nativeButton={false}
                render={<Link href="/how-it-works" />}
              >
                Explore architecture
              </Button>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
