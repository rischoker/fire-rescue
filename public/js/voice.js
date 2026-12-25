// Voces del juego: radio de bomberos (operadora y bomberos) y gritos de los residentes.
// Los audios viven en /assets/voice/<id>.mp3. Si falta alguno, se usa la voz del navegador como respaldo.
// Cada línea se muestra con subtítulo; los códigos de radio se explican abajo (vocabulario real de la FDNY).
import { audioCtx, voiceNode, duck } from './audio.js';

export const GLOSSARY = {
  '10-75': 'working fire — full response',
  '10-84': 'we arrived on scene',
  '10-4': 'message received',
  '10-18': 'fire under control, units can return',
  'K': 'end of message (like "over")',
  'All hands': 'every unit is working the fire',
  'Manhattan': 'the dispatcher for the Manhattan borough',
  'respond': 'go to the emergency',
  'unaccounted for': 'missing, not found yet',
  'Stay low': 'stay near the floor (cleaner air)',
};
// texto = subtítulo; speak = lo que dice la voz de respaldo
export const LINES = {
  dispatch_1: { who: 'DISPATCH · Manhattan', radio: true, text: 'Manhattan to all units. We have a 10-75, a working fire, at Clarkson and Hudson. Residents trapped on the upper floors. Engine 7, Ladder 12, respond. K.', codes: ['10-75', 'respond', 'K'] },
  dispatch_2: { who: 'DISPATCH · Manhattan', radio: true, text: 'Manhattan to all units. Heavy smoke reported at Mott and Grand. Multiple calls, people trapped at the windows. Rescue 1, Squad 41, respond. K.', codes: ['respond', 'K'] },
  dispatch_3: { who: 'DISPATCH · Manhattan', radio: true, text: 'Manhattan to all units. Fire reported at Bleecker and Christopher. Residents are calling for help. All available units, respond. K.', codes: ['respond', 'K'] },
  dispatch_win: { who: 'DISPATCH · Manhattan', radio: true, text: 'Manhattan to all units. Command has transmitted a 10-18. The fire is under control. Great work out there. K.', codes: ['10-18', 'K'] },
  dispatch_lose: { who: 'DISPATCH · Manhattan', radio: true, text: 'Manhattan to all units. Command reports residents still unaccounted for. Stay focused, review your training, and be ready for the next call. K.', codes: ['unaccounted for', 'K'] },
  duty_Engine: { who: 'Engine 7', radio: true, text: 'Engine 7, reporting for duty!' },
  duty_Ladder: { who: 'Ladder 12', radio: true, text: 'Ladder 12, reporting for duty!' },
  duty_Rescue: { who: 'Rescue 1', radio: true, text: 'Rescue 1, reporting for duty!' },
  duty_Squad: { who: 'Squad 41', radio: true, text: 'Squad 41, reporting for duty!' },
  duty_Hazmat: { who: 'Hazmat 3', radio: true, text: 'Hazmat 3, reporting for duty!' },
  duty_Medic: { who: 'Medic 9', radio: true, text: 'Medic 9, reporting for duty!' },
  ff_onscene: { who: 'Ladder 12', radio: true, text: 'Ladder 12 to Manhattan. 10-84, we\'re on scene. All hands going to work! K.', codes: ['10-84', 'All hands', 'K'] },
  ff_gotyou: { who: 'Firefighter', radio: true, text: 'We\'ve got you! Stay low!', codes: ['Stay low'] },
  ff_gotone: { who: 'Firefighter', radio: true, text: 'Got one out! 10-4!', codes: ['10-4'] },
  ff_family: { who: 'Firefighter', radio: true, text: 'The whole family is out!' },
  ff_toohot: { who: 'Firefighter', radio: true, text: 'It\'s too hot! Back out, back out!' },
  res_f_2: { who: 'Resident', text: 'Help! I\'m on the second floor!', female: true },
  res_f_3: { who: 'Resident', text: 'Help! I\'m on the third floor!', female: true },
  res_f_window: { who: 'Resident', text: 'Over here! By the window!', female: true },
  res_f_smoke: { who: 'Resident', text: 'Please hurry! There\'s smoke everywhere!', female: true },
  res_f_kids: { who: 'Resident', text: 'My kids are with me! Please help us!', female: true },
  res_m_4: { who: 'Resident', text: 'Help! I\'m on the fourth floor!' },
  res_m_5: { who: 'Resident', text: 'Help! I\'m on the fifth floor!' },
  res_m_door: { who: 'Resident', text: 'I can\'t open the door!' },
  res_m_stairs: { who: 'Resident', text: 'The stairs are blocked! Somebody help me!' },
};

// ---------------------------------------------------------------- carga de audios
const buffers = {}, missing = new Set();
async function load(id) {
  if (buffers[id] || missing.has(id)) return buffers[id];
  try {
    const r = await fetch(`${window.ROOT || ''}/assets/voice/${id}.mp3`); if (!r.ok) throw 0;
    buffers[id] = await audioCtx().decodeAudioData(await r.arrayBuffer());
  } catch { missing.add(id); }
  return buffers[id];
}
export function preload() { for (const id of Object.keys(LINES)) load(id); }

// ---------------------------------------------------------------- subtítulos
let sub = null;
function subtitleEl() {
  if (sub) return sub;
  sub = document.createElement('div'); sub.id = 'radioSub';
  sub.innerHTML = '<div class="rs-who"></div><div class="rs-txt"></div><div class="rs-codes"></div>';
  document.body.appendChild(sub);
  const st = document.createElement('style');
  // en el lobby y el podio va abajo al centro / arriba a la izquierda; en la partida, en la columna derecha para no tapar el edificio
  st.textContent = `#radioSub{position:fixed;left:50%;bottom:34px;transform:translate(-50%,12px);zoom:var(--hz,1);z-index:16;max-width:900px;pointer-events:none;opacity:0;transition:opacity .25s,transform .25s;
    background:rgba(6,8,10,.88);border:1px solid rgba(120,255,160,.25);border-left:7px solid #35d07f;border-radius:12px;padding:12px 20px 13px 17px;font-family:var(--f,sans-serif);color:#f3f1ec;box-shadow:0 10px 30px #000a}
    #radioSub.on{opacity:1;transform:translate(-50%,0)}
    body[data-mode=game] #radioSub{left:auto;right:14px;bottom:auto;top:238px;width:470px;transform:translateX(24px)}
    body[data-mode=game] #radioSub.on{transform:none}
    body[data-mode=final] #radioSub{left:22px;bottom:auto;top:26px;width:440px;transform:translateX(-24px)}
    body[data-mode=final] #radioSub.on{transform:none}
    @media (max-aspect-ratio:3/2){body[data-mode=final] #radioSub{top:210px}}
    #radioSub.res{border-left-color:#ffb020;border-color:rgba(255,176,32,.3)}
    #radioSub .rs-who{font-family:var(--fc,sans-serif);font-size:23px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#7dffb0;display:flex;align-items:center;gap:9px}
    #radioSub.res .rs-who{color:#ffcf7a}
    #radioSub .rs-who i{width:12px;height:12px;border-radius:50%;background:#ff3a2a;box-shadow:0 0 8px #ff3a2a;animation:rsb .6s infinite alternate}
    @keyframes rsb{to{opacity:.25}}
    #radioSub .rs-txt{font-size:27px;font-weight:600;line-height:1.25;margin-top:4px}
    #radioSub .rs-txt b{color:#ffe27a;white-space:nowrap}
    #radioSub .rs-codes{display:flex;flex-wrap:wrap;gap:3px 16px;margin-top:8px}
    #radioSub .rs-codes span{font-size:21px;line-height:1.25;opacity:.92}
    #radioSub .rs-codes span b{color:#ffe27a}`;
  document.head.appendChild(st);
  return sub;
}
const escH = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
let hideT = 0;
function showSub(line, ms) {
  const el = subtitleEl(); clearTimeout(hideT);
  el.classList.toggle('res', !line.radio);
  el.querySelector('.rs-who').innerHTML = (line.radio ? '<i></i>📻 ' : '🔥 ') + escH(line.who);
  let html = escH(line.text);
  for (const c of line.codes || []) html = html.split(escH(c)).join(`<b>${escH(c)}</b>`);
  el.querySelector('.rs-txt').innerHTML = html;
  el.querySelector('.rs-codes').innerHTML = (line.codes || []).map(c => `<span><b>${escH(c)}</b> = ${escH(GLOSSARY[c] || '')}</span>`).join('');
  el.classList.add('on');
  hideT = setTimeout(() => el.classList.remove('on'), ms + 900);
}

// ---------------------------------------------------------------- efectos de radio (sintetizados)
function tone(f, t, dur, vol, type = 'sine') {
  const ctx = audioCtx(), o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.setValueAtTime(vol, t + dur - 0.01); g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g).connect(voiceNode()); o.start(t); o.stop(t + dur + 0.02);
}
let hiss = null;
function noiseBurst(t, dur, vol, f = 2500) {
  const ctx = audioCtx(), n = ctx.createBufferSource();
  if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  n.buffer = hiss; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 0.7;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  n.connect(bp).connect(g).connect(voiceNode()); n.start(t, Math.random()); n.stop(t + dur);
}
// "talk permit": dos pitidos cortos al abrir el canal; "roger beep" + cola de estática al cerrar
function keyUp(t) { noiseBurst(t, 0.09, 0.25); tone(1050, t + 0.06, 0.07, 0.12, 'square'); tone(1500, t + 0.14, 0.09, 0.12, 'square'); }
function keyDown(t) { tone(1300, t, 0.08, 0.1, 'square'); tone(900, t + 0.09, 0.06, 0.08, 'square'); noiseBurst(t + 0.15, 0.22, 0.3); }
// cadena de "radio": banda telefónica + saturación + compresión + soplido de fondo
function radioChain(dest) {
  const ctx = audioCtx();
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2900;
  const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 6;
  const ws = ctx.createWaveShaper(); const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 3.2); } ws.curve = curve;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 8;
  const out = ctx.createGain(); out.gain.value = 0.75;
  hp.connect(lp).connect(pk).connect(ws).connect(comp).connect(out).connect(dest);
  return hp;
}

// ---------------------------------------------------------------- reproducción
let radioBusy = 0; const queue = [];
let resBusy = 0;
function speakFallback(line, rate = 1.05) {
  try {
    const u = new SpeechSynthesisUtterance(line.text.replace(/10-(\d+)/g, 'ten $1'));
    u.lang = 'en-US'; u.rate = rate; u.pitch = line.female ? 1.25 : line.who.startsWith('DISPATCH') ? 1.15 : 0.85;
    const v = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
    const pick = v.find(x => (line.female || line.who.startsWith('DISPATCH')) ? /female|zira|samantha|jenny|aria/i.test(x.name) : /male|david|guy|daniel/i.test(x.name)) || v[0];
    if (pick) u.voice = pick; speechSynthesis.speak(u);
  } catch { }
  return Math.max(1400, line.text.length * 62);
}
async function playNow(id) {
  const line = LINES[id], ctx = audioCtx(); if (!line || !ctx) return 0;
  const buf = await load(id);
  const t = ctx.currentTime + 0.03;
  if (line.radio) keyUp(t);
  const start = t + (line.radio ? 0.3 : 0);
  let ms;
  if (buf) {
    const src = ctx.createBufferSource(); src.buffer = buf;
    if (line.radio) {
      src.connect(radioChain(voiceNode()));
      noiseBurst(start, buf.duration + 0.1, 0.035, 3200);   // soplido continuo del canal
    } else {
      const g = ctx.createGain(); g.gain.value = 0.7; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
      src.connect(lp).connect(g).connect(voiceNode());     // grito lejano desde el edificio
    }
    src.start(start); ms = buf.duration * 1000;
  } else ms = await new Promise(r => setTimeout(() => r(speakFallback(line)), line.radio ? 300 : 0));
  if (line.radio) keyDown(start + ms / 1000 + 0.05);
  if (line.radio) duck(ms + 500);   // la música y el fuego bajan mientras hablan
  showSub(line, ms + 300);
  return ms + (line.radio ? 700 : 200);
}
// radio: una transmisión a la vez (cola); residentes: canal aparte, sin encimarse
export function radio(id, { priority = false } = {}) {
  if (!LINES[id] || !audioCtx()) return;
  if (priority) queue.unshift(id); else { if (queue.length > 2) return; queue.push(id); }
  pump();
}
async function pump() {
  if (radioBusy > performance.now() || !queue.length) return;
  const id = queue.shift(); const ms = await playNow(id);
  radioBusy = performance.now() + ms;
  setTimeout(pump, ms + 60);
}
export async function shout(id) {
  if (!LINES[id] || resBusy > performance.now() || radioBusy > performance.now() + 500) return;
  resBusy = performance.now() + 4000;
  const ms = await playNow(id); resBusy = performance.now() + ms + 1500;
}
// línea de residente según el piso de la ventana (en EE. UU. la planta baja es el 1st floor)
export function residentLine(usFloor, family) {
  if (family) return 'res_f_kids';
  const byFloor = { 2: 'res_f_2', 3: 'res_f_3', 4: 'res_m_4', 5: 'res_m_5' }[usFloor];
  if (byFloor && Math.random() < 0.6) return byFloor;
  return ['res_f_window', 'res_f_smoke', 'res_m_door', 'res_m_stairs'][Math.random() * 4 | 0];
}
export function stopAll() { queue.length = 0; try { speechSynthesis.cancel(); } catch { } }
