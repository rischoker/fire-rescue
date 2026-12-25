// Fire Rescue — servidor: sirve la web, maneja salas y el banco de preguntas.
// Basado en el servidor de Castle Quest (mismo formato de preguntas, informe y ranking).
// Las respuestas correctas nunca salen del servidor hasta que el estudiante responde.
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const compression = require('compression');
const QRCode = require('qrcode');
const FEEDBACK = require('./public/shared/feedback.js');


const PORT = process.env.PORT || 3000;
const app = express();
// Llave del Rischoker Arcade: la pantalla del profe solo abre con el pase que da el hub (celulares: /play, /j/<código>, /phone.html).
app.use(require('./arcade-pass')({ game: 'firerescue', isTeacher: (p) => ['/', '/host', '/host.html'].includes(p) }));
app.use(compression());   // three.js y el código viajan comprimidos (el plan gratuito de Render cuenta cada MB)
// Archivos con versión: /v/<huella>/… guarda la huella de todo /public. El navegador los conserva un año y no los vuelve a pedir;
// cuando algo cambia, cambia la huella y se descarga lo nuevo (nunca se mezcla código viejo con nuevo).
const PUB = path.join(__dirname, 'public');
const VERSION = (() => {
  const h = crypto.createHash('sha1'), walk = d => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1).forEach(e => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else h.update(e.name).update(fs.readFileSync(f)); });
  walk(PUB); return h.digest('hex').slice(0, 10);
})();
const ROOT = '/v/' + VERSION;
const page = name => { const html = fs.readFileSync(path.join(PUB, name), 'utf8').replace('<head>', `<head>\n<script>window.ROOT='${ROOT}'</script>`).replace(/(src|href)="\/(js|shared|fonts)\//g, `$1="${ROOT}/$2/`).replace(/url\(\/fonts\//g, `url(${ROOT}/fonts/`); return (_, res) => res.set('Cache-Control', 'no-cache').type('html').send(process.env.DEV ? fs.readFileSync(path.join(PUB, name), 'utf8') : html); };
const hostPage = page('host.html'), phonePage = page('phone.html');
app.get(['/', '/host', '/host.html'], hostPage);
app.get(['/play', '/phone.html'], phonePage);
app.use(ROOT, express.static(PUB, { maxAge: '365d', immutable: true, index: false }));
app.use('/v/:old', express.static(PUB, { maxAge: 0, index: false }));   // una pestaña abierta desde antes de una actualización
app.use(express.static(PUB, { maxAge: 0, index: false }));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three'), { maxAge: '30d' }));
app.get('/qr.svg', async (req, res) => {
  try {
    const svg = await QRCode.toString(String(req.query.text || ''), { type: 'svg', margin: 1, color: { dark: '#1a0d08', light: '#ffffff' } });
    res.type('image/svg+xml').send(svg);
  } catch (e) { res.status(400).end(); }
});
app.get('/health', (_, res) => res.send('ok'));
app.get('/j/:code', (req, res) => res.redirect('/play?code=' + encodeURIComponent(req.params.code)));

// ---------- Banco de preguntas ----------
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const BANK = {};
for (const lv of LEVELS) {
  const f = path.join(__dirname, 'questions', lv + '.json');
  const data = JSON.parse(fs.readFileSync(f, 'utf8'));
  BANK[lv] = {
    normal: data.questions.map((q, i) => ({ ...q, id: lv + '-' + i, level: lv })),
    golden: data.golden.map((q, i) => ({ ...q, id: lv + '-g' + i, level: lv, golden: true })),
    rescue: data.questions.map((q, i) => ({ ...q, id: lv + '-' + i, level: lv })).filter(q => q.part === 'rescue'),
    parts: data.parts || {},
  };
  console.log(`Banco ${lv}: ${BANK[lv].normal.length} normales, ${BANK[lv].golden.length} doradas`);
}
function poolFor(level, golden, rescue) {
  const lvls = level === 'MIX' ? LEVELS : [level];
  return lvls.flatMap(l => golden ? BANK[l].golden : rescue ? BANK[l].rescue : BANK[l].normal.filter(q => q.part !== 'rescue'));
}
// Proporción de preguntas temáticas de rescate (el resto sale del banco de Castle Quest).
const RESCUE_SHARE = 0.35;
function partInfo(q) { return (BANK[q.level].parts[q.part]) || { name: q.part, m: 1 }; }
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/[.!?,;:"]/g, '').replace(/\s+/g, ' ').trim();

// ---------- Salas ----------
const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
function newCode() { let c; do { c = Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join(''); } while (rooms.has(c)); return c; }
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const toHost = (room, msg) => send(room.host, msg);
const rid = () => Math.random().toString(36).slice(2, 10);

function publicPlayer(p) { return { id: p.id, name: p.name, char: p.char, online: !!(p.ws && p.ws.readyState === 1) && !p.idle }; }

function createRoom(ws) {
  const room = { code: newCode(), key: rid(), host: ws, players: new Map(), state: 'lobby', cfg: null, paused: false, created: Date.now(), lastSeen: Date.now() };
  rooms.set(room.code, room);
  return room;
}

function resetPlayerStats(p) {
  p.stats = { correct: 0, wrong: 0, timeout: 0, golden: 0, goldenOk: 0, points: 0, streak: 0, best: 0, parts: {}, times: [], ratios: [] };
  p.missed = 0; p.idle = false; p.flaky = 0;
  p.deck = []; p.gdeck = []; p.rdeck = []; p.sinceGolden = 0; p.q = null; clearTimeout(p.timer); clearTimeout(p.nextTimer);
}

// Suelta la pregunta pendiente de un jugador sin contarla: la persona atrapada "vuelve adentro" y otro la puede rescatar.
// Se usa cuando el celular se desconecta, se reconecta con una pregunta a medias o el profe lo saca de la sala.
// (Si no se suelta, esa persona queda colgada para siempre y la partida nunca termina: los "fantasmas".)
function releaseQuestion(room, p) {
  clearTimeout(p.timer); clearTimeout(p.nextTimer);
  if (!p.q) return;
  if (p.q.resident) { room.spawned = Math.max(0, (room.spawned || 0) - 1); p.flaky = (p.flaky || 0) + 1; }
  toHost(room, { t: 'q_result', pid: p.id, qid: p.q.qid, correct: false, timedOut: true, silent: true });
  p.q = null;
}

function nextQuestion(room, p) {
  if (p.q) releaseQuestion(room, p);
  clearTimeout(p.nextTimer); clearTimeout(p.timer);
  if (p.gone || p.idle) return;
  if (room.state !== 'playing' || !p.ws || p.ws.readyState !== 1) { p.q = null; return; }
  if (room.paused) { p.waiting = true; return; }
  const cfg = room.cfg;
  p.sinceGolden++;
  const golden = cfg.golden && ((p.sinceGolden >= 6 && Math.random() < 0.16) || (process.env.DEV && p.name.startsWith('Gold') && p.sinceGolden >= 2));
  let q;
  if (golden) {
    if (!p.gdeck.length) p.gdeck = shuffle(poolFor(cfg.level, true).slice());
    q = p.gdeck.pop(); p.sinceGolden = 0;
  } else {
    if (Math.random() < RESCUE_SHARE) {
      if (!p.rdeck.length) p.rdeck = shuffle(poolFor(cfg.level, false, true).slice());
      q = p.rdeck.pop();
    } else {
      if (!p.deck.length) p.deck = shuffle(poolFor(cfg.level, false).slice());
      q = p.deck.pop();
    }
  }
  const info = partInfo(q);
  const time = Math.round(cfg.timeBase * (info.m || 1) * (golden ? 2.2 : 1));
  let options = null, correctText = q.golden ? q.a[0] : q.o[q.a];
  if (!golden) {
    const idx = shuffle(q.o.map((_, i) => i));
    options = idx.map(i => q.o[i]);
    q._order = idx;
  }
  // ¿esta pregunta es una persona atrapada? (hasta completar las que eligió el profe; el servidor lleva la cuenta)
  // (un celular que se desconecta una y otra vez no retiene a nadie: primero tiene que lograr responder una pregunta)
  const resident = (room.spawned || 0) < (room.total || Infinity) && (p.flaky || 0) < 2; if (resident) room.spawned = (room.spawned || 0) + 1;
  p.q = { q, golden, started: Date.now(), time, options, correctText, qid: rid(), resident };
  send(p.ws, { t: 'question', qid: p.q.qid, golden, part: info.name, partKey: q.part, prompt: q.q, text: q.t || null, options, time, level: q.level });
  toHost(room, { t: 'q_spawn', pid: p.id, qid: p.q.qid, time, golden, resident });
  p.timer = setTimeout(() => resolve(room, p, null, true), time * 1000 + 600);
}

function resolve(room, p, answer, timedOut, forced) {
  const cur = p.q; if (!cur) return;
  clearTimeout(p.timer); p.q = null;
  const { q, golden } = cur;
  let ok = false;
  if (forced != null) ok = forced;
  else if (!timedOut) {
    if (golden) ok = q.a.some(a => norm(a) === norm(answer));
    else ok = Number.isInteger(answer) && cur.options && cur.options[answer] === q.o[q.a];
  }
  const st = p.stats; const part = q.part;
  st.parts[part] ||= { key: part, name: partInfo(q).name, ok: 0, n: 0 };
  st.parts[part].n++;
  const elapsed = (Date.now() - cur.started) / 1000;
  if (!timedOut && forced == null) st.ratios.push(Math.min(1, elapsed / cur.time));
  let pts = 0;
  if (ok) {
    st.correct++; st.parts[part].ok++; st.streak++; st.best = Math.max(st.best, st.streak);
    const lvlMult = { A1: 1, A2: 1.2, B1: 1.4, B2: 1.7, C1: 2, MIX: 1.5 }[room.cfg.level];
    const speed = Math.max(0, 1 - elapsed / cur.time);
    pts = Math.round((golden ? 300 : 100) * lvlMult * (1 + speed * 0.5) + Math.min(st.streak, 10) * 10);
    st.points += pts; st.times.push(elapsed);
    if (golden) st.goldenOk++;
  } else {
    st.streak = 0; if (timedOut) st.timeout++; else st.wrong++;
  }
  if (golden) st.golden++;
  // tres preguntas seguidas sin tocar el celular: dejó de jugar. No recibe más hasta que toque "I'm back" (así no se pierden personas por él)
  if (!timedOut) p.flaky = 0;
  p.missed = timedOut ? (p.missed || 0) + 1 : 0; const away = p.missed >= 3; if (away) p.idle = true;
  if (ok) st.saved = (st.saved || 0) + (golden ? 3 : 1);
  send(p.ws, { t: 'result', qid: cur.qid, correct: ok, timedOut: !!timedOut, answer: cur.correctText, explain: q.x || null, points: pts, total: st.points, streak: st.streak, saved: st.saved || 0 });
  toHost(room, { t: 'q_result', pid: p.id, qid: cur.qid, correct: ok, golden, timedOut: !!timedOut, streak: st.streak, points: st.points, resident: cur.resident });
  // fin de partida decidido por el servidor: cuando todas las personas atrapadas tienen resultado.
  // (antes dependía sólo de la pantalla; si el proyector perdía un mensaje por un corte de red, la partida no terminaba nunca)
  if (cur.resident) { room.done = (room.done || 0) + 1; if (room.done >= room.total && !room.endTimer) room.endTimer = setTimeout(() => { room.endTimer = null; endGame(room); }, 3000); }
  if (away) { setTimeout(() => { if (p.idle && room.state === 'playing') send(p.ws, { t: 'idle' }); }, 2500); toHost(room, { t: 'player_update', p: publicPlayer(p) }); return; }
  p.nextTimer = setTimeout(() => nextQuestion(room, p), ok ? 1500 : 3200);
}

function report(room, p) {
  const st = p.stats; const n = st.correct + st.wrong + st.timeout;
  const timeRatio = st.ratios.length ? st.ratios.reduce((a, b) => a + b, 0) / st.ratios.length : null;
  const parts = Object.values(st.parts);
  const r = {
    name: p.name, char: p.char, level: room.cfg.level, points: st.points, correct: st.correct, wrong: st.wrong, timeout: st.timeout, total: n,
    accuracy: n ? Math.round(st.correct / n * 100) : 0, best: st.best, golden: st.golden, goldenOk: st.goldenOk, saved: st.saved || 0,
    avgTime: st.times.length ? +(st.times.reduce((a, b) => a + b, 0) / st.times.length).toFixed(1) : null,
    timeRatio, parts,
  };
  r.feedback = FEEDBACK.build(r);
  return r;
}

function endGame(room, win) {
  if (room.state !== 'playing') return;
  room.state = 'ended'; clearTimeout(room.endTimer); room.endTimer = null;
  const all = []; let ok = 0, tot = 0;
  for (const p of room.players.values()) {
    clearTimeout(p.timer); clearTimeout(p.nextTimer); p.q = null;
    const r = report(room, p); all.push({ id: p.id, ...r }); ok += r.correct; tot += r.total;
  }
  // Regla de la academia: el examen se aprueba con 80% de precisión del equipo.
  const teamAcc = tot ? Math.round(ok / tot * 100) : 0;
  if (typeof win !== 'boolean') win = tot > 0 && teamAcc >= FEEDBACK.PASS;
  room.lastWin = !!win;
  all.sort((a, b) => b.points - a.points);
  const team = { accuracy: teamAcc, correct: ok, total: tot, pass: FEEDBACK.PASS };
  all.forEach((r, i) => { r.rank = i + 1; const p = room.players.get(r.id); send(p.ws, { t: 'final', win, report: r, players: all.length, team }); });
  room.lastFinal = { t: 'final', win, ranking: all, team };
  toHost(room, room.lastFinal);
}

// ---------- Tabla global (Supabase vía servidor; si no hay Supabase, archivo local) ----------
// El celular solo manda su código de sala + id; el servidor envía el puntaje real (no se puede hacer trampa).
const SB_URL = process.env.SUPABASE_URL, SB_KEY = process.env.SUPABASE_KEY, SB_TABLE = process.env.SUPABASE_TABLE || 'fire_scores';
const LOCAL_SCORES = path.join(__dirname, 'scores.json');
const sbHeaders = () => ({ apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' });
async function saveScore(row) {
  if (SB_URL && SB_KEY) {
    const r = await fetch(`${SB_URL}/rest/v1/${SB_TABLE}`, { method: 'POST', headers: { ...sbHeaders(), Prefer: 'return=minimal' }, body: JSON.stringify(row) });
    if (!r.ok) throw new Error('supabase ' + r.status + ' ' + await r.text());
  } else {
    let all = []; try { all = JSON.parse(fs.readFileSync(LOCAL_SCORES, 'utf8')); } catch { }
    all.push({ ...row, created_at: new Date().toISOString() }); fs.writeFileSync(LOCAL_SCORES, JSON.stringify(all.slice(-5000)));
  }
}
async function topScores(level, limit = 10) {
  if (SB_URL && SB_KEY) {
    const r = await fetch(`${SB_URL}/rest/v1/${SB_TABLE}?select=name,char,level,points,accuracy,correct,total,win&level=eq.${encodeURIComponent(level)}&order=points.desc&limit=${limit}`, { headers: sbHeaders() });
    if (!r.ok) throw new Error('supabase ' + r.status);
    return r.json();
  }
  let all = []; try { all = JSON.parse(fs.readFileSync(LOCAL_SCORES, 'utf8')); } catch { }
  return all.filter(s => s.level === level).sort((a, b) => b.points - a.points).slice(0, limit);
}
app.use(express.json({ limit: '4kb' }));
app.post('/api/submit', async (req, res) => {
  const room = rooms.get(String(req.body.code || '').toUpperCase());
  const p = room && room.players.get(req.body.pid);
  if (!p || !room.cfg || room.state !== 'ended') return res.status(400).json({ ok: false, msg: 'Game not found' });
  if (p.submitted) return res.json({ ok: true, already: true });
  const r = report(room, p);
  if (!r.total) return res.status(400).json({ ok: false, msg: 'No answers' });
  try {
    await saveScore({ name: r.name, char: r.char, level: r.level, points: r.points, accuracy: r.accuracy, correct: r.correct, total: r.total, win: !!room.lastWin });
    p.submitted = true; res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ ok: false, msg: 'Could not save' }); }
});
app.get('/api/top', async (req, res) => {
  const level = [...LEVELS, 'MIX'].includes(req.query.level) ? req.query.level : 'A1';
  try { res.json(await topScores(level, Math.min(20, +req.query.limit || 10))); } catch (e) { console.error(e); res.json([]); }
});

// ---------- WebSocket ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => ws.isAlive = true);
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    try { handle(ws, m); } catch (e) { console.error('handle error', e); }
  });
  ws.on('close', () => {
    const room = ws.room; if (!room) return;
    if (ws.role === 'host') { if (room.host === ws) room.host = null; room.lastSeen = Date.now(); }
    else if (ws.player) {
      const p = ws.player;
      if (p.ws === ws) {
        p.ws = null; releaseQuestion(room, p);
        toHost(room, { t: 'player_update', p: publicPlayer(p) });
        // en partida: si no vuelve en 45 s, sale de la escena (deja de ser un fantasma en la lista y en el podio)
        if (room.state === 'playing') setTimeout(() => { if (!p.ws && room.state === 'playing' && room.players.get(p.id) === p) { p.gone = true; room.players.delete(p.id); toHost(room, { t: 'player_leave', pid: p.id }); } }, 45000);
        if (room.state === 'lobby') setTimeout(() => { if (!p.ws && room.state === 'lobby') { room.players.delete(p.id); toHost(room, { t: 'player_leave', pid: p.id }); } }, 20000);
      }
    }
  });
});

function handle(ws, m) {
  if (m.t === 'ping') return send(ws, { t: 'pong' });
  if (m.t === 'host') {
    let room = m.code && rooms.get(m.code);
    if (room && room.key === m.key) { if (room.host && room.host !== ws) try { room.host.close(); } catch { } room.host = ws; }
    else room = createRoom(ws);
    ws.room = room; ws.role = 'host';
    send(ws, { t: 'room', code: room.code, key: room.key, state: room.state, players: [...room.players.values()].map(publicPlayer) });
    if (room.state === 'ended' && room.lastFinal) send(ws, room.lastFinal);   // el proyector se reconectó justo al terminar
    return;
  }
  if (m.t === 'join') {
    const code = String(m.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return send(ws, { t: 'error', msg: 'There is no room with that code. Check the big screen.' });
    let p = m.pid && room.players.get(m.pid);
    // el mismo estudiante volvió con otro navegador o pestaña: se reutiliza su jugador desconectado (mismo nombre)
    if (!p && m.name) { const nm = String(m.name).trim().toLowerCase(); for (const o of room.players.values()) if (!o.ws && o.name.toLowerCase() === nm) { p = o; break; } }
    if (!p) {
      if (room.players.size >= 40) return send(ws, { t: 'error', msg: 'This room is full.' });
      const name = String(m.name || '').replace(/[<>]/g, '').trim().slice(0, 14) || 'Player';
      p = { id: rid(), name, char: m.char || 'Engine', ws: null };
      resetPlayerStats(p); room.players.set(p.id, p);
      if (room.state === 'playing') p.lateJoin = true;
    } else if (p.ws && p.ws !== ws) { try { p.ws.close(); } catch { } }
    p.idle = false; p.missed = 0;
    p.ws = ws; ws.room = room; ws.role = 'phone'; ws.player = p;
    send(ws, { t: 'joined', pid: p.id, name: p.name, char: p.char, state: room.state, level: room.cfg && room.cfg.level });
    toHost(room, { t: 'player_join', p: publicPlayer(p) });
    if (room.state === 'playing') setTimeout(() => nextQuestion(room, p), 800);
    if (room.state === 'ended') send(ws, { t: 'final', report: report(room, p), players: room.players.size });
    return;
  }
  const room = ws.room; if (!room) return;
  if (ws.role === 'phone') {
    const p = ws.player; if (!p) return;
    if (m.t === 'setChar' && room.state === 'lobby') { p.char = String(m.char).slice(0, 20); toHost(room, { t: 'player_update', p: publicPlayer(p) }); }
    if (m.t === 'back' && p.idle) { p.idle = false; p.missed = 0; toHost(room, { t: 'player_update', p: publicPlayer(p) }); if (room.state === 'playing') nextQuestion(room, p); }
    if (m.t === 'answer' && p.q && p.q.qid === m.qid) resolve(room, p, p.q.golden ? String(m.text || '').slice(0, 80) : m.choice, false, process.env.DEV && m.cheat != null ? !!m.cheat : null);
    if (m.t === 'react' && room.state !== 'playing') toHost(room, { t: 'react', pid: p.id, e: String(m.e).slice(0, 4) });
    return;
  }
  if (ws.role === 'host' && room.host === ws) {
    if (m.t === 'ready' && room.state !== 'playing') for (const p of room.players.values()) send(p.ws, { t: 'ready' });   // cuenta regresiva en la pantalla grande
    if (m.t === 'start') {
      send(ws, { t: 'started' });
      if (room.state === 'playing') return;   // la pantalla repite "start" hasta recibir "started": la segunda vez no reinicia nada
      const level = [...LEVELS, 'MIX'].includes(m.level) ? m.level : 'A2';
      room.cfg = { level, timeBase: Math.max(8, Math.min(60, +m.timeBase || 20)), golden: m.golden !== false };
      room.state = 'playing'; room.paused = false;
      room.total = Math.max(5, Math.min(100, +m.total || 25)); room.spawned = 0; room.done = 0; clearTimeout(room.endTimer); room.endTimer = null; room.lastFinal = null;
      for (const p of room.players.values()) { resetPlayerStats(p); send(p.ws, { t: 'start', level }); }
      let i = 0; for (const p of room.players.values()) setTimeout(() => nextQuestion(room, p), 700 + (i++) * 350);
      room.lastActive = Date.now();
    }
    if (m.t === 'pause') {
      room.paused = !!m.on;
      for (const p of room.players.values()) {
        send(p.ws, { t: 'pause', on: room.paused });
        if (room.paused && p.q) { clearTimeout(p.timer); p.q.remaining = p.q.time * 1000 + 600 - (Date.now() - p.q.started); }
        if (!room.paused && p.q && p.q.remaining != null) { p.q.started = Date.now() - (p.q.time * 1000 + 600 - p.q.remaining); const pp = p; p.timer = setTimeout(() => resolve(room, pp, null, true), p.q.remaining); p.q.remaining = null; }
        if (!room.paused && p.waiting) { p.waiting = false; nextQuestion(room, p); }
      }
    }
    if (m.t === 'end') endGame(room, typeof m.win === 'boolean' ? m.win : undefined);
    if (m.t === 'lobby') {
      room.state = 'lobby'; clearTimeout(room.endTimer); room.endTimer = null; room.lastFinal = null;
      for (const p of room.players.values()) { resetPlayerStats(p); send(p.ws, { t: 'lobby' }); }
      for (const [id, p] of room.players) if (!p.ws) { room.players.delete(id); toHost(room, { t: 'player_leave', pid: id }); }
    }
    if (m.t === 'kick') { const p = room.players.get(m.pid); if (p) { releaseQuestion(room, p); p.gone = true; send(p.ws, { t: 'kicked' }); if (p.ws) p.ws.player = null; p.ws = null; room.players.delete(m.pid); toHost(room, { t: 'player_leave', pid: m.pid }); } }
    if (m.t === 'buzz') for (const p of room.players.values()) send(p.ws, { t: 'buzz', kind: String(m.kind || '') });
  }
}

setInterval(() => {
  wss.clients.forEach(ws => { if (!ws.isAlive) return ws.terminate(); ws.isAlive = false; try { ws.ping(); } catch { } });
  const now = Date.now();
  for (const [code, room] of rooms) {
    const anyone = room.host || [...room.players.values()].some(p => p.ws);
    if (anyone) room.lastSeen = now;
    // partida sin nadie jugando (todos se fueron o dejaron el celular): se cierra sola a los 90 s
    if (room.state === 'playing' && !room.paused) { if ([...room.players.values()].some(p => p.ws && !p.idle)) room.lastActive = now; else if (now - (room.lastActive || now) > 90000) endGame(room); }
    if (!anyone && now - room.lastSeen > 30 * 60 * 1000) rooms.delete(code);
  }
}, 10000);   // latido cada 10 s: un celular que se apagó sin cerrar la conexión se detecta en ≤ 20 s

server.listen(PORT, () => console.log('Fire Rescue en http://localhost:' + PORT));
