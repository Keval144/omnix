"use client";

import posthog from "posthog-js";
import { PostHogProvider as PHProvider } from "posthog-js/react";
import { type ReactNode, useEffect, useRef } from "react";
import { authClient } from "@/lib/auth/client";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_RAW_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const POSTHOG_UI_HOST = POSTHOG_RAW_HOST.includes("eu.i.posthog.com")
  ? "https://eu.posthog.com"
  : "https://us.posthog.com";

export function PostHogProvider({ children }: { children: ReactNode }) {
  const initializedRef = useRef(false);
  const identifiedUserIdRef = useRef<string | null>(null);
  const { data: session } = authClient.useSession();

  useEffect(() => {
    if (!POSTHOG_KEY || initializedRef.current) return;
    posthog.init(POSTHOG_KEY, {
      // Same-origin Next.js rewrite proxy (/ingest) reduces ad-blocker drops (Brave, uBlock, etc.).
      api_host: "/ingest",
      ui_host: POSTHOG_UI_HOST,
      person_profiles: "identified_only",
      capture_pageview: true,
      capture_pageleave: true,
      autocapture: true,
      capture_exceptions: true,
      enable_heatmaps: true,
      disable_session_recording: false,
      session_recording: {
        maskAllInputs: true,
        maskTextSelector: "[data-ph-mask]",
      },
    });

    // Register locale/timezone super-properties alongside PostHog's built-in GeoIP country tracking.
    try {
      posthog.register({
        browser_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        browser_language: navigator.language,
      });
    } catch {
      // Intl API unavailable
    }

    initializedRef.current = true;
  }, []);

  useEffect(() => {
    if (!POSTHOG_KEY || !initializedRef.current) return;
    const userId = session?.user?.id ?? null;
    if (userId && userId !== identifiedUserIdRef.current) {
      posthog.identify(userId, {
        email: session?.user?.email,
        name: session?.user?.name,
      });
      identifiedUserIdRef.current = userId;
    } else if (!userId && identifiedUserIdRef.current) {
      posthog.reset();
      identifiedUserIdRef.current = null;
    }
  }, [session?.user?.email, session?.user?.id, session?.user?.name]);

  if (!POSTHOG_KEY) {
    return <>{children}</>;
  }

  return <PHProvider client={posthog}>{children}</PHProvider>;
}
