import { revalidateTag } from "next/cache";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { invalidateAdminRedisCache } from "@/lib/admin/redis-cache";

export async function POST() {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const cleared = await invalidateAdminRedisCache();
  revalidateTag("admin-overview", { expire: 0 });
  revalidateTag("admin-users", { expire: 0 });
  revalidateTag("admin-tokens", { expire: 0 });
  revalidateTag("admin-audit", { expire: 0 });

  return adminJson({
    ok: true,
    ...cleared,
    refreshedAt: new Date().toISOString(),
  });
}
