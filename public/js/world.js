// Fire Rescue — mundo 3D realista: calle de Nueva York de noche, edificio en llamas,
// fuego, humo, chispas, agua, residentes atrapados, bomberos y escalera.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { makeRiggedTemplate, FirefighterAnim, cloneRigged } from './rig.js';
import { KitAnim, KIT_BUSY } from './kitanim.js';
import { noiseTexture, Flames, Rooms, Frames, Glows, Jet, Survivors, peopleAtlas, armTexture, skyline, wetGlow, fireLineTape } from './fx.js';

const ROOT = window.ROOT || '';
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- texturas procedurales
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}
function brickTextures() {
  // ladrillo neoyorquino: hiladas de 7.5 cm, juntas de mortero, variación de color y hollín
  const W = 512, H = 512, bw = 64, bh = 21;
  const color = canvasTex(W, H, (g) => {
    g.fillStyle = '#5b544c'; g.fillRect(0, 0, W, H);
    for (let r = 0; r * bh < H; r++) {
      const off = (r % 2) * bw / 2;
      for (let x = -bw; x < W + bw; x += bw) {
        const k = rnd(0.75, 1.1), tone = Math.random();
        const R = (tone < 0.15 ? 95 : tone < 0.3 ? 140 : 118) * k, G = (tone < 0.15 ? 45 : 58) * k, B = (tone < 0.15 ? 35 : 42) * k;
        g.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
        g.fillRect(x + off + 2, r * bh + 2, bw - 4, bh - 4);
        for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(0,0,0,${rnd(0, .12)})`; g.fillRect(x + off + rnd(2, bw - 6), r * bh + rnd(2, bh - 5), rnd(2, 8), rnd(1, 3)); }
      }
    }
  }, true);
  color.colorSpace = THREE.SRGBColorSpace;
  const bump = canvasTex(W, H, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (let r = 0; r * bh < H; r++) { const off = (r % 2) * bw / 2; for (let x = -bw; x < W + bw; x += bw) { g.fillStyle = `rgb(${rnd(170, 230) | 0},0,0)`; g.fillRect(x + off + 2, r * bh + 2, bw - 4, bh - 4); } }
  }, true);
  return { color, bump };
}
function asphaltTextures() {
  const S = 512;
  const color = canvasTex(S, S, (g) => {
    g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { const v = rnd(15, 55) | 0; g.fillStyle = `rgba(${v},${v},${v + 2},.6)`; g.fillRect(rnd(0, S), rnd(0, S), rnd(1, 3), rnd(1, 3)); }
  }, true);
  color.colorSpace = THREE.SRGBColorSpace;
  // charcos: zonas lisas (rugosidad baja = reflejos del fuego y las sirenas)
  const rough = canvasTex(S, S, (g) => {
    g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const x = rnd(0, S), y = rnd(0, S), r = rnd(20, 90);
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(20,20,20,.95)'); gr.addColorStop(1, 'rgba(20,20,20,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.6, r, rnd(0, 3), 0, Math.PI * 2); g.fill();
    }
  }, true);
  return { color, rough };
}
function concreteTex() {
  const t = canvasTex(256, 256, (g) => {
    g.fillStyle = '#4a4845'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) { const v = rnd(55, 95) | 0; g.fillStyle = `rgba(${v},${v - 2},${v - 5},.35)`; g.fillRect(rnd(0, 256), rnd(0, 256), 2, 2); }
    g.strokeStyle = '#2a2826'; g.lineWidth = 3; g.strokeRect(0, 0, 256, 256);
  }, true);
  t.colorSpace = THREE.SRGBColorSpace; return t;
}
function smokeSprite(noise) {
  // volutas: ruido por octavas recortado por un círculo de borde irregular
  const S = 128, N = noise.image.data, NS = noise.image.width;
  const at = (x, y, c) => N[(((y % NS) + NS) % NS * NS + ((x % NS) + NS) % NS) * 4 + c] / 255;
  return canvasTex(S, S, (g) => {
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x / S - .5, dy = y / S - .5, n = at(x, y, 0), n2 = at(x * 2 + 40, y * 2 + 90, 1);
      const d = Math.sqrt(dx * dx + dy * dy) * 2 + (n - .5) * .55;
      const e = clamp((.82 - d) * 1.9, 0, 1), a = e * e * (3 - 2 * e) * clamp(.35 + n * .55 + (n2 - .5) * .5, 0, 1);
      const i = (y * S + x) * 4, v = 170 + 85 * clamp(.5 + (at(x, y - 5, 0) - n) * 3 + (n2 - .5) * .5, 0, 1);   // relieve suave: arriba más claro
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
  });
}
function glowSprite() {
  return canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
}
// partículas tipo billboard instanciadas (humo / vapor), ordenadas por distancia
class Billboards {
  constructor(max, tex, blending, scene) {
    this.max = max; this.count = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iSize', this.aSize); g.setAttribute('iRot', this.aRot); g.setAttribute('iCol', this.aCol);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex } },
      vertexShader: `attribute vec3 iPos; attribute float iSize,iRot; attribute vec4 iCol; varying vec2 vUv; varying vec4 vCol;
        void main(){ vUv=uv; vCol=iCol; vec4 mv=modelViewMatrix*vec4(iPos,1.); float c=cos(iRot),s=sin(iRot);
        vec2 p=mat2(c,-s,s,c)*position.xy*iSize; mv.xy+=p; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec4 vCol;
        void main(){ vec4 t=texture2D(map,vUv); float a=t.a*vCol.a; if(a<.004) discard; gl_FragColor=vec4(vCol.rgb*t.rgb, a); }`,
      transparent: true, depthWrite: false, blending,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.p = [];
  }
  spawn(o) { if (this.p.length < this.max) this.p.push(o); }
  update(dt, cam, fn) {
    const P = this.p;
    for (let i = P.length - 1; i >= 0; i--) { const o = P[i]; o.age += dt; if (o.age >= o.life) { P[i] = P[P.length - 1]; P.pop(); continue; } fn(o, dt); }
    if (this.sort) { const cp = cam.position; for (const o of P) o.d = (o.x - cp.x) ** 2 + (o.y - cp.y) ** 2 + (o.z - cp.z) ** 2; P.sort((a, b) => b.d - a.d); }
    const pa = this.aPos.array, sa = this.aSize.array, ra = this.aRot.array, ca = this.aCol.array;
    P.forEach((o, i) => { pa[i * 3] = o.x; pa[i * 3 + 1] = o.y; pa[i * 3 + 2] = o.z; sa[i] = o.size; ra[i] = o.rot; ca[i * 4] = o.r; ca[i * 4 + 1] = o.g; ca[i * 4 + 2] = o.b; ca[i * 4 + 3] = o.a; });
    this.mesh.geometry.instanceCount = P.length;
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aRot.needsUpdate = this.aCol.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- colores por unidad
// traje y casco según la unidad que eligió el estudiante (el gris del traje original se re-tiñe;
// las franjas reflectivas y la insignia se conservan)
export const LOOKS = {
  Engine: { suit: '#b48d55', helmet: '#a8161a' },   // traje café claro clásico, casco rojo
  Ladder: { suit: null, helmet: null },               // negro original
  Rescue: { suit: '#2b3955', helmet: '#d6b10f' },     // azul marino, casco amarillo
  Squad: { suit: '#7d7a52', helmet: '#1d58b4' },      // caqui, casco azul
  Hazmat: { suit: '#c29a22', helmet: '#e0660f' },     // dorado, casco naranja
  Medic: { suit: '#c9bc9c', helmet: '#e9e9e6' },      // arena, casco blanco
};
function tinted(base, hex) {
  const m = base.clone(); if (!hex) return m;
  const uT = { value: new THREE.Color(hex) };
  m.onBeforeCompile = sh => {
    sh.uniforms.uTint = uT;
    sh.fragmentShader = 'uniform vec3 uTint;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(.299,.587,.114));
        float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float sat = mx > .001 ? (mx - mn) / mx : 0.;
        float keep = max(smoothstep(.25, .45, sat) * smoothstep(.1, .25, l), smoothstep(.4, .6, l));   // franjas e insignias
        vec3 t = uTint * clamp(.3 + l * 3.2, 0., 1.7);
        diffuseColor.rgb = mix(c, t, 1. - keep); }`);
  };
  m.customProgramCacheKey = () => 'tint';
  return m;
}
// ---------------------------------------------------------------- rostro: tono de piel y vello facial al azar (fijo por jugador)
const SKINS = [[1, 1, 1], [0.9, 0.8, 0.68], [0.74, 0.6, 0.46], [0.58, 0.43, 0.31], [0.44, 0.31, 0.22], [0.3, 0.21, 0.15]];
const HAIRS = [[0.022, 0.018, 0.015], [0.05, 0.033, 0.022], [0.12, 0.075, 0.045], [0.26, 0.065, 0.018], [0.13, 0.125, 0.12]];   // negro, castaño oscuro, castaño, pelirrojo, canoso
// bigote, barbilla, barba completa, sombra de barba
const BEARDS = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0.7], [0, 0, 0, 1], [1, 0, 0, 0.35], [1, 1, 0, 0.2], [1, 1, 1, 0]];
function hashStr(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function faceLook(id) {
  const skin = SKINS[hashStr(id + '#s') % SKINS.length], beard = BEARDS[hashStr(id + '#b') % BEARDS.length];
  let hair = HAIRS[hashStr(id + '#h') % HAIRS.length];
  if (skin[0] < 0.6 && hair[0] > 0.1 && hair[1] < 0.2) hair = HAIRS[0];      // pelo rojizo sólo en pieles claras
  return { skin, beard, hair };
}
function faceMaterial(base, look) {
  const m = base.clone();
  const U = { uSkin: { value: new THREE.Color(...look.skin) }, uHair: { value: new THREE.Color(...look.hair) }, uBeard: { value: new THREE.Vector4(...look.beard) } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vRest;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    sh.fragmentShader = 'uniform vec3 uSkin, uHair; uniform vec4 uBeard; varying vec3 vRest;\nfloat fhash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 p = vRest; float ax = abs(p.x);
        diffuseColor.rgb *= uSkin;
        // (medidas del modelo en metros: mentón 1.56, labios 1.613-1.628, nariz 1.664, ojos 1.69)
        float lips = (1. - smoothstep(.021, .029, ax)) * smoothstep(1.609, 1.613, p.y) * (1. - smoothstep(1.627, 1.631, p.y)) * step(.03, p.z);
        float must = (1. - smoothstep(.03, .041, ax)) * smoothstep(1.627, 1.631, p.y) * (1. - smoothstep(1.645, 1.651, p.y)) * smoothstep(.035, .046, p.z);
        float chin = (1. - smoothstep(.022, .033, ax)) * smoothstep(1.54, 1.552, p.y) * (1. - smoothstep(1.606, 1.611, p.y)) * smoothstep(-.005, .015, p.z);
        float yl = 1.626 + max(0., ax - .034) * 1.05;   // línea de la mejilla: de la comisura a la patilla
        float jaw = (1. - smoothstep(yl - .004, yl + .004, p.y)) * smoothstep(1.515, 1.532, p.y) * smoothstep(-.05, -.03, p.z);
        float burn = smoothstep(.058, .066, ax) * (1. - smoothstep(1.688, 1.696, p.y)) * smoothstep(1.6, 1.61, p.y) * smoothstep(-.035, -.025, p.z) * (1. - smoothstep(.03, .04, p.z));
        float full = clamp(max(max(jaw, burn), max(must, chin)), 0., 1.);
        float m = max(max(uBeard.x * must, uBeard.y * max(chin, must * .0)), uBeard.z * full) * (1. - lips);
        float n = fhash(floor(p * 1600.)), n2 = fhash(floor(p * 260.));
        float hairA = m * (0.72 + 0.28 * n) * (0.85 + 0.15 * n2);
        float stub = uBeard.w * full * (1. - lips) * (0.22 + 0.3 * n);
        diffuseColor.rgb = mix(diffuseColor.rgb, uHair, clamp(max(hairA, stub), 0., 1.)); }`);
  };
  m.customProgramCacheKey = () => 'face';
  return m;
}
// ---------------------------------------------------------------- herramientas (modeladas por código)
// cada herramienta se arma a lo largo de +Y: la mano en y=0, el extremo lejano en +Y
const PM = {};
function propMats() {
  if (PM.steel) return PM;
  PM.steel = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, metalness: 1, roughness: 0.3 });
  PM.dark = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.8, roughness: 0.45 });
  PM.red = new THREE.MeshStandardMaterial({ color: 0xb0161a, metalness: 0.35, roughness: 0.35 });
  PM.yellow = new THREE.MeshStandardMaterial({ color: 0xd9a514, metalness: 0.1, roughness: 0.4 });
  PM.black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
  PM.white = new THREE.MeshStandardMaterial({ color: 0xa8a8a4, roughness: 0.5 });
  PM.orange = new THREE.MeshStandardMaterial({ color: 0xff5a0a, roughness: 0.55 });
  PM.reflect = new THREE.MeshStandardMaterial({ color: 0xb4b4ae, roughness: 0.2, emissive: 0x333330 });
  return PM;
}
function cyl(r1, r2, h, mat, seg = 12) { return new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat); }
function box(x, y, z, mat) { return new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat); }
function makeProp(kind) {
  const M = propMats(), g = new THREE.Group();
  if (kind === 'axe') {
    const h = cyl(0.017, 0.02, 0.9, M.yellow); h.position.y = 0.3; g.add(h);
    const grip = cyl(0.022, 0.022, 0.2, M.black); grip.position.y = -0.05; g.add(grip);
    const head = box(0.035, 0.11, 0.16, M.red); head.position.set(0, 0.74, 0.04); g.add(head);
    const blade = box(0.012, 0.16, 0.06, M.steel); blade.position.set(0, 0.74, 0.14); g.add(blade);
    const pick = cyl(0.002, 0.02, 0.13, M.red, 6); pick.rotation.x = Math.PI / 2; pick.position.set(0, 0.74, -0.09); g.add(pick);
  } else if (kind === 'halligan') {
    const bar = cyl(0.016, 0.016, 0.95, M.dark, 8); bar.position.y = 0.35; g.add(bar);
    for (const sx of [-0.018, 0.018]) { const f = box(0.012, 0.11, 0.035, M.dark); f.position.set(sx, -0.17, 0.012); f.rotation.x = 0.25; g.add(f); }
    const adze = box(0.03, 0.03, 0.17, M.dark); adze.position.set(0, 0.8, 0.02); g.add(adze);
    const pk = cyl(0.002, 0.016, 0.14, M.dark, 6); pk.rotation.z = Math.PI / 2; pk.position.set(0.075, 0.8, 0); g.add(pk);
  } else if (kind === 'extinguisher') {
    const body = cyl(0.075, 0.075, 0.42, M.red, 16); body.position.y = 0.3; g.add(body);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.red); dome.rotation.x = Math.PI; dome.position.y = 0.51; g.add(dome);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.red); top.position.y = 0.09; top.rotation.x = Math.PI; g.add(top);
    const valve = cyl(0.025, 0.03, 0.07, M.steel); valve.position.y = 0.035; g.add(valve);
    const lever = box(0.02, 0.012, 0.13, M.steel); lever.position.set(0, -0.01, 0.04); g.add(lever);
    const label = cyl(0.077, 0.077, 0.12, M.white, 16); label.position.y = 0.3; g.add(label);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.02, 0.04, 0.03), new THREE.Vector3(0.09, 0.2, 0.06), new THREE.Vector3(0.08, 0.42, 0.02)]), 12, 0.01, 6), M.black); g.add(hose);
  } else if (kind === 'pike') {
    const pole = cyl(0.016, 0.016, 1.7, M.yellow, 8); pole.position.y = 0.55; g.add(pole);
    const hook = cyl(0.008, 0.012, 0.16, M.steel, 6); hook.position.set(0, 1.45, 0); g.add(hook);
    const hk = cyl(0.004, 0.009, 0.1, M.steel, 6); hk.rotation.x = -0.9; hk.position.set(0, 1.38, 0.04); g.add(hk);
  } else if (kind === 'medbag') {
    const bag = box(0.14, 0.24, 0.34, M.red); bag.position.y = 0.17; g.add(bag);
    const crossV = box(0.142, 0.1, 0.03, M.white); crossV.position.y = 0.17; g.add(crossV);
    const crossH = box(0.142, 0.03, 0.1, M.white); crossH.position.y = 0.17; g.add(crossH);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 6, 12, Math.PI), M.black); handle.rotation.y = Math.PI / 2; handle.position.y = 0.04; handle.rotation.z = Math.PI; g.add(handle);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// cómo se agarra cada herramienta: dir = hacia dónde apunta su +Y en la mano (espacio de reposo, brazo en pose A);
// at = en qué punto del mango va el puño. Hacha y halligan: el mango cruza el puño con la cabeza adelante y abajo.
const ARM_DIR = new THREE.Vector3(0.52, -0.5, 0).normalize();
const GRIP = {
  axe: { dir: [-0.45, 0.75, 0.5], at: 0.5 },              // agarrada bajo la cabeza, el mango cuelga junto a la pierna
  halligan: { dir: [-0.5, 0.82, 0.28], at: 0.64 },
  pike: { dir: [-0.55, 0.8, 0.18], at: 0.62 },            // como un bastón, la punta arriba
  extinguisher: { dir: [0.56, -0.82, 0.08], at: 0.0 },    // cuelga de la manija
  medbag: { dir: [0.56, -0.82, 0.0], at: 0.0 },
};
// agarre en la mano de Mixamo (espacio del hueso de la mano; dedos hacia +Y, palma hacia +Z)
// world = hacia dónde apunta la herramienta en el espacio del bombero (se mantiene así aunque la mano se mueva, como algo que cuelga del puño)
const KIT_GRIP = {
  axe: { pos: [0, 0.075, 0.03], world: [0, 1, 0.3], at: 0.5 },          // agarrada bajo la cabeza, el mango junto a la pierna
  halligan: { pos: [0, 0.075, 0.03], world: [0, 1, 0.3], at: 0.64 },
  pike: { pos: [0, 0.075, 0.03], world: [0, 1, 0.06], at: 0.62 },       // como bastón
  extinguisher: { pos: [0, 0.07, 0.03], world: [0, -1, 0], at: 0.0 },   // cuelga de la manija
  medbag: { pos: [0, 0.07, 0.03], world: [0, -1, 0], at: 0.0 },
};
const _pq = new THREE.Quaternion(), _pd = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
// casco y cara del modelo de Meshy (textura "head"): el casco se tiñe por unidad; la cara recibe tono de piel y vello facial.
// Zonas en la textura (uv): casco u<0.5, v<0.36; cara u<0.645, v>0.37 (boca 0.33/0.765, mentón 0.86, orejas u 0.11 y 0.55)
function headMaterial(base, look, helmetHex) {
  const m = base.clone();
  const U = { uSkin: { value: new THREE.Color(...look.skin) }, uHair: { value: new THREE.Color(...look.hair) }, uBeard: { value: new THREE.Vector4(...look.beard) },
    uTint: { value: new THREE.Color(helmetHex || '#000') }, uHasTint: { value: helmetHex ? 1 : 0 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = 'uniform vec3 uSkin, uHair, uTint; uniform vec4 uBeard; uniform float uHasTint;\nfloat fhash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 uv = vMapUv; vec3 c = diffuseColor.rgb;
        float face = step(uv.x, .645) * step(.368, uv.y);
        float helmet = step(uv.x, .5) * step(uv.y, .36);
        if (uHasTint > .5 && helmet > .5) {
          float l = dot(c, vec3(.299,.587,.114)); float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float sat = mx > .001 ? (mx - mn) / mx : 0.;
          float keep = max(smoothstep(.25, .45, sat) * smoothstep(.1, .25, l), smoothstep(.4, .6, l));
          c = mix(c, uTint * clamp(.3 + l * 3.2, 0., 1.7), 1. - keep);
        }
        if (face > .5) {
          c *= uSkin;
          float du = abs(uv.x - .33), v = uv.y;
          float lips = (1. - smoothstep(.045, .058, du)) * smoothstep(.746, .752, v) * (1. - smoothstep(.776, .784, v));
          float must = (1. - smoothstep(.058, .072, du)) * smoothstep(.706, .716, v) * (1. - smoothstep(.746, .752, v));
          float chin = (1. - smoothstep(.045, .06, du)) * smoothstep(.778, .786, v) * (1. - smoothstep(.858, .872, v));
          float top = .745 - du * .5, bot = .878 - du * .42;
          float full = (1. - smoothstep(.2, .225, du)) * smoothstep(top - .008, top + .008, v) * (1. - smoothstep(bot - .01, bot + .01, v));
          float mm = max(max(uBeard.x * must, uBeard.y * chin), uBeard.z * max(full, max(must, chin))) * (1. - lips);
          float n = fhash(floor(uv * 900.)), n2 = fhash(floor(uv * 150.));
          float hairA = mm * (.72 + .28 * n) * (.85 + .15 * n2), stub = uBeard.w * full * (1. - lips) * (.25 + .3 * n);
          c = mix(c, uHair, clamp(max(hairA, stub), 0., 1.));
        }
        diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => 'kithead';
  return m;
}
const UNIT_PROP = { Engine: 'axe', Ladder: 'halligan', Rescue: 'extinguisher', Squad: 'pike', Hazmat: 'axe', Medic: 'medbag' };
// poses en las que la mano derecha está ocupada (la herramienta se oculta)
const BUSY_HAND = new Set(['point', 'crossed', 'hips', 'victory']);

// ---------------------------------------------------------------- mundo
export async function createWorld(canvas, { quality = 'high', onProgress } = {}) {
  const hi = quality === 'high';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !hi, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, hi ? 1.25 : 1));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = hi; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080b16);
  scene.fog = new THREE.FogExp2(0x14131a, 0.0095);
  const NOISE = noiseTexture(); skyline(scene);
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 400);

  // ambiente nocturno para reflejos (cielo azul oscuro + resplandor naranja del incendio)
  const pmrem = new THREE.PMREMGenerator(renderer);
  {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x0a0c14);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.6, 0.3) }));
    glow.position.set(-10, 6, 0); env.add(glow);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(.05, .07, .12) }));
    sky.position.set(0, 20, 0); env.add(sky);
    scene.environment = pmrem.fromScene(env, 0.04).texture;
    scene.environmentIntensity = 0.6;
  }

  // luces
  // (en calidad ligera hay 4 luces menos: cada luz cuesta en todos los pixeles de la pantalla)
  scene.add(new THREE.HemisphereLight(0x4a5878, 0x1a1210, 0.55));
  const moon = new THREE.DirectionalLight(0x9db2e0, 0.5); moon.position.set(30, 40, 20); scene.add(moon);
  const fireLight = new THREE.PointLight(0xff7a2a, 60, hi ? 22 : 40, 1.5); fireLight.position.set(5.5, 9, 0); scene.add(fireLight);
  // el resplandor que baja a la calle y hace las sombras de los bomberos (una sola pasada de sombra, no seis)
  const fireSpot = new THREE.SpotLight(0xff7a2a, 0, 46, 1.02, 0.6, 1.15); fireSpot.position.set(3.6, 11, 0); fireSpot.target.position.set(13, 0, 1);
  if (hi) { scene.add(fireSpot, fireSpot.target); fireSpot.castShadow = true; fireSpot.shadow.mapSize.set(1024, 1024); fireSpot.shadow.bias = -0.0015; fireSpot.shadow.normalBias = 0.03; fireSpot.shadow.camera.near = 2; fireSpot.shadow.camera.far = 40; renderer.shadowMap.autoUpdate = false; }
  const streetA = new THREE.PointLight(0xffc48a, 38, 20, 1.8); streetA.position.set(10.5, 6.2, 8); scene.add(streetA);
  const streetB = new THREE.PointLight(0xffb36b, 25, 18, 2); streetB.position.set(10.5, 6.2, -12); if (hi) scene.add(streetB);
  const sirenR = new THREE.PointLight(0xff1020, 0, 22, 1.8), sirenB = new THREE.PointLight(0x2050ff, 0, 22, 1.8);
  scene.add(sirenR); if (hi) scene.add(sirenB);

  // ---------- suelo: calle mojada, andén, bordillo
  const asp = asphaltTextures();
  asp.color.repeat.set(14, 14); asp.rough.repeat.set(7, 7);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ map: asp.color, roughnessMap: asp.rough, roughness: 0.55, metalness: 0.0, envMapIntensity: 1.4 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const ctex = concreteTex(); ctex.repeat.set(30, 2.2);
  const walk = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.18, 90), new THREE.MeshStandardMaterial({ map: ctex, roughness: 0.75 }));
  walk.position.set(4.6, 0.09, -10); walk.receiveShadow = true; scene.add(walk);
  const wet = wetGlow(NOISE, scene);
  // líneas de la calle
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: .6, emissive: 0x1a1200 });
  { const lg = new THREE.PlaneGeometry(0.15, 3); lg.rotateX(-Math.PI / 2); const lines = new THREE.InstancedMesh(lg, lineMat, 12); for (let i = 0; i < 12; i++) lines.setMatrixAt(i, new THREE.Matrix4().makeTranslation(13.5, 0.012, -40 + i * 6)); lines.frustumCulled = false; scene.add(lines); }

  // ---------- modelos
  const loader = new GLTFLoader();
  let loaded = 0; const prog = () => onProgress && onProgress(++loaded / 3);
  loader.setMeshoptDecoder(MeshoptDecoder);
  // bombero: el animado con AnimKit (clips de Meshy); si no carga (o ?rig=old), el de esqueleto por código
  const loadFF = async () => {
    if (!/rig=old/.test(location.search)) try { const g = await loader.loadAsync(ROOT + '/assets/firefighter_anim.glb'); if (g.animations.length) return { kit: g }; } catch { }
    return { old: await loader.loadAsync(ROOT + '/assets/firefighter.glb') };
  };
  const [bGltf, FF, tGltf] = await Promise.all([
    loader.loadAsync(ROOT + '/assets/building.glb').then(g => (prog(), g)),
    loadFF().then(g => (prog(), g)),
    loader.loadAsync(ROOT + '/assets/truck.glb').then(g => (prog(), g)).catch(() => null),
  ]);
  const WIN = await fetch(ROOT + '/assets/windows.json').then(r => r.json());

  const brick = brickTextures();
  brick.color.repeat.set(1.1, 1.1); brick.bump.repeat.set(1.1, 1.1);
  function prepBuilding(root, tint, sooty) {
    root.traverse(o => {
      if (!o.isMesh) return;
      o.receiveShadow = hi;
      const m = o.material, nm = m.name;
      if (nm === 'brick') { o.material = new THREE.MeshStandardMaterial({ name: nm, map: brick.color, bumpMap: brick.bump, bumpScale: 0.6, roughness: 0.92, color: tint }); }
      else if (nm === 'glass') { o.material = new THREE.MeshStandardMaterial({ name: nm, color: 0x0b0d10, roughness: 0.08, metalness: 0.2, envMapIntensity: 1.6 }); if (sooty) o.visible = false; }
      else { m.envMapIntensity = 0.6; if (/stone|trim|cornice|frames/.test(nm)) m.color.multiplyScalar(0.62); if (sooty) m.color.multiplyScalar(0.8); }
    });
    return root;
  }
  const building = prepBuilding(bGltf.scene, new THREE.Color(1, 1, 1), true);
  scene.add(building);
  // edificios vecinos (la misma fachada, otro tono) para formar la cuadra
  const neighbors = [], lit = [];
  for (const [z, tint, s] of [[-10.6, [0.72, 0.8, 0.95], 1.0], [10.2, [0.9, 0.72, 0.62], 0.92], [-21, [0.6, 0.62, 0.7], 1.08]]) {
    const n = prepBuilding(bGltf.scene.clone(true), new THREE.Color(...tint), false);
    n.traverse(o => { if (o.isMesh && o.material.name === 'brick') { o.material = o.material.clone(); o.material.color.setRGB(...tint); } });
    n.position.z = z; n.scale.setScalar(s); scene.add(n); neighbors.push(n);
    for (const w of WIN.filter(w => w.face === 'px' || (w.face === 'pz' && z < 0))) {
      if (Math.random() < 0.6) continue;
      const m = new THREE.Matrix4().makeRotationY(w.face === 'px' ? Math.PI / 2 : 0), n = w.face === 'px' ? [1, 0] : [0, 1];
      m.setPosition((w.c[0] - 0.05 * n[0]) * s, w.c[1] * s, w.c[2] * s + z - 0.05 * n[1]); m.scale(new THREE.Vector3(w.w * s, w.h * s, 1)); lit.push(m);
    }
  }
  {   // ventanas vecinas encendidas: cortinas, lámpara y marco pintados; cada una con su tono
    const curtain = canvasTex(128, 160, g => {
      const gr = g.createRadialGradient(64, 60, 6, 64, 70, 110); gr.addColorStop(0, '#fff2cf'); gr.addColorStop(.45, '#e2b26a'); gr.addColorStop(1, '#6b4320'); g.fillStyle = gr; g.fillRect(0, 0, 128, 160);
      for (const sd of [0, 1]) for (let i = 0; i < 7; i++) { const x = sd ? 128 - i * 6 - 6 : i * 6; g.fillStyle = i % 2 ? 'rgba(96,52,24,.55)' : 'rgba(150,92,48,.55)'; g.fillRect(x, 0, 6, 160); }
      g.fillStyle = 'rgba(30,18,10,.9)'; g.fillRect(0, 76, 128, 7); g.fillRect(61, 0, 5, 160);
    }); curtain.colorSpace = THREE.SRGBColorSpace;
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: curtain }), lit.length);
    lit.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, new THREE.Color().setHSL(rnd(.06, .13), rnd(.25, .7), rnd(.22, .5))); }); im.frustumCulled = false; scene.add(im);
  }

  // ---------- ventanas del edificio en llamas (las que ve la cámara: fachadas +x y +z)
  const SMOKE_TEX = smokeSprite(NOISE), GLOW_TEX = glowSprite(), PEOPLE = peopleAtlas();
  const ARMS = PEOPLE.skins.map((sk, i) => [armTexture(false, sk, PEOPLE.cloths[i]), armTexture(true, sk, PEOPLE.cloths[i])]);
  const windows = [], WINS = WIN.filter(w => w.face === 'px' || w.face === 'pz');
  const flames = new Flames(WINS.length * 3, NOISE, scene), rooms = new Rooms(WINS.length, NOISE, scene, 1.18, 1.52), frames = new Frames(WINS.length, scene), glows = new Glows(WINS.length + 4, scene);
  const _m = new THREE.Matrix4(), _e = new THREE.Vector3();
  for (const w of WINS) {
    const g = new THREE.Group();
    const nrm = w.face === 'px' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    g.position.set(...w.c); g.lookAt(g.position.clone().add(nrm)); g.updateMatrixWorld(true);   // +z local = hacia afuera
    scene.add(g);
    const seed = Math.random() * 20, at = (x, y, z, sx, sy) => _m.makeScale(sx, sy, 1).setPosition(x, y, z).premultiply(g.matrixWorld);
    const room = rooms.add(at(0, 0, -0.028, 1, 1), seed);
    // tres lenguas: una dentro del marco y dos que salen y lamen la pared hacia arriba
    const fl = [flames.add(at(0, -0.74, 0.03, 1.25, 1.75), seed), flames.add(at(-0.1, -0.35, 0.3, 1.7, 3.1), seed + 3.1), flames.add(at(0.04, 0.4, 0.3, 1.75, 2.1), seed + 7.7)];
    const res = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.68), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    res.position.set(0, -0.3, 0.06); res.visible = false; res.renderOrder = 6; g.add(res);
    const arms = [-1, 1].map(sd => { const ag = new THREE.PlaneGeometry(0.3, 0.6); ag.translate(0, 0.21, 0); const a = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })); a.position.set(0.2 * sd, 0.2, 0.002); a.renderOrder = 7; res.add(a); return a; });
    windows.push({ ...w, group: g, room, fl, res, arms, nrm, seed, frame: frames.add(at(0, 0, 0.12, 1, 1)), glow: glows.add(w.c[0] + nrm.x * 0.7, w.c[1] + 0.3, w.c[2] + nrm.z * 0.7),
      heat: 0, target: 0, smoke: 0, burst: 0, resident: null, idx: windows.length,
      floor: Math.round((w.c[1] - 5.4) / 2.48) + 1, world: g.position.clone() });
  }
  // cada tipo de persona usa la misma imagen con otra celda (texturas clonadas comparten la imagen en la GPU)
  const personTex = Array.from({ length: PEOPLE.n }, (_, i) => { const t = PEOPLE.tex.clone(); t.repeat.set(1 / PEOPLE.n, 1); t.offset.x = i / PEOPLE.n; t.needsUpdate = true; return t; });

  // ---------- partículas
  const smoke = new Billboards(hi ? 260 : 150, SMOKE_TEX, THREE.NormalBlending, scene); smoke.sort = true;
  const steam = new Billboards(hi ? 140 : 80, SMOKE_TEX, THREE.NormalBlending, scene); steam.sort = true;
  const embers = new Billboards(hi ? 420 : 220, GLOW_TEX, THREE.AdditiveBlending, scene);
  const water = new Billboards(hi ? 420 : 200, GLOW_TEX, THREE.AdditiveBlending, scene);
  const wind = new THREE.Vector3(0.05, 0, -0.75);

  // ---------- bomberos
  // esqueleto procedural (ver rig.js): una plantilla con huesos, clonada por jugador
  const KIT = !!FF.kit;
  let ffTemplate;
  if (KIT) {
    // modelo de Meshy (1.70 m): se escala para que mida como el bombero original
    FF.kit.scene.traverse(o => { if (o.isMesh) { o.castShadow = hi; o.frustumCulled = false; o.material.envMapIntensity = 0.8; } });
  } else {
    FF.old.scene.traverse(o => { if (o.isMesh) { o.castShadow = hi; o.material = o.material.clone(); o.material.envMapIntensity = 0.8; } });
    ffTemplate = makeRiggedTemplate(FF.old.scene);
    ffTemplate.traverse(o => { if (o.isMesh) { o.castShadow = hi; } });
  }
  // que el bombero mida 1.86 m sea cual sea el modelo (Meshy lo dejaba en 1.70; Mixamo lo deja en su tamaño)
  const KIT_SCALE = KIT ? 1.86 / Math.max(0.5, new THREE.Box3().setFromObject(FF.kit.scene).getSize(new THREE.Vector3()).y) : 1;
  const crew = [];   // bomberos en la calle (uno por jugador, hasta 6 visibles)
  const CREW_SPOTS = [[11.0, 1.3], [9.8, -0.9], [9.8, 3.3], [11.0, -3.2], [11.0, 5.2], [9.8, -5.8]];
  // lobby: dos filas escalonadas, perpendiculares a la cámara (cada bombero con su placa visible)
  // lobby: los bomberos frente al camión (el camión de fondo, con las luces encendidas)
  const LOBBY_CAM = new THREE.Vector3(14.0, 1.55, 4.8), LOBBY_LOOK = new THREE.Vector3(14.65, 1.75, -6);
  const LOBBY_SPOTS = (() => {
    const camP = LOBBY_CAM.clone().setY(0), d = LOBBY_LOOK.clone().setY(0).sub(camP).normalize(), right = new THREE.Vector3(-d.z, 0, d.x);
    const slots = [[0, 5.0], [-1.1, 5.0], [1.1, 5.0], [-0.55, 6.3], [0.55, 6.3], [1.65, 6.3]];
    return slots.map(([k, dist]) => { const p = camP.clone().addScaledVector(d, dist).addScaledVector(right, k); return [p.x, p.z]; });
  })();
  // ancho que ocupa la cuadrilla del lobby vista desde la cámara (x/z en el espacio de la cámara, con margen para el cuerpo)
  const LOBBY_SPAN = (() => {
    const slots = [[0, 5.0], [-1.1, 5.0], [1.1, 5.0], [-0.55, 6.3], [0.55, 6.3], [1.65, 6.3]];
    return { lo: Math.min(...slots.map(([k, d]) => (k - 0.5) / d)), hi: Math.max(...slots.map(([k, d]) => (k + 0.5) / d)) };
  })();
  // zona segura (izquierda de la pantalla, detrás de la cinta) y, al final, detrás de la cuadrilla en la foto
  const SAFE = []; for (let r = 0; r < 8; r++) for (let k = 0; k < 9; k++) SAFE.push([12.3 - r * 0.86 + rnd(-.12, .12), 6.5 + k * 0.78 + (r % 2) * 0.39 + rnd(-.12, .12)]);
  SAFE.sort((a, b) => Math.hypot(a[0] - 10, a[1] - 7.4) - Math.hypot(b[0] - 10, b[1] - 7.4));
  const survivors = new Survivors(72, scene, SAFE, [4.4, -0.4], hi);
  const streetProps = fireLineTape(scene, [13.4, 14.5], [13.4, 6.5], hi);
  let safeArea = null;
  // pantalla final: fila frente a la cámara, MVP al centro y un poco adelante
  const PODIUM_CAM = new THREE.Vector3(19.2, 1.35, 7.9);
  const PHOTO = (() => { const d = new THREE.Vector3(-7.9, 0, -5.6).normalize(), r = new THREE.Vector3(-d.z, 0, d.x), out = []; for (let row = 0; row < 5; row++) for (let i = 0; i < 15; i++) { const k = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.66 + (row % 2) * 0.33 + rnd(-.08, .08), p = PODIUM_CAM.clone().addScaledVector(d, 9.4 + row * 0.8).addScaledVector(r, k); out.push([p.x, p.z]); } return out; })();
  const PODIUM_SPOTS = (() => {
    const d = new THREE.Vector3(10.6 - 18.5, 0, 1.6 - 7.2).normalize(), right = new THREE.Vector3(-d.z, 0, d.x);
    const order = [[0, 4.9], [-1.1, 5.4], [1.1, 5.4], [-2.2, 5.9], [2.2, 5.9], [-3.2, 6.3]];
    return order.map(([k, dist]) => { const p = PODIUM_CAM.clone().addScaledVector(d, dist).addScaledVector(right, k); return [p.x, p.z]; });
  })();
  const podiumLook = PODIUM_CAM.clone().addScaledVector(new THREE.Vector3(10.6 - 18.5, 0, 1.6 - 7.2).normalize(), 5.4); podiumLook.y = 1.12;
  const rimLight = new THREE.SpotLight(0xff6a30, 0, 40, 0.5, 0.8, 1.4); rimLight.position.set(9, 7.5, -1.5); scene.add(rimLight, rimLight.target);   // contraluz del podio; en la partida es el reflector que alumbra la fachada
  const RIM_FINAL = new THREE.Color(0xff6a30), RIM_FLOOD = new THREE.Color(0xdfe8ff);
  const lobbyLight = new THREE.SpotLight(0xffe2c0, 260, 30, 0.36, 0.7, 1.6); lobbyLight.position.set(19, 6, 9); lobbyLight.target.position.set(11, 1, 2); scene.add(lobbyLight, lobbyLight.target);
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: .9, roughness: .3 });
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: .8 });
  // huella del camión en el suelo, en coordenadas del camión (con margen para el cuerpo del bombero)
  const TRUCK_BOX = { x0: -1.46 - 0.6, x1: 1.46 + 0.6, z0: -0.6 - 0.6, z1: 7.7 + 0.6 };
  const _tl = new THREE.Vector3();
  const toTruck = (x, z) => { _tl.set(x, 0, z); truck.worldToLocal(_tl); return [_tl.x, _tl.z]; };
  const fromTruck = (x, z) => { const v = truck.localToWorld(new THREE.Vector3(x, 0, z)); return [v.x, v.z]; };
  function segHitsBox(ax, az, bx, bz, B) {
    let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
    for (const [p, q] of [[-dx, ax - B.x0], [dx, B.x1 - ax], [-dz, az - B.z0], [dz, B.z1 - az]]) {
      if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
      const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return t1 - t0 > 1e-4;
  }
  function aroundTruck(wpx, wpz, wtx, wtz) {
    const [px, pz] = toTruck(wpx, wpz), [tx, tz] = toTruck(wtx, wtz);
    const B = TRUCK_BOX, inside = (x, z) => x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1;
    if (inside(px, pz) || inside(tx, tz) || !segHitsBox(px, pz, tx, tz, B)) return null;
    const m = 0.05, corners = [[B.x0 - m, B.z1 + m], [B.x1 + m, B.z1 + m], [B.x0 - m, B.z0 - m], [B.x1 + m, B.z0 - m]];
    let best = null, bd = Infinity;
    for (const k of corners) { if (segHitsBox(px, pz, k[0], k[1], B)) continue; const d = Math.hypot(k[0] - px, k[1] - pz) + Math.hypot(tx - k[0], tz - k[1]); if (d < bd) { bd = d; best = k; } }
    return best && fromTruck(best[0], best[1]);
  }   // los bomberos bajan del camión y caminan a su puesto
  const blobGeo = new THREE.PlaneGeometry(1.5, 1.2); blobGeo.rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({ map: GLOW_TEX, color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false });
  function addCrew(id, unit) {
    const i = crew.length; if (i >= CREW_SPOTS.length) return null;
    const m = new THREE.Group();
    const body = KIT ? SkeletonUtils.clone(FF.kit.scene) : cloneRigged(ffTemplate); m.add(body);
    if (KIT) body.scale.setScalar(KIT_SCALE);
    const anim = KIT ? new KitAnim(body, FF.kit.animations) : new FirefighterAnim(body);
    const prop = new THREE.Group(); anim.B.handR.add(prop); anim.holding = true;
    m.position.set(ENTRY[0] + rnd(-.5, .5), 0, ENTRY[1] + rnd(-.5, .5));
    // boquilla: va pegada al pecho, las manos la sostienen por IK
    const ng = new THREE.CylinderGeometry(0.03, 0.055, 0.44, 12); ng.rotateX(Math.PI / 2);
    const noz = new THREE.Mesh(ng, nozzleMat); anim.nozzle = noz;
    if (KIT) { noz.position.set(-0.03, 1.12 / KIT_SCALE, 0.4 / KIT_SCALE); body.add(noz); } else { noz.position.set(0.03, -0.24, 0.42); anim.B.chest.add(noz); }
    const tip = new THREE.Object3D(); tip.position.z = 0.24; noz.add(tip);
    scene.add(m);
    const [x, z] = CREW_SPOTS[i];
    const c = { id, mesh: m, body, anim, prop, nozzle: noz, tip, aim: null, spray: 0, hose: null, spot: [x, z], idx: i, arrived: false, hoseT: 0 };
    c.face = faceLook(id);
    if (!KIT) body.traverse(o => { if (o.isSkinnedMesh && o.userData.part === 11) o.material = faceMaterial(o.material, c.face); });
    setLook(c, unit || 'Engine');
    c.hose = new THREE.Mesh(new THREE.BufferGeometry(), hoseMat); scene.add(c.hose);
    c.jet = new Jet(NOISE, scene);
    const blob = new THREE.Mesh(blobGeo, blobMat); blob.position.y = 0.02; blob.renderOrder = 2; m.add(blob);   // sombra de contacto: los pies pisan la calle
    crew.push(c); return c;
  }
  const _hv = new THREE.Vector3(), _hv2 = new THREE.Vector3();
  // la manguera se apoya en el piso: ningún punto de la curva queda por debajo de su radio
  function onGround(curve, r) { return new THREE.CatmullRomCurve3(curve.getPoints(40).map(p => { p.y = Math.max(p.y, r + 0.004); return p; })); }
  function rebuildHose(c) {
    // manguera del camión a la boquilla, siguiendo al bombero
    c.nozzle.updateMatrixWorld(true);
    const end = _hv.set(0, 0, -0.22).applyMatrix4(c.nozzle.matrixWorld).clone();
    const back = _hv2.set(0, 0, -0.75).applyMatrix4(c.nozzle.matrixWorld).clone(); back.y = Math.max(0.35, back.y - 0.45);
    const p = c.mesh.position, start = atTruck(13.4, 0.07, -9.6 + c.idx * 0.25);
    const curve = new THREE.CatmullRomCurve3([start, new THREE.Vector3(lerp(start.x, p.x, .5), 0.06, lerp(start.z, p.z, .5) + (c.idx % 2 ? 1.2 : -1.2)), new THREE.Vector3(p.x - 0.5, 0.07, p.z - 0.5), back, end]);
    c.hose.geometry.dispose(); c.hose.geometry = new THREE.TubeGeometry(onGround(curve, 0.042), 48, 0.042, 6);
  }
  function setLook(c, unit) {
    if (c.unit === unit) return; c.unit = unit;
    const L = LOOKS[unit] || LOOKS.Engine;
    c.body.traverse(o => {
      if (!o.isSkinnedMesh) return;
      if (!o.userData.baseMat) o.userData.baseMat = o.material;
      if (KIT) {   // modelo de Meshy: tres materiales (suit, head = casco + cara, gear)
        const n = o.userData.baseMat.name;
        if (n === 'suit') o.material = tinted(o.userData.baseMat, L.suit);
        else if (n === 'head') o.material = headMaterial(o.userData.baseMat, c.face, L.helmet);
        return;
      }
      const part = o.userData.part;
      if (!o.userData.baseMat) o.userData.baseMat = o.material;
      if (part === 0 || part === 5) o.material = tinted(o.userData.baseMat, L.suit);          // pantalón y chaqueta
      else if (part === 9 || part === 1) o.material = tinted(o.userData.baseMat, L.helmet);   // casco
    });
    c.prop.clear(); const kind = UNIT_PROP[unit] || 'axe'; c.prop.add(makeProp(kind)); c.propKind = kind;
    if (KIT) {   // mano de Mixamo: +Y va hacia los dedos; la herramienta cruza el puño
      const G = KIT_GRIP[kind] || KIT_GRIP.axe;
      c.prop.position.set(...G.pos);
      c.prop.scale.setScalar(1 / KIT_SCALE); c.prop.children[0].position.y = -G.at; return;
    }
    // en el espacio de reposo de la mano (brazo en pose A): la palma está ~8 cm más allá de la muñeca
    const G = GRIP[kind] || GRIP.axe;
    c.prop.position.copy(ARM_DIR).multiplyScalar(0.085).add(new THREE.Vector3(0, -0.012, 0.012));
    c.prop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...G.dir).normalize());
    c.prop.children[0].position.y = -G.at;   // la mano agarra el mango en y = G.at
  }
  function removeCrew(id) {
    const i = crew.findIndex(c => c.id === id); if (i < 0) return;
    crew[i].jet.dispose(); crew[i].hose.geometry.dispose(); scene.remove(crew[i].mesh, crew[i].hose); crew.splice(i, 1);
    crew.forEach((c, k) => { c.idx = k; c.spot = CREW_SPOTS[k]; });   // cerrar filas: los puestos libres vuelven a quedar disponibles
  }
  function crewWorldPos(c) { return c.mesh.position.clone(); }

  // ---------- camión con escalera aérea (cuerpo simple + barra de luces + escalera articulada)
  // el camión va en diagonal (ocupa más pantalla en el lobby); atTruck() pasa un punto del montaje recto al diagonal
  const TRUCK_YAW = 0.45;
  const truck = new THREE.Group(); truck.position.set(14.8, 0, -12.5); truck.rotation.y = TRUCK_YAW; scene.add(truck); truck.updateMatrixWorld(true);
  const atTruck = (wx, wy, wz) => truck.localToWorld(new THREE.Vector3(wx - 14.8, wy, wz + 12.5));
  const ENTRY = (() => { const v = atTruck(12.6, 0, -8.5); return [v.x, v.z]; })();   // los bomberos bajan por el costado del camión
  const paint = new THREE.MeshStandardMaterial({ color: 0x8a0a08, roughness: .35, metalness: .35, envMapIntensity: 1.5 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: .15, metalness: 1 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 11), paint); body.position.y = 1.55; body.castShadow = hi; truck.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.6, 2.4), paint); cab.position.set(0, 1.75, 6.4); truck.add(cab);
  const wind1 = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 0.05), new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: .35, metalness: .2 })); wind1.position.set(0, 2.4, 7.62); truck.add(wind1);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.18, 11.02), new THREE.MeshStandardMaterial({ color: 0xd8d8c8, roughness: .3, emissive: 0x222218 })); stripe.position.y = 1.1; truck.add(stripe);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 0.3), chrome); bumper.position.set(0, 0.55, 7.7); truck.add(bumper);
  for (const [x, z] of [[-1.15, 5.6], [1.15, 5.6], [-1.15, -2.5], [1.15, -2.5], [-1.15, -4], [1.15, -4]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, .45, 20), darkM); w.rotation.z = Math.PI / 2; w.position.set(x, .55, z); truck.add(w); }
  const barR = new THREE.Mesh(new THREE.BoxGeometry(1.0, .15, .3), new THREE.MeshBasicMaterial({ color: 0xff2030 })); barR.position.set(-.6, 3.12, 6.6); truck.add(barR);
  const barB = new THREE.Mesh(new THREE.BoxGeometry(1.0, .15, .3), new THREE.MeshBasicMaterial({ color: 0x3060ff })); barB.position.set(.6, 3.12, 6.6); truck.add(barB);
  sirenR.position.copy(atTruck(14.2, 3.4, -5.7)); sirenB.position.copy(atTruck(15.4, 3.4, -5.7));
  // escalera
  const turret = new THREE.Group(); turret.position.set(0, 2.75, -3.6); truck.add(turret);
  const boom = new THREE.Group(); turret.add(boom);
  const ladderMat = new THREE.MeshStandardMaterial({ color: 0xbfbfbf, metalness: .85, roughness: .35 });
  const ladderLen = 20;
  const ladder = new THREE.Group(); boom.add(ladder);
  {
    const parts = []; for (const s of [-0.38, 0.38]) { parts.push([s, 0, ladderLen / 2, 0.07, 0.12, ladderLen], [s, 0.35, ladderLen / 2, 0.04, 0.04, ladderLen]); for (let z = 0.5; z < ladderLen; z += 1.1) parts.push([s, 0.18, z, 0.03, 0.34, 0.05]); }
    for (let z = 0.3; z < ladderLen; z += 0.36) parts.push([0, 0, z, 0.76, 0.04, 0.05]);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ladderMat, parts.length);
    parts.forEach(([x, y, z, a, b, c], i) => im.setMatrixAt(i, new THREE.Matrix4().makeScale(a, b, c).setPosition(x, y, z))); im.frustumCulled = false; ladder.add(im);
  }
  // canastilla: piso, postes, barandas y panel rojo con franja reflectiva
  const basket = new THREE.Group(); {
    const red = new THREE.MeshStandardMaterial({ color: 0x7d0a08, metalness: .35, roughness: .45 }), ref = new THREE.MeshStandardMaterial({ color: 0xb9c23a, roughness: .35, emissive: 0x2a2d08 });
    const rails = [], add = (x, y, z, a, b, c) => rails.push([x, y, z, a, b, c]);
    for (const y of [0.35, 0.72]) for (const z of [-0.45, 0.45]) add(0, y, z, 1.3, 0.045, 0.045);
    for (const y of [0.35, 0.72]) for (const x of [-0.64, 0.64]) add(x, y, 0, 0.045, 0.045, 0.9);
    for (const x of [-0.64, 0, 0.64]) for (const z of [-0.45, 0.45]) add(x, 0.36, z, 0.05, 0.75, 0.05);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ladderMat, rails.length); rails.forEach(([x, y, z, a, b, c], i) => im.setMatrixAt(i, new THREE.Matrix4().makeScale(a, b, c).setPosition(x, y, z))); im.frustumCulled = false; basket.add(im);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.34, 0.94), red); tray.position.y = 0.05; basket.add(tray);
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.07, 0.96), ref); st.position.y = 0.1; basket.add(st);
  }
  basket.position.set(0, -0.2, ladderLen + 0.4); ladder.add(basket);
  const tipLight = new THREE.SpotLight(0xfff2d8, 0, 25, 0.35, 0.6, 1.5); tipLight.position.set(0, 0.6, ladderLen); if (hi) ladder.add(tipLight, tipLight.target); tipLight.target.position.set(0, 0, ladderLen + 5);
  // ---------- detalles del camión y de la calle
  let frontFlash = [], headLight = null;
  {
    const M = propMats();
    // ventanas laterales de la cabina, espejos y escalones
    for (const sx of [-1.26, 1.26]) {
      for (const [z, w] of [[6.95, 0.75], [6.0, 0.75]]) { const win = box(0.02, 0.8, w, wind1.material); win.position.set(sx, 2.35, z); truck.add(win); }
      const mir = box(0.08, 0.35, 0.18, M.black); mir.position.set(sx * 1.14, 2.4, 7.55); truck.add(mir);
      const arm = box(0.25, 0.03, 0.03, M.steel); arm.position.set(sx * 1.06, 2.4, 7.55); truck.add(arm);
      const step = box(0.25, 0.06, 1.6, M.steel); step.position.set(sx * 1.05, 0.65, 6.4); truck.add(step);
      // compartimientos con persianas metálicas (filas de líneas cromadas)
      for (const [z0, len] of [[-4.6, 1.6], [-2.8, 1.6], [-0.6, 2.2], [1.8, 2.2], [3.9, 1.4]]) {
        const door = box(0.03, 1.15, len - 0.12, new THREE.MeshStandardMaterial({ color: 0xb8bcc4, metalness: 0.95, roughness: 0.32 }));
        door.position.set(sx * 1.25, 1.95, z0 + len / 2); truck.add(door);
        for (let y = 1.45; y < 2.5; y += 0.09) { const l = box(0.035, 0.012, len - 0.14, M.dark); l.position.set(sx * 1.26, y, z0 + len / 2); truck.add(l); }
      }
    }
    // frente: parrilla, faros, luces de emergencia y nombre sobre el parabrisas
    const grille = box(1.5, 0.85, 0.05, M.dark); grille.position.set(0, 1.3, 7.64); truck.add(grille);
    for (let y = 0.98; y < 1.7; y += 0.11) { const b = box(1.46, 0.035, 0.03, M.steel); b.position.set(0, y, 7.68); truck.add(b); }
    for (const sx of [-0.88, 0.88]) {
      const hl = box(0.36, 0.22, 0.04, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 0.9 })); hl.position.set(sx, 1.25, 7.64); truck.add(hl);
      const rim = box(0.42, 0.28, 0.03, M.steel); rim.position.set(sx, 1.25, 7.62); truck.add(rim);
    }
    frontFlash = [-1.08, 1.08].map((sx, i) => { const f = box(0.16, 0.12, 0.04, new THREE.MeshBasicMaterial({ color: i ? 0x3060ff : 0xff2030 })); f.position.set(sx, 1.95, 7.64); truck.add(f); return f; });
    const plate = canvasTex(512, 96, g => {
      g.fillStyle = '#111'; g.fillRect(0, 0, 512, 96); g.strokeStyle = '#d8b04a'; g.lineWidth = 4; g.strokeRect(4, 4, 504, 88);
      g.font = 'bold 60px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffd85a'; g.fillText('LADDER 12', 256, 50);
    });
    plate.colorSpace = THREE.SRGBColorSpace;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.34), new THREE.MeshStandardMaterial({ map: plate, emissive: 0x332200, emissiveMap: plate, roughness: 0.4 }));
    pl.position.set(0, 2.98, 7.64); truck.add(pl);
    headLight = new THREE.SpotLight(0xfff0d8, 0, 30, 0.5, 0.6, 1.5); headLight.position.set(0, 1.3, 7.9); truck.add(headLight); truck.add(headLight.target); headLight.target.position.set(0, 0.5, 16);
    // rotulado lateral (lado que ve la cámara)
    const decal = canvasTex(1024, 128, g => {
      g.clearRect(0, 0, 1024, 128); g.font = 'bold 76px Arial Black, Arial, sans-serif'; g.textBaseline = 'middle';
      const gr = g.createLinearGradient(0, 20, 0, 108); gr.addColorStop(0, '#fff3c0'); gr.addColorStop(0.5, '#e2b23a'); gr.addColorStop(1, '#9a6a12');
      g.fillStyle = gr; g.strokeStyle = '#2a1800'; g.lineWidth = 5; g.strokeText('LADDER 12', 30, 66); g.fillText('LADDER 12', 30, 66);
      g.font = 'bold 40px Arial, sans-serif'; g.fillStyle = '#ffffff'; g.fillText('FIRE · RESCUE', 600, 70);
    });
    decal.colorSpace = THREE.SRGBColorSpace;
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 0.69), new THREE.MeshStandardMaterial({ map: decal, transparent: true, roughness: 0.4, metalness: 0.3 }));
    dm.rotation.y = Math.PI / 2; dm.position.set(1.28, 0.8, 1.0); truck.add(dm);
    // carrete de manguera en la parte trasera
    const reel = new THREE.Group(); reel.position.set(0, 1.4, -5.75);
    for (const zz of [-0.32, 0.32]) { const d = cyl(0.45, 0.45, 0.05, M.red, 24); d.rotation.z = Math.PI / 2; d.position.x = zz; reel.add(d); }
    const coil = cyl(0.34, 0.34, 0.6, new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: 0.85 }), 24); coil.rotation.z = Math.PI / 2; reel.add(coil);
    reel.rotation.y = Math.PI / 2; truck.add(reel);

    // hidrantes en el andén (con una manguera conectada al primero)
    const hydrant = (x, z, hooked) => {
      const h = new THREE.Group(); h.position.set(x, 0.18, z);
      const base = cyl(0.17, 0.19, 0.08, M.red, 16); base.position.y = 0.04; h.add(base);
      const body = cyl(0.12, 0.13, 0.5, M.red, 16); body.position.y = 0.32; h.add(body);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.red); cap.position.y = 0.57; h.add(cap);
      const nut = cyl(0.03, 0.04, 0.07, M.steel, 5); nut.position.y = 0.71; h.add(nut);
      for (const a of [0, Math.PI]) { const n = cyl(0.05, 0.05, 0.14, M.red, 12); n.rotation.z = Math.PI / 2; n.position.set(Math.cos(a) * 0.15, 0.38, Math.sin(a) * 0.15); h.add(n); const c = cyl(0.055, 0.055, 0.03, M.steel, 12); c.rotation.z = Math.PI / 2; c.position.set(Math.cos(a) * 0.23, 0.38, 0); h.add(c); }
      const front = cyl(0.065, 0.065, 0.16, M.red, 12); front.rotation.x = Math.PI / 2; front.position.set(0, 0.36, 0.15); h.add(front);
      h.traverse(o => { if (o.isMesh) o.castShadow = hi; }); scene.add(h);
      if (hooked) {
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x + 0.23, 0.56, z), new THREE.Vector3(x + 0.8, 0.12, z + 0.3), new THREE.Vector3(x + 3.5, 0.06, z - 1.5), atTruck(13.6, 0.08, -11.5), atTruck(13.6, 1.0, -12.2)]);
        scene.add(new THREE.Mesh(new THREE.TubeGeometry(onGround(curve, 0.06), 50, 0.06, 8), new THREE.MeshStandardMaterial({ color: 0xc9b98a, roughness: 0.75 })));
      }
    };
    hydrant(6.1, -9.5, true); hydrant(6.1, 9.0, false);
    // conos de tráfico con franjas reflectivas, cercando la zona del camión
    const cone = (x, z) => {
      const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = Math.random() * 3;
      const b = box(0.36, 0.03, 0.36, M.black); b.position.y = 0.015; c.add(b);
      const k = cyl(0.025, 0.14, 0.7, M.orange, 16); k.position.y = 0.38; c.add(k);
      for (const [y, r1, r2] of [[0.5, 0.06, 0.078], [0.33, 0.088, 0.104]]) { const st = cyl(r1, r2, 0.09, M.reflect, 16); st.position.y = y; c.add(st); }
      c.traverse(o => { if (o.isMesh) o.castShadow = hi; }); scene.add(c); if (x > 13) streetProps.push(c);
    };
    for (const [x, z] of [[17.4, 7.4], [18.3, 3.5], [18.3, -0.5], [18.3, -4.5], [18.3, -8.5], [13.7, 5.5]]) cone(x, z);
    // extintor en el suelo junto al camión
    const ex = makeProp('extinguisher'); ex.rotation.x = Math.PI; ex.position.copy(atTruck(13.2, 0.56, -4.8)); scene.add(ex);
  }
  // ---------- modelo 3D del camión (reemplaza la carrocería hecha por código; la escalera aérea sigue siendo nuestra)
  let LADDER_REST = { ext: 0.56, yaw: 0, pitch: 0.035 };   // recogida sobre la cabina, como en los camiones reales
  if (tGltf) {
    const keep = new Set([turret, headLight, headLight.target]);
    for (const o of [...truck.children]) if (!keep.has(o)) truck.remove(o);
    const tm = tGltf.scene; tm.position.z = 3.96;   // el frente del modelo queda donde estaba el del camión anterior
    tm.traverse(o => { if (!o.isMesh) return; o.castShadow = hi; o.receiveShadow = hi; if (o.material) o.material.envMapIntensity = 1.2; });
    truck.add(tm);
    // torreta de la escalera sobre el techo trasero (a la izquierda del portaescaleras del modelo)
    // (a un lado para no chocar con el monitor de agua ni con las balizas del modelo)
    turret.position.set(-0.86, 3.02, 0.3);
    const ped = cyl(0.3, 0.38, 0.24, paint, 20); ped.position.set(-0.86, 2.9, 0.3); truck.add(ped);
    const ring = cyl(0.4, 0.4, 0.07, chrome, 20); ring.position.set(-0.86, 3.0, 0.3); truck.add(ring);
    LADDER_REST = { ext: 0.22, yaw: 0, pitch: 0 };   // recogida sobre la carrocería, detrás de la cabina
    for (const x of [-0.86, 0.86]) { const hl = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 1.2 })); hl.position.set(x, 0.8, 7.68); truck.add(hl); }
    headLight.position.set(0, 0.85, 7.9);
    // destellos rojo/azul sobre las balizas del modelo
    frontFlash = [-0.84, 0.84].map((x, i) => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshBasicMaterial({ color: i ? 0x3060ff : 0xff2030 })); f.position.set(x, 3.08, 7.27); truck.add(f); return f; });
    const rear = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshBasicMaterial({ color: 0x3060ff })); rear.position.set(0, 3.05, -0.31); truck.add(rear); frontFlash.push(rear);
    sirenR.position.copy(atTruck(14.0, 3.5, -5.2)); sirenB.position.copy(atTruck(15.6, 3.5, -5.2));
  }
  const ladderState = { ext: LADDER_REST.ext, extT: LADDER_REST.ext, yaw: 0, yawT: 0, pitch: LADDER_REST.pitch, pitchT: LADDER_REST.pitch, busy: 0, target: null };
  function aimLadderAt(win) {
    if (!win) { ladderState.extT = LADDER_REST.ext; ladderState.pitchT = LADDER_REST.pitch; ladderState.yawT = LADDER_REST.yaw; ladderState.target = null; return; }
    const base = new THREE.Vector3(); turret.getWorldPosition(base);
    const tgt = win.world.clone().addScaledVector(win.nrm, 1.3); tgt.y -= 0.6;
    const d = tgt.clone().sub(base);
    ladderState.yawT = Math.atan2(d.x, d.z) - truck.rotation.y;
    ladderState.pitchT = Math.atan2(d.y, Math.hypot(d.x, d.z));
    ladderState.extT = clamp((d.length() - 0.6) / ladderLen, 0.2, 1);
    ladderState.target = win;
  }

  // ---------- post-proceso
  let composer = null, bloom = null;
  if (hi) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.42, 0.45, 0.92);
    composer.addPass(bloom); composer.addPass(new OutputPass());
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (composer) { composer.setSize(innerWidth, innerHeight); bloom.resolution.set(innerWidth / 2, innerHeight / 2); }
  }
  addEventListener('resize', resize);

  // ---------- cámara
  const SHOTS = {
    lobby: { pos: LOBBY_CAM.toArray(), look: LOBBY_LOOK.toArray(), fov: 40 },
    close: { pos: [11, 8.2, 3.5], look: [2.5, 7.95, 0.73], fov: 40 },
    game: { pos: [24.2, 3.4, 2.2], look: [2.5, 7.55, -0.1], fov: 47 },
    final: { pos: PODIUM_CAM.toArray(), look: podiumLook.toArray(), fov: 44 },
  };
  const cam = { pos: new THREE.Vector3(...SHOTS.lobby.pos), look: new THREE.Vector3(...SHOTS.lobby.look), tPos: new THREE.Vector3(...SHOTS.lobby.pos), tLook: new THREE.Vector3(...SHOTS.lobby.look), shake: 0, fov: 40, tFov: 40 };
  function setShot(name, instant) {
    const s = SHOTS[name]; cam.tPos.set(...s.pos); cam.tLook.set(...s.look); cam.tFov = s.fov;
    // en pantallas ultra anchas (21:9) se acerca un poco; en 4:3 se aleja
    const ar = innerWidth / innerHeight; if (name === 'game') cam.tPos.lerp(new THREE.Vector3(...s.look), ar < 1.5 ? -0.15 : -0.12);
    if (name === 'lobby' && ar > 2) cam.tPos.lerp(new THREE.Vector3(...s.look), 0.18);
    if (instant) { cam.pos.copy(cam.tPos); cam.look.copy(cam.tLook); cam.fov = cam.tFov; }
  }
  setShot('lobby', true);

  // ---------- estado del fuego
  const state = { time: 0, fire: 0.25, sirens: true, mode: 'lobby' };
  function setFire(level) { state.fire = clamp(level, 0, 1); }
  function updateTargets() {
    // cuántas ventanas arden según el nivel global; las ventanas con residente siempre están en peligro
    const want = Math.round(2 + state.fire * (windows.length * 0.7));
    const order = windows.slice().sort((a, b) => a.rank - b.rank);
    order.forEach((w, i) => { w.target = w.resident ? Math.max(0.55, w.target) : i < want ? clamp(0.45 + state.fire * 0.6 - (w.cool || 0), 0, 1) : 0; });
  }
  // el fuego empieza en un piso bajo y se propaga hacia arriba y a los lados
  const origin = windows.find(w => w.face === 'px' && w.floor === 2) || windows[0];
  windows.forEach(w => { w.rank = w.world.distanceTo(origin.world) * (w.world.y < origin.world.y ? 1.6 : 1) + Math.random() * 2.5; });

  // ---------- residentes
  function freeWindows() { const f = windows.filter(w => !w.resident && !(w.busyUntil > state.time)), front = f.filter(w => w.face === 'px'); return front.length ? front : f; }
  function spawnResident(info) {
    const free = freeWindows(); if (!free.length) return null;
    // preferimos ventanas cerca del fuego (más dramático), con algo de azar
    // y lejos de otras personas atrapadas, para que las etiquetas no se encimen
    const busy = windows.filter(w => w.resident);
    const score = w => w.rank + Math.random() * 6 - Math.min(12, ...busy.map(o => o.world.distanceTo(w.world))) * 1.4;
    free.forEach(w => w._s = busy.length ? score(w) : w.rank + Math.random() * 6);
    free.sort((a, b) => a._s - b._s);
    const w = free[0];
    w.resident = { ...info, t0: state.time, wave: Math.random() * 6 };
    const k = info.golden ? PEOPLE.n - 1 : Math.random() * (PEOPLE.n - 1) | 0; w.res.material.map = personTex[k]; w.res.material.needsUpdate = true;
    w.arms.forEach((a, i) => { a.material.map = ARMS[k][i]; a.material.needsUpdate = true; a.visible = !info.golden || i === 0; a.position.x = info.golden ? -0.36 : 0.2 * (i ? 1 : -1); });
    w.res.visible = true; w.res.material.opacity = 1; w.res.position.y = -0.3; w.burst = 0; w.result = null;
    w.target = Math.max(w.target, 0.55);
    return w;
  }
  function rescueResident(w, hero) {
    if (!w || !w.resident) return;
    w.resident.saving = state.time; w.resident.hero = hero;
    w.burst = 1; w.result = 's'; survivors.add(state.time, hero ? 3 : 1);
    w.cool = 1.2; setTimeout(() => { w.cool = 0; }, 14000);   // la ventana rescatada se apaga del todo un rato
    for (let i = 0; i < 9; i++) steam.spawn({ x: w.world.x + w.nrm.x * 0.4 + rnd(-.4, .4), y: w.world.y + rnd(-.3, .5), z: w.world.z + w.nrm.z * 0.4 + rnd(-.4, .4), vx: w.nrm.x * rnd(.2, 1), vy: rnd(.8, 2), vz: w.nrm.z * rnd(.2, 1), size: rnd(.6, 1.2), grow: 1.4, rot: rnd(0, 6), vr: .3, age: 0, life: rnd(1.4, 2.4), r: .5, g: .46, b: .43, a: .3 });
    // chorro de agua: el bombero dueño (o el más cercano libre) apunta a esa ventana
    const c = crew.find(c => c.id === w.resident.pid) || crew[Math.random() * crew.length | 0];
    if (c) { c.aim = w; c.spray = 4.5; if (c.id === w.resident.pid) c.cheerNext = true; }
    if (hero || ladderState.busy < state.time) { aimLadderAt(w); ladderState.busy = state.time + 7; setTimeout(() => { if (ladderState.target === w) aimLadderAt(null); }, 6500); }
    if (hero) for (const cc of crew) { cc.aim = w; cc.spray = 5; }
  }
  function loseResident(w) {
    if (!w || !w.resident) return;
    w.burst = 1; w.result = 'l'; w.resident.losing = state.time; w.heat = 1; w.target = 1; w.smoke = 1;
    const owner = crew.find(c => c.id === w.resident.pid); if (owner) owner.anim.sad = 2;
    // fogonazo: humo y chispas extra
    for (let i = 0; i < 12; i++) emitSmoke(w, 1.1, true);
    for (let i = 0; i < 60; i++) emitEmber(w, 2);
  }

  function emitSmoke(w, k = 1, burst) {
    const p = w.world.clone().addScaledVector(w.nrm, 0.35); p.y += w.h * 0.45;
    smoke.spawn({ x: p.x + rnd(-.4, .4), y: p.y, z: p.z + rnd(-.4, .4), vx: w.nrm.x * rnd(.05, .4) * (burst ? 3 : 1), vy: rnd(1.6, 2.8) * (burst ? 1.6 : 1), vz: w.nrm.z * rnd(.3, 1) * (burst ? 3 : 1), size: rnd(.7, 1.3) * k, grow: rnd(.55, 1.0), rot: rnd(0, 6), vr: rnd(-.35, .35), age: 0, life: rnd(4, 7), r: 0, g: 0, b: 0, a: 0, heat: 1, dark: rnd(.015, .05) });
  }
  function emitEmber(w, k = 1) {
    const p = w.world.clone().addScaledVector(w.nrm, 0.3); p.y += rnd(-.3, .8);
    embers.spawn({ x: p.x + rnd(-.5, .5), y: p.y, z: p.z + rnd(-.5, .5), vx: w.nrm.x * rnd(0, 2) * k + rnd(-.5, .5), vy: rnd(1.5, 4) * k, vz: w.nrm.z * rnd(0, 2) * k + rnd(-.5, .5), size: rnd(.04, .09), rot: 0, age: 0, life: rnd(1.5, 3.5), r: 1, g: rnd(.35, .6), b: .1, a: 1, ph: rnd(0, 6) });
  }
  const tmpV = new THREE.Vector3();
  const _from = new THREE.Vector3(), _to = new THREE.Vector3();
  // salpicaduras donde el chorro golpea la ventana, y gotas sueltas que caen
  function emitWater(c, dt) {
    const w = c.aim; w.heat = Math.max(0, w.heat - dt * 0.3);
    if (Math.random() < dt * 26) water.spawn({ x: _to.x + w.nrm.x * .25, y: _to.y, z: _to.z + w.nrm.z * .25, vx: w.nrm.x * rnd(.6, 2.6) + rnd(-.8, .8), vy: rnd(.2, 2.6), vz: w.nrm.z * rnd(.6, 2.6) + rnd(-1.4, 1.4), size: rnd(.03, .09), rot: 0, age: 0, life: rnd(.4, .9), r: .8, g: .75, b: .7, a: .5 });
    if (Math.random() < dt * 5) steam.spawn({ x: _to.x + w.nrm.x * .3 + rnd(-.3, .3), y: _to.y + rnd(-.2, .3), z: _to.z + rnd(-.3, .3), vx: w.nrm.x * rnd(.2, .7), vy: rnd(.6, 1.4), vz: rnd(-.5, .1), size: rnd(.4, .8), grow: .8, rot: rnd(0, 6), vr: .3, age: 0, life: rnd(1, 1.9), r: .5, g: .45, b: .42, a: .3 });
  }

  // ---------- bucle
  const clock = new THREE.Clock();
  let sirenOn = true, emitAcc = 0;
  // step/draw: sólo para pruebas (avanzar el mundo sin dibujar)
  function update(step, draw = true) {
    const real = clock.getDelta(), dt = step ?? Math.min(real, 0.05); state.time += dt; const t = state.time;
    renderer.info.reset(); if (step == null) tuneQuality(real);
    updateTargets();
    let hot = 0, hx = 0, hy = 0, hz = 0;
    for (const w of windows) {
      w.heat = lerp(w.heat, w.target, 1 - Math.exp(-dt * (w.target > w.heat ? 1.4 : 2.2)));
      w.smoke = lerp(w.smoke, w.resident && !w.resident.saving ? clamp((t - w.resident.t0) / w.resident.time, 0, 1) : w.heat * 0.4, 1 - Math.exp(-dt * 2));
      rooms.set(w.room, w.heat, w.smoke);
      const fk = clamp((w.heat - 0.2) / 0.8, 0, 1), calm = w.resident && w.resident.saving == null && w.resident.losing == null ? 0.45 : 1;   // con alguien asomado, el fuego sale por los lados y se le ve la cara
      flames.set(w.fl[0], fk * calm * 0.85, 0.85); flames.set(w.fl[1], fk > 0.25 ? fk * (calm < 1 ? 0.0 : 1) : 0, 0.95); flames.set(w.fl[2], fk > 0.3 ? fk * 0.85 : 0, 0.85);
      const gl = w.heat * w.heat * (0.8 + 0.2 * Math.sin(t * 11 + w.seed * 9)); glows.set(w.glow, gl * 0.30, gl * 0.085, gl * 0.012, 3.4);
      w.burst = Math.max(0, w.burst - dt * 1.1);
      if (w.resident || w.burst > 0) {
        const r = w.resident, k = r && r.saving == null && r.losing == null ? clamp(r.left ?? 1 - (t - r.t0) / r.time, 0, 1) : 1, st = w.result;
        const [cr, cg, cb] = st === 's' ? [.12, 1.1, .42] : st === 'l' ? [1.2, .14, .06] : k > .5 ? [.12, 1.0, .42] : k > .25 ? [1.2, .62, .05] : [1.4, .15, .06];
        frames.set(w.frame, k, st ? Math.min(1, w.burst * 1.6) : 1, r && r.golden ? 1 : 0, st ? w.burst : 0, cr, cg, cb);
      } else frames.set(w.frame, 0, 0, 0, 0, 0, 0, 0);
      hot += w.heat; hx += w.world.x * w.heat; hy += w.world.y * w.heat; hz += w.world.z * w.heat;
      if (w.heat > 0.25 && Math.random() < dt * (0.5 + w.heat * 1.9) * (hi ? 1 : 0.6) * (w.resident ? 0.5 : 1)) emitSmoke(w, 0.8 + w.heat * 0.5);
      if (w.heat > 0.5 && Math.random() < dt * 6 * w.heat) emitEmber(w);
      // residente
      const r = w.resident;
      if (r) {
        // brazos arriba agitándose (más desesperado a medida que sube el humo)
        const urg = 1 + w.smoke * 1.5, ph = t * 6 * urg + r.wave;
        w.arms[0].rotation.z = 0.5 + Math.sin(ph) * 0.28; w.arms[1].rotation.z = -0.35 - Math.sin(ph * 0.8 + 0.6) * 0.5;
        w.arms[0].material.opacity = w.arms[1].material.opacity = w.res.material.opacity;
        w.res.position.x = Math.sin(t * 1.3 + r.wave) * 0.07; w.res.rotation.z = Math.sin(t * 2.1 + r.wave) * 0.035;
                if (r.saving != null) {
          const k = (t - r.saving) / 1.1; w.res.material.opacity = clamp(1.4 - k * 1.4, 0, 1); w.res.position.y = -0.3 - k * k * 0.5;
          if (k >= 1) { w.resident = null; w.res.visible = false; w.busyUntil = t + 3; }
        } else if (r.losing != null) {
          const k = (t - r.losing) / 1.6; w.res.material.opacity = clamp(1 - k, 0, 1);
          if (k >= 1) { w.resident = null; w.res.visible = false; w.busyUntil = t + 4; }
        }
      }
    }
    flames.update(t); rooms.update(t); frames.update(t); glows.update(); survivors.update(dt, t, fireLight.position);
    // luz del incendio: centro ponderado del calor
    if (hot > 0) { fireLight.position.lerp(tmpV.set(hx / hot + 4.6, hy / hot, hz / hot + 1), 0.05); }
    const flick = 0.88 + 0.12 * Math.sin(t * 13) * Math.sin(t * 5.3);
    fireLight.intensity = (20 + hot * 5.5) * flick * (hi ? 1 : 0.85); fireSpot.intensity = (30 + hot * 16) * flick; wet.set(t, clamp(hot / 11, 0.12, 1.15) * (hi ? 1 : 0.4));
    // sirenas
    const ph = (t * 2.2) % 1;
    const soft = state.softFlash;   // destellos suaves: sube y baja despacio en vez de parpadear
    const sR = soft ? 0.5 + 0.5 * Math.sin(t * 2.2) : ph < 0.25 || (ph > 0.5 && ph < 0.6) ? 1 : 0, sB = soft ? 1 - sR : ph > 0.25 && ph < 0.45 || ph > 0.75 ? 1 : 0;
    const sk = state.sirens ? (soft ? 14 : 34) : 0;
    if (hi) { sirenR.intensity = sk * sR; sirenB.intensity = sk * sB; } else { sirenR.intensity = sk * Math.max(sR, sB); sirenR.color.setHex(sB > sR ? 0x2050ff : 0xff1020); }
    
    // escalera
    const L = ladderState, ease = 1 - Math.exp(-dt * 1.2);
    L.yaw = lerp(L.yaw, L.yawT, ease); L.pitch = lerp(L.pitch, L.pitchT, ease); L.ext = lerp(L.ext, L.extT, ease * 0.8);
    turret.rotation.y = L.yaw; boom.rotation.x = -L.pitch; ladder.scale.z = L.ext; basket.scale.z = 1 / L.ext; basket.visible = !!L.target || Math.abs(L.yaw) > 0.3; tipLight.intensity = L.target ? 34 : 0;
    // bomberos
    const lobby = state.mode === 'lobby';
    const finale = state.mode === 'final';
    lobbyLight.intensity = lerp(lobbyLight.intensity, lobby ? 165 : finale ? 230 : 150, 1 - Math.exp(-dt * 2));
    rimLight.intensity = lerp(rimLight.intensity, finale ? 90 : state.mode === 'game' ? 380 : 0, 1 - Math.exp(-dt * 2));
    rimLight.color.copy(finale ? RIM_FINAL : RIM_FLOOD);
    if (finale) rimLight.position.set(9, 7.5, -1.5); else { rimLight.position.set(18.5, 1.4, 6.6); rimLight.target.position.set(2.5, 9.2, -0.4); }
    if (finale) { lobbyLight.position.set(PODIUM_CAM.x - 3, 9, PODIUM_CAM.z + 3); lobbyLight.target.position.set(podiumLook.x, 0.8, podiumLook.z); rimLight.target.position.set(podiumLook.x, 1, podiumLook.z); }
    else if (!lobby) { lobbyLight.position.set(23, 7.5, 9); lobbyLight.target.position.set(10.4, 0.8, 0.6); lobbyLight.angle = 0.62; }   // en la partida: luz de calle sobre la espalda de la cuadrilla
    else { lobbyLight.angle = 0.36; lobbyLight.position.set(15.2, 3.6, 5.8); lobbyLight.target.position.set(14.4, 0.9, -1.2); }
    // luces del frente del camión: destellos alternos + faros encendidos en el lobby
    if (frontFlash.length) { const fp = (t * (soft ? 0.7 : 1.8)) % 1, FB = soft ? 1.4 : 2.6; frontFlash[0].material.color.setRGB(fp < 0.5 ? FB : 0.15, 0.05, 0.05); frontFlash[1].material.color.setRGB(0.05, 0.1, fp >= 0.5 ? FB : 0.15); if (frontFlash[2]) frontFlash[2].material.color.setRGB(0.05, 0.1, (fp + 0.25) % 1 < 0.5 ? FB : 0.15); }
    if (headLight) headLight.intensity = lerp(headLight.intensity, 8, 1 - Math.exp(-dt * 2));
    const game = state.mode === 'game';
    state.ft = finale ? (state.ft || 0) + dt : 0;
    for (const c of crew) {
      c.mesh.visible = !finale || c.podium != null;
      let [tx, tz] = finale && c.podium != null ? PODIUM_SPOTS[c.podium] : lobby ? LOBBY_SPOTS[crew.indexOf(c)] : c.spot;
      const p = c.mesh.position, goalDist = Math.hypot(tx - p.x, tz - p.z);
      // no atravesar el camión: si el camino lo cruza, primero van a la esquina del camión más cercana
      const wpt = aroundTruck(p.x, p.z, tx, tz); if (wpt) [tx, tz] = wpt;
      const dx = tx - p.x, dz = tz - p.z, dist = wpt ? Math.max(Math.hypot(dx, dz), 0.5) : Math.hypot(dx, dz);
      let speed = 0;
      const waitTurn = finale && c.podium != null && state.ft < 0.4 + c.podium * 0.3;   // entran uno tras otro
      if (dist > 0.08 && !waitTurn) {   // trotar hacia el puesto (no deslizarse)
        speed = Math.min(game ? 2.6 : finale ? 2.4 : KIT ? 1.5 : 1.85, goalDist * 2.6); const st = Math.min(Math.hypot(dx, dz), speed * dt);
        p.x += dx / dist * st; p.z += dz / dist * st;
        c.arrived = false;
      } else if (!c.arrived) { c.arrived = true; if (lobby) c.anim.wave = 2.2; }
      const aim = c.aim && c.spray > 0 && !lobby && !finale ? c.aim : null;
      const want = speed > 0.2 ? Math.atan2(dx, dz)
        : lobby || finale ? Math.atan2(camera.position.x - p.x, camera.position.z - p.z) + (finale ? 0 : 0.15)
        : aim ? Math.atan2(aim.world.x - p.x, aim.world.z - p.z) : Math.atan2(3 - p.x, 0 - p.z);
      let d = want - c.mesh.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); c.mesh.rotation.y += d * (1 - Math.exp(-dt * (speed > 0.2 ? 6 : 3)));
      // manguera en juego; en el lobby, de pie y descansando
      const calm = lobby || finale;
      c.anim.mode = calm ? 'idle' : 'hose'; c.nozzle.visible = c.hose.visible = !calm;
      c.anim.pose = finale && speed < 0.2 && dist < 0.3 ? c.pose : null;
      c.prop.visible = calm && !(KIT ? c.anim.handBusy : c.anim.pose && BUSY_HAND.has(c.anim.pose));
      c.anim.won = state.won !== false;
      c.nozzle.updateWorldMatrix(true, false); c.tip.updateWorldMatrix(false, false); c.tip.getWorldPosition(_from); if (aim) (c.jetTo ||= new THREE.Vector3()).copy(aim.world).addScaledVector(aim.nrm, 0.1);
      c.jet.update(dt, t + c.idx, _from, c.jetTo, !!aim, camera, 0.35);
      const pitchT = aim ? clamp(Math.atan2(aim.world.y - 1.2, Math.hypot(aim.world.x - p.x, aim.world.z - p.z)) * 0.8, 0, 0.75) : -0.25;
      c.anim.aimPitch = lerp(c.anim.aimPitch, pitchT, 1 - Math.exp(-dt * 4));
      c.nozzle.rotation.x = -c.anim.aimPitch + (aim ? Math.sin(t * 23) * 0.008 : 0);   // leve vibración por la presión
      c.anim.spray = aim ? 1 : 0;
      if (lobby) c.anim.look = Math.sin(t * 0.3 + c.idx * 1.7) * 0.35; else if (finale) c.anim.look = 0;
      else c.anim.look = 0;
      c.anim.update(dt, speed);
      if (KIT && c.prop.visible) {   // la herramienta mantiene su orientación respecto al cuerpo
        const G = KIT_GRIP[c.propKind] || KIT_GRIP.axe;
        _pd.set(...G.world).normalize().applyQuaternion(c.mesh.quaternion);
        c.prop.parent.getWorldQuaternion(_pq); c.prop.quaternion.setFromUnitVectors(_Y, _pd).premultiply(_pq.invert());
      }
      if (!calm && ((c.hoseT -= dt) <= 0)) { rebuildHose(c); c.hoseT = speed > 0 ? 0.08 : aim ? 0.25 : 0.6; }
      if (aim) { c.spray -= dt; _to.copy(c.jetTo); if (c.jet.k > 0.95) emitWater(c, dt); if (c.spray <= 0 && c.cheerNext) { c.anim.cheer = 1.4; c.cheerNext = false; } }
      else if (state.mode === 'game' && speed < 0.1 && Math.random() < dt * 0.15) { const hotW = windows.filter(w => w.heat > 0.5); if (hotW.length) { c.aim = hotW[Math.random() * hotW.length | 0]; c.spray = rnd(2, 4); } }
    }
    // partículas
    smoke.update(dt, camera, (o, dt) => {
      const k = o.age / o.life;
      o.vx += (wind.x * 1.4 - o.vx) * dt * 0.3; o.vz += (wind.z * 1.4 - o.vz) * dt * 0.3; o.vy *= 1 - dt * 0.12;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.size += o.grow * dt; o.rot += o.vr * dt;
      o.heat = Math.max(0, 1 - o.age * 1.3);
      const lit = o.heat * o.heat, up = 0.05 * k;   // humo iluminado desde abajo por las llamas; arriba toma el gris del cielo
      o.r = o.dark + lit * 0.5 + 0.035 + up; o.g = o.dark + lit * 0.14 + 0.026 + up; o.b = o.dark + lit * 0.03 + 0.024 + up;
      o.a = clamp(k < 0.14 ? k / 0.14 : 1 - (k - 0.14) / 0.86, 0, 1) * 0.62;
    });
    steam.update(dt, camera, (o, dt) => { const k = o.age / o.life; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.size += o.grow * dt; o.rot += o.vr * dt; o.a = Math.min(1, k * 6) * (1 - k) * 0.26; });
    embers.update(dt, camera, (o, dt) => { o.vy -= dt * 0.6; o.vx += Math.sin(state.time * 3 + o.ph) * dt * 2 + wind.x * dt; o.vz += Math.cos(state.time * 2.6 + o.ph) * dt * 2 + wind.z * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.a = (1 - o.age / o.life) * (0.6 + 0.4 * Math.sin(state.time * 20 + o.ph)); });
    water.update(dt, camera, (o, dt) => { o.vy -= 9.8 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.a = 0.55 * (1 - o.age / o.life); });
    // cámara
    cam.pos.lerp(cam.tPos, 1 - Math.exp(-dt * 0.9)); cam.look.lerp(cam.tLook, 1 - Math.exp(-dt * 0.9)); cam.fov = lerp(cam.fov, cam.tFov, 1 - Math.exp(-dt));
    cam.shake = Math.max(0, cam.shake - dt * 1.5);
    camera.position.copy(cam.pos);   // cámara fija (sin bamboleo ni sacudidas)
    // lobby: encuadrar la cuadrilla en el hueco libre entre los paneles (cualquier resolución o relación de aspecto)
    let fov = cam.fov;
    if (state.mode === 'lobby' && safeArea && !state.camOverride) {
      const vw = innerWidth, vh = innerHeight, asp = vw / vh;
      const nl = 2 * safeArea.left / vw - 1 + 0.04, nr = 1 - 2 * safeArea.right / vw - 0.04;   // hueco libre en coordenadas de pantalla (-1..1)
      const span = LOBBY_SPAN, need = (span.hi - span.lo) / Math.max(0.2, nr - nl);           // tan(fov horizontal / 2) necesario
      const tanH = Math.max(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * asp, need);
      fov = Math.min(75, THREE.MathUtils.radToDeg(2 * Math.atan(tanH / asp)));
      const shift = (nl + nr) / 2 - ((span.hi + span.lo) / 2) / tanH;                        // mover la imagen al centro del hueco
      camera.setViewOffset(vw, vh, -shift * vw / 2, 0, vw, vh);
    } else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    if (state.mode === 'final' || state.mode === 'game') { const need = state.mode === 'final' ? 0.66 : 0.52, asp = innerWidth / innerHeight; fov = Math.max(fov, Math.min(75, THREE.MathUtils.radToDeg(2 * Math.atan(need / asp)))); }   // pantallas angostas: que quepan todos
    camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(cam.look);
    if (state.camOverride) { camera.position.copy(state.camOverride[0]); camera.lookAt(state.camOverride[1]); }
    if (!draw) { camera.updateMatrixWorld(); return; }
    if (hi) renderer.shadowMap.needsUpdate = (frameN++ & 1) === 0;   // sombras a media frecuencia
    if (composer && useBloom) composer.render(); else renderer.render(scene, camera);
  }
  // ---------- calidad automática: si el PC no alcanza, baja la resolución del 3D (los textos no cambian) y luego apaga el brillo
  let frameN = 0, useBloom = true, qT = 0, qN = 0, qS = 0, scaleK = 1, ups = 0; const basePR = renderer.getPixelRatio();
  renderer.info.autoReset = false;
  function setScale(k) { scaleK = k; renderer.setPixelRatio(basePR * k); if (composer) { composer.setPixelRatio(basePR * k); } resize(); }
  function tuneQuality(real) {
    if (real > 0.5) { qT = qN = qS = 0; return; }        // pestaña oculta o carga: no cuenta
    qT += real; qN++; qS += real; if (qT < 2.5) return;
    const avg = qS / qN; state.fps = 1 / avg; qT = qN = qS = 0; if (state.time < 4) return;
    if (avg > 1 / 27) { if (scaleK > 0.62) setScale(Math.max(0.6, scaleK * 0.84)); else if (useBloom && composer) useBloom = false; ups = Math.max(ups, 1); }
    else if (avg < 1 / 55 && scaleK < 1 && ups < 3) { ups++; setScale(Math.min(1, scaleK * 1.12)); }
  }
  function diagnostics() { const i = renderer.info; return { fps: Math.round(state.fps || 0), calls: i.render.calls, tris: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries, scale: +scaleK.toFixed(2), bloom: !!composer && useBloom, quality }; }
  window.__THREE_GAME_DIAGNOSTICS__ = diagnostics;

  // proyección a pantalla (para etiquetas HTML)
  function toScreen(v3) {
    const v = v3.clone().project(camera);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, behind: v.z > 1 };
  }
  function shake(k) { cam.shake = Math.max(cam.shake, k); }

  return {
    renderer, scene, camera, windows, crew, state, update, diagnostics, survivors, setFire, setShot, spawnResident, rescueResident, loseResident,
    addCrew, removeCrew, setCrewUnit(id, unit) { const c = crew.find(c => c.id === id); if (c) setLook(c, unit); }, crewWorldPos, toScreen, shake, aimLadderAt, crewIndex: c => crew.indexOf(c),
    setMode(m) { state.mode = m; for (const o of streetProps) o.visible = m !== 'final'; survivors.spots = m === 'final' ? PHOTO : SAFE; if (m !== 'game') for (const w of windows) { w.resident = null; w.res.visible = false; w.burst = 0; w.result = null; }
      if (m === 'final') { aimLadderAt(null); for (const c of crew) { c.aim = null; c.spray = 0; } }
      if (m === 'lobby' || m === 'game') survivors.clear(); else survivors.list.forEach((p, i) => { const q = PHOTO[i % PHOTO.length]; p.x = p.tx = q[0]; p.z = p.tz = q[1]; p.t0 = 0; p.look = Math.PI + rnd(-.25, .25); }); if (m !== 'final') for (const c of crew) { c.podium = null; c.pose = null; } },
    // ranking: [{ id, pose }] en orden (el primero es el MVP)
    setPodium(list, won) { state.won = won; for (const c of crew) { c.podium = null; c.pose = null; } list.slice(0, PODIUM_SPOTS.length).forEach((e, i) => { const c = crew.find(c => c.id === e.id); if (c) { c.podium = i; c.pose = e.pose; } }); },
    setSafeArea(a) { safeArea = a; },
    snapLobby() { crew.forEach((c, i) => { const [x, z] = LOBBY_SPOTS[i]; c.mesh.position.set(x, 0, z); c.arrived = true; }); },
    snapPodium() { for (const c of crew) if (c.podium != null) { const [x, z] = PODIUM_SPOTS[c.podium]; c.mesh.position.set(x, 0, z); c.mesh.rotation.y = Math.atan2(PODIUM_CAM.x - x, PODIUM_CAM.z - z); } },
    podiumSlotScreen(i) { const [x, z] = PODIUM_SPOTS[i]; return { feet: toScreen(new THREE.Vector3(x, 0, z)), head: toScreen(new THREE.Vector3(x, 2.05, z)) }; },
  };
}
