// game-audio.js — motor de audio para los juegos de rischoker. Sin dependencias, ES module.
//   const audio = new GameAudio();
//   audio.unlockOn(document);                       // primer toque: despierta el audio
//   await audio.load('/audio/audio.json');          // manifiesto que escribe pack_web.py
//   audio.play('correct');                          // efecto, con toma y tono distintos cada vez
//   audio.music('lobby', { layers: ['base'] });     // loop por capas
//   audio.layers(['base', 'drive']);                // sube la intensidad sin cortar la musica
//   await audio.say('/audio/voice/intro.mp3');      // voz: la musica baja sola y vuelve
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export class GameAudio {
  constructor({ volumes = {}, maxVoices = 24, duckDb = -11 } = {}) {
    this.volumes = { master: 1, music: 0.75, sfx: 1, ui: 0.95, voice: 1, ...volumes };   // 0..1, como el slider
    this.maxVoices = maxVoices;
    this.duckTo = 10 ** (duckDb / 20);
    this.manifest = { sfx: {}, music: {} };
    this.buffers = new Map();
    this.active = new Set();
    this.last = {};
    this.lastTime = {};
    this.current = null;
    this.musicWanted = null;
    this.voicesOn = 0;
    this.muted = false;
    this.warned = new Set();
  }

  // --- arranque -----------------------------------------------------------
  _build() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    try { this.ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); } catch { this.ctx = new AC(); }
    // iPhone: que suene aunque el interruptor lateral este en silencio (Safari reciente)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    const g = v => { const n = this.ctx.createGain(); n.gain.value = v; return n; };
    const clip = this.ctx.createWaveShaper();      // recorte suave: solo actua por encima de 0.8
    const curve = new Float32Array(4097);
    for (let i = 0; i < 4097; i++) {
      const x = (i / 2048 - 1), a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.4 ? a * 2 : 0.8 + 0.18 * Math.tanh((a * 2 - 0.8) / 0.18));
    }
    clip.curve = curve;
    const pre = g(0.5);                            // la curva cubre +-2.0 de entrada
    this.master = g(this.muted ? 0 : this.volumes.master ** 2);
    this.master.connect(pre).connect(clip).connect(this.ctx.destination);
    this.out = clip;                               // punto de medida para pruebas
    this.duckGain = g(1); this.duckGain.connect(this.master);
    this.bus = {};
    for (const b of ['music', 'sfx', 'ui', 'voice']) {
      this.bus[b] = g(this.volumes[b] ** 2);
      this.bus[b].connect(b === 'music' ? this.duckGain : this.master);
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.ctx.suspend(); else if (this.unlocked) this.ctx.resume();
    });
  }

  async unlock() {
    this._build();
    if (this.ctx.state !== 'running') { try { await this.ctx.resume(); } catch {} }   // tambien 'interrupted' (iPhone)
    this.unlocked = this.ctx.state === 'running';
    return this.unlocked;
  }

  // Deja el oyente puesto: en iPhone una llamada o un cambio de app puede volver a dormir el audio.
  unlockOn(el = document) {
    const f = () => { if (!this.ctx || this.ctx.state !== 'running') this.unlock(); };
    for (const e of ['pointerup', 'touchend', 'click', 'keydown']) el.addEventListener(e, f, { passive: true });
  }

  async load(url = '/audio/audio.json', { only } = {}) {
    this._build();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`audio: ${url} -> ${res.status}`);
    this.manifest = await res.json();
    this.base = url.slice(0, url.lastIndexOf('/') + 1);
    const ids = only || Object.keys(this.manifest.sfx);   // el telefono carga solo lo que usa
    await Promise.all(ids.flatMap(id => (this.manifest.sfx[id]?.files || []).map(f => this._buffer(this.base + f).catch(e => console.warn(e.message)))));
  }

  _buffer(url) {
    if (!this.buffers.has(url)) {
      const p = (async () => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`audio: ${url} -> ${r.status}`);
        const buf = await this.ctx.decodeAudioData(await r.arrayBuffer());
        const d = buf.getChannelData(0);           // salta el silencio que el MP3 agrega al inicio
        let i = 0; const max = Math.min(d.length, buf.sampleRate * 0.12);
        while (i < max && Math.abs(d[i]) < 0.002) i++;
        buf.lead = i >= max ? 0 : Math.max(0, i / buf.sampleRate - 0.001);
        return buf;
      })();
      p.catch(() => this.buffers.delete(url));
      this.buffers.set(url, p);
      p.then(b => { p.ready = b; }, () => {});
    }
    return this.buffers.get(url);
  }

  // --- efectos ------------------------------------------------------------
  // pitch: 1 normal; vary: +-5 % al azar; cooldown: ms minimos entre dos iguales
  play(id, { volume = 1, pitch = 1, vary, pan = 0, delay = 0, bus, cooldown = 35 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return null;
    const s = this.manifest.sfx[id];
    if (!s) { if (!this.warned.has(id)) { this.warned.add(id); console.warn(`audio: no existe "${id}"`); } return null; }
    const now = this.ctx.currentTime;
    if (now - (this.lastTime[id] ?? -9) < cooldown / 1000) return null;
    let k = Math.floor(Math.random() * s.files.length);
    if (s.files.length > 1 && k === this.last[id]) k = (k + 1) % s.files.length;
    const buf = this.buffers.get(this.base + s.files[k])?.ready;
    if (!buf) return null;
    this.last[id] = k; this.lastTime[id] = now;
    if (this.active.size >= this.maxVoices) { const o = this.active.values().next().value; this.active.delete(o); try { o.stop(); } catch {} }
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    const v = vary ?? s.vary ?? 0.05;
    src.buffer = buf;
    src.playbackRate.value = pitch * (1 + (Math.random() * 2 - 1) * v);
    gain.gain.value = volume;
    let node = src.connect(gain);
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); node = node.connect(p); }
    node.connect(this.bus[bus || s.bus || 'sfx']);
    src.onended = () => { this.active.delete(src); gain.disconnect(); };
    this.active.add(src);
    src.start(now + delay, buf.lead);
    return src;
  }

  // --- musica -------------------------------------------------------------
  async music(id, { layers, fade = 1.2 } = {}) {
    if (this.current?.id === id) { this.musicWanted = id; if (layers) this.layers(layers, fade); return; }
    this.musicWanted = id;
    const m = this.manifest.music[id];
    if (!m) { console.warn(`audio: no existe la musica "${id}"`); return; }
    const names = Object.keys(m.layers);
    const bufs = await Promise.all(names.map(n => this._buffer(this.base + m.layers[n])));
    if (this.musicWanted !== id) return;           // pidieron otra mientras cargaba
    this._fadeOut(fade);
    const on = this.pendingLayers || layers || names; this.pendingLayers = null;
    const t = this.ctx.currentTime + 0.06, cur = { id, m, t0: t, tracks: {} };
    names.forEach((n, i) => {
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = bufs[i]; src.loop = true;
      src.loopStart = m.pad; src.loopEnd = m.pad + m.length;   // ver pack_web.py: el relleno hace el corte invisible
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(on.includes(n) ? 1 : 0, t + Math.max(0.02, fade));
      src.connect(g).connect(this.bus.music);
      src.start(t, m.pad);                         // todas las capas arrancan en la misma muestra
      cur.tracks[n] = { src, g };
    });
    this.current = cur;
  }

  layers(names, fade = 1.5) {
    if (!this.current || this.current.id !== this.musicWanted) { this.pendingLayers = names; return; }   // aun cargando
    const t = this.ctx.currentTime;
    for (const [n, tr] of Object.entries(this.current.tracks)) tr.g.gain.setTargetAtTime(names.includes(n) ? 1 : 0, t, Math.max(0.01, fade / 3));
  }

  stopMusic(fade = 1) { this.musicWanted = null; this.pendingLayers = null; this._fadeOut(fade); }

  _fadeOut(fade) {
    const c = this.current; if (!c) return;
    this.current = null;
    const t = this.ctx.currentTime;
    for (const { src, g } of Object.values(c.tracks)) { g.gain.setTargetAtTime(0, t, Math.max(0.01, fade / 4)); src.stop(t + fade + 0.1); }
  }

  // Segundos hasta el proximo pulso (o compas): play('streak', { delay: audio.toBeat() })
  toBeat(beats = 1) {
    const c = this.current; if (!c?.m.bpm) return 0;
    const p = 60 / c.m.bpm * beats, e = this.ctx.currentTime - c.t0;
    return ((p - (e % p)) % p + p) % p;
  }

  // --- voz ----------------------------------------------------------------
  async say(url, { volume = 1 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const buf = await this._buffer(url);
    this.stopVoice();
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; g.gain.value = volume; src.connect(g).connect(this.bus.voice);
    this.voicesOn++; this._duck(true); this.voice = src;
    return new Promise(done => {
      src.onended = () => { if (this.voice === src) this.voice = null; if (--this.voicesOn === 0) this._duck(false); g.disconnect(); done(true); };
      src.start(0, buf.lead);
    });
  }
  stopVoice() { try { this.voice?.stop(); } catch {} }
  _duck(on) { this.duckGain.gain.setTargetAtTime(on ? this.duckTo : 1, this.ctx.currentTime, on ? 0.05 : 0.3); }

  // --- volumen ------------------------------------------------------------
  setVolume(bus, v) {
    this.volumes[bus] = clamp(v);
    if (!this.ctx || (bus === 'master' && this.muted)) return;
    (bus === 'master' ? this.master : this.bus[bus]).gain.setTargetAtTime(this.volumes[bus] ** 2, this.ctx.currentTime, 0.02);
  }
  mute(on = !this.muted) {
    this.muted = on;
    this.master?.gain.setTargetAtTime(on ? 0 : this.volumes.master ** 2, this.ctx.currentTime, 0.02);
    return on;
  }
}
