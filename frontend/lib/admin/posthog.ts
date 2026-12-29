import "server-only";

const CACHE_TTL_MS = 120_000;
const MAX_CACHE_ENTRIES = 64;
const RECORDING_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown[][]>>();

function stripQuotes(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

export function getPostHogAdminConfig() {
  const apiKey = stripQuotes(process.env.POSTHOG_PERSONAL_API_KEY);
  const projectId = stripQuotes(process.env.POSTHOG_PROJECT_ID);
  const rawHost =
    stripQuotes(process.env.POSTHOG_API_HOST) ||
    stripQuotes(process.env.NEXT_PUBLIC_POSTHOG_HOST) ||
    "https://us.posthog.com";
  // Map ingestion / legacy hosts to PostHog API hosts automatically.
  const host = rawHost
    .replace(/\/$/, "")
    .replace("://us.i.posthog.com", "://us.posthog.com")
    .replace("://eu.i.posthog.com", "://eu.posthog.com")
    .replace("://app.posthog.com", "://us.posthog.com");

  let configError: string | undefined;
  if (apiKey.startsWith("phc_")) {
    configError =
      "POSTHOG_PERSONAL_API_KEY is set to a public ingestion key (phc_...), not a personal API key (phx_...). Create a personal API key in PostHog Settings -> Personal API keys with query:read, session_recording:read, and person:read scopes.";
  } else if (apiKey && !projectId) {
    configError =
      "POSTHOG_PROJECT_ID is missing. Set it to your numeric PostHog Project ID (Settings -> Project).";
  } else if (projectId && !/^\d+$/.test(projectId)) {
    configError =
      "POSTHOG_PROJECT_ID must be numeric only (found non-digit characters). Check Settings -> Project in PostHog.";
  }

  return {
    configured: Boolean(
      apiKey && !apiKey.startsWith("phc_") && /^\d+$/.test(projectId),
    ),
    configError,
    apiKey,
    projectId,
    host,
  };
}

async function parsePostHogError(
  res: Response,
  label: string,
): Promise<string> {
  let detail = "";
  try {
    const body = (await res.json()) as {
      detail?: unknown;
      code?: unknown;
      type?: unknown;
    };
    if (typeof body.detail === "string" && body.detail.trim()) {
      detail = body.detail.trim().slice(0, 180);
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  const suffix = detail ? `: ${detail}` : "";
  if (res.status === 401) {
    return `${label} failed (401 Unauthorized)${suffix}. Verify POSTHOG_PERSONAL_API_KEY is an active phx_ personal API key for this region/project with query:read, session_recording:read, and person:read scopes.`;
  }
  if (res.status === 403) {
    return `${label} failed (403 Forbidden)${suffix}. Check that your personal API key has access to this project and the required read scopes.`;
  }
  return `${label} failed (${res.status})${suffix}`;
}

function escapeHogQLString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function runHogQL(
  query: string,
  cacheKey?: string,
): Promise<unknown[][]> {
  const cfg = getPostHogAdminConfig();
  if (!cfg.configured) {
    throw new Error(
      cfg.configError ?? "PostHog admin credentials are not configured",
    );
  }
  if (cacheKey) {
    const hit = getCached<unknown[][]>(cacheKey);
    if (hit) return hit;
    const pending = inFlight.get(cacheKey);
    if (pending) return pending;
  }

  const exec = (async () => {
    const res = await fetch(
      `${cfg.host}/api/projects/${cfg.projectId}/query/`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query: {
            kind: "HogQLQuery",
            query,
          },
        }),
        cache: "no-store",
      },
    );

    if (!res.ok) {
      throw new Error(await parsePostHogError(res, "PostHog query"));
    }

    const data = (await res.json()) as { results?: unknown[][] };
    const rows = Array.isArray(data.results) ? data.results : [];
    if (cacheKey) {
      setCached(cacheKey, rows);
    }
    return rows;
  })();

  if (cacheKey) {
    inFlight.set(cacheKey, exec);
  }
  try {
    return await exec;
  } finally {
    if (cacheKey) {
      inFlight.delete(cacheKey);
    }
  }
}

export interface PostHogAnalyticsResult {
  configured: boolean;
  error?: string;
  days: number;
  kpis: {
    activeUsers: number;
    pageviews: number;
    sessions: number;
    exceptions: number;
  };
  countries: Array<{ country: string; countryCode?: string; users: number }>;
  cities: Array<{ city: string; country: string; users: number }>;
  devices: Array<{ device: string; users: number }>;
  browsers: Array<{ browser: string; users: number }>;
  operatingSystems: Array<{ os: string; users: number }>;
  topPages: Array<{ path: string; views: number }>;
  referrers: Array<{ domain: string; users: number }>;
  funnel: Array<{ event: string; label: string; users: number; count: number }>;
}

const FUNNEL_EVENTS: Array<{ event: string; label: string }> = [
  { event: "project_created", label: "Project Created" },
  { event: "dataset_uploaded", label: "Dataset Uploaded" },
  { event: "sample_dataset_loaded", label: "Sample Loaded" },
  { event: "chat_message_sent", label: "Chat Message" },
  { event: "notebook_generated", label: "Notebook Generated" },
  { event: "notebook_run_pyodide", label: "Run in Browser" },
  { event: "notebook_downloaded", label: "Notebook Downloaded" },
  { event: "eda_report_exported", label: "EDA Exported" },
];

export async function getPostHogAnalytics(
  daysInput = 30,
): Promise<PostHogAnalyticsResult> {
  const days = [1, 7, 30, 90].includes(daysInput) ? daysInput : 30;
  const cfg = getPostHogAdminConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      error: cfg.configError,
      days,
      kpis: { activeUsers: 0, pageviews: 0, sessions: 0, exceptions: 0 },
      countries: [],
      cities: [],
      devices: [],
      browsers: [],
      operatingSystems: [],
      topPages: [],
      referrers: [],
      funnel: [],
    };
  }

  try {
    const windowSql = `timestamp >= now() - INTERVAL ${days} DAY`;
    const eventList = FUNNEL_EVENTS.map((f) => `'${f.event}'`).join(", ");

    const [
      kpiRows,
      countryRows,
      cityRows,
      deviceRows,
      browserRows,
      osRows,
      pageRows,
      refRows,
      funnelRows,
    ] = await Promise.all([
      runHogQL(
        `SELECT
          count(DISTINCT distinct_id) AS active_users,
          countIf(event = '$pageview') AS pageviews,
          count(DISTINCT properties.$session_id) AS sessions,
          countIf(event = '$exception') AS exceptions
        FROM events
        WHERE ${windowSql}`,
        `ph:kpi:${days}`,
      ),
      runHogQL(
        `SELECT
          coalesce(nullIf(properties.$geoip_country_name, ''), 'Unknown') AS country,
          coalesce(nullIf(properties.$geoip_country_code, ''), '') AS country_code,
          count(DISTINCT distinct_id) AS users
        FROM events
        WHERE ${windowSql}
        GROUP BY country, country_code
        ORDER BY users DESC
        LIMIT 100`,
        `ph:countries:${days}`,
      ),
      runHogQL(
        `SELECT coalesce(nullIf(properties.$geoip_city_name, ''), 'Unknown') AS city, coalesce(nullIf(properties.$geoip_country_name, ''), 'Unknown') AS country, count(DISTINCT distinct_id) AS users
        FROM events
        WHERE ${windowSql} AND properties.$geoip_city_name IS NOT NULL AND properties.$geoip_city_name != ''
        GROUP BY city, country
        ORDER BY users DESC
        LIMIT 10`,
        `ph:cities:${days}`,
      ),
      runHogQL(
        `SELECT coalesce(nullIf(properties.$device_type, ''), 'Unknown') AS device, count(DISTINCT distinct_id) AS users
        FROM events
        WHERE ${windowSql}
        GROUP BY device
        ORDER BY users DESC
        LIMIT 6`,
        `ph:devices:${days}`,
      ),
      runHogQL(
        `SELECT coalesce(nullIf(properties.$browser, ''), 'Unknown') AS browser, count(DISTINCT distinct_id) AS users
        FROM events
        WHERE ${windowSql}
        GROUP BY browser
        ORDER BY users DESC
        LIMIT 8`,
        `ph:browsers:${days}`,
      ),
      runHogQL(
        `SELECT coalesce(nullIf(properties.$os, ''), 'Unknown') AS os, count(DISTINCT distinct_id) AS users
        FROM events
        WHERE ${windowSql}
        GROUP BY os
        ORDER BY users DESC
        LIMIT 8`,
        `ph:os:${days}`,
      ),
      runHogQL(
        `SELECT coalesce(nullIf(properties.$pathname, ''), '/') AS path, count() AS views
        FROM events
        WHERE ${windowSql} AND event = '$pageview'
        GROUP BY path
        ORDER BY views DESC
        LIMIT 10`,
        `ph:pages:${days}`,
      ),
      runHogQL(
        `SELECT coalesce(nullIf(properties.$referring_domain, ''), 'Direct') AS domain, count(DISTINCT distinct_id) AS users
        FROM events
        WHERE ${windowSql} AND event = '$pageview'
        GROUP BY domain
        ORDER BY users DESC
        LIMIT 10`,
        `ph:ref:${days}`,
      ),
      runHogQL(
        `SELECT event, count(DISTINCT distinct_id) AS users, count() AS cnt
        FROM events
        WHERE ${windowSql} AND event IN (${eventList})
        GROUP BY event`,
        `ph:funnel:${days}`,
      ),
    ]);

    const k = kpiRows[0] ?? [0, 0, 0, 0];
    const funnelMap = new Map<string, { users: number; count: number }>();
    for (const row of funnelRows) {
      funnelMap.set(String(row[0]), {
        users: Number(row[1] ?? 0),
        count: Number(row[2] ?? 0),
      });
    }

    return {
      configured: true,
      days,
      kpis: {
        activeUsers: Number(k[0] ?? 0),
        pageviews: Number(k[1] ?? 0),
        sessions: Number(k[2] ?? 0),
        exceptions: Number(k[3] ?? 0),
      },
      countries: countryRows.map((r) => ({
        country: String(r[0]),
        countryCode:
          typeof r[1] === "string" && r[1].trim()
            ? r[1].trim().toUpperCase()
            : undefined,
        users: Number(r[2] ?? 0),
      })),
      cities: cityRows.map((r) => ({
        city: String(r[0]),
        country: String(r[1]),
        users: Number(r[2] ?? 0),
      })),
      devices: deviceRows.map((r) => ({
        device: String(r[0]),
        users: Number(r[1] ?? 0),
      })),
      browsers: browserRows.map((r) => ({
        browser: String(r[0]),
        users: Number(r[1] ?? 0),
      })),
      operatingSystems: osRows.map((r) => ({
        os: String(r[0]),
        users: Number(r[1] ?? 0),
      })),
      topPages: pageRows.map((r) => ({
        path: String(r[0]),
        views: Number(r[1] ?? 0),
      })),
      referrers: refRows.map((r) => ({
        domain: String(r[0]),
        users: Number(r[1] ?? 0),
      })),
      funnel: FUNNEL_EVENTS.map((f) => ({
        event: f.event,
        label: f.label,
        users: funnelMap.get(f.event)?.users ?? 0,
        count: funnelMap.get(f.event)?.count ?? 0,
      })),
    };
  } catch (err) {
    return {
      configured: true,
      error:
        err instanceof Error ? err.message : "Failed to load PostHog analytics",
      days,
      kpis: { activeUsers: 0, pageviews: 0, sessions: 0, exceptions: 0 },
      countries: [],
      cities: [],
      devices: [],
      browsers: [],
      operatingSystems: [],
      topPages: [],
      referrers: [],
      funnel: [],
    };
  }
}

export interface PostHogExceptionItem {
  message: string;
  count: number;
  users: number;
  lastSeen: string;
  sampleSessionId: string | null;
}

export async function getPostHogExceptions(daysInput = 30): Promise<{
  configured: boolean;
  error?: string;
  exceptions: PostHogExceptionItem[];
}> {
  const days = [1, 7, 30, 90].includes(daysInput) ? daysInput : 30;
  const cfg = getPostHogAdminConfig();
  if (!cfg.configured) {
    return { configured: false, error: cfg.configError, exceptions: [] };
  }

  try {
    const rows = await runHogQL(
      `SELECT
        coalesce(
          nullIf(properties.$exception_message, ''),
          nullIf(properties.$exception_type, ''),
          'Unhandled Exception'
        ) AS message,
        count() AS cnt,
        count(DISTINCT distinct_id) AS users,
        max(timestamp) AS last_seen,
        any(properties.$session_id) AS sample_session_id
      FROM events
      WHERE event = '$exception' AND timestamp >= now() - INTERVAL ${days} DAY
      GROUP BY message
      ORDER BY cnt DESC
      LIMIT 40`,
      `ph:exceptions:${days}`,
    );

    return {
      configured: true,
      exceptions: rows.map((r) => ({
        message: String(r[0] ?? "Unhandled Exception"),
        count: Number(r[1] ?? 0),
        users: Number(r[2] ?? 0),
        lastSeen: String(r[3] ?? ""),
        sampleSessionId:
          typeof r[4] === "string" && r[4].length > 0 ? r[4] : null,
      })),
    };
  } catch (err) {
    return {
      configured: true,
      error: err instanceof Error ? err.message : "Failed to load exceptions",
      exceptions: [],
    };
  }
}

export interface PostHogPersonSummary {
  configured: boolean;
  country: string | null;
  city: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
  totalEvents: number;
  lastSeen: string | null;
  recentEvents: Array<{
    event: string;
    path: string | null;
    timestamp: string;
  }>;
}

export async function getPostHogPersonSummary(
  userId: string,
): Promise<PostHogPersonSummary> {
  const cfg = getPostHogAdminConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      country: null,
      city: null,
      browser: null,
      os: null,
      device: null,
      totalEvents: 0,
      lastSeen: null,
      recentEvents: [],
    };
  }

  const safeId = escapeHogQLString(userId);
  try {
    const [summaryRows, eventRows] = await Promise.all([
      runHogQL(
        `SELECT
          anyLast(properties.$geoip_country_name),
          anyLast(properties.$geoip_city_name),
          anyLast(properties.$browser),
          anyLast(properties.$os),
          anyLast(properties.$device_type),
          count(),
          max(timestamp)
        FROM events
        WHERE distinct_id = '${safeId}'`,
        `ph:person:${userId}`,
      ),
      runHogQL(
        `SELECT event, properties.$pathname, timestamp
        FROM events
        WHERE distinct_id = '${safeId}'
        ORDER BY timestamp DESC
        LIMIT 15`,
        `ph:person_ev:${userId}`,
      ),
    ]);

    const s = summaryRows[0];
    return {
      configured: true,
      country: s && typeof s[0] === "string" && s[0] ? s[0] : null,
      city: s && typeof s[1] === "string" && s[1] ? s[1] : null,
      browser: s && typeof s[2] === "string" && s[2] ? s[2] : null,
      os: s && typeof s[3] === "string" && s[3] ? s[3] : null,
      device: s && typeof s[4] === "string" && s[4] ? s[4] : null,
      totalEvents: s ? Number(s[5] ?? 0) : 0,
      lastSeen: s && typeof s[6] === "string" && s[6] ? s[6] : null,
      recentEvents: eventRows.map((r) => ({
        event: String(r[0]),
        path: typeof r[1] === "string" && r[1] ? r[1] : null,
        timestamp: String(r[2] ?? ""),
      })),
    };
  } catch {
    return {
      configured: true,
      country: null,
      city: null,
      browser: null,
      os: null,
      device: null,
      totalEvents: 0,
      lastSeen: null,
      recentEvents: [],
    };
  }
}

export interface PostHogRecordingItem {
  id: string;
  distinctId: string;
  personEmail: string | null;
  personName: string | null;
  startTime: string;
  endTime: string;
  durationSeconds: number;
  clickCount: number;
  keypressCount: number;
  consoleErrorCount: number;
  startUrl: string | null;
  viewed: boolean;
}

export async function getPostHogRecordings(options?: {
  limit?: number;
  distinctId?: string;
}): Promise<{
  configured: boolean;
  error?: string;
  recordings: PostHogRecordingItem[];
}> {
  const cfg = getPostHogAdminConfig();
  if (!cfg.configured) {
    return { configured: false, error: cfg.configError, recordings: [] };
  }

  const limit = Math.min(50, Math.max(5, options?.limit ?? 25));
  const qs = new URLSearchParams({ limit: String(limit) });
  if (options?.distinctId?.trim()) {
    qs.set("person_uuid", "");
    qs.delete("person_uuid");
    qs.set("distinct_id", options.distinctId.trim());
  }

  try {
    const res = await fetch(
      `${cfg.host}/api/projects/${cfg.projectId}/session_recordings/?${qs.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      throw new Error(
        await parsePostHogError(res, "PostHog recordings request"),
      );
    }

    const data = (await res.json()) as {
      results?: Array<Record<string, unknown>>;
    };
    const results = Array.isArray(data.results) ? data.results : [];

    return {
      configured: true,
      recordings: results
        .map((r) => {
          const person = (r.person ?? {}) as Record<string, unknown>;
          const props = (person.properties ?? {}) as Record<string, unknown>;
          return {
            id: String(r.id ?? ""),
            distinctId: String(r.distinct_id ?? ""),
            personEmail:
              typeof props.email === "string"
                ? props.email
                : typeof person.name === "string" && person.name.includes("@")
                  ? person.name
                  : null,
            personName: typeof props.name === "string" ? props.name : null,
            startTime: String(r.start_time ?? ""),
            endTime: String(r.end_time ?? ""),
            durationSeconds: Number(r.recording_duration ?? 0),
            clickCount: Number(r.click_count ?? 0),
            keypressCount: Number(r.keypress_count ?? 0),
            consoleErrorCount: Number(r.console_error_count ?? 0),
            startUrl: typeof r.start_url === "string" ? r.start_url : null,
            viewed: Boolean(r.viewed),
          };
        })
        .filter((r) => r.id.length > 0),
    };
  } catch (err) {
    return {
      configured: true,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load PostHog recordings",
      recordings: [],
    };
  }
}

export async function getPostHogRecordingDetail(recordingId: string): Promise<{
  configured: boolean;
  error?: string;
  recording: PostHogRecordingItem | null;
}> {
  if (!RECORDING_ID_RE.test(recordingId)) {
    return { configured: true, error: "Invalid recording ID", recording: null };
  }
  const cfg = getPostHogAdminConfig();
  if (!cfg.configured) {
    return { configured: false, recording: null };
  }

  try {
    const res = await fetch(
      `${cfg.host}/api/projects/${cfg.projectId}/session_recordings/${encodeURIComponent(recordingId)}/`,
      {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        cache: "no-store",
      },
    );
    if (!res.ok) {
      return {
        configured: true,
        error: `Recording not found (${res.status})`,
        recording: null,
      };
    }
    const r = (await res.json()) as Record<string, unknown>;
    const person = (r.person ?? {}) as Record<string, unknown>;
    const props = (person.properties ?? {}) as Record<string, unknown>;
    return {
      configured: true,
      recording: {
        id: String(r.id ?? recordingId),
        distinctId: String(r.distinct_id ?? ""),
        personEmail: typeof props.email === "string" ? props.email : null,
        personName: typeof props.name === "string" ? props.name : null,
        startTime: String(r.start_time ?? ""),
        endTime: String(r.end_time ?? ""),
        durationSeconds: Number(r.recording_duration ?? 0),
        clickCount: Number(r.click_count ?? 0),
        keypressCount: Number(r.keypress_count ?? 0),
        consoleErrorCount: Number(r.console_error_count ?? 0),
        startUrl: typeof r.start_url === "string" ? r.start_url : null,
        viewed: Boolean(r.viewed),
      },
    };
  } catch (err) {
    return {
      configured: true,
      error:
        err instanceof Error ? err.message : "Failed to load recording detail",
      recording: null,
    };
  }
}

export async function getPostHogRecordingSnapshots(
  recordingId: string,
): Promise<{
  configured: boolean;
  error?: string;
  events: unknown[];
}> {
  if (!RECORDING_ID_RE.test(recordingId)) {
    return { configured: true, error: "Invalid recording ID", events: [] };
  }
  const cfg = getPostHogAdminConfig();
  if (!cfg.configured) {
    return { configured: false, events: [] };
  }

  try {
    // PostHog v2 snapshots endpoint returns blob list (source=blob_v2) or inline snapshots.
    const metaRes = await fetch(
      `${cfg.host}/api/projects/${cfg.projectId}/session_recordings/${encodeURIComponent(recordingId)}/snapshots/?blob_v2=true`,
      {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        cache: "no-store",
      },
    );

    if (!metaRes.ok) {
      throw new Error(`Snapshot metadata fetch failed (${metaRes.status})`);
    }

    const metaData = (await metaRes.json()) as {
      sources?: Array<{
        source?: string;
        blob_key?: string;
        start_timestamp?: string;
        end_timestamp?: string;
      }>;
      snapshot_data_by_window_id?: Record<string, unknown[]>;
    };

    const collected: unknown[] = [];

    // Inline legacy format
    if (metaData.snapshot_data_by_window_id) {
      for (const arr of Object.values(metaData.snapshot_data_by_window_id)) {
        if (Array.isArray(arr)) {
          collected.push(...arr);
        }
      }
      return { configured: true, events: collected };
    }

    // Modern blob_v2 format: fetch up to first 12 blob chunks to stay responsive.
    const blobKeys = (metaData.sources ?? [])
      .filter((s) => s.blob_key)
      .slice(0, 12)
      .map((s) => String(s.blob_key));

    for (const key of blobKeys) {
      const qs = new URLSearchParams({ source: "blob_v2", blob_key: key });
      const blobRes = await fetch(
        `${cfg.host}/api/projects/${cfg.projectId}/session_recordings/${encodeURIComponent(recordingId)}/snapshots/?${qs.toString()}`,
        {
          headers: { Authorization: `Bearer ${cfg.apiKey}` },
          cache: "no-store",
        },
      );
      if (!blobRes.ok) continue;
      const text = await blobRes.text();
      for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          // PostHog blob_v2 lines are [window_id, rrweb_event] tuples or raw rrweb event objects.
          if (Array.isArray(parsed) && parsed.length >= 2 && parsed[1]) {
            collected.push(parsed[1]);
          } else if (parsed && typeof parsed === "object") {
            collected.push(parsed);
          }
        } catch {
          // Skip malformed snapshot lines
        }
      }
    }

    return { configured: true, events: collected };
  } catch (err) {
    return {
      configured: true,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load recording snapshots",
      events: [],
    };
  }
}
