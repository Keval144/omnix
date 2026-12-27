"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { ReactNode } from "react";
import { CommandPalette } from "@/components/common/command-palette";
import { Toaster } from "@/components/shadcn-ui/sonner";
import { PostHogProvider } from "./posthog-provider";
import { ThemeProvider } from "./theme-provider";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <PostHogProvider>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        {children}
        <CommandPalette />
        <Toaster />
        <Analytics />
        <SpeedInsights />
      </ThemeProvider>
    </PostHogProvider>
  );
}
