"use client";

export interface DiffLine {
  type: "same" | "add" | "remove";
  text: string;
}

/**
 * Lightweight line-level LCS diff for notebook version comparison and AI heal previews.
 */
export function computeLineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const m = a.length;
  const n = b.length;

  // Guard against huge cells: fall back to a simple block diff
  if (m * n > 25000) {
    return [
      ...a.map((text) => ({ type: "remove" as const, text })),
      ...b.map((text) => ({ type: "add" as const, text })),
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      lines.push({ type: "same", text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: "remove", text: a[i] });
      i += 1;
    } else {
      lines.push({ type: "add", text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    lines.push({ type: "remove", text: a[i] });
    i += 1;
  }
  while (j < n) {
    lines.push({ type: "add", text: b[j] });
    j += 1;
  }
  return lines;
}

export function LineDiffView({
  before,
  after,
  beforeLabel = "Before",
  afterLabel = "After",
}: {
  before: string;
  after: string;
  beforeLabel?: string;
  afterLabel?: string;
}) {
  const lines = computeLineDiff(before, after);
  const changedCount = lines.filter((l) => l.type !== "same").length;

  return (
    <div className="overflow-hidden rounded-md border bg-background text-[11px] font-mono">
      <div className="flex items-center justify-between border-b bg-muted/50 px-2.5 py-1 text-muted-foreground">
        <span>
          {beforeLabel} → {afterLabel}
        </span>
        <span>{changedCount} changed line(s)</span>
      </div>
      <div className="max-h-72 overflow-auto p-1">
        {lines.map((line, idx) => (
          <div
            key={`${idx}-${line.type}-${line.text.slice(0, 12)}`}
            className={
              line.type === "add"
                ? "whitespace-pre-wrap bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300"
                : line.type === "remove"
                  ? "whitespace-pre-wrap bg-destructive/10 px-2 py-0.5 text-destructive"
                  : "whitespace-pre-wrap px-2 py-0.5 text-muted-foreground"
            }
          >
            <span className="mr-2 inline-block w-3 select-none opacity-70">
              {line.type === "add" ? "+" : line.type === "remove" ? "-" : " "}
            </span>
            {line.text || " "}
          </div>
        ))}
      </div>
    </div>
  );
}
