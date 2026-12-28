import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { getAdminOverview } from "@/lib/admin/queries";

export async function GET() {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  try {
    const overview = await getAdminOverview();
    return adminJson(overview);
  } catch {
    return adminJson(
      { error: "Failed to load admin overview" },
      { status: 500 },
    );
  }
}
