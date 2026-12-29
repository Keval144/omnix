import { headers } from "next/headers";
import { recordAdminAudit } from "@/lib/admin/audit";
import {
  adminJson,
  getImpersonationStateFromSession,
  getSessionImpersonatedBy,
} from "@/lib/admin/auth";
import { auth } from "@/lib/auth";

export async function POST() {
  const reqHeaders = await headers();
  const session = await auth.api.getSession({ headers: reqHeaders });
  if (!session?.user?.id) {
    return adminJson({ error: "Unauthorized" }, { status: 401 });
  }

  const impState = await getImpersonationStateFromSession(
    getSessionImpersonatedBy(
      session.session as { impersonatedBy?: string | null },
    ),
  );
  if (!impState.active || !impState.impersonatedBy) {
    return adminJson(
      { error: "You are not currently impersonating a user." },
      { status: 400 },
    );
  }

  try {
    await auth.api.stopImpersonating({ headers: reqHeaders });
    await recordAdminAudit({
      adminId: impState.impersonatedBy,
      adminEmail: impState.adminEmail ?? impState.impersonatedBy,
      action: "impersonate_stop",
      targetUserId: session.user.id,
      targetEmail: session.user.email ?? null,
    });
    return adminJson({ ok: true });
  } catch {
    return adminJson(
      { error: "Failed to return to admin account" },
      { status: 500 },
    );
  }
}
