// Fire Rescue — todo el sonido de la pantalla del profe. Ver docs/audio.md (biblia de sonido).
// Efectos y música de partida: archivos propios en /audio (motor game-audio.js, con buses, capas y variación).
// Ambiente (fuego, agua, sirena, bocina): sintetizado aquí. Lobby, título, victoria y derrota: canciones de Leonardo en /assets/music.
// La voz de la radio siempre gana: mientras alguien habla, la música y el ambiente bajan solos.
import { GameAudio } from './game-audio.js';

const A = new GameAudio({ volumes: { music: 0.8, sfx: 0.95, ui: 0.85, voice: 1 }, duckDb: -12 });
let started = false, fireGain, waterGain, noise2, amb;
export const engine = A;
export function init() {
  if (started) return; started = true;
  try {
    A.unlock(); A.unlockOn(document); const ctx = A.ctx;
    amb = ctx.createGain(); amb.gain.value = 0.8; amb.connect(A.duckGain);
    noise2 = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise2.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    fireGain = gain(0); loopNoise('lowpass', 420, 0.7, fireGain);       // rugido grave del incendio
    waterGain = gain(0); loopNoise('bandpass', 2600, 0.6, waterGain);   // siseo del chorro
    setInterval(() => { const v = fireGain.gain.value; if (v < 0.02 || ctx.state !== 'running') return; for (let i = 0; i < 3; i++) if (Math.random() < v * 3) crackle(); }, 120);
    A.load(window.AUDIO_URL || (window.ROOT || '') + '/audio/audio.json').catch(e => console.warn(e.message));
  } catch (e) { console.warn('audio', e); }
}
function gain(v, to = amb) { const g = A.ctx.createGain(); g.gain.value = v; g.connect(to); return g; }
function noise(filterType, freq, q, out) { const s = A.ctx.createBufferSource(), f = A.ctx.createBiquadFilter(); s.buffer = noise2; f.type = filterType; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(out); return s; }
function loopNoise(...a) { const s = noise(...a); s.loop = true; s.start(); }
function crackle() {   // chasquidos: el mismo ruido, leído desde un punto al azar
  const t = A.ctx.currentTime + Math.random() * 0.1, g = gain(0); g.gain.setValueAtTime(0.25 * Math.random(), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  const s = noise('highpass', 1500 + Math.random() * 3000, 1, g); s.onended = () => g.disconnect(); s.start(t, Math.random() * 1.8, 0.05);
}
const on = () => A.ctx && A.ctx.state === 'running';
export function setFire(level) { if (fireGain) fireGain.gain.setTargetAtTime(0.04 + level * 0.3, A.ctx.currentTime, 0.5); }
export function setWater(v) { if (waterGain) waterGain.gain.setTargetAtTime(v ? 0.1 : 0, A.ctx.currentTime, 0.25); }
export function siren(sec = 3) {
  if (!on()) return; const c = A.ctx, o = c.createOscillator(), t = c.currentTime, g = gain(0), f = c.createBiquadFilter();
  o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 1500;
  for (let i = 0; i < sec * 1.3; i++) { o.frequency.setValueAtTime(650, t + i / 1.3); o.frequency.linearRampToValueAtTime(1050, t + i / 1.3 + 0.38); }
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.085, t + 0.4); g.gain.setValueAtTime(0.085, t + sec * 0.5); g.gain.linearRampToValueAtTime(0, t + sec);   // se va alejando
  o.connect(f).connect(g); o.start(t); o.stop(t + sec);
}
export function horn() {
  if (!on()) return; const c = A.ctx, t0 = c.currentTime;
  for (const [t, d] of [[0, .28], [.4, .75]]) for (const hz of [233, 277, 349]) { const o = c.createOscillator(), g = gain(0), f = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = hz; f.type = 'lowpass'; f.frequency.value = 1300; const s = t0 + t; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.055, s + .03); g.gain.setValueAtTime(0.055, s + d - .08); g.gain.linearRampToValueAtTime(0, s + d); o.connect(f).connect(g); o.start(s); o.stop(s + d); }
}

// ---------------------------------------------------------------- tabla evento → sonido
const NOTES = [1, 1.122, 1.26, 1.335, 1.498, 1.682];   // cada bombero entra con su nota (escala mayor)
export function join(i = 0) { A.play('join', { pitch: NOTES[((i % 6) + 6) % 6], vary: 0 }); }
export function help() { A.play('help', { cooldown: 250 }); }
export function rescued(hero, streak = 1, pan = 0) {
  if (hero) { A.play('hero', { vary: 0 }); return; }
  A.play('rescued', { pitch: Math.min(1.4, 1 + Math.max(0, streak - 1) * 0.06), pan, vary: 0 });
  if (streak && streak % 3 === 0) A.play('streak', { delay: 0.25, cooldown: 400 });
}
export function lost(pan = 0) { A.play('lost', { pan, cooldown: 300 }); }
export function tick() { A.play('tick', { cooldown: 980, volume: 0.8 }); }
export function count(n) { A.play(n ? 'count' : 'go', { vary: 0 }); }

// ---------------------------------------------------------------- música de partida por capas: la intensidad sigue al incendio
const LAYERS = [['base'], ['base', 'drive'], ['base', 'drive', 'lead']];
let level = -1;
export function gameMusic() { if (!A.ctx) return; level = 0; A.music('fire', { layers: LAYERS[0], fade: 1.5 }).catch?.(() => { }); }
export function intensity(n) { if (level < 0 || n === level) return; level = n; A.layers(LAYERS[n], 2); }
export function pause(p) { if (!A.ctx) return; const t = A.ctx.currentTime; A.bus.music.gain.setTargetAtTime(p ? 0.08 : A.volumes.music ** 2, t, 0.2); amb.gain.setTargetAtTime(p ? 0.15 : 0.8, t, 0.2); }

// ---------------------------------------------------------------- canciones completas (archivos de Leonardo)
// el lobby se repite cruzando el final con el principio: nunca se oye el corte
const VOL = { lobby: 0.62, victory: 0.95, defeat: 0.95, title: 1.4 };
let song = null;
async function playSong(name, loop) {
  const me = { name, stop: false, nodes: [] }; if (name !== 'title') song = me;
  let buf; try { buf = await A._buffer((window.MUSIC_URL || (n => `${window.ROOT || ''}/assets/music/${n}.mp3`))(name)); } catch { return; }
  if (me.stop) return;
  const X = loop ? 1.8 : 0, start = (at, first) => {
    if (me.stop) return; const c = A.ctx, s = c.createBufferSource(), g = c.createGain(), end = at + buf.duration - buf.lead - 0.05;
    s.buffer = buf; s.connect(g).connect(name === 'title' ? A.bus.voice : A.bus.music); const v = VOL[name] ?? 0.8;
    g.gain.setValueAtTime(first ? v : 0.001, at); if (!first) g.gain.linearRampToValueAtTime(v, at + X);
    if (loop) { g.gain.setValueAtTime(v, end - X); g.gain.linearRampToValueAtTime(0.001, end); }
    s.start(at, buf.lead); s.stop(end); me.nodes = me.nodes.filter(n => n.end > c.currentTime).concat({ s, g, end });
    if (loop) me.timer = setTimeout(() => start(Math.max(c.currentTime + 0.02, end - X), false), Math.max(0, (end - X - c.currentTime - 1) * 1000));
  };
  start(A.ctx.currentTime + 0.05, true);
}
function stopSong(sec = 1.2) {
  const m = song; song = null; if (!m) return; m.stop = true; clearTimeout(m.timer); const t = A.ctx.currentTime;
  for (const { s, g } of m.nodes) { try { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, sec / 4); s.stop(t + sec); } catch { } }
}
export function music(name) { if (!A.ctx || (song && song.name === name)) return; stopMusic(); playSong(name, name === 'lobby'); }
export function stopMusic(sec = 1.2) { if (!A.ctx) return; stopSong(sec); level = -1; A.stopMusic(sec); }
export function title() { if (A.ctx) playSong('title', false); }
export function win() { music('victory'); }
export function fail() { music('defeat'); }

// ---------------------------------------------------------------- para voice.js
export function audioCtx() { return A.ctx; }
export function voiceNode() { return A.bus.voice; }
let talking = 0; export function duck(ms) { talking++; A._duck(true); setTimeout(() => { if (--talking === 0) A._duck(false); }, ms); }
export function setMuted(m) { A.mute(m); }
export function isMuted() { return A.muted; }
