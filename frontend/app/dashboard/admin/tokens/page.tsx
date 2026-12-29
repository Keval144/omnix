import {
  Activity,
  AlertTriangle,
  Coins,
  DollarSign,
  Download,
} from "lucide-react";
import Link from "next/link";
import {
  AdminRefreshButton,
  DiscordAlertControls,
} from "@/features/admin/components/admin-action-buttons";
import {
  AdminCard,
  AdminKpiCard,
  AdminPageHeader,
  AdminRangeLinks,
  formatNumber,
  HorizontalBarList,
  SimpleBarChart,
} from "@/features/admin/components/admin-primitives";
import { getDiscordWebhookConfig } from "@/lib/admin/alerts";
import { requireAdminPage } from "@/lib/admin/auth";
import {
  ABUSE_DAILY_TOKEN_THRESHOLD,
  ABUSE_HOURLY_TOKEN_THRESHOLD,
  getCachedAdminTokenAnalytics,
} from "@/lib/admin/queries";

export default async function AdminTokensPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const days = Number.parseInt(sp.days ?? "30", 10) || 30;
  const data = await getCachedAdminTokenAnalytics(days);
  const discord = getDiscordWebhookConfig();
  const flaggedCount = data.topUsers.filter((u) => u.flagged).length;

  return (
    <>
      <AdminPageHeader
        title="Token & Cost Abuse"
        description={`Track total LLM usage across CHAT, SUMMARY, NOTEBOOK, HEAL, and EDA. Spike alerts trigger at ${formatNumber(ABUSE_HOURLY_TOKEN_THRESHOLD)}/hr or ${formatNumber(ABUSE_DAILY_TOKEN_THRESHOLD)}/24h.`}
        actions={
          <>
            <AdminRangeLinks
              basePath="/dashboard/admin/tokens"
              currentDays={data.days}
            />
            <AdminRefreshButton />
            <a
              href={`/api/admin/tokens/export?days=${data.days}`}
              download
              className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium transition hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
          </>
        }
      />

      <DiscordAlertControls
        configured={discord.configured}
        valid={discord.valid}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <AdminKpiCard
          label={`Tokens (${data.days}d)`}
          value={formatNumber(data.totals.tokensInRange)}
          icon={Coins}
          tone="primary"
        />
        <AdminKpiCard
          label="Estimated Cost"
          value={`$${data.totals.estimatedCostUsd.toFixed(2)}`}
          subtext="Blended estimate ($0.35 / 1M tokens)"
          icon={DollarSign}
        />
        <AdminKpiCard
          label="LLM Requests"
          value={formatNumber(data.totals.requestsInRange)}
          subtext={`${data.totals.activeUsersInRange} active users`}
          icon={Activity}
        />
        <AdminKpiCard
          label="Flagged Spikes"
          value={String(flaggedCount)}
          subtext={flaggedCount > 0 ? "Review users below" : "All clear"}
          icon={AlertTriangle}
          tone={flaggedCount > 0 ? "danger" : "default"}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AdminCard
            title={`Daily Token Consumption (${data.days}d)`}
            description="Hover bars for exact totals and request counts"
          >
            <SimpleBarChart
              data={data.dailySeries.map((d) => ({
                label: d.day.slice(5),
                value: d.tokens,
                secondary: `${d.requests} req`,
              }))}
              unit=" tokens"
            />
          </AdminCard>
        </div>

        <AdminCard
          title="Breakdown by Request Type"
          description="Which features consume the most tokens"
        >
          <HorizontalBarList
            items={data.breakdown.map((b) => ({
              label: b.requestType,
              sublabel: `${b.requests} req`,
              value: b.tokens,
            }))}
            emptyText="No token logs in this window"
          />
        </AdminCard>
      </div>

      <AdminCard
        title="Top Token Consumers & Abuse Watchlist"
        description="Sorted by total tokens used in selected period"
      >
        {data.topUsers.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No token usage recorded in this period.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-xs">
              <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="pb-2 pr-3 font-medium">User</th>
                  <th className="pb-2 px-2 text-right font-medium">Last 1h</th>
                  <th className="pb-2 px-2 text-right font-medium">Last 24h</th>
                  <th className="pb-2 px-2 text-right font-medium">
                    {data.days}d Total
                  </th>
                  <th className="pb-2 px-2 text-right font-medium">Requests</th>
                  <th className="pb-2 px-2 font-medium">Alert</th>
                  <th className="pb-2 pl-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.topUsers.map((u) => (
                  <tr
                    key={u.userId}
                    className={u.flagged ? "bg-destructive/5" : undefined}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-medium">{u.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {u.email}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                      {formatNumber(u.tokens1h)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                      {formatNumber(u.tokens24h)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums">
                      {formatNumber(u.tokensInRange)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">
                      {u.requestsInRange}
                    </td>
                    <td className="px-2 py-2.5">
                      {u.banned ? (
                        <span className="rounded border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                          Banned
                        </span>
                      ) : u.flagged ? (
                        <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                          {u.flagReason}
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          Normal
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <Link
                        href={`/dashboard/admin/users/${encodeURIComponent(u.userId)}`}
                        className="rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminCard>
    </>
  );
}
