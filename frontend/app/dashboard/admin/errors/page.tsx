import { AlertTriangle, Download, Play } from "lucide-react";
import Link from "next/link";
import {
  AdminCard,
  AdminPageHeader,
  AdminRangeLinks,
  formatRelativeDate,
  PostHogSetupNotice,
} from "@/features/admin/components/admin-primitives";
import { requireAdminPage } from "@/lib/admin/auth";
import { getPostHogExceptions } from "@/lib/admin/posthog";

export default async function AdminErrorsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const days = Number.parseInt(sp.days ?? "30", 10) || 30;
  const data = await getPostHogExceptions(days);

  return (
    <>
      <AdminPageHeader
        title="Frontend Errors & Exceptions"
        description="Grouped PostHog $exception events with direct links to session replays."
        actions={
          <>
            <AdminRangeLinks
              basePath="/dashboard/admin/errors"
              currentDays={days}
            />
            {data.configured && !data.error && (
              <a
                href={`/api/admin/posthog/errors/export?days=${days}`}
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

      {(!data.configured || data.error) && (
        <PostHogSetupNotice error={data.error} />
      )}

      {data.configured && !data.error && (
        <AdminCard
          title={`Top Exceptions (${data.exceptions.length})`}
          description="Ordered by occurrence count"
        >
          {data.exceptions.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <AlertTriangle className="mx-auto mb-2 h-6 w-6 opacity-40" />
              No exceptions captured in this window.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="pb-2 pr-3 font-medium">Error Message</th>
                    <th className="pb-2 px-2 text-right font-medium">Events</th>
                    <th className="pb-2 px-2 text-right font-medium">Users</th>
                    <th className="pb-2 px-2 font-medium">Last Seen</th>
                    <th className="pb-2 pl-2 text-right font-medium">Replay</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.exceptions.map((ex) => (
                    <tr key={ex.message} className="hover:bg-muted/30">
                      <td className="max-w-lg py-2.5 pr-3 font-mono text-[11px]">
                        {ex.message}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                        {ex.count}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                        {ex.users}
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {formatRelativeDate(ex.lastSeen)}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        {ex.sampleSessionId ? (
                          <Link
                            href={`/dashboard/admin/replays/${encodeURIComponent(ex.sampleSessionId)}`}
                            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted"
                          >
                            <Play className="h-3 w-3 text-primary" />
                            Watch
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}
    </>
  );
}
