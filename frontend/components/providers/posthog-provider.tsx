"use client";

import posthog from "posthog-js";
import { PostHogProvider as PHProvider } from "posthog-js/react";
import { type ReactNode, useEffect, useRef } from "react";
import { authClient } from "@/lib/auth/client";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST =
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

export function PostHogProvider({ children }: { children: ReactNode }) {
  const initializedRef = useRef(false);
  const identifiedUserIdRef = useRef<string | null>(null);
  const { data: session } = authClient.useSession();

  useEffect(() => {
    if (!POSTHOG_KEY || initializedRef.current) return;
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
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
