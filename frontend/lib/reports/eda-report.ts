import type {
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

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1000) {
    return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(3);
}

function recommendImputation(dtype: string, pct: number): string {
  if (pct === 0) return "Complete — no imputation needed";
  if (pct >= 60) return "High missingness — consider dropping column";
  const lower = dtype.toLowerCase();
  if (lower.includes("int") || lower.includes("float")) {
    return "Median imputation (robust to outliers)";
  }
  if (lower.includes("bool")) {
    return "Most frequent value (mode)";
  }
  return "Mode imputation or 'Unknown' category";
}

export function buildEdaHtmlReport({
  notebook,
  dataset,
  metrics,
  images,
}: {
  notebook: NotebookDetailResponse;
  dataset?: DatasetSummaryResponse | null;
  metrics: ExtractedMetric[];
  images: string[];
}): string {
  const sourceName =
    notebook.notebook_metadata?.source_dataset || dataset?.file_name || "";
  const title = escapeHtml(
    sourceName
      ? `Omnix EDA Report — ${sourceName}`
      : `Omnix Notebook v${notebook.version} EDA Report`,
  );
  const generatedAt = new Date().toLocaleString();
  const summary = dataset?.summary;

  const totalCells = summary ? summary.rows * summary.columns : 0;
  const totalMissing = summary
    ? Object.values(summary.missing_values || {}).reduce((a, b) => a + b, 0)
    : 0;
  const completenessPct =
    totalCells > 0
      ? Math.max(
          0,
          Math.min(100, ((totalCells - totalMissing) / totalCells) * 100),
        )
      : 100;

  const targetCol =
    (typeof notebook.notebook_metadata?.target_column === "string" &&
      notebook.notebook_metadata.target_column) ||
    summary?.suggested_target_column ||
    "auto";

  const targetReason = summary?.suggested_target_reason || "";

  const schemaRows = summary
    ? (summary.column_names || [])
        .map((col) => {
          const dtype = summary.column_types?.[col] || "unknown";
          const missing = summary.missing_values?.[col] || 0;
          const pct =
            summary.rows > 0
              ? Math.min(100, Math.round((missing / summary.rows) * 1000) / 10)
              : 0;
          const isTarget = col === targetCol;
          const rec = recommendImputation(dtype, pct);
          return `<tr>
            <td class="mono"><strong>${escapeHtml(col)}</strong>${isTarget ? ' <span class="badge">Target</span>' : ""}</td>
            <td class="mono muted">${escapeHtml(dtype)}</td>
            <td class="num">${missing.toLocaleString()} (${pct}%)<div class="bar"><div class="bar-fill ${missing > 0 ? "warn" : "ok"}" style="width:${missing > 0 ? Math.max(pct, 4) : 0}%"></div></div></td>
            <td>${escapeHtml(rec)}</td>
          </tr>`;
        })
        .join("")
    : "";

  const numericEntries = Object.entries(summary?.numeric_summary || {});
  const numericHtml =
    numericEntries.length > 0
      ? `<section>
          <h2>Numeric Summary Statistics</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Column</th><th class="num">Unique</th><th class="num">Min</th><th class="num">Median</th><th class="num">Mean</th><th class="num">Std</th><th class="num">Max</th></tr></thead>
              <tbody>
                ${numericEntries
                  .map(
                    ([col, s]) => `<tr>
                      <td class="mono"><strong>${escapeHtml(col)}</strong></td>
                      <td class="num">${s.unique.toLocaleString()}</td>
                      <td class="num">${formatNum(s.min)}</td>
                      <td class="num">${formatNum(s.median)}</td>
                      <td class="num">${formatNum(s.mean)}</td>
                      <td class="num">${formatNum(s.std)}</td>
                      <td class="num">${formatNum(s.max)}</td>
                    </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </section>`
      : "";

  const sampleRows = summary?.sample_rows?.slice(0, 10) || [];
  const sampleCols = summary?.column_names?.slice(0, 14) || [];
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
      ? `<section><h2>Executed Model Metrics</h2><div class="grid">${metrics
          .map(
            (m) =>
              `<div class="card"><div class="label">${escapeHtml(m.label)}</div><div class="val">${escapeHtml(m.value)}</div></div>`,
          )
          .join("")}</div></section>`
      : "";

  const chartsHtml =
    images.length > 0
      ? `<section><h2>Generated Charts</h2><div class="charts">${images
          .map(
            (src, i) =>
              `<figure><img src="${src}" alt="Notebook output chart ${i + 1}" /><figcaption>Output plot ${i + 1}</figcaption></figure>`,
          )
          .join("")}</div></section>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    :root{--bg:#ffffff;--surface:#f8fafc;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--accent:#2563eb;--warn:#d97706;--ok:#16a34a}
    *{box-sizing:border-box}
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:1080px;margin:0 auto;padding:2rem 1.5rem;line-height:1.5;color:var(--text);background:var(--bg)}
    h1{font-size:1.7rem;margin:0 0 .25rem;letter-spacing:-.02em}
    h2{font-size:1.1rem;margin:2rem 0 .75rem;padding-bottom:.35rem;border-bottom:1px solid var(--border)}
    .meta{color:var(--muted);font-size:.88rem;margin:0 0 1.5rem}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.75rem}
    .card{border:1px solid var(--border);border-radius:10px;padding:.9rem;background:var(--surface)}
    .label{font-size:.7rem;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;font-weight:600}
    .val{font-size:1.25rem;font-weight:700;margin-top:.2rem}
    .callout{margin-top:1rem;padding:.85rem 1rem;border-radius:10px;border:1px solid #bfdbfe;background:#eff6ff;font-size:.9rem}
    .table-wrap{overflow-x:auto;border:1px solid var(--border);border-radius:10px}
    table{width:100%;border-collapse:collapse;font-size:.82rem}
    th,td{border-bottom:1px solid var(--border);padding:.55rem .7rem;text-align:left;vertical-align:middle}
    tr:last-child td{border-bottom:none}
    th{background:var(--surface);font-weight:600;color:#334155;white-space:nowrap}
    .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    .muted{color:var(--muted)}
    .italic{font-style:italic}
    .num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .badge{display:inline-block;margin-left:.35rem;padding:.1rem .4rem;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:.68rem;font-weight:600}
    .bar{height:5px;background:#e2e8f0;border-radius:999px;margin-top:4px;overflow:hidden;min-width:72px}
    .bar-fill{height:100%;border-radius:999px}
    .bar-fill.warn{background:var(--warn)}
    .bar-fill.ok{background:var(--ok)}
    .charts{display:grid;gap:1rem;margin-top:1rem}
    figure{margin:0;border:1px solid var(--border);border-radius:10px;padding:.75rem;background:#fff}
    img{max-width:100%;height:auto;display:block}
    figcaption{font-size:.78rem;color:var(--muted);margin-top:.4rem}
    footer{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--border);font-size:.78rem;color:var(--muted)}
    @media print{body{padding:0}.table-wrap{overflow:visible}}
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="meta">Notebook v${notebook.version} · Problem type: ${escapeHtml(String(notebook.notebook_metadata?.problem_type || summary?.problem_type || "auto").replace(/_/g, " "))} · Generated ${escapeHtml(generatedAt)}</p>
  ${
    summary
      ? `<section>
          <h2>Dataset Overview &amp; Quality</h2>
          <div class="grid">
            <div class="card"><div class="label">Rows</div><div class="val">${summary.rows.toLocaleString()}</div></div>
            <div class="card"><div class="label">Columns</div><div class="val">${summary.columns.toLocaleString()}</div></div>
            <div class="card"><div class="label">Completeness</div><div class="val">${completenessPct.toFixed(1)}%</div></div>
            <div class="card"><div class="label">Missing Cells</div><div class="val">${totalMissing.toLocaleString()}</div></div>
            <div class="card"><div class="label">Domain</div><div class="val">${escapeHtml((summary.domain || "tabular").replace(/_/g, " "))}</div></div>
            <div class="card"><div class="label">Target</div><div class="val mono">${escapeHtml(targetCol)}</div></div>
          </div>
          ${targetReason ? `<div class="callout"><strong>AI Target Rationale:</strong> ${escapeHtml(targetReason)}</div>` : ""}
        </section>`
      : ""
  }
  ${
    schemaRows
      ? `<section>
          <h2>Column Schema &amp; Cleaning Recommendations</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Column</th><th>Type</th><th class="num">Missing</th><th>Recommended Action</th></tr></thead>
              <tbody>${schemaRows}</tbody>
            </table>
          </div>
        </section>`
      : ""
  }
  ${numericHtml}
  ${sampleHtml}
  ${metricsHtml}
  ${chartsHtml}
  <footer>Exported from Omnix (AI Data Science &amp; ML Notebook Platform). Use your browser's Print → Save as PDF for PDF export.</footer>
</body>
</html>`;
}
