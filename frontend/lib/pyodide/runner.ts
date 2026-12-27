/**
 * Browser-side Pyodide WebAssembly sandbox runner.
 * Zero backend RCE risk and zero GPU cost — executes Python ML cells directly in the user's browser.
 */

export type ExtractedMetric = {
  label: string;
  value: string;
};

export type CellExecutionResult = {
  stdout: string;
  stderr: string;
  images: string[]; // base64 PNG data URIs
  error: string | null;
  durationMs: number;
  metrics: ExtractedMetric[];
};

type PyodideInterface = {
  loadPackage: (packages: string[]) => Promise<void>;
  runPythonAsync: (code: string) => Promise<unknown>;
  FS: {
    writeFile: (path: string, data: Uint8Array | string) => void;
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

const PYODIDE_VERSION = "v0.27.4";
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;

let pyodidePromise: Promise<PyodideInterface> | null = null;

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
    onStatus?.("Loading Python WebAssembly runtime...");
    await loadScript(`${PYODIDE_CDN}pyodide.js`);
    if (!window.loadPyodide) {
      throw new Error("Pyodide runtime failed to initialize");
    }
    const pyodide = await window.loadPyodide({ indexURL: PYODIDE_CDN });

    onStatus?.("Loading pandas, numpy, scikit-learn & matplotlib...");
    await pyodide.loadPackage([
      "numpy",
      "pandas",
      "scikit-learn",
      "matplotlib",
    ]);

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
    throw err;
  });

  return pyodidePromise;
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

  pyodide.globals.set("__omnix_user_code__", cleanedCode);

  const rawJson = (await pyodide.runPythonAsync(`
import io, json, base64, traceback, contextlib
import matplotlib.pyplot as plt

_stdout = io.StringIO()
_stderr = io.StringIO()
_error = None
_images = []

plt.close("all")
try:
    with contextlib.redirect_stdout(_stdout), contextlib.redirect_stderr(_stderr):
        exec(compile(__omnix_user_code__, "<cell>", "exec"), globals())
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
    "error": _error,
})
`)) as string;

  const parsed = JSON.parse(rawJson) as {
    stdout: string;
    stderr: string;
    images: string[];
    error: string | null;
  };

  return {
    stdout: parsed.stdout,
    stderr: parsed.stderr,
    images: parsed.images,
    error: parsed.error,
    durationMs: Math.round(performance.now() - started),
    metrics: extractMetricsFromOutput(parsed.stdout),
  };
}
