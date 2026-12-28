import { ArrowLeft, User } from "lucide-react";
import Link from "next/link";
import {
  AdminPageHeader,
  formatDuration,
  formatRelativeDate,
  PostHogSetupNotice,
} from "@/features/admin/components/admin-primitives";
import { ReplayPlayer } from "@/features/admin/components/replay-player";
import { requireAdminPage } from "@/lib/admin/auth";
import { getPostHogRecordingDetail } from "@/lib/admin/posthog";

export default async function AdminReplayDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPage();
  const { id } = await params;
  const detail = await getPostHogRecordingDetail(id);

  if (!detail.configured) {
    return (
      <>
        <AdminPageHeader
          title="Session Replay"
          description="Embedded session replay player"
        />
        <PostHogSetupNotice />
      </>
    );
  }

  const rec = detail.recording;

  return (
    <>
      <div className="space-y-2">
        <Link
          href="/dashboard/admin/replays"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Session Replays
        </Link>

        <AdminPageHeader
          title={rec?.personEmail || rec?.personName || "Session Recording"}
          description={
            rec
              ? `${formatRelativeDate(rec.startTime)} · ${formatDuration(rec.durationSeconds)} · ${rec.clickCount} clicks · ${rec.consoleErrorCount} console errors`
              : `Recording ID: ${id}`
          }
          actions={
            rec?.distinctId ? (
              <Link
                href={`/dashboard/admin/users/${encodeURIComponent(rec.distinctId)}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
              >
                <User className="h-3.5 w-3.5" />
                Inspect User
              </Link>
            ) : undefined
          }
        />
      </div>

      {detail.error && <PostHogSetupNotice error={detail.error} />}
      <ReplayPlayer recordingId={id} />
    </>
  );
}
