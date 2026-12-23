/* Flick Cricket's 3D view: the stadium, the turf, fifteen people and the ball. The stands are a
   Cycles render put back onto simple walls, so a full house costs four pictures and four draws; the
   turf and people are live. play.ts says who does what; this only shows it. */
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ROPE, STUMPS, type P3 } from "./sim";
import { UMPIRE, paintKit, awayOf, wearOf, type ClipName, type GroundArt, type KitArt, type Model, type Moves, type Skin, type Venue, type VenueArt, type Wear } from "./art";
import type { Team } from "./teams";

const V = THREE.Vector3;
const PI = Math.PI;
const tmp = new V();
/** where the picture of the stands was taken from (asset-sources/flickcricket/stadium.py) */
const EYE = new V(0, 3, 0);
const BOWL: [number, number][] = [[75.6, 0], [76, 1.7], [77.2, 1.8], [101, 13.6], [102, 13.7], [102, 18.2], [98.5, 18.3], [98.5, 19.3], [99.6, 19.4], [125, 37], [128, 46], [112, 48.2], [98.9, 45.9], [98.7, 47.2]];

/* ---------------- a person ---------------- */
const STRIDES = new Set<string>(["jog", "run", "sprint", "batrun", "batwalk"]);
export class Actor {
  root = new THREE.Group();
  mesh!: THREE.SkinnedMesh;
  private mixer: THREE.AnimationMixer;
  private acts = new Map<string, THREE.AnimationAction>();
  private now: THREE.AnimationAction | null = null;
  name: ClipName | "" = "";
  private hand: THREE.Object3D | null = null;
  private bones = new Map<string, THREE.Object3D>();
  constructor(
    model: THREE.Object3D,
    private moves: Moves,
    mat: THREE.Material,
    shadow: boolean,
  ) {
    const m = clone(model);
    this.root.add(m);
    m.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o);
      const s = o as THREE.SkinnedMesh;
      if (!s.isMesh) return;
      s.material = mat;
      s.frustumCulled = false;
      s.castShadow = shadow;
      s.receiveShadow = shadow;
      this.mesh = s;
    });
    this.hand = this.bones.get("middle_01_r") ?? null;
    this.mixer = new THREE.AnimationMixer(m);
  }
  /** start a movement; `rate` 1 is as made */
  play(n: ClipName, fade = 0.2, rate = 1, at = 0, again = false) {
    if (this.name === n && !again) {
      this.now?.setEffectiveTimeScale(rate);
      return;
    }
    const mv = this.moves.get(n);
    if (!mv) return;
    let a = this.acts.get(n);
    if (!a) {
      a = this.mixer.clipAction(mv.clip);
      a.setLoop(mv.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = true;
      this.acts.set(n, a);
    }
    const old = this.now;
    // from one stride to another: the same foot stays down
    if (STRIDES.has(n) && STRIDES.has(this.name) && old) at = (old.time / old.getClip().duration) * mv.T;
    a.reset().setEffectiveTimeScale(rate).setEffectiveWeight(1).play();
    a.time = at;
    if (old && old !== a) {
      if (fade > 0) a.crossFadeFrom(old, fade, false);
      else old.stop();
    }
    this.now = a;
    this.name = n;
  }
  get time() {
    return this.now?.time ?? 0;
  }
  put(x: number, z: number, yaw?: number) {
    this.root.position.set(x, 0, z);
    if (yaw !== undefined) this.root.rotation.y = yaw;
  }
  /** turn towards a direction, smoothly */
  face(yaw: number, k: number) {
    const d = ((yaw - this.root.rotation.y + PI * 3) % (PI * 2)) - PI;
    this.root.rotation.y += d * k;
  }
  /** the ball's place in the right hand */
  grip(out: THREE.Vector3) {
    this.root.updateMatrixWorld(true);
    return this.hand ? this.hand.getWorldPosition(out) : out.copy(this.root.position);
  }
  /** where the hips are */
  body(out: THREE.Vector3) {
    const b = this.bones.get("pelvis");
    return b ? b.getWorldPosition(out) : out.copy(this.root.position);
  }
  update(dt: number) {
    if (this.root.visible) this.mixer.update(dt);
  }
  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    this.mesh?.skeleton.dispose();
  }
}

export type People = Record<Model, THREE.Object3D>;
export type Who = { batter: Actor; partner: Actor; bowler: Actor; keeper: Actor; umpire: Actor; field: Actor[] };

/** a canvas picture that can be redrawn */
function board(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { g: c.getContext("2d")!, t, w, h };
}
const FONT = '"Arial Black", "Roboto Black", Impact, sans-serif';

export type BoardText = { a: string; score: string; overs: string; line: string; colour: string };

export class View {
  private gl: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.12, 600);
  who: Who | null = null;
  private owned: { dispose(): void }[] = [];
  private kits: THREE.Texture[] = [];
  private mats: THREE.Material[] = [];
  private env: THREE.Texture | null = null;
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private fill = new THREE.DirectionalLight(0xffffff, 0);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x557733, 0);
  private stands: THREE.ShaderMaterial[] = [];
  private turf: THREE.ShaderMaterial | null = null;
  private blobs: THREE.InstancedMesh;
  private venue: Venue = "day";
  ball: THREE.Mesh;
  private trail: THREE.Mesh;
  private tail: THREE.Vector3[] = [];
  private tailOn = false;
  private mark: THREE.Mesh;
  private stumps: { o: THREE.Mesh; home: THREE.Matrix4; v: THREE.Vector3; w: THREE.Vector3; p: THREE.Vector3; e: THREE.Euler }[] = [];
  private broken = -1;
  private bail: THREE.MeshStandardMaterial;
  private ads = board(2048, 64);
  private adsTex: THREE.Texture;
  private screen = board(512, 306);
  private screenMat: THREE.MeshBasicMaterial;
  cheer = 0;
  /** how far out of focus the stands are */
  soft = 0;
  private t = 0;
  private lookNow = new V();
  private from = new V();
  private fovNow = 40;
  private shake = 0;
  aspect = 1;

  constructor(
    canvas: HTMLCanvasElement,
    readonly lite: boolean,
  ) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: "high-performance" });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.shadowMap.enabled = !lite;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.info.autoReset = true;
    this.scene.add(this.sun, this.sun.target, this.fill, this.fill.target);
    if (lite) this.scene.add(this.hemi);
    else {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      this.sun.shadow.bias = -0.0008;
      this.sun.shadow.normalBias = 0.018;
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -4.5;
      c.right = c.top = 4.5;
      c.near = 1;
      c.far = 60;
      const m = new THREE.ShadowMaterial({ opacity: 0.5 });
      const g = new THREE.PlaneGeometry(14, 40).rotateX(-PI / 2);
      const p = new THREE.Mesh(g, m);
      p.position.y = 0.012;
      p.receiveShadow = true;
      p.renderOrder = 2;
      this.scene.add(p);
      this.owned.push(m, g);
    }

    // soft shadows under everybody: by day one long one, under lights four faint ones
    const bg = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
    const bm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: "varying vec2 u; varying float k; void main(){ u = uv * 2.0 - 1.0; k = instanceMatrix[1][1]; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec2 u; varying float k; void main(){ float r = length(u); gl_FragColor = vec4(0.0, 0.012, 0.0, k * pow(max(0.0, 1.0 - r), 1.25)); }",
    });
    this.blobs = new THREE.InstancedMesh(bg, bm, 90);
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    this.blobs.count = 0;
    this.scene.add(this.blobs);
    this.owned.push(bg, bm, this.blobs);

    // the ball, white with a dark seam, and its streak
    const sg = new THREE.SphereGeometry(0.0365, 18, 12);
    const seam = board(64, 32);
    seam.g.fillStyle = "#f7f6f0";
    seam.g.fillRect(0, 0, 64, 32);
    seam.g.fillStyle = "#4b6a55";
    for (let i = 0; i < 64; i += 3) seam.g.fillRect(i, 14, 2, 4);
    const sm = new THREE.MeshStandardMaterial({ map: seam.t, roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0.12 });
    this.ball = new THREE.Mesh(sg, sm);
    this.ball.visible = false;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(20 * 2 * 3), 3));
    const al = new Float32Array(40);
    const ix: number[] = [];
    for (let i = 0; i < 20; i++) {
      al[i * 2] = al[i * 2 + 1] = 1 - i / 19;
      if (i < 19) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    tg.setAttribute("a", new THREE.BufferAttribute(al, 1));
    tg.setIndex(ix);
    const tm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: "attribute float a; varying float k; void main(){ k = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying float k; void main(){ gl_FragColor = vec4(1.0, 0.98, 0.9, k * k * 0.5); }",
    });
    this.trail = new THREE.Mesh(tg, tm);
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.scene.add(this.ball, this.trail);
    this.owned.push(sg, sm, seam.t, tg, tm);

    // where it will land
    const mg = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
    const mm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: { value: 0 }, c: { value: new THREE.Color(0xffd23f) } },
      vertexShader: "varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform float t; uniform vec3 c; varying vec2 u;
        void main(){ float r = length(u); float w = fwidth(r) * 1.5;
          float a = smoothstep(0.98, 0.98 - w, r) * smoothstep(0.76 - w, 0.76, r) + smoothstep(0.3, 0.3 - w, r) + 0.22 * step(r, 0.76) + 0.35 * smoothstep(0.05, 0.0, abs(r - fract(t) * 0.95));
          if (r > 1.0) discard; gl_FragColor = vec4(c, min(1.0, a) * 0.9); }`,
    });
    this.mark = new THREE.Mesh(mg, mm);
    this.mark.position.y = 0.02;
    this.mark.renderOrder = 3;
    this.mark.visible = false;
    this.scene.add(this.mark);
    this.owned.push(mg, mm);

    // stumps and bails at both ends
    const stg = new THREE.CylinderGeometry(0.0175, 0.019, 0.711, 12).translate(0, 0.3555, 0);
    const stc = board(8, 128);
    const gr = stc.g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, "#f4f1e6");
    gr.addColorStop(0.55, "#e9e4d2");
    gr.addColorStop(0.56, "#ff7a1a");
    gr.addColorStop(0.7, "#ff7a1a");
    gr.addColorStop(0.71, "#e6dfc9");
    gr.addColorStop(1, "#b9a98a");
    stc.g.fillStyle = gr;
    stc.g.fillRect(0, 0, 8, 128);
    const stm = new THREE.MeshStandardMaterial({ map: stc.t, roughness: 0.45 });
    this.bail = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.4, emissive: 0xff2010, emissiveIntensity: 0 });
    const blg = new THREE.CylinderGeometry(0.008, 0.008, 0.105, 8).rotateZ(PI / 2);
    for (const e of [1, -1]) {
      for (const x of [-0.095, 0, 0.095]) this.addStump(new THREE.Mesh(stg, stm), x, 0, e * STUMPS);
      for (const x of [-0.05, 0.05]) this.addStump(new THREE.Mesh(blg, this.bail), x, 0.719, e * STUMPS);
    }
    this.owned.push(stg, stm, stc.t, this.bail, blg);

    // the rope, the advertising boards and the two big screens
    const rg = new THREE.TorusGeometry(ROPE + 0.1, 0.11, 5, 180).rotateX(PI / 2);
    const rc = board(256, 8);
    for (let i = 0; i < 4; i++) {
      rc.g.fillStyle = ["#f5f5f2", "#ff6a1a", "#f5f5f2", "#1b2c66"][i];
      rc.g.fillRect(i * 64, 0, 64, 8);
    }
    rc.t.wrapS = THREE.RepeatWrapping;
    rc.t.repeat.set(24, 1);
    const rm = new THREE.MeshStandardMaterial({ map: rc.t, roughness: 0.8 });
    const rope = new THREE.Mesh(rg, rm);
    rope.position.y = 0.09;
    this.adsTex = this.ads.t;
    this.adsTex.wrapS = THREE.RepeatWrapping;
    this.adsTex.repeat.set(-7, 1);
    this.drawAds("FLICK CRICKET", "#ff6a1a");
    const ag = new THREE.CylinderGeometry(70, 70, 0.95, 120, 1, true).translate(0, 0.5, 0);
    const am = new THREE.MeshBasicMaterial({ map: this.adsTex, side: THREE.BackSide, toneMapped: false });
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.screen.t, toneMapped: false });
    const wg = new THREE.PlaneGeometry(19.6, 11.7);
    this.scene.add(rope, new THREE.Mesh(ag, am));
    for (const a of [(90 - 15) * (PI / 180), (-90 - 15) * (PI / 180)]) {
      const s = new THREE.Mesh(wg, this.screenMat);
      s.position.set(Math.cos(a) * 109.6, 33.5, -Math.sin(a) * 109.6);
      s.lookAt(0, 33.5, 0);
      this.scene.add(s);
    }
    this.owned.push(rg, rc.t, rm, ag, am, this.adsTex, this.screenMat, this.screen.t, wg);
    this.camera.position.set(0, 6, 30);
  }

  private addStump(o: THREE.Mesh, x: number, y: number, z: number) {
    o.position.set(x, y, z);
    o.castShadow = !this.lite;
    o.updateMatrix();
    this.scene.add(o);
    this.stumps.push({ o, home: o.matrix.clone(), v: new V(), w: new V(), p: o.position.clone(), e: new THREE.Euler() });
  }

  /* ---------------- setting the stage ---------------- */
  setVenue(a: VenueArt, g: GroundArt) {
    this.venue = a.id;
    const own = <T extends { dispose(): void }>(o: T) => (this.owned.push(o), o);
    // the stands and sky: every point shows what the picture has in its direction
    for (let q = 0; q < 4; q++) {
      const m = own(
        new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          uniforms: { map: { value: a.quarters[q] }, eye: { value: EYE }, q: { value: q }, top: { value: a.zenith }, cheer: { value: 0 }, soft: { value: 0 }, t: { value: 0 }, night: { value: a.id === "night" ? 1 : 0 } },
          vertexShader: "varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader: `uniform sampler2D map; uniform vec3 eye, top; uniform float q, cheer, soft, t, night; varying vec3 w;
            float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            void main(){
              vec3 d = normalize(w - eye);
              // quarter 0 starts behind the batter (+z) and runs clockwise seen from above
              float az = fract(atan(-d.x, d.z) / 6.2831853 + 1.0);
              float u = az * 4.0 - q;
              if (u > 2.5) u -= 4.0; else if (u < -1.5) u += 4.0;
              float el = degrees(asin(d.y));
              float v = (el + 4.0) / 48.0;
              vec2 p = vec2(clamp(u, 0.0005, 0.9995), v);
              // the crowd jumps: small patches of it shift up and down
              float seats = step(0.078, v) * step(v, 0.2) + step(0.286, v) * step(v, 0.392);
              vec2 c = floor(vec2(p.x * 330.0, p.y * 150.0));
              float r = h(c + q * 17.0);
              p.y += seats * cheer * 0.0022 * abs(sin(t * (7.0 + r * 5.0) + r * 40.0));
              vec3 k = texture2D(map, vec2(p.x, min(p.y, 0.998)), soft).rgb;
              // cameras going off in the stands
              float f = seats * step(0.9985 - cheer * 0.004, h(c + floor(t * 9.0 + r * 9.0))) * (0.35 + night) * smoothstep(0.7, 0.1, length(fract(vec2(p.x * 330.0, p.y * 150.0)) - 0.5));
              k += f * vec3(0.9, 0.95, 1.0);
              k = mix(k, top, smoothstep(0.9, 1.12, v));
              gl_FragColor = vec4(k, 1.0);
              #include <colorspace_fragment>
            }`,
        }),
      );
      this.stands.push(m);
      const a0 = q * (PI / 2);
      const vs: number[] = [];
      const ix: number[] = [];
      const n = 40;
      const ring = (prof: [number, number][]) => {
        const base = vs.length / 3;
        for (let i = 0; i <= n; i++) {
          const az = a0 + (i / n) * (PI / 2);
          for (const [r, y] of prof) vs.push(-Math.sin(az) * r, y, Math.cos(az) * r);
        }
        const k = prof.length;
        for (let i = 0; i < n; i++) for (let j = 0; j < k - 1; j++) ix.push(base + i * k + j, base + (i + 1) * k + j, base + i * k + j + 1, base + (i + 1) * k + j, base + (i + 1) * k + j + 1, base + i * k + j + 1);
      };
      ring(BOWL);
      ring([[300, 60], [300, 150], [240, 260], [120, 340], [1, 360]]);
      const geo = own(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(vs, 3));
      geo.setIndex(ix);
      const mesh = new THREE.Mesh(geo, m);
      mesh.frustumCulled = true;
      mesh.renderOrder = -2;
      this.scene.add(mesh);
    }

    // the turf
    this.turf = own(
      new THREE.ShaderMaterial({
        uniforms: { grass: { value: g.grass }, pitch: { value: g.pitch }, clay: { value: g.clay }, light: { value: a.light }, lm: { value: a.lightMax }, night: { value: a.id === "night" ? 1 : 0 } },
        vertexShader: "varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform sampler2D grass, pitch, clay, light; uniform float lm, night; varying vec3 w;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main(){
            vec2 p = w.xz; float r = length(p); vec3 e = cameraPosition - w; float dist = length(e); vec3 vd = e / dist;
            // blades close up, tone further off
            vec3 g1 = texture2D(grass, p * 0.62).rgb / 0.30; vec3 g2 = texture2D(grass, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.137).rgb / 0.30;
            vec3 blades = mix(mix(vec3(1.0), g1, 0.72), vec3(1.0), smoothstep(5.0, 34.0, dist) * 0.85) * mix(vec3(1.0), g2, 0.38);
            float big = n2(p * 0.11) * 0.5 + n2(p * 0.31 + 7.0) * 0.3 + n2(p * 1.3) * 0.2;
            vec3 c = mix(vec3(0.050, 0.104, 0.022), vec3(0.084, 0.136, 0.032), big);
            // mown up and down: each band leans away from or towards you
            float band = smoothstep(-0.03, 0.03, sin(p.y * 0.5712)); float cross_ = smoothstep(-0.03, 0.03, sin(p.x * 0.5712));
            float lean = (band * 2.0 - 1.0) * 0.6 + (cross_ * 2.0 - 1.0) * 0.4;
            c *= 1.0 + lean * (0.11 + 0.10 * (1.0 - vd.y));
            c *= blades;
            // the square: old pitches beside this one
            float sq = smoothstep(12.4, 12.0, abs(p.y)) * smoothstep(14.6, 14.2, abs(p.x)); float strip = mod(floor((p.x + 1.6) / 3.2), 2.0);
            c = mix(c, c * vec3(1.22, 1.06, 1.1) + vec3(0.012, 0.007, 0.0) * strip, sq * (0.55 + 0.35 * strip));
            // this pitch: along its edge the grass thins out over a hand's width
            float wear = min(smoothstep(1.92, 1.32, abs(p.x)), smoothstep(12.3, 11.4, abs(p.y)));
            float tuft = dot(texture2D(grass, p * 0.37).rgb, vec3(0.333)) / 0.30 - 1.0;
            float on = smoothstep(0.12, 0.88, wear + tuft * 0.16 * smoothstep(16.0, 4.0, dist) + (n2(p * vec2(3.0, 1.1)) - 0.5) * 0.30 + (n2(p * 9.0) - 0.5) * 0.14 * smoothstep(26.0, 8.0, dist));
            vec3 k = texture2D(pitch, vec2(p.x / 3.2 + 0.5, 0.5 - p.y / 24.0)).rgb;
            float grain = texture2D(clay, p * 1.45).r / 0.35; k *= mix(1.0, grain, 0.55 * smoothstep(20.0, 3.0, dist));
            c = mix(c, k, on);
            // dots thirty yards out
            vec2 z = vec2(p.x, sign(p.y) * max(abs(p.y) - 10.06, 0.0)); float ring = abs(length(z) - 27.43);
            float along = abs(p.y) < 10.06 ? p.y : 10.06 + atan(z.y, abs(z.x)) * 27.43; c = mix(c, vec3(0.8), step(ring, 0.10) * step(abs(mod(along, 4.57) - 2.28), 0.10) * smoothstep(75.0, 45.0, dist));
            // a worn track outside the rope
            c *= mix(1.0, 0.82, smoothstep(${(ROPE + 0.4).toFixed(1)}, ${(ROPE + 1.6).toFixed(1)}, r));
            vec3 L = texture2D(light, vec2(p.x, -p.y) / 152.0 + 0.5).rgb * lm; L = r > 74.0 ? texture2D(light, vec2(p.x, -p.y) / r * 74.0 / 152.0 + 0.5).rgb * lm : L;
            gl_FragColor = vec4(c * L * 0.96, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    const tg = own(new THREE.CircleGeometry(76.2, 96).rotateX(-PI / 2));
    const turf = new THREE.Mesh(tg, this.turf);
    turf.renderOrder = -1;
    this.scene.add(turf);

    const pm = new THREE.PMREMGenerator(this.gl);
    this.env?.dispose();
    this.env = pm.fromEquirectangular(a.env).texture;
    pm.dispose();
    this.scene.environment = this.env;
    if (a.sun) {
      this.scene.environmentIntensity = 1.15;
      this.sun.position.copy(a.sun);
      this.sun.color.set(0xfff1da);
      this.sun.intensity = 5.2;
      this.fill.intensity = 0;
      this.hemi.color.set(0xbcd3f2);
      this.hemi.groundColor.set(0x58702c);
      this.hemi.intensity = 2.1;
    } else {
      this.scene.environmentIntensity = 1.5;
      this.sun.position.set(-0.55, 0.62, 0.56).normalize();
      this.sun.color.set(0xf2f6ff);
      this.sun.intensity = 3.3;
      this.fill.position.set(0.7, 0.55, -0.45).normalize().multiplyScalar(30);
      this.fill.color.set(0xeaf1ff);
      this.fill.intensity = 2.3;
      this.hemi.color.set(0xdfe8ff);
      this.hemi.groundColor.set(0x3f5a26);
      this.hemi.intensity = 1.8;
    }
    this.sun.userData.dir = this.sun.position.clone();
    this.focus(0, 6);
  }

  private material(map: THREE.Texture, kit: KitArt) {
    const m = this.lite
      ? new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, vertexColors: true })
      : new THREE.MeshStandardMaterial({ map, normalMap: kit.normal, roughnessMap: kit.rough, roughness: 1, metalness: 0, alphaTest: 0.5, vertexColors: true, normalScale: new THREE.Vector2(1.9, 1.9) });
    this.mats.push(m);
    this.kits.push(map);
    return m;
  }

  setPeople(models: People, moves: Moves, kit: KitArt, batting: Team, bowling: Team, seed: number) {
    this.clearPeople();
    const lite = this.lite;
    const sizes = lite ? { near: 1024, far: 512 } : { near: Math.min(2048, this.gl.capabilities.maxTextureSize >= 8192 ? 2048 : 1536), far: 1024 };
    const skins = (t: Team): Skin[] => {
      // most common tone first
      const list = (["light", "brown", "dark"] as Skin[]).map((s, i) => ({ s, n: t.skin[i] })).filter((x) => x.n > 0);
      return list.sort((a, b) => b.n - a.n).map((x) => x.s);
    };
    const tone = (t: Team, i: number): Skin => {
      const all = (["light", "brown", "dark"] as Skin[]).flatMap((s, k) => Array<Skin>(t.skin[k]).fill(s));
      return all[(i * 7 + seed) % all.length];
    };
    const mat = (w: Wear, s: Skin, size: number) => this.material(paintKit(kit, w, s, size), kit);
    const bat = mat(wearOf(batting, String(3 + (seed % 90))), tone(batting, 0), sizes.near);
    if (bat instanceof THREE.MeshStandardMaterial) bat.roughness = 0.72; // helmet and pads catch the light
    const bowlSkin = skins(bowling);
    const near = mat(awayOf(bowling, batting, String(1 + ((seed * 7) % 95))), tone(bowling, 1), sizes.near);
    const far = bowlSkin.map((s, i) => ({ s, m: mat(awayOf(bowling, batting, String(11 + i * 17)), s, sizes.far) }));
    const ump = mat(UMPIRE, "brown", lite ? 512 : 1024);
    const add = (k: Model, m: THREE.Material, shadow = true) => {
      const a = new Actor(models[k], moves, m, shadow && !lite);
      this.scene.add(a.root);
      return a;
    };
    this.who = {
      batter: add("batter", bat),
      partner: add("batter", bat),
      bowler: add("fielder", near),
      keeper: add("keeper", near),
      umpire: add("umpire", ump),
      field: Array.from({ length: 9 }, (_, i) => add("fielder_lo", (far.find((f) => f.s === tone(bowling, i + 2)) ?? far[0]).m, false)),
    };
  }
  private clearPeople() {
    if (this.who) for (const a of this.everyone()) a.dispose();
    this.who = null;
    this.mats.forEach((m) => m.dispose());
    this.kits.forEach((k) => k.dispose());
    this.mats = [];
    this.kits = [];
  }
  everyone(): Actor[] {
    const w = this.who;
    return w ? [w.batter, w.partner, w.bowler, w.keeper, w.umpire, ...w.field] : [];
  }

  /* ---------------- the ball and marks ---------------- */
  setBall(p: P3 | null, streak = false) {
    this.ball.visible = !!p;
    if (!p) {
      this.trail.visible = false;
      this.tail = [];
      return;
    }
    this.ball.position.set(p.x, p.y, p.z);
    // far off, it is drawn larger so it can be followed
    const d = this.camera.position.distanceTo(this.ball.position) * Math.tan((this.camera.fov * PI) / 360);
    this.ball.scale.setScalar(Math.max(1.1, Math.min(9, d * 0.145)));
    if (streak !== this.tailOn) {
      this.tail = [];
      this.tailOn = streak;
    }
    this.trail.visible = streak;
    if (streak) {
      this.tail.unshift(this.ball.position.clone());
      if (this.tail.length > 20) this.tail.pop();
      const a = (this.trail.geometry as THREE.BufferGeometry).attributes.position as THREE.BufferAttribute;
      const w = 0.03 * this.ball.scale.x;
      for (let i = 0; i < 20; i++) {
        const q = this.tail[Math.min(i, this.tail.length - 1)];
        const n = this.tail[Math.min(i + 1, this.tail.length - 1)];
        tmp.copy(q).sub(n).cross(this.camera.position.clone().sub(q)).normalize().multiplyScalar(w * (1 - i / 24));
        a.setXYZ(i * 2, q.x + tmp.x, q.y + tmp.y, q.z + tmp.z);
        a.setXYZ(i * 2 + 1, q.x - tmp.x, q.y - tmp.y, q.z - tmp.z);
      }
      a.needsUpdate = true;
    }
  }
  setMark(x: number, z: number, on: boolean, size = 0.62, colour = 0xffd23f) {
    this.mark.visible = on;
    this.mark.position.x = x;
    this.mark.position.z = z;
    this.mark.scale.set(size, 1, size * 1.5);
    ((this.mark.material as THREE.ShaderMaterial).uniforms.c.value as THREE.Color).set(colour);
  }
  /** the ball hits the stumps at the batter's (0) or bowler's (1) end */
  breakStumps(end: 0 | 1, x: number, speed: number) {
    this.broken = end;
    const dir = end === 0 ? 1 : -1;
    for (let i = 0; i < 5; i++) {
      const s = this.stumps[end * 5 + i];
      const near = Math.max(0, 1 - Math.abs(s.p.x - x) / 0.16);
      if (i < 3) {
        s.v.set((s.p.x - x) * 6, 1.1 + near * 1.6, dir * (0.4 + near * speed * 0.11));
        s.w.set(dir * (1.5 + near * 9), 0, (x - s.p.x) * 9);
      } else {
        s.v.set((i === 3 ? -1 : 1) * (0.5 + Math.random()), 2.6 + Math.random() * 1.2, dir * (1.4 + Math.random() * 2));
        s.w.set(9, 7, 11);
      }
    }
    this.bail.emissiveIntensity = 2.4;
  }
  mendStumps() {
    if (this.broken < 0) return;
    this.broken = -1;
    this.bail.emissiveIntensity = 0;
    for (const s of this.stumps) {
      s.home.decompose(s.o.position, s.o.quaternion, s.o.scale);
      s.e.set(0, 0, 0);
    }
  }

  /* ---------------- boards ---------------- */
  drawAds(text: string, colour: string) {
    const { g, w, h, t } = this.ads;
    const dark = g.createLinearGradient(0, 0, 0, h);
    dark.addColorStop(0, "#0d1530");
    dark.addColorStop(1, "#070b1a");
    g.fillStyle = dark;
    g.fillRect(0, 0, w, h);
    g.textBaseline = "middle";
    g.font = `900 40px ${FONT}`;
    const words = [text, "SENEVON GAMES", text, "PLAY FREE"];
    words.forEach((s, i) => {
      g.fillStyle = i % 2 ? "#eef2ff" : colour;
      g.fillText(s, 40 + i * 512, h / 2 + 2, 440);
    });
    t.needsUpdate = true;
  }
  drawScreen(b: BoardText) {
    const { g, w, h, t } = this.screen;
    g.fillStyle = "#060a17";
    g.fillRect(0, 0, w, h);
    g.fillStyle = b.colour;
    g.fillRect(0, 0, w, 74);
    g.fillStyle = "#fff";
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.font = `900 40px ${FONT}`;
    g.fillText(b.a, 24, 39, 460);
    g.font = `900 104px ${FONT}`;
    g.fillText(b.score, 22, 142, 330);
    g.font = `900 38px ${FONT}`;
    g.textAlign = "right";
    g.fillStyle = "#ffd36b";
    g.fillText(b.overs, w - 22, 152, 150);
    g.textAlign = "left";
    g.fillStyle = "#cdd8f5";
    g.font = `900 32px ${FONT}`;
    g.fillText(b.line, 24, 252, 464);
    t.needsUpdate = true;
  }

  /* ---------------- the camera ---------------- */
  /** aim the camera; k is how quickly it gets there (1: at once) */
  shoot(px: number, py: number, pz: number, lx: number, ly: number, lz: number, fov: number, k: number) {
    this.from.lerp(tmp.set(px, py, pz), k);
    this.lookNow.lerp(tmp.set(lx, ly, lz), k);
    this.fovNow += (fov - this.fovNow) * k;
  }
  /** where the camera is now */
  get eye() {
    return this.from;
  }
  jolt(v: number) {
    this.shake = Math.max(this.shake, v);
  }
  /** keep the sharp shadows where the action is */
  focus(x: number, z: number) {
    const d = this.sun.userData.dir as THREE.Vector3 | undefined;
    if (!d) return;
    // whole steps of the shadow map, so edges don't crawl
    const s = 9 / 1024;
    x = Math.round(x / s) * s;
    z = Math.round(z / s) * s;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.copy(d).multiplyScalar(26).add(this.sun.target.position);
  }
  /** the point on the turf under a point of the picture (-1..1) */
  groundAt(nx: number, ny: number) {
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const k = -r.ray.origin.y / r.ray.direction.y;
    return k > 0 && k < 200 ? { x: r.ray.origin.x + r.ray.direction.x * k, z: r.ray.origin.z + r.ray.direction.z * k } : null;
  }
  /** where a point is in the picture (-1..1) */
  project(x: number, y: number, z: number) {
    tmp.set(x, y, z).project(this.camera);
    return { x: tmp.x, y: tmp.y };
  }
  setSize(w: number, h: number, dpr: number) {
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(w, h, false);
    this.aspect = w / h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private shadeAll() {
    let n = 0;
    const m = this.blobs.instanceMatrix.array as Float32Array;
    const put = (x: number, z: number, len: number, wide: number, yaw: number, k: number) => {
      if (n >= 90) return;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const o = n++ * 16;
      m.fill(0, o, o + 16);
      m[o] = c * wide;
      m[o + 2] = -s * wide;
      m[o + 5] = k; // (no height to scale, so this carries the darkness)
      m[o + 8] = s * len;
      m[o + 10] = c * len;
      m[o + 12] = x;
      m[o + 13] = 0.008;
      m[o + 14] = z;
      m[o + 15] = 1;
    };
    const d = this.sun.userData.dir as THREE.Vector3;
    if (!d) return;
    const long = Math.min(2.2, (1.75 * Math.hypot(d.x, d.z)) / d.y);
    const yaw = Math.atan2(-d.x, -d.z);
    const night = this.venue === "night";
    for (const a of this.everyone()) {
      if (!a.root.visible) continue;
      const p = a.root.position;
      let x = p.x;
      let z = p.z;
      a.body(tmp);
      x = tmp.x;
      z = tmp.z;
      put(x, z, 1.15, 0.95, 0, 0.5);
      const sharp = a.mesh.castShadow && Math.hypot(x - this.sun.target.position.x, z - this.sun.target.position.z) < 4;
      if (night) for (let q = 0; q < 4; q++) put(x + Math.sin(0.6 + (q * PI) / 2) * 0.75, z + Math.cos(0.6 + (q * PI) / 2) * 0.75, 2.1, 0.62, 0.6 + (q * PI) / 2, sharp ? 0.16 : 0.3);
      else if (!sharp) put(x + Math.sin(yaw) * long * 0.5, z + Math.cos(yaw) * long * 0.5, long * 1.35, 0.72, yaw, 0.78);
    }
    if (this.ball.visible) {
      const p = this.ball.position;
      const s = 0.16 * this.ball.scale.x * (1 + p.y * 0.12);
      put(p.x - (night ? 0 : (d.x / d.y) * p.y), p.z - (night ? 0 : (d.z / d.y) * p.y), s, s, 0, 0.75 / (1 + p.y * 0.1));
    }
    this.blobs.count = n;
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  frame(dt: number) {
    this.t += dt;
    this.cheer = Math.max(0.1, this.cheer - dt * 0.22);
    for (const m of this.stands) {
      m.uniforms.t.value = this.t % 500;
      m.uniforms.cheer.value = Math.min(1.4, this.cheer);
      m.uniforms.soft.value = this.soft;
    }
    (this.mark.material as THREE.ShaderMaterial).uniforms.t.value = this.t;
    this.adsTex.offset.x = -(this.t * 0.02) % 1;
    for (const a of this.everyone()) a.update(dt);
    if (this.broken >= 0)
      for (let i = this.broken * 5; i < this.broken * 5 + 5; i++) {
        const s = this.stumps[i];
        const low = i % 5 < 3 ? 0.03 : 0.012;
        s.v.y -= 9.8 * dt;
        s.o.position.addScaledVector(s.v, dt);
        if (s.o.position.y < low) {
          s.o.position.y = low;
          s.v.y *= -0.25;
          s.v.x *= 0.6;
          s.v.z *= 0.6;
          // a bail settles; a stump knocked hard goes all the way over, a brushed one only leans
          if (i % 5 > 2) s.w.multiplyScalar(0.55);
          else if (Math.abs(s.w.x) < 3) s.w.multiplyScalar(Math.exp(-dt * 9));
        }
        // a stump that has come down lies flat
        s.e.x += s.w.x * dt;
        s.e.z += s.w.z * dt;
        if (i % 5 < 3) s.e.x = Math.max(-1.52, Math.min(1.52, s.e.x));
        s.o.rotation.copy(s.e);
      }
    const c = this.camera;
    c.position.copy(this.from);
    if (this.shake > 0.001) {
      c.position.x += Math.sin(this.t * 71) * this.shake * 0.05;
      c.position.y += Math.sin(this.t * 93 + 1) * this.shake * 0.05;
      this.shake *= Math.exp(-dt * 7);
    }
    c.lookAt(this.lookNow);
    if (Math.abs(c.fov - this.fovNow) > 0.001) {
      c.fov = this.fovNow;
      c.updateProjectionMatrix();
    }
    this.shadeAll();
    this.gl.render(this.scene, c);
  }
  get stats() {
    const i = this.gl.info;
    return { calls: i.render.calls, tris: i.render.triangles, textures: i.memory.textures };
  }
  /** compile everything before the first ball, so it doesn't stutter */
  warm() {
    this.gl.compile(this.scene, this.camera);
  }
  dispose() {
    this.clearPeople();
    this.owned.forEach((o) => o.dispose());
    this.env?.dispose();
    this.sun.shadow.map?.dispose();
    this.gl.dispose();
  }
}
