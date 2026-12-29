"use client";

import type { PostHog } from "posthog-js";
import { type ReactNode, useEffect, useRef } from "react";
import { setPostHogClient } from "@/lib/analytics";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_API_HOST = process.env.NEXT_PUBLIC_POSTHOG_API_HOST || "/ingest";
const POSTHOG_RAW_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const POSTHOG_UI_HOST = POSTHOG_RAW_HOST.includes("eu.i.posthog.com")
  ? "https://eu.posthog.com"
  : "https://us.posthog.com";

export function PostHogProvider({ children }: { children: ReactNode }) {
  const clientRef = useRef<PostHog | null>(null);

  useEffect(() => {
    if (!POSTHOG_KEY || clientRef.current) return;
    let cancelled = false;
    let idleId: number | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const loadPostHog = () => {
      if (cancelled || clientRef.current) return;
      const isAppRoute =
        typeof window !== "undefined" &&
        window.location.pathname.startsWith("/dashboard");
      void import("posthog-js")
        .then(({ default: posthog }) => {
          if (cancelled || clientRef.current) return;
          posthog.init(POSTHOG_KEY, {
            // Configurable edge worker host; defaults to same-origin /ingest proxy.
            api_host: POSTHOG_API_HOST,
            ui_host: POSTHOG_UI_HOST,
            person_profiles: "identified_only",
            capture_pageview: true,
            capture_pageleave: true,
            autocapture: true,
            capture_exceptions: true,
            enable_heatmaps: isAppRoute,
            disable_session_recording: !isAppRoute,
            session_recording: {
              maskAllInputs: true,
              maskTextSelector: "[data-ph-mask]",
            },
          });

          try {
            posthog.register({
              browser_timezone:
                Intl.DateTimeFormat().resolvedOptions().timeZone,
              browser_language: navigator.language,
            });
          } catch {
            // Intl API unavailable
          }

          clientRef.current = posthog;
          setPostHogClient(posthog);
          window.dispatchEvent(new CustomEvent("omnix:posthog-ready"));
        })
        .catch(() => {
          // Analytics load failure must never break the app
        });
    };

    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(loadPostHog, { timeout: 3500 });
    } else {
      timeoutId = setTimeout(loadPostHog, 2500);
    }

    return () => {
      cancelled = true;
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    };
  }, []);

  return <>{children}</>;
}
