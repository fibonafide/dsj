// ============================================================================
// === PHYSICS START ===  (czysta logika – bez DOM, testowalna w Node.js)
// ============================================================================
const G = 9.81, DEG = Math.PI / 180, DT = 1 / 120;
const AIR_K = 0.5 * 1.2 / 68;            // ½·ρ / masa skoczka (68 kg z nartami)
const MU_INRUN = 0.022, INRUN_CDA = 0.15; // tarcie w torach i opór w pozycji najazdowej
const AOA_OPT = 30;                      // optymalny kąt natarcia (stopnie)
const AOA_INSTAB = 0.75;                 // niestabilność sylwetki – skoczek „ucieka” od optimum
const LEAN_RATE = 80;                    // prędkość korekty sylwetki klawiszami (°/s)
const TAKEOFF_V = 2.6, JUMP_WINDOW = 0.25; // prędkość wybicia (m/s) i okno czasowe (s)
const GATE_STEP = 1.0;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const round1 = v => Math.round(v * 10) / 10;
const round05 = v => Math.round(v * 2) / 2;

/** Deterministyczny generator liczb losowych (do kalibracji i generowania scenerii). */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randn(rng) { let u = 0; while (!u) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); }

/** Powierzchnia nośna i oporu (Cx·A) w funkcji kąta natarcia – uproszczony model aerodynamiczny V-stylu. */
function liftArea(a) { return 0.65 * Math.exp(-(((a - 36) / 26) ** 2)); }
function dragArea(a) { const s = Math.sin(a * DEG); return 0.2 + 1.0 * s * s; }

/** Definicje skoczni. alpha – kąt rozbiegu, gamma – kąt progu, beta – kąt zeskoku, s – wysokość progu. */
const HILL_DEFS = [
  { id: 'k50', name: 'Mała Krokiew', label: 'K-50 Treningowa', K: 50, HS: 56, beta: 33, alpha: 32, gamma: 10, s: 1.3, Lin: 62, mv: 2.4, kPts: 60, windBias: 0.1, windSd: 0.5, theme: 'day', rec: [57.5, 'Jan Wierchowski'] },
  { id: 'k90', name: 'Średnia Krokiew', label: 'K-90 Średnia', K: 90, HS: 100, beta: 34.5, alpha: 34, gamma: 10.5, s: 2.2, Lin: 85, mv: 2.0, kPts: 60, windBias: 0.15, windSd: 0.6, theme: 'cloudy', rec: [101.5, 'Lars Haugen'] },
  { id: 'k120', name: 'Wielka Krokiew', label: 'K-120 Duża', K: 120, HS: 134, beta: 35, alpha: 35, gamma: 11, s: 3.0, Lin: 105, mv: 1.8, kPts: 60, windBias: 0.2, windSd: 0.7, theme: 'sunset', rec: [136, 'Klaus Adler'] },
  { id: 'k140', name: 'Lodowa Skała', label: 'K-140 Nordycka', K: 140, HS: 155, beta: 35.5, alpha: 36, gamma: 11, s: 3.2, Lin: 112, mv: 1.8, kPts: 60, windBias: 0.1, windSd: 0.8, theme: 'snowfall', rec: [157, 'Jure Kranjc'] },
  { id: 'k185', name: 'Mamucia', label: 'K-185 Mamucia', K: 185, HS: 205, beta: 36.5, alpha: 37, gamma: 11, s: 3.8, Lin: 150, mv: 1.2, kPts: 120, windBias: 0.2, windSd: 0.9, theme: 'night', rec: [207.5, 'Johann Bakken'] },
  { id: 'k250', name: 'Gigant', label: 'K-250 Gigant', K: 250, HS: 275, beta: 38, alpha: 38.5, gamma: 11.5, s: 4.5, Lin: 185, mv: 1.2, kPts: 120, windBias: 0.25, windSd: 1.0, theme: 'aurora', rec: [277.5, 'Stefan Huber'] },
];

/** Buduje geometrię skoczni: rozbieg (parametryzowany długością łuku s) i zeskok (długością łuku l = odległość). */
function buildHill(def) {
  const h = Object.assign({}, def);
  const step = 0.25;
  // --- rozbieg: prosta, łuk przejściowy, próg ---
  const T = 4 + def.K * 0.015, R = 40 + def.K * 0.45;
  const Lc = (def.alpha - def.gamma) * DEG * R;
  const L1 = def.Lin - Lc - T;
  const ip = []; let x = 0, y = 0;
  const n = Math.round(def.Lin / step);
  for (let i = 0; i <= n; i++) {
    const s = i * step;
    const a = s < L1 ? def.alpha : s < L1 + Lc ? def.alpha - ((s - L1) / Lc) * (def.alpha - def.gamma) : def.gamma;
    ip.push({ s, x, y, a: a * DEG });
    x += Math.cos(a * DEG) * step; y -= Math.sin(a * DEG) * step;
  }
  const ex = ip[n].x, ey = ip[n].y;
  ip.forEach(p => { p.x -= ex; p.y -= ey; });
  h.inrun = { pts: ip, step, len: n * step, L1, Lc, T };
  // --- zeskok: bula, część stroma (do K), łuk do HS i wypłaszczenie, wybieg, przeciwstok ---
  const K = def.K, HS = def.HS, b = def.beta, lP = 0.42 * K, R2 = 0.5 * K, flat = 0.45 * K + 70, counter = 30;
  const phi0 = def.gamma + 3;
  const total = HS + R2 + flat + counter;
  const lp = []; x = 0; y = -def.s;
  const m = Math.round(total / step);
  for (let i = 0; i <= m; i++) {
    const l = i * step; let p;
    if (l < lP) p = phi0 + (b - phi0) * smooth(l / lP);
    else if (l < K) p = b;
    else if (l < HS) p = b - 3.5 * (l - K) / (HS - K);
    else if (l < HS + R2) p = (b - 3.5) * (1 - smooth((l - HS) / R2));
    else if (l < HS + R2 + flat) p = 0;
    else p = -5;
    lp.push({ l, x, y, a: p * DEG });
    x += Math.cos(p * DEG) * step; y -= Math.sin(p * DEG) * step;
  }
  h.land = { pts: lp, step, len: m * step };
  h.outrunL = HS + R2;
  h.terrainAng = (def.alpha - 13) * DEG;
  h.gateNo = 15;
  return h;
}
/** Teren pod rozbiegiem (dla x<0) lub zeskok. */
function terrainY(h, x) { return x < 0 ? -h.s + -x * Math.tan(h.terrainAng) : landAtX(h, x).y; }
function interpPts(P, f) {
  f = clamp(f, 0, P.length - 1.0001);
  const i = Math.floor(f), t = f - i, a = P[i], b = P[i + 1];
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), a: lerp(a.a, b.a, t), i };
}
function inrunAt(h, s) { return interpPts(h.inrun.pts, s / h.inrun.step); }
function landAtL(h, l) { const p = interpPts(h.land.pts, l / h.land.step); p.l = clamp(l, 0, h.land.len); return p; }
function landAtX(h, x) {
  const P = h.land.pts;
  if (x <= 0) return { x, y: P[0].y, a: P[0].a, l: 0 };
  let lo = 0, hi = P.length - 1;
  if (x >= P[hi].x) return { x, y: P[hi].y, a: P[hi].a, l: h.land.len };
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (P[mid].x <= x) lo = mid; else hi = mid; }
  const t = (x - P[lo].x) / (P[hi].x - P[lo].x);
  return { x, y: lerp(P[lo].y, P[hi].y, t), a: lerp(P[lo].a, P[hi].a, t), l: lerp(P[lo].l, P[hi].l, t) };
}
function gateS(h, gate) { return h.gateS + (h.gateNo - gate) * GATE_STEP; }

/** Wiatr: wartość dodatnia = pod narty (czołowy), ujemna = w plecy. */
function makeWind(base, gust, rng) {
  const p1 = rng() * 6.28, p2 = rng() * 6.28;
  const fn = t => clamp(base + gust * (0.6 * Math.sin(0.9 * t + p1) + 0.4 * Math.sin(2.3 * t + p2)), -4, 4);
  fn.base = base;
  return fn;
}

function newJumper(h, rng, windFn, turb) {
  const p = inrunAt(h, h.gateS);
  return {
    phase: 'gate', s: h.gateS, v: 0, x: p.x, y: p.y, vx: 0, vy: 0, t: 0, wind: 0,
    jumpUsed: false, pressT: null, takeoffT: null, q: 0, err: 0, noJump: false, vTake: 0,
    aoa: AOA_OPT + 15, gust: 0, turb: turb || 0, flightT: 0, landPressT: null, prep: 0, blend: 0,
    windSum: 0, windN: 0, devSum: 0, devN: 0, fwdTimer: 0, somersault: false, tumble: 0, hgt: 0,
    contactT: null, landType: null, dist: null, l: 0, vn: 0, outT: 0, rag: null, ragT: 0,
    events: [], rng, windFn, power: 1.05,
  };
}

/** Wybicie: err = odchyłka czasowa od krawędzi progu (s). */
function applyTakeoff(j, h, err, early) {
  const q = clamp(1 - Math.pow(Math.abs(err) / JUMP_WINDOW, 1.5), 0, 1);
  j.q = q; j.err = early ? -err : err; j.takeoffT = j.flightT;
  if (early) { const f = 1 - 0.05 * (1 - q); j.vx *= f; j.vy *= f; } // za wczesne wybicie = utrata prędkości
  const a = h.gamma * DEG, vj = TAKEOFF_V * j.power * (0.2 + 0.8 * q);
  j.vx += Math.sin(a) * vj; j.vy += Math.cos(a) * vj;
  j.aoa = AOA_OPT + 8 + (1 - q) * 14 + randn(j.rng) * 2.5;
  j.events.push({ type: 'takeoff', q, err: j.err });
}

/** Jeden krok fizyki. inp = { action, lean (-1..1), dAoa (stopnie, z myszy) } */
function stepJumper(j, h, inp, dt) {
  j.t += dt;
  const w = j.windFn(j.t); j.wind = w;
  if (j.phase === 'inrun') {
    if (inp.action && !j.jumpUsed) { j.jumpUsed = true; j.pressT = j.t; j.events.push({ type: 'press' }); }
    let p = inrunAt(h, j.s);
    const vr = j.v + w * Math.cos(p.a);
    const acc = G * Math.sin(p.a) - MU_INRUN * G * Math.cos(p.a) - AIR_K * INRUN_CDA * vr * Math.abs(vr);
    j.v = Math.max(0, j.v + acc * dt); j.s += j.v * dt;
    if (j.s >= h.inrun.len) {
      j.s = h.inrun.len; const a = h.gamma * DEG;
      j.x = 0; j.y = 0; j.vx = j.v * Math.cos(a); j.vy = -j.v * Math.sin(a); j.vTake = j.v;
      j.phase = 'flight'; j.flightT = 0;
      j.events.push({ type: 'edge' });
      if (j.pressT != null) applyTakeoff(j, h, j.t - j.pressT, true);
    } else { p = inrunAt(h, j.s); j.x = p.x; j.y = p.y; }
  } else if (j.phase === 'flight') stepFlight(j, h, inp, dt, w);
  else if (j.phase === 'outrun') {
    j.outT += dt;
    const p = landAtL(h, j.l);
    const brake = j.outT > 0.8 ? 4.5 : 0;
    const acc = G * Math.sin(p.a) - 0.03 * G * Math.cos(p.a) - AIR_K * 0.5 * j.v * j.v - brake;
    j.v = Math.max(0, j.v + acc * dt);
    j.l = Math.min(h.land.len - 1, j.l + j.v * dt);
    const q = landAtL(h, j.l); j.x = q.x; j.y = q.y;
    if ((j.v < 0.3 && j.outT > 1.5) || j.l >= h.land.len - 1.5) { j.phase = 'stopped'; j.events.push({ type: 'stop' }); }
  } else if (j.phase === 'crash') {
    j.ragT += dt;
    const moving = stepRag(j.rag, h, dt);
    j.x = j.rag.b.x; j.y = j.rag.b.y;
    if ((!moving && j.ragT > 1.5) || j.ragT > 6) { j.phase = 'stopped'; j.events.push({ type: 'stop' }); }
  }
}

function stepFlight(j, h, inp, dt, w) {
  j.flightT += dt;
  let act = inp.action;
  // spóźnione wybicie (już w powietrzu) lub jego brak
  if (!j.jumpUsed) {
    if (act) { act = false; j.jumpUsed = true; j.pressT = j.t; applyTakeoff(j, h, j.flightT, false); }
    else if (j.flightT >= JUMP_WINDOW) {
      j.jumpUsed = true; j.noJump = true; j.q = 0; j.err = JUMP_WINDOW; j.takeoffT = j.flightT; j.aoa = AOA_OPT + 22;
      j.events.push({ type: 'nojump' });
    }
  }
  // przygotowanie do lądowania (telemark)
  if (act && j.takeoffT != null && j.landPressT == null && j.flightT - j.takeoffT > 0.15) {
    j.landPressT = j.flightT; j.aoaAtPress = j.aoa; j.events.push({ type: 'prep' });
  }
  j.blend = j.takeoffT == null ? 0 : clamp((j.flightT - j.takeoffT) / 0.45, 0, 1);
  j.prep = j.landPressT == null ? 0 : clamp((j.flightT - j.landPressT) / 0.25, 0, 1);
  if (j.somersault) j.tumble -= 7 * dt;
  else if (j.takeoffT != null) {
    const c = 1 - j.prep;
    j.gust += -j.gust * 1.5 * dt + randn(j.rng) * j.turb * Math.sqrt(dt) * 2; // turbulencje
    j.aoa += ((inp.lean || 0) * LEAN_RATE * c + AOA_INSTAB * (j.aoa - AOA_OPT) * j.blend * c + j.gust * c) * dt + (inp.dAoa || 0) * c;
    if (j.prep > 0) j.aoa = lerp(j.aoa, 42, Math.min(1, dt * 5 * j.prep));
    j.aoa = clamp(j.aoa, -15, 85);
    // zbyt mocne pochylenie do przodu => przekoziołkowanie
    if (j.aoa < 6 && j.blend > 0.5 && j.prep === 0) {
      j.fwdTimer += dt;
      if (j.fwdTimer > 0.3) { j.somersault = true; j.events.push({ type: 'somersault' }); }
    } else j.fwdTimer = Math.max(0, j.fwdTimer - dt);
    if (j.blend >= 1 && j.prep === 0) { j.devSum += Math.abs(j.aoa - AOA_OPT); j.devN++; }
  }
  // aerodynamika: prędkość względem powietrza (wiatr czołowy = powietrze płynie w stronę -x)
  const rx = j.vx + w, ry = j.vy, V = Math.hypot(rx, ry) || 1e-6;
  const dx = rx / V, dy = ry / V, lx = -dy, ly = dx;
  let CL = j.blend * liftArea(j.aoa), CD = lerp(0.32, dragArea(j.aoa), j.blend);
  if (j.somersault) { CL = 0; CD = 0.5; }
  CL *= 1 - 0.45 * j.prep; CD += 0.22 * j.prep;
  const F = AIR_K * V * V;
  j.vx += F * (CL * lx - CD * dx) * dt;
  j.vy += (F * (CL * ly - CD * dy) - G) * dt;
  j.x += j.vx * dt; j.y += j.vy * dt;
  j.windSum += w; j.windN++;
  const g = landAtX(h, j.x);
  j.hgt = j.y - g.y;
  if (j.y <= g.y && j.flightT > 0.02) resolveLanding(j, h, g);
}

/** Kontakt ze śniegiem – rozstrzyga typ lądowania. */
function resolveLanding(j, h, g) {
  j.y = g.y; j.contactT = j.flightT;
  const nx = Math.sin(g.a), ny = Math.cos(g.a), tx = Math.cos(g.a), ty = -Math.sin(g.a);
  const vn = -(j.vx * nx + j.vy * ny), vt = j.vx * tx + j.vy * ty;
  j.vn = vn; j.l = g.l; j.dist = Math.floor(g.l * 2) / 2; j.vLand = Math.hypot(j.vx, j.vy);
  const impact = Math.atan2(vn, vt) / DEG;
  const tp = j.landPressT == null ? null : j.flightT - j.landPressT;
  j.tp = tp;
  let type;
  const overHS = (g.l - h.HS) / h.HS;   // lądowanie daleko za HS = płaski teren = upadek
  if (j.somersault || tp == null || j.aoaAtPress < 8 || vn > 10.8 || impact > 24 || overHS > 0.08 || j.forceFall) type = 'fall';
  else if (tp < 0.07 || vn > 9.6 || overHS > 0.04) type = 'twoleg';
  else type = 'telemark';
  j.landType = type;
  if (type === 'fall') {
    j.phase = 'crash';
    const r = j.rng, sk = Math.atan2(j.vy, j.vx);
    j.rag = {
      b: { x: j.x, y: j.y + 0.4, vx: j.vx * 0.85, vy: j.vy * 0.4 + 2.5, a: sk, w: -5 - r() * 6, r: 0.35, e: 0.35, fr: 1.4 },
      s: [
        { x: j.x + 0.3, y: j.y + 0.1, vx: j.vx * 1.02, vy: j.vy * 0.3 + 3 + r() * 3, a: sk, w: 6 + r() * 10, r: 0.05, e: 0.4, fr: 0.5 },
        { x: j.x - 0.3, y: j.y + 0.1, vx: j.vx * 0.95, vy: j.vy * 0.3 + 2 + r() * 4, a: sk, w: -8 - r() * 10, r: 0.05, e: 0.4, fr: 0.6 },
      ],
    };
    j.events.push({ type: 'crash' });
  } else {
    j.phase = 'outrun'; j.v = Math.max(3, vt); j.outT = 0;
    j.events.push({ type: 'land', landType: type });
  }
}

/** Prosty ragdoll: ciało i dwie narty jako osobne bryły odbijające się od zeskoku. Zwraca true, gdy coś się rusza. */
function stepRag(r, h, dt) {
  let moving = false;
  for (const o of [r.b, r.s[0], r.s[1]]) {
    o.vy -= G * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.w * dt;
    const g = landAtX(h, o.x);
    if (o.y < g.y + o.r) {
      o.y = g.y + o.r;
      const nx = Math.sin(g.a), ny = Math.cos(g.a), tx = Math.cos(g.a), ty = -Math.sin(g.a);
      let vn = o.vx * nx + o.vy * ny;
      if (vn < 0) vn = -vn * o.e;
      const vt = (o.vx * tx + o.vy * ty) * Math.max(0, 1 - o.fr * dt);
      o.vx = tx * vt + nx * vn; o.vy = ty * vt + ny * vn;
      if (o === r.b) o.w = lerp(o.w, -vt / 0.7, Math.min(1, dt * 4));         // ciało koziołkuje
      else { o.w *= Math.max(0, 1 - 3 * dt); if (Math.abs(vn) < 0.5) o.a = lerp(o.a, -g.a, Math.min(1, dt * 6)); }
    }
    if (Math.hypot(o.vx, o.vy) > 0.6) moving = true;
  }
  return moving;
}

/** Sterownik AI (boty i kalibracja). */
function makeController(p) {
  let leanHold = 0, nextReact = 0;
  return (j, h) => {
    const inp = { action: false, lean: 0, dAoa: 0 };
    if (j.phase === 'inrun' && !j.jumpUsed && p.timing > 0) {
      const tte = (h.inrun.len - j.s) / Math.max(1, j.v);
      if (tte <= Math.max(p.timing, DT)) inp.action = true;
    }
    if (j.phase === 'flight') {
      if (!j.jumpUsed) { if (j.flightT >= Math.max(0, -p.timing)) inp.action = true; }
      else if (j.landPressT == null && !p.noLand && j.takeoffT != null && j.flightT - j.takeoffT > 0.2) {
        const g = landAtX(h, j.x), hgt = j.y - g.y, hdot = j.vy + j.vx * Math.tan(g.a);
        if (hdot < 0 && hgt / -hdot <= p.tLand) inp.action = true;
      }
      if (j.flightT >= nextReact) { nextReact = j.flightT + p.react; leanHold = clamp(-(j.aoa - p.aoaT) * p.kp, -1, 1); }
      inp.lean = leanHold;
    }
    return inp;
  };
}
/** Parametry bota na podstawie umiejętności (0..1). */
function botParams(skill, rng) {
  const sd = 0.012 + (1 - skill) * 0.07;
  return {
    timing: 0.012 + randn(rng) * sd,
    aoaT: AOA_OPT + randn(rng) * (1 - skill) * 8 + (1 - skill) * 6,
    power: 0.62 + 0.4 * skill + randn(rng) * 0.04,
    kp: 0.25 + 0.3 * skill, react: 0.05 + (1 - skill) * 0.12,
    tLand: 0.2 + rng() * 0.3, noLand: rng() < (1 - skill) * 0.05,
  };
}
/** Symulacja skoku bez renderowania – do momentu kontaktu ze śniegiem. */
function simulateJump(h, ctrl, windFn, rng, turb, power) {
  const j = newJumper(h, rng, windFn, turb); j.phase = 'inrun';
  if (power) j.power = power;
  for (let i = 0; i < 120 * 40; i++) {
    stepJumper(j, h, ctrl(j, h), DT);
    if (j.contactT != null) break;
  }
  if (j.dist == null) { j.dist = 0; j.landType = 'fall'; }
  return j;
}
/** Kalibracja belki: idealny skok przy zerowym wietrze ląduje ok. K + 55% odległości K–HS. */
function calibrateHill(h) {
  const target = h.K + 0.55 * (h.HS - h.K);
  let lo = 1, hi = h.inrun.L1 - 2;
  for (let it = 0; it < 26; it++) {
    const mid = (lo + hi) / 2; h.gateS = mid;
    const j = simulateJump(h, makeController({ timing: 0.004, aoaT: AOA_OPT, kp: 0.4, react: 0, tLand: 0.3 }), () => 0, mulberry32(1), 0);
    if (j.l > target) lo = mid; else hi = mid;
  }
  h.gateS = (lo + hi) / 2;
  h.targetDist = target;
}

/** Punktacja zgodna z zasadami: odległość względem K, 5 sędziów (odrzucane skrajne), rekompensata za wiatr. */
function scoreJump(h, j, rng) {
  const dist = j.dist;
  let ded = (1 - j.q) * 2.0;
  const avgDev = j.devN ? j.devSum / j.devN : 15;
  ded += Math.min(3, avgDev / 5);
  if (j.landType === 'telemark') { if (j.tp > 1.2) ded += 0.5; if (j.tp < 0.15) ded += 0.5; }
  else if (j.landType === 'twoleg') ded += 2.5;
  else if (j.landType === 'fall') ded += 9;
  if (dist > h.HS) ded += Math.min(2, (dist - h.HS) * 0.08);
  if (j.vn > 5.5 && j.landType !== 'fall') ded += 0.5;
  const notes = [];
  for (let i = 0; i < 5; i++) notes.push(clamp(round05(20 - ded + randn(rng) * 0.4), 0, 20));
  let iMin = 0, iMax = 0;
  notes.forEach((n, i) => { if (n < notes[iMin]) iMin = i; if (n > notes[iMax]) iMax = i; });
  if (iMin === iMax) iMax = (iMin + 1) % 5;
  const style = round1(notes.reduce((s, n, i) => (i === iMin || i === iMax ? s : s + n), 0));
  const windAvg = j.windN ? j.windSum / j.windN : 0;
  const hf = h.mv * (h.K - 36) / 20;
  const windComp = round1(windAvg > 0 ? -windAvg * hf : -windAvg * hf * 1.21);
  const distPts = round1(h.kPts + (dist - h.K) * h.mv);
  const total = Math.max(0, round1(distPts + style + windComp));
  return { dist, notes, dropped: [iMin, iMax], style, windAvg, windComp, distPts, total, landType: j.landType, q: j.q, err: j.err };
}
// === PHYSICS END ===
