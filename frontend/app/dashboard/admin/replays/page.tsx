import { AlertCircle, MousePointerClick, Play, Video } from "lucide-react";
import Link from "next/link";
import {
  AdminCard,
  AdminPageHeader,
  formatDuration,
  formatRelativeDate,
  PostHogSetupNotice,
} from "@/features/admin/components/admin-primitives";
import { requireAdminPage } from "@/lib/admin/auth";
import { getPostHogRecordings } from "@/lib/admin/posthog";

export default async function AdminReplaysPage() {
  await requireAdminPage();
  const data = await getPostHogRecordings({ limit: 30 });

  return (
    <>
      <AdminPageHeader
        title="Session Replays"
        description="Watch recorded PostHog user sessions directly inside Omnix (all form inputs are masked)."
      />

      {(!data.configured || data.error) && (
        <PostHogSetupNotice error={data.error} />
      )}

      {data.configured && !data.error && (
        <AdminCard
          title={`Recent Recordings (${data.recordings.length})`}
          description="Click Watch to open the embedded replay player"
        >
          {data.recordings.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Video className="mx-auto mb-2 h-6 w-6 opacity-50" />
              No session recordings captured yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="pb-2 pr-3 font-medium">User</th>
                    <th className="pb-2 px-2 font-medium">Start URL</th>
                    <th className="pb-2 px-2 text-right font-medium">
                      Duration
                    </th>
                    <th className="pb-2 px-2 text-right font-medium">Clicks</th>
                    <th className="pb-2 px-2 font-medium">Errors</th>
                    <th className="pb-2 px-2 font-medium">Recorded</th>
                    <th className="pb-2 pl-2 text-right font-medium">Player</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.recordings.map((rec) => (
                    <tr key={rec.id} className="hover:bg-muted/30">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">
                          {rec.personName || rec.personEmail || "Anonymous"}
                        </div>
                        <div className="max-w-[180px] truncate font-mono text-[10px] text-muted-foreground">
                          {rec.personEmail || rec.distinctId}
                        </div>
                      </td>
                      <td className="max-w-[240px] truncate px-2 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {rec.startUrl || "/"}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                        {formatDuration(rec.durationSeconds)}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <MousePointerClick className="h-3 w-3 text-muted-foreground" />
                          {rec.clickCount}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        {rec.consoleErrorCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                            <AlertCircle className="h-3 w-3" />
                            {rec.consoleErrorCount}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-muted-foreground">
                        {formatRelativeDate(rec.startTime)}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <Link
                          href={`/dashboard/admin/replays/${encodeURIComponent(rec.id)}`}
                          className="inline-flex items-center gap-1 rounded-md border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted"
                        >
                          <Play className="h-3 w-3 text-primary" />
                          Watch
                        </Link>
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
