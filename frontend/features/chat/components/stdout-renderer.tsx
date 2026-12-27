"use client";

type StdoutBlock =
  | { type: "text"; content: string }
  | {
      type: "series";
      indexName: string | null;
      seriesName: string;
      dtype: string;
      rows: Array<{
        label: string;
        value: string;
        numericValue: number | null;
      }>;
    }
  | {
      type: "df-info";
      summary: string | null;
      columnsHeader: string | null;
      dtypes: string | null;
      memory: string | null;
      rows: Array<{
        idx: string;
        column: string;
        nonNull: string;
        dtype: string;
      }>;
    };

const SERIES_FOOTER_RE = /^Name:\s*(.+?),\s*dtype:\s*(.+)$/;
const SERIES_ROW_RE = /^(\S.*?)\s{2,}(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)\s*$/i;
const DF_INFO_ROW_RE = /^\s*(\d+)\s+(\S.*?)\s{2,}(\d+\s+non-null)\s+(\S+)\s*$/;

function parseStdoutBlocks(rawStdout: string): StdoutBlock[] {
  const lines = rawStdout.replace(/\r\n/g, "\n").split("\n");
  const blocks: StdoutBlock[] = [];
  let textBuf: string[] = [];

  const flushText = () => {
    const joined = textBuf.join("\n").replace(/^\n+|\n+$/g, "");
    if (joined.length > 0) {
      blocks.push({ type: "text", content: joined });
    }
    textBuf = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // 1. pandas DataFrame.info() block
    if (trimmed === "<class 'pandas.core.frame.DataFrame'>") {
      let j = i + 1;
      let summary: string | null = null;
      let columnsHeader: string | null = null;
      let dtypes: string | null = null;
      let memory: string | null = null;
      const rows: Array<{
        idx: string;
        column: string;
        nonNull: string;
        dtype: string;
      }> = [];

      while (j < lines.length) {
        const cur = lines[j];
        const curTrim = cur.trim();
        if (curTrim.startsWith("RangeIndex:") || curTrim.startsWith("Index:")) {
          summary = curTrim;
        } else if (curTrim.startsWith("Data columns")) {
          columnsHeader = curTrim.replace(/:$/, "");
        } else if (curTrim.startsWith("dtypes:")) {
          dtypes = curTrim.replace(/^dtypes:\s*/, "");
        } else if (curTrim.startsWith("memory usage:")) {
          memory = curTrim.replace(/^memory usage:\s*/, "");
          j++;
          // Drop stray `None` printed by `print(df.info())`.
          if (j < lines.length && lines[j].trim() === "None") {
            j++;
          }
          break;
        } else {
          const m = cur.match(DF_INFO_ROW_RE);
          if (m) {
            rows.push({
              idx: m[1],
              column: m[2].trim(),
              nonNull: m[3].trim(),
              dtype: m[4].trim(),
            });
          }
        }
        j++;
      }

      if (memory || rows.length > 0) {
        flushText();
        blocks.push({
          type: "df-info",
          summary,
          columnsHeader,
          dtypes,
          memory,
          rows,
        });
        i = j;
        continue;
      }
    }

    // 2. pandas Series / value_counts() block ending with `Name: ..., dtype: ...`
    const footerMatch = trimmed.match(SERIES_FOOTER_RE);
    if (footerMatch && textBuf.length > 0) {
      const seriesRows: Array<{
        label: string;
        value: string;
        numericValue: number | null;
      }> = [];
      let k = textBuf.length - 1;
      while (k >= 0) {
        const rowMatch = textBuf[k].match(SERIES_ROW_RE);
        if (!rowMatch) break;
        const val = rowMatch[2];
        const num = Number(val);
        seriesRows.unshift({
          label: rowMatch[1].trim(),
          value: val,
          numericValue: Number.isFinite(num) ? num : null,
        });
        k--;
      }

      if (seriesRows.length > 0) {
        let indexName: string | null = null;
        if (
          k >= 0 &&
          textBuf[k].trim().length > 0 &&
          textBuf[k].trim().length <= 48 &&
          !textBuf[k].trim().startsWith("[") &&
          !textBuf[k].trim().includes("  ")
        ) {
          indexName = textBuf[k].trim();
          k--;
        }

        textBuf = textBuf.slice(0, k + 1);
        flushText();
        blocks.push({
          type: "series",
          indexName,
          seriesName: footerMatch[1].trim(),
          dtype: footerMatch[2].trim(),
          rows: seriesRows,
        });
        i++;
        continue;
      }
    }

    // Insert clean spacing after `[N rows x M columns]` before next block.
    textBuf.push(line);
    if (
      /^\[\d+\s+rows?\s+x\s+\d+\s+columns?\]$/.test(trimmed) &&
      i + 1 < lines.length &&
      lines[i + 1].trim() !== ""
    ) {
      textBuf.push("");
    }
    i++;
  }

  flushText();
  return blocks;
}

export function StdoutRenderer({ stdout }: { stdout: string }) {
  const blocks = parseStdoutBlocks(stdout);

  return (
    <div className="space-y-2.5">
      {blocks.map((block, idx) => {
        if (block.type === "df-info") {
          return (
            <div
              key={`df-info-${idx}-${block.rows.length}`}
              className="overflow-hidden rounded-lg border border-border/80 bg-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5 text-[11px]">
                <span className="font-semibold text-foreground">
                  DataFrame Info
                  {block.columnsHeader ? ` · ${block.columnsHeader}` : ""}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
                  {block.summary && <span>{block.summary}</span>}
                  {block.memory && (
                    <span className="rounded bg-secondary px-1.5 py-0.5 text-secondary-foreground">
                      {block.memory}
                    </span>
                  )}
                </div>
              </div>
              {block.rows.length > 0 && (
                <div className="max-h-64 overflow-auto overscroll-x-contain">
                  <table className="w-full min-w-max border-collapse text-left font-mono text-[11px] tabular-nums">
                    <thead className="sticky top-0 bg-muted/60 text-[10.5px] text-muted-foreground">
                      <tr>
                        <th className="w-10 border-b px-2.5 py-1.5 font-medium">
                          #
                        </th>
                        <th className="border-b px-2.5 py-1.5 font-medium">
                          Column
                        </th>
                        <th className="border-b px-2.5 py-1.5 font-medium">
                          Non-Null
                        </th>
                        <th className="border-b px-2.5 py-1.5 text-right font-medium">
                          Dtype
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {block.rows.map((r) => (
                        <tr
                          key={`${r.idx}-${r.column}`}
                          className="border-b border-border/50 last:border-b-0 hover:bg-muted/30"
                        >
                          <td className="px-2.5 py-1 text-muted-foreground">
                            {r.idx}
                          </td>
                          <td className="px-2.5 py-1 font-medium text-foreground">
                            {r.column}
                          </td>
                          <td className="px-2.5 py-1 text-muted-foreground">
                            {r.nonNull}
                          </td>
                          <td className="px-2.5 py-1 text-right">
                            <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] text-secondary-foreground">
                              {r.dtype}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {block.dtypes && (
                <div className="border-t bg-muted/25 px-3 py-1 font-mono text-[10.5px] text-muted-foreground">
                  dtypes: {block.dtypes}
                </div>
              )}
            </div>
          );
        }

        if (block.type === "series") {
          const allPositive =
            block.rows.length > 0 &&
            block.rows.every(
              (r) => r.numericValue !== null && r.numericValue >= 0,
            );
          const total = allPositive
            ? block.rows.reduce((sum, r) => sum + (r.numericValue ?? 0), 0)
            : 0;
          const showBars = allPositive && total > 0 && block.rows.length <= 12;

          return (
            <div
              key={`series-${idx}-${block.seriesName}`}
              className="overflow-hidden rounded-lg border border-border/80 bg-card"
            >
              <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-1.5 text-[11px]">
                <span className="font-mono font-semibold text-foreground">
                  {block.indexName || block.seriesName}
                </span>
                <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-secondary-foreground">
                  {block.seriesName} · {block.dtype}
                </span>
              </div>
              <div className="max-h-64 overflow-auto overscroll-x-contain">
                <table className="w-full min-w-max border-collapse text-left font-mono text-[11px] tabular-nums">
                  <tbody>
                    {block.rows.map((r) => {
                      const pct =
                        showBars && r.numericValue !== null
                          ? Math.max(
                              0,
                              Math.min(100, (r.numericValue / total) * 100),
                            )
                          : 0;
                      const formattedValue =
                        r.numericValue !== null && /^\d+$/.test(r.value)
                          ? r.numericValue.toLocaleString()
                          : r.value;
                      return (
                        <tr
                          key={`${r.label}-${r.value}`}
                          className="border-b border-border/50 last:border-b-0 hover:bg-muted/30"
                        >
                          <td className="px-3 py-1.5 font-medium text-foreground">
                            {r.label}
                          </td>
                          {showBars && (
                            <td className="w-32 px-2 py-1.5 sm:w-44">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-primary/80"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                          )}
                          <td className="px-3 py-1.5 text-right text-foreground">
                            {formattedValue}
                            {showBars && (
                              <span className="ml-2 text-[10px] text-muted-foreground">
                                {pct.toFixed(1)}%
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        return (
          <pre
            key={`text-${idx}-${block.content.slice(0, 16)}`}
            className="max-h-96 min-w-0 overflow-auto rounded-md border border-border/60 bg-muted/35 px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre tabular-nums text-foreground"
          >
            {block.content}
          </pre>
        );
      })}
    </div>
  );
}
