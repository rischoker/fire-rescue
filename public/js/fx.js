// Fire Rescue — efectos de la escena: llamas, cuartos en llamas, marcos-reloj, chorros de agua,
// personas atrapadas, personas a salvo, horizonte de la ciudad y calle mojada.
// Todo va instanciado o en una sola malla: el edificio entero en llamas son ~6 llamadas de dibujo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TONE = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

// ---------------------------------------------------------------- ruido en textura (se repite sin costura)
// R = ruido suave por octavas, G = ruido fino. Dos lecturas de textura cuestan mucho menos que 10 octavas de simplex por pixel.
export function noiseTexture(S = 256) {
  const lattice = p => { const a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return a; };
  const smooth = t => t * t * (3 - 2 * t);
  const layer = (octs) => {
    const out = new Float32Array(S * S); let sum = 0;
    for (const [p, amp] of octs) {
      const L = lattice(p); sum += amp;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const fx = x / S * p, fy = y / S * p, ix = fx | 0, iy = fy | 0, tx = smooth(fx - ix), ty = smooth(fy - iy), jx = (ix + 1) % p, jy = (iy + 1) % p;
        const a = L[iy * p + ix], b = L[iy * p + jx], c = L[jy * p + ix], d = L[jy * p + jx];
        out[y * S + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
      }
    }
    // estirar al rango completo: el ruido por octavas queda apretado alrededor de 0.5
    let lo = 1e9, hi = -1e9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return out.map(v => (v - lo) / (hi - lo));
  };
  const r = layer([[5, .5], [11, .27], [23, .15], [47, .08]]), g = layer([[13, .5], [29, .3], [61, .2]]);
  const d = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { d[i * 4] = r[i] * 255; d[i * 4 + 1] = g[i] * 255; d[i * 4 + 2] = 0; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- llamas (todas las ventanas en una sola llamada)
export class Flames {
  constructor(max, noise, scene) {
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0);   // la base queda en y = 0
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);   // semilla, potencia, brillo, -
    g.setAttribute('iData', this.data);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uN: { value: noise } },
      vertexShader: 'attribute vec4 iData; varying vec2 vUv; varying vec4 vD; void main(){ vUv=uv; vD=iData; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D uN; uniform float uT; varying vec2 vUv; varying vec4 vD;
        void main(){
          if(vD.y<.02) discard;
          vec2 uv=vUv; float s=vD.x, p=vD.y, t=uT*(.42+.12*fract(s*7.3));
          float n1=texture2D(uN, vec2(uv.x*.34+s, uv.y*.36-t)).r;
          float n2=texture2D(uN, vec2(uv.x*.62-s*1.7, uv.y*.55-t*1.9)+(n1-.5)*.16).g;
          float n=n1*.6+n2*.4;
          float x=(uv.x-.5)*2. + (n1-.5)*1.25*uv.y;                         // la lengua serpentea más arriba
          float w=mix(.86,.12,pow(clamp(uv.y,0.,1.),.85));                    // y se afina
          float f=(1.-abs(x)/w)*.62 + (n-.5)*2.1 + .34 - uv.y*mix(1.7,.78,p);
          f*=smoothstep(0.,.08,uv.y)*smoothstep(1.,.86,uv.y)*smoothstep(1.,.8,abs(uv.x-.5)*2.);
          float a=smoothstep(.02,.34,f);
          if(a<.01) discard;
          float T=clamp(f*1.25*(1.12-uv.y*.45),0.,1.);                       // temperatura: rojo -> naranja -> amarillo
          vec3 c=mix(vec3(.55,.035,.0),vec3(1.35,.27,.015),smoothstep(.04,.38,T));
          c=mix(c,vec3(1.75,.72,.09),smoothstep(.38,.82,T));
          c=mix(c,vec3(1.9,1.2,.42),smoothstep(.84,1.,T));
          gl_FragColor=vec4(c*a*vD.z, a*.72);${TONE}
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,   // tapa un poco lo de atrás: fuego con cuerpo, no una mancha blanca
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.count = 0; scene.add(this.mesh);
  }
  // m: matriz fija de la llama; devuelve su índice
  add(m, seed) { const i = this.mesh.count++; this.mesh.setMatrixAt(i, m); this.data.setXYZW(i, seed, 0, 1, 0); this.mesh.instanceMatrix.needsUpdate = true; return i; }
  set(i, power, bright) { const a = this.data.array; a[i * 4 + 1] = power; a[i * 4 + 2] = bright; }
  update(t) { this.mat.uniforms.uT.value = t; this.data.needsUpdate = true; }
}

// ---------------------------------------------------------------- cuartos detrás de las ventanas (con profundidad de verdad)
// cada ventana es un plano; el shader traza el rayo dentro de una caja: paredes, piso, techo, fuego al fondo y humo que baja del techo
export class Rooms {
  constructor(max, noise, scene, W, H) {
    const g = new THREE.PlaneGeometry(W, H);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);   // semilla, calor, humo, tranquila
    g.setAttribute('iData', this.data);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uN: { value: noise } },
      vertexShader: `attribute vec4 iData; varying vec3 vP,vC; varying vec4 vD;
        void main(){ vD=iData; vP=position; mat3 R=mat3(instanceMatrix); vec3 o=instanceMatrix[3].xyz; vC=(cameraPosition-o)*R; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D uN; uniform float uT; varying vec3 vP,vC; varying vec4 vD;
        void main(){
          float s=vD.x, heat=vD.y, smk=vD.z; vec3 ro=vP, rd=normalize(vP-vC); rd.z=min(rd.z,-.02);
          vec3 lo=vec3(-1.15,-1.05,-2.8), hi=vec3(1.15,1.0,0.);
          float tz=(lo.z-ro.z)/rd.z;
          float tx=((rd.x>0.?hi.x:lo.x)-ro.x)/(abs(rd.x)<1e-3?1e-3:rd.x);
          float ty=((rd.y>0.?hi.y:lo.y)-ro.y)/(abs(rd.y)<1e-3?1e-3:rd.y);
          float t=min(tz,min(tx,ty)); vec3 p=ro+rd*t;
          float back=step(tz,min(tx,ty)), floorCeil=step(ty,min(tx,tz));
          vec3 wall=mix(vec3(.30,.25,.19),vec3(.20,.24,.25),step(.5,fract(s*3.7)));
          wall=mix(wall,vec3(.16,.10,.06),floorCeil*step(p.y,0.));
          // puerta y cuadro en la pared del fondo
          float door=back*step(abs(p.x-mix(-.5,.5,step(.5,fract(s*9.1)))),.34)*step(p.y,.45);
          wall*=1.-.6*door;
          vec3 L=vec3(mix(-.6,.6,fract(s*5.3)),-.55,-1.9); float d2=dot(p-L,p-L);
          float n=texture2D(uN,vec2(s+uT*.31,s*2.+uT*.17)).r; float flick=.72+.56*n;
          vec3 c=wall*(vec3(1.9,.62,.13)*heat*flick*3.4/(.35+d2) + vec3(.035,.04,.055));
          // fuego en el fondo del cuarto
          vec2 q=vec2((ro+rd*tz).x,(ro+rd*tz).y);
          float fn=texture2D(uN,vec2(q.x*.22+s,q.y*.2-uT*.55)).r*.6+texture2D(uN,vec2(q.x*.45-s,q.y*.36-uT*1.0)).g*.4;
          float f=smoothstep(.0,.5,(fn-.36)*1.6+heat*.85-(q.y+1.05)*.62)*step(.12,heat);
          c+=mix(vec3(1.3,.22,.01),vec3(2.2,1.0,.2),f)*f*heat*.9;
          // capa de humo: baja desde el techo a medida que se acaba el tiempo
          vec3 m=ro+rd*min(t,1.1); float sn=texture2D(uN,vec2(m.x*.25+s,m.y*.25-uT*.06)).r;
          float lay=smoothstep(.95-smk*1.7,1.15-smk*1.7+.25,m.y+(sn-.5)*.55)*clamp(smk*1.6,0.,1.);
          c=mix(c,vec3(.030,.026,.024)+vec3(.30,.075,.012)*heat*flick*(1.-smoothstep(-.4,1.,m.y)),lay*.9);
          gl_FragColor=vec4(c,1.);${TONE}
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, max); this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh);
  }
  add(m, seed) { const i = this.mesh.count++; this.mesh.setMatrixAt(i, m); this.data.setXYZW(i, seed, 0, 0, 0); this.mesh.instanceMatrix.needsUpdate = true; return i; }
  set(i, heat, smoke) { const a = this.data.array; a[i * 4 + 1] = heat; a[i * 4 + 2] = smoke; }
  update(t) { this.mat.uniforms.uT.value = t; this.data.needsUpdate = true; }
}

// ---------------------------------------------------------------- marco de la ventana = reloj
// el borde de luz se va gastando con el tiempo; verde -> ámbar -> rojo. Se lee desde el fondo del salón.
export class Frames {
  constructor(max, scene, W = 1.62, H = 1.94) {
    const g = new THREE.PlaneGeometry(W + 0.6, H + 0.6);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);   // tiempo 0..1, visible, dorado, destello
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iData', this.data); g.setAttribute('iCol', this.col);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uB: { value: new THREE.Vector2(W / 2, H / 2) } },
      vertexShader: 'attribute vec4 iData; attribute vec3 iCol; varying vec2 vP; varying vec4 vD; varying vec3 vC; void main(){ vP=position.xy; vD=iData; vC=iCol; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float uT; uniform vec2 uB; varying vec2 vP; varying vec4 vD; varying vec3 vC;
        void main(){
          if(vD.y<.01) discard;
          vec2 q=abs(vP)-uB+.1; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.1;
          float ang=fract(atan(vP.x,vP.y)/6.2831853);                          // 0 arriba, en el sentido del reloj
          float on=1.-smoothstep(vD.x-.004,vD.x+.004,ang);
          float line=1.-smoothstep(.035,.055,abs(d)), glow=exp(-abs(d)*13.)*.5;
          float pulse=vD.x<.25?.75+.25*sin(uT*9.):1.;
          float a=(line*mix(.16,1.,on)+glow*on)*pulse;
          float burst=vD.w; a+=burst*exp(-abs(d-(1.-burst)*.28)*16.)*1.4;       // destello al resolver
          gl_FragColor=vec4(vC*a*vD.y*(1.+vD.z*.35), clamp(line*mix(.35,1.,on),0.,1.)*vD.y);${TONE}
        }`,
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.count = 0; scene.add(this.mesh);
  }
  add(m) { const i = this.mesh.count++; this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.needsUpdate = true; return i; }
  set(i, k, vis, gold, burst, r, g, b) { const a = this.data.array, c = this.col.array; a[i * 4] = k; a[i * 4 + 1] = vis; a[i * 4 + 2] = gold; a[i * 4 + 3] = burst; c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; }
  update(t) { this.mat.uniforms.uT.value = t; this.data.needsUpdate = true; this.col.needsUpdate = true; }
}

// ---------------------------------------------------------------- resplandores (halos) en una sola llamada
export class Glows {
  constructor(max, scene) {
    const g = new THREE.PlaneGeometry(1, 1);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);   // r,g,b,tamaño
    g.setAttribute('iData', this.data);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'attribute vec4 iData; varying vec2 vUv; varying vec3 vC; void main(){ vUv=uv; vC=iData.rgb; vec4 mv=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.); mv.xy+=position.xy*iData.w; gl_Position=projectionMatrix*mv; }',
      fragmentShader: `varying vec2 vUv; varying vec3 vC; void main(){ float d=length(vUv-.5)*2.; float a=clamp(1.-d,0.,1.); a*=a; gl_FragColor=vec4(vC*a,1.);${TONE} }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.count = 0; scene.add(this.mesh);
  }
  add(x, y, z) { const i = this.mesh.count++; this.mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y, z)); this.mesh.instanceMatrix.needsUpdate = true; return i; }
  set(i, r, g, b, size) { this.data.setXYZW(i, r, g, b, size); }
  update() { this.data.needsUpdate = true; }
}

// ---------------------------------------------------------------- chorro de agua: cinta continua que sigue la parábola
const SEG = 26, _p = new THREE.Vector3(), _q = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
export class Jet {
  constructor(noise, scene) {
    const g = new THREE.BufferGeometry(), uv = [], idx = [];
    this.pos = new THREE.Float32BufferAttribute(new Float32Array((SEG + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i <= SEG; i++) { uv.push(0, i / SEG, 1, i / SEG); if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uN: { value: noise }, uK: { value: 0 }, uWarm: { value: 0.3 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D uN; uniform float uT,uK,uWarm; varying vec2 vUv;
        void main(){
          float y=vUv.y; if(y>uK) discard;
          float n=texture2D(uN,vec2(vUv.x*.22,y*1.6-uT*2.6)).g, n2=texture2D(uN,vec2(vUv.x*.5+.3,y*3.2-uT*3.4)).g;
          float x=abs(vUv.x-.5)*2.; float edge=1.-smoothstep(mix(.55,.05,y),1.,x+(n-.5)*mix(.25,1.1,y));
          float a=edge*mix(.78,.34,y)*(.62+.6*n2)*smoothstep(uK,uK-.05,y);
          vec3 c=mix(vec3(.62,.74,.86),vec3(1.0,.72,.46),uWarm*y);
          gl_FragColor=vec4(c*(.42+.5*n2),a);${TONE}
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5; scene.add(this.mesh);
    this.k = 0; this.scene = scene;
  }
  // from: boquilla; to: ventana; on: si está saliendo agua
  update(dt, t, from, to, on, cam, warm) {
    this.k = clamp(this.k + (on ? dt * 2.6 : -dt * 4), 0, 1.06);
    this.mesh.visible = this.k > 0.01; if (!this.mesh.visible) return;
    this.mat.uniforms.uT.value = t; this.mat.uniforms.uK.value = this.k; this.mat.uniforms.uWarm.value = warm;
    if (!to) return;
    const dist = from.distanceTo(to), T = dist / 19, vy = (to.y - from.y) / T + 4.9 * T, a = this.pos.array;
    for (let i = 0; i <= SEG; i++) {
      const k = i / SEG, s = k * T;
      _p.set(from.x + (to.x - from.x) * k, from.y + vy * s - 4.9 * s * s, from.z + (to.z - from.z) * k);
      _q.set(to.x - from.x, (vy - 9.8 * s) * T, to.z - from.z);                 // tangente
      _s.crossVectors(_q, _v.subVectors(cam.position, _p)).normalize().multiplyScalar(0.035 + 0.3 * k * k + 0.05 * k);
      a[i * 6] = _p.x - _s.x; a[i * 6 + 1] = _p.y - _s.y; a[i * 6 + 2] = _p.z - _s.z; a[i * 6 + 3] = _p.x + _s.x; a[i * 6 + 4] = _p.y + _s.y; a[i * 6 + 5] = _p.z + _s.z;
    }
    this.pos.needsUpdate = true;
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------- personas atrapadas (pintadas en canvas, iluminadas por el fuego de atrás)
const PEOPLE = [
  { skin: '#c98f6b', hair: '#2a1a12', cloth: '#6f7f92', long: false },
  { skin: '#8a5a3c', hair: '#120c0a', cloth: '#a8483c', long: true },
  { skin: '#d9a582', hair: '#7a4a24', cloth: '#4d7a5a', long: true },
  { skin: '#5e3c28', hair: '#0c0908', cloth: '#c0a052', long: false },
  { skin: '#cf9c78', hair: '#b9b4ac', cloth: '#5a5270', long: false },
];
function paintPerson(g, cx, top, k, P) {
  const e = (x, y, a, b, f, r = 0) => { g.fillStyle = f; g.beginPath(); g.ellipse(cx + x * k, top + y * k, a * k, b * k, r, 0, Math.PI * 2); g.fill(); };
  if (P.long) { g.fillStyle = P.hair; g.beginPath(); g.moveTo(cx - 31 * k, top + 34 * k); g.quadraticCurveTo(cx - 40 * k, top + 98 * k, cx - 30 * k, top + 118 * k); g.lineTo(cx + 30 * k, top + 118 * k); g.quadraticCurveTo(cx + 40 * k, top + 98 * k, cx + 31 * k, top + 34 * k); g.fill(); }
  // cuello, hombros y torso
  g.fillStyle = P.skin; g.fillRect(cx - 11 * k, top + 66 * k, 22 * k, 30 * k);
  g.fillStyle = P.cloth; g.beginPath(); g.moveTo(cx - 14 * k, top + 88 * k); g.quadraticCurveTo(cx - 54 * k, top + 94 * k, cx - 60 * k, top + 128 * k); g.lineTo(cx - 50 * k, top + 330 * k); g.lineTo(cx + 50 * k, top + 330 * k); g.lineTo(cx + 60 * k, top + 128 * k); g.quadraticCurveTo(cx + 54 * k, top + 94 * k, cx + 14 * k, top + 88 * k); g.quadraticCurveTo(cx, top + 104 * k, cx - 14 * k, top + 88 * k); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 3 * k; for (const [x0, x1] of [[-30, -20], [24, 14], [-4, 2]]) { g.beginPath(); g.moveTo(cx + x0 * k, top + 130 * k); g.quadraticCurveTo(cx + (x0 + x1) * k, top + 180 * k, cx + x1 * k, top + 250 * k); g.stroke(); }
  // cabeza
  e(0, 42, 27, 34, P.skin); e(-27, 45, 5, 8, P.skin); e(27, 45, 5, 8, P.skin);
  g.fillStyle = P.hair; g.beginPath(); g.moveTo(cx - 30 * k, top + 42 * k); g.quadraticCurveTo(cx - 34 * k, top + 2 * k, cx, top + 2 * k); g.quadraticCurveTo(cx + 34 * k, top + 2 * k, cx + 30 * k, top + 42 * k); g.quadraticCurveTo(cx + 24 * k, top + 22 * k, cx + 2 * k, top + 22 * k); g.quadraticCurveTo(cx - 20 * k, top + 22 * k, cx - 30 * k, top + 42 * k); g.fill();
  // cara asustada: cejas, ojos y boca abierta
  e(-10, 42, 4.6, 5, '#f2ece4'); e(10, 42, 4.6, 5, '#f2ece4'); e(-10, 43, 2.4, 2.8, '#17100c'); e(10, 43, 2.4, 2.8, '#17100c');
  g.strokeStyle = P.hair; g.lineWidth = 3 * k; g.beginPath(); g.moveTo(cx - 17 * k, top + 34 * k); g.lineTo(cx - 5 * k, top + 31 * k); g.moveTo(cx + 17 * k, top + 34 * k); g.lineTo(cx + 5 * k, top + 31 * k); g.stroke();
  e(0, 61, 7, 8, '#2a0d0a'); e(0, 65, 4.5, 3, '#8a3a34'); e(0, 51, 3, 4, 'rgba(0,0,0,.16)');
}
export function peopleAtlas() {
  // 6 columnas: 5 personas + una familia. Cada celda 256×384.
  const W = 256, H = 384, N = PEOPLE.length + 1, c = document.createElement('canvas'); c.width = W * N; c.height = H; const g = c.getContext('2d');
  PEOPLE.forEach((P, i) => paintPerson(g, W * i + W / 2, 40, 1.02, P));
  const x0 = W * PEOPLE.length; g.save(); g.beginPath(); g.rect(x0, 0, W, H); g.clip();
  paintPerson(g, x0 + 100, 34, 0.94, PEOPLE[2]);
  paintPerson(g, x0 + 188, 158, 0.68, { skin: '#d9a582', hair: '#5a3418', cloth: '#d08a34', long: true });
  paintPerson(g, x0 + 54, 206, 0.62, { skin: '#cf9870', hair: '#3a2414', cloth: '#3f7fb0', long: false }); g.restore();
  // luz: borde naranja del incendio detrás y sombra al frente (sólo sobre lo pintado)
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < N; i++) {
    const x = W * i, lin = g.createLinearGradient(x + 60, 0, x + W - 60, 0);
    lin.addColorStop(0, 'rgba(255,128,30,.85)'); lin.addColorStop(.22, 'rgba(120,36,4,.25)'); lin.addColorStop(.5, 'rgba(0,0,0,.02)'); lin.addColorStop(.78, 'rgba(120,36,4,.25)'); lin.addColorStop(1, 'rgba(255,128,30,.85)');
    g.fillStyle = lin; g.fillRect(x, 0, W, H);
    const v = g.createLinearGradient(0, 120, 0, H); v.addColorStop(0, 'rgba(10,4,2,0)'); v.addColorStop(1, 'rgba(10,4,2,.6)'); g.fillStyle = v; g.fillRect(x, 0, W, H);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, n: N, skins: [...PEOPLE.map(p => p.skin), PEOPLE[2].skin], cloths: [...PEOPLE.map(p => p.cloth), PEOPLE[2].cloth] };
}
// brazo con manga y mano; el derecho agita un trapo blanco (la señal real para que los vean)
export function armTexture(cloth, skin = '#b98363', sleeve = '#888') {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  g.lineCap = 'round';
  if (cloth) { g.fillStyle = '#e9e6dd'; g.beginPath(); g.moveTo(60, 60); g.bezierCurveTo(10, 50, 14, 8, 40, 6); g.bezierCurveTo(62, 22, 92, -4, 116, 22); g.bezierCurveTo(108, 44, 92, 62, 66, 64); g.fill(); g.strokeStyle = 'rgba(90,60,40,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(62, 58); g.quadraticCurveTo(48, 34, 38, 16); g.moveTo(66, 58); g.quadraticCurveTo(80, 36, 100, 26); g.stroke(); }
  g.strokeStyle = skin; g.lineWidth = 21; g.beginPath(); g.moveTo(64, 82); g.lineTo(64, 150); g.stroke();
  g.fillStyle = skin; g.beginPath(); g.ellipse(64, 68, 14, 18, 0, 0, 7); g.fill();
  if (!cloth) { g.lineWidth = 6; for (const a of [-.55, -.2, .15, .5]) { g.beginPath(); g.moveTo(64 + a * 14, 60); g.lineTo(64 + a * 30, 36 + Math.abs(a) * 10); g.stroke(); } }
  g.strokeStyle = sleeve; g.lineWidth = 34; g.beginPath(); g.moveTo(64, 142); g.lineTo(64, 236); g.stroke();
  g.globalCompositeOperation = 'source-atop'; const l = g.createLinearGradient(36, 0, 92, 0); l.addColorStop(0, 'rgba(255,128,30,.6)'); l.addColorStop(.4, 'rgba(40,12,2,.2)'); l.addColorStop(1, 'rgba(255,128,30,.45)'); g.fillStyle = l; g.fillRect(0, 70, 128, 186);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- personas a salvo: salen del edificio y se reúnen en la calle con su manta térmica
export class Survivors {
  constructor(max, scene, spots, door, shadow) {
    this.spots = spots; this.door = door; this.list = []; this.max = max;
    // manta: cono con pliegues; brilla con el fuego como el papel metalizado de verdad
    const pts = [[.055, 1.44], [.085, 1.41], [.15, 1.375], [.215, 1.31], [.245, 1.2], [.25, 1.0], [.262, .8], [.285, .6], [.3, .46], [.285, .45]].map(([x, y]) => new THREE.Vector2(x, y));
    const b = new THREE.LatheGeometry(pts, 32), P = b.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(z, x), low = clamp((1.36 - y) * 1.5, 0, 1);
      const front = Math.exp(-Math.pow((a - Math.PI / 2) / .3, 2)) * low * .16;                 // la manta se cierra al frente
      const k = 1 + (Math.sin(a * 9 + y * 4) * .05 + Math.sin(a * 17 - y * 9) * .035) * low - front;
      P.setXYZ(i, x * k * 1.12, y + Math.sin(a * 4 + 1) * .035 * low, z * k * .74);
    }
    b.computeVertexNormals();
    const crease = document.createElement('canvas'); crease.width = crease.height = 256; const cg = crease.getContext('2d'); cg.fillStyle = '#808080'; cg.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) { const x = rnd(0, 256), y = rnd(0, 256), v = rnd(40, 230) | 0; cg.fillStyle = `rgba(${v},${v},${v},.5)`; cg.beginPath(); cg.moveTo(x, y); cg.lineTo(x + rnd(-34, 34), y + rnd(-34, 34)); cg.lineTo(x + rnd(-34, 34), y + rnd(-34, 34)); cg.fill(); }
    const bump = new THREE.CanvasTexture(crease); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(3, 1);
    const blanket = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .5, roughness: .36, envMapIntensity: 1.5, side: THREE.DoubleSide, bumpMap: bump, bumpScale: 2.2 });
    const face = document.createElement('canvas'); face.width = 256; face.height = 128; { const g = face.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128);
      const X = 192, el = (x, y, a, b, f) => { g.fillStyle = f; g.beginPath(); g.ellipse(X + x, y, a, b, 0, 0, 7); g.fill(); };   // +z de la esfera = u 0.75
      for (const sd of [-1, 1]) { el(sd * 14, 58, 9, 6, 'rgba(60,30,20,.35)'); el(sd * 14, 59, 5.5, 3, '#f4efe8'); el(sd * 14, 59, 2.6, 2.8, '#1a120e'); g.strokeStyle = 'rgba(30,18,12,.9)'; g.lineWidth = 3; g.beginPath(); g.moveTo(X + sd * 7, 51); g.lineTo(X + sd * 21, 50); g.stroke(); el(sd * 20, 78, 8, 7, 'rgba(200,70,50,.12)'); }
      el(0, 72, 5, 4, 'rgba(60,30,20,.3)'); el(0, 86, 9, 2.6, 'rgba(120,40,35,.85)'); el(0, 104, 30, 8, 'rgba(40,20,14,.25)'); }
    const faceTex = new THREE.CanvasTexture(face); faceTex.colorSpace = THREE.SRGBColorSpace;
    const head = new THREE.SphereGeometry(.105, 20, 16); head.scale(.88, 1.2, .98); head.translate(0, 1.575, .012);
    { const neck = new THREE.CylinderGeometry(.05, .06, .14, 10, 1, true); neck.translate(0, 1.44, 0); const uv = neck.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, .1, .5); this.neck = neck; }
    const hair = new THREE.SphereGeometry(.116, 20, 12, 0, Math.PI * 2, 0, Math.PI * .5); hair.scale(.93, 1.16, 1.04); hair.rotateX(-.5); hair.translate(0, 1.592, -.008);
    const legs = mergeGeometries([-1, 1].flatMap(sd => { const l = new THREE.CylinderGeometry(.068, .056, .46, 10), sh = new THREE.BoxGeometry(.085, .07, .2); l.translate(sd * .09, .28, 0); sh.translate(sd * .095, .035, .035); return [l, sh]; }));
    const mk = (g, m) => { const i = new THREE.InstancedMesh(g, m, max); i.count = 0; i.frustumCulled = false; i.castShadow = shadow; i.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(i); return i; };
    this.parts = [mk(b, blanket), mk(mergeGeometries([head, this.neck]), new THREE.MeshStandardMaterial({ roughness: .65, map: faceTex })), mk(hair, new THREE.MeshStandardMaterial({ roughness: .85 })), mk(legs, new THREE.MeshStandardMaterial({ color: 0x1c1f28, roughness: .9 }))];
    this.o = new THREE.Object3D();
  }
  clear() { this.list.length = 0; for (const m of this.parts) m.count = 0; }
  add(t, n = 1) {
    for (let j = 0; j < n; j++) {
      if (this.list.length >= Math.min(this.max, this.spots.length)) return;
      const i = this.list.length, [x, z] = this.spots[i], kid = n > 1 && j > 0;
      this.list.push({ x: this.door[0] + rnd(-.3, .3), z: this.door[1] + rnd(-.4, .4), tx: x, tz: z, t0: t + 1.1 + j * .55, ph: rnd(0, 6), s: kid ? rnd(.62, .72) : rnd(.92, 1.03), yaw: Math.PI / 2, look: rnd(-.5, .5) });
      const sk = PEOPLE[Math.random() * PEOPLE.length | 0];
      this.parts[0].setColorAt(i, new THREE.Color(['#cfd4dc', '#c9a45a', '#d7dbe2', '#b9c0cc', '#7d3a34', '#4d5f86'][Math.random() * 6 | 0]));
      this.parts[1].setColorAt(i, new THREE.Color(sk.skin)); this.parts[2].setColorAt(i, new THREE.Color(sk.hair)); this.parts[3].setColorAt(i, new THREE.Color(1, 1, 1));
      for (const m of this.parts) { m.count = this.list.length; m.instanceColor.needsUpdate = true; }
    }
  }
  update(dt, t, fire) {
    if (!this.list.length) return; const o = this.o;
    this.list.forEach((p, i) => {
      const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz), go = t > p.t0 && d > .05;
      let bob = 0, want;
      if (go) { const v = Math.min(2.1, d * 2.4) * dt; p.x += dx / d * v; p.z += dz / d * v; bob = Math.abs(Math.sin(t * 7 + p.ph)) * .05 * Math.min(1, d); want = Math.atan2(dx, dz); }
      else want = Math.atan2(fire.x - p.x, fire.z - p.z) + p.look;            // ya a salvo, miran hacia el incendio
      let a = want - p.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); p.yaw += a * Math.min(1, dt * 5);
      o.position.set(p.x, bob, p.z); o.rotation.set(go ? .09 : Math.sin(t * .9 + p.ph) * .012, p.yaw, go ? Math.sin(t * 7 + p.ph) * .04 : 0); o.scale.setScalar(t > p.t0 - .3 ? p.s : 0.0001); o.updateMatrix();
      for (const m of this.parts) m.setMatrixAt(i, o.matrix);
    });
    for (const m of this.parts) m.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- horizonte: cielo con resplandor de ciudad y edificios lejanos con luces
export function skyline(scene) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512); sky.addColorStop(0, '#080b16'); sky.addColorStop(.5, '#121829'); sky.addColorStop(.8, '#2b2733'); sky.addColorStop(1, '#4a3428'); g.fillStyle = sky; g.fillRect(0, 0, 2048, 512);
  for (const [base, min, max, col, lit, bw] of [[512, 90, 230, '#1b1e2c', .12, .6], [512, 60, 170, '#13151f', .2, .75], [512, 30, 120, '#0b0d14', .26, 1]]) {
    let x = -10; while (x < 2048) {
      const w = rnd(26, 74) * bw, h = rnd(min, max) * (Math.random() < .12 ? 1.45 : 1); g.fillStyle = col; g.fillRect(x, base - h, w, h);
      if (Math.random() < .35) { g.fillRect(x + w * .3, base - h - 14, w * .28, 14); }                                             // tanque de agua / cuarto de máquinas
      if (Math.random() < .2) { g.fillRect(x + w * .5, base - h - 34, 2, 34); g.fillStyle = '#ff4a3a'; g.fillRect(x + w * .5 - 1, base - h - 36, 4, 4); }
      for (let yy = base - h + 6; yy < 505; yy += 6) for (let xx = x + 3; xx < x + w - 4; xx += 5) if (Math.random() < lit) { g.fillStyle = ['rgba(255,205,130,', 'rgba(255,226,180,', 'rgba(170,200,255,'][Math.random() * 3 | 0] + rnd(.15, .6) + ')'; g.fillRect(xx, yy, 2, 3); }
      x += w + rnd(-4, 6);
    }
    const mist = g.createLinearGradient(0, 260, 0, 512); mist.addColorStop(0, 'rgba(70,52,48,0)'); mist.addColorStop(1, 'rgba(86,58,44,.28)'); g.fillStyle = mist; g.fillRect(0, 0, 2048, 512);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 2;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(95, 95, 62, 48, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.position.y = 27; m.renderOrder = -10; scene.add(m);
  const top = new THREE.Mesh(new THREE.CircleGeometry(95, 32), new THREE.MeshBasicMaterial({ color: 0x080b16, fog: false, depthWrite: false })); top.rotation.x = Math.PI / 2; top.position.y = 58; top.renderOrder = -10; scene.add(top);
  return m;
}

// ---------------------------------------------------------------- reflejo del incendio en la calle mojada
export function wetGlow(noise, scene) {
  const g = new THREE.PlaneGeometry(17, 22); g.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uN: { value: noise }, uK: { value: .5 } },
    vertexShader: 'varying vec3 vW; varying vec2 vUv; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D uN; uniform float uT,uK; varying vec3 vW; varying vec2 vUv;
      void main(){
        float pud=smoothstep(.42,.72,texture2D(uN,vW.xz*.045).r);                    // charcos
        float rip=texture2D(uN,vec2(vW.x*.09+uT*.05,vW.z*.42)).g;                    // rizos alargados hacia el edificio
        float fl=.78+.22*texture2D(uN,vec2(uT*.4,.3)).r;
        float e=smoothstep(0.,.3,vUv.y)*smoothstep(1.,.7,vUv.y)*smoothstep(1.,.45,vUv.x)*smoothstep(0.,.04,vUv.x);
        float a=e*(.18+pud*.95)*(.35+rip)*fl*uK;
        gl_FragColor=vec4(vec3(1.0,.33,.06)*a*.62,1.);${TONE}
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(g, mat); m.position.set(15.3, .015, -.4); m.renderOrder = 1; scene.add(m);
  return { mesh: m, set(t, k) { mat.uniforms.uT.value = t; mat.uniforms.uK.value = k; } };
}

// ---------------------------------------------------------------- cinta de la línea de fuego
export function fireLineTape(scene, a, b, shadow) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#e9c31c'; g.fillRect(0, 0, 1024, 64); g.fillStyle = '#15120a'; g.font = '900 34px "Barlow C","Arial Narrow",Arial,sans-serif'; g.textBaseline = 'middle'; g.fillText('FIRE LINE — DO NOT CROSS   ◆   FIRE LINE — DO NOT CROSS   ◆', 14, 35);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = 30, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) { const k = i / n, sag = Math.sin(k * Math.PI) * .13, x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k; pos.push(x, .99 - sag, z, x, .87 - sag, z); uv.push(k * len / 2.1, 1, k * len / 2.1, 0); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const tape = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: .45, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .1 })); scene.add(tape);
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(.028, .028, 1.05, 8).translate(0, .52, 0), new THREE.MeshStandardMaterial({ color: 0xd8641a, roughness: .5 }), 2);
  [a, b].forEach((p, i) => post.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p[0], 0, p[1]))); post.castShadow = shadow; scene.add(post);
  return [tape, post];
}
