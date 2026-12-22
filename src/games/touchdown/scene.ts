/* Touchdown's 3D view (plain three.js).

   The ground is nested square rings of grids around the lander, each twice as coarse as the one
   inside it (a clipmap): half a metre between points under the lander, 64 m at the horizon. Its
   colour is the world rendered in Blender from above with the sun's real shadows; on top, relief
   finer than that render (from the same height function the physics uses, and from Poly Haven's
   scanned ground) is lit here, so the ground stays sharp all the way down to the footpads.

   The lander and the rocks are lit by the same sun and throw real shadows (a shadow map that
   follows the lander onto a see-through copy of the nearest rings). The engine lights the ground,
   blows dust (flat and fast in vacuum, billowing on Mars), and a crash throws debris. No React. */
import * as THREE from "three";
import { REGION, WORLDS, type LanderSpec } from "./config";
import type { Run } from "./run";
import type { Terrain } from "./terrain";
import type { WorldArt } from "./art";
import { Exhaust } from "./exhaust";

const G = 64; // cells across one ring
const ZONE_COLOR = new THREE.Color(0x5ef0c8);

/** chase: behind the lander; hull: bolted to its side; probe: straight down from under it;
    orbit: the control centre overhead, through a long lens */
export type CamMode = "chase" | "hull" | "probe" | "orbit";
/** how far off the orbiter's camera is (m): far enough that the picture is nearly flat */
const ORBIT_D = 1800;
/** what the HUD needs from the view each frame */
export type Screen = { zx: number; zy: number; zOn: boolean; zBehind: boolean; lx: number; ly: number };

/* ---------------- ground ---------------- */

const groundVert = /* glsl */ `
attribute vec3 bn;
varying vec3 vW;
varying vec3 vN;
varying vec3 vB;
void main() {
  vW = position;
  vN = normal;
  vB = bn;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const groundFrag = /* glsl */ `
uniform sampler2D uGround;
uniform sampler2D uDetail;
uniform vec3 uSun;
uniform float uAmb;
uniform float uExposure;
uniform vec4 uZone;      // x, z, radius, time
uniform vec3 uBelow;     // x, z, on
uniform vec4 uEngine;    // position, strength
uniform vec3 uEngineCol;
uniform vec4 uFlash;     // position, strength
uniform vec4 uBlast;     // where the exhaust hits: x, z, strength, reach
uniform vec3 uBlastCol;
uniform vec3 uHaze;
uniform float uHazeD;
uniform float uDetailOn;
uniform float uZoom;     // a long lens brings the ground this much nearer
varying vec3 vW;
varying vec3 vN;
varying vec3 vB;

float hash(vec3 p) {
  p = fract(p * 0.3183 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float lit(vec3 n) { return max(dot(n, uSun), 0.0) + uAmb; }

vec3 bump(vec3 n, vec4 d, float k) {
  vec2 t = (d.rg * 2.0 - 1.0) * k;
  return normalize(vec3(n.x + t.x, n.y, n.z + t.y));
}

// the detail picture twice: as it is and turned and scaled, mixed by a slow pattern, so its repeat
// doesn't show. (The turned copy's slopes are turned back.)
const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
vec4 detail(vec2 p, float m) {
  vec4 a = texture2D(uDetail, p);
  vec4 b = texture2D(uDetail, TURN * p * 0.79 + 0.5);
  b.rg = ((b.rg * 2.0 - 1.0) * TURN) * 0.5 + 0.5;
  return mix(a, b, m);
}

void main() {
  vec2 uv = vec2(vW.x / ${REGION.toFixed(1)}, 1.0 - vW.z / ${REGION.toFixed(1)});
  vec3 col = texture2D(uGround, uv).rgb * uExposure;
  vec3 N = normalize(vN);
  vec3 B = normalize(vB);
  float base = lit(B);
  // relief finer than the picture: light it here, relative to how the picture lit the smooth ground
  float k = clamp(lit(N) / base, 0.3, 2.2);
  float dist = distance(cameraPosition, vW) * uZoom;
  if (uDetailOn > 0.5) {
    float m = smoothstep(0.32, 0.68, texture2D(uDetail, vW.xz / 71.0 + 0.21).b);
    float f1 = 1.0 - smoothstep(18.0, 140.0, dist);
    float f2 = 1.0 - smoothstep(90.0, 700.0, dist);
    if (f2 > 0.0) {
      vec4 d2 = detail(vW.xz / 13.0 + 0.37, 1.0 - m);
      float k2 = clamp(lit(bump(N, d2, 0.9)) / lit(N), 0.35, 1.9) * (0.55 + d2.b * 0.9);
      k *= mix(1.0, k2, f2 * 0.8);
    }
    if (f1 > 0.0) {
      vec4 d1 = detail(vW.xz / 2.6, m);
      float k1 = clamp(lit(bump(N, d1, 1.2)) / lit(N), 0.3, 2.0) * (0.5 + d1.b);
      k *= mix(1.0, k1, f1);
    }
  }
  col *= k;
  // a sheet of dust racing outwards from under the exhaust, in streaks
  if (uBlast.z > 0.01) {
    vec2 b = vW.xz - uBlast.xy;
    float r = length(b);
    if (r < uBlast.w * 4.0) {
      vec2 way = b / max(r, 0.01);
      float n = noise(vec3(way * 11.0 + 20.0, 50.0 + r * 0.42 - mod(uZone.w, 40.0) * 5.0)) * 0.65 + noise(vec3(way * 27.0 + 40.0, 90.0 + r * 0.8 - mod(uZone.w, 40.0) * 9.0)) * 0.35;
      float sheet = smoothstep(0.25, 0.8, n) * smoothstep(0.3, 2.5, r) * exp(-r / uBlast.w);
      col = mix(col, uBlastCol * (0.55 + 0.9 * n), clamp(sheet * uBlast.z, 0.0, 0.9));
    }
  }
  // the engine and a crash light up the ground near them
  vec3 e = uEngine.xyz - vW;
  float de = dot(e, e);
  col += uEngineCol * uEngine.w * max(dot(N, normalize(e)), 0.0) / (1.0 + de * 0.06);
  vec3 fl = uFlash.xyz - vW;
  col += vec3(1.0, 0.72, 0.42) * uFlash.w * max(dot(N, normalize(fl)), 0.0) / (1.0 + dot(fl, fl) * 0.01);
  // the landing zone, drawn on the ground like a guidance display: ring, bullseye, centre
  float w = max(0.18, dist * 0.0035);
  float dz = length(vW.xz - uZone.xy);
  float ring = 1.0 - smoothstep(0.0, w, abs(dz - uZone.z));
  float bull = (1.0 - smoothstep(0.0, w * 0.8, abs(dz - uZone.z / 3.0))) * step(0.5, fract(atan(vW.z - uZone.y, vW.x - uZone.x) * 3.82));
  vec2 c = abs(vW.xz - uZone.xy);
  float cross = (1.0 - smoothstep(0.0, w * 0.8, min(c.x, c.y))) * step(dz, uZone.z * 0.12);
  float pulse = 0.75 + 0.25 * sin(uZone.w * 3.0);
  float zone = max(ring * pulse, max(bull * 0.85, cross));
  col = mix(col, vec3(${ZONE_COLOR.r.toFixed(3)}, ${ZONE_COLOR.g.toFixed(3)}, ${ZONE_COLOR.b.toFixed(3)}), zone * 0.8);
  // straight below the lander: a small reticle
  if (uBelow.z > 0.5) {
    float db = length(vW.xz - uBelow.xy);
    float wb = max(0.12, dist * 0.003);
    float r = (1.0 - smoothstep(0.0, wb, abs(db - 1.4))) + (1.0 - smoothstep(0.0, wb, abs(db - 0.25)));
    col = mix(col, vec3(1.0, 0.85, 0.4), clamp(r, 0.0, 1.0) * 0.75);
  }
  // air (Mars): distance fades into the haze
  if (uHazeD > 0.0) col = mix(col, uHaze, 1.0 - exp(-dist * uHazeD));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

class Ring {
  readonly s: number;
  cx = NaN;
  cz = NaN;
  geo: THREE.BufferGeometry;
  mesh: THREE.Mesh;
  shadow: THREE.Mesh | null = null;
  private pos: Float32Array;
  private nor: Float32Array;
  private bn: Float32Array;
  private idx: Uint32Array;
  private hf = new Float32Array((G + 3) * (G + 3));
  private hb = new Float32Array((G + 3) * (G + 3));
  private hole = "";

  constructor(s: number, mat: THREE.Material) {
    this.s = s;
    const n = (G + 1) * (G + 1);
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    this.bn = new Float32Array(n * 3);
    this.idx = new Uint32Array(G * G * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("normal", new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("bn", new THREE.BufferAttribute(this.bn, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  /** heights and normals around (cx, cz); `edge`: there is a coarser ring outside */
  build(T: Terrain, cx: number, cz: number, edge: boolean) {
    this.cx = cx;
    this.cz = cz;
    const s = this.s;
    const x0 = cx - (G / 2) * s;
    const z0 = cz - (G / 2) * s;
    const W = G + 3;
    // one sample more all round, for the normals at the edge
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        const x = x0 + (i - 1) * s;
        const z = z0 + (j - 1) * s;
        this.hf[j * W + i] = T.h(x, z);
        this.hb[j * W + i] = T.base(x, z);
      }
    // where the next ring out takes over, every other point sits on its straight edge (no cracks)
    if (edge) {
      const fix = (a: number, b: number, c: number) => (this.hf[b] = (this.hf[a] + this.hf[c]) / 2);
      for (let k = 1; k < G; k += 2) {
        fix(1 * W + k, 1 * W + k + 1, 1 * W + k + 2);
        fix((G + 1) * W + k, (G + 1) * W + k + 1, (G + 1) * W + k + 2);
        fix(k * W + 1, (k + 1) * W + 1, (k + 2) * W + 1);
        fix(k * W + G + 1, (k + 1) * W + G + 1, (k + 2) * W + G + 1);
      }
    }
    let v = 0;
    for (let j = 1; j <= G + 1; j++)
      for (let i = 1; i <= G + 1; i++, v += 3) {
        const c = j * W + i;
        this.pos[v] = x0 + (i - 1) * s;
        this.pos[v + 1] = this.hf[c];
        this.pos[v + 2] = z0 + (j - 1) * s;
        let dx = this.hf[c + 1] - this.hf[c - 1];
        let dz = this.hf[c + W] - this.hf[c - W];
        let l = Math.hypot(dx, 2 * s, dz);
        this.nor[v] = -dx / l;
        this.nor[v + 1] = (2 * s) / l;
        this.nor[v + 2] = -dz / l;
        dx = this.hb[c + 1] - this.hb[c - 1];
        dz = this.hb[c + W] - this.hb[c - W];
        l = Math.hypot(dx, 2 * s, dz);
        this.bn[v] = -dx / l;
        this.bn[v + 1] = (2 * s) / l;
        this.bn[v + 2] = -dz / l;
      }
    for (const a of ["position", "normal", "bn"]) (this.geo.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }

  /** the triangles, leaving out the square the finer ring covers */
  cut(inner: { x0: number; z0: number; x1: number; z1: number } | null) {
    // (the hole moves when either ring moves)
    const key = `${this.cx},${this.cz}:${inner ? `${inner.x0},${inner.z0}` : "-"}`;
    if (key === this.hole && this.hole !== "") return;
    this.hole = key;
    const s = this.s;
    const x0 = this.cx - (G / 2) * s;
    const z0 = this.cz - (G / 2) * s;
    let n = 0;
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        if (inner) {
          const x = x0 + (i + 0.5) * s;
          const z = z0 + (j + 0.5) * s;
          if (x > inner.x0 && x < inner.x1 && z > inner.z0 && z < inner.z1) continue;
        }
        const a = j * (G + 1) + i;
        const b = a + 1;
        const c = a + G + 1;
        const d = c + 1;
        this.idx[n++] = a;
        this.idx[n++] = c;
        this.idx[n++] = b;
        this.idx[n++] = b;
        this.idx[n++] = c;
        this.idx[n++] = d;
      }
    this.geo.setDrawRange(0, n);
    (this.geo.index as THREE.BufferAttribute).needsUpdate = true;
  }

  get extent() {
    const h = (G / 2) * this.s;
    return { x0: this.cx - h, z0: this.cz - h, x1: this.cx + h, z1: this.cz + h };
  }

  dirty() {
    this.hole = "";
    this.cx = NaN;
  }
}

/* ---------------- particles ---------------- */

const partVert = /* glsl */ `
attribute float size;
attribute vec4 tint;
varying vec4 vTint;
uniform float uScale;
void main() {
  vTint = tint;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
  // judged as if nearer by its own size, so the ground doesn't slice a flat puff in half
  vec4 near = projectionMatrix * vec4(mv.xy, min(mv.z + size * 0.7, mv.z * 0.3), 1.0);
  gl_Position.z = near.z / near.w * gl_Position.w;
}`;
const partFrag = /* glsl */ `
varying vec4 vTint;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float a = (1.0 - r);
  gl_FragColor = vec4(vTint.rgb, vTint.a * a * a);
  #include <colorspace_fragment>
}`;

type Part = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grow: number; r: number; g: number; b: number; a: number; drag: number; grav: number; lift: number };

class Particles {
  points: THREE.Points;
  private p: Part[];
  private pos: Float32Array;
  private size: Float32Array;
  private tint: Float32Array;
  private next = 0;
  mat: THREE.ShaderMaterial;
  constructor(n: number, additive: boolean) {
    this.p = Array.from({ length: n }, () => ({ x: 0, y: -1e5, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1, grow: 0, r: 1, g: 1, b: 1, a: 1, drag: 0, grav: 0, lift: 0 }));
    this.pos = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.tint = new Float32Array(n * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("tint", new THREE.BufferAttribute(this.tint, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: partVert,
      fragmentShader: partFrag,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }
  spawn(): Part {
    const q = this.p[this.next];
    this.next = (this.next + 1) % this.p.length;
    return q;
  }
  update(dt: number, ground: (x: number, z: number) => number) {
    for (let i = 0; i < this.p.length; i++) {
      const q = this.p[i];
      if (q.life > 0) {
        q.life -= dt;
        const k = Math.max(0, 1 - q.drag * dt);
        q.vx *= k;
        q.vz *= k;
        q.vy = q.vy * k - q.grav * dt + q.lift * dt;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.z += q.vz * dt;
        q.size += q.grow * dt;
        if (q.grav > 0) {
          const gy = ground(q.x, q.z);
          if (q.y < gy) {
            q.y = gy;
            q.vy = Math.abs(q.vy) * 0.2;
            q.vx *= 0.6;
            q.vz *= 0.6;
          }
        }
      }
      const on = q.life > 0;
      this.pos[i * 3] = q.x;
      this.pos[i * 3 + 1] = on ? q.y : -1e5;
      this.pos[i * 3 + 2] = q.z;
      this.size[i] = q.size;
      const t = on ? q.life / q.max : 0;
      this.tint[i * 4] = q.r;
      this.tint[i * 4 + 1] = q.g;
      this.tint[i * 4 + 2] = q.b;
      this.tint[i * 4 + 3] = q.a * Math.min(1, t * 2.2) * Math.min(1, (1 - t) * 8 + 0.15);
    }
    const g = this.points.geometry;
    for (const a of ["position", "size", "tint"]) (g.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() {
    for (const q of this.p) q.life = 0;
  }
}

/** a soft round glow, for the sun and the engine */
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.12, "rgba(255,255,255,0.85)");
  r.addColorStop(0.3, "rgba(255,255,255,0.22)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** until its model has loaded: a lander drawn from boxes and cylinders */
export function standInLander(spec: LanderSpec): THREE.Group {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8a640, metalness: 0.9, roughness: 0.35 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: 0.6, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(spec.bodyR, spec.bodyR, spec.height * 0.45, 8), gold);
  body.position.y = spec.clearance + spec.height * 0.25;
  g.add(body);
  for (let i = 0; i < spec.feet; i++) {
    const a = (i / spec.feet) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), grey);
    const fx = Math.cos(a) * spec.footR;
    const fz = Math.sin(a) * spec.footR;
    const top = new THREE.Vector3(Math.cos(a) * spec.bodyR * 0.9, spec.clearance + spec.height * 0.2, Math.sin(a) * spec.bodyR * 0.9);
    const foot = new THREE.Vector3(fx, 0.08, fz);
    leg.position.copy(top).add(foot).multiplyScalar(0.5);
    leg.scale.y = top.distanceTo(foot);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
    g.add(leg);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.1, 10), grey);
    pad.position.copy(foot);
    g.add(pad);
  }
  return g;
}

/* ---------------- the view ---------------- */

export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 1, 0.3, 30000);
  screen: Screen = { zx: 0, zy: 0, zOn: false, zBehind: false, lx: 0, ly: 0 };
  private lite: boolean;
  private rings: Ring[] = [];
  private groundMat: THREE.ShaderMaterial;
  private shadowMat: THREE.ShadowMaterial;
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private fill = new THREE.HemisphereLight(0xffffff, 0x000000, 0.2);
  private lander: THREE.Group | null = null;
  private landerSpec: LanderSpec | null = null;
  private landerRoot = new THREE.Group();
  private exhaust: Exhaust;
  /** where the exhaust meets the ground, and the ground's normal there */
  private hit = new THREE.Vector3();
  private hitN = new THREE.Vector3(0, 1, 0);
  private lastLean = { x: 0, z: 0 };
  private lastMode: CamMode = "chase";
  /** the orbiter's lens: half the width of ground it frames (m) */
  private frameHalf = NaN;
  private pixels = 600;
  private dust: Particles;
  private glow: Particles;
  private debris: THREE.InstancedMesh;
  private bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; w: number }[] = [];
  private rocks: THREE.InstancedMesh[] = [];
  private rockScale: number[] = [];
  private rockAt = { x: NaN, z: NaN };
  private stars: THREE.Points;
  private sunSprite: THREE.Sprite;
  private planet: THREE.Sprite;
  private sky: THREE.Mesh | null = null;
  private world = -1;
  private terrain: Terrain | null = null;
  private yaw = 0;
  private flash = 0;
  private crashedSeen = false;
  private time = 0;
  private glowTex = glowTexture();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private m4 = new THREE.Matrix4();
  /** what the lander's metal reflects: black sky (or Mars's), the lit ground below */
  private env: THREE.WebGLRenderTarget | null = null;

  constructor(canvas: HTMLCanvasElement, lite: boolean) {
    this.lite = lite;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (!lite) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.scene.background = new THREE.Color(0x000000);

    this.groundMat = new THREE.ShaderMaterial({
      vertexShader: groundVert,
      fragmentShader: groundFrag,
      uniforms: {
        uGround: { value: null },
        uDetail: { value: null },
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uAmb: { value: 0.08 },
        uExposure: { value: 1 },
        uZone: { value: new THREE.Vector4() },
        uBelow: { value: new THREE.Vector3() },
        uEngine: { value: new THREE.Vector4() },
        uEngineCol: { value: new THREE.Color(1, 0.75, 0.5) },
        uFlash: { value: new THREE.Vector4() },
        uBlast: { value: new THREE.Vector4() },
        uBlastCol: { value: new THREE.Color() },
        uHaze: { value: new THREE.Color() },
        uHazeD: { value: 0 },
        uDetailOn: { value: lite ? 0 : 1 },
        uZoom: { value: 1 },
      },
    });
    this.shadowMat = new THREE.ShadowMaterial({ opacity: 0.85, depthWrite: false });
    const levels = lite ? 7 : 9;
    const s0 = lite ? 1 : 0.5;
    for (let k = 0; k < levels; k++) {
      const r = new Ring(s0 * 2 ** k, this.groundMat);
      this.scene.add(r.mesh);
      if (!lite && k < 5) {
        r.shadow = new THREE.Mesh(r.geo, this.shadowMat);
        r.shadow.receiveShadow = true;
        r.shadow.frustumCulled = false;
        r.shadow.renderOrder = 1;
        this.scene.add(r.shadow);
      }
      this.rings.push(r);
    }

    this.sun.castShadow = !lite;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target, this.fill);

    this.exhaust = new Exhaust(lite, this.glowTex);
    this.landerRoot.add(this.exhaust.group);
    this.scene.add(this.landerRoot);

    this.dust = new Particles(lite ? 260 : 800, false);
    this.glow = new Particles(lite ? 60 : 160, true);
    this.scene.add(this.dust.points, this.glow.points);

    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xc9a450, metalness: 0.8, roughness: 0.4 }), 28);
    this.debris.count = 0;
    this.debris.castShadow = !lite;
    this.debris.frustumCulled = false;
    this.scene.add(this.debris);

    // stars: fixed on the sky, moved with the camera
    const n = lite ? 900 : 2600;
    const sp = new Float32Array(n * 3);
    const sc = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      sp.set([Math.cos(a) * r * 9000, u * 9000, Math.sin(a) * r * 9000], i * 3);
      const b = 0.25 + Math.random() ** 6 * 0.9;
      sc.set([b, b * (0.92 + Math.random() * 0.08), b * (0.9 + Math.random() * 0.12)], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    sg.setAttribute("color", new THREE.BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false, fog: false }));
    this.stars.frustumCulled = false;
    this.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xfff4e0, depthWrite: false, fog: false, transparent: true, blending: THREE.AdditiveBlending }));
    this.planet = new THREE.Sprite(new THREE.SpriteMaterial({ depthWrite: false, fog: false, transparent: true }));
    this.scene.add(this.stars, this.sunSprite, this.planet);
  }

  setSize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pixels = h * dpr;
  }

  /** the world's ground, light and sky */
  setWorld(world: number, art: WorldArt, terrain: Terrain) {
    const W = WORLDS[world];
    this.terrain = terrain;
    this.world = world;
    const u = this.groundMat.uniforms;
    u.uGround.value = art.ground;
    u.uDetail.value = art.detail;
    const sun = new THREE.Vector3(...W.sun).normalize();
    u.uSun.value.copy(sun);
    u.uAmb.value = W.id === "mars" ? 0.18 : 0.04;
    u.uExposure.value = W.id === "moon" ? 1.05 : 1;
    u.uHaze.value.set(W.haze);
    u.uHazeD.value = W.hazeDensity;
    u.uBlastCol.value.set(W.dust).multiplyScalar(W.id === "moon" ? 1.7 : 1.15);
    u.uEngineCol.value.setRGB(1, W.drag > 0 ? 0.68 : 0.82, W.drag > 0 ? 0.42 : 0.66);
    this.exhaust.light.color.copy(u.uEngineCol.value);
    this.sun.color.set(W.sunColor);
    this.sun.intensity = W.sunPower;
    this.fill.color.set(W.fill);
    this.fill.groundColor.set(W.dust);
    this.fill.intensity = W.fillPower;
    this.shadowMat.opacity = W.shade;
    this.scene.fog = W.hazeDensity > 0 ? new THREE.FogExp2(W.haze, W.hazeDensity) : null;
    for (const r of this.rings) r.dirty();
    this.rockAt.x = NaN;
    for (const m of this.rocks) m.material instanceof THREE.MeshStandardMaterial && m.material.color.set(W.rockTint);
    // sky: black with stars, or Mars's dusty daylight
    this.stars.visible = W.id !== "mars";
    if (this.sky) {
      this.scene.remove(this.sky);
      this.sky.geometry.dispose();
      (this.sky.material as THREE.Material).dispose();
      this.sky = null;
    }
    if (W.id === "mars") {
      this.sky = new THREE.Mesh(
        new THREE.SphereGeometry(9500, 32, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          fog: false,
          uniforms: { uSun: { value: sun } },
          vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
          fragmentShader: /* glsl */ `
            uniform vec3 uSun; varying vec3 vD;
            void main(){
              float up = clamp(vD.y, 0.0, 1.0);
              vec3 c = mix(vec3(0.86, 0.66, 0.5), vec3(0.5, 0.36, 0.27), pow(up, 0.6));
              float s = max(dot(normalize(vD), uSun), 0.0);
              c += vec3(0.55, 0.62, 0.7) * pow(s, 18.0) * 0.5 + vec3(1.0, 0.95, 0.9) * pow(s, 400.0);
              gl_FragColor = vec4(c, 1.0);
              #include <colorspace_fragment>
            }`,
        }),
      );
      this.sky.frustumCulled = false;
      this.sky.renderOrder = -1;
      this.scene.add(this.sky);
      this.scene.background = new THREE.Color(W.haze);
    } else this.scene.background = new THREE.Color(0x000000);
    this.sunSprite.visible = W.id !== "mars";
    this.planet.visible = !!(W.planet && art.planet);
    if (W.planet && art.planet) {
      (this.planet.material as THREE.SpriteMaterial).map = art.planet;
      (this.planet.material as THREE.SpriteMaterial).needsUpdate = true;
    }
    this.dust.clear();
    this.glow.clear();
    this.makeEnv(W);
  }

  private makeEnv(W: (typeof WORLDS)[number]) {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const sc = new THREE.Scene();
    const sky = new THREE.Color(W.id === "mars" ? 0x8a6450 : 0x020203).convertSRGBToLinear();
    const flat = new THREE.Color(W.dust).convertSRGBToLinear().multiplyScalar(W.sunPower * 0.12);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { uSky: { value: sky }, uGround: { value: flat }, uSun: { value: new THREE.Vector3(...W.sun).normalize() } },
      vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uSun; varying vec3 vD;
        void main(){
          float y = vD.y;
          vec3 c = y > 0.0 ? mix(uGround * 0.5, uSky, smoothstep(0.0, 0.25, y)) : uGround * (0.7 + 0.3 * smoothstep(-1.0, -0.1, y));
          c += vec3(1.0, 0.97, 0.9) * pow(max(dot(vD, uSun), 0.0), 600.0) * 30.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat);
    sc.add(ball);
    this.env?.dispose();
    this.env = pm.fromScene(sc, 0);
    pm.dispose();
    ball.geometry.dispose();
    mat.dispose();
    this.shine();
  }

  /** give the lander's materials the world's reflections */
  private shine() {
    const e = this.env?.texture ?? null;
    this.lander?.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        if (m instanceof THREE.MeshStandardMaterial && m.envMap !== e) {
          m.envMap = e;
          m.needsUpdate = true;
        }
    });
  }

  setRocks(model: THREE.Group | null) {
    for (const m of this.rocks) {
      this.scene.remove(m);
      m.dispose();
    }
    this.rocks = [];
    this.rockScale = [];
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    model?.traverse((o) => {
      if (o instanceof THREE.Mesh && geos.length < 4) {
        const g = (o.geometry as THREE.BufferGeometry).clone();
        g.computeBoundingSphere();
        geos.push(g);
        const m = (o.material as THREE.MeshStandardMaterial).clone();
        m.color.set(this.world >= 0 ? WORLDS[this.world].rockTint : 0xffffff);
        mats.push(m);
      }
    });
    while (geos.length < 4) {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const p = g.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const k = 0.75 + Math.sin(p.getX(i) * 5 + geos.length) * Math.cos(p.getZ(i) * 4) * 0.2;
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
      }
      g.computeVertexNormals();
      g.computeBoundingSphere();
      geos.push(g);
      mats.push(new THREE.MeshStandardMaterial({ color: this.world >= 0 ? WORLDS[this.world].rockTint : 0x999999, roughness: 0.95 }));
    }
    for (let k = 0; k < 4; k++) {
      const m = new THREE.InstancedMesh(geos[k], mats[k], this.lite ? 180 : 700);
      m.count = 0;
      m.castShadow = !this.lite;
      m.frustumCulled = false;
      this.rocks.push(m);
      this.rockScale.push(1 / (geos[k].boundingSphere?.radius || 1));
      this.scene.add(m);
    }
    this.rockAt.x = NaN;
  }

  setLander(model: THREE.Group, spec: LanderSpec) {
    if (this.lander) this.landerRoot.remove(this.lander);
    this.lander = model;
    this.landerSpec = spec;
    model.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = !this.lite;
        o.receiveShadow = false;
      }
    });
    this.landerRoot.add(model);
    this.shine();
    this.exhaust.setNozzles(spec.nozzles);
    this.crashedSeen = false;
    this.debris.count = 0;
    this.bits = [];
  }

  /** a new flight: forget the last one's dust and wreck */
  reset() {
    this.dust.clear();
    this.glow.clear();
    this.debris.count = 0;
    this.bits = [];
    this.crashedSeen = false;
    this.flash = 0;
    this.lastLean.x = this.lastLean.z = 0;
    if (this.lander) this.lander.visible = true;
    this.yaw = NaN;
    this.camera.position.set(NaN, NaN, NaN);
  }

  /** which way the camera faces across the ground (radians; 0 is towards -z), for the stick */
  get heading() {
    return Number.isNaN(this.yaw) ? 0 : this.yaw;
  }

  private updateRings(T: Terrain, fx: number, fz: number) {
    const R = this.rings;
    for (let k = 0; k < R.length; k++) {
      const s2 = R[k].s * 2;
      const cx = Math.round(fx / s2) * s2;
      const cz = Math.round(fz / s2) * s2;
      if (cx !== R[k].cx || cz !== R[k].cz) R[k].build(T, cx, cz, k < R.length - 1);
    }
    for (let k = 0; k < R.length; k++) R[k].cut(k ? R[k - 1].extent : null);
  }

  private updateRocks(T: Terrain, fx: number, fz: number, alt: number) {
    if (alt > 420) {
      for (const m of this.rocks) m.count = 0;
      this.rockAt.x = NaN;
      return;
    }
    if (Math.hypot(fx - this.rockAt.x, fz - this.rockAt.z) < 6) return;
    this.rockAt.x = fx;
    this.rockAt.z = fz;
    const reach = this.lite ? 80 : 140;
    const cap = this.rocks[0]?.instanceMatrix.count ?? 0;
    const n = [0, 0, 0, 0];
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    T.rocks(fx - reach, fz - reach, fx + reach, fz + reach, (r) => {
      const m = this.rocks[r.kind];
      if (!m || n[r.kind] >= cap) return;
      const k = r.r * this.rockScale[r.kind] * 1.15;
      p.set(r.x, T.h(r.x, r.z) - r.r * 0.22, r.z);
      s.set(k, k, k);
      this.q.setFromEuler(new THREE.Euler(Math.sin(r.turn * 3) * 0.25, r.turn, Math.cos(r.turn * 5) * 0.25));
      this.m4.compose(p, this.q, s);
      m.setMatrixAt(n[r.kind]++, this.m4);
    });
    this.rocks.forEach((m, i) => {
      m.count = n[i];
      m.instanceMatrix.needsUpdate = true;
    });
  }

  /** how strongly the exhaust scours the ground, 0..1: bigger engines reach it from higher up */
  private blast(run: Run) {
    const L = run.lander;
    if (L.throttle < 0.08 || L.state === "crashed") return 0;
    const reach = 26 * Math.sqrt(L.spec.thrust / 12000);
    const far = this.hit.distanceTo(this.landerRoot.position);
    return L.throttle * Math.max(0, 1 - far / reach) ** 1.4;
  }

  /** dust kicked up by the engine near the ground, from where the exhaust hits it */
  private kick(run: Run, dt: number, power: number) {
    if (power <= 0.01) return;
    const L = run.lander;
    const W = WORLDS[run.world];
    const T = run.terrain;
    const air = W.drag > 0;
    const n = Math.min(40, power * dt * (this.lite ? 120 : 360));
    // sunlit dust: brighter than the ground it came from where there is no air
    const col = new THREE.Color(W.dust).multiplyScalar(W.id === "moon" ? 1.6 : 1);
    // a leaning engine throws the dust the way its exhaust points
    const ax = L.axis();
    for (let i = 0; i < n; i++) {
      const q = this.dust.spawn();
      const a = Math.random() * Math.PI * 2;
      const r = 1 + Math.random() * 2.2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      q.x = this.hit.x + cx * r;
      q.z = this.hit.z + cz * r;
      q.y = T.h(q.x, q.z) + 0.15;
      const v = (air ? 7 + Math.random() * 11 : 20 + Math.random() * 32) * (0.4 + power) * Math.max(0.25, 1 - (cx * ax.x + cz * ax.z) * 1.6);
      q.vx = cx * v;
      q.vz = cz * v;
      q.vy = air ? 0.5 + Math.random() * 2.5 : v * (0.01 + Math.random() * 0.05);
      q.max = q.life = air ? 1.8 + Math.random() * 2.2 : 0.7 + Math.random() * 0.6;
      q.size = air ? 1.5 + Math.random() * 2 : 0.5 + Math.random() * 0.8;
      q.grow = air ? 2.4 : 1.4;
      q.r = col.r;
      q.g = col.g;
      q.b = col.b;
      q.a = air ? 0.32 : 0.34;
      q.drag = air ? 1.2 : 0;
      q.grav = 0;
      q.lift = air ? 0.6 : 0;
    }
  }

  /** the small thrusters: short white puffs, for the side push and whenever the lander turns */
  private puffs(run: Run, dt: number) {
    const L = run.lander;
    const S = L.spec;
    const lx = (L.tx - this.lastLean.x) / Math.max(dt, 1e-3);
    const lz = (L.tz - this.lastLean.z) / Math.max(dt, 1e-3);
    this.lastLean.x = L.tx;
    this.lastLean.z = L.tz;
    if (L.state !== "flying" || L.fuel <= 0 || dt <= 0) return;
    const jet = (dx: number, dz: number, y: number, out: number, k: number) => {
      const l = Math.hypot(dx, dz);
      if (l < 0.05) return;
      const x = dx / l;
      const z = dz / l;
      const want = k * dt * (this.lite ? 70 : 150);
      const n = Math.floor(want + Math.random());
      const at = L.toWorld({ x: x * out, y, z: z * out }, { x: 0, y: 0, z: 0 });
      for (let i = 0; i < n; i++) {
        const q = this.glow.spawn();
        const v = 9 + Math.random() * 7;
        q.vx = L.v.x + x * v + (Math.random() - 0.5) * 2.5;
        q.vy = L.v.y + (Math.random() - 0.5) * 2.5;
        q.vz = L.v.z + z * v + (Math.random() - 0.5) * 2.5;
        const f = Math.random() * dt;
        q.x = at.x + x * v * f;
        q.y = at.y;
        q.z = at.z + z * v * f;
        q.max = q.life = 0.12 + Math.random() * 0.1;
        q.size = 0.16;
        q.grow = 5;
        q.r = 0.85;
        q.g = 0.92;
        q.b = 1;
        q.a = 0.3;
        q.drag = q.grav = q.lift = 0;
      }
    };
    // the push is the other way from the gas
    if (S.rcs > 0) jet(-L.side.x, -L.side.z, 1.55, 1.7, Math.hypot(L.side.x, L.side.z) / S.rcs);
    // leaning towards +x: the thruster up on the -x side fires
    if (Math.hypot(lx, lz) > S.tiltRate * 0.5) jet(-lx, -lz, S.height * 0.78, S.bodyR * 0.85, 0.7);
  }

  /** Europa's jets: vapour rising out of the cracks while they blow */
  private jets(run: Run, dt: number) {
    const T = run.terrain;
    for (const j of run.jets) {
      if (j.on <= 0) continue;
      const n = Math.min(12, j.on * dt * (this.lite ? 60 : 160));
      for (let i = 0; i < n; i++) {
        const q = this.dust.spawn();
        const a = Math.random() * Math.PI * 2;
        q.x = j.x + Math.cos(a) * Math.random() * 3;
        q.z = j.z + Math.sin(a) * Math.random() * 3;
        q.y = T.h(j.x, j.z) + 1;
        q.vx = Math.cos(a) * (2 + Math.random() * 6);
        q.vz = Math.sin(a) * (2 + Math.random() * 6);
        q.vy = 60 + Math.random() * 70;
        q.max = q.life = 3 + Math.random() * 2;
        q.size = 3 + Math.random() * 4;
        q.grow = 6;
        q.r = 0.92;
        q.g = 0.96;
        q.b = 1;
        q.a = 0.28;
        q.drag = 0.35;
        q.grav = 0;
        q.lift = 0;
      }
    }
  }

  /** the crash: a flash, fire for a moment, pieces and a cloud */
  private explode(run: Run) {
    const L = run.lander;
    const W = WORLDS[run.world];
    this.flash = 1;
    if (this.lander) this.lander.visible = false;
    for (let i = 0; i < (this.lite ? 14 : 34); i++) {
      const q = this.glow.spawn();
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 1.2;
      const v = 3 + Math.random() * 9;
      q.x = L.p.x;
      q.y = L.p.y + 1;
      q.z = L.p.z;
      q.vx = Math.cos(a) * Math.cos(e) * v;
      q.vz = Math.sin(a) * Math.cos(e) * v;
      q.vy = Math.sin(e) * v;
      q.max = q.life = 0.5 + Math.random() * 0.7;
      q.size = 2 + Math.random() * 3;
      q.grow = 7;
      q.r = 1;
      q.g = 0.55 + Math.random() * 0.25;
      q.b = 0.2;
      q.a = 0.9;
      q.drag = 1.5;
      q.grav = 0;
      q.lift = 1;
    }
    const col = new THREE.Color(W.dust);
    for (let i = 0; i < (this.lite ? 40 : 120); i++) {
      const q = this.dust.spawn();
      const a = Math.random() * Math.PI * 2;
      const v = 4 + Math.random() * 16;
      q.x = L.p.x;
      q.y = L.p.y + 0.5;
      q.z = L.p.z;
      q.vx = Math.cos(a) * v;
      q.vz = Math.sin(a) * v;
      q.vy = 2 + Math.random() * 9;
      q.max = q.life = 1.6 + Math.random() * 2.5;
      q.size = 1.5 + Math.random() * 2.5;
      q.grow = 3;
      q.r = col.r * 0.8;
      q.g = col.g * 0.8;
      q.b = col.b * 0.8;
      q.a = 0.5;
      q.drag = W.dustHang ? 1.4 : 0.5;
      q.grav = W.dustHang ? 0.6 : W.gravity;
      q.lift = 0;
    }
    this.bits = Array.from({ length: this.lite ? 12 : 28 }, () => {
      const a = Math.random() * Math.PI * 2;
      const v = 4 + Math.random() * 12;
      return { x: L.p.x, y: L.p.y + 1, z: L.p.z, vx: Math.cos(a) * v + L.v.x * 0.4, vy: 4 + Math.random() * 10, vz: Math.sin(a) * v + L.v.z * 0.4, r: Math.random() * 6, w: 0.15 + Math.random() * 0.5 };
    });
  }

  frame(run: Run, dt: number, want: CamMode) {
    const T = run.terrain;
    const L = run.lander;
    // cameras on the lander are lost with it: watch the wreck from outside
    const mode = L.state === "crashed" && want !== "orbit" ? "chase" : want;
    if (mode !== this.lastMode) {
      this.lastMode = mode;
      this.camera.position.set(NaN, NaN, NaN); // a cut, not a swoop
      this.frameHalf = NaN;
    }
    const W = WORLDS[run.world];
    this.time += dt;
    const ground = T.h(L.p.x, L.p.z);
    const alt = Math.max(0, L.p.y - ground);
    this.updateRings(T, L.p.x, L.p.z);
    this.updateRocks(T, L.p.x, L.p.z, alt);

    // the lander: stands on its feet point, along its engine axis
    const ax = L.axis();
    this.landerRoot.position.set(L.p.x, L.p.y, L.p.z);
    this.landerRoot.quaternion.setFromUnitVectors(this.tmp.set(0, 1, 0), this.tmp2.set(ax.x, ax.y, ax.z));
    const S = this.landerSpec;
    const thr = L.state === "crashed" ? 0 : L.throttle;
    const air = W.drag > 0;
    // follow the exhaust down to the ground (a couple of steps are plenty on these slopes)
    let along = alt;
    for (let i = 0; i < 3; i++) {
      this.hit.set(L.p.x - ax.x * along, 0, L.p.z - ax.z * along);
      this.hit.y = T.h(this.hit.x, this.hit.z);
      along = Math.max(0, (L.p.y - this.hit.y) / Math.max(0.3, ax.y));
    }
    const gn = T.normal(this.hit.x, this.hit.z, { x: 0, y: 1, z: 0 });
    this.hitN.set(gn.x, gn.y, gn.z);
    const glow = this.exhaust.update(this.time, thr, air, mode !== "probe", this.landerRoot, this.hit, this.hitN);
    if (this.lander) this.lander.visible = mode !== "probe" && L.state !== "crashed";

    if (L.state === "crashed" && !this.crashedSeen) {
      this.crashedSeen = true;
      this.explode(run);
    }
    this.flash = Math.max(0, this.flash - dt * 1.6);
    const u = this.groundMat.uniforms;
    u.uZone.value.set(run.zone.x, run.zone.z, run.zone.r, this.time);
    u.uBelow.value.set(L.p.x, L.p.z, L.state === "flying" && alt < 400 ? 1 : 0);
    const nz = this.tmp.set(0, S ? S.nozzles[0].y : 0.5, 0).applyQuaternion(this.landerRoot.quaternion).add(this.landerRoot.position);
    u.uEngine.value.set(nz.x, nz.y, nz.z, glow * (W.id === "europa" ? 0.5 : 1.5));
    const power = this.blast(run);
    u.uBlast.value.set(this.hit.x, this.hit.z, power * (air ? 0.7 : W.id === "europa" ? 0.6 : 1), 5 + power * 9);
    u.uFlash.value.set(L.p.x, L.p.y + 2, L.p.z, this.flash * 30);

    this.kick(run, dt, power);
    this.puffs(run, dt);
    this.jets(run, dt);
    const gh = (x: number, z: number) => T.h(x, z);
    this.dust.update(dt, gh);
    this.glow.update(dt, gh);
    if (this.bits.length) {
      let i = 0;
      for (const b of this.bits) {
        b.vy -= W.gravity * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.r += dt * 4;
        const g = T.h(b.x, b.z) + b.w * 0.5;
        if (b.y < g) {
          b.y = g;
          b.vy = Math.abs(b.vy) * 0.3;
          b.vx *= 0.6;
          b.vz *= 0.6;
        }
        this.q.setFromEuler(new THREE.Euler(b.r, b.r * 0.7, 0));
        this.m4.compose(this.tmp2.set(b.x, b.y, b.z), this.q, new THREE.Vector3(b.w, b.w * 0.4, b.w * 0.8));
        this.debris.setMatrixAt(i++, this.m4);
      }
      this.debris.count = i;
      this.debris.instanceMatrix.needsUpdate = true;
    }

    this.camera_(run, dt, mode, alt);

    // sun shadows follow the lander, covering it and where its shadow falls
    if (!this.lite) {
      const sun = this.groundMat.uniforms.uSun.value as THREE.Vector3;
      const reach = Math.min(alt / Math.max(0.15, sun.y), 160);
      const cx = L.p.x - sun.x * reach * 0.5;
      const cz = L.p.z - sun.z * reach * 0.5;
      const half = Math.min(110, 26 + reach * 0.5);
      this.sun.target.position.set(cx, ground, cz);
      this.sun.position.set(cx + sun.x * 600, ground + sun.y * 600, cz + sun.z * 600);
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -half;
      c.right = c.top = half;
      c.near = 100;
      c.far = 1200;
      c.updateProjectionMatrix();
    } else {
      const sun = this.groundMat.uniforms.uSun.value as THREE.Vector3;
      this.sun.position.set(L.p.x + sun.x * 100, L.p.y + sun.y * 100, L.p.z + sun.z * 100);
      this.sun.target.position.set(L.p.x, L.p.y, L.p.z);
    }

    // sky things sit far off in their direction, moving with the camera
    const cp = this.camera.position;
    this.stars.position.copy(cp);
    if (this.sky) this.sky.position.copy(cp);
    const sd = this.groundMat.uniforms.uSun.value as THREE.Vector3;
    this.sunSprite.position.set(cp.x + sd.x * 8000, cp.y + sd.y * 8000, cp.z + sd.z * 8000);
    this.sunSprite.scale.setScalar(8000 * 0.09);
    if (W.planet && this.planet.visible) {
      const [px, py, pz] = W.planet.dir;
      const l = Math.hypot(px, py, pz);
      this.planet.position.set(cp.x + (px / l) * 8000, cp.y + (py / l) * 8000, cp.z + (pz / l) * 8000);
      this.planet.scale.setScalar(8000 * W.planet.size);
    }

    const lp = this.tmp.set(L.p.x + ax.x * (S ? S.height / 2 : 1.5), L.p.y + ax.y * (S ? S.height / 2 : 1.5), L.p.z + ax.z * (S ? S.height / 2 : 1.5)).project(this.camera);
    this.screen.lx = lp.x;
    this.screen.ly = lp.y;

    // where the zone is on screen, for the HUD
    const zp = this.tmp.set(run.zone.x, T.h(run.zone.x, run.zone.z), run.zone.z).project(this.camera);
    const behind = zp.z > 1;
    this.screen.zBehind = behind;
    this.screen.zx = behind ? -zp.x : zp.x;
    this.screen.zy = behind ? -zp.y : zp.y;
    this.screen.zOn = !behind && Math.abs(zp.x) < 0.92 && Math.abs(zp.y) < 0.9;

    this.renderer.render(this.scene, this.camera);
  }

  private camera_(run: Run, dt: number, mode: CamMode, alt: number) {
    const L = run.lander;
    const T = run.terrain;
    const S = this.landerSpec;
    const size = S ? S.height : 3.5;
    const cam = this.camera;
    // turn to face the zone (from behind the lander), slowly, and not when right over it
    const dx = run.zone.x - L.p.x;
    const dz = run.zone.z - L.p.z;
    const want = Math.atan2(dx, -dz);
    if (Number.isNaN(this.yaw)) this.yaw = want;
    if (Math.hypot(dx, dz) > 25 && L.state !== "crashed") {
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      // a camera bolted on stays put, unless the zone is well out of its sight
      if (mode === "hull" && Math.abs(d) < 0.7) d = 0;
      this.yaw += d * Math.min(1, dt * 0.5);
    }
    const fx = Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    if (mode === "probe") {
      // the descent camera under the lander, looking down and a little ahead
      cam.fov = 70;
      const p = this.landerRoot.position;
      cam.position.set(p.x, p.y + 0.3, p.z);
      cam.up.set(fx, 0, fz);
      cam.lookAt(p.x + fx * 0.35, p.y - 1, p.z + fz * 0.35);
    } else if (mode === "hull") {
      // on a short arm off the hull's right side, looking down past the legs to the ground ahead.
      // It leans with the lander and shakes with the engine.
      cam.fov = 72;
      const R = S ? S.bodyR : 1.6;
      const q = this.landerRoot.quaternion;
      const out = R + 1.1;
      const shake = L.state === "flying" ? L.throttle * 0.006 : 0;
      const jx = Math.sin(this.time * 97) * Math.sin(this.time * 61) * shake;
      const jy = Math.sin(this.time * 113 + 1) * Math.sin(this.time * 71) * shake;
      // (the ground's right is (-fz, fx) when looking along (fx, fz))
      const at = this.tmp.set(-fz * out - fx * R * 1.1, size * 0.8 + 0.5, fx * out - fz * R * 1.1).applyQuaternion(q).add(this.landerRoot.position);
      cam.position.copy(at);
      cam.up.set(0, 1, 0).applyQuaternion(q);
      const way = this.tmp2.set(fx * 0.8 + fz * (0.14 + jx), -0.82 + jy, fz * 0.8 - fx * (0.14 + jx)).applyQuaternion(q);
      cam.lookAt(at.x + way.x, at.y + way.y, at.z + way.z);
    } else if (mode === "orbit") {
      // high overhead, drifting a little along its orbit; the lens keeps the lander and the zone in frame
      const far = Math.hypot(dx, dz);
      const half = Math.min(420, Math.max(size * 3.4, far * 0.46 + alt * 0.14 + run.zone.r * 0.6));
      if (Number.isNaN(this.frameHalf)) this.frameHalf = half;
      this.frameHalf += (half - this.frameHalf) * (1 - Math.exp(-dt * 1.5));
      const near = L.state === "crashed" ? 0 : Math.min(0.5, Math.max(0, (far - 5) / 60));
      const tx = L.p.x + dx * near;
      const tz = L.p.z + dz * near;
      const ty = L.p.y + (T.h(run.zone.x, run.zone.z) - L.p.y) * near;
      const swing = this.yaw + Math.sin(this.time * 0.05) * 0.12;
      const e = 1.05;
      cam.fov = (2 * Math.atan(this.frameHalf / ORBIT_D) * 180) / Math.PI;
      cam.position.set(tx - Math.sin(swing) * Math.cos(e) * ORBIT_D, ty + Math.sin(e) * ORBIT_D, tz + Math.cos(swing) * Math.cos(e) * ORBIT_D);
      cam.up.set(0, 1, 0);
      cam.lookAt(tx, ty, tz);
    } else {
      cam.fov = 55;
      cam.up.set(0, 1, 0);
      // higher up: further back and steeper, so the ground below and ahead are both in view
      const t = Math.min(1, Math.max(0, (alt - 8) / 220));
      const pitch = 0.42 + t * 0.55;
      const back = (size * 3.4 + 4) * (1 + t * 1.2);
      const tx = L.p.x + fx * t * 6;
      const ty = L.p.y + size * 0.55;
      const tz = L.p.z + fz * t * 6;
      let cx = tx - fx * Math.cos(pitch) * back;
      let cy = ty + Math.sin(pitch) * back;
      let cz = tz - fz * Math.cos(pitch) * back;
      if (L.state === "crashed") {
        // pull back to watch the wreck
        const k = Math.min(1, run.endT * 0.5);
        cx -= fx * k * 12;
        cz -= fz * k * 12;
        cy += k * 8;
      }
      cy = Math.max(cy, T.h(cx, cz) + 1.5);
      if (cam.position.lengthSq() === 0 || Number.isNaN(cam.position.x)) cam.position.set(cx, cy, cz);
      const k = 1 - Math.exp(-dt * 6);
      cam.position.x += (cx - cam.position.x) * k;
      cam.position.y += (cy - cam.position.y) * k;
      cam.position.z += (cz - cam.position.z) * k;
      cam.lookAt(tx, ty, tz);
    }
    cam.near = mode === "orbit" ? ORBIT_D * 0.3 : mode === "hull" ? 0.15 : Math.min(8, Math.max(0.25, alt * 0.02));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // a long lens: fine detail, line widths, haze and dust are as if that much nearer
    const lens = Math.tan((cam.fov * Math.PI) / 360);
    const zoom = mode === "orbit" ? lens / Math.tan((55 * Math.PI) / 360) : 1;
    this.groundMat.uniforms.uZoom.value = zoom;
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = WORLDS[run.world].hazeDensity * zoom;
    this.dust.mat.uniforms.uScale.value = this.glow.mat.uniforms.uScale.value = this.pixels / (2 * lens);
  }

  dispose() {
    this.renderer.dispose();
    for (const r of this.rings) r.geo.dispose();
    this.groundMat.dispose();
    this.shadowMat.dispose();
    this.glowTex.dispose();
    this.exhaust.dispose();
    this.dust.points.geometry.dispose();
    this.glow.points.geometry.dispose();
    for (const m of this.rocks) m.dispose();
    this.debris.dispose();
    this.env?.dispose();
  }
}
