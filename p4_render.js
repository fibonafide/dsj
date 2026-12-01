
// ============================================================================
// === RENDERER (Canvas 2D) – scenografia, skocznia, skoczek, HUD ===
// ============================================================================
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const R = { t: 0, sc: 10, cam: { x: 0, y: 0, z: 1 }, pose: null, parts: [], flakes: [], scenes: {} };
const BASE_SC = () => H / 62;                    // piksele na metr przy zoomie 1
const w2sx = x => (x - R.cam.x) * R.sc + W / 2;
const w2sy = y => H / 2 - (y - R.cam.y) * R.sc;

/** Palety kolorów dla motywów pogody / pory dnia. */
const THEMES = {
  day:      { sky: ['#2f6fd0', '#a9dbff'], mt: ['#8da4c8', '#6a83aa'], mtSnow: '#eef6ff', forest: '#1d4a2c', snow: '#f5f9ff', snowDark: '#c9d8ea', sun: '#fff6b0', clouds: 4 },
  cloudy:   { sky: ['#6d7b8f', '#c4ced8'], mt: ['#8794a6', '#6c7a8c'], mtSnow: '#e3e9ef', forest: '#2b4535', snow: '#eef2f6', snowDark: '#c3ccd7', clouds: 10 },
  sunset:   { sky: ['#2a1c55', '#ff8a3c'], mt: ['#6b4a78', '#4a3260'], mtSnow: '#ffc9a8', forest: '#241a33', snow: '#ffe9dc', snowDark: '#d9b3ad', sun: '#ffb347', clouds: 3 },
  snowfall: { sky: ['#56667c', '#b6c3d1'], mt: ['#8090a5', '#67778c'], mtSnow: '#e6edf4', forest: '#2a3f36', snow: '#f0f4f8', snowDark: '#c2ccd8', clouds: 8, snowing: true },
  night:    { sky: ['#01030f', '#162452'], mt: ['#1b2444', '#121a33'], mtSnow: '#55648f', forest: '#0a140f', snow: '#dfe8ff', snowDark: '#94a5c8', moon: true, stars: true, lights: true },
  aurora:   { sky: ['#00020a', '#0a2036'], mt: ['#152437', '#0d1828'], mtSnow: '#4f7088', forest: '#06110d', snow: '#d9f0ff', snowDark: '#8fb0c6', stars: true, aurora: true, lights: true, moon: true },
};

/** Generuje (raz na skocznię) dekoracje: drzewa, flagi, kibiców, banery, gwiazdy. */
function getScene(h) {
  if (R.scenes[h.id]) return R.scenes[h.id];
  const rng = mulberry32(h.K * 7919);
  const top = h.inrun.pts[0], end = h.land.pts[h.land.pts.length - 1];
  const sc = { trees: [], flags: [], crowd: [], banners: [], stars: [], clouds: [], lights: [] };
  for (let x = top.x - 160; x < end.x + 120; x += 2 + rng() * 6) {
    if (x > -2 && x < h.outrunL * 0.9 && rng() < 0.55) continue; // rzadziej przy zeskoku
    sc.trees.push({ x, dy: rng() * 6 - 1, s: 5 + rng() * 7, c: rng() });
  }
  // chorągiewki wiatru na zeskoku i przy progu
  for (let l = 0.25 * h.K; l <= h.HS + 15; l += Math.max(10, h.K / 6)) sc.flags.push({ l, c: sc.flags.length % 2 });
  sc.flags.push({ inrun: true, s: h.inrun.len - 12, c: 0 }, { inrun: true, s: h.inrun.len * 0.45, c: 1 });
  // kibice: trybuna na płaskim wybiegu
  const l0 = h.outrunL + 8, l1 = h.outrunL + 0.45 * h.K + 55;
  const cols = ['#e3262e', '#ffffff', '#1f5fd1', '#ffd400', '#1d9a3a', '#ff7f11', '#8e44ad', '#111'];
  for (let row = 0; row < 7; row++) {
    for (let l = l0; l < l1; l += 0.75 + rng() * 0.5) {
      if (rng() < 0.12) continue;
      sc.crowd.push({ l, row, c: cols[Math.floor(rng() * cols.length)], ph: rng() * 6.28, flag: rng() < 0.08, hat: rng() < 0.3 ? cols[Math.floor(rng() * 4)] : null });
    }
  }
  const texts = ['POLSKA', 'DISCO POLO FM', 'DSJ 2.1', 'BIGOS TEAM', 'KIBICE!', 'ZAKOPANE', 'HOP SIUP', 'GO GO GO'];
  for (let l = l0 + 3, i = 0; l < l1 - 8; l += 14, i++) sc.banners.push({ l, t: texts[i % texts.length], c: i % 3 });
  for (let i = 0; i < 160; i++) sc.stars.push({ x: rng(), y: rng() * 0.7, r: rng() * 1.4 + 0.3, p: rng() * 6.28 });
  for (let i = 0; i < 14; i++) sc.clouds.push({ x: rng() * 3000, y: 0.05 + rng() * 0.35, w: 80 + rng() * 200, p: 0.03 + rng() * 0.06 });
  for (let l = 0.3 * h.K; l < h.HS + 40; l += h.K / 3) sc.lights.push(l);
  sc.judgeL = 0.62 * h.K;
  R.scenes[h.id] = sc;
  return sc;
}

/** Pozy skoczka (w układzie nart, metry, oś Y w górę, kostka w (0,0)). */
const POSES = {
  sit:      { a1: [0, .1], k1: [.32, .45], a2: [0, .1], k2: [.3, .43], hp: [-.12, .55], sh: [-.02, 1.12], hd: [.05, 1.35], h1: [.3, .72], h2: [.28, .7] },
  crouch:   { a1: [0, .1], k1: [.42, .4], a2: [0, .1], k2: [.4, .38], hp: [-.12, .58], sh: [.5, .78], hd: [.73, .84], h1: [-.28, .5], h2: [-.22, .47] },
  extend:   { a1: [0, .1], k1: [.3, .55], a2: [0, .1], k2: [.28, .53], hp: [.25, 1.0], sh: [.85, 1.35], hd: [1.07, 1.45], h1: [.15, .85], h2: [.2, .8] },
  flight:   { a1: [0, .08], k1: [.42, .28], a2: [0, .08], k2: [.42, .24], hp: [.85, .45], sh: [1.45, .68], hd: [1.7, .76], h1: [.75, .3], h2: [.8, .26] },
  prep:     { a1: [0, .1], k1: [.32, .5], a2: [0, .1], k2: [.3, .48], hp: [.2, .98], sh: [.55, 1.5], hd: [.62, 1.74], h1: [1.0, 1.25], h2: [-.2, 1.3] },
  telemark: { a1: [.38, .1], k1: [.55, .5], a2: [-.42, .1], k2: [-.28, .32], hp: [.05, .78], sh: [.2, 1.32], hd: [.25, 1.56], h1: [.75, 1.25], h2: [-.5, 1.2] },
  twoleg:   { a1: [0, .1], k1: [.38, .45], a2: [0, .1], k2: [.36, .43], hp: [0, .75], sh: [.35, 1.28], hd: [.43, 1.52], h1: [.75, .95], h2: [.7, .9] },
  stand:    { a1: [0, .1], k1: [.08, .58], a2: [0, .1], k2: [.06, .56], hp: [0, 1.0], sh: [.05, 1.55], hd: [.08, 1.79], h1: [.35, 2.05], h2: [-.25, 2.05] },
  tumble:   { a1: [0, .1], k1: [.4, .4], a2: [0, .1], k2: [.45, .3], hp: [.05, .6], sh: [.5, .95], hd: [.55, 1.2], h1: [.9, .6], h2: [-.3, 1.1] },
};
function mixPose(a, b, t) {
  const o = {};
  for (const k in a) o[k] = [lerp(a[k][0], b[k][0], t), lerp(a[k][1], b[k][1], t)];
  return o;
}
/** Docelowa poza i kąt nart (świat) na podstawie stanu skoczka. Zwraca dane do migawki. */
function viewOf(j, h) {
  const v = { x: j.x, y: j.y, ang: 0, pa: 'crouch', pb: 'crouch', pm: 0, pp: 0, ph: j.phase, rag: null, tum: 0 };
  if (j.phase === 'gate' || j.phase === 'inrun') {
    v.ang = -inrunAt(h, j.s).a;
    v.pa = v.pb = j.phase === 'gate' ? 'sit' : (j.pressT != null ? 'extend' : 'crouch');
    if (j.phase === 'inrun' && j.s < h.gateS + 3 && j.pressT == null) { v.pb = 'sit'; v.pm = 1 - clamp((j.s - (j.s0 || 0)) / 3, 0, 1); v.pa = 'crouch'; }
  } else if (j.phase === 'flight') {
    const va = Math.atan2(j.vy, j.vx);
    v.ang = lerp(-h.gamma * DEG, va + j.aoa * DEG, j.blend);
    v.pa = j.takeoffT == null ? 'crouch' : 'extend'; v.pb = 'flight'; v.pm = j.blend; v.pp = j.prep;
    if (j.somersault) { v.pa = v.pb = 'tumble'; v.tum = j.tumble; v.pp = 0; }
  } else if (j.phase === 'outrun' || (j.phase === 'stopped' && !j.rag)) {
    v.ang = -landAtL(h, j.l).a;
    const lt = j.landType === 'telemark' ? 'telemark' : 'twoleg';
    const t = j.outT || 9;
    v.pa = lt; v.pb = 'twoleg'; v.pm = clamp((t - 1.3) / 0.8, 0, 1);
    if (j.phase === 'stopped' || j.v < 6) { v.pa = 'twoleg'; v.pb = 'stand'; v.pm = j.phase === 'stopped' ? 1 : clamp((6 - j.v) / 4, 0, 1); }
  } else if (j.rag) {
    const r = j.rag;
    v.rag = [r.b.x, r.b.y, r.b.a, r.s[0].x, r.s[0].y, r.s[0].a, r.s[1].x, r.s[1].y, r.s[1].a];
    v.pa = v.pb = 'tumble';
  }
  return v;
}
function targetPose(v) {
  let p = mixPose(POSES[v.pa], POSES[v.pb], v.pm);
  if (v.pp > 0) p = mixPose(p, POSES.prep, v.pp);
  return p;
}

/** Kamera: płynne podążanie z wyprzedzeniem i dynamicznym zoomem. */
function updateCam(cam, j, h, dt, snap) {
  let tx = j.x, ty = j.y, tz = 1.45;
  if (j.phase === 'gate') { tz = 1.6; ty += 3; }
  else if (j.phase === 'inrun') {
    tx += j.v * 0.18; tz = 1.45;
    const toEdge = h.inrun.len - j.s;
    if (toEdge < 25) tz = lerp(1.95, 1.45, toEdge / 25);   // zoom przy wybiciu
  } else if (j.phase === 'flight') {
    const hgt = Math.max(0, j.hgt);
    tx += j.vx * 0.3; ty += j.vy * 0.12 - hgt * 0.38;
    tz = clamp(1.6 - hgt / 26, 0.8, 1.6);
    if (j.flightT < 0.5) tz = Math.max(tz, lerp(1.95, tz, j.flightT / 0.5));
    if (hgt < 4 && j.vy < 0) tz = lerp(1.9, tz, hgt / 4);  // zoom przy lądowaniu
  } else if (j.phase === 'outrun' || j.phase === 'stopped') { tx += (j.v || 0) * 0.25; tz = 1.5; ty += 1.5; }
  else if (j.phase === 'crash') { tz = 1.6; }
  const k = snap ? 1 : Math.min(1, dt * 5), kz = snap ? 1 : Math.min(1, dt * 2.2);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (tz - cam.z) * kz;
}

// ---------------------------------------------------------------- tło
function drawSky(h, th, sc) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.sky[0]); g.addColorStop(1, th.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (th.stars) {
    for (const s of sc.stars) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(R.t * 2 + s.p);
      ctx.fillStyle = '#fff'; ctx.fillRect(s.x * W, s.y * H, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }
  if (th.aurora) {
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const y = H * (0.18 + k * 0.06) + Math.sin(x * 0.006 + R.t * 0.4 + k) * 30 + Math.sin(x * 0.017 - R.t * 0.7) * 12;
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.lineTo(W, 0); ctx.lineTo(0, 0); ctx.closePath();
      const ga = ctx.createLinearGradient(0, H * 0.05, 0, H * 0.35);
      ga.addColorStop(0, 'rgba(60,255,160,0)'); ga.addColorStop(1, k === 1 ? 'rgba(150,80,255,0.18)' : 'rgba(60,255,160,0.16)');
      ctx.fillStyle = ga; ctx.fill();
    }
  }
  if (th.sun) {
    const sx = W * 0.78, sy = H * (th.sky[1] === '#ff8a3c' ? 0.55 : 0.16);
    const gs = ctx.createRadialGradient(sx, sy, 5, sx, sy, 90);
    gs.addColorStop(0, th.sun); gs.addColorStop(0.3, th.sun + 'aa'); gs.addColorStop(1, th.sun + '00');
    ctx.fillStyle = gs; ctx.fillRect(sx - 90, sy - 90, 180, 180);
  }
  if (th.moon) {
    ctx.fillStyle = '#f4f1d0'; ctx.beginPath(); ctx.arc(W * 0.82, H * 0.14, 22, 0, 7); ctx.fill();
    ctx.fillStyle = th.sky[0]; ctx.beginPath(); ctx.arc(W * 0.82 + 9, H * 0.14 - 5, 19, 0, 7); ctx.fill();
  }
  // chmury (parallax)
  if (th.clouds) {
    ctx.fillStyle = th.stars ? 'rgba(40,50,80,.4)' : 'rgba(255,255,255,.75)';
    for (let i = 0; i < th.clouds; i++) {
      const c = sc.clouds[i];
      const x = ((c.x - R.cam.x * BASE_SC() * c.p + R.t * 6) % (W + 400) + W + 400) % (W + 400) - 200;
      const y = H * c.y;
      for (let b = 0; b < 4; b++) { ctx.beginPath(); ctx.ellipse(x + b * c.w * 0.22, y + (b % 2) * 6, c.w * 0.25, 16 + (b % 2) * 8, 0, 0, 7); ctx.fill(); }
    }
  }
}
/** Góry i las w tle – nieskończony parallax z sumy sinusów. */
function drawMountains(th) {
  const bs = BASE_SC();
  const layers = [
    { f: 0.06, base: 0.55, amp: 0.25, fr: 0.0021, col: th.mt[0], snow: true },
    { f: 0.14, base: 0.66, amp: 0.17, fr: 0.0037, col: th.mt[1], snow: true },
    { f: 0.3, base: 0.76, amp: 0.06, fr: 0.011, col: th.forest, trees: true },
  ];
  for (const L of layers) {
    const ox = R.cam.x * bs * L.f, oy = clamp(R.cam.y * bs * L.f * 0.35, -H * 0.15, H * 0.25);
    const yAt = sx => {
      const u = (sx + ox) * L.fr;
      let y = Math.sin(u) * 0.5 + Math.sin(u * 2.3 + 1.3) * 0.3 + Math.sin(u * 5.1 + 0.4) * 0.2;
      if (L.trees) y += ((Math.floor((sx + ox) / 7) * 9301 + 49297) % 233280) / 233280 * 0.6 * (((sx + ox) % 7) / 7 < 0.5 ? 1 : -1) * 0.5;
      return H * L.base + oy - y * L.amp * H;
    };
    ctx.fillStyle = L.col; ctx.beginPath(); ctx.moveTo(0, H);
    for (let sx = -10; sx <= W + 10; sx += L.trees ? 4 : 8) ctx.lineTo(sx, yAt(sx));
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    if (L.snow) { // ośnieżone szczyty
      ctx.fillStyle = th.mtSnow; ctx.beginPath();
      let on = false;
      for (let sx = -10; sx <= W + 10; sx += 8) {
        const y = yAt(sx), lim = H * L.base + oy - L.amp * H * 0.35;
        if (y < lim) { if (!on) { ctx.moveTo(sx, lim); on = true; } ctx.lineTo(sx, y); }
        else if (on) { ctx.lineTo(sx, lim); ctx.closePath(); ctx.fill(); ctx.beginPath(); on = false; }
      }
      if (on) { ctx.lineTo(W + 10, H * L.base + oy - L.amp * H * 0.35); ctx.closePath(); ctx.fill(); }
    }
  }
}

// ---------------------------------------------------------------- skocznia
function drawTree(x, y, s, th, c) {
  const sx = w2sx(x), sy = w2sy(y), p = s * R.sc;
  if (sx < -p || sx > W + p) return;
  ctx.fillStyle = '#3b2a1a'; ctx.fillRect(sx - p * 0.05, sy - p * 0.2, p * 0.1, p * 0.2);
  ctx.fillStyle = c < 0.5 ? th.forest : shade(th.forest, 18);
  for (let k = 0; k < 3; k++) {
    const w = p * (0.42 - k * 0.1), y0 = sy - p * (0.15 + k * 0.25);
    ctx.beginPath(); ctx.moveTo(sx - w, y0); ctx.lineTo(sx + w, y0); ctx.lineTo(sx, y0 - p * 0.45); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = th.snow; // śnieg na gałęziach
  ctx.beginPath(); ctx.moveTo(sx - p * 0.12, sy - p * 0.78); ctx.lineTo(sx + p * 0.12, sy - p * 0.78); ctx.lineTo(sx, sy - p * 0.95); ctx.fill();
}
function shade(hex, d) {
  const n = parseInt(hex.slice(1), 16);
  const c = k => clamp(((n >> k) & 255) + d, 0, 255);
  return 'rgb(' + c(16) + ',' + c(8) + ',' + c(0) + ')';
}
function visibleL(h) { // zakres l zeskoku widoczny na ekranie
  const x0 = R.cam.x - W / 2 / R.sc - 10, x1 = R.cam.x + W / 2 / R.sc + 10;
  return [landAtX(h, x0).l, landAtX(h, x1).l];
}
function drawHill(h, th, sc, lines) {
  const top = h.inrun.pts[0];
  const [lv0, lv1] = visibleL(h);
  // drzewa za skocznią
  for (const t of sc.trees) drawTree(t.x, terrainY(h, t.x) + t.dy, t.s, th, t.c);
  // wieża sędziowska
  const jp = landAtL(h, sc.judgeL);
  const jx = jp.x - 6, jy = jp.y + 14;
  ctx.fillStyle = '#5a6272'; ctx.fillRect(w2sx(jx), w2sy(jy + 9), 12 * R.sc, (jy + 9 - terrainY(h, jx) + 4) * R.sc);
  ctx.fillStyle = '#9fd3ff';
  for (let k = 0; k < 5; k++) ctx.fillRect(w2sx(jx + 0.6 + k * 2.2), w2sy(jy + 7.5), 1.6 * R.sc, 2.2 * R.sc);
  ctx.fillStyle = '#323846'; ctx.fillRect(w2sx(jx - 0.5), w2sy(jy + 10), 13 * R.sc, 1 * R.sc);
  // trybuna z kibicami (tylne rzędy)
  drawCrowd(h, sc, true);
  // teren pod rozbiegiem + zeskok (śnieg)
  const gy = Math.min(-h.s - 400, h.land.pts[h.land.pts.length - 1].y - 200);
  ctx.beginPath(); ctx.moveTo(w2sx(top.x - 400), w2sy(terrainY(h, top.x - 400)));
  ctx.lineTo(w2sx(0), w2sy(-h.s));
  const P = h.land.pts, stp = Math.max(1, Math.round(1 / (R.sc * h.land.step)));
  for (let i = 0; i < P.length; i += stp) ctx.lineTo(w2sx(P[i].x), w2sy(P[i].y));
  const last = P[P.length - 1];
  ctx.lineTo(w2sx(last.x + 600), w2sy(last.y)); ctx.lineTo(w2sx(last.x + 600), w2sy(gy)); ctx.lineTo(w2sx(top.x - 400), w2sy(gy)); ctx.closePath();
  const gg = ctx.createLinearGradient(0, w2sy(0), 0, w2sy(last.y - 30));
  gg.addColorStop(0, th.snow); gg.addColorStop(1, th.snowDark);
  ctx.fillStyle = gg; ctx.fill();
  // krawędź zeskoku: zielone gałązki (igliwie) i pas boczny
  ctx.lineWidth = Math.max(1.5, 0.35 * R.sc); ctx.strokeStyle = '#2e7d32';
  ctx.setLineDash([Math.max(2, 0.6 * R.sc), Math.max(2, 0.4 * R.sc)]);
  ctx.beginPath();
  for (let l = Math.max(0, lv0); l <= Math.min(h.HS + 30, lv1); l += 0.5) {
    const p = landAtL(h, l), sx = w2sx(p.x), sy = w2sy(p.y) - 0.25 * R.sc;
    l === Math.max(0, lv0) ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
  }
  ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = '#7ea7cf'; ctx.lineWidth = Math.max(1, 0.12 * R.sc); ctx.beginPath();
  for (let i = 0; i < P.length; i += stp) i ? ctx.lineTo(w2sx(P[i].x), w2sy(P[i].y) + 0.6 * R.sc) : ctx.moveTo(w2sx(P[i].x), w2sy(P[i].y) + 0.6 * R.sc);
  ctx.stroke();
  // znaczniki odległości co 5 m, tablice co 10 m
  ctx.font = 'bold ' + Math.max(9, Math.round(0.9 * R.sc)) + 'px "Courier New"'; ctx.textAlign = 'center';
  for (let d = Math.ceil(Math.max(10, lv0) / 5) * 5; d <= Math.min(h.HS + 25, lv1); d += 5) {
    const p = landAtL(h, d), sx = w2sx(p.x), sy = w2sy(p.y);
    const nx = -Math.sin(p.a) * R.sc, ny = -Math.cos(p.a) * R.sc;
    ctx.strokeStyle = '#4a6fa5'; ctx.lineWidth = Math.max(1, 0.12 * R.sc);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - nx * 0.8, sy - ny * 0.8); ctx.stroke();
    if (d % 10 === 0) {
      const bx = sx + nx * 2.2, by = sy + ny * 2.2;
      ctx.strokeStyle = '#333'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(bx, by); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(bx - 1.1 * R.sc, by - 1.3 * R.sc, 2.2 * R.sc, 1.1 * R.sc);
      ctx.fillStyle = '#0d1747'; ctx.fillText(d, bx, by - 0.4 * R.sc);
    }
  }
  // linie K (czerwona), HS (niebieska) oraz linie prowadzenia/rekordu
  const mark = (d, col, lab, w) => {
    if (d == null || d < lv0 - 2 || d > lv1 + 2) return;
    const p = landAtL(h, d), sx = w2sx(p.x), sy = w2sy(p.y), nx = -Math.sin(p.a), ny = -Math.cos(p.a);
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, w * R.sc);
    ctx.beginPath(); ctx.moveTo(sx - nx * 1.2 * R.sc, sy - ny * 1.2 * R.sc); ctx.lineTo(sx + nx * 3.5 * R.sc, sy + ny * 3.5 * R.sc); ctx.stroke();
    if (lab) {
      ctx.fillStyle = col; ctx.font = 'bold ' + Math.max(11, Math.round(1.1 * R.sc)) + 'px "Courier New"';
      ctx.fillText(lab, sx + nx * 4.6 * R.sc, sy + ny * 4.6 * R.sc);
    }
  };
  mark(h.K, '#e3262e', 'K', 0.35); mark(h.HS, '#1f5fd1', 'HS', 0.35);
  for (const L of lines) mark(L.d, L.col, L.lab, 0.25);
  // trybuna – przód: płot, banery, pierwszy rząd
  drawCrowd(h, sc, false);
  // wieża i tor najazdowy
  drawInrun(h, th);
  // flagi wiatru
  for (const f of sc.flags) {
    const p = f.inrun ? inrunAt(h, f.s) : landAtL(h, f.l);
    drawFlag(p.x, p.y + (f.inrun ? 1.2 : 0), f.c);
  }
  // reflektory nocą
  if (th.lights) for (const l of sc.lights) {
    const p = landAtL(h, l), x = p.x - 4, y0 = p.y + 2, y1 = p.y + 24;
    if (w2sx(x) < -200 || w2sx(x) > W + 200) continue;
    ctx.strokeStyle = '#444'; ctx.lineWidth = Math.max(1, 0.3 * R.sc);
    ctx.beginPath(); ctx.moveTo(w2sx(x), w2sy(y0)); ctx.lineTo(w2sx(x), w2sy(y1)); ctx.stroke();
    const sx = w2sx(x), sy = w2sy(y1), r = 9 * R.sc;
    const gl = ctx.createRadialGradient(sx, sy, 1, sx, sy, r);
    gl.addColorStop(0, 'rgba(255,250,220,.9)'); gl.addColorStop(0.15, 'rgba(255,250,200,.25)'); gl.addColorStop(1, 'rgba(255,250,200,0)');
    ctx.fillStyle = gl; ctx.fillRect(sx - r, sy - r, 2 * r, 2 * r);
  }
}
function drawInrun(h, th) {
  const P = h.inrun.pts, n = P.length - 1, stp = Math.max(1, Math.round(1 / (R.sc * h.inrun.step)));
  const top = P[0];
  if (w2sx(0) < -50 && w2sx(top.x) < -50) return;
  // konstrukcja kratownicy pod torem
  ctx.strokeStyle = '#5b6170'; ctx.lineWidth = Math.max(1, 0.25 * R.sc);
  ctx.beginPath();
  let prev = null;
  for (let s = 0; s < h.inrun.len - 3; s += 7) {
    const p = inrunAt(h, s), gy = terrainY(h, p.x);
    if (p.y - gy < 1) continue;
    ctx.moveTo(w2sx(p.x), w2sy(p.y - 1)); ctx.lineTo(w2sx(p.x), w2sy(gy));
    if (prev) { ctx.moveTo(w2sx(prev.x), w2sy(prev.y - 1)); ctx.lineTo(w2sx(p.x), w2sy(gy)); ctx.moveTo(w2sx(prev.x), w2sy(prev.gy)); ctx.lineTo(w2sx(p.x), w2sy(p.y - 1)); }
    prev = { x: p.x, y: p.y, gy };
  }
  ctx.stroke();
  // boczna ściana toru
  ctx.fillStyle = '#20307a'; ctx.beginPath();
  for (let i = 0; i <= n; i += stp) ctx.lineTo(w2sx(P[i].x), w2sy(P[i].y));
  ctx.lineTo(w2sx(0), w2sy(-1.6));
  for (let i = n; i >= 0; i -= stp) ctx.lineTo(w2sx(P[i].x), w2sy(P[i].y - 1.4));
  ctx.closePath(); ctx.fill();
  // próg (stół)
  ctx.fillStyle = '#16225c'; ctx.beginPath();
  ctx.moveTo(w2sx(-6), w2sy(inrunAt(h, h.inrun.len - 6).y - 1.4)); ctx.lineTo(w2sx(0), w2sy(-1.6)); ctx.lineTo(w2sx(0), w2sy(-h.s)); ctx.lineTo(w2sx(-8), w2sy(terrainY(h, -8))); ctx.closePath(); ctx.fill();
  // tor lodowy
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, 0.3 * R.sc); ctx.beginPath();
  for (let i = 0; i <= n; i += stp) i ? ctx.lineTo(w2sx(P[i].x), w2sy(P[i].y)) : ctx.moveTo(w2sx(P[i].x), w2sy(P[i].y));
  ctx.lineTo(w2sx(0), w2sy(0)); ctx.stroke();
  ctx.strokeStyle = '#ffe438'; ctx.lineWidth = Math.max(1, 0.12 * R.sc); ctx.beginPath();
  ctx.moveTo(w2sx(-0.1), w2sy(0.2)); ctx.lineTo(w2sx(-0.1), w2sy(-1.5)); ctx.stroke();
  // belki startowe
  ctx.font = 'bold ' + Math.max(9, Math.round(0.8 * R.sc)) + 'px "Courier New"'; ctx.textAlign = 'center';
  for (let g = 1; g <= 30; g++) {
    const s = gateS(h, g); if (s < 0.3 || s > h.inrun.L1) continue;
    const p = inrunAt(h, s), act = GM.hill === h && GM.gate === g;
    ctx.strokeStyle = act ? '#ffe438' : '#c9d3e0'; ctx.lineWidth = Math.max(1, (act ? 0.3 : 0.15) * R.sc);
    ctx.beginPath(); ctx.moveTo(w2sx(p.x), w2sy(p.y)); ctx.lineTo(w2sx(p.x), w2sy(p.y + 1.6)); ctx.stroke();
    if (act || g % 5 === 0) { ctx.fillStyle = act ? '#ffe438' : '#fff'; ctx.fillText(g, w2sx(p.x), w2sy(p.y + 2.1)); }
  }
  // domek startowy na szczycie
  ctx.fillStyle = '#8a1f1f'; ctx.fillRect(w2sx(top.x - 6), w2sy(top.y + 5), 6 * R.sc, 7 * R.sc);
  ctx.fillStyle = '#ffe438'; ctx.fillRect(w2sx(top.x - 4.5), w2sy(top.y + 3.6), 3 * R.sc, 1.5 * R.sc);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(w2sx(top.x - 7), w2sy(top.y + 5)); ctx.lineTo(w2sx(top.x + 1), w2sy(top.y + 5)); ctx.lineTo(w2sx(top.x - 3), w2sy(top.y + 7.5)); ctx.fill();
}
/** Chorągiewka: kierunek i długość zależą od aktualnego wiatru. */
function drawFlag(x, y, c) {
  const sx = w2sx(x), sy = w2sy(y);
  if (sx < -40 || sx > W + 40) return;
  const pole = 4 * R.sc;
  ctx.strokeStyle = '#ddd'; ctx.lineWidth = Math.max(1, 0.12 * R.sc);
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - pole); ctx.stroke();
  const w = GM.view ? GM.view.w : 0, a = Math.abs(w);
  const dir = w >= 0 ? -1 : 1;                          // wiatr czołowy wieje w stronę rozbiegu (w lewo)
  const len = 1.6 * R.sc, droop = (1 - clamp(a / 2.5, 0, 1)) * 1.2;
  const ang = droop, t = R.t * (4 + a * 3);
  ctx.fillStyle = c ? '#ff6a00' : '#e3262e';
  ctx.beginPath(); ctx.moveTo(sx, sy - pole);
  const ex = sx + dir * len * Math.cos(ang), ey = sy - pole + len * Math.sin(ang);
  const wob = Math.sin(t) * 0.18 * R.sc * (0.3 + a * 0.3);
  ctx.quadraticCurveTo((sx + ex) / 2, (sy - pole + ey) / 2 + wob, ex, ey + 0.35 * R.sc);
  ctx.lineTo(sx, sy - pole + 0.7 * R.sc); ctx.closePath(); ctx.fill();
}
/** Kibice: back=true – trybuna za wybiegiem, false – płot, banery, pierwszy rząd. */
function drawCrowd(h, sc, back) {
  const ex = GM.view ? GM.view.crowd || 0 : 0;
  const [lv0, lv1] = visibleL(h);
  const ps = Math.max(2, 0.9 * R.sc);
  for (const c of sc.crowd) {
    if (c.l < lv0 - 3 || c.l > lv1 + 3) continue;
    if (back !== c.row > 0) continue;
    const p = landAtL(h, c.l);
    const jump = ex * Math.max(0, Math.sin(R.t * 11 + c.ph)) * 0.5;
    const x = w2sx(p.x - c.row * 0.3), y = w2sy(p.y + (back ? 1.4 + c.row * 1.25 : 0.2) + jump);
    ctx.fillStyle = c.c; ctx.fillRect(x - ps * 0.35, y - ps * 1.5, ps * 0.7, ps * 1.1);
    ctx.fillStyle = '#f1c27d'; ctx.fillRect(x - ps * 0.25, y - ps * 2.0, ps * 0.5, ps * 0.5);
    if (c.hat) { ctx.fillStyle = c.hat; ctx.fillRect(x - ps * 0.28, y - ps * 2.15, ps * 0.56, ps * 0.22); }
    if (c.flag) { // machanie flagą
      const fx = x + ps * 0.3, fy = y - ps * 2.6 - Math.sin(R.t * 6 + c.ph) * ps * 0.3 * (0.4 + ex);
      ctx.fillStyle = '#fff'; ctx.fillRect(fx, fy, ps * 1.2, ps * 0.4);
      ctx.fillStyle = '#e3262e'; ctx.fillRect(fx, fy + ps * 0.4, ps * 1.2, ps * 0.4);
    }
  }
  if (back) { // konstrukcja trybuny
    return;
  }
  // płot i banery
  const l0 = h.outrunL + 6, l1 = h.outrunL + 0.45 * h.K + 58;
  if (l1 < lv0 || l0 > lv1) return;
  const a = landAtL(h, l0), b = landAtL(h, l1);
  ctx.fillStyle = 'rgba(30,40,90,.85)';
  ctx.fillRect(w2sx(a.x), w2sy(a.y + 1.1), (b.x - a.x) * R.sc, 1.1 * R.sc);
  ctx.font = 'bold ' + Math.max(8, Math.round(0.75 * R.sc)) + 'px "Courier New"'; ctx.textAlign = 'center';
  for (const bn of sc.banners) {
    const p = landAtL(h, bn.l), x = w2sx(p.x), y = w2sy(p.y + 1.1);
    const bw = 10 * R.sc;
    ctx.fillStyle = ['#e3262e', '#ffe438', '#fff'][bn.c]; ctx.fillRect(x, y, bw, 1.1 * R.sc);
    ctx.fillStyle = bn.c === 0 ? '#fff' : '#0d1747'; ctx.fillText(bn.t, x + bw / 2, y + 0.85 * R.sc);
  }
}

// ---------------------------------------------------------------- skoczek
function drawSki(x0, len, w, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x0, 0); ctx.lineTo(x0 + len - 0.25, 0);
  ctx.quadraticCurveTo(x0 + len, 0, x0 + len + 0.05, 0.14);
  ctx.lineTo(x0 + len - 0.25, w); ctx.lineTo(x0, w); ctx.closePath(); ctx.fill();
}
function limb(a, b, c, wd, col) {
  ctx.strokeStyle = col; ctx.lineWidth = wd;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); if (c) ctx.lineTo(c[0], c[1]); ctx.stroke();
}
/** Rysuje skoczka w danej pozie (p) – układ lokalny już ustawiony. */
function drawBody(p, suit, helmet, skis) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const dark = shade(suit, -50);
  // narty (druga lekko rozchylona – styl V)
  ctx.save(); ctx.translate(p.a2[0], p.a2[1] - 0.1); ctx.rotate(0.05); drawSki(-1.05, 2.5, 0.07, shade(skis, -60)); ctx.restore();
  ctx.save(); ctx.translate(p.a1[0], p.a1[1] - 0.1); drawSki(-1.05, 2.5, 0.08, skis); ctx.restore();
  // tylna noga i ręka
  limb(p.a2, p.k2, p.hp, 0.17, dark);
  limb(p.sh, [(p.sh[0] + p.h2[0]) / 2, (p.sh[1] + p.h2[1]) / 2 - 0.05], p.h2, 0.1, dark);
  // tułów
  limb(p.hp, p.sh, null, 0.3, suit);
  limb(p.a1, p.k1, p.hp, 0.18, suit);
  // numer startowy (plastron)
  ctx.save(); ctx.translate((p.hp[0] + p.sh[0]) / 2, (p.hp[1] + p.sh[1]) / 2); ctx.rotate(Math.atan2(p.sh[1] - p.hp[1], p.sh[0] - p.hp[0]));
  ctx.fillStyle = '#fff'; ctx.fillRect(-0.15, -0.1, 0.3, 0.2); ctx.restore();
  // buty
  ctx.fillStyle = '#222'; ctx.fillRect(p.a1[0] - 0.12, p.a1[1] - 0.08, 0.28, 0.12); ctx.fillRect(p.a2[0] - 0.12, p.a2[1] - 0.08, 0.28, 0.12);
  // przednia ręka
  limb(p.sh, [(p.sh[0] + p.h1[0]) / 2, (p.sh[1] + p.h1[1]) / 2 - 0.05], p.h1, 0.1, suit);
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(p.h1[0], p.h1[1], 0.06, 0, 7); ctx.fill();
  // głowa: kask + gogle
  ctx.fillStyle = helmet; ctx.beginPath(); ctx.arc(p.hd[0], p.hd[1], 0.15, 0, 7); ctx.fill();
  const fa = Math.atan2(p.hd[1] - p.sh[1], p.hd[0] - p.sh[0]) - Math.PI / 2;
  ctx.save(); ctx.translate(p.hd[0], p.hd[1]); ctx.rotate(fa);
  ctx.fillStyle = '#ffb400'; ctx.fillRect(0.02, -0.03, 0.15, 0.08); ctx.restore();
}
function drawJumper(v, dt, look) {
  const tp = targetPose(v);
  if (!R.pose || dt < 0) R.pose = tp;
  else R.pose = mixPose(R.pose, tp, 1 - Math.exp(-dt * 14));
  const K = R.sc * 1.55; // lekkie powiększenie sylwetki dla czytelności
  if (v.rag) {
    const r = v.rag;
    for (let k = 0; k < 2; k++) {
      ctx.save(); ctx.translate(w2sx(r[3 + k * 3]), w2sy(r[4 + k * 3])); ctx.scale(K, -K); ctx.rotate(r[5 + k * 3]);
      drawSki(-1.25, 2.5, 0.08, k ? shade(look.skis, -60) : look.skis); ctx.restore();
    }
    ctx.save(); ctx.translate(w2sx(r[0]), w2sy(r[1])); ctx.scale(K, -K); ctx.rotate(r[2]); ctx.translate(-0.4, -0.6);
    const p = Object.assign({}, POSES.tumble); drawBody(p, look.suit, look.helmet, 'rgba(0,0,0,0)'); ctx.restore();
    return;
  }
  ctx.save(); ctx.translate(w2sx(v.x), w2sy(v.y)); ctx.scale(K, -K); ctx.rotate(v.ang + v.tum);
  // cień/aura dla kontrastu na białym tle
  drawBody(R.pose, look.suit, look.helmet, look.skis);
  ctx.restore();
}

// ---------------------------------------------------------------- cząsteczki
function spray(x, y, n, vx, vy, spread) {
  for (let i = 0; i < n; i++) R.parts.push({ x, y, vx: vx + (Math.random() - 0.5) * spread, vy: vy + Math.random() * spread * 0.6, life: 0.6 + Math.random() * 0.8, r: 0.08 + Math.random() * 0.15 });
}
function stepParts(dt) {
  for (const p of R.parts) { p.vy -= 6 * dt; p.vx *= 1 - dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  R.parts = R.parts.filter(p => p.life > 0);
}
function drawParts() {
  ctx.fillStyle = '#ffffff';
  for (const p of R.parts) { ctx.globalAlpha = clamp(p.life, 0, 1); const s = Math.max(1.5, p.r * R.sc); ctx.fillRect(w2sx(p.x) - s / 2, w2sy(p.y) - s / 2, s, s); }
  ctx.globalAlpha = 1;
}
function drawSnowfall(dt, th, w) {
  const n = th.snowing ? 220 : (th.stars ? 0 : 40);
  while (R.flakes.length < n) R.flakes.push({ x: Math.random() * W, y: Math.random() * H, s: 1 + Math.random() * 2.5, v: 30 + Math.random() * 60 });
  R.flakes.length = n;
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  for (const f of R.flakes) {
    f.y += f.v * dt; f.x += (-w * 25 + Math.sin(R.t + f.v) * 10) * dt;
    if (f.y > H) { f.y = -5; f.x = Math.random() * W; }
    if (f.x < -5) f.x = W + 4; if (f.x > W + 5) f.x = -4;
    ctx.fillRect(f.x, f.y, f.s, f.s);
  }
}

// ---------------------------------------------------------------- HUD
function hudBox(x, y, w, h) {
  ctx.fillStyle = 'rgba(13,23,71,.85)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
}
function txt(s, x, y, col, size, align) {
  ctx.font = 'bold ' + (size || 14) + 'px "Courier New", monospace'; ctx.textAlign = align || 'left';
  ctx.fillStyle = '#000'; ctx.fillText(s, x + 2, y + 2);
  ctx.fillStyle = col || '#fff'; ctx.fillText(s, x, y);
}
/** Wskaźnik wiatru: strzałka (zielona = pod narty, czerwona = w plecy) i wartość w m/s. */
function drawWindGauge(w, x, y) {
  hudBox(x - 85, y, 170, 56);
  txt('WIATR', x, y + 16, '#9fd3ff', 12, 'center');
  const col = Math.abs(w) < 0.05 ? '#ccc' : w > 0 ? '#6dff7a' : '#ff5555';
  const len = 18 + Math.min(1, Math.abs(w) / 3) * 34, dir = w >= 0 ? -1 : 1;
  ctx.save(); ctx.translate(x - 30, y + 36);
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-dir * len / 2, 0); ctx.lineTo(dir * len / 2, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(dir * (len / 2 + 9), 0); ctx.lineTo(dir * len / 2 - dir * 2, -8); ctx.lineTo(dir * len / 2 - dir * 2, 8); ctx.fill();
  ctx.restore();
  txt((w >= 0 ? '+' : '') + w.toFixed(2), x + 42, y + 42, col, 17, 'center');
  txt('m/s', x + 42, y + 53, '#9fd3ff', 9, 'center');
}
function drawAoaMeter(aoa, x, y) {
  const w = 200;
  hudBox(x, y, w + 20, 44);
  txt('SYLWETKA', x + 10, y + 15, '#9fd3ff', 11);
  const m = a => x + 10 + clamp((a - 0) / 60, 0, 1) * w;
  ctx.fillStyle = '#8a1f1f'; ctx.fillRect(x + 10, y + 22, w, 12);
  ctx.fillStyle = '#c9a400'; ctx.fillRect(m(18), y + 22, m(44) - m(18), 12);
  ctx.fillStyle = '#1d9a3a'; ctx.fillRect(m(25), y + 22, m(35) - m(25), 12);
  ctx.fillStyle = '#fff'; ctx.fillRect(m(aoa) - 2, y + 18, 4, 20);
  txt('◀ przód', x + 10, y + 43, '#ccc', 9); txt('tył ▶', x + w + 10, y + 43, '#ccc', 9, 'right');
}
function drawStartLight(state, x, y) {
  hudBox(x - 46, y, 92, 34);
  const c = [state === 0 ? '#ff2a2a' : '#401010', state === 1 ? '#ffd400' : '#403a10', state === 2 ? '#2aff4a' : '#103a16'];
  c.forEach((col, i) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x - 26 + i * 26, y + 17, 10, 0, 7); ctx.fill(); });
}
