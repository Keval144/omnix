"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/shadcn-ui/button";
import { useScroll } from "@/hooks/use-scroll";
import { cn } from "@/lib/utils";

const SECTION_LINKS = [
  { id: "rag", label: "RAG Pipeline", href: "#rag" },
  {
    id: "query-generation",
    label: "Query & Generation",
    href: "#query-generation",
  },
  { id: "storage", label: "Data Storage", href: "#storage" },
  { id: "decisions", label: "Pros & Cons", href: "#decisions" },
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
    <div
      className={cn(
        "sticky top-14 z-40 mx-auto w-full px-2 pt-2 transition-all ease-out sm:px-4 md:top-[58px] md:w-fit md:max-w-3xl md:px-0 md:pt-2.5",
      )}
    >
      <nav
        aria-label="How it works sections"
        className={cn(
          "flex w-full items-center gap-1 overflow-x-auto rounded-md border border-border/80 bg-background/95 p-1 backdrop-blur-sm transition-all ease-out supports-backdrop-filter:bg-background/50 md:w-fit md:justify-center",
          scrolled ? "border-border shadow" : "shadow-2xs",
        )}
      >
        {SECTION_LINKS.map((link) => {
          const isActive = activeId === link.id;
          return (
            <Button
              key={link.id}
              size="sm"
              variant={isActive ? "default" : "ghost"}
              nativeButton={false}
              className="shrink-0"
              onClick={() => setActiveId(link.id)}
              render={<Link href={link.href} />}
            >
              {link.label}
            </Button>
          );
        })}
      </nav>
    </div>
  );
}
