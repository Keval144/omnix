import { AdminRefreshButton } from "@/features/admin/components/admin-action-buttons";
import { AdminPageHeader } from "@/features/admin/components/admin-primitives";
import { AuditLogsClient } from "@/features/admin/components/audit-logs-client";
import { getCachedAdminAuditLogs } from "@/lib/admin/audit";
import { requireAdminPage } from "@/lib/admin/auth";

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    search?: string;
    from?: string;
    to?: string;
  }>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const action = sp.action ?? "all";
  const search = sp.search ?? "";
  const from = sp.from ?? "";
  const to = sp.to ?? "";

  const { logs, migrationNeeded } = await getCachedAdminAuditLogs({
    action,
    search,
    from,
    to,
    limit: 150,
  });

  return (
    <>
      <AdminPageHeader
        title="Audit Logs"
        description="Persistent trail of bans, unbans, bulk actions, role changes, impersonation, and Discord alerts."
        actions={<AdminRefreshButton />}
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
        <AuditLogsClient
          initialLogs={logs}
          initialAction={action}
          initialSearch={search}
          initialFrom={from}
          initialTo={to}
        />
      )}
    </>
  );
}
