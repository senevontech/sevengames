/* Touchdown's engine exhaust: one see-through volume of glowing gas under each nozzle, added up
   along the line of sight, so it has a hot middle and no edge. In vacuum nothing holds the gas in:
   it flares out wide and fades within a few metres. Mars's thin air keeps it narrower and longer,
   with faint shock diamonds. The ground cuts it off and the gas brightens where it hits. */
import * as THREE from "three";

export type Nozzle = { x: number; y: number; z: number; r: number };

/** the volume, in nozzle radii: length, and radius at the nozzle and at the far end */
const LEN = 14;
const R0 = 1.9;
const R1 = 9;

const vert = /* glsl */ `
varying vec3 vP;
varying vec3 vCam;
void main() {
  vP = position;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */ `
uniform float uT;
uniform float uPow;
uniform float uAir;    // 0 vacuum, 1 Mars
uniform vec4 uPlane;   // the ground, in nozzle radii: normal, offset
varying vec3 vP;
varying vec3 vCam;

void main() {
  vec3 d = normalize(vP - vCam);
  // the stretch of this line inside the volume and above the ground
  float t0 = 0.0;
  float t1 = ${(2 * R1 + LEN).toFixed(1)};
  float dy = abs(d.y) < 1e-4 ? 1e-4 : d.y;
  float ya = -vP.y / dy;
  float yb = (${(-LEN).toFixed(1)} - vP.y) / dy;
  t0 = max(t0, min(ya, yb));
  t1 = min(t1, max(ya, yb));
  float hn = dot(uPlane.xyz, vP) + uPlane.w;
  float hd = dot(uPlane.xyz, d);
  if (abs(hd) > 1e-4) {
    float th = -hn / hd;
    if (hd < 0.0) t1 = min(t1, th); else t0 = max(t0, th);
  } else if (hn < 0.0) discard;
  if (t1 <= t0) discard;
  // sample most closely where the line passes nearest the middle of the jet
  float tc = clamp(-dot(vP.xz, d.xz) / max(1e-4, dot(d.xz, d.xz)), t0, t1);
  float span = max(tc - t0, t1 - tc);
  float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float len = ${LEN.toFixed(1)} * (0.35 + 0.65 * uPow);
  float hot = 0.0;
  float gas = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float u = (float(i) + jit) / float(STEPS) * 2.0 - 1.0;
    float t = tc + span * u * abs(u);
    if (t < t0 || t > t1) continue;
    float dt = span * 4.0 * abs(u) / float(STEPS);
    vec3 p = vP + d * t;
    float s = max(0.0, -p.y);
    float r2 = dot(p.xz, p.xz);
    float w = 0.95 + mix(0.9, 0.34, uAir) * (sqrt(s + 0.04) - 0.2) + mix(0.3, 0.13, uAir) * s;
    vec2 q = p.xz / w;
    // gas racing down through it
    float run = 1.0 + 0.22 * sin(q.x * 7.0 + s * 1.3 - uT * 55.0) * sin(q.y * 8.0 - s * 1.7 + uT * 47.0);
    float g = exp(-2.5 * r2 / (w * w)) / (w * w) * (1.0 - smoothstep(len * 0.35, len, s)) * run;
    g *= 1.0 + 2.0 * exp(-1.5 * max(0.0, dot(uPlane.xyz, p) + uPlane.w));
    float cw = 0.62 + mix(0.12, 0.07, uAir) * s;
    float c = exp(-r2 / (cw * cw)) * exp(-s * mix(0.24, 0.3, uAir) / (0.4 + 0.6 * uPow));
    c *= 1.0 + uAir * 0.75 * cos(s * 2.3) * exp(-s * 0.18);
    gas += g * dt;
    hot += c * dt;
  }
  vec3 outer = mix(vec3(0.42, 0.56, 1.0), vec3(1.0, 0.5, 0.22), uAir);
  vec3 inner = mix(vec3(1.0, 0.84, 0.7), vec3(1.0, 0.8, 0.52), uAir);
  vec3 c = outer * gas * mix(1.1, 0.55, uAir) + inner * hot * mix(1.5, 1.1, uAir);
  // mostly added light, but it also hides a little of what is behind: it has to show against white ice
  c = 1.0 - exp(-c * uPow);
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)) * mix(0.8, 0.25, uAir));
}`;

export class Exhaust {
  group = new THREE.Group();
  /** lights the lander's legs and belly, and rocks close by */
  light = new THREE.PointLight(0xffc890, 0, 30, 2);
  private mat: THREE.ShaderMaterial;
  private geo: THREE.CylinderGeometry;
  private jets: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; glow: THREE.Sprite; n: Nozzle }[] = [];
  private glowMat: THREE.SpriteMaterial;
  private size = 0.5;
  private n = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();

  constructor(lite: boolean, glow: THREE.Texture) {
    this.geo = new THREE.CylinderGeometry(R0, R1, LEN, 24, 1, false);
    this.geo.translate(0, -LEN / 2, 0);
    this.mat = new THREE.ShaderMaterial({
      defines: { STEPS: lite ? 10 : 22 },
      uniforms: { uT: { value: 0 }, uPow: { value: 0 }, uAir: { value: 0 }, uPlane: { value: new THREE.Vector4(0, 1, 0, 1e4) } },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.glowMat = new THREE.SpriteMaterial({ map: glow, color: 0xffd9b0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.group.add(this.light);
  }

  setNozzles(list: Nozzle[]) {
    for (const j of this.jets) {
      this.group.remove(j.mesh, j.glow);
      j.mat.dispose();
    }
    this.jets = list.map((n) => {
      const mat = this.mat.clone();
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.position.set(n.x, n.y, n.z);
      mesh.scale.setScalar(n.r);
      mesh.renderOrder = 3; // over the dust it shines through
      const glow = new THREE.Sprite(this.glowMat);
      glow.position.set(n.x, n.y - n.r * 0.35, n.z);
      this.group.add(mesh, glow);
      return { mesh, mat, glow, n };
    });
    this.size = Math.sqrt(list.reduce((a, n) => a + n.r * n.r, 0));
    this.light.position.set(0, list[0].y - this.size * 0.6, 0);
  }

  /** `root` is the lander's place; `gp` and `gn` a point on the ground below and its normal.
      Returns how bright the engine is right now (it flickers a little). */
  update(time: number, throttle: number, air: boolean, chase: boolean, root: THREE.Object3D, gp: THREE.Vector3, gn: THREE.Vector3) {
    const flick = 1 + 0.05 * Math.sin(time * 71) * Math.sin(time * 43) + 0.04 * Math.sin(time * 113);
    const pow = throttle * flick;
    const on = throttle > 0.02 && chase;
    this.q.copy(root.quaternion).invert();
    this.n.copy(gn).applyQuaternion(this.q);
    for (const j of this.jets) {
      j.mesh.visible = j.glow.visible = on;
      if (!on) continue;
      const u = j.mat.uniforms;
      u.uT.value = time + j.n.x * 3 + j.n.z * 5;
      u.uPow.value = pow;
      u.uAir.value = air ? 1 : 0;
      this.v.set(j.n.x, j.n.y, j.n.z).applyQuaternion(root.quaternion).add(root.position).sub(gp);
      u.uPlane.value.set(this.n.x, this.n.y, this.n.z, this.v.dot(gn) / j.n.r);
      j.glow.scale.setScalar(j.n.r * (2 + pow * 2.4));
    }
    this.glowMat.opacity = Math.min(1, pow * 0.6);
    this.light.intensity = pow * 45 * this.size * this.size;
    return pow;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.glowMat.dispose();
    for (const j of this.jets) j.mat.dispose();
  }
}
