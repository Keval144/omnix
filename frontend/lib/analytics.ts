/**
 * Lightweight, privacy-friendly product analytics helper.
 * Dispatches custom DOM events and forwards to Plausible/PostHog if present.
 * Never transmits dataset contents, prompts, or PII.
 */
export type AnalyticsEventName =
  | "project_created"
  | "sample_dataset_loaded"
  | "dataset_uploaded"
  | "notebook_generated"
  | "notebook_run_pyodide"
  | "notebook_cell_healed"
  | "notebook_shared"
  | "notebook_exported_py"
  | "eda_report_exported";

type AnalyticsProps = Record<string, string | number | boolean | undefined>;

export function trackEvent(name: AnalyticsEventName, props?: AnalyticsProps) {
  if (typeof window === "undefined") return;

  try {
    const win = window as unknown as {
      plausible?: (event: string, opts?: { props?: AnalyticsProps }) => void;
      posthog?: { capture: (event: string, props?: AnalyticsProps) => void };
    };
    win.plausible?.(name, props ? { props } : undefined);
    win.posthog?.capture(name, props);
    window.dispatchEvent(
      new CustomEvent("omnix:analytics", { detail: { name, props } }),
    );
  } catch {
    // Analytics must never break user flows
  }
}
