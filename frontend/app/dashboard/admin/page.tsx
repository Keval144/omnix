import {
  Activity,
  Ban,
  Coins,
  FolderKanban,
  Globe,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { AdminRefreshButton } from "@/features/admin/components/admin-action-buttons";
import {
  AdminCard,
  AdminKpiCard,
  AdminPageHeader,
  formatNumber,
  HorizontalBarList,
  PostHogSetupNotice,
  SimpleBarChart,
} from "@/features/admin/components/admin-primitives";
import { requireAdminPage } from "@/lib/admin/auth";
import { getPostHogAnalytics } from "@/lib/admin/posthog";
import { getCachedAdminOverview } from "@/lib/admin/queries";

export default async function AdminOverviewPage() {
  await requireAdminPage();

  const [overview, posthog] = await Promise.all([
    getCachedAdminOverview(),
    getPostHogAnalytics(7),
  ]);

  const { kpis, dailySeries, topConsumers, requestBreakdown } = overview;

  return (
    <>
      <AdminPageHeader
        title="Admin Overview"
        description="Live PostgreSQL usage, token abuse watchlist, and PostHog audience snapshot."
        actions={
          <>
            <AdminRefreshButton />
            <Link
              href="/dashboard/admin/users"
              className="inline-flex h-8 items-center rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
            >
              Manage Users
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <AdminKpiCard
          label="Total Users"
          value={formatNumber(kpis.totalUsers)}
          subtext={`+${kpis.newUsers24h} today · +${kpis.newUsers7d} (7d)`}
          icon={Users}
          tone="primary"
        />
        <AdminKpiCard
          label="New Signups (7d)"
          value={formatNumber(kpis.newUsers7d)}
          subtext={`${kpis.newUsers24h} in last 24h`}
          icon={UserPlus}
        />
        <AdminKpiCard
          label="Active Users (7d)"
          value={
            posthog.configured && !posthog.error
              ? formatNumber(posthog.kpis.activeUsers)
              : "—"
          }
          subtext={
            posthog.configured
              ? `${formatNumber(posthog.kpis.sessions)} sessions`
              : "PostHog not connected"
          }
          icon={Activity}
        />
        <AdminKpiCard
          label="Tokens (24h)"
          value={formatNumber(kpis.tokens24h)}
          subtext={`${formatNumber(kpis.tokens30d)} (30d)`}
          icon={Coins}
          tone="warning"
        />
        <AdminKpiCard
          label="Est. Cost (30d)"
          value={`$${kpis.estimatedCost30dUsd.toFixed(2)}`}
          subtext={`${formatNumber(kpis.tokensAllTime)} all-time tokens`}
          icon={FolderKanban}
        />
        <AdminKpiCard
          label="Banned Users"
          value={formatNumber(kpis.bannedUsers)}
          subtext={`${kpis.totalProjects} projects · ${kpis.totalNotebooks} nbs`}
          icon={Ban}
          tone={kpis.bannedUsers > 0 ? "danger" : "default"}
        />
      </div>

      {!posthog.configured && <PostHogSetupNotice />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <AdminCard
          title="Daily Signups (14 days)"
          description="Newly registered accounts from PostgreSQL"
        >
          <SimpleBarChart
            data={dailySeries.map((d) => ({
              label: d.day.slice(5),
              value: d.signups,
            }))}
            unit=" signups"
          />
        </AdminCard>

        <AdminCard
          title="Daily Token Usage (14 days)"
          description="Total LLM tokens logged across all users"
        >
          <SimpleBarChart
            data={dailySeries.map((d) => ({
              label: d.day.slice(5),
              value: d.tokens,
            }))}
            unit=" tokens"
          />
        </AdminCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AdminCard
            title="Top Token Consumers"
            description="Monitor heavy usage or potential abuse"
            action={
              <Link
                href="/dashboard/admin/tokens"
                className="text-xs font-medium text-primary hover:underline"
              >
                View full report →
              </Link>
            }
          >
            {topConsumers.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No users yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-xs">
                  <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="pb-2 pr-3 font-medium">User</th>
                      <th className="pb-2 px-2 font-medium">Status</th>
                      <th className="pb-2 px-2 text-right font-medium">24h</th>
                      <th className="pb-2 px-2 text-right font-medium">
                        All-Time
                      </th>
                      <th className="pb-2 pl-2 text-right font-medium">
                        Inspect
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {topConsumers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium">
                            {u.name || "Unnamed"}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {u.email}
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          {u.banned ? (
                            <span className="rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                              Banned
                            </span>
                          ) : (
                            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                          {formatNumber(u.tokens24h)}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                          {formatNumber(u.tokensAllTime)}
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <Link
                            href={`/dashboard/admin/users/${encodeURIComponent(u.id)}`}
                            className="text-primary hover:underline"
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>
        </div>

        <div className="flex flex-col gap-4">
          <AdminCard
            title="Tokens by Feature (30d)"
            description="CHAT, SUMMARY, NOTEBOOK, HEAL, EDA"
          >
            <HorizontalBarList
              items={requestBreakdown.map((r) => ({
                label: r.requestType,
                sublabel: `${r.requests} req`,
                value: r.tokens,
              }))}
              emptyText="No token logs yet"
            />
          </AdminCard>

          <AdminCard
            title="Top Countries (7d)"
            description="PostHog GeoIP breakdown"
            action={
              <Link
                href="/dashboard/admin/analytics"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <Globe className="h-3 w-3" />
                More
              </Link>
            }
          >
            <HorizontalBarList
              items={posthog.countries.slice(0, 5).map((c) => ({
                label: c.country,
                value: c.users,
              }))}
              emptyText={
                posthog.configured
                  ? "No PostHog geo data yet"
                  : "Connect PostHog to see geo data"
              }
            />
          </AdminCard>
        </div>
      </div>
    </>
  );
}
