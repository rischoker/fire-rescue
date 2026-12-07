// Rig procedural del bombero: el modelo llegó sin esqueleto, así que se lo armamos por código.
// 1) creamos huesos en las articulaciones medidas del modelo (pose A, 1.86 m, mirando a +z)
// 2) asignamos a cada vértice su hueso (pesos suaves según la región del cuerpo)
// 3) animamos por código: respirar, caminar, saludar, sostener la manguera (IK de dos huesos) y celebrar.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// articulaciones en espacio del modelo (pose de reposo)
const J = {
  hips: V(0, 0.95, -0.02), spine: V(0, 1.15, -0.03), chest: V(0, 1.35, -0.04), neck: V(0, 1.55, -0.04), head: V(0, 1.64, -0.03),
  upperArm: s => V(0.19 * s, 1.46, -0.04), foreArm: s => V(0.41 * s, 1.24, -0.04), hand: s => V(0.61 * s, 1.04, -0.04), handTip: s => V(0.72 * s, 0.93, -0.04),
  thigh: s => V(0.1 * s, 0.92, -0.02), shin: s => V(0.11 * s, 0.5, -0.02), foot: s => V(0.12 * s, 0.1, -0.04), toe: s => V(0.12 * s, 0.03, 0.14),
};
const ARM_DIR = V(0.52, -0.5, 0).normalize();   // dirección del brazo derecho en reposo

function buildBones() {
  const B = {}, mk = (name, pos, parent) => { const b = new THREE.Bone(); b.name = name; const pp = parent ? parent.userData.rest : V(0, 0, 0); b.position.copy(pos).sub(pp); b.userData.rest = pos.clone(); if (parent) parent.add(b); B[name] = b; return b; };
  const root = mk('root', V(0, 0, 0));
  mk('hips', J.hips, root); mk('spine', J.spine, B.hips); mk('chest', J.chest, B.spine); mk('neck', J.neck, B.chest); mk('head', J.head, B.neck);
  for (const [s, k] of [[1, 'R'], [-1, 'L']]) {
    mk('upperArm' + k, J.upperArm(s), B.chest); mk('foreArm' + k, J.foreArm(s), B['upperArm' + k]); mk('hand' + k, J.hand(s), B['foreArm' + k]);
    mk('thigh' + k, J.thigh(s), B.hips); mk('shin' + k, J.shin(s), B['thigh' + k]); mk('foot' + k, J.foot(s), B['shin' + k]);
    // huesos de apoyo: giran la mitad que el brazo / la pierna y reparten el estiramiento de la tela
    mk('shoulderHelp' + k, J.upperArm(s), B.chest); mk('hipHelp' + k, J.thigh(s), B.hips);
  }
  return { root, B };
}
const ORDER = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'foreArmR', 'handR', 'thighR', 'shinR', 'footR', 'upperArmL', 'foreArmL', 'handL', 'thighL', 'shinL', 'footL', 'shoulderHelpR', 'hipHelpR', 'shoulderHelpL', 'hipHelpL'];

// pesos por vértice: hasta 4 huesos
function weightsFor(p, part) {
  const w = {}; const add = (n, v) => { if (v > 0.001) w[n] = (w[n] || 0) + v; };
  // casco y ojos: rígidos con la cabeza (así la cara no se deforma al girar)
  if (part === 9 || part === 1 || part === 10) return [[ORDER.indexOf('head'), 1]];
  // cara y cuello: cabeza arriba del mentón, el cuello reparte el giro, la base del cuello con el pecho
  if (part === 11) {
    const he = sstep(1.53, 1.585, p.y), ne = sstep(1.42, 1.5, p.y);
    add('head', he); add('neck', (1 - he) * ne); add('chest', (1 - he) * (1 - ne));
    const top = Object.entries(w); const sum = top.reduce((a, b) => a + b[1], 0);
    return top.map(([n, v]) => [ORDER.indexOf(n), v / sum]);
  }
  const torsoOnly = part === 5 || part === 2 || part === 4 || part === 6;   // chaqueta y equipo: el cuello de la chaqueta no gira con la cabeza
  const s = p.x >= 0 ? 1 : -1, k = s > 0 ? 'R' : 'L', sx = p.x * s;
  // brazo: cerca de la línea hombro–mano de la pose A
  const lineY = 1.46 - (sx - 0.19) * 0.96;
  const dAxis = Math.hypot((p.y - lineY) * 0.72, p.z + 0.04);          // distancia al eje del brazo
  const underArm = p.y < lineY && Math.abs(p.z + 0.04) < 0.11;          // axila: transición más suave
  // bajo la axila (y < 1.3) el costado de la chaqueta está en x ≈ 0.20 y la manga empieza en x ≈ 0.22: corte limpio;
  // arriba (hombro) la transición es más gradual
  const up = sstep(1.27, 1.4, p.y), lo = 0.208 + (0.17 - 0.208) * up, hi = 0.245 + (0.29 - 0.245) * up;
  let arm = sstep(lo, hi, sx) * (1 - (underArm ? sstep(0.09, 0.24, dAxis) : sstep(0.1, 0.16, dAxis)));
  if (p.y < 1.15 && sx < 0.33) arm = 0;                 // costado de la chaqueta, no brazo
  if (part === 2 || part === 4 || part === 6 || part === 8) arm = 0;   // equipo (tirantes y mangueras del tanque): va con el torso, nunca se estira con el brazo
  let body = 1 - arm;
  if (arm > 0) {
    const t = (p.x * s - 0.19) * ARM_DIR.x + (p.y - 1.46) * ARM_DIR.y;   // distancia a lo largo del brazo
    const fo = sstep(0.25, 0.33, t), ha = sstep(0.52, 0.58, t);
    const helpF = (1 - sstep(0.2, 0.31, sx)) * 0.6;                   // cerca del hombro, parte va al apoyo
    add('upperArm' + k, arm * (1 - fo) * (1 - helpF)); add('shoulderHelp' + k, arm * (1 - fo) * helpF);
    add('foreArm' + k, arm * fo * (1 - ha)); add('hand' + k, arm * ha);
  }
  if (body > 0) {
    if (p.y < 0.95) {
      // piernas (la chaqueta larga sigue sobre todo a la cadera)
      const coat = sstep(0.62, 0.95, p.y);
      const legW = body * (1 - coat * 0.75);
      const coatW = body - legW, cr = Math.min(1, Math.max(0, 0.5 + (p.x - 0.005) / 0.12));   // centro: mezcla suave entre lados
      add('hips', coatW * 0.45); add('hipHelpR', coatW * 0.55 * cr); add('hipHelpL', coatW * 0.55 * (1 - cr));   // el faldón acompaña a la pierna a medias
      // entrepierna (arriba): reparto suave entre piernas; más abajo, cada vértice a su pierna
      const cx = p.x - 0.005, crotch = sstep(0.66, 0.78, p.y);
      const fr = crotch > 0 ? 0.5 + (0.5 - 0.5 * crotch) * Math.sign(cx) + 0.5 * crotch * Math.max(-1, Math.min(1, cx / 0.04)) : (cx >= 0 ? 1 : 0);
      const legs = [['R', fr], ['L', 1 - fr]].filter(l => l[1] > 0.001);
      for (const [kk, f] of legs) {
        const sh = 1 - sstep(0.44, 0.6, p.y), fo = 1 - sstep(0.08, 0.17, p.y);
        add('thigh' + kk, legW * f * (1 - sh)); add('shin' + kk, legW * f * sh * (1 - fo)); add('foot' + kk, legW * f * fo);
      }
    } else {
      const sp = sstep(1.0, 1.15, p.y), ch = sstep(1.22, 1.38, p.y), ne = torsoOnly ? 0 : sstep(1.5, 1.58, p.y), he = torsoOnly ? 0 : sstep(1.6, 1.68, p.y);
      add('hips', body * (1 - sp)); add('spine', body * sp * (1 - ch)); add('chest', body * ch * (1 - ne)); add('neck', body * ne * (1 - he)); add('head', body * he);
    }
  }
  const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((a, b) => a + b[1], 0) || 1;
  return top.map(([n, v]) => [ORDER.indexOf(n), v / sum]);
}

export function makeRiggedTemplate(scene) {
  const { root, B } = buildBones();
  const group = new THREE.Group(); group.add(root); root.updateMatrixWorld(true);
  const bones = ORDER.map(n => B[n]);
  const skeleton = new THREE.Skeleton(bones);
  const p = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  let part = 0;
  scene.traverse(o => {
    if (!o.isMesh) return;
    const partIdx = part++;
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    const pos = g.attributes.position, n = pos.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { p.fromBufferAttribute(pos, i); weightsFor(p, partIdx).forEach(([b, v], j) => { si[i * 4 + j] = b; sw[i * 4 + j] = v; }); }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const m = new THREE.SkinnedMesh(g, o.material); m.frustumCulled = false; m.userData.part = partIdx;
    group.add(m); m.bind(skeleton);
  });
  return group;
}

// ---------------------------------------------------------------- animador
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _e = new THREE.Euler();
function boneDir(bone, restDir, worldDir, groupQ) {
  // gira el hueso para que su segmento (restDir en reposo) apunte a worldDir
  const restW = _v.copy(restDir).applyQuaternion(groupQ).normalize();
  const W = _q.setFromUnitVectors(restW, _v2.copy(worldDir).normalize()).multiply(groupQ);
  bone.parent.getWorldQuaternion(_q2); bone.quaternion.copy(_q2.invert().multiply(W)); bone.updateMatrixWorld(true);
}
function euler(bone, x, y, z) { bone.quaternion.setFromEuler(_e.set(x, y, z, 'YXZ')); }

// poses de la pantalla final (direcciones en el espacio del cuerpo; x se refleja para el brazo izquierdo)
// [brazo, antebrazo, (opcional) frecuencia de un pequeño movimiento]
// ---------------------------------------------------------------- poses por IK
// Cada mano va a un punto exacto del cuerpo (espacio del bombero: +x = su lado derecho, +z = al frente, metros).
// tip = la punta de los dedos toca ese punto (saludo, cintura, brazos cruzados); wrist = la muñeca va ahí (herramienta en alto).
// pole = hacia dónde apunta el codo.
const HIPS_R = { tip: [0.175, 1.0, 0.06], pole: [1, 0.15, -0.8] }, HIPS_L = { tip: [-0.175, 1.0, 0.06], pole: [-1, 0.15, -0.8] };
const POSES = {
  hero: { R: { wrist: [0.3, 1.56, 0.24], pole: [1, -1, -0.3] }, L: HIPS_L },                                  // MVP: herramienta en alto, mano en la cintura
  salute: { L: { tip: [-0.06, 1.74, 0.14], hand: [0.62, 0.6, 0.5], pole: [-1, -0.25, 0.35] }, R: null },                          // saludo (mano derecha del bombero = huesos L): dedos al ala del casco
  crossed: { R: { wrist: [-0.11, 1.36, 0.2], hand: [-0.85, 0.05, -0.55], pole: [1, -0.9, 0.5] }, L: { wrist: [0.11, 1.26, 0.25], hand: [0.85, 0.05, -0.6], pole: [-1, -0.9, 0.5] } },   // brazos cruzados (antebrazos delante del pecho)
  hips: { R: HIPS_R, L: HIPS_L },                                                                              // manos en la cintura
  victory: { R: { wrist: [0.42, 2.02, 0.1], pole: [1, -0.3, -0.3] }, L: { wrist: [-0.42, 2.02, 0.1], pole: [-1, -0.3, -0.3] }, pump: true },   // brazos arriba en V
  cheer: { R: { wrist: [0.26, 2.08, 0.12], pole: [1, -0.4, -0.2] }, L: HIPS_L, pump: true },                // brazo en alto, la otra mano en la cintura
  point: { R: { wrist: [0.15, 1.42, 0.56], pole: [1, -1, 0] }, L: HIPS_L },                                   // señala a la cámara
};
// gestos del lobby (head = [inclinación, giro])
const FIDGETS = {
  radio: { L: { tip: [-0.11, 1.44, 0.15], pole: [-0.8, -1, 0.2] }, head: [0.25, -0.35] },     // habla por el radio del hombro
  helmet: { R: { tip: [0.15, 1.77, 0.1], hand: [-0.15, 0.35, 1], pole: [1, -0.3, -0.3] }, head: [-0.05, 0.1] },   // se acomoda el casco por el ala
  tool: { R: { wrist: [0.16, 1.08, 0.36], pole: [1, -1, -0.4] }, head: [0.35, 0.1] },        // revisa su herramienta
  belt: { R: { tip: [0.1, 1.03, 0.135], pole: [1, 0, -0.6] }, L: { tip: [-0.1, 1.03, 0.135], pole: [-1, 0, -0.6] } },   // pulgares en el cinturón
  look: { head: [-0.03, 0.55] }, lookL: { head: [-0.03, -0.55] }, nod: { head: [0.3, 0] },
};
const FIDGET_KEYS = Object.keys(FIDGETS);
const mirror = t => { const o = { pole: [-t.pole[0], t.pole[1], t.pole[2]] }, p = t.tip || t.wrist; o[t.tip ? 'tip' : 'wrist'] = [-p[0], p[1], p[2]]; if (t.hand) o.hand = [-t.hand[0], t.hand[1], t.hand[2]]; return o; };
const HAND_LEN = 0.15;   // muñeca → punta de los dedos

export class FirefighterAnim {
  constructor(obj) {
    this.obj = obj; this.B = {}; obj.traverse(o => { if (o.isBone) this.B[o.name] = o; });
    this.phase = Math.random() * 6; this.walk = 0; this.t = Math.random() * 10;
    this.wave = 0; this.cheer = 0; this.sad = 0; this.mode = 'idle'; this.aimPitch = 0; this.spray = 0; this.look = 0;
    this.rest = {}; for (const k of ['R', 'L']) { const s = k === 'R' ? 1 : -1; this.rest['ua' + k] = J.foreArm(s).sub(J.upperArm(s)); this.rest['fa' + k] = J.hand(s).sub(J.foreArm(s)); this.rest['ha' + k] = J.handTip(s).sub(J.hand(s)); }
    this.gq = new THREE.Quaternion();
    // boquilla de la manguera (sigue al pecho, la sostienen las manos por IK)
    this.nozzle = null;
    this.pose = null; this.fidget = null; this.fidgetT = 0; this.nextFidget = 2 + Math.random() * 5; this.bounce = 0; this.lastPose = null;      // pose de la pantalla final: 'hips' | 'salute' | 'cheer' | 'victory' | 'crossed' | 'point'
    this.bones = Object.values(this.B); this.prev = this.bones.map(b => b.quaternion.clone()); this.prevHipY = J.hips.y;
  }
  // speed: m/s del desplazamiento actual (para mezclar la caminata)
  update(dt, speed) {
    const B = this.B; this.t += dt;
    this.bones.forEach((b, i) => this.prev[i].copy(b.quaternion));
    this.walk += ((speed > 0.15 ? 1 : 0) - this.walk) * Math.min(1, dt * 6);
    this.phase += dt * speed * (3.7 - Math.min(1, Math.max(0, (speed - 1.8) / 1.2)) * 1.3);   // zancadas largas; al trotar, más largas
    const w = this.walk, ph = this.phase, br = Math.sin(this.t * 1.6) * 0.02;
    this.wave = Math.max(0, this.wave - dt); this.cheer = Math.max(0, this.cheer - dt); this.sad = Math.max(0, this.sad - dt);
    // gestos al azar cuando está quieto en el lobby
    if (this.mode === 'idle' && !this.pose && speed < 0.1 && this.wave <= 0) {
      if (this.fidget) { this.fidgetT -= dt; if (this.fidgetT <= 0) { this.fidget = null; this.nextFidget = 2.5 + Math.random() * 5; } }
      else if ((this.nextFidget -= dt) <= 0) { this.fidget = FIDGET_KEYS[Math.random() * FIDGET_KEYS.length | 0]; this.fidgetT = 1.4 + Math.random() * 1.2; }
    } else this.fidget = null;
    if (this.pose !== this.lastPose) { if (this.pose) this.bounce = 1; this.lastPose = this.pose; }
    this.bounce = Math.max(0, this.bounce - dt * 2.2);
    const run = Math.min(1, Math.max(0, (speed - 1.8) / 1.2));   // 0 = caminar, 1 = trotar
    // torso
    B.hips.position.y = (J.hips.y) + Math.abs(Math.sin(ph)) * (0.04 + run * 0.05) * w - (0.025 + run * 0.05) * w + Math.sin(this.t * 0.7) * 0.004
      - Math.sin(this.bounce * Math.PI) * 0.07;   // pequeño rebote al tomar la pose final
    euler(B.hips, 0, Math.sin(ph) * 0.04 * w, Math.sin(this.t * 0.5) * 0.015 * (1 - w));
    const hoseLean = this.mode === 'hose' ? (this.spray > 0 ? -0.12 : 0.04) : 0;
    euler(B.spine, (0.07 + run * 0.14) * w + br * 0.5 + hoseLean * 0.5, -Math.sin(ph) * 0.05 * w, 0);
    euler(B.chest, br + hoseLean * 0.5 + (this.sad > 0 ? 0.15 : 0) + (this.pose ? -0.06 : 0) - 0.03 * (1 - w), -Math.sin(ph) * 0.09 * w, 0);   // pecho afuera, hombros que giran
    const fh = this.fidget && FIDGETS[this.fidget].head ? FIDGETS[this.fidget].head : [0, 0];
    const yaw = Math.max(-0.6, Math.min(0.6, this.look * 0.6 + fh[1])) + Math.sin(ph) * 0.06 * w;   // la cabeza compensa el giro de hombros
    euler(B.neck, (this.sad > 0 ? 0.45 * Math.min(1, this.sad) : 0) + fh[0] * 0.4, yaw * 0.55, 0);
    euler(B.head, (this.cheer > 0 ? -0.2 : this.mode === 'hose' ? -this.aimPitch * 0.5 : 0) + fh[0] * 0.6 - (this.pose ? 0.08 : 0), yaw * 0.45, 0);
    // piernas: ciclo de caminata, con equilibrio en reposo
    for (const [k, s] of [['R', 1], ['L', -1]]) {
      const p2 = ph + (k === 'L' ? Math.PI : 0), sw = Math.sin(p2);
      const stance = this.mode === 'hose' ? (k === 'R' ? 0.18 : -0.22) : 0;   // pie adelante/atrás al sostener la manguera
      euler(B['thigh' + k], -sw * (0.48 + run * 0.25) * w - stance * (1 - w) - run * 0.15 * w, 0.07 * s, (0.05 * w + 0.04 * (1 - w)) * s);   // paso más abierto, punta del pie hacia afuera
      euler(B['shin' + k], Math.max(0, Math.cos(p2)) * (0.62 + run * 0.85) * w + (this.mode === 'hose' ? 0.12 : 0) * (1 - w) + Math.sin(this.bounce * Math.PI) * 0.25, 0, 0);
      euler(B['foot' + k], -Math.max(0, -Math.cos(p2)) * 0.35 * w, 0, 0);
    }
    this.obj.updateMatrixWorld(true);
    this.obj.getWorldQuaternion(this.gq);
    // brazos
    if (this.mode === 'hose' && this.nozzle && w < 0.5) this.armsHose();
    else this.armsFree(w, ph, run);
    // mezcla con el cuadro anterior: ninguna articulación salta, todo cambia con suavidad
    const k = 1 - Math.exp(-dt * (this.mode === 'hose' ? 16 : 9));
    this.bones.forEach((b, i) => { if (b.name !== 'root') b.quaternion.copy(this.prev[i].slerp(b.quaternion, k)); });
    B.hips.position.y = this.prevHipY = this.prevHipY + (B.hips.position.y - this.prevHipY) * Math.min(1, dt * 14);
    for (const k of ['R', 'L']) {
      B['shoulderHelp' + k].quaternion.identity().slerp(B['upperArm' + k].quaternion, 0.5);
      B['hipHelp' + k].quaternion.identity().slerp(B['thigh' + k].quaternion, 0.5);
    }
    this.obj.updateMatrixWorld(true);
  }
  armsFree(w, ph, run = 0) {
    const B = this.B, g = this.gq;
    const P = this.pose && POSES[this.pose], F = this.fidget && FIDGETS[this.fidget];
    const pump = P && P.pump ? Math.max(0, Math.sin(this.t * 5)) * 0.11 : 0;
    for (const [k, s] of [['R', 1], ['L', -1]]) {
      // objetivo IK (pose final > saludo de llegada > gesto del lobby > celebración)
      let tgt = P ? P[k] : null;
      if (!P && k === 'R' && this.wave > 0) tgt = { wrist: [0.4 + Math.sin(this.t * 11) * 0.07, 1.7, 0.12], pole: [1, -1, 0] };
      else if (!P && F) {
        // con la herramienta en la mano derecha, los gestos de esa mano los hace la izquierda
        let FR = F.R, FL = F.L;
        if (this.holding && this.fidget !== 'tool') { if (!FL && FR) FL = mirror(FR); FR = null; }
        if (!this.holding && this.fidget === 'tool') FR = null;
        tgt = k === 'R' ? FR : FL;
      }
      if (k === 'L' && this.cheer > 0) tgt = { wrist: [-0.22, 1.7 - Math.max(0, Math.sin(this.t * 9)) * 0.1, 0.26], pole: [-1, -1, 0] };
      if (tgt) { this.ik(k, tgt, pump); continue; }
      // brazos sueltos: balanceo recto desde el hombro, algo separados del cuerpo, codo apenas doblado
      const sw = Math.sin(ph + (k === 'R' ? Math.PI : 0)) * (0.42 + run * 0.3) * w;
      const up = V(0.2 * s, -1, 0.04 + sw).normalize();
      const fore = V(0.07 * s, -1 + run * 1.0 * w, 0.3 + sw * 1.1 + run * 0.75 * w).normalize();
      boneDir(B['upperArm' + k], this.rest['ua' + k], up.applyQuaternion(g), g);
      boneDir(B['foreArm' + k], this.rest['fa' + k], fore.applyQuaternion(g), g);
      B['hand' + k].quaternion.identity();
    }
  }
  // IK de dos huesos hacia un punto del cuerpo (ver POSES)
  ik(k, tgt, pump = 0) {
    const B = this.B, g = this.gq, a = this.rest['ua' + k].length(), b = this.rest['fa' + k].length();
    const S = new THREE.Vector3(); B['upperArm' + k].getWorldPosition(S);
    const p = tgt.tip || tgt.wrist, pole = V(...tgt.pole).normalize().applyQuaternion(g);
    const goal = this.obj.localToWorld(V(p[0], p[1] - pump, p[2]));
    const hd = tgt.hand ? V(...tgt.hand).normalize().applyQuaternion(g) : null;   // dirección explícita de la mano (muñeca → dedos)
    let T = hd && tgt.tip ? goal.clone().addScaledVector(hd, -HAND_LEN) : goal.clone(), E = null;
    for (let it = 0; it < (tgt.tip && !hd ? 4 : 1); it++) {          // con "tip": la punta de los dedos llega al punto
      const d = Math.min(T.distanceTo(S), a + b - 0.002), dir = T.clone().sub(S).normalize();
      const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))), sinA = Math.sqrt(1 - cosA * cosA);
      const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
      E = S.clone().addScaledVector(dir, a * cosA).addScaledVector(perp, a * sinA);
      if (tgt.tip && !hd) { const fd = T.clone().sub(E).normalize(); T = goal.clone().addScaledVector(fd, -HAND_LEN); }
    }
    boneDir(B['upperArm' + k], this.rest['ua' + k], E.clone().sub(S), g);
    boneDir(B['foreArm' + k], this.rest['fa' + k], T.clone().sub(E), g);
    if (hd) boneDir(B['hand' + k], this.rest['ha' + k], hd, g); else B['hand' + k].quaternion.identity();
  }
  armsHose() {
    // IK: la mano derecha atrás en la manguera, la izquierda adelante en la boquilla
    const n = this.nozzle; n.updateMatrixWorld(true);
    if (this.cheer > 0) { this.armsFree(0, 0); return; }
    const toBody = v => this.obj.worldToLocal(v.applyMatrix4(n.matrixWorld)).toArray();
    this.ik('L', { wrist: toBody(V(0, 0, 0.1)), pole: [-0.6, -1, 0] });
    this.ik('R', { wrist: toBody(V(0, 0, -0.22)), pole: [0.6, -1, 0] });
  }
}

export function cloneRigged(template) { return SkeletonUtils.clone(template); }
