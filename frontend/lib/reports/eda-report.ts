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
  const title = escapeHtml(
    notebook.notebook_metadata?.source_dataset
      ? `Omnix EDA Report — ${notebook.notebook_metadata.source_dataset}`
      : `Omnix Notebook v${notebook.version} Report`,
  );
  const generatedAt = new Date().toLocaleString();
  const summary = dataset?.summary;

  const missingRows = summary
    ? Object.entries(summary.missing_values || {})
        .filter(([, count]) => count > 0)
        .map(
          ([col, count]) =>
            `<tr><td>${escapeHtml(col)}</td><td>${escapeHtml(summary.column_types?.[col] || "unknown")}</td><td>${count}</td></tr>`,
        )
        .join("")
    : "";

  const metricsHtml =
    metrics.length > 0
      ? `<section><h2>Model Metrics</h2><div class="grid">${metrics
          .map(
            (m) =>
              `<div class="card"><div class="label">${escapeHtml(m.label)}</div><div class="val">${escapeHtml(m.value)}</div></div>`,
          )
          .join("")}</div></section>`
      : "";

  const chartsHtml =
    images.length > 0
      ? `<section><h2>Charts</h2><div class="charts">${images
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
    body{font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:0 auto;padding:2rem;line-height:1.5;color:#111827;background:#ffffff}
    h1{font-size:1.75rem;margin-bottom:.25rem}
    h2{font-size:1.15rem;margin-top:2rem;border-bottom:1px solid #e5e7eb;padding-bottom:.35rem}
    .meta{color:#6b7280;font-size:.9rem;margin-bottom:1.5rem}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.75rem;margin-top:.75rem}
    .card{border:1px solid #e5e7eb;border-radius:10px;padding:.85rem;background:#f9fafb}
    .label{font-size:.75rem;color:#6b7280;text-transform:uppercase;letter-spacing:.04em}
    .val{font-size:1.25rem;font-weight:700;margin-top:.2rem}
    table{width:100%;border-collapse:collapse;margin-top:.75rem;font-size:.9rem}
    th,td{border:1px solid #e5e7eb;padding:.5rem .75rem;text-align:left}
    th{background:#f3f4f6}
    .charts{display:grid;gap:1rem;margin-top:1rem}
    figure{margin:0;border:1px solid #e5e7eb;border-radius:10px;padding:.75rem;background:#fff}
    img{max-width:100%;height:auto;display:block}
    figcaption{font-size:.8rem;color:#6b7280;margin-top:.4rem}
    footer{margin-top:3rem;padding-top:1rem;border-top:1px solid #e5e7eb;font-size:.8rem;color:#6b7280}
    @media print{body{padding:0}}
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="meta">Notebook v${notebook.version} · Problem type: ${escapeHtml(String(notebook.notebook_metadata?.problem_type || summary?.problem_type || "auto"))} · Generated ${escapeHtml(generatedAt)}</p>
  ${
    summary
      ? `<section><h2>Dataset Overview</h2><div class="grid">
          <div class="card"><div class="label">Rows</div><div class="val">${summary.rows.toLocaleString()}</div></div>
          <div class="card"><div class="label">Columns</div><div class="val">${summary.columns}</div></div>
          <div class="card"><div class="label">Domain</div><div class="val">${escapeHtml(summary.domain || "tabular")}</div></div>
          <div class="card"><div class="label">Target</div><div class="val">${escapeHtml(String(notebook.notebook_metadata?.target_column || "auto"))}</div></div>
        </div></section>`
      : ""
  }
  ${
    missingRows
      ? `<section><h2>Missing Values</h2><table><thead><tr><th>Column</th><th>Type</th><th>Missing</th></tr></thead><tbody>${missingRows}</tbody></table></section>`
      : ""
  }
  ${metricsHtml}
  ${chartsHtml}
  <footer>Exported from Omnix (AI Data Science &amp; ML Notebook Platform). Use your browser's Print → Save as PDF for PDF export.</footer>
</body>
</html>`;
}
