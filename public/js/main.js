// Fire Rescue — pantalla del profesor: lobby, partida, HUD y resultados.
import { createWorld } from './world.js';
import * as S from './audio.js';
import * as V from './voice.js';

const $ = id => document.getElementById(id);
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
const ss = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { } } };
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const badge = (id, s) => UNITS.badge(id, s);

const state = {
  players: new Map(), level: ls.get('fr_level') || 'A2', tq: +(ls.get('fr_tq') || 20), len: +(ls.get('fr_len') || 25),
  gold: ls.get('fr_gold') !== '0', gfx: ls.get('fr_gfx') || 'high', mode: 'lobby', paused: false,
  code: null, key: null, game: null,
};

// ---------------------------------------------------------------- carga del mundo
let W;
(async () => {
  try {
    W = await createWorld($('c'), { quality: state.gfx, onProgress: p => { $('loadbar').firstElementChild.style.width = (p * 90) + '%'; } });
  } catch (e) { console.error(e); $('loadtxt').textContent = 'Could not load the 3D scene: ' + e.message; return; }
  $('loadbar').firstElementChild.style.width = '100%';
  $('loadtxt').textContent = 'Units ready';
  $('clickStart').classList.remove('hidden');
  if (ss.get('fr_entered')) enter();
  loop();
})();
$('clickStart').onclick = enter;
function enter() {
  ss.set('fr_entered', '1');
  S.init(); S.siren(3.5); S.setFire(0.25); V.preload(); S.title(); setTimeout(() => state.mode !== 'game' && S.music('lobby'), 1600);
  $('loading').classList.add('hidden'); $('lobby').classList.remove('hidden'); $('plist').classList.remove('hidden'); fitLobby();
  connect();
}

// ---------------------------------------------------------------- red
let ws, backoff = 500;
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { backoff = 500; send({ t: 'host', code: ss.get('fr_code'), key: ss.get('fr_key') }); };
  ws.onclose = () => setTimeout(connect, backoff = Math.min(backoff * 1.6, 5000));
  ws.onmessage = e => onMsg(JSON.parse(e.data));
}
setInterval(() => send({ t: 'ping' }), 20000);
// si la pantalla pidió terminar y el servidor no respondió (corte de red), lo vuelve a pedir
setInterval(() => { const g = state.game; if (state.mode === 'game' && g && g.ended && Date.now() - (g.endAt || 0) > 6000) { g.endAt = Date.now(); send({ t: 'end' }); } }, 3000);

function onMsg(m) {
  if (m.t === 'room') {
    state.code = m.code; state.key = m.key; ss.set('fr_code', m.code); ss.set('fr_key', m.key);
    const url = `${location.origin}/j/${m.code}`;
    $('code').textContent = m.code; $('code2').textContent = m.code; $('url').textContent = `${location.host}/play`;
    $('qr').src = $('qr2').src = '/qr.svg?text=' + encodeURIComponent(url);
    for (const p of m.players) addPlayer(p, true);
    if (m.state === 'playing' && !state.game) send({ t: 'lobby' });  // el host se recargó en medio de una partida: volvemos al lobby
    return;
  }
  if (m.t === 'player_join') { addPlayer(m.p); return; }
  if (m.t === 'player_update') { addPlayer(m.p, true); return; }
  if (m.t === 'player_leave') { const p = state.players.get(m.pid); if (p) { W.removeCrew(m.pid); dropLabel(p); state.players.delete(m.pid); renderPlayers(); } return; }
  if (m.t === 'q_spawn') return onSpawn(m);
  if (m.t === 'q_result') return onResult(m);
  if (m.t === 'final') return showFinal(m);
}

// ---------------------------------------------------------------- jugadores y etiquetas
function addPlayer(p, quiet) {
  let cur = state.players.get(p.id);
  if (!cur) { cur = { ...p }; state.players.set(p.id, cur); if (!quiet) { S.join(); feed(`🚒 ${esc(p.name)} arrived on scene`); if (state.mode === 'lobby') V.radio('duty_' + p.char); } }
  else if (p.char && p.char !== cur.char && state.mode === 'lobby') V.radio('duty_' + p.char);   // cambió de unidad
  Object.assign(cur, p);
  if (!W.crew.find(c => c.id === p.id)) W.addCrew(p.id, cur.char); else W.setCrewUnit(p.id, cur.char);
  renderPlayers();
}
function renderPlayers() {
  const rows = [...state.players.values()];
  $('pcount').textContent = rows.length; $('pc2').textContent = rows.length + ' on scene';
  $('plrows').innerHTML = rows.length ? rows.map(p => `<div class="pl ${p.online ? '' : 'off'}">${badge(p.char, 30)}<span>${esc(p.name)}</span><span style="font-size:12px;opacity:.6">${esc(UNITS.get(p.char).name)}</span><button data-k="${p.id}" title="Remove">✕</button></div>`).join('')
    : '<div style="text-align:center;opacity:.6;padding:8px 0">Scan the QR code to join!</div>';
  $('plrows').querySelectorAll('button[data-k]').forEach(b => b.onclick = () => send({ t: 'kick', pid: b.dataset.k }));
}
const labelsEl = $('labels');
function plateFor(p) {
  if (!p.plate) { p.plate = document.createElement('div'); p.plate.className = 'np'; labelsEl.appendChild(p.plate); }
  const html = `${badge(p.char, 22)}${esc(p.name)}`; if (p.plate._h !== html) { p.plate.innerHTML = html; p.plate._h = html; }
  return p.plate;
}
function dropLabel(p) { if (p.plate) { p.plate.remove(); p.plate = null; } }

// ---------------------------------------------------------------- ajustes del lobby
function seg(id, key, cast, onSet) {
  const el = $(id);
  const paint = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(cast(b.dataset.v)) === String(state[key])));
  el.querySelectorAll('button').forEach(b => b.onclick = () => { state[key] = cast(b.dataset.v); ls.set('fr_' + key, b.dataset.v); paint(); onSet && onSet(); });
  paint();
}
seg('lvl', 'level', String, loadTop); seg('len', 'len', Number); seg('gold', 'gold', v => v === '1');
seg('gfx', 'gfx', String, () => { if (state.mode === 'lobby') location.reload(); });
$('tq').value = state.tq; $('tlab').textContent = state.tq;
$('tq').oninput = () => { state.tq = +$('tq').value; $('tlab').textContent = state.tq; ls.set('fr_tq', state.tq); };
const toggleMute = () => { S.setMuted(!S.isMuted()); $('muteBtn').textContent = S.isMuted() ? '🔇 Muted' : '🔊 Sound'; };
$('muteBtn').onclick = toggleMute; $('muteBtn2').onclick = toggleMute;
$('fsBtn').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => { }); };
const backUrl = (() => { try { const r = document.referrer && new URL(document.referrer); if (r && r.origin !== location.origin) { ss.set('fr_back', r.href); return r.href; } } catch { } return ss.get('fr_back'); })();
if (backUrl) { $('arcadeBtn').classList.remove('hidden'); $('arcadeBtn').onclick = () => { location.href = backUrl; }; }
async function loadTop() {
  $('gtlv').textContent = state.level;
  try {
    const rows = await fetch('/api/top?level=' + state.level).then(r => r.json());
    $('gtop').innerHTML = rows.length ? rows.map((s, i) => `<div class="row"><span>${i + 1}</span><span>${esc(s.name)}</span><span>${s.points}</span></div>`).join('') : '<div style="opacity:.6">No scores yet</div>';
  } catch { $('gtop').textContent = '—'; }
}
loadTop();

// ---------------------------------------------------------------- partida
$('startBtn').onclick = () => {
  if (!state.players.size) { banner('No crew yet!', 'Scan the QR code with your phones'); return; }
  send({ t: 'start', level: state.level, timeBase: state.tq, golden: state.gold, total: state.len });
  startGame();
};
function startGame() {
  state.mode = 'game'; state.paused = false;
  state.game = { total: state.len, spawned: 0, saved: 0, lost: 0, heroes: 0, ok: 0, n: 0, fire: 0.3, qmap: new Map(), track: [], ended: false };
  for (const w of W.windows) { w.resident = null; w.res.visible = false; }
  $('lobby').classList.add('hidden'); $('plist').classList.add('hidden'); $('final').classList.add('hidden');
  $('hud').classList.remove('hidden'); $('lvlName').textContent = state.level === 'MIX' ? 'ALL' : state.level;
  W.setMode('game'); W.setShot('game'); W.setFire(0.3);
  S.stopMusic(1.2); S.siren(4); S.horn();
  V.stopAll(); V.radio('dispatch_' + (1 + (Math.random() * 3 | 0)), { priority: true }); V.radio('ff_onscene');
  $('track').innerHTML = Array.from({ length: state.len }, () => '<i></i>').join('');
  [...$('track').children].forEach(i => i.style.width = (100 / state.len) + '%');
  updateHud();
  setTimeout(() => banner('Building on fire!', `${state.len} people are trapped inside — answer fast to save them`), 900);
}
function onSpawn(m) {
  const g = state.game; if (!g || g.ended) return;
  const p = state.players.get(m.pid);
  let w = null;
  if (m.resident !== false && g.spawned < g.total) {
    w = W.spawnResident({ pid: m.pid, time: m.time, golden: m.golden });
    if (w) {
      g.spawned++;
      const slot = g.track.length; g.track.push('a'); w.slot = slot; paintTrack();
      w.label = document.createElement('div'); w.label.className = 'help' + (m.golden ? ' gold' : '');
      w.label.innerHTML = `<div class="shout">${m.golden ? 'FAMILY TRAPPED!' : ['HELP!', 'HELP ME!', 'OVER HERE!', 'PLEASE HELP!'][Math.random() * 4 | 0]}</div><div class="ring"><span>${m.time}</span></div><div class="who">${p ? badge(p.char, 18) + esc(p.name) : ''}</div>`;
      labelsEl.appendChild(w.label);
      w.qStart = performance.now(); w.qTime = m.time * 1000;
      if (Math.random() < 0.55) V.shout(V.residentLine(w.floor + 1, m.golden));   // grito real desde la ventana (con su piso)
    }
  }
  g.qmap.set(m.qid, w);
  updateHud();
}
function onResult(m) {
  const g = state.game; if (!g || g.ended) return;
  const w = g.qmap.get(m.qid); g.qmap.delete(m.qid);
  const p = state.players.get(m.pid), who = p ? esc(p.name) : 'Someone';
  if (m.silent) { // el estudiante se desconectó: la persona vuelve a quedar "adentro" sin contar como perdida
    if (w) { w.resident = null; w.res.visible = false; dropHelp(w); g.spawned--; g.track[w.slot] = null; g.track = g.track.filter(x => x !== null); paintTrack(); }
    return;
  }
  g.n++; if (m.correct) g.ok++;
  // balance: cada respuesta pesa más si hay pocos jugadores (1 estudiante también puede apagar el fuego)
  const k = Math.pow(3 / Math.max(1, Math.min(6, state.players.size)), 0.7);
  g.fire = Math.max(0.1, Math.min(1, g.fire + (m.correct ? -0.05 : 0.06) * k));
  W.setFire(g.fire); S.setFire(g.fire);
  if (w) {
    if (m.correct) {
      const hero = !!m.golden;
      W.rescueResident(w, hero); g.saved += 1; if (hero) { g.heroes++; }
      g.track[w.slot] = 's'; S.rescued(hero); S.setWater(true); setTimeout(() => S.setWater(false), 4000);
      floatText(w, hero ? '⭐ HERO RESCUE!' : '✓ RESCUED', hero ? 'hero' : 'good');
      feed(hero ? `⭐ ${who} saved a whole family!` : `✅ ${who} rescued someone`, hero ? 'hero' : 'good');
      if (hero) { banner('Hero rescue!', `${who} saved a whole family`, 'hero'); g.fire = Math.max(0.1, g.fire - 0.12); W.setFire(g.fire); V.radio('ff_family'); }
      else if (Math.random() < 0.3) V.radio(Math.random() < 0.5 ? 'ff_gotyou' : 'ff_gotone');
      if (w.label) w.label.classList.add('saved');
    } else {
      W.loseResident(w); g.lost++; g.track[w.slot] = 'l'; S.lost(); W.shake(0.6); flashHeat();
      floatText(w, m.timedOut ? '⌛ TOO LATE' : '✗ LOST', 'bad');
      if (Math.random() < 0.35) V.radio('ff_toohot');
      feed(m.timedOut ? `⌛ ${who} ran out of time` : `❌ ${who} — wrong answer`, 'bad');
      if (w.label) w.label.classList.add('lost');
    }
    setTimeout(() => dropHelp(w), 1600);
    paintTrack();
  }
  updateHud();
  if (g.saved + g.lost >= g.total && !g.ended) { g.ended = true; g.endAt = Date.now(); setTimeout(() => send({ t: 'end' }), 2500); banner(g.saved >= g.total * 0.8 ? 'Building cleared!' : 'Fire under control', `${g.saved} of ${g.total} people rescued`); }
}
window.__dbg = () => { const g = state.game; return g && { total: g.total, spawned: g.spawned, saved: g.saved, lost: g.lost, ended: g.ended, inq: g.qmap.size, res: W.windows.filter(w => w.resident).length, players: state.players.size }; };
function dropHelp(w) { if (w.label) { w.label.remove(); w.label = null; } }
function paintTrack() {
  const els = $('track').children, g = state.game;
  // orden: rescatados, perdidos y luego en peligro (más legible que el orden de llegada)
  const s = g.track.filter(x => x === 's').length, l = g.track.filter(x => x === 'l').length, a = g.track.filter(x => x === 'a').length;
  for (let i = 0; i < els.length; i++) els[i].className = i < s ? 's' : i < s + a ? 'a' : i >= els.length - l ? 'l' : '';
}
function updateHud() {
  const g = state.game; if (!g) return;
  $('nSaved').textContent = g.saved; $('nLost').textContent = g.lost;
  $('nLeft').textContent = Math.max(0, g.total - g.saved - g.lost);
  const acc = g.n ? Math.round(g.ok / g.n * 100) : null;
  $('accv').textContent = acc == null ? '–' : acc + '%'; $('accv').className = acc == null ? '' : acc >= 80 ? 'pass' : 'fail';
  $('fireBar').firstElementChild.style.width = (g.fire * 100) + '%';
  $('fireTxt').textContent = g.fire > 0.7 ? 'out of control' : g.fire > 0.45 ? 'spreading' : g.fire > 0.25 ? 'contained' : 'almost out';
}
function flashHeat() { $('heat').style.opacity = 1; setTimeout(() => $('heat').style.opacity = 0, 450); }

// el fuego avanza solo con el tiempo: hay que responder para frenarlo
setInterval(() => {
  const g = state.game; if (!g || g.ended || state.paused || state.mode !== 'game') return;
  g.fire = Math.min(1, g.fire + 0.004); W.setFire(g.fire); S.setFire(g.fire); updateHud();
}, 1000);
// pausa
$('pauseBtn').onclick = () => setPause(true); $('resumeBtn').onclick = () => setPause(false);
$('endBtn').onclick = () => { setPause(false); if (state.game) state.game.ended = true; send({ t: 'end' }); };
addEventListener('keydown', e => { if ((e.key === 'p' || e.key === 'Escape') && state.mode === 'game') setPause(!state.paused); });
function setPause(on) { state.paused = on; $('pauseO').classList.toggle('hidden', !on); send({ t: 'pause', on }); }

// ---------------------------------------------------------------- textos y avisos
function banner(t, s, cls = '') {
  const b = $('banner'); b.className = ''; b.querySelector('.t').textContent = t; b.querySelector('.s').textContent = s || '';
  b.querySelector('.s').style.display = s ? 'inline-block' : 'none'; void b.offsetWidth; b.className = 'show ' + cls;
}
function feed(html, cls = '') {
  const d = document.createElement('div'); d.className = cls; d.innerHTML = html; $('feed').appendChild(d);
  while ($('feed').children.length > 5) $('feed').firstElementChild.remove();
  setTimeout(() => d.remove(), 9000);
}
function floatText(w, text, cls) {
  const d = document.createElement('div'); d.className = 'ft ' + cls; d.textContent = text; labelsEl.appendChild(d);
  const pos = W.toScreen(w.world.clone().add({ x: w.nrm.x * 0.5, y: 1.2, z: w.nrm.z * 0.5 })); d.style.left = pos.x + 'px'; d.style.top = pos.y + 'px';
  setTimeout(() => d.remove(), 2000);
}

// ---------------------------------------------------------------- final
let finalData = null;
function showFinal(m) {
  state.mode = 'final'; finalData = m; const g = state.game || { saved: 0, lost: 0, total: 0, heroes: 0 };
  if (state.game) state.game.ended = true;
  for (const w of W.windows) dropHelp(w);
  W.setMode('final'); W.setShot('final'); W.setFire(g.saved >= g.lost ? 0.2 : 0.6);
  $('hud').classList.add('hidden'); $('final').classList.add('hidden');
  buildPodium(m, g);
  const pass = m.team.accuracy >= m.team.pass;
  $('ftitle').textContent = pass ? 'Mission accomplished' : 'Mission failed'; $('ftitle').className = pass ? 'win' : 'fail';
  $('fsub').innerHTML = `<b style="font-size:30px">${g.saved}</b> of ${g.total} people rescued${g.heroes ? ` · ⭐ ${g.heroes} hero rescue${g.heroes > 1 ? 's' : ''}` : ''}`;
  const col = pass ? '#35d07f' : '#ff5a4a';
  $('verdict').innerHTML = `<span>Team accuracy</span><div class="vbar"><i style="width:${m.team.accuracy}%;background:${col}"></i><em></em></div><b style="font-size:26px;color:${col}">${m.team.accuracy}%</b><span>${pass ? '✅ Passed' : '❌ 80% needed to pass'}</span>`;
  $('tstats').innerHTML = `<div><b>${m.team.correct}/${m.team.total}</b>correct answers</div><div><b>${g.saved}</b>rescued</div><div><b>${g.lost}</b>lost</div><div><b>${m.ranking.length}</b>firefighters</div>`;
  $('cards').innerHTML = m.ranking.map((r, i) => cardHtml(r, i)).join('');
  $('cards').querySelectorAll('.card').forEach((c, i) => c.onclick = () => zoom(i));
  pass ? S.win() : S.fail();
  V.stopAll(); setTimeout(() => V.radio(pass ? 'dispatch_win' : 'dispatch_lose', { priority: true }), 1800);
}
function cardHtml(r, i) {
  const f = r.feedback || FEEDBACK.build(r);
  const li = (cls, h, a) => a && a.length ? `<h4 class="${cls}">${h}</h4><ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  return `<div class="card ${f.passed ? 'pass' : 'fail'}"><span class="pos">#${i + 1} · ${r.points} pts</span>
    <div class="hd">${badge(r.char, 58)}<div><div class="nm">${esc(r.name)}</div><div class="rk">${f.rank.icon} ${esc(f.rank.title)}</div></div></div>
    <div class="line">${esc(f.rank.line)}</div>
    <div class="nums"><span class="ok">✓ ${r.correct}</span><span class="no">✗ ${r.wrong}</span>${r.timeout ? `<span class="to">⌛ ${r.timeout}</span>` : ''}<span title="people rescued">🧑‍🚒 ${r.saved || 0}</span><span class="acc">${r.accuracy}%</span></div>
    ${li('g', '💪 Strengths', f.strengths)}${li('w', '🎯 Needs work', f.weaknesses)}${li('t', '📖 How to improve', f.tips)}</div>`;
}
let zi = 0;
function zoom(i) {
  zi = (i + finalData.ranking.length) % finalData.ranking.length;
  $('cardZoom').innerHTML = cardHtml(finalData.ranking[zi], zi) + '<button class="btn ghost nav l">‹</button><button class="btn ghost nav r">›</button><button class="btn ghost close">✕ Close</button>';
  $('cardZoom').classList.remove('hidden');
  $('cardZoom').querySelector('.l').onclick = () => zoom(zi - 1); $('cardZoom').querySelector('.r').onclick = () => zoom(zi + 1);
  $('cardZoom').querySelector('.close').onclick = () => $('cardZoom').classList.add('hidden');
}
addEventListener('keydown', e => { if ($('cardZoom').classList.contains('hidden')) return; if (e.key === 'ArrowLeft') zoom(zi - 1); if (e.key === 'ArrowRight') zoom(zi + 1); if (e.key === 'Escape') $('cardZoom').classList.add('hidden'); });
// ---------------------------------------------------------------- pantalla final tipo "post-match"
// un premio por jugador (sin repetir), y una pose según el premio
const AWARDS = [
  { id: 'mvp', name: 'MVP', pose: 'hero' },
  { id: 'hero', name: 'Hero', pose: 'victory', ok: r => r.goldenOk >= 1, v: r => r.goldenOk },
  { id: 'rescuer', name: 'Most rescues', pose: 'salute', ok: r => r.saved >= 2, v: r => r.saved },
  { id: 'sharp', name: 'Sharpshooter', pose: 'crossed', ok: r => r.total >= 3 && r.accuracy >= 80, v: r => r.accuracy },
  { id: 'streak', name: 'Hot streak', pose: 'cheer', ok: r => r.best >= 3, v: r => r.best },
  { id: 'fast', name: 'Fastest responder', pose: 'point', ok: r => r.avgTime != null && r.total >= 3, v: r => -r.avgTime },
];
const FALLBACK = [['Brave rookie', 'salute'], ['Team player', 'crossed'], ['Never gave up', 'cheer'], ['On duty', 'point']];
function assignAwards(rank) {
  const out = new Map(); const left = rank.slice();
  if (left.length) out.set(left[0].id, AWARDS[0]);
  for (const a of AWARDS.slice(1)) {
    const c = left.filter(r => !out.has(r.id) && a.ok(r)).sort((x, y) => a.v(y) - a.v(x))[0];
    if (c) out.set(c.id, a);
  }
  let i = 0; for (const r of left) if (!out.has(r.id)) { const [name, pose] = FALLBACK[i++ % FALLBACK.length]; out.set(r.id, { id: 'x', name, pose }); }
  return out;
}
let podium = null;
function buildPodium(m, g) {
  const pass = m.team.accuracy >= m.team.pass;
  $('ptitle').textContent = pass ? 'Mission accomplished' : 'Mission failed'; $('ptitle').className = pass ? 'win' : 'fail';
  $('psub').innerHTML = `<b>${g.saved}</b> of ${g.total} rescued · team accuracy <b>${m.team.accuracy}%</b>`;
  const aw = assignAwards(m.ranking);
  // en la fila 3D solo caben los que tienen bombero (hasta 6), en orden de puntaje
  const withCrew = m.ranking.filter(r => W.crew.find(c => c.id === r.id)).slice(0, 6);
  W.setPodium(withCrew.map(r => ({ id: r.id, pose: aw.get(r.id).pose })), pass);
  $('pcards').innerHTML = withCrew.map((r, i) => {
    const f = r.feedback || FEEDBACK.build(r), a = aw.get(r.id);
    return `<div class="pc ${i === 0 ? 'mvp' : ''} ${f.passed ? 'pass' : ''}" data-i="${i}" style="animation-delay:${2.4 + i * 0.2}s">
      <div class="card2"><div class="pos">#${m.ranking.indexOf(r) + 1}</div>
      <div style="display:flex;align-items:center;justify-content:center;gap:6px">${badge(r.char, 26)}<div class="nm">${esc(r.name)}</div></div>
      <div class="rk">${esc(f.rank.title)}</div><div class="aw">${esc(a.name)}</div>
      <div class="st"><span><b>${r.saved || 0}</b>saved</span><span><b>${r.accuracy}%</b>acc.</span><span><b>${r.points}</b>pts</span></div></div></div>`;
  }).join('') + (withCrew.length ? `<div class="mvptag" id="mvptag">MVP</div>` : '');
  const rest = m.ranking.filter(r => !withCrew.includes(r));
  $('pothers').classList.toggle('hidden', !rest.length);
  $('pothers').innerHTML = rest.length ? `<b>Also on scene</b><br>${rest.map(r => `${m.ranking.indexOf(r) + 1}. ${esc(r.name)} · ${esc(aw.get(r.id).name)} · ${r.points} pts`).join('<br>')}` : '';
  $('podium').classList.remove('hidden');
  podium = { n: withCrew.length };
}
function placePodium() {
  if (!podium || $('podium').classList.contains('hidden')) return;
  document.querySelectorAll('#pcards .pc').forEach(el => { const sc = W.podiumSlotScreen(+el.dataset.i); el.style.left = sc.feet.x + 'px'; el.style.top = (sc.feet.y - 6) + 'px'; });
  const t = $('mvptag'); if (t) { const sc = W.podiumSlotScreen(0); t.style.left = sc.head.x + 'px'; t.style.top = (sc.head.y - 4) + 'px'; }
}
$('reportsBtn').onclick = () => { $('podium').classList.add('hidden'); $('final').classList.remove('hidden'); };
$('backPodium').onclick = () => { $('final').classList.add('hidden'); $('podium').classList.remove('hidden'); };
$('againBtn2').onclick = () => $('againBtn').click();
$('againBtn').onclick = () => {
  send({ t: 'lobby' }); state.mode = 'lobby'; state.game = null; V.stopAll();
  $('final').classList.add('hidden'); $('podium').classList.add('hidden'); podium = null; $('lobby').classList.remove('hidden'); $('plist').classList.remove('hidden'); fitLobby();
  W.setMode('lobby'); W.setShot('lobby'); W.setFire(0.25); loadTop(); S.music('lobby');
};

// ---------------------------------------------------------------- bucle de render + etiquetas
function loop() {
  requestAnimationFrame(loop);
  if (!W) return;
  W.update();
  placePodium();
  const lobby = state.mode === 'lobby';
  // placas de nombre sobre los bomberos
  for (const p of state.players.values()) {
    const c = W.crew.find(c => c.id === p.id), pl = plateFor(p);
    if (!c || state.mode === 'final') { pl.style.display = 'none'; continue; }
    const v = W.crewWorldPos(c); v.y += lobby && W.crewIndex(c) >= 3 ? 2.75 : 2.05;   // en el lobby la fila de atrás lleva la placa más alta
    const s = W.toScreen(v); pl.style.display = s.behind ? 'none' : ''; pl.style.left = s.x + 'px'; pl.style.top = s.y + 'px';
    pl.classList.toggle('big', lobby); pl.classList.toggle('off', !p.online);
  }
  // anillos de tiempo de las personas atrapadas
  const now = performance.now();
  for (const w of W.windows) {
    if (!w.label) continue;
    const s = W.toScreen(w.world.clone().add({ x: w.nrm.x * 0.6, y: 1.05, z: w.nrm.z * 0.6 }));
    w.label.style.left = s.x + 'px'; w.label.style.top = s.y + 'px';
    if (!w.label.classList.contains('saved') && !w.label.classList.contains('lost')) {
      const left = state.paused ? (w.pauseLeft ??= Math.max(0, w.qTime - (now - w.qStart))) : Math.max(0, w.qTime - (now - w.qStart));
      if (!state.paused && w.pauseLeft != null) { w.qStart = now - (w.qTime - w.pauseLeft); w.pauseLeft = null; }
      const k = left / w.qTime;
      w.label.style.setProperty('--p', (k * 100) + '%');
      w.label.style.setProperty('--c', k > 0.5 ? '#35d07f' : k > 0.25 ? '#ffb020' : '#ff4a3a');
      w.label.querySelector('.ring span').textContent = Math.ceil(left / 1000);
    } else w.label.querySelector('.ring span').textContent = w.label.classList.contains('saved') ? '✓' : '✗';
  }
}

// ---------------------------------------------------------------- lobby a cualquier resolución / relación de aspecto
// Los paneles se escalan con la pantalla (1 = 1920×1080) y nunca se salen por abajo; la cámara del lobby
// encuadra a la cuadrilla en el hueco libre entre el panel izquierdo y la lista de la derecha.
function fitLobby() {
  const L = $('lobby'), P = $('plist'), vw = innerWidth, vh = innerHeight;
  if (!W) return;
  if (L.classList.contains('hidden')) { W.setSafeArea(null); return; }
  document.documentElement.style.setProperty('--ui', 1);
  const natural = L.scrollHeight;                       // alto del panel izquierdo sin escalar
  let s = Math.max(0.45, Math.min(1.6, vw / 1920, vh / 1080, (vh - 40) / natural));
  // pantallas angostas (4:3, verticales): que los dos paneles no se coman el centro
  const sideW = (410 + 330 + 3 * 28) * s; if (sideW > vw * 0.62) s = Math.max(0.4, s * (vw * 0.62) / sideW);
  document.documentElement.style.setProperty('--ui', s.toFixed(3));
  P.style.maxHeight = ((vh - 56 * s) / s) + 'px';
  const l = L.getBoundingClientRect().right, r = P.classList.contains('hidden') ? vw : P.getBoundingClientRect().left;
  W.setSafeArea({ left: l, right: vw - r });
}
addEventListener('resize', () => fitLobby());
