"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "rrweb-player/dist/style.css";

export function ReplayPlayer({ recordingId }: { recordingId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "error">(
    "loading",
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    let instance: { destroy?: () => void; $destroy?: () => void } | null = null;

    const load = async () => {
      setStatus("loading");
      setError(null);
      try {
        const res = await fetch(
          `/api/admin/posthog/replays/${encodeURIComponent(recordingId)}/snapshots`,
          { cache: "no-store", signal: controller.signal },
        );
        const data = (await res.json()) as {
          events?: unknown[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            data.error ?? `Failed to load replay (${res.status})`,
          );
        }
        const events = Array.isArray(data.events) ? data.events : [];
        if (cancelled) return;
        if (events.length < 2) {
          setStatus("empty");
          return;
        }

        const { default: RRWebPlayer } = await import("rrweb-player");
        if (cancelled || !containerRef.current) return;

        containerRef.current.innerHTML = "";
        const width = Math.max(
          240,
          Math.min(containerRef.current.clientWidth || 960, 1024),
        );
        const height = Math.round(width * 0.56);

        instance = new RRWebPlayer({
          target: containerRef.current,
          props: {
            events: events as ConstructorParameters<
              typeof RRWebPlayer
            >[0]["props"]["events"],
            width,
            height,
            autoPlay: false,
            showController: true,
            speedOption: [1, 2, 4, 8],
          },
        }) as unknown as { destroy?: () => void; $destroy?: () => void };
        setStatus("ready");
      } catch (err) {
        if (cancelled || (err as { name?: string }).name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "Failed to load replay");
        setStatus("error");
      }
    };

    void load();

    return () => {
      cancelled = true;
      controller.abort();
      try {
        instance?.$destroy?.();
        instance?.destroy?.();
      } catch {
        // Ignore teardown errors
      }
    };
  }, [recordingId]);

  return (
    <div className="rounded-xl border bg-card p-4">
      {status === "loading" && (
        <div className="flex h-80 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
          Loading session recording snapshots…
        </div>
      )}
      {status === "error" && (
        <div className="flex h-64 flex-col items-center justify-center gap-2 text-center text-sm">
          <AlertCircle className="h-6 w-6 text-destructive" />
          <p className="font-medium">Could not play recording</p>
          <p className="max-w-md text-xs text-muted-foreground">{error}</p>
        </div>
      )}
      {status === "empty" && (
        <div className="flex h-64 flex-col items-center justify-center gap-1 text-center text-sm text-muted-foreground">
          <p className="font-medium text-foreground">No replay frames found</p>
          <p className="text-xs">
            This recording may still be processing in PostHog or contains no DOM
            snapshots.
          </p>
        </div>
      )}
      <div
        ref={containerRef}
        className={`mx-auto w-full overflow-x-auto ${status === "ready" ? "block" : "hidden"}`}
      />
    </div>
  );
}
