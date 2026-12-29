import { z } from "zod";
import {
  checkAndNotifyTokenSpikes,
  sendDiscordEmbed,
} from "@/lib/admin/alerts";
import { recordAdminAudit } from "@/lib/admin/audit";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";

const AlertSchema = z.object({
  action: z.enum(["test", "check_spikes"]),
});

export async function POST(request: Request) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return adminJson({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = AlertSchema.safeParse(body);
  if (!parsed.success) {
    return adminJson({ error: "Invalid alert action" }, { status: 400 });
  }

  if (parsed.data.action === "test") {
    const res = await sendDiscordEmbed({
      title: "Omnix Discord Alerts Connected",
      description: `Test alert triggered from the Admin Console by ${guard.admin.email}.`,
      color: 0x10b981,
    });
    if (!res.ok) {
      return adminJson({ error: res.error }, { status: 400 });
    }
    await recordAdminAudit({
      adminId: guard.admin.id,
      adminEmail: guard.admin.email,
      action: "discord_test",
    });
    return adminJson({ ok: true, sent: 1 });
  }

  const res = await checkAndNotifyTokenSpikes({ force: true });
  if (!res.ok) {
    return adminJson({ error: res.error }, { status: 400 });
  }
  await recordAdminAudit({
    adminId: guard.admin.id,
    adminEmail: guard.admin.email,
    action: "discord_spike_check",
    details: { flagged: res.flagged, sent: res.sent },
  });
  return adminJson(res);
}
