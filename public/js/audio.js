// Sonido sintetizado (sin archivos): crepitar del fuego, sirena, chorro de agua, rescate, pérdida.
let ctx, master, muted = false, fireGain, waterGain, started = false;
function noiseBuffer(sec = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function loopNoise(filterType, freq, q, gainNode) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(); src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
  src.connect(f).connect(gainNode); src.start();
}
export function init() {
  if (started) return; started = true;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    fireGain = ctx.createGain(); fireGain.gain.value = 0.0; fireGain.connect(master);
    loopNoise('lowpass', 420, 0.7, fireGain);          // rugido grave del incendio
    waterGain = ctx.createGain(); waterGain.gain.value = 0; waterGain.connect(master);
    loopNoise('bandpass', 2600, 0.6, waterGain);       // siseo del chorro
    // chasquidos del fuego
    setInterval(() => { if (!ctx || fireGain.gain.value < 0.02) return; for (let i = 0; i < 3; i++) if (Math.random() < fireGain.gain.value * 3) crackle(); }, 120);
  } catch { }
}
function crackle() {
  const t = ctx.currentTime + Math.random() * 0.1, s = ctx.createBufferSource(); s.buffer = noiseBuffer(0.05);
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500 + Math.random() * 3000;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.25 * Math.random(), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  s.connect(f).connect(g).connect(master); s.start(t);
}
export function setFire(level) { if (fireGain) fireGain.gain.setTargetAtTime(0.05 + level * 0.35, ctx.currentTime, 0.5); }
export function setWater(on) { if (waterGain) waterGain.gain.setTargetAtTime(on ? 0.12 : 0, ctx.currentTime, 0.2); }
function tone(freqs, dur = 0.14, type = 'triangle', vol = 0.2, gap = 0.8) {
  if (!ctx) return; let t = ctx.currentTime;
  for (const f of freqs) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur); t += dur * gap; }
}
export function siren(sec = 3) {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = 'sawtooth'; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
  for (let i = 0; i < sec * 1.3; i++) { o.frequency.setValueAtTime(650, t + i / 1.3); o.frequency.linearRampToValueAtTime(1050, t + i / 1.3 + 0.38); }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.3); g.gain.setValueAtTime(0.09, t + sec - 0.6); g.gain.linearRampToValueAtTime(0, t + sec);
  o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + sec);
}
export function horn() { tone([233, 233], 0.5, 'sawtooth', 0.12, 1.1); }
export function rescued(hero) { tone(hero ? [523, 659, 784, 1047, 1319] : [659, 880, 1175], 0.13, 'triangle', 0.18); }
export function lost() {
  if (!ctx) return; const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = noiseBuffer(1.2);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(80, t + 1.1);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
  s.connect(f).connect(g).connect(master); s.start(t);
  tone([196, 147], 0.35, 'sine', 0.15, 1);
}
export function join() { tone([784, 1047], 0.1, 'sine', 0.12); }
export function win() { music('victory'); }
export function fail() { music('defeat'); }
export function audioCtx() { return ctx; }
export function masterNode() { return master; }
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; }
export function isMuted() { return muted; }

// ---------------------------------------------------------------- música (archivos en /assets/music)
// lobby = en bucle mientras eligen bombero; victory / defeat = una vez en la pantalla final; title = grito del título al entrar
const MUSIC_VOL = { lobby: 0.42, victory: 0.6, defeat: 0.6, title: 1 };
let cur = null, curName = null;
function fadeOut(m, sec = 1.2) {
  if (!m) return; const g = m.gain.gain; g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(g.value, ctx.currentTime); g.linearRampToValueAtTime(0, ctx.currentTime + sec);
  setTimeout(() => { m.el.pause(); try { m.src.disconnect(); } catch { } }, sec * 1000 + 100);
}
function playFile(name, loop) {
  const el = new Audio((window.MUSIC_URL || (n => `/assets/music/${n}.mp3`))(name)); el.loop = loop; el.preload = 'auto';
  const gain = ctx.createGain(); gain.gain.value = 0;
  let src; try { src = ctx.createMediaElementSource(el); src.connect(gain).connect(master); } catch { return null; }
  gain.gain.linearRampToValueAtTime(MUSIC_VOL[name] ?? 0.5, ctx.currentTime + (loop ? 1.5 : 0.3));
  el.play().catch(() => { });
  return { el, gain, src };
}
export function music(name) {
  if (!ctx) return;
  if (name === curName && cur && !cur.el.paused) return;
  fadeOut(cur); cur = null; curName = name;
  if (name) cur = playFile(name, name === 'lobby');
}
export function stopMusic(sec = 1.5) { fadeOut(cur, sec); cur = null; curName = null; }
export function title() { if (ctx) playFile('title', false); }
