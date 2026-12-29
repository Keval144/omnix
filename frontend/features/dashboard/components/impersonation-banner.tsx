"use client";

import { Loader2, ShieldCheck, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/shadcn-ui/button";
import { clearAuthTokenCache } from "@/lib/api";

export function ImpersonationBanner({
  targetEmail,
  adminEmail,
}: {
  targetEmail: string;
  adminEmail: string | null;
}) {
  const [stopping, setStopping] = useState(false);

  const handleStop = async () => {
    setStopping(true);
    try {
      const res = await fetch("/api/admin/impersonate/stop", {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Failed to return to admin account");
        setStopping(false);
        return;
      }
      clearAuthTokenCache();
      toast.success("Returned to admin account");
      window.location.assign("/dashboard/admin/users");
    } catch {
      toast.error("Network error returning to admin account");
      setStopping(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span className="truncate">
          Viewing as <strong className="font-semibold">{targetEmail}</strong>
          {adminEmail ? ` (admin: ${adminEmail})` : ""}
        </span>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={stopping}
        onClick={() => void handleStop()}
        className="h-7 cursor-pointer gap-1.5 border-amber-500/40 bg-background/90 px-2.5 text-[11px] font-medium hover:bg-background"
      >
        {stopping ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <Undo2 className="h-3 w-3" />
        )}
        Return to Admin
      </Button>
    </div>
  );
}
