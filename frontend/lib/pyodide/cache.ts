/**
 * Persistent browser-side IndexedDB cache for Pyodide runtime assets,
 * Python wheels (scipy, seaborn, joblib, etc.), and mounted datasets.
 *
 * Gracefully no-ops during SSR, private browsing, or storage quota errors.
 */

const DB_NAME = "omnix-pyodide-cache";
const DB_VERSION = 1;
const STORE_ASSETS = "assets";
const STORE_DATASETS = "datasets";
const MAX_ASSET_BYTES = 64 * 1024 * 1024; // 64 MiB safety cap per cached artifact
const MAX_DATASET_BYTES = 32 * 1024 * 1024; // 32 MiB safety cap per cached dataset

type CachedAssetRecord = {
  url: string;
  version: string;
  contentType: string;
  bytes: ArrayBuffer;
  updatedAt: number;
};

type CachedDatasetRecord = {
  key: string;
  fileName: string;
  bytes: ArrayBuffer;
  updatedAt: number;
};

let dbPromise: Promise<IDBDatabase | null> | null = null;
let fetchInterceptorInstalled = false;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_ASSETS)) {
          db.createObjectStore(STORE_ASSETS, { keyPath: "url" });
        }
        if (!db.objectStoreNames.contains(STORE_DATASETS)) {
          db.createObjectStore(STORE_DATASETS, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function getCachedAsset(
  url: string,
  expectedVersion: string,
): Promise<CachedAssetRecord | null> {
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_ASSETS, "readonly");
      const req = tx.objectStore(STORE_ASSETS).get(url);
      req.onsuccess = () => {
        const rec = req.result as CachedAssetRecord | undefined;
        if (!rec || rec.version !== expectedVersion || !rec.bytes) {
          resolve(null);
          return;
        }
        resolve(rec);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putCachedAsset(
  url: string,
  version: string,
  contentType: string,
  bytes: ArrayBuffer,
): Promise<void> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_ASSET_BYTES) return;
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_ASSETS, "readwrite");
      const record: CachedAssetRecord = {
        url,
        version,
        contentType,
        bytes,
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_ASSETS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCachedDataset(
  key: string,
): Promise<Uint8Array | null> {
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, "readonly");
      const req = tx.objectStore(STORE_DATASETS).get(key);
      req.onsuccess = () => {
        const rec = req.result as CachedDatasetRecord | undefined;
        if (!rec?.bytes) {
          resolve(null);
          return;
        }
        resolve(new Uint8Array(rec.bytes));
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putCachedDataset(
  key: string,
  fileName: string,
  bytes: Uint8Array,
): Promise<void> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_DATASET_BYTES) return;
  const db = await openCacheDb();
  if (!db) return;

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATASETS, "readwrite");
      const record: CachedDatasetRecord = {
        key,
        fileName,
        bytes: copy.buffer,
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_DATASETS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function isCacheablePyodideUrl(url: string, pyodideCdnPrefix: string): boolean {
  if (url.startsWith(pyodideCdnPrefix)) return true;
  if (
    url.startsWith("https://files.pythonhosted.org/packages/") &&
    url.endsWith(".whl")
  ) {
    return true;
  }
  return false;
}

/**
 * Intercept `fetch` strictly for Pyodide CDN artifacts and PyPI `.whl` files
 * so repeat loads serve directly from IndexedDB.
 */
export function installPyodideFetchCache(
  pyodideCdnPrefix: string,
  pyodideVersion: string,
): void {
  if (typeof window === "undefined" || fetchInterceptorInstalled) return;
  if (typeof window.fetch !== "function") return;
  fetchInterceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method || "GET").toUpperCase();
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (method !== "GET" || !isCacheablePyodideUrl(url, pyodideCdnPrefix)) {
      return originalFetch(input, init);
    }

    const cached = await getCachedAsset(url, pyodideVersion);
    if (cached) {
      return new Response(cached.bytes.slice(0), {
        status: 200,
        headers: {
          "Content-Type":
            cached.contentType ||
            (url.endsWith(".wasm")
              ? "application/wasm"
              : "application/octet-stream"),
          "X-Omnix-Pyodide-Cache": "HIT",
        },
      });
    }

    const response = await originalFetch(input, init);
    if (response.ok) {
      const contentType =
        response.headers.get("Content-Type") || "application/octet-stream";
      response
        .clone()
        .arrayBuffer()
        .then((buf) => putCachedAsset(url, pyodideVersion, contentType, buf))
        .catch(() => {});
    }
    return response;
  };
}

export async function clearPyodideCache(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_ASSETS, STORE_DATASETS], "readwrite");
      tx.objectStore(STORE_ASSETS).clear();
      tx.objectStore(STORE_DATASETS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
