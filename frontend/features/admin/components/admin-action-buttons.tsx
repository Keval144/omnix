"use client";

import { Bell, Loader2, RefreshCw, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/shadcn-ui/button";

const ACTION_COOLDOWN_MS = 3_000;

export function AdminRefreshButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const lastRunRef = useRef(0);

  const handleRefresh = async () => {
    const now = Date.now();
    if (busy || now - lastRunRef.current < ACTION_COOLDOWN_MS) {
      return;
    }
    lastRunRef.current = now;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/cache/refresh", { method: "POST" });
      if (!res.ok) {
        toast.error("Failed to refresh cache");
        return;
      }
      router.refresh();
      toast.success("Admin data refreshed");
    } catch {
      toast.error("Network error refreshing cache");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={() => void handleRefresh()}
      className="h-8 cursor-pointer gap-1.5 px-2.5 text-xs"
    >
      <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
      Refresh
    </Button>
  );
}

export function DiscordAlertControls({
  configured,
  valid,
}: {
  configured: boolean;
  valid: boolean;
}) {
  const [busy, setBusy] = useState<"test" | "check_spikes" | null>(null);
  const lastTriggerRef = useRef(0);

  const trigger = async (action: "test" | "check_spikes") => {
    const now = Date.now();
    if (busy || now - lastTriggerRef.current < ACTION_COOLDOWN_MS) {
      return;
    }
    lastTriggerRef.current = now;
    setBusy(action);
    try {
      const res = await fetch("/api/admin/alerts/discord", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        flagged?: number;
        sent?: number;
      };
      if (!res.ok) {
        toast.error(data.error ?? "Discord alert failed");
        return;
      }
      if (action === "test") {
        toast.success("Test alert sent to Discord");
      } else if ((data.sent ?? 0) > 0) {
        toast.success(`Sent Discord alert for ${data.sent} spiked user(s)`);
      } else {
        toast.success("No token spikes above threshold right now");
      }
    } catch {
      toast.error("Network error calling Discord webhook");
    } finally {
      setBusy(null);
    }
  };

  if (!configured) {
    return (
      <div className="rounded-xl border border-dashed bg-muted/20 p-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Bell className="h-4 w-4 text-muted-foreground" />
          Discord Alert Webhook not configured
        </div>
        <p className="mt-1">
          Set server-only{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono">
            DISCORD_ADMIN_WEBHOOK_URL
          </code>{" "}
          in{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono">.env</code> /
          Vercel to receive token spike and moderation alerts in Discord.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
      <div className="flex items-center gap-2.5 text-xs">
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
            valid
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "bg-destructive/10 text-destructive"
          }`}
        >
          <Bell className="h-4 w-4" />
        </span>
        <div>
          <div className="font-semibold">
            {valid
              ? "Discord Webhook Connected"
              : "Invalid Discord Webhook URL"}
          </div>
          <div className="text-muted-foreground">
            {valid
              ? "Automatic alerts on bans, role changes, and on-demand token spike checks."
              : "URL must start with https://discord.com/api/webhooks/"}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!valid || busy !== null}
          onClick={() => void trigger("test")}
          className="h-8 cursor-pointer gap-1.5 text-xs"
        >
          {busy === "test" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          Send Test Alert
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!valid || busy !== null}
          onClick={() => void trigger("check_spikes")}
          className="h-8 cursor-pointer gap-1.5 text-xs"
        >
          {busy === "check_spikes" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Bell className="h-3.5 w-3.5" />
          )}
          Alert Current Spikes
        </Button>
      </div>
    </div>
  );
}
