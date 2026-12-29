import type { NextRequest } from "next/server";
import { adminJson, requireAdminApi } from "@/lib/admin/auth";
import { buildCsv, csvResponse } from "@/lib/admin/csv";
import { getPostHogAnalytics } from "@/lib/admin/posthog";

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi();
  if (!guard.ok) return guard.response;

  const days =
    Number.parseInt(request.nextUrl.searchParams.get("days") ?? "30", 10) || 30;

  const data = await getPostHogAnalytics(days);
  if (!data.configured) {
    return adminJson(
      { error: data.error ?? "PostHog is not configured" },
      { status: 503 },
    );
  }
  if (data.error) {
    return adminJson({ error: data.error }, { status: 502 });
  }

  const rows: unknown[][] = [];
  for (const c of data.countries) {
    rows.push(["country", c.country, c.countryCode ?? "", c.users, "users"]);
  }
  for (const c of data.cities) {
    rows.push(["city", c.city, c.country, c.users, "users"]);
  }
  for (const d of data.devices) {
    rows.push(["device", d.device, "", d.users, "users"]);
  }
  for (const b of data.browsers) {
    rows.push(["browser", b.browser, "", b.users, "users"]);
  }
  for (const o of data.operatingSystems) {
    rows.push(["os", o.os, "", o.users, "users"]);
  }
  for (const p of data.topPages) {
    rows.push(["page", p.path, "", p.views, "views"]);
  }
  for (const r of data.referrers) {
    rows.push(["referrer", r.domain, "", r.users, "users"]);
  }
  for (const f of data.funnel) {
    rows.push(["funnel", f.label, `${f.count} total`, f.users, "users"]);
  }

  const csv = buildCsv(["Section", "Name", "Detail", "Value", "Unit"], rows);
  const stamp = new Date().toISOString().slice(0, 10);
  return csvResponse(csv, `omnix-analytics-${data.days}d-${stamp}.csv`);
}
