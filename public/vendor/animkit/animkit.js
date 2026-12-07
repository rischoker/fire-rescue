/**
 * AnimKit 3D — animaciones fluidas y reutilizables para personajes de Three.js.
 * Autor: Leonardo Perez Espinosa (rischoker) · https://github.com/rischoker/animkit
 *
 * Uso básico:
 *   import { AnimKit } from './vendor/animkit/animkit.js';
 *   const hero = AnimKit.attach(gltf.scene, gltf.animations);
 *   hero.move(velocidad);            // idle ↔ walk ↔ run ↔ sprint, mezclado según la velocidad
 *   hero.action('attack');           // una vez y vuelve solo a lo que estaba haciendo
 *   hero.update(dt);                 // en cada frame
 *
 * Requiere Three.js r150+ (importado como 'three' vía importmap o bundler).
 */
import * as THREE from 'three';

export const VERSION = '0.1.1';

/* ------------------------------------------------------------------ */
/* Catálogo de nombres estándar                                         */
/* ------------------------------------------------------------------ */

// inc: el nombre del clip debe coincidir; exc: no debe coincidir.
// Se elige el candidato de nombre más corto (el más "puro").
const CATALOG = {
  idle:       { inc: /idle|standing|^stand$|breath/, exc: /crouch|sit|lie|prone|swim|gun|pistol|rifle|sword|hang|zombie|injured/ },
  walk:       { inc: /walk/, exc: /crouch|jump|back|left|right|bwd|carry|push|zombie|sneak|injured/ },
  run:        { inc: /run|jog/, exc: /back|left|right|bwd|gun|pistol|rifle|jump|crouch|zombie/ },
  sprint:     { inc: /sprint/, exc: /back|left|right/ },
  jump:       { inc: /jump/, exc: /land|fall|loop|walk|run/ },
  fall:       { inc: /fall|jump_?loop|in_?air|airborne/, exc: /death|die/ },
  land:       { inc: /land/ },
  crouch:     { inc: /crouch|squat/, exc: /walk|fwd|move|forward/ },
  crouchWalk: { inc: /crouch_?(walk|fwd|move|forward)|sneak/ },
  lie:        { inc: /lie|lying|laying|prone|sleep/ },
  sit:        { inc: /sit/ },
  attack:     { inc: /attack|punch|slash|sword|melee|kick|strike|swing|stab/ },
  cast:       { inc: /cast|spell|magic/ },
  shoot:      { inc: /shoot|firing/ },
  hit:        { inc: /hit|react|damage|hurt|impact/, exc: /attack/ },
  die:        { inc: /death|die|dead|dying|defeat/ },
  climb:      { inc: /climb|ladder/ },
  swim:       { inc: /swim/ },
  push:       { inc: /push/ },
  carry:      { inc: /carry/ },
  interact:   { inc: /interact|pick_?up|grab|^use/ },
  dance:      { inc: /dance/ },
  wave:       { inc: /wave|greet|hello/ },
  victory:    { inc: /victory|cheer|celebrat|thumbs_?up|^yes$/ },
};

/** Animaciones que por defecto se reproducen una sola vez. */
const ONCE = new Set(['jump', 'land', 'attack', 'cast', 'shoot', 'hit', 'die', 'interact', 'wave', 'victory']);

/** Escalones de locomoción, en orden de velocidad. */
const LOCO = ['idle', 'walk', 'run', 'sprint'];

/** Peso de la capa de torso: >1 hace que domine sobre la base en los huesos de arriba. */
const UPPER_WEIGHT = 12;

const UPPER_BONES = /spine|chest|neck|head|shoulder|clavicle|arm|hand|finger|thumb|index|middle|ring|pinky|palm|torso|abdomen/i;
const LOWER_EXCLUDE = /leg|thigh|calf|foot|toe|ball|knee|hip|pelvis|root/i;

function normClipName(name) {
  return String(name)
    .toLowerCase()
    .replace(/^.*\|/, '')            // "Armature|Walk" -> "walk"
    .replace(/mixamo\.com/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Devuelve { nombreEstándar: AnimationClip } a partir de una lista de clips y un mapa opcional. */
export function resolveClips(clips, map = {}) {
  const out = {};
  const byName = new Map(clips.map((c) => [c.name, c]));
  for (const key of Object.keys(CATALOG)) {
    if (map[key] !== undefined) {
      const m = map[key];
      const clip = m instanceof THREE.AnimationClip ? m : byName.get(m);
      if (clip) out[key] = clip;
      else console.warn(`[AnimKit] map.${key}: no existe un clip llamado "${m}"`);
      continue;
    }
    const { inc, exc } = CATALOG[key];
    const k = key.toLowerCase();
    let best = null, bestScore = Infinity;
    for (const c of clips) {
      const n = normClipName(c.name);              // "jump_loop"
      const bare = n.replace(/_?loop$/, '');       // "jump"
      if (!inc.test(n) || (exc && exc.test(n))) continue;
      // las acciones de una vez no deben tomar clips en bucle ni de reposo (p. ej. Spell_Idle_Loop)
      if (ONCE.has(key) && /loop|idle/.test(n)) continue;
      // preferencia: nombre idéntico > contiene la palabra > el más corto
      const score = bare === k ? -1000 : n.length - (n.includes(k) ? 100 : 0);
      if (score < bestScore) { best = c; bestScore = score; }
    }
    if (best) out[key] = best;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Huesos: renombrado entre esqueletos (Mixamo, Meshy, Quaternius/UE…)   */
/* ------------------------------------------------------------------ */

const BONE_SYNONYMS = {
  hips: ['hips', 'pelvis', 'hip'],
  spine1: ['spine', 'spine01', 'spine0'],
  spine2: ['spine1', 'spine02'],
  spine3: ['spine2', 'spine03', 'chest', 'upperchest'],
  neck: ['neck', 'neck01'],
  head: ['head'],
  shoulder: ['shoulder', 'clavicle'],
  upperarm: ['arm', 'upperarm'],
  forearm: ['forearm', 'lowerarm'],
  hand: ['hand'],
  thigh: ['upleg', 'upperleg', 'thigh'],
  calf: ['leg', 'lowerleg', 'calf', 'shin'],
  foot: ['foot'],
  toe: ['toebase', 'toe', 'ball'],
};
const SYN_LOOKUP = new Map();
for (const [id, list] of Object.entries(BONE_SYNONYMS)) for (const s of list) SYN_LOOKUP.set(s, id);

function boneId(rawName) {
  let n = String(rawName).toLowerCase()
    .replace(/^mixamorig\d*[:_]?/, '')
    .replace(/^(armature|def|bip01|bip)[_:\s.-]?/, '');
  let side = '';
  if (/left/.test(n) || /(^|[_.\s-])l($|[_.\s-])/.test(n) || /[._]l$/.test(n)) side = 'l';
  else if (/right/.test(n) || /(^|[_.\s-])r($|[_.\s-])/.test(n) || /[._]r$/.test(n)) side = 'r';
  n = n.replace(/left|right/g, '').replace(/(^|[_.\s-])[lr]($|[_.\s-])/g, '$1$2').replace(/[^a-z0-9]/g, '');
  const id = SYN_LOOKUP.get(n) || n;
  return side ? `${id}.${side}` : id;
}

/**
 * Renombra las pistas de un clip para que apunten a los huesos de otro personaje.
 * Sirve cuando ambos esqueletos tienen la misma pose de reposo (familias Mixamo/Meshy, o el mismo pack).
 * Para esqueletos con poses muy distintas, retargetea antes en Blender o Meshy.
 */
export function remapClip(clip, targetRoot, extraMap = {}) {
  const targetNames = [];
  targetRoot.traverse((o) => { if (o.isBone || o.type === 'Bone') targetNames.push(o.name); });
  const exact = new Set(targetNames);
  const byId = new Map(targetNames.map((n) => [boneId(n), n]));
  const tracks = [];
  let dropped = 0;
  for (const t of clip.tracks) {
    const p = THREE.PropertyBinding.parseTrackName(t.name);
    const src = p.nodeName;
    const dst = extraMap[src] || (exact.has(src) ? src : byId.get(boneId(src)));
    if (!dst) { dropped++; continue; }
    const nt = t.clone();
    nt.name = `${dst}.${p.propertyName}${p.propertyIndex !== undefined ? `[${p.propertyIndex}]` : ''}`;
    tracks.push(nt);
  }
  if (dropped) console.info(`[AnimKit] remap "${clip.name}": ${dropped} pistas sin hueso equivalente`);
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/** Quita el avance horizontal de la cadera (root motion) para que el juego controle la posición. */
/**
 * Quita el avance de la cadera (el personaje camina en su sitio) y conserva el sube y baja.
 * `up` = el eje vertical del mundo expresado en el espacio del padre de la cadera. Hace falta cuando el esqueleto
 * viene rotado (p. ej. Mixamo exportado desde Blender: la altura de la cadera queda en su eje Z local).
 * Sin `up` se asume Y arriba (como antes).
 */
export function makeInPlace(clip, rootBoneName, up) {
  const tracks = clip.tracks.map((t) => {
    const p = THREE.PropertyBinding.parseTrackName(t.name);
    if (p.propertyName !== 'position') return t;
    const isRoot = rootBoneName ? p.nodeName === rootBoneName : boneId(p.nodeName) === 'hips';
    if (!isRoot) return t;
    const nt = t.clone();
    const v = nt.values, x0 = v[0], y0 = v[1], z0 = v[2];
    if (!up) { for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; } return nt; }
    for (let i = 0; i < v.length; i += 3) {   // sólo queda la parte vertical del movimiento
      const k = (v[i] - x0) * up.x + (v[i + 1] - y0) * up.y + (v[i + 2] - z0) * up.z;
      v[i] = x0 + up.x * k; v[i + 1] = y0 + up.y * k; v[i + 2] = z0 + up.z * k;
    }
    return nt;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

function maskClip(clip, test) {
  const tracks = clip.tracks.filter((t) => test(THREE.PropertyBinding.parseTrackName(t.name).nodeName));
  return new THREE.AnimationClip(`${clip.name}@upper`, clip.duration, tracks);
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ */
/* Animator                                                             */
/* ------------------------------------------------------------------ */

export class Animator {
  /**
   * @param {THREE.Object3D} root   personaje (gltf.scene)
   * @param {THREE.AnimationClip[]} clips
   * @param {object} [opts]
   *   map:         { run: 'Jog_Fwd_Loop', ... } para forzar qué clip es cada animación
   *   fade:        segundos de mezcla entre animaciones (0.25)
   *   speeds:      { walk: 1.6, run: 4.5, sprint: 7 } velocidad (unidades/s) a la que cada clip se ve natural
   *   speedSync:   ajusta el ritmo de pasos a la velocidad real (true)
   *   inPlace:     quita el avance de la cadera de los clips (true)
   *   upperBones:  RegExp o función(nombreHueso) para la capa de torso
   *   remap:       true para renombrar las pistas a los huesos de este personaje
   */
  constructor(root, clips = [], opts = {}) {
    this.root = root;
    this.opts = opts;
    this.mixer = new THREE.AnimationMixer(root);
    this.fade = opts.fade ?? 0.25;
    this.speeds = { idle: 0, walk: 1.6, run: 4.5, sprint: 7, ...(opts.speeds || {}) };
    this.speedSync = opts.speedSync ?? true;
    const ub = opts.upperBones;
    this._isUpper = typeof ub === 'function' ? ub
      : (name) => (ub instanceof RegExp ? ub.test(name) : UPPER_BONES.test(name) && !LOWER_EXCLUDE.test(name));

    this.clips = {};      // estándar -> clip
    this.rawClips = {};   // nombre original -> clip
    this._entries = new Map(); // clave -> { action, w, target, rate, layer }
    this._listeners = {};
    this.addClips(clips, opts.map);

    this.mode = 'loco';   // 'loco' | 'pose'
    this.pose = null;
    this.speed = 0;       // velocidad pedida
    this._speed = 0;      // velocidad suavizada
    this._shot = null;    // acción de cuerpo completo en curso
    this._upper = null;   // acción de torso en curso
    this.dead = false;

    this.mixer.addEventListener('finished', (e) => this._onFinished(e.action));
  }

  // eje vertical del mundo en el espacio del padre de la cadera (para makeInPlace con esqueletos rotados)
  _hipsUp() {
    if (this._up !== undefined) return this._up;
    let hips = null;
    this.root.traverse((o) => { if (!hips && o.isBone && boneId(o.name) === 'hips') hips = o; });
    if (!hips || !hips.parent) return (this._up = null);
    this.root.updateMatrixWorld(true);
    const q = new THREE.Quaternion(); hips.parent.getWorldQuaternion(q);
    const rq = new THREE.Quaternion(); this.root.getWorldQuaternion(rq);   // relativo al personaje, no a hacia dónde mira
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rq).applyQuaternion(q.invert()).normalize();
    return (this._up = Math.abs(up.y) > 0.999 ? null : up);
  }

  /** Añade clips (p. ej. de un pack de animaciones compartido). */
  addClips(clips, map = {}) {
    const prep = (c) => {
      let clip = this.opts.remap ? remapClip(c, this.root, this.opts.boneMap) : c;
      if (this.opts.inPlace ?? true) clip = makeInPlace(clip, null, this._hipsUp());
      return clip;
    };
    const prepared = clips.map(prep);
    prepared.forEach((c) => { this.rawClips[c.name] = c; });
    const mapped = {};
    for (const [k, v] of Object.entries(map || {})) mapped[k] = typeof v === 'string' ? (this.rawClips[v] || v) : prep(v);
    Object.assign(this.clips, resolveClips(Object.values(this.rawClips), mapped));
    return this;
  }

  /** ¿Existe esta animación (nombre estándar u original)? */
  has(name) { return !!(this.clips[name] || this.rawClips[name]); }

  /** Lista de nombres estándar disponibles. */
  names() { return Object.keys(this.clips); }

  /** Qué clip quedó asignado a cada nombre estándar (para depurar). */
  report() { return Object.fromEntries(Object.entries(this.clips).map(([k, c]) => [k, c.name])); }

  on(evt, fn) { (this._listeners[evt] ||= []).push(fn); return () => this.off(evt, fn); }
  off(evt, fn) { this._listeners[evt] = (this._listeners[evt] || []).filter((f) => f !== fn); }
  _emit(evt, data) { (this._listeners[evt] || []).forEach((f) => f(data)); }

  _clip(name) { return this.clips[name] || this.rawClips[name]; }

  _entry(name, layer = 'full') {
    const key = layer === 'upper' ? `${name}@upper` : name;
    let e = this._entries.get(key);
    if (e) return e;
    let clip = this._clip(name);
    if (!clip) return null;
    if (layer === 'upper') clip = maskClip(clip, this._isUpper);
    const action = this.mixer.clipAction(clip);
    action.setEffectiveWeight(0);
    action.play();
    e = { name, key, action, w: 0, target: 0, rate: 1 / this.fade, layer };
    this._entries.set(key, e);
    return e;
  }

  /* ---------------- API pública ---------------- */

  /** Locomoción: mezcla idle/walk/run/sprint según la velocidad (unidades por segundo). */
  move(speed) {
    if (this.dead) return this;
    this.speed = Math.max(0, speed);
    if (this.mode !== 'loco') { this.mode = 'loco'; this.pose = null; }
    return this;
  }

  /**
   * Cambia la animación base (la que se queda en bucle).
   * idle/walk/run/sprint activan la locomoción a esa velocidad; cualquier otra (crouch, lie, sit…) es una pose.
   */
  play(name, opts = {}) {
    if (this.dead) return this;
    if (LOCO.includes(name) && this.has(name)) return this.move(this.speeds[name]);
    if (!this.has(name)) { console.warn(`[AnimKit] no hay animación "${name}"`); return this; }
    if (this.mode === 'pose' && this.pose === name) return this;
    this.mode = 'pose';
    this.pose = name;
    const e = this._entry(name);
    const once = opts.loop === false || (opts.loop === undefined && ONCE.has(name));
    e.action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    e.action.clampWhenFinished = true;
    if (e.w < 0.01) e.action.reset().play();
    e.action.setEffectiveTimeScale(opts.speed ?? 1);
    this._setRates(opts.fade);
    return this;
  }

  /**
   * Acción de una vez (attack, jump, hit, cast…). Devuelve una promesa que se cumple al terminar.
   * opts: layer:'full'|'upper', fade, speed, events:[{at:0.4, name:'impact'}], then:'crouch'
   */
  action(name, opts = {}) {
    if (this.dead && name !== 'die') return Promise.resolve(false);
    if (!this.has(name)) { console.warn(`[AnimKit] no hay animación "${name}"`); return Promise.resolve(false); }
    const layer = opts.layer || 'full';
    const e = this._entry(name, layer);
    const a = e.action;
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.reset().play();
    a.setEffectiveTimeScale(opts.speed ?? 1);
    const slot = layer === 'upper' ? '_upper' : '_shot';
    const prev = this[slot];
    if (prev && prev !== e && prev.resolve) prev.resolve(false);
    e.resolve = null;
    e.ending = false;
    e.then = opts.then;
    e.hold = !!opts.hold;
    e.events = (opts.events || []).map((ev) => ({ ...ev, fired: false }));
    e.prevT = 0;
    this[slot] = e;
    this._setRates(opts.fade);
    return new Promise((res) => { e.resolve = res; });
  }

  /** Muere y se queda en el suelo. */
  die(opts = {}) {
    const p = this.action('die', { ...opts, hold: true });
    this.dead = true;
    return p;
  }

  /** Vuelve a la vida en idle. */
  revive() {
    this.dead = false;
    if (this._shot) { this._shot.ending = true; this._shot = null; }
    this.mode = 'loco'; this.pose = null; this.speed = 0; this._speed = 0;
    this._setRates();
    return this;
  }

  /** Detiene la acción en curso y vuelve a la base. */
  stopAction(layer = 'full') {
    const slot = layer === 'upper' ? '_upper' : '_shot';
    const e = this[slot];
    if (e) { e.ending = true; if (e.resolve) e.resolve(false); e.resolve = null; this[slot] = null; }
    return this;
  }

  _setRates(fade) {
    const r = 1 / Math.max(0.0001, fade ?? this.fade);
    for (const e of this._entries.values()) e.rate = r;
  }

  _onFinished(action) {
    for (const slot of ['_shot', '_upper']) {
      const e = this[slot];
      if (!e || e.action !== action) continue;
      this._emit('end', { name: e.name, layer: e.layer });
      if (e.resolve) { e.resolve(true); e.resolve = null; }
      if (e.hold) continue; // die: se queda
      e.ending = true;
      this[slot] = null;
      if (e.then) this.play(e.then);
    }
  }

  /** Llamar en cada frame con el delta en segundos. */
  update(dt) {
    dt = Math.min(dt, 0.1);
    // 1) velocidad suavizada
    const k = 1 - Math.exp(-dt * 8);
    this._speed += (this.speed - this._speed) * k;

    // 2) pesos objetivo
    for (const e of this._entries.values()) e.target = 0;
    const shot = this._shot;
    if (shot) {
      shot.target = 1;
    } else if (this.mode === 'pose' && this.pose) {
      this._entry(this.pose).target = 1;
    } else {
      this._locoTargets();
    }
    if (this._upper) this._upper.target = UPPER_WEIGHT;
    // la locomoción sigue corriendo debajo aunque haya una acción, para retomar sin saltos
    if (shot || this.mode === 'loco') this._locoTimeScale();

    // 3) acercar pesos al objetivo (mezcla lineal)
    for (const e of this._entries.values()) {
      const max = e.layer === 'upper' ? UPPER_WEIGHT : 1;
      const step = e.rate * dt * max;
      e.w = e.w < e.target ? Math.min(e.target, e.w + step) : Math.max(e.target, e.w - step);
      e.action.enabled = true;
      e.action.setEffectiveWeight(e.w);
      if (e.w === 0 && e.target === 0 && !LOCO.includes(e.name)) e.action.enabled = false;
    }

    // 4) eventos dentro de las acciones (p. ej. el instante del golpe)
    for (const e of [this._shot, this._upper]) {
      if (!e || !e.events.length) continue;
      const d = e.action.getClip().duration || 1;
      const t = e.action.time / d;
      for (const ev of e.events) {
        if (!ev.fired && t >= ev.at) {
          ev.fired = true;
          this._emit('event', { name: ev.name, action: e.name });
          if (ev.fn) ev.fn();
        }
      }
    }

    this.mixer.update(dt);
    return this;
  }

  _locoTargets() {
    const tiers = LOCO.filter((n) => this.has(n));
    if (!tiers.length) return;
    const s = this._speed;
    let lo = tiers[0], hi = tiers[0], f = 0;
    for (let i = 0; i < tiers.length; i++) {
      const v = this.speeds[tiers[i]];
      if (s >= v) { lo = tiers[i]; hi = tiers[i + 1] || tiers[i]; }
    }
    if (hi !== lo) f = clamp((s - this.speeds[lo]) / (this.speeds[hi] - this.speeds[lo]), 0, 1);
    this._entry(lo).target = 1 - f;
    if (hi !== lo) this._entry(hi).target = f;
  }

  _locoTimeScale() {
    const s = this._speed;
    const moving = LOCO.slice(1).filter((n) => this.has(n)).map((n) => this._entry(n));
    for (const e of moving) {
      const ts = this.speedSync ? clamp(s / this.speeds[e.name], 0.6, 1.5) : 1;
      e.action.setEffectiveTimeScale(ts);
    }
    // sincronizar la fase de los pasos entre walk/run/sprint para que no "patinen" al mezclar
    const active = moving.filter((e) => e.w > 0.01);
    if (active.length > 1) {
      const lead = active.reduce((a, b) => (b.w > a.w ? b : a));
      const phase = lead.action.time / lead.action.getClip().duration;
      for (const e of active) if (e !== lead) e.action.time = phase * e.action.getClip().duration;
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this._entries.clear();
    this._listeners = {};
  }
}

/* ------------------------------------------------------------------ */

export const AnimKit = {
  VERSION,
  CATALOG: Object.keys(CATALOG),
  /** Crea un Animator para un personaje. */
  attach(root, clips, opts) { return new Animator(root, clips, opts); },
  /** Atajo para un gltf cargado con GLTFLoader. */
  fromGLTF(gltf, opts) { return new Animator(gltf.scene, gltf.animations, opts); },
  resolveClips,
  remapClip,
  makeInPlace,
  boneId,
};

export default AnimKit;
