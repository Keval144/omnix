import {
  Activity,
  BarChart3,
  Clock,
  Cpu,
  Layers,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { ScrollParallax, ScrollReveal } from "./scroll-choreography";

const GUIDES = [
  {
    name: "Deep Learning",
    file: "deep_learning_pipeline.txt",
    icon: Layers,
    rot: "-7deg",
    offset: "lg:mt-4",
    accent: "text-primary",
    py: "26px",
    pr: "-10deg",
  },
  {
    name: "Vision",
    file: "computer_vision_pipeline.txt",
    icon: Sparkles,
    rot: "5deg",
    offset: "lg:mt-16",
    accent: "text-[var(--stage-fg)]",
    py: "-22px",
    pr: "8deg",
  },
  {
    name: "Audio",
    file: "audio_pipeline.txt",
    icon: Activity,
    rot: "-11deg",
    offset: "lg:mt-0",
    accent: "text-primary",
    py: "30px",
    pr: "12deg",
  },
  {
    name: "Video",
    file: "video_pipeline.txt",
    icon: Clock,
    rot: "8deg",
    offset: "lg:mt-12",
    accent: "text-[var(--stage-fg)]",
    py: "-28px",
    pr: "-9deg",
  },
  {
    name: "EDA",
    file: "exploratory_data_analysis.txt",
    icon: BarChart3,
    rot: "-4deg",
    offset: "lg:mt-2",
    accent: "text-[var(--stage-fg)]",
    py: "22px",
    pr: "10deg",
  },
  {
    name: "Training",
    file: "model_training.txt",
    icon: Cpu,
    rot: "10deg",
    offset: "lg:mt-14",
    accent: "text-primary",
    py: "-18px",
    pr: "-8deg",
  },
];

export function StatsSection() {
  return (
    <section
      id="guides"
      className="scroll-mt-20 overflow-x-clip px-4 py-16 sm:px-6 sm:py-24 lg:px-10 lg:py-28"
    >
      <div className="mx-auto max-w-[1320px]">
        <ScrollReveal>
          <h2 className="landing-display text-center text-[clamp(3rem,9.2vw,8.2rem)] font-semibold text-[var(--stage-fg)]">
            <span className="block">Grounded in</span>
            <span className="block">ML &amp; DL guides.</span>
          </h2>
        </ScrollReveal>

        {/* Staggered floating squircle showcase with scroll parallax */}
        <div className="mx-auto mt-14 grid max-w-[1200px] grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:mt-16 lg:grid-cols-6 lg:items-start lg:gap-x-5">
          {GUIDES.map((guide, idx) => {
            const Icon = guide.icon;
            return (
              <ScrollReveal
                key={guide.file}
                delay={idx * 60}
                className={guide.offset}
              >
                <ScrollParallax
                  className="group flex flex-col items-center text-center"
                  style={
                    {
                      "--py": guide.py,
                      "--pr": guide.pr,
                    } as CSSProperties
                  }
                >
                  <div
                    className="squircle-tile parallax-tile grid size-24 place-items-center sm:size-28"
                    style={{ "--tile-rot": guide.rot } as CSSProperties}
                  >
                    <Icon
                      className={`size-9 sm:size-10 ${guide.accent}`}
                      strokeWidth={1.6}
                    />
                  </div>
                  <strong className="mt-5 text-[0.95rem] font-semibold text-[var(--stage-fg)]">
                    {guide.name}
                  </strong>
                  <code className="mt-1 max-w-[155px] truncate font-mono text-[10.5px] text-[var(--stage-dim)]">
                    {guide.file}
                  </code>
                </ScrollParallax>
              </ScrollReveal>
            );
          })}
        </div>

        <ScrollReveal delay={180}>
          <p className="mx-auto mt-12 max-w-2xl text-center text-xs leading-relaxed text-[var(--stage-dim)] sm:text-sm">
            6 of <span className="font-mono text-[var(--stage-fg)]">20</span>{" "}
            curated guides indexed with BM25 — covering PyTorch deep learning,
            computer vision (timm/Grad-CAM), audio (torchaudio/Whisper), video,
            classification, regression, NLP, time series, and deployment.{" "}
            <Link
              href="/how-it-works#rag"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Read the RAG architecture
            </Link>
            .
          </p>
        </ScrollReveal>
      </div>
    </section>
  );
}
