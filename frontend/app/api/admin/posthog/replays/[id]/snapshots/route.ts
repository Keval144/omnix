import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { getPostHogRecordingSnapshots } from "@/lib/admin/posthog";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const data = await getPostHogRecordingSnapshots(id);
  if (!data.configured) {
    return adminJson(
      { error: "PostHog not configured", events: [] },
      { status: 503 },
    );
  }
  if (data.error) {
    return adminJson({ error: data.error, events: [] }, { status: 400 });
  }
  return adminJson({ events: data.events });
}
