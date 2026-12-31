(() => {
'use strict';

const ICONS = %%ICONS%%;
const DUR = 21;
const $ = id => document.getElementById(id);
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, t) => clamp01((t - a) / (b - a));
const E = {
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  inCubic: t => t * t * t,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  inQuart: t => t * t * t * t,
  outQuart: t => 1 - Math.pow(1 - t, 4),
  inOutSine: t => -(Math.cos(Math.PI * t) - 1) / 2,
  outExpo: t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
};
const icon = (name, size, sw = 1.8) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
const fmt = n => Math.round(n).toLocaleString('en-US');
function keys(t, pts) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const a = pts[i - 1], b = pts[i];
      return lerp(a[1], b[1], E.inOutCubic(inv(a[0], b[0], t)));
    }
  }
  return pts[pts.length - 1][1];
}

/* =====================================================================
   BUILD DOM
   ===================================================================== */

// tabs
[['tabChat', 'MessageSquare', 'Chat'], ['tabDS', 'Database', 'Dataset'], ['tabNB', 'FileCode2', 'Notebook']]
  .forEach(([id, ic, label]) => { $(id).innerHTML = icon(ic, 16, 1.8) + `<span>${label}</span>`; });

// dataset columns (from frontend/features/landing/components/product-preview.tsx)
const COLS = [
  { name: 'tenure_months', dtype: 'int64', missing: 0, fill: 100 },
  { name: 'monthly_charges', dtype: 'float64', missing: 2, fill: 98 },
  { name: 'contract_type', dtype: 'object', missing: 0, fill: 100 },
  { name: 'total_charges', dtype: 'float64', missing: 8, fill: 92 },
  { name: 'Churn', dtype: 'classification', missing: 0, fill: 100, target: true },
];

// left rail
$('rail').innerHTML = `
  <div class="rail-head"><span>DATASET PROFILE</span><span class="live"><i></i>Live</span></div>
  <div class="rail-chips"><span class="rchip on">churn</span><span class="rchip">titanic</span><span class="rchip">housing</span></div>
  <div class="rail-stats">
    <div class="rstat"><span class="lbl">Rows</span><span class="val" id="rowVal">7,043</span></div>
    <div class="rstat"><span class="lbl">Columns</span><span class="val">9</span></div>
  </div>
  <div class="rail-cols">${COLS.map(c => `<div class="rcol${c.target ? ' target' : ''}"><span class="nm">${c.name}${c.target ? ' (target)' : ''}</span><span class="dt">${c.target ? 'classification' : c.dtype}</span></div>`).join('')}</div>
  <div class="rail-note">Built-in samples ready to try in one click after sign-up.</div>`;

// dataset pane
$('paneDS').innerHTML = `
  <div class="ds-head">
    <div><div class="ph">Schema &amp; Missing Values Inspector</div><div class="ps">Profiled off the event loop via <span class="mono-pri">dataset_analyzer.py</span></div></div>
    <span class="pill">classification</span>
  </div>
  <div class="ds-card">${COLS.map(c => `
    <div class="ds-row">
      <div class="ds-row-top"><span class="nm${c.target ? ' pri' : ''}">${c.name}${c.target ? ' ★' : ''}</span><span class="mt">${c.dtype} · ${c.missing > 0 ? c.missing + '% missing' : '100% filled'}</span></div>
      <div class="ds-track"><div class="ds-fill" style="width:${c.fill}%"></div></div>
    </div>`).join('')}
  </div>
  <div class="ds-pre" id="dsPre">
    <div class="ds-pre-head"><span>customer_churn.csv</span><span>preview · first 3 rows</span></div>
    <div class="ds-table">
      <div class="th">tenure_months</div><div class="th">monthly_charges</div><div class="th">contract_type</div><div class="th">total_charges</div><div class="th">Churn</div>
      ${[['12', '29.85', 'Month-to-month', '29.85', '0'], ['1', '56.95', 'Month-to-month', '29.85', '1'], ['34', '42.30', 'One year', '1,437.45', '0']]
        .map(r => `<div class="tr">${r.map((v, i) => `<div class="td${i === 4 ? ' tgt' : ''}">${i === 4 && v === '1' ? '1 ★' : v}</div>`).join('')}</div>`).join('')}
    </div>
  </div>`;

// chat pane (copy from product-preview.tsx)
$('paneChat').innerHTML = `
  <div class="chat-main">
    <div class="chat-row user"><div class="bubble" id="chatBubble">Which metric matters?</div></div>
    <div class="chat-row asst">
      <div class="avatar" id="chatAvatar">${icon('Sparkles', 26, 1.8)}</div>
      <div class="acard" id="chatCard">
        <div class="acard-head"><span>Omnix Assistant</span><span class="st" id="chatStatus">streaming SSE...</span></div>
        <p class="atext"><span id="chatText"></span><span class="caret" id="chatCaret"></span></p>
        <div class="acite" id="chatCite"><span class="dot"></span><span>Grounded in <b>model_evaluation.txt</b></span><span class="sep">·</span><span>BM25 top match · 22 guides</span></div>
      </div>
    </div>
  </div>
  <div class="chat-try" id="chatTry">
    <div class="try-label">TRY ASKING</div>
    <div class="try-chips" id="chatChips">
      <span class="tchip">${icon('Send', 14, 1.8)}Best baseline model?</span>
      <span class="tchip">${icon('Send', 14, 1.8)}Handle missing values?</span>
      <span class="tchip on">${icon('Send', 14, 1.8)}Which metric matters?</span>
    </div>
  </div>`;

// notebook pane — real code from product-preview.tsx
const CODE = [
  'X = df.drop(columns=["customer_id", "Churn"])',
  'y = df["Churn"]',
  '',
  'X_train, X_test, y_train, y_test = train_test_split(',
  '    X, y, test_size=0.2, stratify=y, random_state=42',
  ')',
  '',
  'model = Pipeline([',
  '    ("preprocessor", preprocessor),',
  '    ("clf", RandomForestClassifier(',
  '        n_estimators=200, class_weight="balanced", random_state=42',
  '    )),',
  '])',
  'model.fit(X_train, y_train)',
];
function hl(line) {
  let s = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (!s) return '&nbsp;';
  const re = /("[^"]*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*(?=\())/g;
  let out = '', last = 0, m;
  const plain = txt => txt.replace(/[=+\-*/()[\],.:]/g, ch => `<span class="p">${ch}</span>`);
  while ((m = re.exec(s))) {
    out += plain(s.slice(last, m.index));
    if (m[1]) out += `<span class="s">${m[1]}</span>`;
    else if (m[2]) out += `<span class="n">${m[2]}</span>`;
    else if (m[3]) out += `<span class="f">${m[3]}</span>`;
    last = re.lastIndex;
  }
  out += plain(s.slice(last));
  return out;
}
$('paneNB').innerHTML = `
  <div class="nb-head" id="nbHead">
    <div><div class="nb-title">Model Training — Random Forest Pipeline</div><div class="nb-sub">Class-balanced ensemble with stratified split · grounded in <span class="mono-pri">classification_pipeline.txt</span></div></div>
    <div class="nb-tools"><div class="vers"><span>v1</span><span class="on">v2</span></div><div class="copybtn">${icon('Copy', 14, 1.8)}Copy</div></div>
  </div>
  <div class="nb-code"><div class="nb-code-head"><span>In [3]: Python</span><span class="mono-pri">nbformat v4</span></div><pre id="nbPre">${CODE.map(l => `<div class="cl">${hl(l)}</div>`).join('')}</pre></div>
  <div class="nb-bar">
    <div class="nb-status"><i class="sdot"></i><span id="nbStatus">Pyodide v0.27.4 WASM · ready</span></div>
    <div class="runbtn" id="runBtn"><span>${icon('Play', 16, 2.2)}</span><span id="runLabel">Run</span></div>
  </div>`;

// front collage layer: device card + floating squircle marks (positions mirror live hero)
const TILE_DEFS = [
  { icon: 'FileSpreadsheet', cx: 966, cy: 291, size: 100, rot: -9, color: 'var(--pri)' },
  { icon: 'Sparkles', cx: 1116, cy: 366, size: 88, rot: 7, color: 'var(--fg)' },
  { icon: 'BookOpen', cx: 1572, cy: 267, size: 70, rot: 11, color: 'var(--fg)' },
  { icon: 'FileCode2', cx: 904, cy: 558, size: 70, rot: -12, color: 'var(--pri)' },
  { icon: 'Cpu', cx: 1572, cy: 628, size: 100, rot: 8, color: 'var(--pri)' },
];
$('front').innerHTML = `
  <div class="device" id="device">
    <div class="dev-inner">
      <div class="dev-head"><span class="dev-name">Omnix Run</span><span class="dev-wasm"><i></i>WASM</span></div>
      <div class="dev-rows">
        <div class="dev-row"><div class="dev-row-top"><b>Profile customer_churn.csv</b><span>Done</span></div><p>7,043 rows · 9 cols</p></div>
        <div class="dev-row"><div class="dev-row-top"><b>Impute total_charges median</b><span>Done</span></div><p>8% nulls filled in Pipeline</p></div>
        <div class="dev-row"><div class="dev-row-top"><b>Train RandomForest (v2)</b><span class="amber">2.4s</span></div><p>Stratified 80/20 split</p></div>
      </div>
      <div class="dev-out">
        <div class="dev-out-head"><span>stdout · Pyodide v0.27.4</span><span>✓ 0 err</span></div>
        <div class="dev-out-row"><span>ROC-AUC</span><span>0.874</span></div>
      </div>
    </div>
  </div>` + TILE_DEFS.map((d, i) =>
    `<div class="tile" id="tile${i}" style="left:${d.cx - d.size / 2}px;top:${d.cy - d.size / 2}px;width:${d.size}px;height:${d.size}px;color:${d.color}">${icon(d.icon, Math.round(d.size * 0.4), 1.75)}</div>`).join('');

// guides
$('gCiteIcon').innerHTML = icon('BookOpen', 18, 1.8);
const GUIDES = [
  { icon: 'Layers', title: 'Deep Learning', file: 'deep_learning_pipeline.txt', ic: 'var(--pri)' },
  { icon: 'Sparkles', title: 'Computer Vision', file: 'computer_vision_pipeline.txt', ic: 'var(--fg)' },
  { icon: 'Activity', title: 'Audio', file: 'audio_pipeline.txt', ic: 'var(--pri)' },
  { icon: 'Play', title: 'Video', file: 'video_pipeline.txt', ic: 'var(--fg)' },
  { icon: 'BarChart3', title: 'EDA', file: 'exploratory_data_analysis.txt', ic: 'var(--pri)' },
  { icon: 'Cpu', title: 'Training', file: 'model_training.txt', ic: 'var(--fg)' },
];
const GROT = [-2.6, 1.9, -1.1, 2.1, -1.7, 2.4];
$('gGrid').innerHTML = GUIDES.map((g, i) => {
  const col = i % 3, row = Math.floor(i / 3);
  return `<div class="gtile" style="left:${col * 348}px;top:${row * 288}px"><div class="gt-glow"></div><div class="gt-ic" style="color:${g.ic}">${icon(g.icon, 44, 1.7)}</div><div class="gt-idx">0${i + 1}</div><div class="gt-file">${g.file}</div><div class="gt-title">${g.title}</div></div>`;
}).join('');

// CTA edge marks
const EDGES = [
  { ic: 'FileSpreadsheet', x: 128, y: 152, rot: -10, col: 'var(--pri)' },
  { ic: 'Sparkles', x: 1728, y: 206, rot: 9, col: 'var(--fg)' },
  { ic: 'FileCode2', x: 186, y: 830, rot: -8, col: 'var(--pri)' },
  { ic: 'Cpu', x: 1704, y: 812, rot: 10, col: 'var(--fg)' },
];
['e0', 'e1', 'e2', 'e3'].forEach((id, i) => {
  const d = EDGES[i], el = $(id);
  el.style.left = d.x + 'px'; el.style.top = d.y + 'px'; el.style.color = d.col;
  el.innerHTML = icon(d.ic, 36, 1.7);
  el.style.transform = `rotate(${d.rot}deg)`;
});

// finale edge marks
const FEDGES = [
  { ic: 'FileSpreadsheet', x: 122, y: 150, rot: -10, col: 'var(--pri)' },
  { ic: 'Sparkles', x: 1734, y: 182, rot: 9, col: 'var(--fg)' },
  { ic: 'FileCode2', x: 150, y: 846, rot: -8, col: 'var(--pri)' },
  { ic: 'Cpu', x: 1712, y: 836, rot: 10, col: 'var(--fg)' },
];
['f0', 'f1', 'f2', 'f3'].forEach((id, i) => {
  const d = FEDGES[i], el = $(id);
  el.style.left = d.x + 'px'; el.style.top = d.y + 'px'; el.style.color = d.col;
  el.innerHTML = icon(d.ic, 38, 1.7);
});

// finale chips
const CHIPS = ['22 ML &amp; DL Guides', 'PyTorch &amp; ML notebooks', 'Pyodide v0.27.4 WASM', '1-click Colab GPU'];
$('finChips').innerHTML = CHIPS.map(c => `<div class="chip">${icon('Check', 16, 2.2)}<span>${c}</span></div>`).join('');

// payoff particles
const PTS = [];
for (let i = 0; i < 28; i++) {
  const a = (i / 28) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.24;
  const dist = 360 + ((i * 37) % 23) / 23 * 390;
  const size = 9 + ((i * 53) % 17) / 17 * 17;
  const el = document.createElement('div');
  el.className = 'pt';
  el.style.width = el.style.height = size + 'px';
  el.style.left = (960 - size / 2) + 'px';
  el.style.top = (540 - size / 2) + 'px';
  el.style.background = i % 7 === 0 ? '#f5f5f5' : (i % 3 === 0 ? 'rgba(96,227,128,.55)' : '#60e380');
  $('fx').appendChild(el);
  PTS.push({ el, a, dist, rot: (i * 47) % 360 });
}

/* =====================================================================
   ELEMENT REFS
   ===================================================================== */
const heroEl = $('hero'), heroCam = $('heroCam'), navEl = $('nav'), heroCopy = $('heroCopy');
const hlEls = [$('hl0'), $('hl1'), $('hl2')];
const heroSub = $('heroSub'), heroBig = $('heroBig'), heroRow = $('heroRow'), heroBadge = $('heroBadge'), heroNote = $('heroNote');
const wsEl = $('ws'), dimEl = $('dim'), frontEl = $('front'), device = $('device');
const tiles = TILE_DEFS.map((_, i) => $('tile' + i));
const tabChat = $('tabChat'), tabDS = $('tabDS'), tabNB = $('tabNB');
const rcols = [...document.querySelectorAll('.rcol')];
const rowVal = $('rowVal');
const paneDS = $('paneDS'), paneChat = $('paneChat'), paneNB = $('paneNB');
const dsBars = [...document.querySelectorAll('#paneDS .ds-fill')];
const dsPre = $('dsPre');
const chatBubble = $('chatBubble'), chatAvatar = $('chatAvatar'), chatCard = $('chatCard');
const chatText = $('chatText'), chatCaret = $('chatCaret'), chatStatus = $('chatStatus'), chatCite = $('chatCite');
const chatTry = $('chatTry'), chatChipEls = [...document.querySelectorAll('#chatChips .tchip')];
const nbHead = $('nbHead'), codeLines = [...document.querySelectorAll('#nbPre .cl')];
const runBtn = $('runBtn'), runLabel = $('runLabel'), nbStatus = $('nbStatus');
const ANSWER = 'Because churn is imbalanced, track ROC-AUC and F1-score for the positive class rather than raw accuracy alone. Print classification_report on the held-out 20% split.';
const guidesEl = $('guides'), guidesInner = $('guidesInner'), guidesGlow = $('guidesGlow');
const gEyebrow = $('gEyebrow'), gTitle1 = $('gTitle1'), gTitle2 = $('gTitle2'), gTitle3 = $('gTitle3');
const gNum = $('gNum'), gMeta = $('gMeta'), gPara = $('gPara'), gCite = $('gCite'), gFiles = $('gFiles');
const gBeamWrap = $('gBeamWrap'), gBeam = $('gBeam'), gBeamGlow = $('gBeamGlow');
const GT = [...document.querySelectorAll('.gtile')].map((el, i) => {
  const col = i % 3, row = Math.floor(i / 3);
  return { el, glow: el.querySelector('.gt-glow'), file: el.querySelector('.gt-file'), cx: 800 + col * 348 + 161, cy: 250 + row * 288 + 131 };
});
const ctaEl = $('cta'), ctaInner = $('ctaInner');
const ctaLines = [$('ctaL0'), $('ctaL1')];
const ctaSub = $('ctaSub'), ctaBtns = $('ctaBtns'), ctaBtn = $('ctaBtn'), ctaArrow = ctaBtn.querySelector('.arrow');
const finaleEl = $('finale'), finInner = $('finInner'), finLogo = $('finLogo'), finWord = $('finWord');
const finTag = $('finTag'), finPill = $('finPill'), pillShine = $('pillShine'), finCap = $('finCap');
const chipEls = [...document.querySelectorAll('#finChips .chip')];
const fEdges = ['f0', 'f1', 'f2', 'f3'].map($);
const frings = [$('fring1'), $('fring2')];
const payoffEl = $('payoff'), payCard = $('payCard'), payVal = $('payVal');
const shock1 = $('shock1'), shock2 = $('shock2');
const glowA = $('glowA'), glowB = $('glowB'), glowC = $('glowC'), flashEl = $('flash');
const cursorEl = $('cursor'), clicksEl = $('clicks');

/* =====================================================================
   MEASURE TARGETS (layout is static; measured once with clean poses)
   ===================================================================== */
const T = {};
function measure() {
  heroEl.style.display = 'none'; frontEl.style.display = 'none'; dimEl.style.display = 'none';
  payoffEl.style.display = 'none'; guidesEl.style.display = 'none';
  ctaEl.style.display = 'block'; finaleEl.style.display = 'block';
  wsEl.style.display = 'block'; wsEl.style.transform = 'translate(90px,78px)'; wsEl.style.opacity = '1'; wsEl.style.filter = 'none';
  ['paneDS', 'paneChat', 'paneNB'].forEach(id => { const el = $(id); el.style.display = 'flex'; el.style.transform = 'none'; el.style.opacity = '1'; });
  ctaInner.style.transform = 'none'; ctaInner.style.opacity = '1'; ctaInner.style.filter = 'none';
  finInner.style.transform = 'none'; finInner.style.opacity = '1'; finInner.style.filter = 'none';
  finaleEl.style.opacity = '1';
  const c = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  T.ds = c(tabDS); T.chat = c(tabChat); T.nb = c(tabNB); T.run = c(runBtn);
  T.cta = c(ctaBtn); T.ctaTip = [T.cta[0] + 28, T.cta[1] + 8];
  T.pillW = finPill.offsetWidth;
  T.logoCenter = c(finLogo);
  // restore hidden state; seek() sets everything explicitly
  heroEl.style.display = 'block'; frontEl.style.display = 'block';
  wsEl.style.transform = 'none'; wsEl.style.opacity = '0';
  guideReset();
}
function guideReset() {
  ['paneDS', 'paneChat', 'paneNB'].forEach(id => { $(id).style.display = 'none'; });
  ctaEl.style.display = 'none'; finaleEl.style.display = 'none';
}
// click points (also used by cursor path and rings)
const CLICKS = [
  { t: 3.0, p: [1276, 583] },
  { t: 5.75, p: null },
  { t: 8.75, p: null },
  { t: 10.0, p: null },
  { t: 16.5, p: null },
];
function makeClicks() {
  CLICKS[1].p = T.chat.slice();
  CLICKS[2].p = T.nb.slice();
  CLICKS[3].p = T.run.slice();
  CLICKS[4].p = T.ctaTip.slice();
  CLICKS.forEach(c => {
    const el = document.createElement('div');
    el.className = 'cring';
    el.style.left = c.p[0] + 'px'; el.style.top = c.p[1] + 'px';
    clicksEl.appendChild(el);
    c.el = el;
  });
}
