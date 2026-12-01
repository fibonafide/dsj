
// ---------------------------------------------------------------- nawigacja i ekrany menu
function go(name) {
  Snd.click();
  $('replayBar').classList.remove('on');
  if (name === 'menu') { GM.state = 'menu'; GM.sess = null; GM.paused = false; $('menuPlayer').textContent = PLAYER().name; showScreen('scrMenu'); return; }
  if (name === 'training') buildHillList();
  if (name === 'tourSetup') buildTourSetup();
  if (name === 'player') buildPlayer();
  if (name === 'records') buildRecords();
  if (name === 'settings') buildSettings();
  if (GM.state !== 'menu') { GM.state = 'menu'; }
  showScreen('scr' + name[0].toUpperCase() + name.slice(1));
}
function buildRecords() {
  const recs = getRecords(), pb = PLAYER().pb;
  $('recBox').innerHTML = '<table><tr><th>Skocznia</th><th>K / HS</th><th>Rekord</th><th>Rekordzista</th><th>Data</th><th>Twój najlepszy</th></tr>' +
    HILLS.map(h => { const r = recs[h.id]; return '<tr><td>' + h.label + '</td><td>' + h.K + ' / ' + h.HS + '</td><td><b>' + fmt1(r.d) + ' m</b></td><td>' + esc(r.name) + '</td><td>' + r.date + '</td><td>' + (pb[h.id] ? fmt1(pb[h.id]) + ' m' : '–') + '</td></tr>'; }).join('') +
    '</table><div class="muted" style="margin:8px 0">Skoków oddanych (' + esc(PLAYER().name) + '): ' + (PLAYER().jumps || 0) + '</div>';
}
function buildSettings() {
  $('setBox').innerHTML =
    '<label>Głośność efektów: <span id="sfxV"></span></label><input type="range" id="sSfx" min="0" max="100">' +
    '<label class="chk"><input type="checkbox" id="sMusic"> Muzyka disco polo (YouTube)</label>' +
    '<label>Głośność muzyki</label><input type="range" id="sMVol" min="0" max="100">' +
    '<label>Siła wiatru</label><select id="sWind"><option value="0">Brak</option><option value="1">Słaby</option><option value="2">Normalny</option><option value="3">Silny / zmienny</option></select>' +
    '<label>Czułość myszy w locie</label><input type="range" id="sMouse" min="0" max="300">' +
    '<label>Poziom rywali (Puchar Świata)</label><select id="sBots"><option value="0">Łatwy</option><option value="1">Normalny</option><option value="2">Mistrzowski</option></select>' +
    '<label class="chk"><input type="checkbox" id="sReplay"> Automatyczna powtórka po skoku</label>' +
    '<label class="chk"><input type="checkbox" id="sMeter"> Wskaźnik sylwetki (kąt natarcia) w locie</label>';
  const save = () => Store.set('settings', SET);
  const bind = (id, get, set) => { const el = $(id); get(el); el.addEventListener(el.type === 'range' ? 'input' : 'change', () => { set(el); save(); }); };
  bind('sSfx', e => (e.value = SET.sfx * 100), e => { SET.sfx = e.value / 100; Snd.setVol(SET.sfx); $('sfxV').textContent = e.value + '%'; });
  $('sfxV').textContent = Math.round(SET.sfx * 100) + '%';
  bind('sMusic', e => (e.checked = SET.music), e => { SET.music = e.checked; if (Music.ready) e.checked ? Music.play() : Music.player.pauseVideo(); });
  bind('sMVol', e => (e.value = SET.musicVol), e => Music.setVolume(+e.value));
  bind('sWind', e => (e.value = SET.wind), e => (SET.wind = +e.value));
  bind('sMouse', e => (e.value = SET.mouseSens * 100), e => (SET.mouseSens = e.value / 100));
  bind('sBots', e => (e.value = SET.botLevel), e => (SET.botLevel = +e.value));
  bind('sReplay', e => (e.checked = SET.autoReplay), e => (SET.autoReplay = e.checked));
  bind('sMeter', e => (e.checked = SET.meter), e => (SET.meter = e.checked));
}
const SUITS = ['#e3262e', '#1f5fd1', '#1d9a3a', '#ffd400', '#ff7f11', '#8e44ad', '#111111', '#ffffff', '#00bcd4', '#ff4fa3'];
function buildPlayer() {
  const p = PLAYER();
  const sw = (key) => SUITS.map(c => '<span class="swatch' + (p[key] === c ? ' sel' : '') + '" data-k="' + key + '" data-c="' + c + '" style="background:' + c + '"></span>').join('');
  $('playerBox').innerHTML =
    '<div class="row">' + PROFILES.map((q, i) => '<button class="btn small' + (i === CUR_PROFILE ? ' go' : '') + '" data-prof="' + i + '">' + esc(q.name) + '</button>').join('') + '</div>' +
    '<div class="grid2"><div><label>Imię i nazwisko</label><input type="text" id="pName" maxlength="22" value="' + esc(p.name) + '"></div>' +
    '<div><label>Kraj (kod)</label><input type="text" id="pCountry" maxlength="3" value="' + esc(p.country) + '"></div></div>' +
    '<label>Kombinezon</label><div>' + sw('suit') + '</div><label>Kask</label><div>' + sw('helmet') + '</div>' +
    '<div class="muted" style="margin:8px 0">Skoki: ' + (p.jumps || 0) + ' · rekordy życiowe: ' + (Object.keys(p.pb).map(id => hillById(id) ? 'K' + hillById(id).K + ': ' + fmt1(p.pb[id]) + ' m' : '').filter(Boolean).join(', ') || '–') + '</div>' +
    '<div class="row"><button class="btn small go" id="pDone">✔ Gotowe</button><button class="btn small" id="pNew">+ Nowy gracz</button>' + (PROFILES.length > 1 ? '<button class="btn small warn" id="pDel">Usuń gracza</button>' : '') + '</div>';
  const upd = () => { p.name = $('pName').value.trim() || 'Gracz'; p.country = ($('pCountry').value.trim() || 'POL').toUpperCase(); saveProfiles(); };
  $('pName').addEventListener('change', upd); $('pCountry').addEventListener('change', upd);
  $('playerBox').querySelectorAll('.swatch').forEach(s => s.addEventListener('click', () => { upd(); p[s.dataset.k] = s.dataset.c; saveProfiles(); buildPlayer(); }));
  $('playerBox').querySelectorAll('[data-prof]').forEach(b => b.addEventListener('click', () => { upd(); CUR_PROFILE = +b.dataset.prof; saveProfiles(); buildPlayer(); }));
  $('pDone').addEventListener('click', () => { upd(); go('menu'); });
  $('pNew').addEventListener('click', () => { upd(); PROFILES.push({ name: 'Gracz ' + (PROFILES.length + 1), country: 'POL', suit: SUITS[PROFILES.length % SUITS.length], helmet: '#ffffff', jumps: 0, pb: {} }); CUR_PROFILE = PROFILES.length - 1; saveProfiles(); buildPlayer(); });
  if ($('pDel')) $('pDel').addEventListener('click', () => { if (!confirm('Usunąć gracza ' + p.name + '?')) return; PROFILES.splice(CUR_PROFILE, 1); CUR_PROFILE = 0; saveProfiles(); buildPlayer(); });
}

// ---------------------------------------------------------------- sterowanie
const isTyping = () => { const a = document.activeElement; return a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== 'range' && a.type !== 'checkbox'; };
let gestured = false;
function firstGesture() { if (gestured) { Snd.init(); return; } gestured = true; Snd.init(); Music.userStarted(); }
function pause(on) {
  if (GM.state !== 'live') return;
  GM.paused = on; showScreen(on ? 'scrPause' : null);
  if (on && Snd.ctx) Snd.setLoops(0, 0, 400);
}
function pressPrimary() {
  const scr = document.querySelector('.screen.on');
  const b = scr && scr.querySelector('.primary');
  if (b) { b.click(); return true; }
  return false;
}
window.addEventListener('keydown', e => {
  firstGesture();
  if (isTyping()) return;
  const k = e.code;
  if (k === 'Space' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') e.preventDefault();
  GM.keys[k] = true;
  if (e.repeat && (k === 'Space' || k === 'Enter')) return;
  if (GM.state === 'replay') {
    const r = GM.replay;
    if (k === 'Enter' || k === 'Escape' || k === 'Space') endReplay();
    else if (k === 'ArrowLeft') seekReplay(r.i - 60);
    else if (k === 'ArrowRight') seekReplay(r.i + 60);
    else if (k === 'KeyS') $('rpSlow').click();
    else if (k === 'KeyP') $('rpPlay').click();
    return;
  }
  if (GM.state === 'live') {
    if (k === 'Escape') { pause(!GM.paused); return; }
    if ((k === 'Space' || k === 'Enter') && !GM.paused && GM.contactAt != null && GM.j.t - GM.contactAt > 0.3) { finishLive(); return; } // pominięcie wybiegu
    if (k === 'Space' && !GM.paused) { GM.actionQ = true; return; }
    if (k === 'Enter' && GM.paused) { pause(false); return; }
  }
  if (k === 'Space' || k === 'Enter') { if (pressPrimary()) e.preventDefault(); }
  if (k === 'Escape' && !GM.paused) {
    const on = document.querySelector('.screen.on');
    if (on && on.querySelector('[data-go="menu"]')) go('menu');
  }
});
window.addEventListener('keyup', e => { GM.keys[e.code] = false; });
window.addEventListener('blur', () => { GM.keys = {}; pause(true); });
cv.addEventListener('pointerdown', e => {
  firstGesture();
  if (e.button !== 0) return;
  if (GM.state === 'live' && !GM.paused) {
    if (GM.contactAt != null && GM.j.t - GM.contactAt > 0.3) finishLive(); else GM.actionQ = true;
    e.preventDefault();
  }
});
window.addEventListener('pointerdown', () => firstGesture(), { capture: true });
window.addEventListener('mousemove', e => { if (GM.state === 'live' && GM.j && GM.j.phase === 'flight') GM.mouseDy += e.movementY || 0; });
cv.addEventListener('contextmenu', e => e.preventDefault());
// przyciski tracą fokus po kliknięciu, by Spacja nie „klikała” ich ponownie
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) go(g.dataset.go);
  const hl = e.target.closest('[data-hill]');
  if (hl) { Snd.click(); if (GM.sess && GM.sess.mode !== 'training') GM.sess = null; startTraining(hillById(hl.dataset.hill)); }
  setTimeout(() => { const a = document.activeElement; if (a && a.tagName === 'BUTTON' && !a.closest('#yt')) a.blur(); }, 0);
});
$('tourStart').addEventListener('click', () => {
  const ids = [...$('tourHills').querySelectorAll('input:checked')].map(i => i.value);
  if (!ids.length) { alert('Wybierz co najmniej jedną skocznię.'); return; }
  Snd.click(); startTour(ids, +$('tourBots').value);
});
$('recReset').addEventListener('click', () => { if (confirm('Przywrócić domyślne rekordy skoczni?')) { Store.set('records', {}); buildRecords(); } });
$('btnResume').addEventListener('click', () => pause(false));
$('btnQuit').addEventListener('click', () => go('menu'));
// pasek powtórki
$('rpRestart').addEventListener('click', () => seekReplay(0));
$('rpBack').addEventListener('click', () => seekReplay(GM.replay.i - 60));
$('rpFwd').addEventListener('click', () => seekReplay(GM.replay.i + 60));
$('rpPlay').addEventListener('click', () => { const r = GM.replay; r.paused = !r.paused; $('rpPlay').textContent = r.paused ? '▶' : '⏸'; });
$('rpSlow').addEventListener('click', () => { const r = GM.replay; r.speed = r.speed === 1 ? 0.5 : r.speed === 0.5 ? 0.25 : 1; $('rpSlow').textContent = '🐢 ' + r.speed + 'x'; });
$('rpSlider').addEventListener('input', e => { if (GM.replay) seekReplay((e.target.value / 1000) * (GM.frames.length - 1)); });
$('rpSkip').addEventListener('click', () => endReplay());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });

// ---------------------------------------------------------------- start
$('menuPlayer').textContent = PLAYER().name;
Music.load();
requestAnimationFrame(frame);
