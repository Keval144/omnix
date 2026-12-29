"use client";

import type { CSSProperties, ReactNode } from "react";
import { useEffect, useRef } from "react";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Triggers `.is-in` via IntersectionObserver (mirrors t3.codes praise reveal)
 * so elements smoothly rise into view on scroll.
 */
export function ScrollReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("is-in");
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.classList.add("is-in");
            observer.unobserve(el);
          }
        }
      },
      { rootMargin: "0px 0px -14% 0px", threshold: 0.05 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`scroll-reveal ${className}`}
      style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}

/**
 * Smooth compositor-only scroll parallax driver.
 * Writes `--sp` (-1 to +1 relative to viewport center) onto the element
 * so CSS transforms glide at 60fps with zero React re-renders.
 */
export function ScrollParallax({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.setProperty("--sp", "0");
      return;
    }

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const center = rect.top + rect.height / 2;
      const norm = (center - vh / 2) / (vh * 0.75);
      const clamped = Math.max(-1.4, Math.min(1.4, norm));
      el.style.setProperty("--sp", clamped.toFixed(4));
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={ref} className={className} style={style}>
      {children}
    </div>
  );
}

/**
 * Sticky scroll-scrubbed wrapper matching t3.codes `.relay` choreography.
 * On desktop (>= 1081px & >= 700px tall), pins `.relay-stage` and drives
 * every `[data-from][data-to]` child's `--p` (0 → 1) with cubic ease-out,
 * plus `--scrolled` on the root.
 * On mobile/tablet (<= 1080px), drives each `.relay-link, .relay-step`
 * based on viewport entry position just like t3.codes.
 */
export function RelayScrollController({
  children,
  className = "",
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const stage = root.querySelector<HTMLElement>(".relay-stage");
    const timed = [...root.querySelectorAll<HTMLElement>("[data-from]")];
    const mobileItems = [
      ...root.querySelectorAll<HTMLElement>(".relay-link, .relay-step"),
    ];

    const desktopMq = window.matchMedia(
      "(min-width: 1081px) and (min-height: 700px)",
    );
    const mobileMq = window.matchMedia("(max-width: 1080px)");
    const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const setP = (el: HTMLElement, v: number) =>
      el.style.setProperty("--p", v.toFixed(4));

    if (reducedMq.matches) {
      root.style.setProperty("--scrolled", "1");
      for (const el of timed) setP(el, 1);
      for (const el of mobileItems) setP(el, 1);
      return;
    }

    const update = () => {
      if (mobileMq.matches) {
        const triggerY = window.innerHeight * 0.78;
        for (const el of mobileItems) {
          const top = el.getBoundingClientRect().top;
          const span = el.classList.contains("relay-link") ? 52 : 84;
          setP(el, easeOutCubic(clamp01((triggerY - top) / span)));
        }
        return;
      }

      let progress = 1;
      if (desktopMq.matches && stage) {
        const padTop =
          Number.parseFloat(getComputedStyle(root).paddingTop) || 0;
        const stickyTop = Number.parseFloat(getComputedStyle(stage).top) || 0;
        const { top, height } = root.getBoundingClientRect();
        const denom = Math.max(1, height - padTop - stage.offsetHeight);
        progress = clamp01((stickyTop - top - padTop) / denom);
      }

      for (const el of timed) {
        const from = Number(el.dataset.from ?? 0);
        const to = Number(el.dataset.to ?? 1);
        const local = clamp01((progress - from) / Math.max(0.001, to - from));
        setP(el, easeOutCubic(local));
      }
      root.style.setProperty("--scrolled", progress.toFixed(4));
    };

    let rafId = 0;
    const schedule = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          update();
        });
      }
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <section
      id={id}
      ref={rootRef}
      className={`relay-root scroll-mt-20 overflow-x-clip ${className}`}
    >
      {children}
    </section>
  );
}

/**
 * Hero scroll driver: applies smooth vertical cascade & subtle rotation
 * to the hero floating collage & squircle tiles as the user scrolls down
 * (recreates the physical cascade feel of t3.codes into the BYO strip).
 */
export function HeroParallaxStage({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.setProperty("--hp", "0");
      return;
    }

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const y = window.scrollY;
      const vh = window.innerHeight || 1;
      const hp = Math.max(0, Math.min(1.6, y / vh));
      el.style.setProperty("--hp", hp.toFixed(4));
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
