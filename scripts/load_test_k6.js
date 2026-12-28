import http from "k6/http";
import { check, sleep } from "k6";

// Staging Load Test Suite (Required before production deployment)
// Usage:
//   BASE_URL=https://api.staging.example.com AUTH_TOKEN=<jwt> PROJECT_ID=<uuid> k6 run scripts/load_test_k6.js
export const options = {
  scenarios: {
    public_gallery: {
      executor: "constant-vus",
      vus: 20,
      duration: "30s",
      exec: "hitGallery",
    },
    workspace_reads: {
      executor: "constant-vus",
      vus: 30,
      duration: "30s",
      exec: "hitWorkspaceReads",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{endpoint:gallery}": ["p(95)<250"],
    "http_req_duration{endpoint:rows}": ["p(95)<300"],
    "http_req_duration{endpoint:eda}": ["p(95)<500"],
    "http_req_duration{endpoint:summary}": ["p(95)<250"],
    "http_req_duration{endpoint:notebooks}": ["p(95)<250"],
  },
};

const BASE_URL = (__ENV.BASE_URL || "http://localhost:8000").replace(/\/$/, "");
const AUTH_TOKEN = __ENV.AUTH_TOKEN || "";
const PROJECT_ID = __ENV.PROJECT_ID || "";

export function hitGallery() {
  const res = http.get(`${BASE_URL}/notebook/gallery?limit=24`, {
    tags: { endpoint: "gallery" },
  });
  check(res, {
    "gallery 200": (r) => r.status === 200,
    "gallery s-maxage header": (r) =>
      String(r.headers["Cache-Control"] || "").includes("s-maxage=60"),
  });
  sleep(0.5);
}

export function hitWorkspaceReads() {
  if (!AUTH_TOKEN || !PROJECT_ID) {
    sleep(1);
    return;
  }
  const headers = { Authorization: `Bearer ${AUTH_TOKEN}` };
  const summary = http.get(`${BASE_URL}/datasets/${PROJECT_ID}/summary`, {
    headers,
    tags: { endpoint: "summary" },
  });
  check(summary, { "summary 200": (r) => r.status === 200 });

  const notebooks = http.get(`${BASE_URL}/notebook/project/${PROJECT_ID}`, {
    headers,
    tags: { endpoint: "notebooks" },
  });
  check(notebooks, { "notebooks 200": (r) => r.status === 200 });

  const rows = http.get(
    `${BASE_URL}/datasets/${PROJECT_ID}/rows?page=1&page_size=50`,
    { headers, tags: { endpoint: "rows" } },
  );
  check(rows, { "rows 200": (r) => r.status === 200 });

  const eda = http.get(
    `${BASE_URL}/datasets/${PROJECT_ID}/eda?include_ai=false`,
    { headers, tags: { endpoint: "eda" } },
  );
  check(eda, { "eda 200": (r) => r.status === 200 });

  sleep(0.5);
}
