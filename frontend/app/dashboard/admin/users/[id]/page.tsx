import {
  ArrowLeft,
  Coins,
  FolderKanban,
  Globe,
  Monitor,
  Video,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/shadcn-ui/avatar";
import {
  AdminCard,
  AdminKpiCard,
  formatDuration,
  formatNumber,
  formatRelativeDate,
  PostHogSetupNotice,
} from "@/features/admin/components/admin-primitives";
import { UserModerationControls } from "@/features/admin/components/user-moderation-controls";
import { requireAdminPage } from "@/lib/admin/auth";
import {
  getPostHogPersonSummary,
  getPostHogRecordings,
} from "@/lib/admin/posthog";
import { getCachedAdminUserDetail } from "@/lib/admin/queries";

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await requireAdminPage();
  const { id } = await params;

  const [detail, posthog, recordingsRes] = await Promise.all([
    getCachedAdminUserDetail(id),
    getPostHogPersonSummary(id),
    getPostHogRecordings({ distinctId: id, limit: 10 }),
  ]);

  if (!detail) {
    notFound();
  }

  const { user, sessions, projects, recentLogs } = detail;

  return (
    <>
      <div className="flex flex-col gap-4">
        <Link
          href="/dashboard/admin/users"
          className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Users
        </Link>

        <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-3.5">
            <Avatar className="h-12 w-12 rounded-xl">
              <AvatarImage src={user.image ?? undefined} />
              <AvatarFallback>
                {(user.name || user.email).charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-semibold">
                  {user.name || "Unnamed"}
                </h1>
                {user.role === "superadmin" && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Superadmin
                  </span>
                )}
                {user.role === "admin" && (
                  <span className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    Admin
                  </span>
                )}
                {user.banned ? (
                  <span className="rounded border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                    Banned
                  </span>
                ) : (
                  <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Active
                  </span>
                )}
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {user.email}
              </p>
              <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                ID: {user.id} · Joined {formatRelativeDate(user.createdAt)} ·
                Auth:{" "}
                {(user.providers.length > 0 ? user.providers : ["email"]).join(
                  ", ",
                )}
              </p>
              {user.banned && user.banReason && (
                <p className="mt-1 text-xs text-destructive">
                  Ban reason: {user.banReason}
                  {user.banExpires
                    ? ` (expires ${new Date(user.banExpires).toLocaleString()})`
                    : " (permanent)"}
                </p>
              )}
            </div>
          </div>

          <UserModerationControls
            userId={user.id}
            userEmail={user.email}
            isBanned={user.banned}
            targetRole={user.role}
            currentAdminId={admin.id}
            currentAdminIsSuperAdmin={admin.isSuperAdmin}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <AdminKpiCard
          label="Tokens (24h)"
          value={formatNumber(user.tokens24h)}
          subtext={`${formatNumber(user.tokens7d)} last 7d`}
          icon={Coins}
          tone="warning"
        />
        <AdminKpiCard
          label="Tokens (All-Time)"
          value={formatNumber(user.tokensAllTime)}
          icon={Coins}
          tone="primary"
        />
        <AdminKpiCard
          label="Workspaces"
          value={String(user.projectsCount)}
          subtext={`${user.datasetsCount} datasets · ${user.notebooksCount} notebooks`}
          icon={FolderKanban}
        />
        <AdminKpiCard
          label="Location (PostHog)"
          value={
            posthog.country
              ? `${posthog.city ? `${posthog.city}, ` : ""}${posthog.country}`
              : "—"
          }
          subtext={
            posthog.browser || posthog.os
              ? `${posthog.browser ?? ""} ${posthog.os ?? ""}`.trim()
              : posthog.configured
                ? "No geo events yet"
                : "PostHog not connected"
          }
          icon={Globe}
        />
      </div>

      {!posthog.configured && <PostHogSetupNotice />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <AdminCard
          title="Projects"
          description="Per-workspace token consumption"
        >
          {projects.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No projects created yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="pb-2 font-medium">Project</th>
                    <th className="pb-2 text-right font-medium">Notebooks</th>
                    <th className="pb-2 text-right font-medium">Tokens</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {projects.map((p) => (
                    <tr key={p.projectId}>
                      <td className="py-2 pr-2">
                        <div className="font-medium">
                          {p.name || p.projectSlug}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {p.datasetFileName || "No dataset"}
                        </div>
                      </td>
                      <td className="py-2 text-right font-mono">
                        {p.notebooksCount}
                      </td>
                      <td className="py-2 text-right font-mono">
                        {formatNumber(p.tokensUsed)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>

        <AdminCard
          title="Recent Sessions"
          description="IP address & device from Better Auth"
        >
          {sessions.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No active sessions.
            </p>
          ) : (
            <div className="space-y-2.5">
              {sessions.slice(0, 8).map((s) => (
                <div
                  key={s.id}
                  className="flex items-start justify-between gap-3 rounded-lg border bg-muted/20 p-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
                      {s.ipAddress || "Unknown IP"}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {s.userAgent || "Unknown user agent"}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {formatRelativeDate(s.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <AdminCard
          title="User Session Replays"
          description="Watch recorded sessions inside Omnix"
        >
          {recordingsRes.recordings.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {posthog.configured
                ? "No recordings captured for this user yet."
                : "Connect PostHog to view session replays."}
            </p>
          ) : (
            <div className="space-y-2">
              {recordingsRes.recordings.map((rec) => (
                <Link
                  key={rec.id}
                  href={`/dashboard/admin/replays/${encodeURIComponent(rec.id)}`}
                  className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs transition hover:bg-muted/40"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Video className="h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">
                        {rec.startUrl || "Session Recording"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatRelativeDate(rec.startTime)} ·{" "}
                        {formatDuration(rec.durationSeconds)} · {rec.clickCount}{" "}
                        clicks
                      </div>
                    </div>
                  </div>
                  {rec.consoleErrorCount > 0 && (
                    <span className="shrink-0 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                      {rec.consoleErrorCount} err
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}
        </AdminCard>

        <AdminCard
          title="Recent Token Usage Logs"
          description="Latest 40 logged LLM requests"
        >
          {recentLogs.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No token logs recorded for this user.
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="pb-2 font-medium">Type</th>
                    <th className="pb-2 text-right font-medium">Tokens</th>
                    <th className="pb-2 text-right font-medium">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {recentLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-1.5">
                        <span className="rounded border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px]">
                          {l.requestType}
                        </span>
                      </td>
                      <td className="py-1.5 text-right font-mono">
                        {formatNumber(l.tokensUsed)}
                      </td>
                      <td className="py-1.5 text-right text-muted-foreground">
                        {formatRelativeDate(l.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      </div>
    </>
  );
}
