"use client";

import { useEffect, useRef } from "react";

const stats = [
  { value: 40, suffix: "+", label: "Executed Notebooks" },
  { value: 50, suffix: "+", label: "Curated RAG Knowledge Sources" },
  { value: 100, suffix: "%", label: "Free & Open Platform" },
];

function AnimatedNumber({
  value,
  suffix = "",
}: {
  value: number;
  suffix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let rafId = 0;
    let start: number | null = null;
    const duration = 1200;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        observer.disconnect();

        const step = (time: number) => {
          if (start === null) start = time;
          const progress = Math.min((time - start) / duration, 1);
          const eased = 1 - (1 - progress) ** 3;
          el.textContent = Math.floor(eased * value) + suffix;
          if (progress < 1) rafId = requestAnimationFrame(step);
        };

        rafId = requestAnimationFrame(step);
      },
      { threshold: 0.5 },
    );

    observer.observe(el);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(rafId);
    };
  }, [value, suffix]);

  return <span ref={ref}>0{suffix}</span>;
}

export function StatsSection() {
  return (
    <section className="border-y border-border/60 bg-muted/30">
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-4 py-12 text-center sm:px-6 md:grid-cols-3">
        {stats.map((stat) => (
          <div key={stat.label}>
            <div className="text-3xl font-light text-foreground md:text-4xl">
              <AnimatedNumber value={stat.value} suffix={stat.suffix} />
            </div>

            <div className="mt-1 text-sm text-muted-foreground">
              {stat.label}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
