import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import {
  getPostHogPersonSummary,
  getPostHogRecordings,
} from "@/lib/admin/posthog";
import { getAdminUserDetail } from "@/lib/admin/queries";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!id || id.length > 128) {
    return adminJson({ error: "Invalid user ID" }, { status: 400 });
  }

  try {
    const [detail, posthog, recordings] = await Promise.all([
      getAdminUserDetail(id),
      getPostHogPersonSummary(id),
      getPostHogRecordings({ distinctId: id, limit: 10 }),
    ]);

    if (!detail) {
      return adminJson({ error: "User not found" }, { status: 404 });
    }

    return adminJson({ ...detail, posthog, recordings });
  } catch {
    return adminJson({ error: "Failed to load user detail" }, { status: 500 });
  }
}
