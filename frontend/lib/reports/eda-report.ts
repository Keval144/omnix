import type {
  DatasetEdaResponse,
  DatasetSummaryResponse,
  NotebookDetailResponse,
} from "@/lib/api/types";
import type { ExtractedMetric } from "@/lib/pyodide/runner";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  if (Math.abs(value) >= 1000) {
    return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

function splitIfUnsplit(raw: string): string[] {
  for (const delim of [";", "\t", "|"]) {
    if (raw.includes(delim)) {
      const parts = raw
        .split(delim)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 1) return parts;
    }
  }
  return [raw];
}

function resolveCleanTarget(
  eda?: DatasetEdaResponse | null,
  notebook?: NotebookDetailResponse | null,
  summary?: DatasetSummaryResponse["summary"] | null,
): string {
  const candidates = [
    eda?.target_column,
    typeof notebook?.notebook_metadata?.target_column === "string"
      ? notebook.notebook_metadata.target_column
      : null,
    summary?.suggested_target_column,
  ];
  for (const cand of candidates) {
    if (!cand) continue;
    const parts = splitIfUnsplit(cand);
    if (parts.length > 1) {
      return parts[parts.length - 1];
    }
    return cand;
  }
  const cols = summary?.column_names || [];
  if (cols.length === 1) {
    const parts = splitIfUnsplit(cols[0]);
    return parts[parts.length - 1] || "auto";
  }
  return cols[cols.length - 1] || "auto";
}

function corrColor(r: number): string {
  const clamped = Math.max(-1, Math.min(1, r));
  if (clamped >= 0) {
    // Emerald positive ramp matching Omnix primary theme
    const alpha = 0.08 + clamped * 0.78;
    return `rgba(74, 222, 128, ${alpha.toFixed(2)})`;
  }
  // Coral/red negative ramp
  const alpha = 0.08 + Math.abs(clamped) * 0.75;
  return `rgba(248, 113, 113, ${alpha.toFixed(2)})`;
}

function corrTextColor(r: number): string {
  return Math.abs(r) >= 0.52 ? "#052e16" : "var(--text)";
}

function buildHeatmapSvg(eda: DatasetEdaResponse): string {
  const { columns, matrix } = eda.correlation;
  if (!columns || columns.length < 2 || !matrix || matrix.length === 0) {
    return `<p class="muted">Not enough numeric columns to build a Pearson correlation heatmap.</p>`;
  }
  const n = columns.length;
  const cell = n <= 8 ? 58 : n <= 12 ? 48 : 42;
  const labelW = 112;
  const labelH = 92;
  const width = labelW + n * cell + 16;
  const height = labelH + n * cell + 16;

  const colLabels = columns
    .map((c, j) => {
      const x = labelW + j * cell + cell / 2;
      const y = labelH - 10;
      const short = c.length > 13 ? `${c.slice(0, 12)}…` : c;
      return `<text x="${x}" y="${y}" transform="rotate(-40 ${x} ${y})" text-anchor="start" class="hm-label">${escapeHtml(short)}</text>`;
    })
    .join("");

  const rowLabels = columns
    .map((c, i) => {
      const y = labelH + i * cell + cell / 2 + 4;
      const short = c.length > 14 ? `${c.slice(0, 13)}…` : c;
      return `<text x="${labelW - 10}" y="${y}" text-anchor="end" class="hm-label">${escapeHtml(short)}</text>`;
    })
    .join("");

  const cells: string[] = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const r = matrix[i]?.[j] ?? 0;
      const x = labelW + j * cell;
      const y = labelH + i * cell;
      const fill = corrColor(r);
      const textFill = corrTextColor(r);
      cells.push(
        `<g>
          <rect x="${x}" y="${y}" width="${cell - 2}" height="${cell - 2}" rx="6" fill="${fill}" stroke="rgba(255,255,255,0.06)">
            <title>${escapeHtml(columns[i])} vs ${escapeHtml(columns[j])}: r = ${r.toFixed(3)}</title>
          </rect>
          <text x="${x + (cell - 2) / 2}" y="${y + (cell - 2) / 2 + 4}" text-anchor="middle" fill="${textFill}" class="hm-val">${r.toFixed(2)}</text>
        </g>`,
      );
    }
  }

  return `<div class="heatmap-wrap">
    <svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Pearson correlation heatmap">
      ${colLabels}
      ${rowLabels}
      ${cells.join("")}
    </svg>
    <div class="hm-legend">
      <span>-1.0 (negative)</span>
      <div class="hm-grad"></div>
      <span>+1.0 (positive)</span>
    </div>
  </div>`;
}

function buildTopTargetBars(eda: DatasetEdaResponse): string {
  const pairs = eda.correlation.top_target_correlations || [];
  if (pairs.length === 0 || !eda.target_column) return "";
  return `<div class="subcard">
    <h3>Top Linear Predictors vs. <code>${escapeHtml(eda.target_column)}</code></h3>
    <div class="corr-bars">
      ${pairs
        .slice(0, 8)
        .map((p) => {
          const pct = Math.min(100, Math.round(Math.abs(p.r) * 100));
          const pos = p.r >= 0;
          return `<div class="corr-row">
            <span class="mono truncate" title="${escapeHtml(p.column)}">${escapeHtml(p.column)}</span>
            <div class="bar-track">
              <div class="bar-fill ${pos ? "ok" : "neg"}" style="width:${Math.max(pct, 3)}%"></div>
            </div>
            <span class="mono num ${pos ? "pos-txt" : "neg-txt"}">${p.r >= 0 ? "+" : ""}${p.r.toFixed(3)}</span>
          </div>`;
        })
        .join("")}
    </div>
  </div>`;
}

function buildTargetSection(eda: DatasetEdaResponse): string {
  const dist = eda.target_distribution;
  if (!dist || !dist.column) return "";

  if (dist.kind === "classification" && dist.classes.length > 0) {
    return `<section>
      <h2>Target Variable Analysis — <code>${escapeHtml(dist.column)}</code></h2>
      <div class="two-col">
        <div class="card">
          <div class="label">Distribution (${dist.unique_count ?? dist.classes.length} classes)</div>
          <div class="corr-bars" style="margin-top:.8rem">
            ${dist.classes
              .map(
                (cls) => `<div class="corr-row">
                  <span class="mono">${escapeHtml(cls.label)}</span>
                  <div class="bar-track"><div class="bar-fill ok" style="width:${Math.max(cls.pct, 3)}%"></div></div>
                  <span class="mono num">${cls.count.toLocaleString()} (${cls.pct}%)</span>
                </div>`,
              )
              .join("")}
          </div>
        </div>
        <div class="card">
          <div class="label">Balance &amp; Rationale</div>
          <div class="val" style="margin-top:.35rem">${dist.imbalance_ratio ? `${dist.imbalance_ratio}:1 ratio` : "Single class"}</div>
          <p class="small muted" style="margin-top:.55rem">${escapeHtml(eda.target_reason || "")}</p>
          ${
            dist.imbalance_ratio && dist.imbalance_ratio >= 3
              ? `<div class="pill warn" style="margin-top:.7rem">Imbalanced — use stratified split &amp; F1/ROC-AUC</div>`
              : `<div class="pill ok" style="margin-top:.7rem">Well-balanced target</div>`
          }
        </div>
      </div>
    </section>`;
  }

  return `<section>
    <h2>Target Variable Analysis — <code>${escapeHtml(dist.column)}</code></h2>
    <div class="grid">
      <div class="card"><div class="label">Min</div><div class="val mono">${fmt(dist.min)}</div></div>
      <div class="card"><div class="label">Median</div><div class="val mono">${fmt(dist.median)}</div></div>
      <div class="card"><div class="label">Mean</div><div class="val mono">${fmt(dist.mean)}</div></div>
      <div class="card"><div class="label">Std Dev</div><div class="val mono">${fmt(dist.std)}</div></div>
      <div class="card"><div class="label">Max</div><div class="val mono">${fmt(dist.max)}</div></div>
      <div class="card"><div class="label">Skewness</div><div class="val mono">${fmt(dist.skewness, 3)}</div></div>
    </div>
  </section>`;
}

const OMNIX_LOGO_SVG = `<svg width="36" height="36" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Omnix Logo">
  <circle cx="32" cy="32" r="29" stroke="#4ade80" stroke-width="3.5" fill="#07120b"/>
  <path d="M21 16C28 24 28 40 21 48C26 42 30 37 30 32C30 27 26 22 21 16Z" fill="#4ade80"/>
  <path d="M43 16C36 24 36 40 43 48C38 42 34 37 34 32C34 27 38 22 43 16Z" fill="#4ade80"/>
</svg>`;

export function buildEdaHtmlReport({
  notebook,
  dataset,
  eda,
  metrics,
  images,
}: {
  notebook: NotebookDetailResponse;
  dataset?: DatasetSummaryResponse | null;
  eda?: DatasetEdaResponse | null;
  metrics: ExtractedMetric[];
  images: string[];
}): string {
  const sourceName =
    eda?.file_name ||
    notebook.notebook_metadata?.source_dataset ||
    dataset?.file_name ||
    "Dataset";
  const summary = dataset?.summary;
  const generatedAt = new Date().toLocaleString();
  const targetCol = resolveCleanTarget(eda, notebook, summary);
  const problemType = (
    eda?.problem_type ||
    String(
      notebook.notebook_metadata?.problem_type ||
        summary?.problem_type ||
        "auto",
    )
  ).replace(/_/g, " ");

  const rows = eda?.rows ?? summary?.rows ?? 0;
  const cols = eda?.columns ?? summary?.columns ?? 0;
  const missingCells =
    eda?.total_missing_cells ??
    Object.values(summary?.missing_values || {}).reduce((a, b) => a + b, 0);
  const completenessPct =
    eda?.completeness_pct ??
    (rows * cols > 0
      ? Math.max(
          0,
          Math.min(100, ((rows * cols - missingCells) / (rows * cols)) * 100),
        )
      : 100);

  const insightsHtml =
    eda && eda.insights.length > 0
      ? `<section>
          <h2>Data Quality Findings &amp; Risks</h2>
          <div class="insights">
            ${eda.insights
              .map((i) => {
                const sev = escapeHtml(i.severity);
                return `<div class="insight ${sev}">
                  <div class="insight-head">
                    <span class="dot ${sev}"></span>
                    <strong>${escapeHtml(i.title)}</strong>
                  </div>
                  <p class="small">${escapeHtml(i.detail)}</p>
                  <p class="small action"><strong>Action:</strong> ${escapeHtml(i.action)}</p>
                </div>`;
              })
              .join("")}
          </div>
        </section>`
      : "";

  const correlationHtml =
    eda && eda.correlation.columns.length >= 2
      ? `<section>
          <h2>Correlation Heatmap (Pearson r)</h2>
          <div class="two-col wide-left">
            <div class="card">${buildHeatmapSvg(eda)}</div>
            ${buildTopTargetBars(eda)}
          </div>
        </section>`
      : "";

  const missingCols = eda
    ? eda.column_profiles.filter((p) => p.missing_count > 0)
    : [];
  const missingSectionHtml =
    missingCols.length > 0
      ? `<section>
          <h2>Missing Values Breakdown (${missingCols.length} columns)</h2>
          <div class="card">
            <div class="corr-bars">
              ${missingCols
                .sort((a, b) => b.missing_pct - a.missing_pct)
                .map(
                  (c) => `<div class="corr-row">
                    <span class="mono">${escapeHtml(c.name)}</span>
                    <div class="bar-track"><div class="bar-fill warn" style="width:${Math.max(c.missing_pct, 3)}%"></div></div>
                    <span class="mono num">${c.missing_count.toLocaleString()} (${c.missing_pct}%)</span>
                  </div>`,
                )
                .join("")}
            </div>
          </div>
        </section>`
      : "";

  const profileRows = eda
    ? eda.column_profiles
        .map((p) => {
          const isTarget = p.name === targetCol;
          return `<tr>
            <td class="mono"><strong>${escapeHtml(p.name)}</strong>${isTarget ? ' <span class="badge">Target</span>' : ""}<div class="tiny muted">${escapeHtml(p.semantic_type)} · ${escapeHtml(p.dtype)}</div></td>
            <td class="num mono">${p.missing_count.toLocaleString()} (${p.missing_pct}%)<div class="bar-mini"><div class="bar-fill ${p.missing_count > 0 ? "warn" : "ok"}" style="width:${p.missing_count > 0 ? Math.max(p.missing_pct, 4) : 100}%"></div></div></td>
            <td class="num mono">${p.unique_count.toLocaleString()}<div class="tiny muted">${p.cardinality_pct}%</div></td>
            <td class="num mono">${fmt(p.min)} / ${fmt(p.median)} / ${fmt(p.max)}</td>
            <td class="num mono">${fmt(p.mean)} ± ${fmt(p.std)}</td>
            <td class="num mono">${p.skewness !== null ? fmt(p.skewness, 2) : "—"}<div class="tiny muted">${p.outlier_count > 0 ? `${p.outlier_count} out` : "0 out"}</div></td>
            <td class="small">${escapeHtml(p.recommended_action)}</td>
          </tr>`;
        })
        .join("")
    : "";

  const technicalHtml = eda
    ? `<section>
        <div class="sec-head">
          <h2>Technical Analysis — Why, Where, Pros &amp; Cons</h2>
          <span class="pill ${eda.technical_analysis.source === "ai" ? "ok" : ""}">
            ${eda.technical_analysis.source === "ai" ? `AI Enriched · ${eda.technical_analysis.tokens_used} tokens` : "Deterministic Analysis"}
          </span>
        </div>
        <div class="callout">
          <p>${escapeHtml(eda.technical_analysis.summary)}</p>
          ${eda.technical_analysis.recommendation ? `<p style="margin-top:.5rem"><strong>Highest-Impact Next Step:</strong> ${escapeHtml(eda.technical_analysis.recommendation)}</p>` : ""}
        </div>

        <h3 style="margin-top:1.5rem">Preprocessing &amp; Engineering Decisions</h3>
        <div class="decision-grid">
          ${eda.technical_analysis.decisions
            .map(
              (d) => `<div class="card">
                <div class="label">${escapeHtml(d.topic)}</div>
                <div class="decision-choice">${escapeHtml(d.choice)}</div>
                <p class="small"><strong>Why:</strong> ${escapeHtml(d.why)}</p>
                <p class="small muted" style="margin-top:.35rem"><strong>Where:</strong> ${escapeHtml(d.where)}</p>
                <div class="pros-cons">
                  <div>
                    <div class="pc-title pos-txt">Pros</div>
                    <ul>${d.pros.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>
                  </div>
                  <div>
                    <div class="pc-title neg-txt">Cons</div>
                    <ul>${d.cons.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>
                  </div>
                </div>
              </div>`,
            )
            .join("")}
        </div>

        <h3 style="margin-top:1.5rem">Recommended Model Comparison</h3>
        <div class="decision-grid">
          ${eda.technical_analysis.models
            .map(
              (m) => `<div class="card">
                <div class="decision-choice">${escapeHtml(m.name)}</div>
                <p class="small muted"><strong>When to use:</strong> ${escapeHtml(m.when_to_use)}</p>
                <div class="pros-cons">
                  <div>
                    <div class="pc-title pos-txt">Pros</div>
                    <ul>${m.pros.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>
                  </div>
                  <div>
                    <div class="pc-title neg-txt">Cons</div>
                    <ul>${m.cons.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>
                  </div>
                </div>
              </div>`,
            )
            .join("")}
        </div>
      </section>`
    : "";

  const sampleRows =
    eda?.sample_rows || summary?.sample_rows?.slice(0, 10) || [];
  const sampleCols = eda
    ? eda.column_profiles.map((p) => p.name).slice(0, 15)
    : (summary?.column_names || []).slice(0, 15);
  const sampleHtml =
    sampleRows.length > 0 && sampleCols.length > 0
      ? `<section>
          <h2>Sample Data Preview (${sampleRows.length} rows)</h2>
          <div class="table-wrap">
            <table>
              <thead><tr>${sampleCols.map((c) => `<th class="mono">${escapeHtml(c)}</th>`).join("")}</tr></thead>
              <tbody>
                ${sampleRows
                  .map(
                    (row) =>
                      `<tr>${sampleCols
                        .map((c) => {
                          const v = row[c];
                          return v === null || v === undefined || v === ""
                            ? `<td class="muted italic">null</td>`
                            : `<td class="mono">${escapeHtml(String(v))}</td>`;
                        })
                        .join("")}</tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </section>`
      : "";

  const metricsHtml =
    metrics.length > 0
      ? `<section><h2>Executed Notebook Metrics</h2><div class="grid">${metrics
          .map(
            (m) =>
              `<div class="card"><div class="label">${escapeHtml(m.label)}</div><div class="val mono">${escapeHtml(m.value)}</div></div>`,
          )
          .join("")}</div></section>`
      : "";

  const safeImages = images.filter((src) => src.startsWith("data:image/"));
  const chartsHtml =
    safeImages.length > 0
      ? `<section><h2>Executed Matplotlib Charts</h2><div class="charts">${safeImages
          .map(
            (src, i) =>
              `<figure class="card"><img src="${escapeHtml(src)}" alt="Notebook output chart ${i + 1}" /><figcaption class="tiny muted">Output plot ${i + 1}</figcaption></figure>`,
          )
          .join("")}</div></section>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Omnix EDA Report — ${escapeHtml(sourceName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&family=Manrope:wght@400;500;600;700&family=Syne:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    :root{
      --bg:#09110c;--card:#0f1913;--surface:#132118;--border:rgba(255,255,255,.10);
      --text:#f0f7f2;--muted:#97ae9f;--primary:#4ade80;--primary-soft:rgba(74,222,128,.14);
      --warn:#fbbf24;--warn-soft:rgba(251,191,36,.14);--neg:#f87171;--neg-soft:rgba(248,113,113,.14);
      --hm-label:#b8cbbd;--bar-track:rgba(255,255,255,.08);--bg-glow:rgba(74,222,128,.09);
      --radius:14px;
    }
    html[data-theme="light"]{
      --bg:#f8faf9;--card:#ffffff;--surface:#f1f5f3;--border:rgba(15,29,20,.12);
      --text:#0f1d14;--muted:#4d6354;--primary:#15803d;--primary-soft:rgba(21,128,61,.11);
      --warn:#b45309;--warn-soft:rgba(217,119,6,.12);--neg:#dc2626;--neg-soft:rgba(220,38,38,.11);
      --hm-label:#33483b;--bar-track:rgba(15,29,20,.08);--bg-glow:rgba(21,128,61,.06);
    }
    *{box-sizing:border-box}
    body{font-family:'Manrope',system-ui,-apple-system,sans-serif;max-width:1240px;margin:0 auto;padding:2.2rem 1.5rem 3rem;line-height:1.5;color:var(--text);background:radial-gradient(circle at 12% 0%,var(--bg-glow),transparent 42%),var(--bg);transition:background-color .2s ease,color .2s ease}
    header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;padding-bottom:1.5rem;border-bottom:1px solid var(--border)}
    .header-actions{display:flex;align-items:center;gap:.55rem}
    .theme-wrap{position:relative;display:inline-flex}
    .theme-btn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:999px;border:1px solid var(--border);background:var(--card);color:var(--text);cursor:pointer;transition:background-color .15s,border-color .15s}
    .theme-btn:hover{background:var(--surface);border-color:var(--primary)}
    .theme-btn .icon-sun{display:block}.theme-btn .icon-moon{display:none}
    html[data-theme="light"] .theme-btn .icon-sun{display:none}
    html[data-theme="light"] .theme-btn .icon-moon{display:block}
    .theme-tip{position:absolute;top:calc(100% + 8px);left:50%;transform:translateX(-50%);white-space:nowrap;display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border-radius:8px;background:var(--text);color:var(--bg);font-size:11px;font-weight:500;opacity:0;pointer-events:none;transition:opacity .15s ease;z-index:20}
    .theme-wrap:hover .theme-tip,.theme-btn:focus-visible + .theme-tip{opacity:1}
    .theme-tip kbd{border:1px solid rgba(128,128,128,.45);border-radius:4px;padding:0 4px;font-family:'JetBrains Mono',monospace;font-size:10px;line-height:1.4}
    .brand{display:flex;align-items:center;gap:.85rem}
    .brand-name{font-family:'Syne',sans-serif;font-size:1.15rem;font-weight:700;letter-spacing:-.04em;color:var(--primary)}
    h1{font-family:'Syne',sans-serif;font-size:1.85rem;margin:.2rem 0 0;letter-spacing:-.04em}
    h2{font-family:'Syne',sans-serif;font-size:1.22rem;margin:2.2rem 0 .85rem;letter-spacing:-.03em}
    h3{font-size:.95rem;margin:0 0 .65rem;color:var(--text)}
    .sec-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem;margin-top:2.2rem}
    .sec-head h2{margin:0}
    .meta{color:var(--muted);font-size:.86rem;margin:.3rem 0 0}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.8rem;margin-top:.8rem}
    .two-col{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
    .two-col.wide-left{grid-template-columns:1.55fr 1fr}
    .decision-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:.9rem}
    .card,.subcard{border:1px solid var(--border);border-radius:var(--radius);padding:1rem 1.1rem;background:var(--card)}
    .label{font-size:.7rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-weight:600}
    .val{font-size:1.3rem;font-weight:700;margin-top:.25rem;color:var(--text)}
    .callout{margin-top:1rem;padding:1rem 1.15rem;border-radius:var(--radius);border:1px solid rgba(74,222,128,.35);background:var(--primary-soft);font-size:.92rem}
    .callout p{margin:0}
    .pill{display:inline-flex;align-items:center;gap:.35rem;padding:.24rem .65rem;border-radius:999px;font-size:.73rem;font-weight:600;border:1px solid var(--border);background:var(--surface);color:var(--muted)}
    .pill.ok{border-color:rgba(74,222,128,.4);background:var(--primary-soft);color:var(--primary)}
    .pill.warn{border-color:rgba(251,191,36,.4);background:var(--warn-soft);color:var(--warn)}
    .badge{display:inline-block;margin-left:.35rem;padding:.08rem .4rem;border-radius:999px;background:var(--primary-soft);color:var(--primary);font-size:.66rem;font-weight:600}
    .insights{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:.8rem}
    .insight{border:1px solid var(--border);border-radius:var(--radius);padding:.9rem 1rem;background:var(--card)}
    .insight.warn{border-left:3px solid var(--warn)}
    .insight.ok{border-left:3px solid var(--primary)}
    .insight.info{border-left:3px solid #38bdf8}
    .insight-head{display:flex;align-items:center;gap:.5rem;margin-bottom:.35rem;font-size:.88rem}
    .dot{width:8px;height:8px;border-radius:999px;flex-shrink:0}
    .dot.warn{background:var(--warn)}.dot.ok{background:var(--primary)}.dot.info{background:#38bdf8}
    .insight p{margin:.2rem 0 0;color:var(--muted)}
    .insight p.action{color:var(--text)}
    .decision-choice{font-size:1rem;font-weight:700;margin:.25rem 0 .5rem;color:var(--primary)}
    .pros-cons{display:grid;grid-template-columns:1fr 1fr;gap:.65rem;margin-top:.75rem;padding-top:.7rem;border-top:1px solid var(--border)}
    .pros-cons ul{margin:.25rem 0 0;padding-left:1.05rem;font-size:.77rem;color:var(--muted)}
    .pc-title{font-size:.7rem;text-transform:uppercase;letter-spacing:.05em;font-weight:700}
    .pos-txt{color:var(--primary)}.neg-txt{color:var(--neg)}
    .table-wrap{overflow-x:auto;border:1px solid var(--border);border-radius:var(--radius);background:var(--card)}
    table{width:100%;border-collapse:collapse;font-size:.8rem}
    th,td{border-bottom:1px solid var(--border);padding:.6rem .75rem;text-align:left;vertical-align:top}
    tr:last-child td{border-bottom:none}
    th{background:var(--surface);font-weight:600;color:var(--muted);white-space:nowrap;font-size:.72rem;text-transform:uppercase;letter-spacing:.04em}
    .mono{font-family:'JetBrains Mono',ui-monospace,monospace}
    .muted{color:var(--muted)}.small{font-size:.82rem}.tiny{font-size:.69rem}.italic{font-style:italic}
    .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .truncate{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .heatmap-wrap{overflow-x:auto}
    .hm-label{font-family:'JetBrains Mono',monospace;font-size:10px;fill:var(--hm-label)}
    .hm-val{font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600}
    .hm-legend{display:flex;align-items:center;gap:.6rem;margin-top:.75rem;font-size:.72rem;color:var(--muted);font-family:'JetBrains Mono',monospace}
    .hm-grad{height:8px;flex:1;max-width:220px;border-radius:999px;background:linear-gradient(90deg,rgba(248,113,113,.85),var(--bar-track),rgba(74,222,128,.85))}
    .corr-bars{display:flex;flex-direction:column;gap:.5rem}
    .corr-row{display:grid;grid-template-columns:120px 1fr 92px;align-items:center;gap:.6rem;font-size:.77rem}
    .bar-track,.bar-mini{height:7px;background:var(--bar-track);border-radius:999px;overflow:hidden}
    .bar-mini{height:4px;margin-top:4px;min-width:64px}
    .bar-fill{height:100%;border-radius:999px}
    .bar-fill.ok{background:var(--primary)}.bar-fill.warn{background:var(--warn)}.bar-fill.neg{background:var(--neg)}
    .charts{display:grid;gap:1rem}
    img{max-width:100%;height:auto;border-radius:8px;background:#fff;padding:.4rem}
    code{font-family:'JetBrains Mono',monospace;font-size:.86em;color:var(--primary);background:var(--primary-soft);padding:.1rem .35rem;border-radius:6px}
    footer{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--border);display:flex;justify-content:space-between;flex-wrap:wrap;gap:.5rem;font-size:.78rem;color:var(--muted)}
    @media (max-width:900px){.two-col,.two-col.wide-left{grid-template-columns:1fr}}
    @media print{
      :root{--bg:#fff;--card:#f8faf9;--surface:#eef3f0;--border:#d4dfd7;--text:#0f1d14;--muted:#4d6354;--primary:#15803d;--primary-soft:#dcfce7}
      body{padding:0;background:#fff}
      .table-wrap,.heatmap-wrap{overflow:visible}
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      ${OMNIX_LOGO_SVG}
      <div>
        <div class="brand-name">Omnix</div>
        <h1>${escapeHtml(sourceName)} — Deep EDA Report</h1>
        <p class="meta">Notebook v${notebook.version} · Task: ${escapeHtml(problemType)} · Target: <code>${escapeHtml(targetCol)}</code> · Generated ${escapeHtml(generatedAt)}</p>
      </div>
    </div>
    <div class="header-actions">
      <div class="theme-wrap">
        <button id="omnix-theme-toggle" class="theme-btn" type="button" aria-label="Toggle theme">
          <svg class="icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
          <svg class="icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
        </button>
        <span class="theme-tip">Toggle theme <kbd>D</kbd></span>
      </div>
      <button onclick="window.print()" style="cursor:pointer;border:1px solid rgba(74,222,128,.45);background:var(--primary-soft);color:var(--primary);font-family:inherit;font-weight:600;font-size:.8rem;padding:.48rem .95rem;border-radius:999px">Print / Save PDF</button>
    </div>
  </header>

  <section>
    <div class="grid">
      <div class="card"><div class="label">Rows</div><div class="val mono">${rows.toLocaleString()}</div></div>
      <div class="card"><div class="label">Columns</div><div class="val mono">${cols.toLocaleString()}</div></div>
      <div class="card"><div class="label">Completeness</div><div class="val mono" style="color:var(--primary)">${completenessPct.toFixed(1)}%</div></div>
      <div class="card"><div class="label">Missing Cells</div><div class="val mono">${missingCells.toLocaleString()}</div></div>
      <div class="card"><div class="label">Duplicates</div><div class="val mono">${eda ? `${eda.duplicate_rows.toLocaleString()} (${eda.duplicate_pct}%)` : "—"}</div></div>
      <div class="card"><div class="label">Memory Est.</div><div class="val mono">${eda ? `${eda.memory_kb.toLocaleString()} KB` : "—"}</div></div>
    </div>
  </section>

  ${insightsHtml}
  ${eda ? buildTargetSection(eda) : ""}
  ${correlationHtml}
  ${missingSectionHtml}
  ${
    profileRows
      ? `<section>
          <h2>Column-by-Column Data Profile (${eda?.column_profiles.length ?? 0} columns)</h2>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Column / Type</th>
                  <th class="num">Missing</th>
                  <th class="num">Unique</th>
                  <th class="num">Min / Med / Max</th>
                  <th class="num">Mean ± Std</th>
                  <th class="num">Skew / Outliers</th>
                  <th>Recommended Action</th>
                </tr>
              </thead>
              <tbody>${profileRows}</tbody>
            </table>
          </div>
        </section>`
      : ""
  }
  ${technicalHtml}
  ${sampleHtml}
  ${metricsHtml}
  ${chartsHtml}

  <footer>
    <span>Generated by <strong>Omnix</strong> — AI Data Science &amp; ML Notebook Platform</span>
    <span>Theme: Omnix Emerald (Light / Dark) · Typography: Syne / Manrope / JetBrains Mono</span>
  </footer>
  <script>
    (function(){
      var key = 'omnix-eda-theme';
      var root = document.documentElement;
      function apply(t){ if(t==='light'){ root.setAttribute('data-theme','light'); } else { root.removeAttribute('data-theme'); } }
      try { var saved = localStorage.getItem(key); if(saved) apply(saved); } catch(e){}
      function toggle(){
        var next = root.getAttribute('data-theme')==='light' ? 'dark' : 'light';
        apply(next);
        try { localStorage.setItem(key, next); } catch(e){}
      }
      var btn = document.getElementById('omnix-theme-toggle');
      if(btn) btn.addEventListener('click', toggle);
      window.addEventListener('keydown', function(e){
        if(e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
        var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if(tag==='input' || tag==='textarea' || tag==='select' || (e.target && e.target.isContentEditable)) return;
        if(e.key && e.key.toLowerCase()==='d'){ e.preventDefault(); toggle(); }
      });
    })();
  </script>
</body>
</html>`;
}
