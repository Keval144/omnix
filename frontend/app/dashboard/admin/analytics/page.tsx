import { Activity, AlertTriangle, Download, Eye, Users } from "lucide-react";
import {
  AdminCard,
  AdminKpiCard,
  AdminPageHeader,
  AdminRangeLinks,
  formatNumber,
  HorizontalBarList,
  PostHogSetupNotice,
} from "@/features/admin/components/admin-primitives";
import { WorldGeoMapLazy } from "@/features/admin/components/world-geo-map-lazy";
import { requireAdminPage } from "@/lib/admin/auth";
import { getPostHogAnalytics } from "@/lib/admin/posthog";

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const days = Number.parseInt(sp.days ?? "30", 10) || 30;
  const data = await getPostHogAnalytics(days);

  return (
    <>
      <AdminPageHeader
        title="Analytics & Geolocation"
        description="Live PostHog metrics fetched server-side — countries, cities, devices, browsers, referrers, and feature funnel."
        actions={
          <>
            <AdminRangeLinks
              basePath="/dashboard/admin/analytics"
              currentDays={data.days}
            />
            {data.configured && !data.error && (
              <a
                href={`/api/admin/posthog/analytics/export?days=${data.days}`}
                download
                className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            )}
          </>
        }
      />

      {(!data.configured || data.error) && (
        <PostHogSetupNotice error={data.error} />
      )}

      {data.configured && !data.error && (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <AdminKpiCard
              label="Active Users"
              value={formatNumber(data.kpis.activeUsers)}
              icon={Users}
              tone="primary"
            />
            <AdminKpiCard
              label="Sessions"
              value={formatNumber(data.kpis.sessions)}
              icon={Activity}
            />
            <AdminKpiCard
              label="Pageviews"
              value={formatNumber(data.kpis.pageviews)}
              icon={Eye}
            />
            <AdminKpiCard
              label="Exceptions"
              value={formatNumber(data.kpis.exceptions)}
              icon={AlertTriangle}
              tone={data.kpis.exceptions > 0 ? "danger" : "default"}
            />
          </div>

          <AdminCard
            title="Global User Distribution"
            description="Hover or tap any country to see unique visitors"
          >
            <WorldGeoMapLazy countries={data.countries} />
          </AdminCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AdminCard
              title="Top Countries"
              description="Unique visitors by PostHog GeoIP country"
            >
              <HorizontalBarList
                items={data.countries.slice(0, 12).map((c) => ({
                  label: c.country,
                  value: c.users,
                }))}
              />
            </AdminCard>
            <AdminCard
              title="Top Cities"
              description="Unique visitors by GeoIP city"
            >
              <HorizontalBarList
                items={data.cities.map((c) => ({
                  label: c.city,
                  sublabel: c.country,
                  value: c.users,
                }))}
              />
            </AdminCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <AdminCard title="Devices" description="Desktop / Mobile / Tablet">
              <HorizontalBarList
                items={data.devices.map((d) => ({
                  label: d.device,
                  value: d.users,
                }))}
              />
            </AdminCard>
            <AdminCard title="Browsers" description="Unique users per browser">
              <HorizontalBarList
                items={data.browsers.map((b) => ({
                  label: b.browser,
                  value: b.users,
                }))}
              />
            </AdminCard>
            <AdminCard
              title="Operating Systems"
              description="Unique users per OS"
            >
              <HorizontalBarList
                items={data.operatingSystems.map((o) => ({
                  label: o.os,
                  value: o.users,
                }))}
              />
            </AdminCard>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <AdminCard
              title="Product Feature Funnel"
              description="Unique users triggering each Omnix workflow step"
            >
              <HorizontalBarList
                items={data.funnel.map((f) => ({
                  label: f.label,
                  sublabel: `${f.count} total`,
                  value: f.users,
                }))}
              />
            </AdminCard>
            <div className="flex flex-col gap-4">
              <AdminCard title="Top Pages" description="Most viewed routes">
                <HorizontalBarList
                  items={data.topPages.map((p) => ({
                    label: p.path,
                    value: p.views,
                  }))}
                />
              </AdminCard>
              <AdminCard
                title="Top Referrers"
                description="Traffic sources sending visitors"
              >
                <HorizontalBarList
                  items={data.referrers.map((r) => ({
                    label: r.domain,
                    value: r.users,
                  }))}
                />
              </AdminCard>
            </div>
          </div>
        </>
      )}
    </>
  );
}
