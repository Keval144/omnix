import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { invalidateAdminRedisCache } from "@/lib/admin/redis-cache";

export async function POST() {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const cleared = await invalidateAdminRedisCache();

  return adminJson({
    ok: true,
    ...cleared,
    refreshedAt: new Date().toISOString(),
  });
}
