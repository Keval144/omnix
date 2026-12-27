"use client";

import type { PostHog } from "posthog-js";
import { type ReactNode, useEffect, useRef } from "react";
import { setPostHogClient } from "@/lib/analytics";
import { authClient } from "@/lib/auth/client";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_RAW_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const POSTHOG_UI_HOST = POSTHOG_RAW_HOST.includes("eu.i.posthog.com")
  ? "https://eu.posthog.com"
  : "https://us.posthog.com";

export function PostHogProvider({ children }: { children: ReactNode }) {
  const clientRef = useRef<PostHog | null>(null);
  const identifiedUserIdRef = useRef<string | null>(null);
  const { data: session } = authClient.useSession();
  const sessionUserRef = useRef(session?.user);
  sessionUserRef.current = session?.user;

  useEffect(() => {
    if (!POSTHOG_KEY || clientRef.current) return;
    let cancelled = false;

    void import("posthog-js")
      .then(({ default: posthog }) => {
        if (cancelled) return;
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

        clientRef.current = posthog;
        setPostHogClient(posthog);

        const user = sessionUserRef.current;
        const userId = user?.id ?? null;
        if (userId && userId !== identifiedUserIdRef.current) {
          posthog.identify(userId, {
            email: user?.email,
            name: user?.name,
          });
          identifiedUserIdRef.current = userId;
        }
      })
      .catch(() => {
        // Analytics load failure must never break the app
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const posthog = clientRef.current;
    if (!POSTHOG_KEY || !posthog) return;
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

  return <>{children}</>;
}
