export interface MissingColumnInfo {
  column: string;
  count: number;
  pct: number;
  dtype: string;
}

export interface MissingDataSuggestion {
  id: string;
  label: string;
  hint: string;
  prompt: string;
}

export function getExcelColumnLetter(index: number): string {
  let result = "";
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function getMissingColumnsSummary(
  missingCounts: Record<string, number>,
  columnTypes: Record<string, string>,
  totalRows: number,
): MissingColumnInfo[] {
  return Object.entries(missingCounts)
    .filter(([, count]) => count > 0)
    .map(([column, count]) => ({
      column,
      count,
      pct: totalRows > 0 ? Math.round((count / totalRows) * 1000) / 10 : 0,
      dtype: columnTypes[column] || "unknown",
    }))
    .sort((a, b) => b.count - a.count);
}

function isNumericDtype(dtype?: string): boolean {
  const lower = (dtype ?? "").toLowerCase();
  return lower.includes("int") || lower.includes("float");
}

function isDatetimeDtype(dtype?: string): boolean {
  const lower = (dtype ?? "").toLowerCase();
  return lower.includes("date") || lower.includes("time");
}

export function getSuggestionsForColumn(
  info: MissingColumnInfo,
): MissingDataSuggestion[] {
  const { column, count, pct, dtype } = info;
  const statsText = `${count.toLocaleString()} missing (${pct}%, dtype: ${dtype})`;
  const suggestions: MissingDataSuggestion[] = [];

  if (pct >= 30) {
    suggestions.push({
      id: `${column}-high-miss`,
      label: "Flag vs drop column",
      hint: "High missingness — decide carefully",
      prompt: `Column \`${column}\` has ${statsText}. Because missingness is high, compare adding a missingness indicator flag vs imputing vs dropping it, and give me the exact updated Python code cell for my notebook.`,
    });
  }

  if (isNumericDtype(dtype)) {
    suggestions.push(
      {
        id: `${column}-knn`,
        label: "KNN / Iterative impute",
        hint: "Smart multivariate fill",
        prompt: `Find a better way to fill the empty values in numeric column \`${column}\` (${statsText}). Compare median imputation vs KNNImputer vs IterativeImputer using correlated columns, recommend the best one for this dataset, and give me the ready-to-paste notebook code cell.`,
      },
      {
        id: `${column}-groupby`,
        label: "Group-by median fill",
        hint: "Context-aware imputation",
        prompt: `Update my notebook strategy for missing values in \`${column}\` (${statsText}) using a group-by median imputation (pick the best categorical/grouping column from my dataset) with a global median fallback. Provide the updated notebook code.`,
      },
    );
  } else if (isDatetimeDtype(dtype)) {
    suggestions.push({
      id: `${column}-time`,
      label: "Forward-fill / interpolate",
      hint: "Preserve chronological order",
      prompt: `Suggest the best way to fill missing timestamps in \`${column}\` (${statsText}) without introducing leakage (e.g., forward-fill vs time interpolation vs dropping). Give me the updated notebook code cell.`,
    });
  } else {
    suggestions.push(
      {
        id: `${column}-unknown`,
        label: "Explicit 'Unknown' category",
        hint: "Preserves missing signal",
        prompt: `Find a smart way to handle missing values in categorical column \`${column}\` (${statsText}). Compare filling with mode vs an explicit 'Unknown' category vs predictive imputation, and give me the updated notebook code cell.`,
      },
      {
        id: `${column}-predictive`,
        label: "Predictive fill",
        hint: "Model-based imputation",
        prompt: `Can you suggest a creative, leakage-free way to fill the missing values in \`${column}\` (${statsText}) using the other features in my dataset (e.g., mode within a related group or a lightweight classifier)? Write the updated notebook code cell.`,
      },
    );
  }

  return suggestions;
}

export function buildOverallMissingDataPrompt(
  fileName: string,
  missingCols: MissingColumnInfo[],
  totalMissingRows: number,
  totalRows: number,
): string {
  const breakdown = missingCols
    .slice(0, 8)
    .map(
      (c) =>
        `- \`${c.column}\` (${c.dtype}): ${c.count.toLocaleString()} missing (${c.pct}%)`,
    )
    .join("\n");
  const extra =
    missingCols.length > 8
      ? `\n- ...and ${missingCols.length - 8} more column(s)`
      : "";

  return [
    `I'm inspecting \`${fileName}\` and found missing values in ${totalMissingRows.toLocaleString()} of ${totalRows.toLocaleString()} rows:`,
    breakdown + extra,
    "",
    "Suggest a smarter, leakage-free way to fill these empty values (better than blindly dropping rows or basic mean fill), explain why each strategy fits its column, and provide the updated preprocessing code cell for my notebook.",
  ].join("\n");
}

export function buildCleanedDataSyncPrompt(
  fileName: string,
  appliedEdits: number,
  deletedRows: number,
  addedRows: number,
  remainingMissingCount: number,
): string {
  const changes: string[] = [];
  if (appliedEdits > 0) changes.push(`${appliedEdits} cell edit(s)`);
  if (deletedRows > 0) changes.push(`${deletedRows} deleted row(s)`);
  if (addedRows > 0) changes.push(`${addedRows} added row(s)`);
  const changeText = changes.join(", ") || "manual updates";

  return remainingMissingCount === 0
    ? `I just edited \`${fileName}\` directly in the spreadsheet (${changeText}) and there are now 0 missing values left! Please review what I should simplify or update in my notebook's preprocessing pipeline.`
    : `I just edited \`${fileName}\` directly in the spreadsheet (${changeText}). There are still ${remainingMissingCount.toLocaleString()} missing cell(s) remaining. Suggest the best next step and notebook code to handle the rest cleanly.`;
}
