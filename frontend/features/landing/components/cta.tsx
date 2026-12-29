import {
  ArrowRight,
  BookOpen,
  Cpu,
  FileCode2,
  FileSpreadsheet,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { Button } from "@/components/shadcn-ui/button";
import { ScrollParallax, ScrollReveal } from "./scroll-choreography";

const EDGE_MARKS = [
  {
    icon: FileSpreadsheet,
    pos: "bottom-8 left-[6%] hidden lg:grid",
    rot: "-11deg",
    py: "-32px",
    pr: "14deg",
  },
  {
    icon: Sparkles,
    pos: "bottom-20 right-[8%] hidden lg:grid",
    rot: "9deg",
    py: "28px",
    pr: "-12deg",
  },
  {
    icon: FileCode2,
    pos: "top-12 right-[12%] hidden xl:grid",
    rot: "-7deg",
    py: "-26px",
    pr: "12deg",
  },
  {
    icon: Cpu,
    pos: "top-16 left-[10%] hidden xl:grid",
    rot: "10deg",
    py: "30px",
    pr: "-14deg",
  },
];

export function CTASection() {
  return (
    <section className="relative overflow-hidden border-t border-[var(--stage-border)] px-4 py-24 sm:px-6 sm:py-32 lg:px-10 lg:py-40">
      {EDGE_MARKS.map(({ icon: Icon, pos, rot, py, pr }, idx) => (
        <ScrollParallax
          key={pos}
          className={`pointer-events-none absolute ${pos}`}
          style={{ "--py": py, "--pr": pr } as CSSProperties}
        >
          <div
            aria-hidden="true"
            className="squircle-tile parallax-tile grid size-20 place-items-center opacity-35 dark:opacity-25"
            style={{ "--tile-rot": rot } as CSSProperties}
          >
            <Icon
              className={
                idx % 2 === 0
                  ? "size-8 text-primary"
                  : "size-8 text-[var(--stage-fg)]"
              }
              strokeWidth={1.6}
            />
          </div>
        </ScrollParallax>
      ))}

      <ScrollReveal className="relative z-10 mx-auto max-w-[1040px] text-center">
        <h2 className="landing-display text-[clamp(2.8rem,7.2vw,6.2rem)] font-semibold text-[var(--stage-fg)]">
          <span className="block">Your data deserves</span>
          <span className="block">
            better than <span className="text-primary">spreadsheets.</span>
          </span>
        </h2>

        <p className="mx-auto mt-6 max-w-xl text-base text-[var(--stage-muted)] sm:text-lg">
          Upload tabular CSV/Excel, images, audio, video, or{" "}
          <span className="font-mono text-[0.95em] text-[var(--stage-fg)]">
            .zip
          </span>{" "}
          bundles, and ship PyTorch or scikit-learn notebooks in minutes.
        </p>

        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button
            className="group h-12 w-full rounded-[10px] bg-primary px-8 text-[0.95rem] font-semibold text-primary-foreground shadow-none hover:opacity-90 sm:w-auto"
            nativeButton={false}
            render={<Link href="/sign-up" />}
          >
            <span>Get Started Free</span>
            <ArrowRight className="ml-1.5 size-4 transition-transform group-hover:translate-x-0.5" />
          </Button>
          <Button
            variant="outline"
            className="h-12 w-full rounded-[10px] border-[var(--stage-border-strong)] bg-[var(--stage-card)] px-6 text-sm font-medium text-[var(--stage-fg)] shadow-none hover:bg-[var(--stage-card-muted)] sm:w-auto"
            nativeButton={false}
            render={<Link href="/how-it-works" />}
          >
            <BookOpen className="mr-1.5 size-4 text-[var(--stage-muted)]" />
            <span>How it works</span>
          </Button>
        </div>
      </ScrollReveal>
    </section>
  );
}
