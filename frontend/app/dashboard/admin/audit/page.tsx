import { Download, ScrollText } from "lucide-react";
import Link from "next/link";
import { AdminRefreshButton } from "@/features/admin/components/admin-action-buttons";
import {
  AdminCard,
  AdminPageHeader,
  formatRelativeDate,
} from "@/features/admin/components/admin-primitives";
import { getCachedAdminAuditLogs } from "@/lib/admin/audit";
import { requireAdminPage } from "@/lib/admin/auth";

const ACTION_FILTERS = [
  "all",
  "ban",
  "unban",
  "revoke_sessions",
  "bulk_ban",
  "bulk_unban",
  "bulk_revoke_sessions",
  "role_change",
  "impersonate_start",
  "impersonate_stop",
  "discord_test",
  "discord_spike_check",
];

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; search?: string }>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const action = sp.action ?? "all";
  const search = sp.search ?? "";

  const { logs, migrationNeeded } = await getCachedAdminAuditLogs({
    action,
    search,
    limit: 150,
  });

  return (
    <>
      <AdminPageHeader
        title="Audit Logs"
        description="Persistent trail of bans, unbans, bulk actions, role changes, impersonation, and Discord alerts."
        actions={
          <>
            <AdminRefreshButton />
            {!migrationNeeded && (
              <a
                href={`/api/admin/audit/export?${new URLSearchParams({ action, search }).toString()}`}
                download
                className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            )}
          </>
        }
      />

      {migrationNeeded ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 text-sm">
          <div className="font-semibold">Migration required</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Run Alembic to create the{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono">
              admin_audit_logs
            </code>{" "}
            table:
          </p>
          <pre className="mt-2 overflow-x-auto rounded-lg border bg-background p-3 font-mono text-xs">
            cd backend && source venv/bin/activate && alembic upgrade head
          </pre>
        </div>
      ) : (
        <>
          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border bg-muted/40 p-1 sm:flex-wrap sm:overflow-visible">
            {ACTION_FILTERS.map((af) => {
              const active = af === action;
              return (
                <Link
                  key={af}
                  href={
                    af === "all"
                      ? "/dashboard/admin/audit"
                      : `/dashboard/admin/audit?action=${encodeURIComponent(af)}`
                  }
                  className={`shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {af.replaceAll("_", " ")}
                </Link>
              );
            })}
          </div>

          <AdminCard
            title={`Recent Events (${logs.length})`}
            description="Newest admin actions first"
          >
            {logs.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <ScrollText className="mx-auto mb-2 h-6 w-6 opacity-40" />
                No audit events recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[580px] text-left text-xs">
                  <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="pb-2 pr-3 font-medium">When</th>
                      <th className="pb-2 px-2 font-medium">Admin</th>
                      <th className="pb-2 px-2 font-medium">Action</th>
                      <th className="pb-2 px-2 font-medium">Target</th>
                      <th className="pb-2 pl-2 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {logs.map((l) => (
                      <tr key={l.id} className="hover:bg-muted/30">
                        <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">
                          {formatRelativeDate(l.createdAt)}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-[11px]">
                          {l.adminEmail}
                        </td>
                        <td className="px-2 py-2.5">
                          <span className="rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px]">
                            {l.action}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 font-mono text-[11px] text-muted-foreground">
                          {l.targetEmail || l.targetUserId || "—"}
                        </td>
                        <td className="max-w-xs truncate py-2.5 pl-2 font-mono text-[10px] text-muted-foreground">
                          {l.details ? JSON.stringify(l.details) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </>
      )}
    </>
  );
}
