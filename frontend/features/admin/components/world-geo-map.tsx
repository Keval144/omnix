"use client";

import { useMemo, useState } from "react";
import worldPaths from "@/features/admin/data/world-paths.json";

interface CountryDatum {
  country: string;
  countryCode?: string;
  users: number;
}

interface WorldPathEntry {
  id: string;
  name: string;
  d: string;
}

const COUNTRY_PATHS = worldPaths as WorldPathEntry[];

// Map common PostHog / GeoIP country names to Natural Earth names in world-paths.json
const NAME_ALIASES: Record<string, string> = {
  "united states": "united states of america",
  usa: "united states of america",
  us: "united states of america",
  uk: "united kingdom",
  "great britain": "united kingdom",
  russia: "russian federation",
  "russian federation": "russia",
  "south korea": "south korea",
  "korea, republic of": "south korea",
  "republic of korea": "south korea",
  "north korea": "north korea",
  "democratic republic of the congo": "dem. rep. congo",
  "congo, democratic republic of the": "dem. rep. congo",
  "republic of the congo": "congo",
  "czech republic": "czechia",
  czechia: "czechia",
  vietnam: "vietnam",
  "viet nam": "vietnam",
  iran: "iran",
  "iran, islamic republic of": "iran",
  syria: "syria",
  tanzania: "tanzania",
  venezuela: "venezuela",
  bolivia: "bolivia",
  laos: "laos",
  "ivory coast": "côte d'ivoire",
  "cote d'ivoire": "côte d'ivoire",
  "bosnia and herzegovina": "bosnia and herz.",
  "dominican republic": "dominican rep.",
  "central african republic": "central african rep.",
  "south sudan": "s. sudan",
  "equatorial guinea": "eq. guinea",
  "solomon islands": "solomon is.",
  "falkland islands": "falkland is.",
  taiwan: "taiwan",
  "taiwan, province of china": "taiwan",
};

// Map ISO-3166 numeric (world-atlas id) to ISO-3166 alpha-2 for accurate PostHog matching
const NUMERIC_TO_ALPHA2: Record<string, string> = {
  "004": "AF",
  "008": "AL",
  "012": "DZ",
  "024": "AO",
  "032": "AR",
  "036": "AU",
  "040": "AT",
  "031": "AZ",
  "044": "BS",
  "050": "BD",
  "051": "AM",
  "056": "BE",
  "064": "BT",
  "068": "BO",
  "070": "BA",
  "072": "BW",
  "076": "BR",
  "084": "BZ",
  "090": "SB",
  "096": "BN",
  "100": "BG",
  "104": "MM",
  "108": "BI",
  "112": "BY",
  "116": "KH",
  "120": "CM",
  "124": "CA",
  "140": "CF",
  "144": "LK",
  "148": "TD",
  "152": "CL",
  "156": "CN",
  "158": "TW",
  "170": "CO",
  "178": "CG",
  "180": "CD",
  "188": "CR",
  "191": "HR",
  "192": "CU",
  "196": "CY",
  "203": "CZ",
  "204": "BJ",
  "208": "DK",
  "214": "DO",
  "218": "EC",
  "222": "SV",
  "226": "GQ",
  "231": "ET",
  "232": "ER",
  "233": "EE",
  "238": "FK",
  "242": "FJ",
  "246": "FI",
  "250": "FR",
  "266": "GA",
  "268": "GE",
  "270": "GM",
  "275": "PS",
  "276": "DE",
  "288": "GH",
  "300": "GR",
  "304": "GL",
  "320": "GT",
  "324": "GN",
  "328": "GY",
  "332": "HT",
  "340": "HN",
  "348": "HU",
  "352": "IS",
  "356": "IN",
  "360": "ID",
  "364": "IR",
  "368": "IQ",
  "372": "IE",
  "376": "IL",
  "380": "IT",
  "384": "CI",
  "388": "JM",
  "392": "JP",
  "398": "KZ",
  "400": "JO",
  "404": "KE",
  "408": "KP",
  "410": "KR",
  "414": "KW",
  "417": "KG",
  "418": "LA",
  "422": "LB",
  "426": "LS",
  "428": "LV",
  "430": "LR",
  "434": "LY",
  "440": "LT",
  "442": "LU",
  "450": "MG",
  "454": "MW",
  "458": "MY",
  "466": "ML",
  "478": "MR",
  "484": "MX",
  "496": "MN",
  "498": "MD",
  "499": "ME",
  "504": "MA",
  "508": "MZ",
  "512": "OM",
  "516": "NA",
  "524": "NP",
  "528": "NL",
  "540": "NC",
  "548": "VU",
  "554": "NZ",
  "558": "NI",
  "562": "NE",
  "566": "NG",
  "578": "NO",
  "586": "PK",
  "591": "PA",
  "598": "PG",
  "600": "PY",
  "604": "PE",
  "608": "PH",
  "616": "PL",
  "620": "PT",
  "624": "GW",
  "626": "TL",
  "630": "PR",
  "634": "QA",
  "642": "RO",
  "643": "RU",
  "646": "RW",
  "682": "SA",
  "686": "SN",
  "688": "RS",
  "694": "SL",
  "702": "SG",
  "703": "SK",
  "704": "VN",
  "705": "SI",
  "706": "SO",
  "710": "ZA",
  "716": "ZW",
  "724": "ES",
  "728": "SS",
  "729": "SD",
  "732": "EH",
  "740": "SR",
  "748": "SZ",
  "752": "SE",
  "756": "CH",
  "760": "SY",
  "762": "TJ",
  "764": "TH",
  "768": "TG",
  "780": "TT",
  "784": "AE",
  "788": "TN",
  "792": "TR",
  "795": "TM",
  "800": "UG",
  "804": "UA",
  "807": "MK",
  "818": "EG",
  "826": "GB",
  "834": "TZ",
  "840": "US",
  "854": "BF",
  "858": "UY",
  "860": "UZ",
  "862": "VE",
  "887": "YE",
  "894": "ZM",
};

function normalizeName(s: string): string {
  return s.trim().toLowerCase();
}

export function WorldGeoMap({ countries }: { countries: CountryDatum[] }) {
  const [selected, setSelected] = useState<{
    name: string;
    users: number;
    x: number;
    y: number;
    pinned?: boolean;
  } | null>(null);

  const { byCode, byName, maxUsers, totalUsers, activeList } = useMemo(() => {
    const codeMap = new Map<string, number>();
    const nameMap = new Map<string, number>();
    const activeEntries = new Map<string, number>();
    let total = 0;

    for (const c of countries) {
      if (!Number.isFinite(c.users) || c.users <= 0) continue;
      total += c.users;
      const displayName = c.country?.trim() || c.countryCode || "Unknown";
      if (displayName.toLowerCase() !== "unknown") {
        activeEntries.set(
          displayName,
          (activeEntries.get(displayName) ?? 0) + c.users,
        );
      }
      if (c.countryCode) {
        const code = c.countryCode.trim().toUpperCase();
        codeMap.set(code, (codeMap.get(code) ?? 0) + c.users);
      }
      const norm = normalizeName(c.country);
      if (norm && norm !== "unknown") {
        nameMap.set(norm, (nameMap.get(norm) ?? 0) + c.users);
        const alias = NAME_ALIASES[norm];
        if (alias) {
          nameMap.set(alias, (nameMap.get(alias) ?? 0) + c.users);
        }
      }
    }

    let max = 0;
    for (const v of codeMap.values()) max = Math.max(max, v);
    for (const v of nameMap.values()) max = Math.max(max, v);
    const list = Array.from(activeEntries.entries())
      .map(([name, users]) => ({ name, users }))
      .sort((a, b) => b.users - a.users);
    return {
      byCode: codeMap,
      byName: nameMap,
      maxUsers: Math.max(1, max),
      totalUsers: total,
      activeList: list,
    };
  }, [countries]);

  const getUsersForCountry = (entry: WorldPathEntry): number => {
    const alpha2 = NUMERIC_TO_ALPHA2[entry.id];
    if (alpha2 && byCode.has(alpha2)) {
      return byCode.get(alpha2) ?? 0;
    }
    const norm = normalizeName(entry.name);
    if (byName.has(norm)) {
      return byName.get(norm) ?? 0;
    }
    const alias = NAME_ALIASES[norm];
    if (alias && byName.has(alias)) {
      return byName.get(alias) ?? 0;
    }
    return 0;
  };

  const getFillColor = (users: number, active: boolean): string => {
    if (users > 0) {
      if (active) return "var(--primary)";
      // High minimum mix (48%) so even 1-user countries pop vividly against inactive land.
      const ratio = Math.log1p(users) / Math.log1p(maxUsers);
      const pct = Math.round(Math.min(100, Math.max(48, 48 + ratio * 52)));
      return `color-mix(in oklab, var(--primary) ${pct}%, var(--background))`;
    }
    if (active) return "var(--accent)";
    return "color-mix(in oklab, var(--muted-foreground) 15%, var(--muted))";
  };

  return (
    <div className="space-y-3">
      {activeList.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-muted-foreground">
            Active countries:
          </span>
          {activeList.slice(0, 8).map((item) => {
            const isSelected =
              selected &&
              (normalizeName(selected.name) === normalizeName(item.name) ||
                NAME_ALIASES[normalizeName(item.name)] ===
                  normalizeName(selected.name));
            return (
              <button
                key={item.name}
                type="button"
                onClick={() =>
                  setSelected(
                    isSelected
                      ? null
                      : {
                          name: item.name,
                          users: item.users,
                          x: 16,
                          y: 16,
                          pinned: true,
                        },
                  )
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-primary/40 bg-primary/10 text-foreground hover:bg-primary/20"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSelected ? "bg-primary-foreground" : "bg-primary"
                  }`}
                />
                <span>{item.name}</span>
                <span className="font-mono tabular-nums opacity-80">
                  {item.users.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="relative w-full overflow-hidden rounded-lg border bg-muted/20">
        <svg
          viewBox="0 0 960 470"
          role="img"
          aria-label="World map showing unique users by country"
          className="h-auto w-full touch-manipulation select-none"
          onPointerLeave={() => {
            setSelected((prev) => (prev?.pinned ? prev : null));
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelected(null);
            }
          }}
        >
          {COUNTRY_PATHS.map((entry) => {
            const users = getUsersForCountry(entry);
            const normEntry = normalizeName(entry.name);
            const normSel = selected ? normalizeName(selected.name) : "";
            const active =
              Boolean(selected) &&
              (normSel === normEntry || NAME_ALIASES[normSel] === normEntry);
            return (
              /* biome-ignore lint/a11y/useSemanticElements: SVG path cannot be an HTML button */
              <path
                key={`${entry.id}-${entry.name}`}
                d={entry.d}
                role="button"
                tabIndex={users > 0 ? 0 : -1}
                aria-label={`${entry.name}: ${users} user${users === 1 ? "" : "s"}`}
                className="cursor-pointer transition-all duration-150 focus:outline-none"
                stroke={
                  active
                    ? "var(--foreground)"
                    : users > 0
                      ? "var(--primary)"
                      : "var(--background)"
                }
                strokeWidth={active ? 1.8 : users > 0 ? 1.0 : 0.55}
                fill={getFillColor(users, active)}
                style={
                  users > 0
                    ? {
                        filter: active
                          ? "drop-shadow(0 0 8px color-mix(in oklab, var(--primary) 75%, transparent))"
                          : "drop-shadow(0 0 4px color-mix(in oklab, var(--primary) 40%, transparent))",
                      }
                    : undefined
                }
                onPointerMove={(e) => {
                  const rect =
                    e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  setSelected({
                    name: entry.name || "Unknown",
                    users,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                    pinned: false,
                  });
                }}
                onPointerDown={(e) => {
                  const rect =
                    e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  setSelected({
                    name: entry.name || "Unknown",
                    users,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                    pinned: true,
                  });
                }}
                onFocus={() => {
                  setSelected({
                    name: entry.name || "Unknown",
                    users,
                    x: 16,
                    y: 16,
                    pinned: true,
                  });
                }}
              />
            );
          })}
        </svg>

        {selected && (
          <div
            className="pointer-events-none absolute z-10 min-w-[140px] rounded-lg border bg-popover/95 px-3 py-2 text-xs text-popover-foreground shadow-md backdrop-blur-sm"
            style={{
              left: `clamp(8px, ${selected.x + 12}px, calc(100% - 168px))`,
              top: `clamp(8px, ${selected.y - 54}px, calc(100% - 64px))`,
            }}
          >
            <div className="font-semibold">{selected.name}</div>
            <div className="mt-0.5 flex items-center justify-between gap-3 font-mono tabular-nums text-muted-foreground">
              <span>
                {selected.users.toLocaleString()} user
                {selected.users === 1 ? "" : "s"}
              </span>
              {totalUsers > 0 && selected.users > 0 && (
                <span>{((selected.users / totalUsers) * 100).toFixed(1)}%</span>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>
          {selected
            ? `Selected: ${selected.name} (${selected.users.toLocaleString()} user${selected.users === 1 ? "" : "s"})`
            : "Hover or tap any country to inspect user count"}
        </span>
        <div className="flex items-center gap-1.5">
          <span>0</span>
          <div
            className="h-2 w-24 rounded-full border border-border/50"
            style={{
              background:
                "linear-gradient(90deg, color-mix(in oklab, var(--muted-foreground) 15%, var(--muted)), color-mix(in oklab, var(--primary) 48%, var(--background)), var(--primary))",
            }}
          />
          <span className="font-mono tabular-nums">
            {maxUsers.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}
