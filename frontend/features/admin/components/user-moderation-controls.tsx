"use client";

import {
  Ban,
  Loader2,
  LogOut,
  ShieldCheck,
  ShieldOff,
  UserCheck,
} from "lucide-react";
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
import { clearAuthTokenCache } from "@/lib/api";

export function UserModerationControls({
  userId,
  userEmail,
  isBanned,
  targetRole,
  currentAdminId,
  currentAdminIsSuperAdmin = false,
  onSuccess,
}: {
  userId: string;
  userEmail: string;
  isBanned: boolean;
  targetRole?: string | null;
  currentAdminId?: string;
  currentAdminIsSuperAdmin?: boolean;
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [banOpen, setBanOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState<string>("permanent");
  const [busy, setBusy] = useState(false);

  const isSelf = Boolean(currentAdminId && currentAdminId === userId);
  const isTargetSuperAdmin = targetRole === "superadmin";
  const isTargetAdmin = targetRole === "admin";
  const canModerateTarget =
    !isTargetSuperAdmin && (!isTargetAdmin || currentAdminIsSuperAdmin);
  const canImpersonate = !isSelf && !isBanned && canModerateTarget;
  const canChangeRole =
    currentAdminIsSuperAdmin && !isSelf && !isTargetSuperAdmin;
  const nextRole: "admin" | "user" = isTargetAdmin ? "user" : "admin";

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

  const handleRoleConfirm = async () => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}/role`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: nextRole }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Failed to update role");
        return;
      }
      toast.success(
        nextRole === "admin"
          ? `${userEmail} is now an admin`
          : `Removed admin access from ${userEmail}`,
      );
      setRoleOpen(false);
      if (onSuccess) onSuccess();
      router.refresh();
    } catch {
      toast.error("Network error updating role");
    } finally {
      setBusy(false);
    }
  };

  const handleImpersonate = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? "Failed to impersonate user");
        setBusy(false);
        return;
      }
      clearAuthTokenCache();
      toast.success(`Now viewing as ${userEmail}`);
      window.location.assign("/dashboard");
    } catch {
      toast.error("Network error starting impersonation");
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

  if (isTargetSuperAdmin && !isSelf) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
        <ShieldCheck className="h-3.5 w-3.5" />
        Protected Superadmin
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canImpersonate && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void handleImpersonate()}
          className="cursor-pointer gap-1.5"
        >
          <UserCheck className="h-3.5 w-3.5 text-primary" />
          Use as User
        </Button>
      )}

      {canChangeRole && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => setRoleOpen(true)}
          className="cursor-pointer gap-1.5"
        >
          {isTargetAdmin ? (
            <ShieldOff className="h-3.5 w-3.5" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          )}
          {isTargetAdmin ? "Remove Admin" : "Make Admin"}
        </Button>
      )}

      {canModerateTarget && (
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
      )}

      {isBanned
        ? canModerateTarget && (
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
          )
        : !isSelf &&
          !isTargetSuperAdmin && (
            <Button
              variant="destructive"
              size="sm"
              disabled={busy || !canModerateTarget}
              onClick={() => setBanOpen(true)}
              title={
                !canModerateTarget
                  ? "Only a superadmin can ban admin accounts"
                  : undefined
              }
              className="cursor-pointer gap-1.5"
            >
              <Ban className="h-3.5 w-3.5" />
              Ban User
            </Button>
          )}

      <Dialog open={roleOpen} onOpenChange={(o) => !busy && setRoleOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {nextRole === "admin"
                ? `Promote ${userEmail} to Admin?`
                : `Remove admin access from ${userEmail}?`}
            </DialogTitle>
            <DialogDescription>
              {nextRole === "admin"
                ? "Admins can view analytics, token logs, replays, and moderate regular users. Only superadmins can manage other admins."
                : "This user will lose access to the Admin Console immediately."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setRoleOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void handleRoleConfirm()}
              className="gap-1.5"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {nextRole === "admin" ? "Grant Admin" : "Remove Admin"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
