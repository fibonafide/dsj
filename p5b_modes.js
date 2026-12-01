
// ============================================================================
// === EKRANY, TRENING, TURNIEJ, STEROWANIE ===
// ============================================================================
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id));
}
const lookOf = p => ({ suit: p.suit, helmet: p.helmet, skis: '#f2f2f2' });
const LT = { telemark: 'Telemark', twoleg: 'Na dwie nogi', fall: 'Upadek' };

/** Szczegóły punktacji skoku (HTML). */
function scoreHTML(h, sc, j) {
  const notes = sc.notes.map((n, i) => '<span class="note' + (sc.dropped.includes(i) ? ' drop' : '') + '">' + n.toFixed(1) + '</span>').join('');
  let tk;
  if (j.noJump) tk = '<span class="bad">brak wybicia</span>';
  else if (Math.abs(sc.err) <= 0.015) tk = '<span class="good">idealne</span>';
  else tk = (sc.err < 0 ? 'za wcześnie ' : 'za późno ') + Math.abs(sc.err * 1000).toFixed(0) + ' ms (' + Math.round(sc.q * 100) + '%)';
  return '<div class="row" style="justify-content:space-between"><div class="big">' + fmt1(sc.dist) + ' m</div><div class="big" style="color:#fff">' + fmt1(sc.total) + ' pkt</div></div>' +
    '<table><tr><td>Odległość (K-' + h.K + ', ' + h.mv + ' pkt/m)</td><td>' + fmt1(sc.distPts) + '</td></tr>' +
    '<tr><td>Noty: ' + notes + '</td><td>' + fmt1(sc.style) + '</td></tr>' +
    '<tr><td>Wiatr śr. ' + signed(sc.windAvg) + ' m/s (rekompensata)</td><td class="' + (sc.windComp >= 0 ? 'good' : 'bad') + '">' + signed(sc.windComp) + '</td></tr>' +
    '<tr><td><b>RAZEM</b></td><td><b>' + fmt1(sc.total) + '</b></td></tr></table>' +
    '<div class="muted" style="margin-top:6px">Lądowanie: <b>' + LT[sc.landType] + '</b> · Na progu: ' + fmt1(j.vTake * 3.6) + ' km/h · Wybicie: ' + tk + '</div>' +
    (GM.newRecord ? '<div class="big" style="font-size:22px;color:#6dff7a">★ NOWY REKORD SKOCZNI! ★</div>' : GM.newPB ? '<div class="good">Nowy rekord życiowy!</div>' : '');
}
/** Panel wyniku z przyciskami; primary = przycisk pod Spacją/Enterem. */
function showResult(title, body, buttons) {
  $('resultBox').innerHTML = '<h2>' + title + '</h2>' + body + '<div class="row" style="margin-top:10px" id="resBtns"></div>';
  buttons.forEach(b => {
    const el = document.createElement('button');
    el.className = 'btn small' + (b.primary ? ' go primary' : '') + (b.warn ? ' warn' : '');
    el.textContent = b.t; el.onclick = () => { Snd.click(); b.fn(); };
    $('resBtns').appendChild(el);
  });
  showScreen('scrResult');
}

// ---------------------------------------------------------------- TRENING
function buildHillList() {
  const recs = getRecords(), pb = PLAYER().pb;
  $('hillList').innerHTML = HILLS.map(h =>
    '<div class="hill" data-hill="' + h.id + '"><div><b>' + h.label + '</b><br><span class="muted">' + h.name + ' · HS ' + h.HS + ' · ' + { day: 'słonecznie', cloudy: 'pochmurno', sunset: 'zachód słońca', snowfall: 'śnieżyca', night: 'noc', aurora: 'zorza polarna' }[h.theme] + '</span></div>' +
    '<div class="muted" style="text-align:right">Rekord: ' + fmt1(recs[h.id].d) + ' m<br>Twój: ' + (pb[h.id] ? fmt1(pb[h.id]) + ' m' : '–') + '</div></div>').join('');
}
function startTraining(h) {
  if (!GM.sess || GM.sess.mode !== 'training') GM.sess = { mode: 'training', best: {}, gates: {}, n: 0 };
  GM.sess.hill = h;
  const s = GM.sess, gr = gateRange(h);
  if (s.gates[h.id] == null) s.gates[h.id] = clamp(15, gr[0], gr[1]);
  const f = windFactor(), pl = PLAYER();
  const base = (h.windBias + randn(Math.random) * h.windSd) * f;
  const lines = [];
  if (s.best[h.id]) lines.push({ d: s.best[h.id], col: '#ffd400', lab: 'NAJ' });
  lines.push({ d: getRecords()[h.id].d, col: '#ff7f11', lab: 'REK' });
  startJump({
    hill: h, gate: s.gates[h.id], windBase: base, name: pl.name, look: lookOf(pl),
    info: pl.name + ' (' + pl.country + ') · trening #' + (s.n + 1), lines,
    hudRight: [['TRENING', '#ffe438'], ['Najlepszy dziś: ' + (s.best[h.id] ? fmt1(s.best[h.id]) + ' m' : '–'), '#ffd400']],
    onDone: (j, sc) => { s.n++; if (sc.landType !== 'fall' && (!s.best[h.id] || sc.dist > s.best[h.id])) s.best[h.id] = sc.dist; trainingResult(h, j, sc); },
  });
}
function trainingResult(h, j, sc) {
  const s = GM.sess, gr = gateRange(h);
  const body = scoreHTML(h, sc, j) + '<div class="muted" style="margin-top:6px">Belka: <b>' + s.gates[h.id] + '</b> (zakres ' + gr[0] + '–' + gr[1] + ') · Najlepszy dziś: ' + (s.best[h.id] ? fmt1(s.best[h.id]) + ' m' : '–') + '</div>';
  const again = () => trainingResult(h, j, sc);
  showResult(h.label + ' · trening', body, [
    { t: '▶ Skocz ponownie [Spacja]', primary: true, fn: () => startTraining(h) },
    { t: 'Belka −', fn: () => { s.gates[h.id] = Math.max(gr[0], s.gates[h.id] - 1); again(); } },
    { t: 'Belka +', fn: () => { s.gates[h.id] = Math.min(gr[1], s.gates[h.id] + 1); again(); } },
    { t: '⟲ Powtórka', fn: () => startReplay(again) },
    { t: 'Zmień skocznię', fn: () => go('training') },
    { t: 'Menu', warn: true, fn: () => go('menu') },
  ]);
}

// ---------------------------------------------------------------- TURNIEJ (Puchar Świata)
const WCP = [100, 80, 60, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const NAMES = {
  POL: [['Kamil', 'Piotr', 'Dawid', 'Maciej', 'Jakub', 'Adam', 'Stefan', 'Paweł'], ['Wierchowski', 'Kowalczyk', 'Zając', 'Gąsienica', 'Nowak', 'Bachleda', 'Krzak', 'Toporek']],
  NOR: [['Lars', 'Johann', 'Halvor', 'Marius', 'Anders', 'Sindre'], ['Haugen', 'Bakken', 'Dahl', 'Solberg', 'Moen', 'Lie']],
  GER: [['Klaus', 'Markus', 'Andreas', 'Karl', 'Stephan', 'Felix'], ['Adler', 'Wagner', 'Becker', 'Hoffmann', 'Schulz', 'Fischer']],
  AUT: [['Stefan', 'Gregor', 'Thomas', 'Michael', 'Daniel', 'Manuel'], ['Huber', 'Gruber', 'Moser', 'Mayr', 'Steiner', 'Hofer']],
  SLO: [['Jure', 'Peter', 'Anže', 'Timi', 'Domen', 'Žiga'], ['Kranjc', 'Novak', 'Zupan', 'Horvat', 'Kos', 'Golob']],
  JPN: [['Kenji', 'Daiki', 'Yuki', 'Takeshi', 'Naoki', 'Hiro'], ['Tanaka', 'Sato', 'Suzuki', 'Ito', 'Watanabe', 'Yamamoto']],
  FIN: [['Janne', 'Matti', 'Mika', 'Toni', 'Ville'], ['Virtanen', 'Korhonen', 'Mäkinen', 'Nieminen', 'Laine']],
  SUI: [['Simon', 'Andreas', 'Luca', 'Reto'], ['Meier', 'Keller', 'Brunner', 'Schmid']],
  CZE: [['Roman', 'Jakub', 'Filip', 'Vojtěch'], ['Dvořák', 'Svoboda', 'Černý', 'Procházka']],
  USA: [['Kevin', 'Casey', 'Jason', 'Mike'], ['Johnson', 'Miller', 'Brown', 'Davis']],
  ITA: [['Alex', 'Giovanni', 'Marco'], ['Rossi', 'Bianchi', 'Colombo']],
};
function genBots(n) {
  const rng = mulberry32((Math.random() * 1e9) | 0), used = new Set([PLAYER().name]), cc = Object.keys(NAMES), bots = [];
  const lvl = [-0.12, 0, 0.04][SET.botLevel];
  while (bots.length < n) {
    const c = cc[Math.floor(Math.pow(rng(), 1.3) * cc.length)], L = NAMES[c];
    const name = L[0][Math.floor(rng() * L[0].length)] + ' ' + L[1][Math.floor(rng() * L[1].length)];
    if (used.has(name)) continue;
    used.add(name);
    const i = bots.length;
    bots.push({ id: 'B' + i, name, country: c, skill: clamp(0.97 - 0.5 * Math.pow(i / n, 0.85) + randn(rng) * 0.02 + lvl, 0.3, 0.99) });
  }
  return bots;
}
function startTour(hillIds, nBots) {
  const pl = PLAYER();
  const comps = [{ id: 'P', name: pl.name, country: pl.country, player: true, skill: 0.85 }].concat(genBots(nBots));
  GM.sess = { mode: 'tour', hills: hillIds, hi: 0, comps, wc: {} };
  comps.forEach(c => (GM.sess.wc[c.id] = 0));
  startComp();
}
const compById = id => GM.sess.comps.find(c => c.id === id);
function startComp() {
  const s = GM.sess, h = hillById(s.hills[s.hi]), f = windFactor(), gr = gateRange(h);
  const rw = (h.windBias + randn(Math.random) * h.windSd * 0.6) * f;
  const c = { hill: h, round: 1, res: {}, idx: 0, rw, gate: clamp(15 - Math.round(rw * 1.5), gr[0], gr[1]) };
  s.comps.forEach(x => (c.res[x.id] = { r: [null, null], tot: 0 }));
  // kolejność: najsłabsi w klasyfikacji PŚ (a na starcie – w umiejętnościach) skaczą pierwsi
  c.order = s.comps.slice().sort((a, b) => (s.wc[a.id] - s.wc[b.id]) || (a.skill - b.skill)).map(x => x.id);
  s.comp = c;
  const body = '<div class="muted">Konkurs ' + (s.hi + 1) + '/' + s.hills.length + ' · ' + h.name + ' (K ' + h.K + ', HS ' + h.HS + ') · belka ' + c.gate + ' · wiatr ok. ' + signed(rw) + ' m/s · zawodników: ' + s.comps.length + '</div>' +
    '<h3>Lista startowa – seria 1</h3><div style="max-height:52vh;overflow:auto"><table><tr><th>Nr</th><th>Zawodnik</th><th>Kraj</th><th>PŚ</th></tr>' +
    c.order.map((id, i) => { const x = compById(id); return '<tr' + (x.player ? ' class="me"' : '') + '><td>' + (i + 1) + '</td><td>' + esc(x.name) + '</td><td>' + x.country + '</td><td>' + s.wc[id] + '</td></tr>'; }).join('') + '</table></div>';
  showStand(h.label + ' – Puchar Świata', body, [{ t: '▶ Rozpocznij serię 1 [Spacja]', primary: true, fn: advanceComp }, { t: 'Przerwij turniej', warn: true, fn: () => go('menu') }]);
}
function showStand(title, body, buttons) {
  $('standBox').innerHTML = '<h2>' + title + '</h2>' + body + '<div class="row" style="margin-top:10px" id="stBtns"></div>';
  buttons.forEach(b => {
    const el = document.createElement('button');
    el.className = 'btn small' + (b.primary ? ' go primary' : '') + (b.warn ? ' warn' : '');
    el.textContent = b.t; el.onclick = () => { Snd.click(); b.fn(); };
    $('stBtns').appendChild(el);
  });
  GM.state = GM.state === 'menu' ? 'idle' : GM.state;
  showScreen('scrStand');
}
/** Symuluje skok bota pełną fizyką (bez renderowania). */
function simBot(x, c) {
  const h = c.hill, f = windFactor(), rng = mulberry32((Math.random() * 4294967295) >>> 0);
  const base = c.rw + randn(rng) * 0.35 * f;
  const bp = botParams(x.skill, rng);
  const j = newJumper(h, rng, makeWind(base, 0.3 * f, rng), 3 + 4 * Math.abs(base));
  j.phase = 'inrun'; j.power = bp.power; j.s = gateS(h, c.gate);
  const ctrl = makeController(bp);
  for (let i = 0; i < 120 * 40 && j.contactT == null; i++) stepJumper(j, h, ctrl(j, h), DT);
  if (j.dist == null) { j.dist = 0; j.landType = 'fall'; }
  const sc = scoreJump(h, j, rng);
  if (sc.landType !== 'fall') {
    const recs = getRecords();
    if (sc.dist > recs[h.id].d) { recs[h.id] = { d: sc.dist, name: x.name, date: today() }; Store.set('records', recs); }
  }
  return sc;
}
function ranked(c, key) { // key: 'r1' lub 'tot'
  const ids = c.order1 || c.order;
  const val = id => key === 'r1' ? (c.res[id].r[0] ? c.res[id].r[0].total : -1) : c.res[id].tot;
  const list = ids.filter(id => c.res[id].r[0]).sort((a, b) => val(b) - val(a));
  let place = 0;
  return list.map((id, i) => { if (i === 0 || val(id) !== val(list[i - 1])) place = i + 1; return { id, place, v: val(id) }; });
}
/** Prowadzi konkurs: boty skaczą natychmiast, aż przyjdzie kolej gracza. */
function advanceComp() {
  const s = GM.sess, c = s.comp, ri = c.round - 1;
  while (c.idx < c.order.length) {
    const id = c.order[c.idx], x = compById(id);
    if (x.player) { playerCompJump(c, x); return; }
    const sc = simBot(x, c);
    c.res[id].r[ri] = sc; c.res[id].tot = round1(c.res[id].tot + sc.total);
    c.idx++;
  }
  endRound();
}
function leaderInfo(c) {
  const ri = c.round - 1;
  let best = null;
  for (const id of c.order.slice(0, c.idx)) { const r = c.res[id]; const v = ri ? r.tot : r.r[0].total; if (!best || v > best.v) best = { id, v }; }
  return best;
}
function playerCompJump(c, x) {
  const s = GM.sess, h = c.hill, f = windFactor(), pl = PLAYER(), ri = c.round - 1;
  const lead = leaderInfo(c), lines = [], hr = [['SERIA ' + c.round + (c.round === 2 ? ' (FINAŁ)' : '') + ' · skacze ' + (c.idx + 1) + '/' + c.order.length, '#ffe438']];
  if (lead) {
    const L = compById(lead.id);
    hr.push(['Prowadzi: ' + L.name, '#fff'], ['  ' + fmt1(lead.v) + ' pkt', '#9fd3ff']);
    const need = lead.v - (ri ? c.res.P.tot : 0);
    const d = Math.ceil((h.K + (need - 54 - h.kPts) / h.mv) * 2) / 2;
    if (d > 0 && d < h.HS * 1.15) { lines.push({ d, col: '#2aff4a', lab: '▲' }); hr.push(['Do prowadzenia: ' + fmt1(d) + ' m', '#2aff4a']); }
  }
  if (ri) hr.push(['Twoja 1. seria: ' + fmt1(c.res.P.r[0].total) + ' pkt', '#9fd3ff']);
  startJump({
    hill: h, gate: c.gate, windBase: c.rw + randn(Math.random) * 0.35 * f, name: pl.name, look: lookOf(pl),
    info: pl.name + ' (' + pl.country + ') · konkurs ' + (s.hi + 1) + '/' + s.hills.length, lines, hudRight: hr,
    onDone: (j, sc) => {
      c.res.P.r[ri] = sc; c.res.P.tot = round1(c.res.P.tot + sc.total); c.idx++;
      const place = ranked(c, ri ? 'tot' : 'r1').concat().filter(r => c.order.slice(0, c.idx).includes(r.id));
      const me = place.find(r => r.id === 'P');
      const res = () => showResult(h.label + ' · seria ' + c.round, scoreHTML(h, sc, j) +
        '<div class="big" style="font-size:22px;margin-top:8px">Aktualnie: ' + me.place + '. miejsce' + (ri ? ' (łącznie ' + fmt1(c.res.P.tot) + ' pkt)' : '') + '</div>',
        [{ t: 'Dalej ▶ [Spacja]', primary: true, fn: advanceComp }, { t: '⟲ Powtórka', fn: () => startReplay(res) }]);
      res();
    },
  });
}
function standTable(c, final) {
  const rows = final ? ranked(c, 'tot') : ranked(c, 'r1');
  const s = GM.sess;
  return '<div style="max-height:56vh;overflow:auto"><table><tr><th>M.</th><th>Zawodnik</th><th>Kraj</th><th>Seria 1</th>' + (final ? '<th>Seria 2</th>' : '') + '<th>Punkty</th>' + (final ? '<th>PŚ</th>' : '') + '</tr>' +
    rows.map((r, i) => {
      const x = compById(r.id), R1 = c.res[r.id].r[0], R2 = c.res[r.id].r[1];
      const cls = [x.player ? 'me' : '', !final && i === c.q - 1 ? 'cut' : '', !final && i >= c.q ? 'out' : '', final && !R2 ? 'out' : ''].join(' ').trim();
      const cell = sc => sc ? fmt1(sc.dist) + ' m' + (sc.landType === 'fall' ? ' ✖' : '') + ' <span class="muted">' + fmt1(sc.total) + '</span>' : '–';
      return '<tr class="' + cls + '"><td>' + r.place + '</td><td>' + esc(x.name) + '</td><td>' + x.country + '</td><td>' + cell(R1) + '</td>' + (final ? '<td>' + cell(R2) + '</td>' : '') +
        '<td><b>' + fmt1(final ? c.res[r.id].tot : R1.total) + '</b></td>' + (final ? '<td>' + (r.place <= 30 ? '+' + WCP[r.place - 1] : '') + '</td>' : '') + '</tr>';
    }).join('') + '</table></div>';
}
function endRound() {
  const s = GM.sess, c = s.comp, h = c.hill;
  GM.state = 'idle';
  if (c.round === 1) {
    const n = c.order.length;
    c.q = n >= 40 ? 30 : Math.ceil(n * 0.66);
    const r1 = ranked(c, 'r1');
    let q = c.q; while (q < r1.length && r1[q].place <= c.q) q++; // remisy na granicy awansują
    c.q = q;
    const quals = r1.slice(0, q).map(r => r.id);
    c.order1 = c.order;
    const meIn = quals.includes('P');
    const body = '<div class="' + (meIn ? 'good' : 'bad') + '">' + (meIn ? 'Awansowałeś do serii finałowej!' : 'Niestety – brak awansu do finałowej trzydziestki.') + '</div>' + standTable(c, false);
    showStand(h.label + ' – wyniki serii 1', body, [{
      t: (meIn ? '▶ Seria finałowa' : '▶ Symuluj finał') + ' [Spacja]', primary: true, fn: () => {
        c.round = 2; c.idx = 0; c.order = quals.slice().reverse(); // najlepszy skacze ostatni
        advanceComp();
      },
    }]);
    return;
  }
  // koniec konkursu – punkty PŚ
  const fin = ranked(c, 'tot');
  fin.forEach(r => { if (r.place <= 30) s.wc[r.id] += WCP[r.place - 1]; });
  const me = fin.find(r => r.id === 'P');
  if (me && me.place === 1) { Snd.fanfare(); Snd.applause(1.2, 5); }
  const winner = compById(fin[0].id);
  const last = s.hi >= s.hills.length - 1;
  const body = '<div class="muted">Zwycięzca: <b>' + esc(winner.name) + '</b> (' + winner.country + ') · Ty: ' + (me ? me.place + '. miejsce' : 'poza finałem') + '</div>' + standTable(c, true);
  showStand(h.label + ' – wyniki końcowe', body, [{ t: (last ? '🏆 Klasyfikacja generalna' : '▶ Następny konkurs') + ' [Spacja]', primary: true, fn: () => { if (last) tourFinal(); else { s.hi++; startComp(); } } }]);
}
function tourFinal() {
  const s = GM.sess;
  const list = s.comps.slice().sort((a, b) => s.wc[b.id] - s.wc[a.id]);
  let place = 0;
  const rows = list.map((x, i) => { if (i === 0 || s.wc[x.id] !== s.wc[list[i - 1].id]) place = i + 1; return { x, place }; });
  const me = rows.find(r => r.x.player);
  const medal = ['🥇', '🥈', '🥉'];
  const podium = '<div class="row" style="justify-content:center;gap:24px;margin:8px 0 12px">' +
    rows.slice(0, 3).map((r, i) => '<div style="text-align:center"><div style="font-size:34px">' + medal[i] + '</div><b>' + esc(r.x.name) + '</b><br><span class="muted">' + r.x.country + ' · ' + s.wc[r.x.id] + ' pkt</span></div>').join('') + '</div>';
  if (me.place <= 3) { Snd.fanfare(); Snd.applause(1.3, 6); }
  const body = podium + '<div class="big" style="font-size:22px">Zająłeś ' + me.place + '. miejsce w klasyfikacji!</div>' +
    '<div style="max-height:45vh;overflow:auto"><table><tr><th>M.</th><th>Zawodnik</th><th>Kraj</th><th>Punkty PŚ</th></tr>' +
    rows.map(r => '<tr' + (r.x.player ? ' class="me"' : '') + '><td>' + r.place + '</td><td>' + esc(r.x.name) + '</td><td>' + r.x.country + '</td><td>' + s.wc[r.x.id] + '</td></tr>').join('') + '</table></div>';
  showStand('Klasyfikacja generalna Pucharu Świata', body, [{ t: '◀ Menu główne [Spacja]', primary: true, fn: () => go('menu') }]);
}
function buildTourSetup() {
  $('tourHills').innerHTML = HILLS.map(h => '<label class="chk"><input type="checkbox" value="' + h.id + '"' + (['k90', 'k120', 'k185'].includes(h.id) ? ' checked' : '') + '> ' + h.label + ' <span class="muted">(' + h.name + ')</span></label>').join('');
}
