
// ============================================================================
// === GRA – stan, przebieg skoku, powtórka, HUD ===
// ============================================================================
const HILLS = HILL_DEFS.map(d => { const h = buildHill(d); calibrateHill(h); return h; });
const hillById = id => HILLS.find(h => h.id === id);
function gateRange(h) {
  let lo = 1, hi = 30;
  while (gateS(h, hi) < 0.5) hi--;
  while (gateS(h, lo) > h.inrun.L1 - 1) lo++;
  return [lo, hi];
}
const GM = {
  state: 'menu',            // menu | live | replay | idle
  hill: HILLS[2], gate: 15, j: null, view: null, cfg: null, paused: false,
  acc: 0, steps: 0, frames: [], evCur: 0, msgs: [], light: 0, lightT: 0, afterT: 0,
  crowd: 0.15, lines: [], hudRight: [], info: '', look: null, keys: {}, actionQ: false, mouseDy: 0,
  replay: null, poseSnap: true, sess: null, score: null,
};
const today = () => new Date().toISOString().slice(0, 10);
const fmt1 = v => (Math.round(v * 10) / 10).toFixed(1);
const signed = v => (v >= 0 ? '+' : '') + fmt1(v);
function msg(text, col, life) { GM.msgs.push({ text, col: col || '#fff', t: life || 2.2 }); if (GM.msgs.length > 3) GM.msgs.shift(); }

/** Rozpoczyna skok gracza. cfg: { hill, gate, windBase, name, look, info, hudRight, lines, onDone(j, score) } */
function startJump(cfg) {
  const h = cfg.hill;
  GM.hill = h; GM.gate = cfg.gate; GM.cfg = cfg; GM.look = cfg.look;
  const rng = mulberry32((Math.random() * 4294967295) >>> 0);
  const f = windFactor();
  const windFn = makeWind(cfg.windBase, 0.3 * f, rng);
  const j = newJumper(h, rng, windFn, 3 + 4 * Math.abs(cfg.windBase));
  j.s = j.s0 = gateS(h, cfg.gate);
  const p = inrunAt(h, j.s); j.x = p.x; j.y = p.y;
  GM.j = j; GM.state = 'live'; GM.paused = false; GM.acc = 0; GM.steps = 0; GM.frames = []; GM.evCur = 0;
  GM.msgs = []; GM.light = 0; GM.lightT = 0; GM.afterT = 0; GM.crowd = 0.15; GM.score = null;
  GM.lines = cfg.lines || []; GM.hudRight = cfg.hudRight || []; GM.info = cfg.info || '';
  GM.actionQ = false; GM.mouseDy = 0; GM.contactAt = null;
  R.parts = []; GM.poseSnap = true;
  updateCam(R.cam, j, h, 0, true);
  GM.view = snapView();
  showScreen(null);
}
function snapView() {
  const j = GM.j, h = GM.hill, v = viewOf(j, h);
  v.cam = [R.cam.x, R.cam.y, R.cam.z]; v.w = j.wind;
  v.v = j.phase === 'flight' ? Math.hypot(j.vx, j.vy) : j.v || 0;
  v.aoa = j.aoa; v.hgt = j.hgt; v.crowd = GM.crowd; v.dist = j.dist; v.vt = j.vTake; v.light = GM.light;
  return v;
}
/** Jeden krok symulacji na żywo (stały krok DT). */
function simStep() {
  const j = GM.j, h = GM.hill, n0 = j.events.length;
  let action = GM.actionQ; GM.actionQ = false;
  if (j.phase === 'gate') {
    GM.lightT += DT;
    const nl = GM.lightT < 1.2 ? 0 : GM.lightT < 2.0 ? 1 : 2;
    if (nl !== GM.light) { GM.light = nl; Snd.beep(nl === 2 ? 880 : 520); }
    if (action) {
      if (GM.light === 2) { j.phase = 'inrun'; j.events.push({ type: 'start' }); }
      else msg('Czekaj na zielone światło!', '#ffd400', 1.2);
    }
    if (GM.lightT > 17) { j.phase = 'inrun'; j.events.push({ type: 'start' }); msg('Limit czasu – automatyczny start', '#ffd400'); }
    action = false;
  }
  const lean = (GM.keys.ArrowDown ? 1 : 0) - (GM.keys.ArrowUp ? 1 : 0);
  const dAoa = j.phase === 'flight' ? GM.mouseDy * 0.12 * SET.mouseSens : 0; GM.mouseDy = 0;
  stepJumper(j, h, { action, lean, dAoa }, DT);
  for (let i = n0; i < j.events.length; i++) onEvent(j.events[i], j, h);
  GM.steps++;
  if (GM.steps % 2 === 0) {
    const v = snapView();
    v.ev = j.events.slice(GM.evCur).map(e => e.type); GM.evCur = j.events.length;
    if (GM.frames.length < 3600) GM.frames.push(v);
  }
}
function onEvent(e, j, h) {
  switch (e.type) {
    case 'start': Snd.click(); break;
    case 'takeoff': {
      Snd.whoosh(); spray(0, 0.2, 14, j.vx * 0.5, 1, 3);
      const ms = Math.round(e.err * 1000);
      if (Math.abs(e.err) <= 0.015) msg('IDEALNE WYBICIE!', '#6dff7a');
      else if (e.err < 0) msg('Za wcześnie! (' + ms + ' ms)', e.q > 0.7 ? '#ffd400' : '#ff6b6b');
      else msg('Za późno! (+' + ms + ' ms)', e.q > 0.7 ? '#ffd400' : '#ff6b6b');
      break;
    }
    case 'nojump': msg('BRAK WYBICIA!', '#ff6b6b'); break;
    case 'prep': break;
    case 'somersault': msg('Za mocno do przodu!', '#ff6b6b'); break;
    case 'land': case 'crash': onContact(e, j, h); break;
    case 'stop': GM.afterT = 0.0001; break;
  }
}
/** Kontakt ze śniegiem: punktacja, rekordy, reakcja publiczności. */
function onContact(e, j, h) {
  const fall = e.type === 'crash';
  GM.contactAt = j.t;
  GM.score = scoreJump(h, j, j.rng);
  const sp = Math.hypot(j.vx, j.vy);
  spray(j.x, j.y, fall ? 60 : 30, j.vx * 0.4, 2, fall ? 8 : 4);
  const rel = (j.dist - h.K) / (h.HS - h.K);
  GM.crowd = fall ? 0.2 : clamp(0.35 + rel * 0.6, 0.2, 1);
  if (fall) { Snd.crash(); msg('UPADEK!', '#ff6b6b', 3); setTimeout(() => Snd.whistles(4), 500); }
  else {
    Snd.land();
    msg(e.landType === 'telemark' ? 'TELEMARK!' : 'Lądowanie na dwie nogi', e.landType === 'telemark' ? '#6dff7a' : '#ffd400');
    Snd.applause(clamp(0.4 + rel * 0.7, 0.3, 1.2), 3 + GM.crowd * 2);
    if (sp > 0 && rel < -0.6) setTimeout(() => Snd.whistles(2), 300);
  }
  // rekord skoczni i rekord życiowy (tylko skoki bez upadku)
  GM.newRecord = false; GM.newPB = false;
  const pl = PLAYER();
  pl.jumps = (pl.jumps || 0) + 1;
  if (!fall) {
    const recs = getRecords();
    if (j.dist > recs[h.id].d) {
      recs[h.id] = { d: j.dist, name: GM.cfg.name, date: today() }; Store.set('records', recs);
      GM.newRecord = true; GM.crowd = 1; Snd.fanfare(); Snd.applause(1.3, 6);
      msg('NOWY REKORD SKOCZNI!', '#ffe438', 5);
    }
    if (!pl.pb[h.id] || j.dist > pl.pb[h.id]) { if (pl.pb[h.id]) msg('Rekord życiowy!', '#9fd3ff', 4); pl.pb[h.id] = j.dist; GM.newPB = true; }
  }
  saveProfiles();
}
function finishLive() {
  if (GM.state !== 'live') return;
  const j = GM.j;
  const done = () => { GM.state = 'idle'; GM.msgs = []; GM.cfg.onDone(j, GM.score); };
  if (SET.autoReplay && GM.frames.length > 30) startReplay(done); else done();
}

// ---------------------------------------------------------------- powtórka
function startReplay(onEnd) {
  if (!GM.frames.length) { onEnd(); return; }
  GM.state = 'replay'; GM.replay = { i: 0, speed: 1, paused: false, hold: 0, onEnd };
  GM.poseSnap = true; R.parts = [];
  showScreen(null);
  document.getElementById('replayBar').classList.add('on');
  document.getElementById('rpPlay').textContent = '⏸';
  document.getElementById('rpSlow').textContent = '🐢 1x';
}
function endReplay() {
  if (GM.state !== 'replay') return;
  document.getElementById('replayBar').classList.remove('on');
  GM.state = 'idle';
  GM.view = GM.frames[GM.frames.length - 1];
  GM.replay.onEnd();
}
function seekReplay(i) {
  const r = GM.replay; r.i = clamp(i, 0, GM.frames.length - 1); r.hold = 0; GM.poseSnap = true; R.parts = [];
}
function stepReplay(dt) {
  const r = GM.replay, F = GM.frames, n = F.length - 1;
  const prev = Math.floor(r.i);
  if (!r.paused) r.i = Math.min(n, r.i + dt * 60 * r.speed);
  const a = Math.floor(r.i);
  for (let k = prev + 1; k <= a && !r.paused; k++) for (const e of F[k].ev || []) {
    if (e === 'takeoff') Snd.whoosh();
    if (e === 'land') { Snd.land(); spray(F[k].x, F[k].y, 25, 8, 2, 4); }
    if (e === 'crash') { Snd.crash(); spray(F[k].x, F[k].y, 50, 8, 2, 8); }
  }
  const b = Math.min(n, a + 1), t = r.i - a, A = F[a], B = F[b];
  const v = Object.assign({}, A);
  v.x = lerp(A.x, B.x, t); v.y = lerp(A.y, B.y, t); v.ang = lerp(A.ang, B.ang, t); v.tum = lerp(A.tum, B.tum, t);
  v.cam = [lerp(A.cam[0], B.cam[0], t), lerp(A.cam[1], B.cam[1], t), lerp(A.cam[2], B.cam[2], t)];
  GM.view = v;
  R.cam.x = v.cam[0]; R.cam.y = v.cam[1]; R.cam.z = v.cam[2];
  document.getElementById('rpSlider').value = Math.round((r.i / Math.max(1, n)) * 1000);
  if (r.i >= n && !r.paused) { r.hold += dt; if (r.hold > 1.2) endReplay(); }
}

// ---------------------------------------------------------------- HUD
function drawHUD(v) {
  const h = GM.hill, rec = getRecords()[h.id];
  hudBox(10, 10, 330, 92);
  txt(h.label.toUpperCase(), 22, 32, '#ffe438', 16);
  txt('K ' + h.K + ' · HS ' + h.HS + ' · belka ' + GM.gate, 22, 52, '#fff', 13);
  txt('Rekord: ' + fmt1(rec.d) + ' m – ' + rec.name, 22, 71, '#9fd3ff', 12);
  txt(GM.info || (GM.cfg ? GM.cfg.name : ''), 22, 90, '#fff', 12);
  drawWindGauge(v.w || 0, W / 2, 10);
  if (v.ph === 'gate') drawStartLight(v.light, W / 2, 72);
  // prędkość / sylwetka
  hudBox(10, H - 62, 220, 52);
  if (v.ph === 'gate' || v.ph === 'inrun') { txt('PRĘDKOŚĆ', 22, H - 42, '#9fd3ff', 11); txt(fmt1(v.v * 3.6) + ' km/h', 22, H - 20, '#fff', 20); }
  else { txt('NA PROGU', 22, H - 42, '#9fd3ff', 11); txt(fmt1((v.vt || 0) * 3.6) + ' km/h', 22, H - 20, '#fff', 20); }
  if (v.ph === 'flight' && SET.meter) drawAoaMeter(v.aoa, 240, H - 62);
  if (GM.hudRight.length) {
    const w = 300, x = W - w - 10;
    hudBox(x, 10, w, 16 + GM.hudRight.length * 19);
    GM.hudRight.forEach((l, i) => txt(l[0], x + 12, 30 + i * 19, l[1] || '#fff', 13));
  }
  if (v.dist != null && v.ph !== 'flight') {
    hudBox(W / 2 - 110, H * 0.17, 220, 54);
    txt(fmt1(v.dist) + ' m', W / 2, H * 0.17 + 39, v.ph === 'crash' || (GM.score && GM.score.landType === 'fall') ? '#ff6b6b' : '#ffe438', 32, 'center');
  }
  if (GM.state === 'replay') {
    if (Math.floor(R.t * 2) % 2 === 0) txt('● POWTÓRKA', W / 2, 92 + 24, '#ff4040', 18, 'center');
    if (GM.replay.speed < 1) txt('x' + GM.replay.speed, W / 2, 92 + 44, '#fff', 14, 'center');
  } else GM.msgs.forEach((m, i) => {
    ctx.globalAlpha = clamp(m.t, 0, 1);
    txt(m.text, W / 2, H * 0.3 + 30 + i * 34, m.col, 26, 'center');
    ctx.globalAlpha = 1;
  });
  if (v.ph === 'gate' && GM.state === 'live') txt(v.light === 2 ? 'SPACJA / KLIK – START!' : 'Przygotuj się…', W / 2, H * 0.3, v.light === 2 ? '#6dff7a' : '#fff', 20, 'center');
}

// ---------------------------------------------------------------- główna pętla
function updateLoops(v) {
  let ski = 0, wind = 0, wf = 400;
  if (v && !v.noJ && (GM.state === 'live' || GM.state === 'replay') && !GM.paused && !(GM.replay && GM.state === 'replay' && GM.replay.paused)) {
    if (v.ph === 'inrun' || v.ph === 'outrun') ski = clamp(v.v / 28, 0, 1) * 0.3;
    if (v.ph === 'flight') { wind = clamp(v.v / 30, 0, 1) * 0.2 + Math.abs(v.w) * 0.02; wf = 250 + v.v * 14; }
  }
  Snd.setLoops(ski, wind, wf);
}
function attractMode(dt) {
  const h = HILLS[Math.floor(R.t / 22) % HILLS.length];
  if (GM.hill !== h) { GM.hill = h; GM.gate = 15; }
  const top = h.inrun.pts[0], end = landAtL(h, h.outrunL + 40);
  const u = (Math.sin(R.t * 0.12 - 1.5) + 1) / 2;
  const x = lerp(top.x + 20, end.x, u);
  R.cam.x = x; R.cam.y = (x < 0 ? inrunAt(h, h.inrun.len * (1 - x / top.x)).y : terrainY(h, x)) + 8; R.cam.z = 0.9;
  GM.view = { noJ: true, w: 1.5 * Math.sin(R.t * 0.3), crowd: 0.25 };
}
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000)); lastT = now;
  R.t += dt;
  try {
    if (GM.state === 'menu') attractMode(dt);
    else if (GM.state === 'live' && !GM.paused) {
      GM.acc += dt;
      while (GM.acc >= DT) { simStep(); GM.acc -= DT; }
      const j = GM.j;
      updateCam(R.cam, j, GM.hill, dt, false);
      GM.crowd = Math.max(0.12, GM.crowd - dt * 0.04);
      if (j.phase === 'outrun' && j.outT > 0.8 && j.v > 2 && Math.random() < 0.6) spray(j.x, j.y, 2, j.v * 0.3, 0.8, 2);
      if (j.phase === 'crash' && j.rag && Math.hypot(j.rag.b.vx, j.rag.b.vy) > 3 && Math.random() < 0.5) spray(j.x, j.y, 3, j.rag.b.vx * 0.3, 1, 3);
      GM.view = snapView();
      GM.msgs.forEach(m => (m.t -= dt)); GM.msgs = GM.msgs.filter(m => m.t > 0);
      if (GM.afterT > 0) { GM.afterT += dt; if (GM.afterT > 1.6) { GM.afterT = 0; finishLive(); } }
    } else if (GM.state === 'replay') stepReplay(dt);
    render(dt);
  } catch (err) { console.error(err); }
  updateLoops(GM.view);
  requestAnimationFrame(frame);
}
function render(dt) {
  const h = GM.hill, th = THEMES[h.theme], sc = getScene(h), v = GM.view;
  R.sc = BASE_SC() * R.cam.z;
  drawSky(h, th, sc);
  drawMountains(th);
  drawHill(h, th, sc, GM.state === 'menu' ? [] : GM.lines);
  if (v && !v.noJ) drawJumper(v, GM.poseSnap ? -1 : dt, GM.look);
  GM.poseSnap = false;
  stepParts(GM.paused ? 0 : dt); drawParts();
  drawSnowfall(dt, th, v ? v.w || 0 : 0);
  if (v && !v.noJ && (GM.state === 'live' || GM.state === 'replay' || GM.state === 'idle')) drawHUD(v);
}
