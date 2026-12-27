/**
 * Browser-side Pyodide WebAssembly sandbox runner.
 * Zero backend RCE risk and zero GPU cost — executes Python ML cells directly in the user's browser.
 */

export type ExtractedMetric = {
  label: string;
  value: string;
};

export type CellTable = {
  columns: string[];
  index: string[];
  rows: Array<Array<string | number | boolean | null>>;
  indexName?: string | null;
  totalRows: number;
  totalCols: number;
  truncated: boolean;
  kind: "dataframe" | "series";
};

export type CellExecutionResult = {
  stdout: string;
  stderr: string;
  images: string[]; // base64 PNG data URIs
  tables: CellTable[];
  error: string | null;
  durationMs: number;
  metrics: ExtractedMetric[];
};

type PyodideInterface = {
  loadPackage: (packages: string[] | string) => Promise<void>;
  runPythonAsync: (code: string) => Promise<unknown>;
  FS: {
    writeFile: (path: string, data: Uint8Array | string) => void;
    analyzePath?: (path: string) => { exists: boolean };
  };
  globals: {
    set: (name: string, value: unknown) => void;
    get: (name: string) => unknown;
  };
};

declare global {
  interface Window {
    loadPyodide?: (options?: {
      indexURL?: string;
    }) => Promise<PyodideInterface>;
  }
}

import {
  clearPyodideCache,
  getCachedDataset,
  installPyodideFetchCache,
  putCachedDataset,
} from "./cache";

export { clearPyodideCache };

const PYODIDE_VERSION = "v0.27.4";
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;

/** Pyodide built-in package map: python import name -> Pyodide package name. */
const BUILTIN_IMPORT_MAP: Record<string, string> = {
  numpy: "numpy",
  np: "numpy",
  pandas: "pandas",
  pd: "pandas",
  sklearn: "scikit-learn",
  matplotlib: "matplotlib",
  scipy: "scipy",
  joblib: "joblib",
  statsmodels: "statsmodels",
  openpyxl: "openpyxl",
  xlrd: "xlrd",
  PIL: "Pillow",
  xgboost: "xgboost",
  lightgbm: "lightgbm",
  nltk: "nltk",
  yaml: "pyyaml",
};

/** Pure-Python packages installable on-demand via micropip. */
const MICROPIP_PACKAGES = new Set<string>([
  "seaborn",
  "plotly",
  "imbalanced-learn",
  "imblearn",
  "tabulate",
]);

let pyodidePromise: Promise<PyodideInterface> | null = null;
const loadedOrAttemptedPackages = new Set<string>();
const mountedDatasetKeys = new Set<string>();

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (window.loadPyodide) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load Pyodide script")),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Pyodide script"));
    document.head.appendChild(script);
  });
}

export async function getPyodide(
  onStatus?: (message: string) => void,
): Promise<PyodideInterface> {
  if (pyodidePromise) return pyodidePromise;

  pyodidePromise = (async () => {
    installPyodideFetchCache(PYODIDE_CDN, PYODIDE_VERSION);
    onStatus?.("Loading Python WebAssembly runtime (cached locally)...");
    await loadScript(`${PYODIDE_CDN}pyodide.js`);
    if (!window.loadPyodide) {
      throw new Error("Pyodide runtime failed to initialize");
    }
    const pyodide = await window.loadPyodide({ indexURL: PYODIDE_CDN });

    onStatus?.("Loading pandas, numpy, scikit-learn, scipy & matplotlib...");
    const corePackages = [
      "numpy",
      "pandas",
      "scikit-learn",
      "matplotlib",
      "scipy",
      "joblib",
      "micropip",
    ];
    await pyodide.loadPackage(corePackages);
    for (const pkg of corePackages) {
      loadedOrAttemptedPackages.add(pkg);
    }

    // Configure non-interactive matplotlib backend for inline PNG capture
    await pyodide.runPythonAsync(`
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import io, base64, sys, traceback
`);
    onStatus?.("Sandbox ready");
    return pyodide;
  })().catch((err) => {
    pyodidePromise = null;
    loadedOrAttemptedPackages.clear();
    mountedDatasetKeys.clear();
    throw err;
  });

  return pyodidePromise;
}

/**
 * Write the project's dataset bytes into Pyodide's virtual working directory
 * so `pd.read_csv("<file_name>")` and `pd.read_excel("<file_name>")` work offline.
 */
export async function mountDatasetInPyodide(
  datasetKey: string,
  fileName: string,
  fetchBytes: () => Promise<Uint8Array>,
  onStatus?: (message: string) => void,
): Promise<void> {
  const safeName = fileName.replace(/^.*[\\/]/, "").trim();
  if (!safeName) return;

  const pyodide = await getPyodide(onStatus);
  if (mountedDatasetKeys.has(datasetKey)) {
    const exists = pyodide.FS.analyzePath?.(safeName)?.exists ?? true;
    if (exists) return;
  }

  const cachedBytes = await getCachedDataset(datasetKey);
  if (cachedBytes) {
    onStatus?.(`Restored ${safeName} from browser cache...`);
    pyodide.FS.writeFile(safeName, cachedBytes);
    mountedDatasetKeys.add(datasetKey);
    return;
  }

  onStatus?.(`Mounting dataset ${safeName}...`);
  const bytes = await fetchBytes();
  pyodide.FS.writeFile(safeName, bytes);
  mountedDatasetKeys.add(datasetKey);
  void putCachedDataset(datasetKey, safeName, bytes);
}

function detectImportedPackages(code: string): {
  builtins: string[];
  micropip: string[];
} {
  const builtins = new Set<string>();
  const micropip = new Set<string>();
  const importRe = /^\s*(?:import|from)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;

  for (const match of code.matchAll(importRe)) {
    const mod = match[1];
    if (!mod) continue;
    const builtin = BUILTIN_IMPORT_MAP[mod];
    if (builtin && !loadedOrAttemptedPackages.has(builtin)) {
      builtins.add(builtin);
    } else if (
      MICROPIP_PACKAGES.has(mod) &&
      !loadedOrAttemptedPackages.has(mod)
    ) {
      micropip.add(mod === "imblearn" ? "imbalanced-learn" : mod);
    }
  }

  return {
    builtins: Array.from(builtins),
    micropip: Array.from(micropip),
  };
}

async function ensureCellPackagesLoaded(
  pyodide: PyodideInterface,
  code: string,
  onStatus?: (message: string) => void,
): Promise<void> {
  const { builtins, micropip } = detectImportedPackages(code);

  for (const pkg of builtins) {
    loadedOrAttemptedPackages.add(pkg);
    try {
      onStatus?.(`Loading package ${pkg}...`);
      await pyodide.loadPackage(pkg);
    } catch {
      // Package may not have a wheel in this Pyodide build; let cell import report clearly.
    }
  }

  for (const pkg of micropip) {
    loadedOrAttemptedPackages.add(pkg);
    try {
      onStatus?.(`Installing ${pkg} in browser...`);
      pyodide.globals.set("__omnix_pkg__", pkg);
      await pyodide.runPythonAsync(`
import micropip
await micropip.install(__omnix_pkg__, deps=True)
`);
    } catch {
      // Allow Python traceback to show if micropip installation fails offline.
    }
  }
}

export function extractMetricsFromOutput(text: string): ExtractedMetric[] {
  if (!text) return [];
  const patterns: Array<{ label: string; regex: RegExp }> = [
    {
      label: "Accuracy",
      regex: /accuracy[:\s=]+([0-9]+(?:\.[0-9]+)?%?)/i,
    },
    {
      label: "R²",
      regex: /\b(?:r2|r\^2|r²)(?:\s*score)?[:\s=]+(-?[0-9]+(?:\.[0-9]+)?)/i,
    },
    { label: "RMSE", regex: /\brmse[:\s=]+([0-9]+(?:\.[0-9]+)?)/i },
    { label: "MAE", regex: /\bmae[:\s=]+([0-9]+(?:\.[0-9]+)?)/i },
    { label: "F1", regex: /\bf1(?:\s*score)?[:\s=]+([0-9]+(?:\.[0-9]+)?)/i },
    {
      label: "ROC-AUC",
      regex: /\b(?:roc[_\s-]*auc|auc)[:\s=]+([0-9]+(?:\.[0-9]+)?)/i,
    },
  ];

  const found: ExtractedMetric[] = [];
  for (const { label, regex } of patterns) {
    const match = text.match(regex);
    if (match?.[1]) {
      found.push({ label, value: match[1] });
    }
  }
  return found;
}

export async function runNotebookCell(
  code: string,
  onStatus?: (message: string) => void,
): Promise<CellExecutionResult> {
  const started = performance.now();
  const pyodide = await getPyodide(onStatus);

  // Strip IPython magics / shell commands that cannot run in Pyodide
  const cleanedCode = code
    .split("\n")
    .map((line) =>
      line.trimStart().startsWith("%") || line.trimStart().startsWith("!")
        ? `# ${line}`
        : line,
    )
    .join("\n");

  await ensureCellPackagesLoaded(pyodide, cleanedCode, onStatus);

  pyodide.globals.set("__omnix_user_code__", cleanedCode);

  const rawJson = (await pyodide.runPythonAsync(`
import ast, io, json, math, base64, traceback, contextlib, warnings
import matplotlib.pyplot as plt

warnings.filterwarnings(
    "ignore",
    message=".*FigureCanvasAgg is non-interactive.*",
    category=UserWarning,
)

_stdout = io.StringIO()
_stderr = io.StringIO()
_error = None
_images = []
_tables = []

def _omnix_serialize_val(v):
    if v is None:
        return None
    try:
        import pandas as _pd
        if _pd.isna(v):
            return None
    except Exception:
        pass
    if isinstance(v, bool):
        return bool(v)
    if isinstance(v, (int,)):
        return int(v)
    if isinstance(v, (float,)):
        if math.isnan(v) or math.isinf(v):
            return None
        return round(float(v), 6)
    # numpy scalars
    if hasattr(v, "item"):
        try:
            return _omnix_serialize_val(v.item())
        except Exception:
            pass
    return str(v)

def _omnix_extract_table(obj):
    try:
        import pandas as _pd
        is_df = isinstance(obj, _pd.DataFrame)
        is_series = isinstance(obj, _pd.Series)
        if not is_df and not is_series:
            return None
        kind = "dataframe" if is_df else "series"
        if is_series:
            col_name = str(obj.name) if obj.name is not None else "value"
            df = obj.to_frame(name=col_name)
        else:
            df = obj
        total_rows = int(df.shape[0])
        total_cols = int(df.shape[1])
        max_rows = 50
        max_cols = 20
        sliced = df.iloc[:max_rows, :max_cols]
        columns = [str(c) for c in sliced.columns]
        index = [str(i) for i in sliced.index]
        rows = [[_omnix_serialize_val(val) for val in row] for row in sliced.values.tolist()]
        index_name = str(df.index.name) if df.index.name is not None else None
        return {
            "columns": columns,
            "index": index,
            "rows": rows,
            "indexName": index_name,
            "totalRows": total_rows,
            "totalCols": total_cols,
            "truncated": total_rows > max_rows or total_cols > max_cols,
            "kind": kind,
        }
    except Exception:
        return None

plt.close("all")
try:
    with contextlib.redirect_stdout(_stdout), contextlib.redirect_stderr(_stderr):
        _tree = ast.parse(__omnix_user_code__, filename="<cell>", mode="exec")
        if _tree.body and isinstance(_tree.body[-1], ast.Expr):
            _last_expr = ast.Expression(_tree.body.pop().value)
            if _tree.body:
                exec(compile(_tree, "<cell>", "exec"), globals())
            _result = eval(compile(_last_expr, "<cell>", "eval"), globals())
            if _result is not None:
                _tbl = _omnix_extract_table(_result)
                if _tbl is not None:
                    _tables.append(_tbl)
                elif hasattr(_result, "to_string"):
                    try:
                        print(_result.to_string(max_rows=20, max_cols=20))
                    except TypeError:
                        print(_result.to_string())
                else:
                    print(repr(_result))
        else:
            exec(compile(_tree, "<cell>", "exec"), globals())
    for num in plt.get_fignums():
        fig = plt.figure(num)
        buf = io.BytesIO()
        fig.savefig(buf, format="png", bbox_inches="tight", dpi=110)
        buf.seek(0)
        _images.append("data:image/png;base64," + base64.b64encode(buf.read()).decode("ascii"))
    plt.close("all")
except Exception:
    _error = traceback.format_exc()

json.dumps({
    "stdout": _stdout.getvalue(),
    "stderr": _stderr.getvalue(),
    "images": _images,
    "tables": _tables,
    "error": _error,
})
`)) as string;

  const parsed = JSON.parse(rawJson) as {
    stdout: string;
    stderr: string;
    images: string[];
    tables?: CellTable[];
    error: string | null;
  };

  return {
    stdout: parsed.stdout,
    stderr: parsed.stderr,
    images: parsed.images,
    tables: parsed.tables ?? [],
    error: parsed.error,
    durationMs: Math.round(performance.now() - started),
    metrics: extractMetricsFromOutput(parsed.stdout),
  };
}
