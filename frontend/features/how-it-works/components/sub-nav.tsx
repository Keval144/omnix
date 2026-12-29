"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useScroll } from "@/hooks/use-scroll";
import { cn } from "@/lib/utils";

const SECTION_LINKS = [
  { id: "rag", label: "RAG", href: "#rag" },
  { id: "query-generation", label: "Pipeline", href: "#query-generation" },
  { id: "storage", label: "Storage", href: "#storage" },
  { id: "decisions", label: "Trade-offs", href: "#decisions" },
] as const;

export function HowItWorksSubNav() {
  const scrolled = useScroll(30);
  const [activeId, setActiveId] = useState<string>("rag");

  useEffect(() => {
    const sections = SECTION_LINKS.map((link) =>
      document.getElementById(link.id),
    ).filter((el): el is HTMLElement => el !== null);
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-25% 0px -60% 0px", threshold: 0 },
    );

    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="sticky top-14 z-40 mx-auto w-fit max-w-full px-3 pt-2.5 md:top-[58px]">
      <nav
        aria-label="How it works sections"
        className={cn(
          "inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-[var(--stage-border-strong)] bg-[var(--stage-card)]/90 p-1 backdrop-blur-md transition-shadow duration-200",
          scrolled ? "shadow-[var(--stage-shadow)]" : "shadow-none",
        )}
      >
        {SECTION_LINKS.map((link) => {
          const isActive = activeId === link.id;
          return (
            <Link
              key={link.id}
              href={link.href}
              onClick={() => setActiveId(link.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-[var(--stage-muted)] hover:bg-[var(--stage-card-muted)] hover:text-[var(--stage-fg)]",
              )}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
