"use client";

import type { PostHog } from "posthog-js";

/**
 * Privacy-friendly product analytics helper backed by PostHog.
 * Lazily bound by PostHogProvider so posthog-js never bloats the root bundle.
 * No-ops gracefully when NEXT_PUBLIC_POSTHOG_KEY is unset.
 * Never pass dataset contents, prompts, or sensitive values in props.
 */
export type AnalyticsEventName =
  | "project_created"
  | "sample_dataset_loaded"
  | "dataset_uploaded"
  | "chat_message_sent"
  | "notebook_generated"
  | "notebook_downloaded"
  | "notebook_run_pyodide"
  | "notebook_cell_healed"
  | "notebook_shared"
  | "notebook_share_revoked"
  | "workspace_share_enabled"
  | "workspace_share_disabled"
  | "notebook_exported_py"
  | "notebook_opened_colab"
  | "eda_report_exported";

type AnalyticsProps = Record<string, string | number | boolean | undefined>;

let activePostHog: PostHog | null = null;

export function setPostHogClient(client: PostHog | null) {
  activePostHog = client;
}

export function getPostHogClient(): PostHog | null {
  return activePostHog;
}

export function trackEvent(name: AnalyticsEventName, props?: AnalyticsProps) {
  if (typeof window === "undefined") return;

  try {
    if (process.env.NEXT_PUBLIC_POSTHOG_KEY && activePostHog?.__loaded) {
      activePostHog.capture(name, props);
    }
    window.dispatchEvent(
      new CustomEvent("omnix:analytics", { detail: { name, props } }),
    );
  } catch {
    // Analytics must never break user flows
  }
}
