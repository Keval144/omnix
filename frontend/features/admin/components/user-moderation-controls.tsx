"use client";

import { Ban, Loader2, LogOut, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/shadcn-ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shadcn-ui/dialog";
import { Input } from "@/components/shadcn-ui/input";

export function UserModerationControls({
  userId,
  userEmail,
  isBanned,
  isTargetAdmin,
  onSuccess,
}: {
  userId: string;
  userEmail: string;
  isBanned: boolean;
  isTargetAdmin?: boolean;
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [banOpen, setBanOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState<string>("permanent");
  const [busy, setBusy] = useState(false);

  const callModeration = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}/moderation`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Moderation action failed");
        return;
      }
      if (payload.action === "ban") {
        toast.success(`Banned ${userEmail}`);
        setBanOpen(false);
        setReason("");
      } else if (payload.action === "unban") {
        toast.success(`Unbanned ${userEmail}`);
      } else {
        toast.success(`Revoked all active sessions for ${userEmail}`);
      }
      if (onSuccess) onSuccess();
      router.refresh();
    } catch {
      toast.error("Network error performing moderation action");
    } finally {
      setBusy(false);
    }
  };

  const handleBanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const expiresInHours =
      duration === "24h"
        ? 24
        : duration === "7d"
          ? 24 * 7
          : duration === "30d"
            ? 24 * 30
            : null;
    void callModeration({
      action: "ban",
      reason: reason.trim() || undefined,
      expiresInHours,
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void callModeration({ action: "revoke_sessions" })}
        className="cursor-pointer gap-1.5"
      >
        <LogOut className="h-3.5 w-3.5" />
        Revoke Sessions
      </Button>

      {isBanned ? (
        <Button
          size="sm"
          disabled={busy}
          onClick={() => void callModeration({ action: "unban" })}
          className="cursor-pointer gap-1.5"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5" />
          )}
          Unban User
        </Button>
      ) : (
        <Button
          variant="destructive"
          size="sm"
          disabled={busy || isTargetAdmin}
          onClick={() => setBanOpen(true)}
          title={
            isTargetAdmin ? "Admin accounts cannot be banned here" : undefined
          }
          className="cursor-pointer gap-1.5"
        >
          <Ban className="h-3.5 w-3.5" />
          Ban User
        </Button>
      )}

      <Dialog open={banOpen} onOpenChange={(o) => !busy && setBanOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleBanSubmit}>
            <DialogHeader>
              <DialogTitle>Ban {userEmail}?</DialogTitle>
              <DialogDescription>
                This revokes all active sessions immediately and blocks access
                to both the dashboard and FastAPI backend.
              </DialogDescription>
            </DialogHeader>
            <div className="my-4 space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="ban-reason"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Reason (optional)
                </label>
                <Input
                  id="ban-reason"
                  placeholder="e.g. Excessive automated token abuse"
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="ban-duration"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Duration
                </label>
                <select
                  id="ban-duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="24h">24 hours</option>
                  <option value="7d">7 days</option>
                  <option value="30d">30 days</option>
                  <option value="permanent">Permanent</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setBanOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={busy}
                className="gap-1.5"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm Ban
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
