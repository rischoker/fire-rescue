// Bombero animado con AnimKit (clips reales de Meshy: Idle, Walking, Running, Alert, bailes…).
// Expone la misma interfaz que FirefighterAnim (rig.js) para que world.js no cambie:
//   mode ('idle' | 'hose'), pose, look, wave, cheer, sad, aimPitch, spray, holding, won, B.handR, nozzle, update(dt, speed)
// Lo que no existe como clip (sostener la manguera, saludo militar, brazos cruzados, manos en la cintura, saludar con la mano)
// se pone ENCIMA del clip con IK de dos huesos y se mezcla suave, así la respiración y el cuerpo siguen siendo del clip.
import * as THREE from 'three';
import { AnimKit } from '../vendor/animkit/animkit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const wp = (o, v = new THREE.Vector3()) => o.getWorldPosition(v);

// pose de la pantalla final → clip de Meshy (si ganaron / si perdieron). null = pose por IK sobre Idle.
// Sin bailes ni poses hechas por código: de pie, firmes y con la herramienta en la mano (como foto de cuadrilla).
// Cuando haya clips de Meshy para el podio (Victory_Cheer, Hand_on_Hip_Gesture…), se ponen aquí.
// Clips de Mixamo elegidos por Leonardo. Podio si ganan / si pierden (la pose la decide main.js según el premio).
const POSE_CLIP_WIN = { hero: 'Victory', victory: 'Silly_Dancing', salute: 'Salute', crossed: 'Breathing_Idle', cheer: 'Victory', point: 'Pointing' };
const POSE_CLIP_LOSE = { hero: 'Wiping_Sweat', victory: 'Sad_Idle', salute: 'Salute', crossed: 'Defeat', cheer: 'Kneeling', point: 'Sitting_Disbelief' };
// clips en los que la mano derecha está ocupada: la herramienta se guarda
const BUSY_CLIPS = new Set(['Salute', 'Pointing', 'Silly_Dancing', 'Wiping_Sweat', 'Sitting_Disbelief', 'Kneeling', 'Defeat']);
const POSE_LOSE_IK = {};
const NO_IK_POSES = true;
// poses con la mano derecha ocupada (la herramienta se guarda)
export const KIT_BUSY = new Set();

// Objetivos IK en el espacio del bombero (modelo de Meshy, 1.70 m, mirando a +z; x negativa = su mano derecha).
// tip = punta de los dedos en ese punto; wrist = la muñeca; hand = hacia dónde apuntan los dedos; pole = hacia dónde va el codo.
const HIPS = { Right: { tip: [-0.16, 0.92, 0.07], pole: [-1, 0.15, -0.8] }, Left: { tip: [0.16, 0.92, 0.07], pole: [1, 0.15, -0.8] } };
const IK_POSES = {
  salute: { Right: { tip: [-0.05, 1.6, 0.13], hand: [0.62, 0.6, 0.5], pole: [-1, -0.25, 0.35] } },
  crossed: {
    Left: { wrist: [-0.1, 1.24, 0.19], hand: [-0.85, 0.05, -0.55], pole: [1, -0.9, 0.5] },
    Right: { wrist: [0.1, 1.15, 0.23], hand: [0.85, 0.05, -0.6], pole: [-1, -0.9, 0.5] },
  },
  hips: HIPS,
};

// El "Idle" de Meshy gira todo el cuerpo hasta ~80° mirando alrededor: en el lobby y el podio deben mirar al frente.
// Se reduce el giro de la cadera (sólo el eje vertical) de estos clips; los bailes quedan como vienen.
const YAW_KEEP = {};   // (los clips de Mixamo ya miran al frente)
const tamed = new WeakMap();
function tameClips(clips) {
  if (tamed.has(clips)) return tamed.get(clips);
  const out = clips.map(c => {
    const keep = YAW_KEEP[c.name]; if (keep == null) return c;
    const cl = c.clone();
    for (const t of cl.tracks) {
      if (!/Hips\.quaternion$/.test(t.name)) continue;
      const v = t.values, q = new THREE.Quaternion(), f = new THREE.Vector3(), fix = new THREE.Quaternion();
      for (let i = 0; i < v.length; i += 4) {
        q.fromArray(v, i); f.set(0, 0, 1).applyQuaternion(q);
        const yaw = Math.atan2(f.x, f.z);
        fix.setFromAxisAngle(V(0, 1, 0), -yaw * (1 - keep)); q.premultiply(fix).toArray(v, i);
      }
    }
    return cl;
  });
  tamed.set(clips, out); return out;
}

export class KitAnim {
  constructor(obj, clips) {
    this.obj = obj;
    clips = tameClips(clips);
    this.hero = AnimKit.attach(obj, clips, { speeds: { walk: 1.4, run: 3.9 }, fade: 0.3 });
    const find = n => { let b = null; obj.traverse(o => { if (!b && o.isBone && o.name.replace(/^mixamorig:?/, '') === n) b = o; }); return b; };
    this.B = {};
    for (const n of ['Hips', 'Spine2', 'Neck', 'Head']) this.B[n] = find(n);
    obj.traverse(o => { if (!this.B.front && /headfront/i.test(o.name)) this.B.front = o; });
    for (const s of ['Left', 'Right']) for (const n of ['Arm', 'ForeArm', 'Hand', 'HandMiddle1']) this.B[s + n] = find(s + n);
    this.B.handR = this.B.RightHand; this.B.chest = this.B.Spine2; this.B.head = this.B.Head;
    this.mode = 'idle'; this.pose = null; this.look = 0; this.wave = 0; this.cheer = 0; this.sad = 0; this.aimPitch = 0; this.spray = 0;
    this.holding = false; this.won = true; this.nozzle = null; this.fidget = null;
    this.t = Math.random() * 10; this.nextFidget = 3 + Math.random() * 5; this.fidgetT = 0;
    this.w = { Left: 0, Right: 0 }; this.gq = new THREE.Quaternion();
  }

  update(dt, speed) {
    const H = this.hero; this.t += dt;
    this.wave = Math.max(0, this.wave - dt); this.cheer = Math.max(0, this.cheer - dt); this.sad = Math.max(0, this.sad - dt);
    let ikPose = null, clip = null; this.handBusy = false;
    if (this.pose) {
      clip = (this.won ? POSE_CLIP_WIN : POSE_CLIP_LOSE)[this.pose];
      this.handBusy = BUSY_CLIPS.has(clip);
      ikPose = clip || NO_IK_POSES ? null : (!this.won && POSE_LOSE_IK[this.pose]) || this.pose;
    }
    if (clip && H.has(clip)) H.play(clip); else H.move(speed);
    // gestos al azar en el lobby (clips reales)
    // en el lobby alterna Idle con Breathing_Idle (las dos con los brazos a los lados)
    if (this.mode === 'idle' && !this.pose && speed < 0.1 && this.wave <= 0) {
      if (this.fidget) {
        if ((this.fidgetT -= dt) <= 0) { H.stopAction(); this.fidget = null; this.nextFidget = 6 + Math.random() * 8; }
      } else if ((this.nextFidget -= dt) <= 0) {
        this.fidget = 'Breathing_Idle';
        if (H.has(this.fidget)) { H.action(this.fidget); this.fidgetT = 5 + Math.random() * 4; } else this.fidget = null;
      }
    } else if (this.fidget) { H.stopAction(); this.fidget = null; }
    H.update(dt);
    this.obj.updateMatrixWorld(true); this.obj.getWorldQuaternion(this.gq);

    // objetivos IK por brazo
    const tg = { Left: null, Right: null };
    if (ikPose && IK_POSES[ikPose]) Object.assign(tg, IK_POSES[ikPose]);
    else if (!this.pose && this.mode === 'hose' && this.nozzle && speed < 0.4) {
      const n = this.nozzle; n.updateMatrixWorld(true);
      const toBody = v => this.obj.worldToLocal(v.applyMatrix4(n.matrixWorld)).toArray();
      tg.Right = { wrist: toBody(V(0, -0.02, 0.1)), pole: [-0.6, -1, 0] };
      tg.Left = { wrist: toBody(V(0, -0.02, -0.2)), pole: [0.6, -1, 0] };
    }
    if (false && !this.pose && this.wave > 0) tg.Left = { wrist: [0.36 + Math.sin(this.t * 11) * 0.06, 1.56, 0.11], hand: [0.15, 1, 0.1], pole: [1, -1, 0] };
    if (!this.pose && this.cheer > 0) tg.Left = { wrist: [0.22, 1.9 - Math.max(0, Math.sin(this.t * 9)) * 0.09, 0.12], hand: [0, 1, 0.1], pole: [1, -0.4, -0.2] };
    for (const s of ['Left', 'Right']) {
      const want = tg[s] ? 1 : 0;
      this.w[s] += (want - this.w[s]) * Math.min(1, dt * 6);
      if (tg[s]) this.lastTg = this.lastTg || {}, this.lastTg[s] = tg[s];
      const use = tg[s] || (this.lastTg && this.lastTg[s]);
      if (this.w[s] > 0.003 && use) this.ik(s, use, this.w[s]);
    }
    // cabeza: mirar a los lados (suma al clip, con límite) y agachar la cabeza al perder a alguien
    // el clip mueve la cabeza: se mide hacia dónde mira y se lleva a donde queremos (al frente en el podio, o this.look)
    let clipYaw = 0;
    if (this.B.front && this.B.Head) {
      const hp = wp(this.B.Head), fp = wp(this.B.front, _a); const d = this.obj.worldToLocal(fp).sub(this.obj.worldToLocal(hp));
      clipYaw = Math.atan2(d.x, d.z);
    }
    const wantYaw = this.pose ? 0 : Math.max(-0.5, Math.min(0.5, this.look));
    const dancing = this.pose && (this.won ? POSE_CLIP_WIN : POSE_CLIP_LOSE)[this.pose];
    const yaw = dancing ? 0 : (wantYaw - clipYaw) * (this.pose ? 0.9 : 0.6), pitch = this.sad > 0 ? 0.4 * Math.min(1, this.sad) : 0;
    if (Math.abs(yaw) > 0.001 || pitch > 0) for (const [b, k] of [[this.B.Neck, 0.55], [this.B.Head, 0.45]]) {
      if (!b) continue;
      const side = V(1, 0, 0).applyQuaternion(this.gq);
      const q = new THREE.Quaternion().setFromAxisAngle(side, pitch * k).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw * k));
      this.rotateWorld(b, q);
    }
  }

  // gira un hueso en el espacio del mundo (q se aplica antes de su rotación actual)
  rotateWorld(bone, q) {
    const pq = new THREE.Quaternion(); bone.parent.getWorldQuaternion(pq);
    const bq = new THREE.Quaternion(); bone.getWorldQuaternion(bq);
    bone.quaternion.copy(pq.invert().multiply(q.clone().multiply(bq)));
    bone.updateMatrixWorld(true);
  }
  pointBone(bone, from, to) { this.rotateWorld(bone, _q2.setFromUnitVectors(from.clone().normalize(), to.clone().normalize()).clone()); }

  // IK de dos huesos hacia un punto del cuerpo, mezclado con el clip según w
  ik(s, tgt, w) {
    const U = this.B[s + 'Arm'], F = this.B[s + 'ForeArm'], Hd = this.B[s + 'Hand'], M = this.B[s + 'HandMiddle1'];
    if (!U || !F || !Hd) return;
    const keep = [U, F, Hd].map(b => b.quaternion.clone());
    const S = wp(U), E0 = wp(F), W0 = wp(Hd);
    const a = S.distanceTo(E0), b = E0.distanceTo(W0), HL = M ? wp(M).distanceTo(W0) * 2.1 : b * 0.7;
    const g = this.gq, p = tgt.tip || tgt.wrist;
    const goal = this.obj.localToWorld(V(p[0], p[1], p[2]));
    const pole = V(...tgt.pole).normalize().applyQuaternion(g);
    const hd = tgt.hand ? V(...tgt.hand).normalize().applyQuaternion(g) : null;
    let T = hd && tgt.tip ? goal.clone().addScaledVector(hd, -HL) : goal.clone(), E = null;
    for (let it = 0; it < (tgt.tip && !hd ? 4 : 1); it++) {
      const d = Math.min(T.distanceTo(S), a + b - 0.002), dir = T.clone().sub(S).normalize();
      const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))), sinA = Math.sqrt(1 - cosA * cosA);
      const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
      E = S.clone().addScaledVector(dir, a * cosA).addScaledVector(perp, a * sinA);
      if (tgt.tip && !hd) { const fd = T.clone().sub(E).normalize(); T = goal.clone().addScaledVector(fd, -HL); }
    }
    this.pointBone(U, E0.clone().sub(S), E.clone().sub(S));
    const E1 = wp(F), W1 = wp(Hd);
    this.pointBone(F, W1.clone().sub(E1), T.clone().sub(E1));
    if (hd && M) { const W2 = wp(Hd), M2 = wp(M); this.pointBone(Hd, M2.sub(W2), hd); }
    if (w < 0.999) [U, F, Hd].forEach((bn, i) => { bn.quaternion.copy(keep[i].slerp(bn.quaternion, w)); bn.updateMatrixWorld(true); });
  }
}
