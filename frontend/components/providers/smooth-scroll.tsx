import type { ReactNode } from "react";

// Native CSS scroll-behavior replaces the continuous Lenis requestAnimationFrame loop
// so public pages keep zero idle main-thread overhead and smaller JS bundles.
export function SmoothScroll({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
