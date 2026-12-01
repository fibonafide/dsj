
// ============================================================================
// === PAMIĘĆ (localStorage) I USTAWIENIA ===
// ============================================================================
const Store = {
  get(k, d) { try { const v = localStorage.getItem('dsjr_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('dsjr_' + k, JSON.stringify(v)); } catch (e) { /* tryb prywatny – ignoruj */ } },
};
const SET = Object.assign({ sfx: 0.7, music: true, musicVol: 40, wind: 2, mouseSens: 1, autoReplay: true, botLevel: 1, meter: true }, Store.get('settings', {}));
const WIND_FACTORS = [0, 0.5, 1, 1.7];
const windFactor = () => WIND_FACTORS[SET.wind];
let PROFILES = Store.get('profiles', [{ name: 'Gracz', country: 'POL', suit: '#e3262e', helmet: '#ffffff', jumps: 0, pb: {} }]);
let CUR_PROFILE = clamp(Store.get('curProfile', 0), 0, PROFILES.length - 1);
const PLAYER = () => PROFILES[CUR_PROFILE];
const saveProfiles = () => { Store.set('profiles', PROFILES); Store.set('curProfile', CUR_PROFILE); };
function getRecords() {
  const r = Store.get('records', {});
  HILL_DEFS.forEach(d => { if (!r[d.id]) r[d.id] = { d: d.rec[0], name: d.rec[1], date: '2001-03-18', official: true }; });
  return r;
}

// ============================================================================
// === SYNTEZATOR DŹWIĘKÓW (Web Audio API – wszystko generowane programowo) ===
// ============================================================================
const Snd = {
  ctx: null, master: null, nb: null, ski: null, wind: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = SET.sfx; this.master.connect(c.destination);
    const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.nb = b;
    this.ski = this.loopNoise('bandpass', 1500, 0.6);  // szum nart w torach
    this.wind = this.loopNoise('bandpass', 500, 5);    // świst powietrza w locie
  },
  loopNoise(type, f, q) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    s.connect(fl); fl.connect(g); g.connect(this.master); s.start();
    return { s, fl, g };
  },
  setVol(v) { if (this.master) this.master.gain.value = v; },
  setLoops(ski, wind, windF) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.ski.g.gain.setTargetAtTime(ski, t, 0.06);
    this.wind.g.gain.setTargetAtTime(wind, t, 0.15);
    this.wind.fl.frequency.setTargetAtTime(windF, t, 0.2);
  },
  burst(dur, type, f, q, gain, when = 0, attack = 0.005, f2 = null) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.nb;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 0.9); s.stop(t + dur + 0.05);
  },
  tone(f, dur, type = 'sine', gain = 0.2, when = 0, f2 = null, vib = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.setValueAtTime(gain, t + Math.max(0.03, dur - 0.08)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 6 + Math.random() * 4; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur); }
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  click() { this.tone(660, 0.05, 'square', 0.05); },
  beep(f) { this.tone(f, 0.18, 'square', 0.08); },
  whoosh() { this.burst(0.45, 'bandpass', 500, 1.5, 0.5, 0, 0.02, 3500); },
  land() { this.burst(0.35, 'lowpass', 900, 0.5, 0.9); this.tone(110, 0.25, 'sine', 0.45, 0, 45); this.burst(0.6, 'highpass', 2500, 0.5, 0.25, 0.05); },
  crash() {
    for (let i = 0; i < 7; i++) this.burst(0.15 + Math.random() * 0.3, 'lowpass', 300 + Math.random() * 1500, 0.8, 0.7, i * 0.08);
    for (let i = 0; i < 6; i++) this.tone(250 + Math.random() * 600, 0.05, 'square', 0.07, 0.05 + i * 0.1); // klekot nart
  },
  /** Oklaski: setki krótkich „klaśnięć” + szum tłumu. */
  applause(intensity = 1, dur = 3) {
    if (!this.ctx) return;
    const n = Math.floor(70 * dur * intensity);
    for (let i = 0; i < n; i++) {
      const w = Math.random() * dur * (Math.random() < 0.7 ? 0.6 : 1);
      this.burst(0.02 + Math.random() * 0.03, 'bandpass', 900 + Math.random() * 2200, 1.2, 0.05 + Math.random() * 0.12 * intensity, w, 0.002);
    }
    this.burst(dur, 'lowpass', 700, 0.7, 0.18 * intensity, 0, 0.4);
    if (intensity > 0.7) for (let i = 0; i < 3; i++) this.tone(233 + i * 3, 0.6, 'sawtooth', 0.025, 0.3 + i * 0.5); // trąbki kibiców
  },
  /** Gwizdy i jęk zawodu publiczności. */
  whistles(n = 5) {
    for (let i = 0; i < n; i++) {
      const f = 1900 + Math.random() * 1300;
      this.tone(f, 0.35 + Math.random() * 0.6, 'sine', 0.05, Math.random() * 1.4, f * (0.75 + Math.random() * 0.3), 50);
    }
    this.burst(1.2, 'lowpass', 400, 1, 0.2, 0, 0.2, 250);
    this.tone(200, 1.0, 'sawtooth', 0.02, 0, 140);
  },
  fanfare() {
    const N = [392, 523.25, 659.25, 783.99, 0, 659.25, 783.99, 1046.5];
    const D = [0.15, 0.15, 0.15, 0.3, 0.08, 0.15, 0.15, 0.8];
    let t = 0;
    N.forEach((f, i) => {
      if (f) { this.tone(f, D[i], 'square', 0.07, t); this.tone(f * 1.005, D[i], 'sawtooth', 0.05, t); this.tone(f / 2, D[i], 'triangle', 0.08, t); }
      t += D[i];
    });
  },
};

// ============================================================================
// === MUZYKA – YouTube IFrame Player API (playlista disco polo) ===
// ============================================================================
const Music = {
  player: null, ready: false, idx: 0, muted: false, started: false, errors: 0, playlistMode: false,
  list: [
    { id: 'cxtnot8lY4U', t: 'Akcent – Przez Twe Oczy Zielone' },
    { id: 'c2i4h7Q-8sA', t: 'Boys – Jesteś Szalona' },
    { id: 'JvxG3zl_WhU', t: 'Weekend – Ona Tańczy Dla Mnie' },
    { id: 'MWilsN_5Y-s', t: 'Akcent – Przekorny Los' },
    { id: 'jO3DvsPzMww', t: 'Boys – Wolność' },
    { id: '-4whT9hzRTA', t: 'Classic – Zakochaj Się' },
    { id: 'XTyo1LFSzIM', t: 'Defis & Marcin Miller – Zakochane Oczy' },
    { id: 'zeTFCNhd2Hk', t: 'Top One – Ciao Italia' },
  ],
  $(id) { return document.getElementById(id); },
  msg(t) { this.$('ytMsg').textContent = t || ''; },
  load() {
    this.idx = Math.floor(Math.random() * this.list.length);
    if (location.protocol === 'file:') this.msg('Tip: jeśli YouTube pokaże błąd, uruchom grę przez serwer, np. python3 -m http.server');
    window.onYouTubeIframeAPIReady = () => {
      try {
        const pv = { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3 };
        if (location.protocol.startsWith('http')) pv.origin = location.origin;
        this.player = new YT.Player('ytPlayer', {
          width: 224, height: 126, videoId: this.list[this.idx].id, playerVars: pv,
          events: {
            onReady: () => { this.ready = true; this.player.setVolume(SET.musicVol); this.showTitle(); if (this.started && SET.music) this.play(); },
            onStateChange: e => {
              if (e.data === 0) this.next();          // koniec utworu
              if (e.data === 1) { this.errors = 0; this.showTitle(); }
            },
            onError: () => {                          // np. blokada osadzania – przejdź dalej
              this.errors++;
              if (this.errors < this.list.length) this.next();
              else this.msg('YouTube nie pozwala odtworzyć utworów (spróbuj przez http://localhost).');
            },
          },
        });
      } catch (e) { this.msg('Nie udało się uruchomić odtwarzacza YouTube.'); }
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => this.msg('Brak połączenia z YouTube – gra działa bez muzyki.');
    document.head.appendChild(s);
    this.bindUI();
  },
  showTitle() {
    let t = this.playlistMode ? '' : this.list[this.idx].t;
    try { const d = this.player.getVideoData(); if (d && d.title) t = d.title; } catch (e) { /* brak danych */ }
    this.$('ytTrack').textContent = '♪ ' + t;
  },
  /** Wywoływane przy pierwszej interakcji gracza (obejście blokady autoplay). */
  userStarted() { if (this.started) return; this.started = true; if (this.ready && SET.music) this.play(); },
  play() { if (this.ready) { this.player.playVideo(); } },
  toggle() {
    if (!this.ready) return;
    if (this.player.getPlayerState() === 1) { this.player.pauseVideo(); SET.music = false; } else { this.player.playVideo(); SET.music = true; }
    Store.set('settings', SET);
  },
  next() {
    if (!this.ready) return;
    if (this.playlistMode) { this.player.nextVideo(); return; }
    this.idx = (this.idx + 1) % this.list.length;
    this.player.loadVideoById(this.list[this.idx].id);
    this.showTitle();
  },
  mute() {
    if (!this.ready) return;
    this.muted = !this.muted;
    if (this.muted) this.player.mute(); else this.player.unMute();
    this.$('ytMute').textContent = this.muted ? '🔇' : '🔊';
  },
  setVolume(v) { SET.musicVol = v; if (this.ready) this.player.setVolume(v); },
  loadUrl(url) {
    url = (url || '').trim(); if (!url) return;
    const list = url.match(/[?&]list=([\w-]+)/);
    const vid = url.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) || (/^[\w-]{11}$/.test(url) ? [0, url] : null);
    if (!this.ready) { this.msg('Odtwarzacz jeszcze się ładuje…'); return; }
    this.errors = 0;
    if (vid) {
      this.playlistMode = false;
      this.list.splice(this.idx + 1, 0, { id: vid[1], t: 'Twój utwór' });
      this.idx++; this.player.loadVideoById(vid[1]); this.msg('');
    } else if (list) {
      this.playlistMode = true; this.player.loadPlaylist({ list: list[1], listType: 'playlist' }); this.msg('');
    } else { this.msg('Nie rozpoznano linku YouTube.'); return; }
    SET.music = true; this.started = true;
  },
  bindUI() {
    const b = (id, fn) => this.$(id).addEventListener('click', e => { e.stopPropagation(); Snd.init(); this.started = true; fn(); e.currentTarget.blur(); });
    b('ytPlay', () => this.toggle());
    b('ytNext', () => this.next());
    b('ytMute', () => this.mute());
    b('ytMin', () => { this.$('yt').classList.toggle('min'); });
    b('ytLoad', () => this.loadUrl(this.$('ytUrl').value));
    this.$('ytUrl').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { this.loadUrl(e.target.value); e.target.blur(); } });
  },
};
