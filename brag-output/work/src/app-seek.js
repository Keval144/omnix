/* =====================================================================
   SEEK — every frame is a pure function of t
   ===================================================================== */
function cursorPos(t) {
  const [cx, cy] = T.chat, [nx, ny] = T.nb, [rx, ry] = T.run, [tx, ty] = T.ctaTip;
  if (t <= 2.25) return [1540, 1190];
  if (t < 2.94) { const k = E.outCubic(inv(2.25, 2.94, t)); return [lerp(1540, 1276, k), lerp(1190, 583, k)]; }
  if (t < 3.08) return [1276, 583];
  if (t < 3.92) { const k = E.inOutCubic(inv(3.08, 3.92, t)); return [lerp(1276, 1558, k), lerp(583, 616, k)]; }
  if (t < 5.22) return [1558, 616];
  if (t < 5.70) { const k = E.inOutCubic(inv(5.22, 5.70, t)); return [lerp(1558, cx, k), lerp(616, cy, k)]; }
  if (t < 8.22) return [cx, cy];
  if (t < 8.70) { const k = E.inOutCubic(inv(8.22, 8.70, t)); return [lerp(cx, nx, k), lerp(cy, ny, k)]; }
  if (t < 9.16) return [nx, ny];
  if (t < 9.92) { const k = E.inOutCubic(inv(9.16, 9.92, t)); return [lerp(nx, rx, k), lerp(ny, ry, k)]; }
  if (t < 15.66) return [rx, ry];
  if (t < 16.16) { const k = E.outCubic(inv(15.66, 16.16, t)); return [lerp(1995, tx, k), lerp(820, ty, k)]; }
  return [tx, ty];
}

function seek(t) {
  t = Math.max(0, Math.min(DUR, t));

  /* ---------------- background ---------------- */
  glowA.style.opacity = keys(t, [[0, 1], [3, 1], [3.9, .55], [10, .55], [10.4, .32], [11.8, .32], [12.4, .7], [14.6, .78], [15.3, .8], [16.5, .8], [17, 1.05], [21, 1.05]]);
  glowB.style.opacity = keys(t, [[0, .9], [3, .9], [3.9, .4], [10, .4], [11.8, .4], [12.4, .8], [14.6, .66], [15.3, .7], [16.5, .7], [17, .95], [21, .95]]);
  glowC.style.opacity = keys(t, [[0, 0], [10.38, 0], [10.58, 1], [11.7, 1], [11.85, .45], [12.35, .22], [14.6, .2], [15.2, .12], [16.5, .14], [16.9, .85], [21, .85]]);
  const fl = Math.max(
    0.10 * Math.sin(Math.PI * inv(3.0, 3.22, t)),
    0.22 * Math.sin(Math.PI * inv(10.4, 10.72, t)),
    0.10 * Math.sin(Math.PI * inv(10.95, 11.25, t)),
    0.18 * Math.sin(Math.PI * inv(16.5, 16.84, t)),
    0.46 * Math.sin(Math.PI * inv(11.76, 12.06, t))
  );
  flashEl.style.opacity = fl.toFixed(3);

  /* ---------------- HERO ---------------- */
  const camP = inv(0, 3.0, t);
  heroCam.style.transform = `translateY(${lerp(0, -6, E.inOutSine(camP)).toFixed(2)}px) scale(${lerp(1, 1.028, E.inOutSine(camP)).toFixed(4)})`;
  const heroOut = E.inQuart(inv(3.0, 3.4, t));
  const navP = E.outCubic(inv(0, 0.5, t));
  navEl.style.opacity = (navP * (1 - inv(3.0, 3.3, t))).toFixed(3);
  navEl.style.transform = `translateY(${(lerp(-26, 0, navP) - 84 * heroOut).toFixed(2)}px)`;
  for (let i = 0; i < 3; i++) {
    const p = E.outQuart(inv(0.04 + i * 0.085, 0.66 + i * 0.085, t));
    hlEls[i].style.transform = `translateY(${((1 - p) * 118).toFixed(2)}%)`;
  }
  const subP = E.outCubic(inv(0.42, 0.82, t));
  heroSub.style.opacity = subP.toFixed(3);
  heroSub.style.transform = `translateY(${((1 - subP) * 22).toFixed(2)}px)`;
  const bigP = E.outCubic(inv(0.52, 0.9, t));
  heroBig.style.opacity = bigP.toFixed(3);
  heroBig.style.transform = `translateY(${((1 - bigP) * 16).toFixed(2)}px) scale(${lerp(.96, 1, bigP).toFixed(4)})`;
  const rowP = E.outCubic(inv(0.6, 0.97, t));
  heroRow.style.opacity = rowP.toFixed(3);
  heroRow.style.transform = `translateY(${((1 - rowP) * 14).toFixed(2)}px)`;
  const badgeP = E.outCubic(inv(0.7, 1.06, t));
  heroBadge.style.opacity = badgeP.toFixed(3);
  heroBadge.style.transform = `translateY(${((1 - badgeP) * 14).toFixed(2)}px)`;
  const noteP = E.outCubic(inv(0.82, 1.2, t));
  heroNote.style.opacity = noteP.toFixed(3);
  heroNote.style.transform = `translateY(${((1 - noteP) * 14).toFixed(2)}px)`;
  heroCopy.style.transform = `translateX(${(-heroOut * 340).toFixed(2)}px)`;
  heroCopy.style.opacity = (1 - inv(3.02, 3.36, t)).toFixed(3);
  heroEl.style.display = t < 3.5 ? 'block' : 'none';

  // workspace pose (hero collage card -> full workbench)
  let wsTx, wsTy, wsSc, wsRot, wsOp;
  if (t < 3.0) {
    const e = inv(0.36, 0.98, t), eb = E.outBack(e, 1.25);
    wsTx = lerp(420, 345, eb); wsTy = lerp(96, 58, eb); wsSc = lerp(0.24, 0.36, eb); wsRot = lerp(-11, -4.5, eb);
    wsOp = inv(0.36, 0.52, t);
    wsSc *= lerp(1, 1.022, E.inOutSine(inv(0.98, 3.0, t)));
  } else {
    const e = E.inOutCubic(inv(3.0, 3.82, t));
    wsTx = lerp(345, 90, e); wsTy = lerp(58, 78, e); wsSc = lerp(0.36, 1, e); wsRot = lerp(-4.5, 0, e); wsOp = 1;
  }
  wsEl.style.display = (t >= 0.36 && t < 12.42) ? 'block' : 'none';
  wsEl.style.transform = `translate(${wsTx.toFixed(2)}px,${wsTy.toFixed(2)}px) rotate(${wsRot.toFixed(3)}deg) scale(${wsSc.toFixed(4)})`;
  wsEl.style.opacity = wsOp.toFixed(3);

  // front collage layer
  frontEl.style.display = t < 3.55 ? 'block' : 'none';
  if (t < 3.55) {
    for (let i = 0; i < TILE_DEFS.length; i++) {
      const d = TILE_DEFS[i], el = tiles[i];
      const dx0 = d.cx - 1215, dy0 = d.cy - 520, L = Math.hypot(dx0, dy0) || 1, ux = dx0 / L, uy = dy0 / L;
      const s0 = 0.55 + i * 0.075;
      const en = E.outBack(inv(s0, s0 + 0.48, t), 1.7);
      let dx = ux * lerp(44, 0, en), dy = uy * lerp(44, 0, en), r = lerp(d.rot * 2.6, d.rot, en), s = lerp(.18, 1, en), op = inv(s0, s0 + 0.15, t);
      const ex = E.inCubic(inv(3.0 + i * 0.012, 3.46 + i * 0.012, t));
      dx += ux * 250 * ex; dy += uy * 250 * ex; r += (i % 2 ? -1 : 1) * 30 * ex; s *= 1 - .55 * ex; op *= 1 - ex;
      el.style.transform = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(4)})`;
      el.style.opacity = op.toFixed(3);
    }
    const den = E.outBack(inv(0.5, 1.08, t), 1.35);
    const dex = E.inCubic(inv(3.0, 3.46, t));
    const ddx = lerp(120, 0, den) + 190 * dex, ddy = lerp(36, 0, den) - 26 * dex;
    const dr = lerp(11, 3.2, den) + 15 * dex, ds = lerp(.86, 1, den) * (1 - .12 * dex);
    const dop = inv(0.5, 0.66, t) * (1 - dex);
    device.style.transform = `translate(${ddx.toFixed(2)}px,${ddy.toFixed(2)}px) rotate(${dr.toFixed(2)}deg) scale(${ds.toFixed(4)})`;
    device.style.opacity = dop.toFixed(3);
  }

  /* ---------------- WORKSPACE INNER ---------------- */
  const dimAmt = 0.66 * E.outCubic(inv(10.0, 10.24, t)) * (1 - inv(11.75, 12.0, t));
  dimEl.style.display = (t >= 10.0 && t < 12.42) ? 'block' : 'none';
  dimEl.style.opacity = dimAmt.toFixed(3);
  if (t >= 0.36) {
    const k = clamp01(dimAmt / 0.66);
    wsEl.style.filter = k > 0.002 ? `blur(${(2.6 * k).toFixed(2)}px) brightness(${(1 - 0.5 * k).toFixed(3)})` : 'none';
  }

  // tabs
  const setTab = (el, on, bounceT) => {
    el.style.background = on ? 'rgba(96,227,128,.14)' : 'transparent';
    el.style.color = on ? '#60e380' : '#737373';
    let s = 1;
    if (bounceT != null && t >= bounceT - 0.06 && t < bounceT + 0.2) s = 1 - 0.08 * Math.sin(Math.PI * inv(bounceT - 0.06, bounceT + 0.2, t));
    el.style.transform = s !== 1 ? `scale(${s.toFixed(4)})` : 'none';
  };
  setTab(tabChat, t >= 5.75 && t < 8.75, 5.75);
  setTab(tabDS, t < 5.75, null);
  setTab(tabNB, t >= 8.75, 8.75);

  // left rail
  for (let i = 0; i < rcols.length; i++) {
    const p = t < 3.0 ? 1 : E.outCubic(inv(3.42 + i * 0.04, 3.76 + i * 0.04, t));
    rcols[i].style.opacity = p.toFixed(3);
    rcols[i].style.transform = `translateX(${((1 - p) * -16).toFixed(2)}px)`;
  }
  rowVal.textContent = fmt(t < 3.0 ? 7043 : 7043 * E.outCubic(inv(3.66, 4.4, t)));

  // dataset pane
  const dsIn = t < 3.0 ? 1 : E.outCubic(inv(3.44, 3.78, t));
  const dsOut = E.inCubic(inv(5.75, 5.9, t));
  const dsOn = t < 5.9;
  paneDS.style.display = dsOn ? 'flex' : 'none';
  if (dsOn) {
    paneDS.style.opacity = (dsIn * (1 - dsOut)).toFixed(3);
    paneDS.style.transform = `translate(${(-dsOut * 46 + (1 - dsIn) * 16).toFixed(2)}px,${((1 - dsIn) * 10).toFixed(2)}px)`;
    for (let i = 0; i < dsBars.length; i++) {
      const p = t < 3.0 ? 1 : E.outCubic(inv(3.62 + i * 0.06, 4.2 + i * 0.06, t));
      dsBars[i].style.width = (COLS[i].fill * p).toFixed(2) + '%';
    }
    const preP = t < 3.0 ? 1 : E.outCubic(inv(4.12, 4.56, t));
    dsPre.style.opacity = preP.toFixed(3);
    dsPre.style.transform = `translateY(${((1 - preP) * 16).toFixed(2)}px)`;
  }

  // chat pane
  const chatOn = t > 5.76 && t < 8.92;
  paneChat.style.display = chatOn ? 'flex' : 'none';
  if (chatOn) {
    const ci = E.outCubic(inv(5.8, 6.0, t)), co = E.inCubic(inv(8.75, 8.9, t));
    paneChat.style.opacity = (ci * (1 - co)).toFixed(3);
    paneChat.style.transform = `translateX(${((1 - ci) * 46 - co * 46).toFixed(2)}px)`;
    const pb = E.outBack(inv(5.88, 6.12, t), 1.7);
    chatBubble.style.opacity = inv(5.88, 5.98, t).toFixed(3);
    chatBubble.style.transform = `translateY(${((1 - pb) * 18).toFixed(2)}px) scale(${lerp(.86, 1, pb).toFixed(4)})`;
    const pa = E.outCubic(inv(5.98, 6.22, t));
    chatCard.style.opacity = inv(5.98, 6.1, t).toFixed(3);
    chatCard.style.transform = `translateY(${((1 - pa) * 18).toFixed(2)}px)`;
    chatAvatar.style.opacity = inv(5.95, 6.08, t).toFixed(3);
    const n = Math.floor(ANSWER.length * inv(6.16, 7.02, t));
    chatText.textContent = ANSWER.slice(0, n);
    chatCaret.style.display = (t >= 6.08 && t < 7.04) ? 'inline-block' : 'none';
    chatStatus.textContent = t < 7.04 ? 'streaming SSE...' : 'complete';
    const pc = E.outBack(inv(7.08, 7.28, t), 1.7);
    chatCite.style.opacity = inv(7.08, 7.16, t).toFixed(3);
    chatCite.style.transform = `translateY(${((1 - pc) * 12).toFixed(2)}px) scale(${lerp(.9, 1, pc).toFixed(4)})`;
    chatTry.style.opacity = inv(7.04, 7.18, t).toFixed(3);
    for (let i = 0; i < chatChipEls.length; i++) {
      const p = E.outCubic(inv(7.16 + i * 0.045, 7.38 + i * 0.045, t));
      chatChipEls[i].style.opacity = p.toFixed(3);
      chatChipEls[i].style.transform = `translateY(${((1 - p) * 10).toFixed(2)}px)`;
    }
  }

  // notebook pane
  const nbOn = t > 8.76;
  paneNB.style.display = nbOn ? 'flex' : 'none';
  if (nbOn) {
    const ni = E.outCubic(inv(8.78, 8.98, t));
    paneNB.style.opacity = ni.toFixed(3);
    paneNB.style.transform = `translateX(${((1 - ni) * 46).toFixed(2)}px)`;
    const hp = E.outCubic(inv(8.82, 9.12, t));
    nbHead.style.opacity = hp.toFixed(3);
    nbHead.style.transform = `translateY(${((1 - hp) * 10).toFixed(2)}px)`;
    for (let i = 0; i < codeLines.length; i++) {
      const p = E.outCubic(inv(8.86 + i * 0.024, 9.2 + i * 0.024, t));
      codeLines[i].style.opacity = p.toFixed(3);
      codeLines[i].style.transform = `translateX(${((1 - p) * 26).toFixed(2)}px)`;
    }
    const pop = E.outBack(inv(9.12, 9.36, t), 1.8);
    let rs = lerp(.6, 1, pop);
    if (t >= 9.93 && t < 10.0) rs *= lerp(1, .92, E.inQuad(inv(9.93, 10.0, t)));
    else if (t >= 10.0 && t < 10.18) rs *= lerp(.92, 1, E.outCubic(inv(10.0, 10.18, t)));
    runBtn.style.opacity = inv(9.12, 9.22, t).toFixed(3);
    runBtn.style.transform = `scale(${rs.toFixed(4)})`;
    const running = t >= 10.0;
    nbStatus.textContent = running ? 'Pyodide v0.27.4 WASM · running…' : 'Pyodide v0.27.4 WASM · ready';
    runLabel.textContent = running ? 'Running…' : 'Run';
  }

  /* ---------------- PAYOFF ---------------- */
  const payOn = t >= 10.4 && t < 12.32;
  payoffEl.style.display = payOn ? 'block' : 'none';
  if (payOn) {
    const p1 = E.outExpo(inv(10.4, 10.78, t));
    let sc = lerp(.14, 1, p1);
    const dx = lerp(770, 0, p1), dy = lerp(406, 0, p1);
    if (t >= 10.95 && t < 11.45) {
      const q = inv(10.95, 11.45, t);
      sc *= 1 + 0.05 * Math.exp(-5.5 * q) * Math.cos(q * 9);
    }
    const p3 = inv(11.75, 12.3, t);
    sc *= 1 + 1.55 * E.inCubic(p3);
    const op = inv(10.4, 10.47, t) * (1 - E.inQuad(inv(.56, 1, p3)));
    const bl = 18 * E.inCubic(p3);
    payCard.style.transform = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) scale(${sc.toFixed(4)})`;
    payCard.style.opacity = op.toFixed(3);
    payCard.style.filter = bl > 0.05 ? `blur(${bl.toFixed(2)}px)` : 'none';
    const v = 0.874 * E.outCubic(inv(10.48, 10.94, t));
    payVal.textContent = (t >= 10.94 ? 0.874 : v).toFixed(3);
    if (t >= 10.94 && t < 11.3) {
      const q = inv(10.94, 11.3, t);
      payVal.style.transform = `scale(${(1 + 0.05 * Math.exp(-6 * q) * Math.cos(q * 10)).toFixed(4)})`;
    } else payVal.style.transform = 'none';
  }
  const shock = (el, c0, c1) => {
    const on = t >= c0 && t <= c1;
    el.style.display = on ? 'block' : 'none';
    if (on) {
      const q = inv(c0, c1, t);
      const d = lerp(120, 1500, E.outCubic(q));
      el.style.width = d.toFixed(1) + 'px'; el.style.height = d.toFixed(1) + 'px';
      el.style.margin = `${(-d / 2).toFixed(1)}px 0 0 ${(-d / 2).toFixed(1)}px`;
      el.style.opacity = (Math.pow(1 - q, 1.8) * 0.85).toFixed(3);
    }
  };
  shock(shock1, 10.96, 11.62);
  shock(shock2, 11.04, 11.72);
  for (let i = 0; i < PTS.length; i++) {
    const P = PTS[i];
    const on = t >= 10.99 && t < 11.8;
    if (!on) { P.el.style.display = 'none'; continue; }
    P.el.style.display = 'block';
    const q = inv(10.99, 11.78, t);
    const d = P.dist * E.outCubic(q);
    const x = Math.cos(P.a) * d, y = Math.sin(P.a) * d + 90 * q * q;
    const op = inv(10.99, 11.04, t) * (1 - E.inQuad(inv(11.15, 11.78, t)));
    P.el.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${(P.rot + 220 * q).toFixed(1)}deg) scale(${(1 - .35 * q).toFixed(3)})`;
    P.el.style.opacity = op.toFixed(3);
  }

  /* ---------------- GUIDES ---------------- */
  const gdOn = t >= 11.84 && t < 15.46;
  guidesEl.style.display = gdOn ? 'block' : 'none';
  if (gdOn) {
    const gLayer = Math.min(inv(11.84, 11.94, t), 1 - inv(15.12, 15.44, t));
    guidesEl.style.opacity = gLayer.toFixed(3);
    const gi = E.outExpo(inv(11.84, 12.5, t));
    const ge = inv(14.6, 15.12, t);
    guidesInner.style.transformOrigin = '50% 50%';
    guidesInner.style.transform = `translateX(${(-290 * E.inQuart(ge)).toFixed(2)}px) scale(${lerp(.82, 1, gi).toFixed(4)})`;
    guidesInner.style.opacity = (inv(12.0, 12.3, t) * (1 - inv(.32, .72, ge))).toFixed(3);
    guidesGlow.style.opacity = inv(12.0, 12.4, t).toFixed(3);

    const eyP = E.outCubic(inv(12.12, 12.42, t));
    gEyebrow.style.opacity = eyP.toFixed(3);
    gEyebrow.style.transform = `translateY(${((1 - eyP) * 10).toFixed(2)}px)`;
    const t1 = E.outQuart(inv(12.16, 12.62, t));
    gTitle1.style.transform = `translateY(${((1 - t1) * 110).toFixed(2)}%)`;
    gNum.textContent = t < 12.3 ? '' : String(Math.round(22 * E.outCubic(inv(12.3, 13.02, t))));
    let numPop = 1;
    if (t >= 12.98 && t < 13.3) { const q = inv(12.98, 13.3, t); numPop = 1 + 0.09 * Math.exp(-6 * q) * Math.cos(q * 8); }
    gNum.style.transform = `scale(${numPop.toFixed(4)})`;
    gTitle2.style.transform = `translateY(${((1 - E.outQuart(inv(12.36, 12.8, t))) * 115).toFixed(2)}%)`;
    gTitle3.style.transform = `translateY(${((1 - E.outQuart(inv(12.46, 12.9, t))) * 115).toFixed(2)}%)`;
    const metaP = E.outCubic(inv(12.72, 13.0, t));
    gMeta.style.opacity = metaP.toFixed(3);
    gMeta.style.transform = `translateY(${((1 - metaP) * 8).toFixed(2)}px)`;
    const paraP = E.outCubic(inv(12.72, 13.08, t));
    gPara.style.opacity = paraP.toFixed(3);
    gPara.style.transform = `translateY(${((1 - paraP) * 14).toFixed(2)}px)`;
    const citeP = E.outBack(inv(12.86, 13.12, t), 1.6);
    gCite.style.opacity = inv(12.86, 12.98, t).toFixed(3);
    gCite.style.transform = `translateY(${((1 - citeP) * 12).toFixed(2)}px) scale(${lerp(.92, 1, citeP).toFixed(4)})`;
    gFiles.style.opacity = inv(13.0, 13.3, t).toFixed(3);

    const beamOn = t >= 13.22 && t < 14.08;
    gBeamWrap.style.display = beamOn ? 'block' : 'none';
    const beamX = lerp(730, 1860, E.inOutCubic(inv(13.25, 14.0, t)));
    if (beamOn) {
      gBeam.style.transform = `translateX(${beamX.toFixed(2)}px)`;
      gBeamGlow.style.transform = `translateX(${beamX.toFixed(2)}px)`;
      const bop = inv(13.22, 13.32, t) * (1 - inv(13.96, 14.08, t));
      gBeam.style.opacity = bop.toFixed(3); gBeamGlow.style.opacity = bop.toFixed(3);
    }
    for (let i = 0; i < GT.length; i++) {
      const g = GT[i], el = g.el;
      const s0 = 12.25 + i * 0.125;
      const p = inv(s0, s0 + 0.36, t);
      const e = E.outBack(p, 1.65);
      let dx = lerp(18 * (i % 2 ? 1 : -1), 0, e), dy = lerp(78, 0, e);
      const r = GROT[i] + lerp(-11, 0, e), s = lerp(.74, 1, e), op = inv(s0, s0 + 0.15, t);
      let h = 0;
      if (t >= 13.2 && t < 14.1) { h = clamp01(1 - Math.abs(beamX - g.cx) / 210); h = h * h * (3 - 2 * h); }
      dy -= 10 * h;
      el.style.opacity = op.toFixed(3);
      el.style.transform = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(4)})`;
      el.style.borderColor = `rgba(${Math.round(lerp(255, 96, h))},${Math.round(lerp(255, 227, h))},${Math.round(lerp(255, 128, h))},${lerp(.16, .9, h).toFixed(3)})`;
      el.style.boxShadow = h > 0.01
        ? `0 28px 70px -20px rgba(0,0,0,.9), 0 0 0 1px rgba(96,227,128,${(h * .55).toFixed(3)}), 0 18px 70px -12px rgba(96,227,128,${(h * .42).toFixed(3)})`
        : '0 28px 70px -20px rgba(0,0,0,.9)';
      el.style.background = `rgb(${Math.round(lerp(16, 13, h))},${Math.round(lerp(16, 24, h))},${Math.round(lerp(16, 18, h))})`;
      g.glow.style.opacity = h.toFixed(3);
      g.file.style.color = h > 0.05
        ? `rgb(${Math.round(lerp(115, 96, h))},${Math.round(lerp(115, 227, h))},${Math.round(lerp(115, 128, h))})`
        : '#737373';
    }
  }

  /* ---------------- CTA ---------------- */
  const ctaOn = t >= 14.62 && t < 16.98;
  ctaEl.style.display = ctaOn ? 'block' : 'none';
  if (ctaOn) {
    const pe = E.outQuart(inv(14.64, 15.32, t));
    const cx = 280 * (1 - pe);
    const px = inv(16.5, 16.86, t);
    const cs = 1 + 0.42 * E.inCubic(px);
    const cop = inv(14.64, 14.84, t) * (1 - E.inQuad(inv(0, .5, px)));
    const cbl = 14 * E.inCubic(px);
    ctaInner.style.transform = `translateX(${cx.toFixed(2)}px) scale(${cs.toFixed(4)})`;
    ctaInner.style.opacity = cop.toFixed(3);
    ctaInner.style.filter = cbl > 0.05 ? `blur(${cbl.toFixed(2)}px)` : 'none';
    for (let i = 0; i < 2; i++) {
      const p = E.outQuart(inv(14.84 + i * 0.1, 15.36 + i * 0.1, t));
      ctaLines[i].style.transform = `translateY(${((1 - p) * 115).toFixed(2)}%)`;
    }
    const sp = E.outCubic(inv(15.2, 15.52, t));
    ctaSub.style.opacity = sp.toFixed(3);
    ctaSub.style.transform = `translateY(${((1 - sp) * 16).toFixed(2)}px)`;
    const bp = E.outBack(inv(15.3, 15.62, t), 1.3);
    ctaBtns.style.opacity = inv(15.3, 15.44, t).toFixed(3);
    ctaBtns.style.transform = `translateY(${((1 - bp) * 16).toFixed(2)}px) scale(${lerp(.94, 1, bp).toFixed(4)})`;
    const hov = inv(16.16, 16.32, t) * (1 - inv(16.5, 16.6, t));
    let bs = 1 + 0.03 * hov;
    if (t >= 16.41 && t < 16.5) bs *= lerp(1, .95, E.inQuad(inv(16.41, 16.5, t)));
    else if (t >= 16.5 && t < 16.7) bs *= lerp(.95, 1, E.outCubic(inv(16.5, 16.7, t)));
    ctaBtn.style.transform = `translateY(${(-2 * hov).toFixed(2)}px) scale(${bs.toFixed(4)})`;
    ctaBtn.style.filter = hov > 0.01 ? `brightness(${(1 + 0.08 * hov).toFixed(3)})` : 'none';
    ctaArrow.style.transform = `translateX(${(4 * hov).toFixed(2)}px)`;
  }

  /* ---------------- FINALE ---------------- */
  const finOn = t >= 16.5;
  finaleEl.style.display = finOn ? 'block' : 'none';
  if (finOn) {
    finaleEl.style.opacity = inv(16.5, 16.68, t).toFixed(3);
    const fsc = lerp(.84, 1, E.outExpo(inv(16.5, 17.2, t)));
    const fbl = 7 * (1 - E.outCubic(inv(16.5, 16.86, t)));
    finInner.style.transform = `scale(${fsc.toFixed(4)})`;
    finInner.style.filter = fbl > 0.05 ? `blur(${fbl.toFixed(2)}px)` : 'none';
    const pb = E.outBack(inv(16.62, 17.06, t), 2.4);
    finLogo.style.opacity = inv(16.62, 16.78, t).toFixed(3);
    finLogo.style.transform = `rotate(${lerp(-22, 0, pb).toFixed(2)}deg) scale(${lerp(.2, 1, pb).toFixed(4)})`;
    const gp = inv(16.62, 17.0, t);
    finLogo.style.boxShadow = `0 30px 80px -20px rgba(0,0,0,.95), 0 0 0 1px rgba(255,255,255,${(.16 * (1 + .3 * gp)).toFixed(3)}), 0 0 ${(70 * gp).toFixed(1)}px -10px rgba(96,227,128,${(.28 * gp).toFixed(3)})`;
    const wp = E.outQuart(inv(16.72, 17.14, t));
    finWord.style.transform = `translateY(${((1 - wp) * 112).toFixed(2)}%)`;
    const tp = E.outQuart(inv(17.2, 17.6, t));
    finTag.style.transform = `translateY(${((1 - tp) * 118).toFixed(2)}%)`;
    const pp = E.outBack(inv(17.72, 18.08, t), 1.9);
    finPill.style.opacity = inv(17.72, 17.86, t).toFixed(3);
    finPill.style.transform = `translateY(${((1 - pp) * 26).toFixed(2)}px) scale(${lerp(.42, 1, pp).toFixed(4)})`;
    for (let i = 0; i < chipEls.length; i++) {
      const s0 = 18.22 + i * 0.075;
      const p = E.outBack(inv(s0, s0 + 0.34, t), 1.9);
      chipEls[i].style.opacity = inv(s0, s0 + 0.12, t).toFixed(3);
      chipEls[i].style.transform = `translateY(${((1 - p) * 16).toFixed(2)}px) scale(${lerp(.7, 1, p).toFixed(4)})`;
    }
    finCap.style.opacity = inv(18.7, 19.0, t).toFixed(3);
    for (let i = 0; i < 4; i++) {
      const p = E.outCubic(inv(16.8 + i * 0.06, 17.3 + i * 0.06, t));
      fEdges[i].style.opacity = (.2 * p).toFixed(3);
      fEdges[i].style.transform = `translate(${((1 - p) * 40 * (i % 2 ? 1 : -1)).toFixed(2)}px,${((1 - p) * 20).toFixed(2)}px) rotate(${FEDGES[i].rot}deg)`;
    }
    const sh = inv(19.16, 19.72, t);
    pillShine.style.opacity = (t >= 19.16 && t < 19.72) ? '1' : '0';
    pillShine.style.transform = `translateX(${lerp(-170, T.pillW + 40, E.inOutCubic(sh)).toFixed(1)}px) skewX(-20deg)`;
    for (let k = 0; k < 2; k++) {
      const c0 = 16.66 + k * 0.07, c1 = 17.5 + k * 0.08;
      const rr = frings[k];
      const on = t >= c0 && t <= c1;
      rr.style.display = on ? 'block' : 'none';
      if (on) {
        const q = inv(c0, c1, t);
        const d = lerp(70, 860, E.outCubic(q));
        rr.style.width = d.toFixed(1) + 'px'; rr.style.height = d.toFixed(1) + 'px';
        rr.style.margin = `${(-d / 2).toFixed(1)}px 0 0 ${(-d / 2).toFixed(1)}px`;
        rr.style.left = T.logoCenter[0] + 'px'; rr.style.top = T.logoCenter[1] + 'px';
        rr.style.opacity = (Math.pow(1 - q, 1.5) * .8).toFixed(3);
      }
    }
  }

  /* ---------------- CURSOR + CLICK RINGS ---------------- */
  const cp = cursorPos(t);
  let co = 0;
  if (t >= 2.25 && t < 10.0) co = inv(2.25, 2.31, t);
  else if (t >= 10.0 && t < 10.24) co = 1 - inv(10.04, 10.22, t);
  else if (t >= 15.66 && t < 16.5) co = inv(15.66, 15.72, t);
  else if (t >= 16.5 && t < 16.74) co = 1 - inv(16.5, 16.7, t);
  let cs2 = 1;
  for (const c of CLICKS) {
    if (t >= c.t - 0.09 && t < c.t) cs2 = Math.min(cs2, lerp(1, 0.82, E.inQuad(inv(c.t - 0.09, c.t, t))));
    else if (t >= c.t && t < c.t + 0.2) cs2 = Math.min(cs2, lerp(0.82, 1, E.outBack(inv(c.t, c.t + 0.2, t), 2.2)));
  }
  if (t >= 16.5) cs2 *= lerp(1, .72, E.outCubic(inv(16.5, 16.72, t)));
  cursorEl.style.transform = `translate(${(cp[0] - 4).toFixed(2)}px,${(cp[1] - 4).toFixed(2)}px) scale(${cs2.toFixed(4)})`;
  cursorEl.style.opacity = co.toFixed(3);
  for (const c of CLICKS) {
    const on = t >= c.t && t <= c.t + 0.42;
    if (!on) { c.el.style.opacity = '0'; continue; }
    const q = inv(c.t, c.t + 0.42, t);
    c.el.style.opacity = (Math.pow(1 - q, 1.6) * 0.9).toFixed(3);
    c.el.style.transform = `scale(${(0.35 + 1.5 * E.outCubic(q)).toFixed(4)})`;
  }
}

/* =====================================================================
   INIT
   ===================================================================== */
window.seek = seek;
window.DUR = DUR;
window.__ready = (async () => {
  try {
    await Promise.all([
      document.fonts.load('600 88px Manrope'),
      document.fonts.load('700 20px Manrope'),
      document.fonts.load('500 18px Manrope'),
      document.fonts.load('700 20px "JetBrains Mono"'),
      document.fonts.load('500 15px "JetBrains Mono"'),
    ]);
  } catch (e) { /* fall through to fonts.ready */ }
  await document.fonts.ready;
  await Promise.all([...document.images].map(img => img.decode ? img.decode().catch(() => {}) : Promise.resolve()));
  measure();
  makeClicks();
  const q = new URLSearchParams(location.search).get('t');
  seek(q !== null ? parseFloat(q) : 0);
  window.__readyDone = true;
  return true;
})();
})();
