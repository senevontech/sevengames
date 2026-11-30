/* Swipeout: the 3D view (plain three.js, no React in the frame loop).

   The look: a toy-like obstacle course floating above a sea of clouds. Rounded, padded shapes
   (no hard boxes), soft-plastic PBR materials lit by a sun and a soft studio environment, real
   shadows that follow your runner, painted textures (candy stripes, chevrons, honeycomb tiles,
   foam pads), support pillars sinking into the clouds and floating islands in the distance.
   Runners keep the capsule body but each has a face, googly eyes that blink and look around, a
   mouth that opens when they jump, little arms and shoes, and their own silly hat.

   Phones: everything is shared (geometries, materials, textures), only the sections near a
   camera are drawn and shadows cover just the area around your runner. Lite mode drops
   shadows, the environment lighting, antialiasing and resolution, and uses cheaper materials. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DOOR_W, DOORS, HALF, HAMMER_ARM, HAMMER_TOP, TILE_SHAKE, barAngle, doorKey, hammerX, moverX, pusherOut, tileKey, type Course, type Runner, type World } from "./world";

export type SeatLook = { color: string; name: string; senevi: boolean; me: boolean };

const HORIZON = new THREE.Color("#cfe9f7");
const FLOOR_COLORS = ["#ffcf5c", "#7fd8c3", "#a8dc6a", "#f2a7e8", "#ffab7a", "#8cc8ff"];
const DRAW_AHEAD = 120;
const DRAW_BEHIND = 14;

type Bar = NonNullable<Course["sections"][number]["bars"]>[number];
type Hammer = NonNullable<Course["sections"][number]["hammers"]>[number];
type Mover = NonNullable<Course["sections"][number]["movers"]>[number];
type Pusher = NonNullable<Course["sections"][number]["pushers"]>[number];
type Dyn =
  | { k: "bar"; o: THREE.Object3D; b: Bar }
  | { k: "hammer"; o: THREE.Object3D; h: Hammer }
  | { k: "mover"; o: THREE.Object3D; m: Mover }
  | { k: "tile"; o: THREE.Object3D; key: number; y0: number; x0: number }
  | { k: "pusher"; o: THREE.Object3D; p: Pusher }
  | { k: "door"; o: THREE.Object3D; key: number; fall: number };
type SecView = { g: THREE.Group; z0: number; z1: number; dyn: Dyn[] };

type RunnerView = {
  g: THREE.Group;
  body: THREE.Group;
  eyes: THREE.Object3D[];
  pupils: THREE.Object3D[];
  mouth: THREE.Object3D;
  mouthOpen: THREE.Object3D;
  arms: [THREE.Object3D, THREE.Object3D];
  feet: [THREE.Object3D, THREE.Object3D];
  prop: THREE.Object3D | null;
  antennaBall: THREE.Mesh | null;
  shadow: THREE.Mesh | null;
  phase: number;
  spin: number;
  blink: number;
  squash: number;
  wasGround: boolean;
  yaw: number;
};

/* ---------------- painted textures (drawn once on small canvases) ---------------- */
function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function stripes(x: CanvasRenderingContext2D, size: number, bg: string, fg: string) {
  x.fillStyle = bg;
  x.fillRect(0, 0, size, size);
  x.fillStyle = fg;
  const band = size / 4;
  for (let i = -size; i < size * 2; i += band * 2) {
    x.beginPath();
    x.moveTo(i, 0);
    x.lineTo(i + band, 0);
    x.lineTo(i + band + size, size);
    x.lineTo(i + size, size);
    x.fill();
  }
}

export class RaceScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cams: THREE.PerspectiveCamera[] = [];
  private views: number[] = [0];
  private secs: SecView[] = [];
  private runners: RunnerView[] = [];
  private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private geos = new Map<string, THREE.BufferGeometry>();
  private mats = new Map<string, THREE.Material>();
  private textures: THREE.Texture[] = [];
  private tex: Record<string, THREE.Texture> = {};
  private envRT: THREE.WebGLRenderTarget | null = null;
  private w = 1;
  private h = 1;
  private shadows: boolean;

  constructor(
    private canvas: HTMLCanvasElement,
    private course: Course,
    looks: SeatLook[],
    private lite: boolean,
    dpr: number,
  ) {
    this.shadows = !lite;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    if (this.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    // soft studio light for the plastic sheen (not in lite mode)
    if (!lite) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.45;
      pmrem.dispose();
    }
    this.scene.fog = new THREE.Fog(HORIZON, 50, DRAW_AHEAD);
    this.scene.add(new THREE.HemisphereLight("#eaf6ff", "#9db0c8", lite ? 1.7 : 1.1));
    this.sun = new THREE.DirectionalLight("#fff1dc", lite ? 1.6 : 2.3);
    this.sun.position.set(-8, 14, -6);
    if (this.shadows) {
      this.sun.castShadow = true;
      const s = this.sun.shadow;
      s.mapSize.set(1024, 1024);
      s.camera.left = -16;
      s.camera.right = 16;
      s.camera.top = 16;
      s.camera.bottom = -16;
      s.camera.near = 1;
      s.camera.far = 50;
      s.bias = -0.0006;
      s.normalBias = 0.03;
      s.radius = 3;
    }
    this.scene.add(this.sun, this.sun.target);
    this.makeTextures();
    this.sky = this.buildSky();
    this.buildCourse();
    this.buildScenery();
    looks.forEach((l, i) => this.runners.push(this.buildRunner(l, i)));
    this.setViews([0]);
  }

  /* ---------------- shared resources ---------------- */
  private g<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let geo = this.geos.get(key) as T | undefined;
    if (!geo) {
      geo = make();
      this.geos.set(key, geo);
    }
    return geo;
  }
  private rbox(w: number, h: number, d: number, r = 0.12) {
    const k = `rb|${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}|${r}`;
    return this.g(k, () => new RoundedBoxGeometry(w, h, d, this.lite ? 1 : 3, Math.max(0.005, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01))));
  }
  /** a material: soft plastic (PBR) normally, Lambert in lite mode */
  private m(color: string, o: { map?: string; rough?: number; metal?: number; basic?: boolean; opacity?: number; emissive?: string } = {}) {
    const key = `${color}|${o.map ?? ""}|${o.rough ?? ""}|${o.metal ?? ""}|${o.basic ? 1 : 0}|${o.opacity ?? 1}|${o.emissive ?? ""}`;
    let mat = this.mats.get(key);
    if (mat) return mat;
    const map = o.map ? this.tex[o.map] : undefined;
    const transparent = o.opacity !== undefined;
    if (o.basic) mat = new THREE.MeshBasicMaterial({ color, map, transparent, opacity: o.opacity ?? 1, depthWrite: !transparent });
    else if (this.lite) mat = new THREE.MeshLambertMaterial({ color, map, transparent, opacity: o.opacity ?? 1, emissive: o.emissive ?? "#000000" });
    else mat = new THREE.MeshStandardMaterial({ color, map, roughness: o.rough ?? 0.5, metalness: o.metal ?? 0, transparent, opacity: o.opacity ?? 1, emissive: o.emissive ?? "#000000" });
    this.mats.set(key, mat);
    return mat;
  }
  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, cast = true, receive = true) {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    if (this.shadows) {
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
    return o;
  }

  private makeTextures() {
    const T = this.tex;
    // floor: soft diagonal stripes + speckle, tinted by the material colour
    T.floor = canvasTex(128, 128, (x) => {
      stripes(x, 128, "#ffffff", "rgba(0,0,0,0.06)");
      for (let i = 0; i < 260; i++) {
        x.fillStyle = `rgba(0,0,0,${(Math.random() * 0.05).toFixed(3)})`;
        x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
      }
    });
    // chevrons pointing the way (start, checkpoints)
    T.chevron = canvasTex(128, 128, (x) => {
      x.fillStyle = "#ffffff";
      x.fillRect(0, 0, 128, 128);
      x.strokeStyle = "rgba(255,120,40,0.85)";
      x.lineWidth = 16;
      x.lineJoin = "round";
      for (const y of [30, 94]) {
        x.beginPath();
        x.moveTo(24, y + 22);
        x.lineTo(64, y - 10);
        x.lineTo(104, y + 22);
        x.stroke();
      }
    });
    T.candy = canvasTex(64, 64, (x) => stripes(x, 64, "#ffffff", "#ff4b5c"));
    T.hazard = canvasTex(64, 64, (x) => stripes(x, 64, "#ffcc00", "#26283a"));
    // honeycomb for falling tiles
    T.honey = canvasTex(128, 128, (x) => {
      x.fillStyle = "#ffffff";
      x.fillRect(0, 0, 128, 128);
      x.strokeStyle = "rgba(160,100,0,0.35)";
      x.lineWidth = 4;
      const r = 16;
      for (let row = -1; row < 7; row++)
        for (let col = -1; col < 6; col++) {
          const cx = col * r * 1.75 + (row % 2) * r * 0.87,
            cy = row * r * 1.5;
          x.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k + Math.PI / 6;
            x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          }
          x.closePath();
          x.stroke();
        }
    });
    // door faces: a painted panel with a question mark
    T.door = canvasTex(
      128,
      192,
      (x) => {
        x.fillStyle = "#ffffff";
        x.fillRect(0, 0, 128, 192);
        x.strokeStyle = "rgba(0,0,0,0.18)";
        x.lineWidth = 6;
        x.strokeRect(14, 14, 100, 164);
        x.font = "900 92px system-ui, sans-serif";
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.lineWidth = 8;
        x.strokeStyle = "rgba(0,0,0,0.22)";
        x.strokeText("?", 64, 100);
        x.fillStyle = "rgba(255,255,255,0.95)";
        x.fillText("?", 64, 100);
      },
      false,
    );
    T.checker = canvasTex(
      128,
      32,
      (x) => {
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 4; j++) {
            x.fillStyle = (i + j) % 2 ? "#15161c" : "#ffffff";
            x.fillRect(i * 8, j * 8, 8, 8);
          }
      },
      false,
    );
    T.checker.magFilter = THREE.NearestFilter;
    Object.values(T).forEach((t) => this.textures.push(t));
  }

  /** a gradient sky dome with a soft sun glow (follows the camera) */
  private buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: { value: new THREE.Color("#4f9fe0") }, mid: { value: HORIZON }, sunDir: { value: new THREE.Vector3(-0.45, 0.5, 0.75).normalize() } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader:
        "uniform vec3 top; uniform vec3 mid; uniform vec3 sunDir; varying vec3 vDir;" +
        "void main(){ float h = clamp(vDir.y*1.6+0.08, 0.0, 1.0); vec3 c = mix(mid, top, pow(h, 0.8));" +
        "float s = max(dot(normalize(vDir), sunDir), 0.0); c += vec3(1.0,0.93,0.8) * (pow(s, 400.0)*1.2 + pow(s, 12.0)*0.18);" +
        "gl_FragColor = vec4(c, 1.0); }",
    });
    this.mats.set("sky", mat);
    const sky = new THREE.Mesh(this.g("sky", () => new THREE.SphereGeometry(200, 24, 12)), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    this.scene.add(sky);
    return sky;
  }

  /* ---------------- the course ---------------- */
  private buildCourse() {
    const cyl = this.g("cyl", () => new THREE.CylinderGeometry(1, 1, 1, this.lite ? 10 : 18));
    const foam = this.g("foamTube", () => new THREE.CylinderGeometry(0.16, 0.16, 1, 10));
    const dark = () => this.m("#2f3247", { rough: 0.45, metal: 0.2 });
    this.course.sections.forEach((s, si) => {
      const g = new THREE.Group();
      const dyn: Dyn[] = [];
      const base = s.kind === "checkpoint" || s.kind === "start" ? "#ffffff" : s.kind === "finish" ? "#fff3e6" : FLOOR_COLORS[si % FLOOR_COLORS.length];
      const pattern = s.kind === "checkpoint" || s.kind === "start" ? "chevron" : "floor";
      s.floors.forEach((f, fi) => {
        const w = f.x1 - f.x0,
          d = f.z1 - f.z0,
          cx = (f.x0 + f.x1) / 2,
          cz = (f.z0 + f.z1) / 2;
        const tex = this.tex[pattern].clone();
        tex.repeat.set(Math.max(1, Math.round(w / 2.6)), Math.max(1, Math.round(d / 2.6)));
        tex.needsUpdate = true;
        this.textures.push(tex);
        const mat = this.lite ? new THREE.MeshLambertMaterial({ color: base, map: tex }) : new THREE.MeshStandardMaterial({ color: base, map: tex, roughness: 0.62 });
        this.mats.set(`floor-${si}-${fi}`, mat);
        g.add(this.mesh(this.rbox(w, 0.9, d, 0.25), mat, cx, -0.45, cz, false, true));
        // foam bumpers along the edges
        if (!this.lite)
          for (const ex of [f.x0, f.x1]) {
            const b = this.mesh(foam, this.m("#ffffff", { rough: 0.9 }), ex, 0.02, cz, false, true);
            b.rotation.x = Math.PI / 2;
            b.scale.y = Math.max(0.2, d - 0.3);
            g.add(b);
          }
        // a support pillar sinking into the clouds
        if (d > 3) {
          const p = this.mesh(cyl, this.m("#d9dfeb", { rough: 0.7 }), cx, -9, cz, false, false);
          p.scale.set(Math.min(1.1, w / 6), 17, Math.min(1.1, w / 6));
          g.add(p);
        }
      });
      if (s.walls) for (const sx of [-1, 1]) g.add(this.mesh(this.rbox(0.36, 0.8, s.len - 0.2, 0.15), this.m("#eef2f8", { rough: 0.85 }), sx * (HALF + 0.18), 0.4, s.z0 + s.len / 2));
      const arch = (z: number, color: string, checker: boolean) => {
        for (const sx of [-1, 1]) {
          const post = this.mesh(cyl, dark(), sx * (HALF + 0.35), 2, z);
          post.scale.set(0.22, 4, 0.22);
          g.add(post);
          g.add(this.mesh(this.g("ball", () => new THREE.SphereGeometry(0.36, 16, 10)), this.m(color, { rough: 0.3 }), sx * (HALF + 0.35), 4.15, z));
        }
        g.add(this.mesh(this.rbox(2 * HALF + 0.9, 0.7, 0.36, 0.16), checker ? this.m("#ffffff", { map: "checker", rough: 0.5 }) : this.m(color, { rough: 0.4 }), 0, 3.75, z));
      };
      if (s.kind === "start") arch(s.z0 + 8, "#ff6a00", false);
      if (s.kind === "checkpoint") arch(s.z0 + s.len / 2, "#06d6a0", false);
      if (s.kind === "finish") arch(this.course.finishZ, "#ffffff", true);

      s.bars?.forEach((b, k) => {
        if (k === 0) {
          const p = this.mesh(cyl, this.m("#ffffff", { map: "hazard", rough: 0.5 }), 0, 0.95, b.cz);
          p.scale.set(0.45, 1.9, 0.45);
          g.add(p);
          g.add(this.mesh(this.g("cap", () => new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), this.m("#2f3247", { rough: 0.4 }), 0, 1.9, b.cz));
        }
        const pivot = new THREE.Group();
        pivot.position.set(0, b.y, b.cz);
        const bar = this.mesh(this.g(`bar${b.len}`, () => new THREE.CapsuleGeometry(0.19, b.len * 2 - 0.4, 4, 12)), this.m(b.y < 1 ? "#ffffff" : "#ffe2c2", { map: "candy", rough: 0.35 }));
        bar.rotation.z = Math.PI / 2;
        pivot.add(bar);
        g.add(pivot);
        dyn.push({ k: "bar", o: pivot, b });
      });
      s.hammers?.forEach((h) => {
        for (const sx of [-1, 1]) {
          const post = this.mesh(cyl, dark(), sx * (HALF + 0.55), (HAMMER_TOP + 0.4) / 2, h.cz);
          post.scale.set(0.2, HAMMER_TOP + 0.4, 0.2);
          g.add(post);
        }
        const beam = this.mesh(cyl, dark(), 0, HAMMER_TOP + 0.2, h.cz);
        beam.rotation.z = Math.PI / 2;
        beam.scale.set(0.18, 2 * HALF + 1.4, 0.18);
        g.add(beam);
        const pivot = new THREE.Group();
        pivot.position.set(0, HAMMER_TOP, h.cz);
        const arm = this.mesh(cyl, this.m("#ffffff", { map: "candy", rough: 0.4 }), 0, -HAMMER_ARM / 2, 0);
        arm.scale.set(0.09, HAMMER_ARM, 0.09);
        pivot.add(arm);
        // a padded foam hammer head with rubber caps
        const head = this.mesh(this.g("hammerHead", () => new THREE.CapsuleGeometry(0.62, 0.7, 6, 16)), this.m("#ff7a1a", { rough: 0.55 }), 0, -HAMMER_ARM, 0);
        head.rotation.x = Math.PI / 2;
        pivot.add(head);
        for (const sz of [-1, 1]) {
          const capM = this.mesh(this.g("hammerCap", () => new THREE.CylinderGeometry(0.5, 0.5, 0.12, 18)), this.m("#2f3247", { rough: 0.8 }), 0, -HAMMER_ARM, sz * 0.98);
          capM.rotation.x = Math.PI / 2;
          pivot.add(capM);
        }
        g.add(pivot);
        dyn.push({ k: "hammer", o: pivot, h });
      });
      s.movers?.forEach((mv) => {
        const o = new THREE.Group();
        o.position.set(0, 0, mv.cz);
        o.add(this.mesh(this.rbox(mv.size, 0.6, mv.depth, 0.22), this.m("#46c2ef", { rough: 0.35 }), 0, -0.3, 0));
        for (const sz of [-1, 1]) o.add(this.mesh(this.rbox(mv.size * 0.6, 0.05, 0.3, 0.02), this.m("#ffffff", { rough: 0.6 }), 0, 0.01, sz * (mv.depth / 2 - 0.6), false, true));
        g.add(o);
        dyn.push({ k: "mover", o, m: mv });
      });
      s.tiles?.forEach((tl, k) => {
        const o = this.mesh(this.rbox(tl.size - 0.16, 0.5, tl.size - 0.16, 0.12), this.m((k + Math.floor(k / 4)) % 2 ? "#ffd84d" : "#ffc233", { map: "honey", rough: 0.4 }), tl.x0 + tl.size / 2, -0.25, tl.z0 + tl.size / 2);
        g.add(o);
        dyn.push({ k: "tile", o, key: tileKey(si, k), y0: -0.25, x0: tl.x0 + tl.size / 2 });
      });
      s.pushers?.forEach((p) => {
        g.add(this.mesh(this.rbox(0.9, 2.4, 2.8, 0.2), this.m("#ffffff", { map: "hazard", rough: 0.6 }), p.side * (HALF + 0.85), 1.2, p.cz));
        const o = new THREE.Group();
        o.position.set(0, 0.95, p.cz);
        o.add(this.mesh(this.rbox(5.6, 1.7, 2.1, 0.35), this.m("#9d5cf0", { rough: 0.45 }), p.side < 0 ? -2.8 : 2.8, 0, 0));
        // a squishy pad on the punching end
        o.add(this.mesh(this.rbox(0.3, 1.5, 1.9, 0.14), this.m("#ffd1f2", { rough: 0.9 }), p.side < 0 ? -0.05 : 0.05, 0, 0));
        g.add(o);
        dyn.push({ k: "pusher", o, p });
      });
      s.doors?.forEach((row, ri) => {
        for (let d = 0; d <= DOORS; d++) g.add(this.mesh(this.rbox(0.18, 2.9, 0.5, 0.08), dark(), -HALF + d * DOOR_W, 1.45, row.cz));
        g.add(this.mesh(this.rbox(2 * HALF + 0.4, 0.3, 0.5, 0.1), dark(), 0, 2.95, row.cz));
        const colors = ["#3ab7f5", "#f35b9b", "#5bd174", "#ffb22e", "#9b6cf5"];
        for (let d = 0; d < DOORS; d++) {
          const o = new THREE.Group();
          o.position.set(-HALF + (d + 0.5) * DOOR_W, 0, row.cz + 0.12);
          o.add(this.mesh(this.rbox(DOOR_W - 0.22, 2.55, 0.24, 0.08), this.m(colors[(d + ri) % colors.length], { map: "door", rough: 0.45 }), 0, 1.3, 0));
          g.add(o);
          dyn.push({ k: "door", o, key: doorKey(si, ri, d), fall: 0 });
        }
      });
      g.visible = false;
      this.scene.add(g);
      this.secs.push({ g, z0: s.z0, z1: s.z0 + s.len, dyn });
    });
  }

  /** clouds below and around the course, and a few floating islands far away */
  private buildScenery() {
    const n = this.lite ? 50 : 120;
    const puff = this.g("puff", () => new THREE.IcosahedronGeometry(1, this.lite ? 1 : 2));
    const clouds = new THREE.InstancedMesh(puff, this.m("#ffffff", { rough: 1 }), n * 3);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let k = 0;
    for (let i = 0; i < n; i++) {
      // a cloud = three overlapping puffs
      const side = i % 2 ? 1 : -1;
      const cx = side * (9 + Math.random() * 32),
        cy = -6 - Math.random() * 10,
        cz = (i / n) * this.course.length + Math.random() * 18;
      const s = 2.2 + Math.random() * 3.5;
      for (let p = 0; p < 3; p++) {
        const ps = s * (p === 1 ? 1 : 0.7);
        m.compose(new THREE.Vector3(cx + (p - 1) * s * 1.1, cy + (p === 1 ? s * 0.3 : 0), cz + (Math.random() - 0.5) * s), q, new THREE.Vector3(ps * 1.3, ps * 0.8, ps));
        clouds.setMatrixAt(k++, m);
      }
    }
    clouds.frustumCulled = false;
    this.scene.add(clouds);
    // floating islands: a rocky cone with a grassy top
    const isl = this.lite ? 8 : 16;
    const rock = new THREE.InstancedMesh(this.g("rock", () => new THREE.ConeGeometry(1, 1.6, 7, 1)), this.m("#9b8774", { rough: 0.95 }), isl);
    const grass = new THREE.InstancedMesh(this.g("grass", () => new THREE.CylinderGeometry(1.05, 1, 0.35, 7)), this.m("#7cc46a", { rough: 0.9 }), isl);
    const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    for (let i = 0; i < isl; i++) {
      const side = i % 2 ? 1 : -1;
      const s = 3 + Math.random() * 6;
      const x = side * (45 + Math.random() * 50),
        y = -2 + Math.random() * 10,
        z = (i / isl) * this.course.length + 30;
      m.compose(new THREE.Vector3(x, y - s * 0.8, z), flip, new THREE.Vector3(s, s, s));
      rock.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
      grass.setMatrixAt(i, m);
    }
    rock.frustumCulled = grass.frustumCulled = false;
    this.scene.add(rock, grass);
  }

  /* ---------------- runners: capsule body, funny face, silly hats ---------------- */
  private buildRunner(l: SeatLook, i: number): RunnerView {
    const g = new THREE.Group();
    const body = new THREE.Group();
    const skin = l.senevi ? "#2b2e44" : l.color;
    body.add(this.mesh(this.g("torso", () => new THREE.CapsuleGeometry(0.4, 0.66, 6, 16)), this.m(skin, { rough: 0.35 }), 0, 0.82, 0));
    // a lighter belly patch
    const belly = this.mesh(this.g("belly", () => new THREE.SphereGeometry(0.3, 14, 10)), l.senevi ? this.m("#3d4160", { rough: 0.5 }) : this.m("#ffffff", { rough: 0.5, opacity: 0.55 }), 0, 0.68, 0.2, false, false);
    belly.scale.set(1, 1.2, 0.55);
    body.add(belly);

    const eyes: THREE.Object3D[] = [];
    const pupils: THREE.Object3D[] = [];
    if (l.senevi) {
      // Senevi: a glass dome with glowing LED eyes, a glowing belt and an antenna
      body.add(this.mesh(this.g("dome", () => new THREE.SphereGeometry(0.4, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)), this.m("#141722", { rough: 0.1, metal: 0.4 }), 0, 1.15, 0));
      for (const sx of [-0.14, 0.14]) {
        const e = this.mesh(this.g("led", () => new RoundedBoxGeometry(0.13, 0.08, 0.05, 2, 0.02)), this.m("#5ff7ff", { basic: true }), sx, 1.33, 0.33, false, false);
        e.rotation.x = -0.35;
        body.add(e);
        eyes.push(e);
      }
      const belt = this.mesh(this.g("belt", () => new THREE.TorusGeometry(0.4, 0.05, 6, 20)), this.m(l.color, { rough: 0.3, emissive: l.color }), 0, 0.7, 0, false, false);
      belt.rotation.x = Math.PI / 2;
      body.add(belt);
    } else {
      // googly eyes with glints, eyebrows and rosy cheeks
      for (const sx of [-0.15, 0.15]) {
        const e = new THREE.Group();
        e.position.set(sx, 1.18, 0.33);
        e.add(this.mesh(this.g("eyeW", () => new THREE.SphereGeometry(0.12, 14, 10)), this.m("#ffffff", { rough: 0.2 }), 0, 0, 0, false, false));
        const p = new THREE.Group();
        p.position.z = 0.085;
        p.add(this.mesh(this.g("pupil", () => new THREE.SphereGeometry(0.06, 10, 8)), this.m("#14151c", { rough: 0.1 }), 0, 0, 0, false, false));
        p.add(this.mesh(this.g("glint", () => new THREE.SphereGeometry(0.018, 6, 4)), this.m("#ffffff", { basic: true }), 0.022, 0.025, 0.05, false, false));
        e.add(p);
        body.add(e);
        eyes.push(e);
        pupils.push(p);
        const brow = this.mesh(this.g("brow", () => new THREE.CapsuleGeometry(0.022, 0.12, 2, 6)), this.m("#2a1d17"), sx, 1.36, 0.36, false, false);
        brow.rotation.z = Math.PI / 2 + (sx < 0 ? -0.25 : 0.25);
        body.add(brow);
        const cheek = this.mesh(this.g("cheek", () => new THREE.CircleGeometry(0.06, 12)), this.m("#ff8fa3", { basic: true, opacity: 0.6 }), sx * 1.45, 1.03, 0.37, false, false);
        cheek.rotation.y = sx * 0.6;
        body.add(cheek);
      }
    }
    // mouth: a smile, and a wide-open "O" in the air
    const mouth = this.mesh(this.g("smile", () => new THREE.TorusGeometry(0.08, 0.02, 6, 12, Math.PI)), this.m("#2a1d17"), 0, 1.03, 0.39, false, false);
    mouth.rotation.z = Math.PI;
    const mouthOpen = this.mesh(this.g("ohh", () => new THREE.SphereGeometry(0.06, 10, 8)), this.m("#3b1215"), 0, 1.01, 0.37, false, false);
    mouthOpen.scale.set(1, 1.3, 0.5);
    mouthOpen.visible = false;
    if (!l.senevi) body.add(mouth, mouthOpen);

    // little arms with gloves
    const arms: [THREE.Object3D, THREE.Object3D] = [new THREE.Group(), new THREE.Group()];
    arms.forEach((a, k) => {
      a.position.set(k ? 0.42 : -0.42, 0.92, 0);
      a.add(this.mesh(this.g("arm", () => new THREE.CapsuleGeometry(0.07, 0.26, 3, 8)), this.m(skin, { rough: 0.35 }), 0, -0.17, 0));
      a.add(this.mesh(this.g("glove", () => new THREE.SphereGeometry(0.095, 10, 8)), l.senevi ? this.m("#5ff7ff", { rough: 0.5, emissive: "#1a6a70" }) : this.m("#ffffff", { rough: 0.5 }), 0, -0.36, 0));
      a.rotation.z = k ? -0.35 : 0.35;
      body.add(a);
    });
    const prop = this.hat(body, l, i);
    g.add(body);

    // chunky shoes with coloured soles
    const feet: [THREE.Object3D, THREE.Object3D] = [new THREE.Group(), new THREE.Group()];
    feet.forEach((f, k) => {
      f.position.set(k ? 0.17 : -0.17, 0.09, 0);
      f.add(this.mesh(this.rbox(0.22, 0.16, 0.36, 0.07), this.m(l.senevi ? "#191b26" : "#ffffff", { rough: 0.6 }), 0, 0, 0.04));
      f.add(this.mesh(this.rbox(0.23, 0.05, 0.37, 0.02), this.m(l.senevi ? "#5ff7ff" : l.color, { rough: 0.6 }), 0, -0.07, 0.04, false, false));
      g.add(f);
    });

    let antennaBall: THREE.Mesh | null = null;
    if (l.senevi) {
      body.add(this.mesh(this.g("antenna", () => new THREE.CylinderGeometry(0.015, 0.015, 0.32, 6)), this.m("#9aa3b8", { metal: 0.6, rough: 0.3 }), 0.12, 1.66, -0.05, false, false));
      antennaBall = this.mesh(this.g("antBall", () => new THREE.SphereGeometry(0.05, 10, 8)), this.m("#ff4d6d", { basic: true }), 0.12, 1.84, -0.05, false, false);
      body.add(antennaBall);
    }

    // a soft blob shadow in lite mode (real shadows otherwise)
    let shadow: THREE.Mesh | null = null;
    if (!this.shadows) {
      shadow = new THREE.Mesh(this.g("blob", () => new THREE.CircleGeometry(0.48, 18)), this.m("#000000", { basic: true, opacity: 0.22 }));
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(shadow);
    }

    // a name tag (a little pill with the player's colour dot)
    if (!l.me && !(this.lite && l.senevi)) {
      const tex = canvasTex(
        256,
        64,
        (x) => {
          x.font = "800 30px Onest, system-ui, sans-serif";
          x.textAlign = "center";
          x.textBaseline = "middle";
          const name = l.name.length > 14 ? `${l.name.slice(0, 13)}…` : l.name;
          const w = Math.min(248, x.measureText(name).width + 44);
          x.fillStyle = "rgba(20,22,34,0.62)";
          x.beginPath();
          x.roundRect(128 - w / 2, 10, w, 44, 22);
          x.fill();
          x.fillStyle = l.color;
          x.beginPath();
          x.arc(128 - w / 2 + 18, 32, 7, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = "#ffffff";
          x.fillText(name, 128 + 8, 33);
        },
        false,
      );
      this.textures.push(tex);
      const sm = new THREE.SpriteMaterial({ map: tex, depthWrite: false });
      this.mats.set(`label-${i}`, sm);
      const label = new THREE.Sprite(sm);
      label.scale.set(2, 0.5, 1);
      label.position.y = 2.25;
      g.add(label);
    }
    this.scene.add(g);
    return { g, body, eyes, pupils, mouth, mouthOpen, arms, feet, prop, antennaBall, shadow, phase: Math.random() * 6, spin: 0, blink: 2 + Math.random() * 3, squash: 0, wasGround: true, yaw: Math.PI };
  }

  /** each human seat gets its own silly hat; returns the propeller (it spins) if any */
  private hat(body: THREE.Group, l: SeatLook, i: number): THREE.Object3D | null {
    if (l.senevi) return null;
    const top = 1.48;
    const add = <T extends THREE.Object3D>(o: T) => (body.add(o), o);
    switch (i % 8) {
      case 0: {
        // propeller beanie
        add(this.mesh(this.g("beanie", () => new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), this.m("#ffcc00", { rough: 0.6 }), 0, top - 0.12, 0));
        add(this.mesh(this.g("stem", () => new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6)), this.m("#2f3247"), 0, top + 0.24, 0));
        return add(this.mesh(this.rbox(0.62, 0.02, 0.1, 0.01), this.m("#ff4d6d", { rough: 0.4 }), 0, top + 0.33, 0));
      }
      case 1: {
        // party cone with a pompom
        const cone = add(this.mesh(this.g("party", () => new THREE.ConeGeometry(0.2, 0.5, 16)), this.m("#ffffff", { map: "candy", rough: 0.5 }), 0.05, top + 0.12, 0));
        cone.rotation.z = -0.2;
        add(this.mesh(this.g("pom", () => new THREE.SphereGeometry(0.07, 10, 8)), this.m("#ffd23f"), 0.11, top + 0.39, 0));
        return null;
      }
      case 2: {
        // a headband with a big bow
        const band = add(this.mesh(this.g("band", () => new THREE.TorusGeometry(0.37, 0.045, 6, 20)), this.m("#ff5fa2"), 0, top - 0.2, 0));
        band.rotation.x = Math.PI / 2 - 0.15;
        for (const sx of [-1, 1]) add(this.mesh(this.g("bow", () => new THREE.SphereGeometry(0.11, 10, 8)), this.m("#ff5fa2"), sx * 0.13, top - 0.04, 0.15)).scale.set(1.3, 0.8, 0.5);
        return null;
      }
      case 3: {
        // a tiny golden crown with gems
        add(this.mesh(this.g("crown", () => new THREE.CylinderGeometry(0.2, 0.2, 0.18, 8, 1, true)), this.m("#ffcf3f", { metal: 0.8, rough: 0.25 }), 0, top - 0.02, 0));
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          add(this.mesh(this.g("gem", () => new THREE.SphereGeometry(0.035, 8, 6)), this.m(k % 2 ? "#ff4d6d" : "#3ab7f5", { rough: 0.1 }), Math.cos(a) * 0.2, top + 0.09, Math.sin(a) * 0.2, false, false));
        }
        return null;
      }
      case 4: {
        // bunny ears
        for (const sx of [-1, 1]) {
          add(this.mesh(this.g("ear", () => new THREE.CapsuleGeometry(0.07, 0.36, 3, 8)), this.m(l.color, { rough: 0.4 }), sx * 0.14, top + 0.12, -0.02)).rotation.z = sx * -0.22;
          add(this.mesh(this.g("earIn", () => new THREE.CapsuleGeometry(0.035, 0.26, 3, 6)), this.m("#ffc2d4"), sx * 0.15, top + 0.12, 0.045, false, false)).rotation.z = sx * -0.22;
        }
        return null;
      }
      case 5: {
        // shades and a backwards cap
        add(this.mesh(this.rbox(0.52, 0.12, 0.06, 0.04), this.m("#111318", { rough: 0.1, metal: 0.5 }), 0, 1.2, 0.43, false, false));
        add(this.mesh(this.g("capTop", () => new THREE.SphereGeometry(0.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), this.m("#3ab7f5", { rough: 0.6 }), 0, top - 0.18, 0));
        add(this.mesh(this.rbox(0.42, 0.04, 0.3, 0.02), this.m("#3ab7f5", { rough: 0.6 }), 0, top - 0.17, -0.32));
        return null;
      }
      case 6: {
        // viking helmet
        add(this.mesh(this.g("helm", () => new THREE.SphereGeometry(0.39, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), this.m("#b8bfcc", { metal: 0.7, rough: 0.35 }), 0, top - 0.2, 0));
        for (const sx of [-1, 1]) add(this.mesh(this.g("horn", () => new THREE.ConeGeometry(0.07, 0.34, 10)), this.m("#fff6e0", { rough: 0.5 }), sx * 0.38, top + 0.02, 0)).rotation.z = sx * -0.9;
        return null;
      }
      default: {
        // a chef's hat
        add(this.mesh(this.g("chefBand", () => new THREE.CylinderGeometry(0.26, 0.26, 0.16, 16)), this.m("#ffffff", { rough: 0.8 }), 0, top - 0.05, 0));
        for (const [x, z] of [
          [0, 0],
          [0.12, 0.08],
          [-0.12, 0.06],
          [0.02, -0.12],
        ])
          add(this.mesh(this.g("puffHat", () => new THREE.SphereGeometry(0.17, 12, 8)), this.m("#ffffff", { rough: 0.8 }), x, top + 0.13, z));
        return null;
      }
    }
  }

  /* ---------------- views (1, or 2 for split screen) ---------------- */
  setViews(seats: number[]) {
    this.views = seats.slice(0, 2);
    while (this.cams.length < this.views.length) {
      const cam = new THREE.PerspectiveCamera(64, 1, 0.3, 260);
      cam.position.set(0, 4, -8);
      this.cams.push(cam);
    }
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.renderer.setSize(this.w, this.h, false);
    const split = this.views.length === 2;
    const side = split && this.w > this.h;
    this.cams.forEach((cam) => {
      const vw = split && side ? this.w / 2 : this.w;
      const vh = split && !side ? this.h / 2 : this.h;
      cam.aspect = vw / vh;
      cam.fov = cam.aspect < 1 ? 74 : 60;
      cam.updateProjectionMatrix();
    });
  }

  /* ---------------- a frame ---------------- */
  render(t: number, list: Runner[], world: World, dt: number) {
    // cameras follow their runner
    this.views.forEach((seat, vi) => {
      const r = list[seat];
      const cam = this.cams[vi];
      if (!r) return;
      const y = r.fall > 0 ? Math.max(r.y, -3) : r.y;
      const k = 1 - Math.exp(-dt * (r.fall > 0 ? 2 : 6.5));
      const tx = r.x * 0.55,
        ty = y + 4.1,
        tz = r.fall > 0 ? cam.position.z : r.z - 7.4;
      cam.position.x += (tx - cam.position.x) * k;
      cam.position.y += (ty - cam.position.y) * k;
      cam.position.z += (tz - cam.position.z) * k;
      cam.lookAt(r.x * 0.75, y + 1, (r.fall > 0 ? cam.position.z + 7.4 : r.z) + 6);
    });
    const main = this.cams[0];
    // the sun's shadow box follows the first view's runner
    const focus = list[this.views[0]];
    if (focus) {
      const fz = focus.fall > 0 ? main.position.z + 7 : focus.z + 6;
      this.sun.target.position.set(0, 0, fz);
      this.sun.position.set(-8, 16, fz - 7);
    }

    for (const s of this.secs) {
      let near = false;
      for (let vi = 0; vi < this.views.length; vi++) {
        const cz = this.cams[vi].position.z;
        if (s.z1 > cz - DRAW_BEHIND && s.z0 < cz + DRAW_AHEAD) near = true;
      }
      s.g.visible = near;
      if (!near) continue;
      for (const d of s.dyn) this.updateDyn(d, Math.max(0, t), world, dt);
    }

    list.forEach((r, i) => this.animateRunner(this.runners[i], r, t, dt));

    const split = this.views.length === 2;
    if (!split) {
      this.sky.position.copy(main.position);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.w, this.h);
      this.renderer.render(this.scene, main);
      return;
    }
    const side = this.w > this.h;
    this.renderer.setScissorTest(true);
    this.views.forEach((_, vi) => {
      const x = side ? (vi * this.w) / 2 : 0;
      const y = side ? 0 : vi === 0 ? this.h / 2 : 0;
      const vw = side ? this.w / 2 : this.w;
      const vh = side ? this.h : this.h / 2;
      this.sky.position.copy(this.cams[vi].position);
      this.renderer.setViewport(x, y, vw, vh);
      this.renderer.setScissor(x, y, vw, vh);
      this.renderer.render(this.scene, this.cams[vi]);
    });
  }

  private animateRunner(v: RunnerView | undefined, r: Runner, t: number, dt: number) {
    if (!v) return;
    v.g.visible = r.y > -16;
    v.g.position.set(r.x, r.y, r.z);
    const speed = Math.hypot(r.vx, r.vz);
    v.phase += dt * (r.ground ? 3 + speed * 1.45 : 0);
    const s = Math.sin(v.phase);
    // legs and arms swing opposite each other; in the air they flail
    const swing = r.ground ? s * Math.min(0.3, speed * 0.045) : 0.1;
    v.feet[0].position.z = swing;
    v.feet[1].position.z = -swing;
    v.feet[0].position.y = 0.09 + (r.ground ? Math.max(0, s) * 0.08 : 0.05);
    v.feet[1].position.y = 0.09 + (r.ground ? Math.max(0, -s) * 0.08 : 0.05);
    const flail = !r.ground || r.fall > 0;
    const armSwing = Math.min(0.9, speed * 0.12);
    v.arms[0].rotation.x = flail ? Math.sin(t * 22) * 0.9 - 1.6 : -s * armSwing;
    v.arms[1].rotation.x = flail ? Math.sin(t * 22 + 1.5) * 0.9 - 1.6 : s * armSwing;
    // squash on landing, stretch going up
    if (r.ground && !v.wasGround) v.squash = 1;
    v.wasGround = r.ground;
    v.squash = Math.max(0, v.squash - dt * 5);
    const stretch = !r.ground ? Math.min(0.12, Math.max(-0.08, r.vy * 0.012)) : 0;
    const sq = v.squash * 0.18;
    const crouch = r.crouch ? 0.62 : 1;
    v.body.scale.set(1 + sq - stretch * 0.5, crouch * (1 - sq + stretch), 1 + sq - stretch * 0.5);
    v.body.position.y = r.ground ? Math.abs(s) * Math.min(0.08, speed * 0.012) : 0.04;
    v.body.rotation.x = r.crouch ? 0.32 : Math.min(0.2, r.vz * 0.02);
    v.spin = r.stun > 0 || r.fall > 0 ? v.spin + dt * 14 : v.spin * Math.max(0, 1 - dt * 8);
    // before the start and after the finish they turn round to face the camera (and wave / cheer)
    const show = t < 0 || r.fin !== null;
    const yawGoal = show ? Math.PI : Math.atan2(r.vx, Math.max(1, r.vz)) * 0.6;
    v.yaw += (yawGoal - v.yaw) * Math.min(1, dt * (show ? 4 : 9));
    v.g.rotation.y = v.yaw + v.spin;
    if (t < 0) {
      v.arms[1].rotation.x = -2.7 + Math.sin(t * 9 + v.phase) * 0.35; // waving
      v.arms[1].rotation.z = -0.6 + Math.sin(t * 9 + v.phase) * 0.4;
    } else {
      v.arms[1].rotation.z = -0.35;
    }
    if (r.fin !== null && r.ground) {
      // cheering: both arms up, little hops
      v.arms[0].rotation.x = v.arms[1].rotation.x = -2.8 + Math.sin(t * 10) * 0.25;
      v.body.position.y = Math.abs(Math.sin(t * 7)) * 0.25;
    }
    // face: blink now and then, look where you're going, gasp in the air or when hit
    v.blink -= dt;
    const blinking = v.blink < 0.12;
    if (v.blink < 0) v.blink = 2 + Math.random() * 3.5;
    if (!v.antennaBall) v.eyes.forEach((e) => (e.scale.y = blinking ? 0.12 : 1));
    v.pupils.forEach((p) => {
      p.position.x = Math.max(-0.035, Math.min(0.035, -r.vx * 0.006));
      p.position.y = !r.ground ? 0.03 : r.stun > 0 ? Math.sin(t * 30) * 0.03 : 0;
    });
    const gasp = !r.ground || r.stun > 0 || r.fall > 0;
    v.mouth.visible = !gasp;
    v.mouthOpen.visible = gasp;
    if (v.antennaBall) v.antennaBall.visible = Math.sin(t * 6) > -0.2;
    if (v.prop) v.prop.rotation.y += dt * (6 + speed * 3);
    if (v.shadow) {
      v.shadow.visible = r.fall <= 0 && r.y > -0.5;
      v.shadow.position.set(r.x, 0.02, r.z);
      v.shadow.scale.setScalar(Math.max(0.4, 1 - r.y * 0.18));
    }
  }

  private updateDyn(d: Dyn, t: number, w: World, dt: number) {
    switch (d.k) {
      case "bar":
        d.o.rotation.y = -barAngle(d.b, t);
        break;
      case "hammer":
        d.o.rotation.z = Math.asin(Math.max(-0.99, Math.min(0.99, hammerX(d.h, t) / HAMMER_ARM)));
        break;
      case "mover":
        d.o.position.x = moverX(d.m, t);
        break;
      case "pusher": {
        const e = pusherOut(d.p, t).e;
        d.o.position.x = d.p.side < 0 ? -HALF + e : HALF - e;
        break;
      }
      case "tile": {
        const at = w.tiles.get(d.key);
        if (at === undefined) {
          d.o.visible = true;
          d.o.position.set(d.x0, d.y0, d.o.position.z);
          d.o.rotation.set(0, 0, 0);
          break;
        }
        const a = t - at;
        if (a < TILE_SHAKE) {
          d.o.position.x = d.x0 + Math.sin(a * 70) * 0.06;
          d.o.position.y = d.y0;
        } else {
          const f = a - TILE_SHAKE;
          d.o.position.y = d.y0 - 9 * f * f;
          d.o.rotation.x = f * 1.2;
          d.o.visible = f < 1.6;
        }
        break;
      }
      case "door": {
        if (w.broken.has(d.key)) d.fall = Math.min(1, d.fall + dt * 3);
        else d.fall = 0;
        d.o.rotation.x = d.fall * 1.45;
        break;
      }
    }
  }

  dispose() {
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.envRT?.dispose();
    this.renderer.dispose();
  }
}
