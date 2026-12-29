import { AlertCircle, type LucideIcon } from "lucide-react";
import Link from "next/link";

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  }
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const min = Math.floor(diffMs / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString();
}

export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          {title}
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          {description}
        </p>
      </div>
      {actions && (
        <div className="flex max-w-full flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </div>
  );
}

export function AdminKpiCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: string;
  subtext?: string;
  icon: LucideIcon;
  tone?: "default" | "primary" | "warning" | "danger";
}) {
  const iconTone =
    tone === "primary"
      ? "bg-primary/10 text-primary"
      : tone === "warning"
        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : tone === "danger"
          ? "bg-destructive/10 text-destructive"
          : "bg-muted text-muted-foreground";

  return (
    <div className="min-w-0 rounded-2xl border border-border/80 bg-card p-3.5 transition-colors hover:border-primary/35 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-[11px] font-medium text-muted-foreground sm:text-xs">
          {label}
        </span>
        <span
          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 ${iconTone}`}
        >
          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </span>
      </div>
      <div className="mt-2 truncate font-mono text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
        {value}
      </div>
      {subtext && (
        <p className="mt-1 truncate text-[11px] text-muted-foreground sm:text-xs">
          {subtext}
        </p>
      )}
    </div>
  );
}

export function AdminCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 px-3.5 py-2.5 sm:px-4 sm:py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>
        {action}
      </div>
      <div className="min-w-0 p-3.5 sm:p-4">{children}</div>
    </div>
  );
}

export function AdminRangeLinks({
  basePath,
  currentDays,
}: {
  basePath: string;
  currentDays: number;
}) {
  const ranges = [
    { days: 1, label: "24h" },
    { days: 7, label: "7d" },
    { days: 30, label: "30d" },
    { days: 90, label: "90d" },
  ];
  return (
    <div className="inline-flex max-w-full items-center overflow-x-auto rounded-full border border-border/80 bg-card p-0.5">
      {ranges.map((r) => {
        const active = r.days === currentDays;
        return (
          <Link
            key={r.days}
            href={`${basePath}?days=${r.days}`}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {r.label}
          </Link>
        );
      })}
    </div>
  );
}

export function HorizontalBarList({
  items,
  emptyText = "No data yet",
  valueSuffix = "",
}: {
  items: Array<{ label: string; sublabel?: string; value: number }>;
  emptyText?: string;
  valueSuffix?: string;
}) {
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-muted-foreground">
        {emptyText}
      </p>
    );
  }
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(2, Math.round((item.value / max) * 100));
        return (
          <div
            key={`${item.label}-${item.sublabel ?? ""}`}
            className="space-y-1"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium">
                {item.label}
                {item.sublabel ? (
                  <span className="ml-1.5 font-normal text-muted-foreground">
                    {item.sublabel}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                {formatNumber(item.value)}
                {valueSuffix}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary/80 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SimpleBarChart({
  data,
  unit = "",
}: {
  data: Array<{ label: string; value: number; secondary?: string }>;
  unit?: string;
}) {
  if (data.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-muted-foreground">
        No activity recorded in this window.
      </p>
    );
  }
  const max = Math.max(1, ...data.map((d) => d.value));
  const gapClass =
    data.length > 45
      ? "gap-[1px]"
      : data.length > 20
        ? "gap-0.5 sm:gap-1"
        : "gap-1 sm:gap-1.5";

  return (
    <div className="min-w-0 space-y-2">
      <div className={`flex h-36 min-w-0 items-end pt-2 ${gapClass}`}>
        {data.map((d) => {
          const h = d.value > 0 ? Math.max(4, (d.value / max) * 100) : 1.5;
          return (
            <div
              key={d.label}
              title={`${d.label}: ${d.value.toLocaleString()}${unit}${d.secondary ? ` · ${d.secondary}` : ""}`}
              className="group flex h-full min-w-[2px] flex-1 flex-col items-center justify-end"
            >
              <div
                className={`w-full rounded-t transition-all ${
                  d.value > 0
                    ? "bg-primary/75 group-hover:bg-primary"
                    : "bg-muted"
                }`}
                style={{ height: `${h}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
        <span>{data[0]?.label}</span>
        <span>{data[Math.floor(data.length / 2)]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function PostHogSetupNotice({ error }: { error?: string }) {
  const isAuthError = Boolean(
    error &&
      (error.includes("401") ||
        error.includes("403") ||
        error.includes("phc_") ||
        error.includes("Unauthorized")),
  );

  return (
    <div className="min-w-0 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0 flex-1 space-y-2 text-sm">
          <h3 className="font-semibold">
            {error
              ? "PostHog query error"
              : "Connect PostHog to view live analytics & session replays"}
          </h3>
          {error ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{error}</p>
              {isAuthError && (
                <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                  <li>
                    Use a <strong>Personal API Key</strong> starting with{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      phx_
                    </code>{" "}
                    (never the public{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      phc_
                    </code>{" "}
                    project key).
                  </li>
                  <li>
                    Enable scopes:{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      query:read
                    </code>
                    ,{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      session_recording:read
                    </code>
                    ,{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      person:read
                    </code>
                    .
                  </li>
                  <li>
                    Confirm{" "}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      POSTHOG_API_HOST
                    </code>{" "}
                    matches your project region (
                    <code className="rounded bg-muted px-1 py-0.5 font-mono">
                      https://us.posthog.com
                    </code>{" "}
                    for US).
                  </li>
                  <li>
                    After updating environment variables on Vercel, trigger a{" "}
                    <strong>Redeploy</strong>.
                  </li>
                </ul>
              )}
            </div>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Add these <strong>server-only</strong> environment variables in{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">
                  frontend/.env
                </code>{" "}
                (do <strong>not</strong> prefix with{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">
                  NEXT_PUBLIC_
                </code>
                ), then restart the Next.js server:
              </p>
              <pre className="overflow-x-auto rounded-lg border bg-background p-3 font-mono text-xs">
                {`POSTHOG_PERSONAL_API_KEY="phx_your_read_only_key"
POSTHOG_PROJECT_ID="your_numeric_project_id"
POSTHOG_API_HOST="https://us.posthog.com"`}
              </pre>
              <p className="text-xs text-muted-foreground">
                Recommended read-only scopes:{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">
                  query:read
                </code>
                ,{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">
                  session_recording:read
                </code>
                ,{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">
                  person:read
                </code>
                .
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
