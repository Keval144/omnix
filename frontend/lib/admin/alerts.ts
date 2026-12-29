import "server-only";

import {
  ABUSE_DAILY_TOKEN_THRESHOLD,
  ABUSE_HOURLY_TOKEN_THRESHOLD,
  getAdminTokenAnalytics,
} from "@/lib/admin/queries";

const ALLOWED_DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+(?:\?.*)?$/;

const COOLDOWN_MS = 60 * 60 * 1000; // 1 hour per user spike alert
const alertCooldowns = new Map<string, number>();

export function getDiscordWebhookConfig(): {
  configured: boolean;
  valid: boolean;
  url: string;
} {
  const raw = (process.env.DISCORD_ADMIN_WEBHOOK_URL ?? "")
    .trim()
    .replace(/^["']|["']$/g, "");
  if (!raw) {
    return { configured: false, valid: false, url: "" };
  }
  const valid = ALLOWED_DISCORD_WEBHOOK_RE.test(raw);
  return { configured: true, valid, url: valid ? raw : "" };
}

interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export async function sendDiscordEmbed(params: {
  title: string;
  description: string;
  color?: number;
  fields?: DiscordEmbedField[];
}): Promise<{ ok: boolean; error?: string }> {
  const cfg = getDiscordWebhookConfig();
  if (!cfg.configured) {
    return { ok: false, error: "DISCORD_ADMIN_WEBHOOK_URL is not configured." };
  }
  if (!cfg.valid) {
    return {
      ok: false,
      error:
        "DISCORD_ADMIN_WEBHOOK_URL must be a valid https://discord.com/api/webhooks/... URL.",
    };
  }

  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Omnix Admin Alerts",
        embeds: [
          {
            title: params.title.slice(0, 256),
            description: params.description.slice(0, 2000),
            color: params.color ?? 0xf59e0b,
            fields: (params.fields ?? []).slice(0, 10).map((f) => ({
              name: f.name.slice(0, 256),
              value: f.value.slice(0, 1024),
              inline: Boolean(f.inline),
            })),
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, error: `Discord webhook returned (${res.status})` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to reach Discord",
    };
  }
}

export async function notifyModerationDiscord(params: {
  title: string;
  adminEmail: string;
  target: string;
  detail?: string;
  color?: number;
}): Promise<void> {
  const cfg = getDiscordWebhookConfig();
  if (!cfg.configured || !cfg.valid) return;
  await sendDiscordEmbed({
    title: params.title,
    description: params.detail ?? "Admin action performed.",
    color: params.color ?? 0x3b82f6,
    fields: [
      { name: "Admin", value: params.adminEmail, inline: true },
      { name: "Target", value: params.target, inline: true },
    ],
  });
}

export async function checkAndNotifyTokenSpikes(options?: {
  force?: boolean;
}): Promise<{
  ok: boolean;
  checked: number;
  flagged: number;
  sent: number;
  error?: string;
}> {
  const cfg = getDiscordWebhookConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      checked: 0,
      flagged: 0,
      sent: 0,
      error: "DISCORD_ADMIN_WEBHOOK_URL is not configured.",
    };
  }
  if (!cfg.valid) {
    return {
      ok: false,
      checked: 0,
      flagged: 0,
      sent: 0,
      error: "Invalid Discord webhook URL format.",
    };
  }

  const data = await getAdminTokenAnalytics(1);
  const flaggedUsers = data.topUsers.filter((u) => u.flagged);
  const now = Date.now();
  const toNotify = flaggedUsers.filter((u) => {
    if (options?.force) return true;
    const last = alertCooldowns.get(u.userId) ?? 0;
    return now - last > COOLDOWN_MS;
  });

  if (toNotify.length === 0) {
    return {
      ok: true,
      checked: data.topUsers.length,
      flagged: flaggedUsers.length,
      sent: 0,
    };
  }

  const result = await sendDiscordEmbed({
    title: `Token Spike Alert (${toNotify.length} user${toNotify.length === 1 ? "" : "s"})`,
    description: `Users crossed ${ABUSE_HOURLY_TOKEN_THRESHOLD.toLocaleString()}/hr or ${ABUSE_DAILY_TOKEN_THRESHOLD.toLocaleString()}/24h thresholds.`,
    color: 0xef4444,
    fields: toNotify.slice(0, 8).map((u) => ({
      name: `${u.email}${u.banned ? " (BANNED)" : ""}`,
      value: `${u.flagReason ?? "High usage"} · 1h: ${u.tokens1h.toLocaleString()} · 24h: ${u.tokens24h.toLocaleString()}`,
      inline: false,
    })),
  });

  if (!result.ok) {
    return {
      ok: false,
      checked: data.topUsers.length,
      flagged: flaggedUsers.length,
      sent: 0,
      error: result.error,
    };
  }

  for (const u of toNotify) {
    alertCooldowns.set(u.userId, now);
  }
  return {
    ok: true,
    checked: data.topUsers.length,
    flagged: flaggedUsers.length,
    sent: toNotify.length,
  };
}
