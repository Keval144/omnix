// Deterministic frame renderer: drives the built HTML over CDP, one pure seek() per frame.
// Usage: node work/render.mjs [fps=30] [outDir=work/frames]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const HTML = path.join(ROOT, 'omnix-brag.html');
const FPS = Number(process.argv[2] || 30);
const OUT = path.resolve(process.argv[3] || path.join(HERE, 'frames'));
const DUR = 21.0;
const W = 1920, H = 1080;

fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^f_\d+\.png$/.test(f)) fs.unlinkSync(path.join(OUT, f));

const profile = fs.mkdtempSync('/tmp/opencode/cr-prof-');
const chrome = spawn('/usr/bin/chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--force-device-scale-factor=1', '--disable-dev-shm-usage', '--mute-audio',
  `--window-size=${W},${H}`, '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  const to = setTimeout(() => reject(new Error('chromium devtools timeout: ' + buf)), 20000);
  chrome.stderr.on('data', d => {
    buf += d.toString();
    const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { clearTimeout(to); resolve(m[1]); }
  });
  chrome.on('exit', c => reject(new Error('chromium exited early: ' + c)));
});
const port = new URL(wsUrl).port;
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find(t => t.type === 'page');
if (!page) throw new Error('no page target');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = e => rej(new Error('ws error')); });
let nextId = 1;
const pending = new Map();
const waiters = [];
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  } else if (msg.method) {
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].method === msg.method) { waiters[i].resolve(msg.params); waiters.splice(i, 1); }
    }
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const waitEvent = method => new Promise(resolve => waiters.push({ method, resolve }));
const evaluate = async (expression, awaitPromise = false) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result?.value;
};

async function cleanup(code = 0) {
  try { ws.close(); } catch {}
  try { chrome.kill('SIGTERM'); } catch {}
  await new Promise(r => setTimeout(r, 250));
  try { chrome.kill('SIGKILL'); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(code);
}
process.on('SIGINT', () => cleanup(1));

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
const loaded = waitEvent('Page.loadEventFired');
await send('Page.navigate', { url: 'file://' + HTML });
await loaded;
await evaluate('window.__ready', true);
for (let i = 0; i < 200; i++) {
  if (await evaluate('!!window.__readyDone')) break;
  await new Promise(r => setTimeout(r, 50));
}
if (!(await evaluate('!!window.__readyDone'))) throw new Error('page never became ready');

const total = Math.round(DUR * FPS);
const t0 = Date.now();
for (let i = 0; i < total; i++) {
  const t = i / FPS;
  await evaluate(`(async () => { window.seek(${t}); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return 1; })()`, true);
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  const name = `f_${String(i).padStart(4, '0')}.png`;
  fs.writeFileSync(path.join(OUT, name), Buffer.from(shot.data, 'base64'));
  if (i % 60 === 0 || i === total - 1) {
    const el = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`frame ${i + 1}/${total} t=${t.toFixed(2)}s elapsed=${el}s`);
  }
}
console.log(`done ${total} frames -> ${OUT}`);
await cleanup(0);
