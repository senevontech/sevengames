/* Swipeout: realistic 3D Wipeout arena view (plain three.js, zero GC allocations in render loop).

   - Physically-based Preetham Sky with animated volumetric clouds + sky-baked PMREM reflections.
   - Custom GLSL ocean/liquid shader (4-octave wave normals, Schlick Fresnel sky reflection,
     Beer-Lambert depth color, GGX sun glints, wave/corridor foam, atmospheric horizon fog)
     in a single draw call with zero extra reflection render passes.
   - Grounded coastal mountain archipelago terrain, concrete marine caissons, steel trusses,
     bobbing marine buoys, and tactile bump-mapped PBR materials.
   - Lite mode scales cleanly: skips FBM sky clouds & PMREM, uses 2-octave ocean waves, disables
     shadow maps & bump maps, and halves instanced particle & scenery budgets. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { animateCharacter, buildCharacter, createCharAssets, disposeCharAssets, type RunnerRig } from "./characters";
import { disposeClay, loadClayman, makeClay, poseClay, type Clay } from "./clayman";
import {
  DOOR_W,
  DOORS,
  EV,
  HALF,
  HAMMER_ARM,
  HAMMER_TOP,
  TILE_SHAKE,
  barAngle,
  bumperKey,
  doorKey,
  gateGap,
  hammerX,
  laserY,
  moverX,
  pusherOut,
  rollerPos,
  seesawTilt,
  springKey,
  stopperState,
  tileKey,
  type Course,
  type Runner,
  type ThemeId,
  type World,
} from "./world";

export type SeatLook = { color: string; name: string; senevi: boolean; me: boolean };

type ThemeStyle = {
  // sky
  elev: number;
  azim: number;
  turbidity: number;
  rayleigh: number;
  mie: number;
  mieG: number;
  clouds: number;
  fog: string;
  // lights
  sunColor: string;
  sunInt: number;
  hemiSky: string;
  hemiGround: string;
  // water / liquid
  waterDeep: string;
  waterShallow: string;
  waterSky: string;
  foam: string;
  waterGlow: string;
  // terrain & course
  rock: string;
  shore: string;
  foliage: string;
  floors: string[];
  pillar: string;
  wall: string;
  buoy: string;
};

const THEMES: Record<ThemeId, ThemeStyle> = {
  sky: {
    elev: 34,
    azim: 150,
    turbidity: 2.2,
    rayleigh: 1.15,
    mie: 0.004,
    mieG: 0.8,
    clouds: 0.44,
    fog: "#b8dcf2",
    sunColor: "#fff6e6",
    sunInt: 2.5,
    hemiSky: "#d8eeff",
    hemiGround: "#3b6e8c",
    waterDeep: "#073d61",
    waterShallow: "#1285a8",
    waterSky: "#94cff2",
    foam: "#e8f8ff",
    waterGlow: "#000000",
    rock: "#5c5a57",
    shore: "#d9c79e",
    foliage: "#4b7f48",
    floors: ["#f5be41", "#48b8a0", "#7fc452", "#d97fd1", "#f08d58"],
    pillar: "#9aa6b8",
    wall: "#e6ecf5",
    buoy: "#ff5a36",
  },
  slime: {
    elev: 20,
    azim: 140,
    turbidity: 6.2,
    rayleigh: 1.5,
    mie: 0.008,
    mieG: 0.82,
    clouds: 0.62,
    fog: "#9ec2a8",
    sunColor: "#ebffd4",
    sunInt: 2.1,
    hemiSky: "#cce8d4",
    hemiGround: "#3b6136",
    waterDeep: "#1b4d12",
    waterShallow: "#4ca820",
    waterSky: "#9cc2a4",
    foam: "#c7ff70",
    waterGlow: "#184208",
    rock: "#484d46",
    shore: "#7b8c6b",
    foliage: "#3d6636",
    floors: ["#7d65cf", "#45b07c", "#d9b943", "#d46a9a", "#559cd4"],
    pillar: "#556070",
    wall: "#cad9cd",
    buoy: "#a8f02b",
  },
  candy: {
    elev: 10,
    azim: 160,
    turbidity: 4.4,
    rayleigh: 2.4,
    mie: 0.007,
    mieG: 0.82,
    clouds: 0.48,
    fog: "#f2c6dc",
    sunColor: "#ffe4cc",
    sunInt: 2.4,
    hemiSky: "#ffe6f2",
    hemiGround: "#9e5e84",
    waterDeep: "#7a2e62",
    waterShallow: "#d9629e",
    waterSky: "#f0bfd8",
    foam: "#fff0f8",
    waterGlow: "#26081a",
    rock: "#6e5c6b",
    shore: "#edd1df",
    foliage: "#6ba378",
    floors: ["#ed7bb2", "#6cc0e8", "#ebd975", "#7fd4a0", "#b88be8"],
    pillar: "#d8ccd6",
    wall: "#f5edf2",
    buoy: "#ffd633",
  },
  ice: {
    elev: 24,
    azim: 145,
    turbidity: 1.4,
    rayleigh: 0.85,
    mie: 0.003,
    mieG: 0.78,
    clouds: 0.36,
    fog: "#cde6f5",
    sunColor: "#f7fbff",
    sunInt: 2.5,
    hemiSky: "#e6f5ff",
    hemiGround: "#527894",
    waterDeep: "#0b3657",
    waterShallow: "#1e749e",
    waterSky: "#badff5",
    foam: "#f0fbff",
    waterGlow: "#000000",
    rock: "#546373",
    shore: "#cfdce6",
    foliage: "#d8ebf7",
    floors: ["#6dc4eb", "#8fa9eb", "#56cfb8", "#b3a1eb", "#6ea2eb"],
    pillar: "#a6bac9",
    wall: "#e8f4fa",
    buoy: "#25c79e",
  },
  canyon: {
    elev: 5.5,
    azim: 165,
    turbidity: 7.5,
    rayleigh: 3.1,
    mie: 0.012,
    mieG: 0.84,
    clouds: 0.42,
    fog: "#e8b382",
    sunColor: "#ffc773",
    sunInt: 2.6,
    hemiSky: "#ffd9ad",
    hemiGround: "#784c35",
    waterDeep: "#09424a",
    waterShallow: "#148b8c",
    waterSky: "#e3ab7d",
    foam: "#ffecd1",
    waterGlow: "#000000",
    rock: "#82543d",
    shore: "#cfa376",
    foliage: "#6b733e",
    floors: ["#eb9f44", "#de6d4b", "#3aa89d", "#d98448", "#ebba52"],
    pillar: "#8a6d56",
    wall: "#ebd9c3",
    buoy: "#ff6629",
  },
  cyber: {
    elev: 1.5,
    azim: 170,
    turbidity: 4.5,
    rayleigh: 2.8,
    mie: 0.015,
    mieG: 0.86,
    clouds: 0.28,
    fog: "#2a2052",
    sunColor: "#c4b5ff",
    sunInt: 2.2,
    hemiSky: "#7a66cc",
    hemiGround: "#1b143b",
    waterDeep: "#0a0724",
    waterShallow: "#1e1a5e",
    waterSky: "#3e2f78",
    foam: "#3bf0ff",
    waterGlow: "#0c072b",
    rock: "#2a2740",
    shore: "#413b66",
    foliage: "#304f75",
    floors: ["#4834c4", "#1b8e9c", "#9e2bb8", "#2d356b", "#177ec2"],
    pillar: "#363357",
    wall: "#59528c",
    buoy: "#00f0d0",
  },
  lava: {
    elev: 3.5,
    azim: 162,
    turbidity: 9.5,
    rayleigh: 3.4,
    mie: 0.014,
    mieG: 0.84,
    clouds: 0.54,
    fog: "#9e482c",
    sunColor: "#ffb066",
    sunInt: 2.5,
    hemiSky: "#ffc299",
    hemiGround: "#4f1d14",
    waterDeep: "#380c02",
    waterShallow: "#c43500",
    waterSky: "#943e24",
    foam: "#ffd23f",
    waterGlow: "#731b00",
    rock: "#3b3030",
    shore: "#593b32",
    foliage: "#47352f",
    floors: ["#544957", "#d45d31", "#db9c35", "#7a3b47", "#615766"],
    pillar: "#42373b",
    wall: "#6e565c",
    buoy: "#ffbf00",
  },
  crown: {
    elev: 28,
    azim: 152,
    turbidity: 2.6,
    rayleigh: 1.4,
    mie: 0.005,
    mieG: 0.8,
    clouds: 0.45,
    fog: "#c8d9f0",
    sunColor: "#fff4d9",
    sunInt: 2.55,
    hemiSky: "#edf4ff",
    hemiGround: "#4b698f",
    waterDeep: "#083766",
    waterShallow: "#187cc2",
    waterSky: "#a6ccf0",
    foam: "#fff7db",
    waterGlow: "#000000",
    rock: "#5c5966",
    shore: "#d9ccb0",
    foliage: "#4c804e",
    floors: ["#e6b835", "#e05883", "#36a4cc", "#57ba6d", "#8e66d6"],
    pillar: "#949bb3",
    wall: "#f0ecf7",
    buoy: "#ffd000",
  },
};

const DRAW_BEHIND = 16;

type Bar = NonNullable<Course["sections"][number]["bars"]>[number];
type Hammer = NonNullable<Course["sections"][number]["hammers"]>[number];
type Mover = NonNullable<Course["sections"][number]["movers"]>[number];
type Pusher = NonNullable<Course["sections"][number]["pushers"]>[number];
type Bumper = NonNullable<Course["sections"][number]["bumpers"]>[number];
type Stopper = NonNullable<Course["sections"][number]["stoppers"]>[number];
type Roller = NonNullable<Course["sections"][number]["rollers"]>[number];
type Spinner = NonNullable<Course["sections"][number]["spinners"]>[number];
type Seesaw = NonNullable<Course["sections"][number]["seesaws"]>[number];
type Gate = NonNullable<Course["sections"][number]["gates"]>[number];
type Laser = NonNullable<Course["sections"][number]["lasers"]>[number];
type SpringPad = NonNullable<Course["sections"][number]["springs"]>[number];

type Dyn =
  | { k: "bar"; o: THREE.Object3D; b: Bar }
  | { k: "hammer"; o: THREE.Object3D; h: Hammer }
  | { k: "mover"; o: THREE.Object3D; m: Mover }
  | { k: "tile"; o: THREE.Object3D; key: number; y0: number; x0: number }
  | { k: "pusher"; o: THREE.Object3D; p: Pusher }
  | { k: "door"; o: THREE.Object3D; key: number; fall: number }
  | { k: "bumper"; o: THREE.Object3D; key: number; b: Bumper }
  | { k: "stopper"; o: THREE.Object3D; st: Stopper; baseX: number }
  | { k: "roller"; o: THREE.Object3D; rr: Roller }
  | { k: "spinner"; o: THREE.Object3D; sp: Spinner }
  | { k: "seesaw"; o: THREE.Object3D; sw: Seesaw }
  | { k: "gate"; left: THREE.Object3D; right: THREE.Object3D; gt: Gate; jawW: number }
  | { k: "laser"; o: THREE.Object3D; ls: Laser }
  | { k: "spring"; o: THREE.Object3D; key: number; sp: SpringPad };

type SecView = { g: THREE.Group; z0: number; z1: number; dyn: Dyn[] };

type Particle = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  s0: number;
  grav: number;
  color: THREE.Color;
};

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();
const _euler = new THREE.Euler();

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, repeat = true, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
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

/** Deterministic 2D value noise for realistic coastal terrain ridges */
function hash2(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}
function noise2(x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy),
    b = hash2(ix + 1, iy),
    c = hash2(ix, iy + 1),
    d = hash2(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
function fbm2(x: number, y: number) {
  return noise2(x, y) * 0.55 + noise2(x * 2.03, y * 2.03) * 0.28 + noise2(x * 4.11, y * 4.11) * 0.17;
}

export class RaceScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cams: THREE.PerspectiveCamera[] = [];
  private views: number[] = [0];
  private secs: SecView[] = [];
  private runners: RunnerRig[] = [];
  /** players shown as the clay man (swapped in once the model has loaded) */
  private clay: (Clay | null)[] = [];
  private disposed = false;
  private charAssets: ReturnType<typeof createCharAssets>;
  private sun: THREE.DirectionalLight;
  private sunDir = new THREE.Vector3();
  private sky: Sky;
  private water: THREE.Mesh;
  private waterMat: THREE.ShaderMaterial;
  private theme: ThemeStyle;
  private geos = new Map<string, THREE.BufferGeometry>();
  private mats = new Map<string, THREE.Material>();
  private textures: THREE.Texture[] = [];
  private tex: Record<string, THREE.Texture> = {};
  private envRT: THREE.WebGLRenderTarget | null = null;
  private w = 1;
  private h = 1;
  private shadows: boolean;
  private drawAhead: number;
  private shake = 0;

  private pMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private pCursor = 0;

  private buoys: THREE.InstancedMesh | null = null;
  private buoyBase: { x: number; z: number; ph: number; s: number }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private course: Course,
    looks: SeatLook[],
    private lite: boolean,
    dpr: number,
  ) {
    this.theme = THEMES[course.theme] ?? THEMES.sky;
    this.shadows = !lite;
    this.drawAhead = lite ? 88 : 132;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(dpr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.65;
    if (this.shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    // Compute physical sun direction vector from elevation & azimuth
    const phi = THREE.MathUtils.degToRad(90 - this.theme.elev);
    const theta = THREE.MathUtils.degToRad(this.theme.azim);
    this.sunDir.setFromSphericalCoords(1, phi, theta).normalize();

    this.scene.fog = new THREE.FogExp2(this.theme.fog, lite ? 0.009 : 0.0068);
    this.scene.add(new THREE.HemisphereLight(this.theme.hemiSky, this.theme.hemiGround, lite ? 1.5 : 1.0));
    this.sun = new THREE.DirectionalLight(this.theme.sunColor, lite ? 1.7 : this.theme.sunInt);
    this.sun.position.copy(this.sunDir).multiplyScalar(25);
    if (this.shadows) {
      this.sun.castShadow = true;
      const s = this.sun.shadow;
      s.mapSize.set(1024, 1024);
      s.camera.left = -18;
      s.camera.right = 18;
      s.camera.top = 18;
      s.camera.bottom = -18;
      s.camera.near = 1;
      s.camera.far = 70;
      s.bias = -0.0006;
      s.normalBias = 0.03;
      s.radius = 2.5;
    }
    this.scene.add(this.sun, this.sun.target);

    this.sky = this.buildSky();
    if (!lite) this.bakeSkyEnv();

    this.makeTextures();
    const { mesh: water, mat: waterMat } = this.buildWater();
    this.water = water;
    this.waterMat = waterMat;

    this.buildCourse();
    this.buildEnvironment();
    this.charAssets = createCharAssets(lite);
    looks.forEach((l, i) => this.runners.push(buildCharacter(this.charAssets, this.scene, l, i, this.shadows)));
    // every runner (players and Senevi bots alike) becomes a clay man in their own colour once
    // the model arrives; until then, or if it can't load, the built-in mascots run
    this.clay = looks.map(() => null);
    loadClayman()
      .then((gltf) => {
        if (this.disposed) return;
        looks.forEach((l, i) => {
          const v = this.runners[i];
          const c = makeClay(gltf, l.color, lite, this.shadows);
          v.body.visible = false;
          v.feet.forEach((f) => (f.visible = false));
          // keep the dizzy stars and sweat drops (they live on the hidden mascot body)
          v.g.add(v.stars, v.sweat);
          v.stars.position.y += 0.18;
          v.g.add(c.root);
          this.clay[i] = c;
        });
      })
      .catch(() => {
        /* offline / blocked: keep the mascots */
      });

    const maxP = lite ? 28 : 88;
    const pGeo = this.g("pGeo", () => new THREE.IcosahedronGeometry(0.18, lite ? 0 : 1));
    const pMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    this.mats.set("pMat", pMat);
    this.pMesh = new THREE.InstancedMesh(pGeo, pMat, maxP);
    this.pMesh.frustumCulled = false;
    this.pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < maxP; i++) {
      this.particles.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 1, grav: 16, color: new THREE.Color("#ffffff") });
      _mat4.makeScale(0, 0, 0);
      this.pMesh.setMatrixAt(i, _mat4);
      this.pMesh.setColorAt(i, _col.set("#ffffff"));
    }
    this.scene.add(this.pMesh);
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

  private m(
    color: string,
    o: { map?: string; bump?: string; bumpScale?: number; rough?: number; metal?: number; basic?: boolean; opacity?: number; emissive?: string; env?: number } = {},
  ) {
    const key = `${color}|${o.map ?? ""}|${o.bump ?? ""}|${o.rough ?? ""}|${o.metal ?? ""}|${o.basic ? 1 : 0}|${o.opacity ?? 1}|${o.emissive ?? ""}|${o.env ?? ""}`;
    let mat = this.mats.get(key);
    if (mat) return mat;
    const map = o.map ? this.tex[o.map] : undefined;
    const bumpMap = !this.lite && o.bump ? this.tex[o.bump] : undefined;
    const transparent = o.opacity !== undefined;
    if (o.basic) mat = new THREE.MeshBasicMaterial({ color, map, transparent, opacity: o.opacity ?? 1, depthWrite: !transparent });
    else if (this.lite) mat = new THREE.MeshLambertMaterial({ color, map, transparent, opacity: o.opacity ?? 1, emissive: o.emissive ?? "#000000" });
    else
      mat = new THREE.MeshStandardMaterial({
        color,
        map,
        bumpMap,
        bumpScale: bumpMap ? o.bumpScale ?? 0.035 : 0,
        roughness: o.rough ?? 0.48,
        metalness: o.metal ?? 0,
        transparent,
        opacity: o.opacity ?? 1,
        emissive: o.emissive ?? "#000000",
        envMapIntensity: o.env ?? 0.85,
      });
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

  /* ---------------- atmospheric sky & IBL ---------------- */
  private configureSky(sky: Sky, clouds: boolean) {
    const u = sky.material.uniforms;
    u.turbidity.value = this.theme.turbidity;
    u.rayleigh.value = this.theme.rayleigh;
    u.mieCoefficient.value = this.theme.mie;
    u.mieDirectionalG.value = this.theme.mieG;
    u.sunPosition.value.copy(this.sunDir).multiplyScalar(400000);
    u.cloudScale.value = 0.00022;
    u.cloudSpeed.value = 0.000018;
    u.cloudCoverage.value = clouds ? this.theme.clouds : 0;
    u.cloudDensity.value = 0.48;
    u.cloudElevation.value = 0.52;
  }

  private buildSky() {
    const sky = new Sky();
    sky.scale.setScalar(4000);
    this.configureSky(sky, !this.lite);
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.mats.set("skyMat", sky.material);
    this.geos.set("skyGeo", sky.geometry);
    return sky;
  }

  private bakeSkyEnv() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const s = new Sky();
    s.scale.setScalar(100);
    this.configureSky(s, false);
    s.material.uniforms.showSunDisc.value = 0;
    envScene.add(s);
    const seaBounce = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: this.theme.waterShallow }));
    seaBounce.rotation.x = -Math.PI / 2;
    seaBounce.position.y = -4;
    envScene.add(seaBounce);
    this.envRT = pmrem.fromScene(envScene, 0.03);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.72;
    s.geometry.dispose();
    s.material.dispose();
    seaBounce.geometry.dispose();
    (seaBounce.material as THREE.Material).dispose();
    pmrem.dispose();
  }

  /* ---------------- realistic single-draw-call ocean shader ---------------- */
  private buildWater() {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDir.clone() },
        uSunColor: { value: new THREE.Color(this.theme.sunColor) },
        uDeep: { value: new THREE.Color(this.theme.waterDeep) },
        uShallow: { value: new THREE.Color(this.theme.waterShallow) },
        uSky: { value: new THREE.Color(this.theme.waterSky) },
        uFoam: { value: new THREE.Color(this.theme.foam) },
        uGlow: { value: new THREE.Color(this.theme.waterGlow) },
        uFogColor: { value: new THREE.Color(this.theme.fog) },
        uFogDensity: { value: this.lite ? 0.009 : 0.0068 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uDeep;
        uniform vec3 uShallow;
        uniform vec3 uSky;
        uniform vec3 uFoam;
        uniform vec3 uGlow;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vWorldPos;

        float wave(vec2 p, vec2 dir, float freq, float speed, float t) {
          return sin(dot(p, dir) * freq + t * speed);
        }

        vec3 waveNormal(vec2 p, float t) {
          float e = 0.08;
          ${
            this.lite
              ? `
          float h0 = wave(p, vec2(0.8, 0.6), 0.55, 1.6, t) * 0.55 + wave(p, vec2(-0.5, 0.86), 1.15, 2.2, t) * 0.3;
          float hx = wave(p + vec2(e, 0.0), vec2(0.8, 0.6), 0.55, 1.6, t) * 0.55 + wave(p + vec2(e, 0.0), vec2(-0.5, 0.86), 1.15, 2.2, t) * 0.3;
          float hz = wave(p + vec2(0.0, e), vec2(0.8, 0.6), 0.55, 1.6, t) * 0.55 + wave(p + vec2(0.0, e), vec2(-0.5, 0.86), 1.15, 2.2, t) * 0.3;
          `
              : `
          float h0 = wave(p, vec2(0.82, 0.57), 0.42, 1.4, t) * 0.48
                   + wave(p, vec2(-0.52, 0.85), 0.95, 2.1, t) * 0.28
                   + wave(p, vec2(0.31, -0.95), 1.85, 2.9, t) * 0.14
                   + wave(p, vec2(-0.91, -0.41), 3.4, 3.6, t) * 0.07;
          float hx = wave(p + vec2(e, 0.0), vec2(0.82, 0.57), 0.42, 1.4, t) * 0.48
                   + wave(p + vec2(e, 0.0), vec2(-0.52, 0.85), 0.95, 2.1, t) * 0.28
                   + wave(p + vec2(e, 0.0), vec2(0.31, -0.95), 1.85, 2.9, t) * 0.14
                   + wave(p + vec2(e, 0.0), vec2(-0.91, -0.41), 3.4, 3.6, t) * 0.07;
          float hz = wave(p + vec2(0.0, e), vec2(0.82, 0.57), 0.42, 1.4, t) * 0.48
                   + wave(p + vec2(0.0, e), vec2(-0.52, 0.85), 0.95, 2.1, t) * 0.28
                   + wave(p + vec2(0.0, e), vec2(0.31, -0.95), 1.85, 2.9, t) * 0.14
                   + wave(p + vec2(0.0, e), vec2(-0.91, -0.41), 3.4, 3.6, t) * 0.07;
          `
          }
          return normalize(vec3((h0 - hx) * 1.4, 1.0, (h0 - hz) * 1.4));
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float dist = length(cameraPosition - vWorldPos);
          // Fade normal crispness with distance to prevent aliasing shimmer
          float detail = 1.0 - smoothstep(25.0, 180.0, dist);
          vec3 N = normalize(mix(vec3(0.0, 1.0, 0.0), waveNormal(vWorldPos.xz, uTime), 0.35 + 0.65 * detail));

          // Schlick Fresnel sky reflection + deep/shallow water body
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
          vec3 body = mix(uDeep, uShallow, pow(NdotV, 0.6) * 0.75 + 0.15);
          vec3 skyRefl = mix(uFogColor, uSky, clamp(N.y * 0.5 + 0.35, 0.0, 1.0));
          vec3 col = mix(body, skyRefl, clamp(fresnel * 1.15, 0.0, 0.95)) + uGlow;

          // Sun specular glints
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(N, H), 0.0), 180.0) * 2.2 + pow(max(dot(N, H), 0.0), 28.0) * 0.22;
          col += uSunColor * spec * detail;

          // Subtle wave crest foam & arena wake foam
          float crest = smoothstep(0.24, 0.48, (1.0 - N.y) * 2.4) * detail;
          float wake = smoothstep(7.5, 4.2, abs(vWorldPos.x)) * 0.22 * (0.5 + 0.5 * sin(vWorldPos.z * 0.7 + uTime * 2.0));
          col = mix(col, uFoam, clamp(crest * 0.42 + wake, 0.0, 0.65));

          // Exponential squared horizon fog matching Three.js FogExp2
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.mats.set("waterMat", mat);
    const mesh = new THREE.Mesh(this.g("waterGeo", () => new THREE.PlaneGeometry(520, 520)), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, -4.2, 0);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return { mesh, mat };
  }

  /* ---------------- procedural diffuse + bump maps ---------------- */
  private makeTextures() {
    const T = this.tex;
    // Padded marine vinyl diffuse
    T.floor = canvasTex(128, 128, (x) => {
      x.fillStyle = "#ffffff";
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = "rgba(0,0,0,0.045)";
      for (let i = 0; i < 128; i += 32) {
        x.fillRect(i, 0, 2, 128);
        x.fillRect(0, i, 128, 2);
      }
      for (let i = 0; i < 280; i++) {
        x.fillStyle = i % 2 ? "rgba(0,0,0,0.035)" : "rgba(255,255,255,0.04)";
        x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
      }
    });
    // Quilted vinyl bump heightmap
    T.bumpVinyl = canvasTex(
      128,
      128,
      (x) => {
        x.fillStyle = "#c8c8c8";
        x.fillRect(0, 0, 128, 128);
        x.strokeStyle = "#505050";
        x.lineWidth = 4;
        for (let i = 0; i <= 128; i += 32) {
          x.beginPath();
          x.moveTo(i, 0);
          x.lineTo(i, 128);
          x.stroke();
          x.beginPath();
          x.moveTo(0, i);
          x.lineTo(128, i);
          x.stroke();
        }
        for (let i = 0; i < 320; i++) {
          x.fillStyle = i % 2 ? "#e0e0e0" : "#b0b0b0";
          x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
        }
      },
      true,
      false,
    );
    // Brushed steel / diamond plate bump
    T.bumpMetal = canvasTex(
      128,
      128,
      (x) => {
        x.fillStyle = "#888888";
        x.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 180; i++) {
          x.fillStyle = i % 2 ? "#aaaaaa" : "#686868";
          x.fillRect(0, Math.random() * 128, 128, 1);
        }
      },
      true,
      false,
    );
    // Rock / boulder bump
    T.bumpRock = canvasTex(
      128,
      128,
      (x) => {
        x.fillStyle = "#808080";
        x.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 60; i++) {
          x.fillStyle = i % 2 ? "#b8b8b8" : "#4a4a4a";
          x.beginPath();
          x.arc((i * 41) % 128, (i * 67) % 128, 4 + (i % 7) * 2, 0, Math.PI * 2);
          x.fill();
        }
      },
      true,
      false,
    );

    T.chevron = canvasTex(128, 128, (x) => {
      x.fillStyle = "#ffffff";
      x.fillRect(0, 0, 128, 128);
      x.strokeStyle = "rgba(255,115,35,0.88)";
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
    T.boost = canvasTex(128, 128, (x) => {
      x.fillStyle = "#122036";
      x.fillRect(0, 0, 128, 128);
      x.strokeStyle = "#00f5d4";
      x.lineWidth = 15;
      x.lineJoin = "round";
      for (const y of [34, 96]) {
        x.beginPath();
        x.moveTo(20, y + 16);
        x.lineTo(64, y - 18);
        x.lineTo(108, y + 16);
        x.stroke();
      }
    });
    T.conv = canvasTex(128, 128, (x) => {
      x.fillStyle = "#262b3d";
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = "#394059";
      x.fillRect(0, 0, 128, 10);
      x.fillRect(0, 64, 128, 10);
      x.strokeStyle = "#f7b731";
      x.lineWidth = 12;
      x.lineJoin = "round";
      for (const y of [36, 100]) {
        x.beginPath();
        x.moveTo(24, y + 14);
        x.lineTo(64, y - 12);
        x.lineTo(104, y + 14);
        x.stroke();
      }
    });
    T.slime = canvasTex(128, 128, (x) => {
      x.fillStyle = "#48c91c";
      x.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 18; i++) {
        x.fillStyle = i % 2 ? "#8cf542" : "#2e990c";
        x.beginPath();
        x.arc((i * 47) % 128, (i * 83) % 128, 6 + (i % 5) * 3, 0, Math.PI * 2);
        x.fill();
      }
    });
    T.ice = canvasTex(128, 128, (x) => {
      x.fillStyle = "#b5ecfc";
      x.fillRect(0, 0, 128, 128);
      x.strokeStyle = "rgba(255,255,255,0.75)";
      x.lineWidth = 3;
      for (let i = 0; i < 9; i++) {
        x.beginPath();
        x.moveTo((i * 29) % 128, 0);
        x.lineTo((i * 53) % 128, 64);
        x.lineTo((i * 97) % 128, 128);
        x.stroke();
      }
    });
    T.spinner = canvasTex(
      256,
      256,
      (x) => {
        const cols = ["#e85d5d", "#f0c237", "#52b86a", "#4287e8"];
        for (let k = 0; k < 8; k++) {
          x.fillStyle = cols[k % cols.length];
          x.beginPath();
          x.moveTo(128, 128);
          x.arc(128, 128, 128, (k * Math.PI) / 4, ((k + 1) * Math.PI) / 4);
          x.closePath();
          x.fill();
        }
        x.fillStyle = "#2d3345";
        x.beginPath();
        x.arc(128, 128, 28, 0, Math.PI * 2);
        x.fill();
      },
      false,
    );
    T.beach = canvasTex(128, 128, (x) => {
      const cols = ["#e64560", "#f5f5f5", "#f0b418", "#f5f5f5", "#327be0", "#f5f5f5"];
      for (let i = 0; i < 6; i++) {
        x.fillStyle = cols[i];
        x.fillRect((i * 128) / 6, 0, 128 / 6 + 1, 128);
      }
    });
    T.boulder = canvasTex(128, 128, (x) => {
      x.fillStyle = "#706256";
      x.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 42; i++) {
        x.fillStyle = i % 2 ? "#594c42" : "#8a7a6c";
        x.beginPath();
        x.arc((i * 37) % 128, (i * 61) % 128, 5 + (i % 7) * 2, 0, Math.PI * 2);
        x.fill();
      }
    });
    T.spike = canvasTex(128, 128, (x) => {
      x.fillStyle = "#2b2f45";
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = "#eb4272";
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++) {
          x.beginPath();
          x.arc(16 + c * 32, 16 + r * 32, 7, 0, Math.PI * 2);
          x.fill();
        }
    });
    T.candy = canvasTex(64, 64, (x) => stripes(x, 64, "#f5f5f5", "#e84353"));
    T.hazard = canvasTex(64, 64, (x) => stripes(x, 64, "#f5be18", "#232638"));
    T.honey = canvasTex(128, 128, (x) => {
      x.fillStyle = "#ffffff";
      x.fillRect(0, 0, 128, 128);
      x.strokeStyle = "rgba(150,95,0,0.38)";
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
    T.door = canvasTex(
      128,
      192,
      (x) => {
        x.fillStyle = "#ffffff";
        x.fillRect(0, 0, 128, 192);
        x.strokeStyle = "rgba(0,0,0,0.2)";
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
            x.fillStyle = (i + j) % 2 ? "#15161c" : "#f5f5f5";
            x.fillRect(i * 8, j * 8, 8, 8);
          }
      },
      false,
    );
    T.checker.magFilter = THREE.NearestFilter;
    Object.values(T).forEach((t) => this.textures.push(t));
  }

  /* ---------------- the course ---------------- */
  private buildCourse() {
    const cyl = this.g("cyl", () => new THREE.CylinderGeometry(1, 1, 1, this.lite ? 10 : 18));
    const foam = this.g("foamTube", () => new THREE.CylinderGeometry(0.16, 0.16, 1, 10));
    const steel = () => this.m("#394054", { bump: "bumpMetal", bumpScale: 0.025, rough: 0.32, metal: 0.72 });
    const concrete = () => this.m("#7c8491", { bump: "bumpRock", bumpScale: 0.03, rough: 0.88, metal: 0.05 });
    const palette = this.theme.floors;

    this.course.sections.forEach((s, si) => {
      const g = new THREE.Group();
      const dyn: Dyn[] = [];
      const base = s.kind === "checkpoint" || s.kind === "start" ? "#f5f7fa" : s.kind === "finish" ? "#fff3e6" : palette[si % palette.length];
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
        const mat = this.lite
          ? new THREE.MeshLambertMaterial({ color: base, map: tex })
          : new THREE.MeshStandardMaterial({
              color: base,
              map: tex,
              bumpMap: this.tex.bumpVinyl,
              bumpScale: 0.03,
              roughness: 0.5,
              metalness: 0.05,
              envMapIntensity: 0.7,
            });
        this.mats.set(`floor-${si}-${fi}`, mat);
        g.add(this.mesh(this.rbox(w, 0.9, d, 0.2), mat, cx, -0.45, cz, false, true));

        if (!this.lite)
          for (const ex of [f.x0, f.x1]) {
            const b = this.mesh(foam, this.m("#edf2f7", { bump: "bumpVinyl", rough: 0.6 }), ex, 0.02, cz, false, true);
            b.rotation.x = Math.PI / 2;
            b.scale.y = Math.max(0.2, d - 0.3);
            g.add(b);
          }
        // Marine steel piling + concrete waterline caisson
        if (d > 2.5) {
          const pr = Math.min(0.65, w / 6);
          const p = this.mesh(cyl, steel(), cx, -2.6, cz, false, false);
          p.scale.set(pr, 4.2, pr);
          g.add(p);
          const caisson = this.mesh(cyl, concrete(), cx, -4.3, cz, false, false);
          caisson.scale.set(pr * 1.45, 1.4, pr * 1.45);
          g.add(caisson);
        }
      });

      // Floor zones
      s.zones?.forEach((zn) => {
        const zw = zn.x1 - zn.x0,
          zd = zn.z1 - zn.z0,
          cx = (zn.x0 + zn.x1) / 2,
          cz = (zn.z0 + zn.z1) / 2;
        if (zn.kind === "boost") {
          const m = this.m("#ffffff", { map: "boost", rough: 0.22, emissive: "#005c50" });
          g.add(this.mesh(this.rbox(zw, 0.06, zd, 0.02), m, cx, 0.02, cz, false, true));
        } else if (zn.kind === "slime") {
          const m = this.m("#a8f564", { map: "slime", rough: 0.12, emissive: "#1f5e08" });
          g.add(this.mesh(this.rbox(zw, 0.06, zd, 0.02), m, cx, 0.025, cz, false, true));
        } else if (zn.kind === "ice") {
          const m = this.m("#e6faff", { map: "ice", rough: 0.08, metal: 0.12, emissive: "#154b5e" });
          g.add(this.mesh(this.rbox(zw, 0.06, zd, 0.02), m, cx, 0.025, cz, false, true));
        } else {
          const m = this.m("#ffffff", { map: "conv", bump: "bumpMetal", rough: 0.55 });
          const pad = this.mesh(this.rbox(zw, 0.08, zd, 0.03), m, cx, 0.02, cz, false, true);
          if (zn.kind === "convL") pad.rotation.y = Math.PI / 2;
          else if (zn.kind === "convR") pad.rotation.y = -Math.PI / 2;
          else if (zn.kind === "convBack") pad.rotation.y = Math.PI;
          g.add(pad);
        }
      });

      // Turntables
      s.spinners?.forEach((sp) => {
        const o = new THREE.Group();
        o.position.set(sp.x, -0.36, sp.cz);
        const disc = this.mesh(
          this.g(`sp-${sp.r}`, () => new THREE.CylinderGeometry(sp.r, sp.r, 0.72, this.lite ? 18 : 28)),
          this.m("#ffffff", { map: "spinner", bump: "bumpVinyl", rough: 0.38 }),
          0,
          0,
          0,
          false,
          true,
        );
        o.add(disc);
        const rim = this.mesh(this.g(`spRim-${sp.r}`, () => new THREE.TorusGeometry(sp.r, 0.12, 8, this.lite ? 20 : 32)), steel(), 0, 0.32, 0, false, false);
        rim.rotation.x = Math.PI / 2;
        o.add(rim);
        const p = this.mesh(cyl, steel(), sp.x, -2.6, sp.cz, false, false);
        p.scale.set(0.7, 4.2, 0.7);
        const caisson = this.mesh(cyl, concrete(), sp.x, -4.3, sp.cz, false, false);
        caisson.scale.set(1.1, 1.4, 1.1);
        g.add(p, caisson, o);
        dyn.push({ k: "spinner", o, sp });
      });

      // Dynamic tilting seesaw bridges
      s.seesaws?.forEach((sw) => {
        const sd = sw.z1 - sw.z0,
          cz = (sw.z0 + sw.z1) / 2;
        const p = this.mesh(cyl, steel(), 0, -2.6, cz, false, false);
        p.scale.set(0.55, 4.2, 0.55);
        const caisson = this.mesh(cyl, concrete(), 0, -4.3, cz, false, false);
        caisson.scale.set(0.95, 1.4, 0.95);
        // steel pivot axle along Z
        const axle = this.mesh(cyl, steel(), 0, -0.45, cz, false, false);
        axle.rotation.x = Math.PI / 2;
        axle.scale.set(0.22, sd + 0.3, 0.22);
        g.add(p, caisson, axle);

        const o = new THREE.Group();
        o.position.set(0, 0, cz);
        o.add(this.mesh(this.rbox(sw.width, 0.45, sd, 0.12), this.m("#ff9248", { map: "floor", bump: "bumpVinyl", rough: 0.45 }), 0, -0.22, 0));
        // safety side strips
        for (const sx of [-1, 1]) {
          o.add(this.mesh(this.rbox(0.24, 0.16, sd - 0.2, 0.05), this.m("#ffffff", { map: "hazard", rough: 0.5 }), sx * (sw.width / 2 - 0.12), 0.08, 0));
        }
        g.add(o);
        dyn.push({ k: "seesaw", o, sw });
      });

      // Closing hydraulic piston gates
      s.gates?.forEach((gt) => {
        const jawW = HALF * 0.95;
        for (const sx of [-1, 1]) {
          const post = this.mesh(cyl, steel(), sx * (HALF + 0.45), 1.6, gt.cz);
          post.scale.set(0.22, 3.2, 0.22);
          g.add(post);
        }
        g.add(this.mesh(this.rbox(2 * HALF + 1.1, 0.32, 0.52, 0.08), steel(), 0, 3.2, gt.cz));
        const left = new THREE.Group();
        const right = new THREE.Group();
        left.position.set(0, 1.25, gt.cz);
        right.position.set(0, 1.25, gt.cz);
        const jawMat = this.m("#ff5964", { map: "hazard", bump: "bumpVinyl", rough: 0.4 });
        const padMat = this.m("#eef2f8", { bump: "bumpVinyl", rough: 0.65 });
        left.add(this.mesh(this.rbox(jawW, 2.3, 0.68, 0.14), jawMat, 0, 0, 0));
        left.add(this.mesh(this.rbox(0.22, 2.1, 0.72, 0.08), padMat, jawW / 2 - 0.05, 0, 0));
        right.add(this.mesh(this.rbox(jawW, 2.3, 0.68, 0.14), jawMat, 0, 0, 0));
        right.add(this.mesh(this.rbox(0.22, 2.1, 0.72, 0.08), padMat, -jawW / 2 + 0.05, 0, 0));
        g.add(left, right);
        dyn.push({ k: "gate", left, right, gt, jawW });
      });

      // Oscillating shock lasers
      s.lasers?.forEach((ls) => {
        const lw = ls.x1 - ls.x0,
          cx = (ls.x0 + ls.x1) / 2;
        for (const sx of [ls.x0 - 0.18, ls.x1 + 0.18]) {
          const post = this.mesh(cyl, steel(), sx, 1.15, ls.cz);
          post.scale.set(0.16, 2.3, 0.16);
          g.add(post);
        }
        const o = new THREE.Group();
        o.position.set(cx, ls.yMin, ls.cz);
        const beam = this.mesh(this.g(`ls-${lw}`, () => new THREE.CylinderGeometry(0.08, 0.08, lw, 10)), this.m("#ff2a6d", { basic: true }), 0, 0, 0, false, false);
        beam.rotation.z = Math.PI / 2;
        const glow = this.mesh(this.g(`lsG-${lw}`, () => new THREE.CylinderGeometry(0.18, 0.18, lw, 10)), this.m("#ff6699", { basic: true, opacity: 0.32 }), 0, 0, 0, false, false);
        glow.rotation.z = Math.PI / 2;
        o.add(beam, glow);
        g.add(o);
        dyn.push({ k: "laser", o, ls });
      });

      // Spring launch pads
      s.springs?.forEach((sp, spi) => {
        const o = new THREE.Group();
        o.position.set(sp.x, 0, sp.cz);
        const basePad = this.mesh(this.g(`spBase-${sp.r}`, () => new THREE.CylinderGeometry(sp.r, sp.r * 1.06, 0.16, 18)), steel(), 0, 0.08, 0);
        const coil = this.mesh(this.g(`spCoil-${sp.r}`, () => new THREE.TorusGeometry(sp.r * 0.55, 0.08, 8, 16)), this.m("#cbd5e1", { metal: 0.85, rough: 0.25 }), 0, 0.22, 0);
        coil.rotation.x = Math.PI / 2;
        const top = this.mesh(this.g(`spTop-${sp.r}`, () => new THREE.CylinderGeometry(sp.r * 0.92, sp.r * 0.92, 0.18, 18)), this.m("#00e5ff", { emissive: "#005566", rough: 0.2 }), 0, 0.34, 0);
        const ring = this.mesh(this.g(`spRing-${sp.r}`, () => new THREE.TorusGeometry(sp.r * 0.92, 0.07, 8, 20)), this.m("#ffe033", { emissive: "#5c4a00", rough: 0.25 }), 0, 0.42, 0, false, false);
        ring.rotation.x = Math.PI / 2;
        o.add(basePad, coil, top, ring);
        g.add(o);
        dyn.push({ k: "spring", o, key: springKey(si, spi), sp });
      });

      if (s.walls)
        for (const sx of [-1, 1]) {
          g.add(this.mesh(this.rbox(0.38, 0.85, s.len - 0.2, 0.15), this.m(this.theme.wall, { bump: "bumpVinyl", rough: 0.7 }), sx * (HALF + 0.19), 0.42, s.z0 + s.len / 2));
        }

      const arch = (z: number, color: string, checker: boolean) => {
        for (const sx of [-1, 1]) {
          const post = this.mesh(cyl, steel(), sx * (HALF + 0.35), 2.1, z);
          post.scale.set(0.22, 4.2, 0.22);
          g.add(post);
          g.add(this.mesh(this.g("ball", () => new THREE.SphereGeometry(0.36, 16, 10)), this.m(color, { rough: 0.2, metal: 0.15 }), sx * (HALF + 0.35), 4.3, z));
        }
        g.add(this.mesh(this.rbox(2 * HALF + 0.9, 0.72, 0.36, 0.14), checker ? this.m("#ffffff", { map: "checker", rough: 0.4 }) : this.m(color, { rough: 0.35 }), 0, 3.85, z));
      };
      if (s.kind === "start") arch(s.z0 + 8, "#ff6a00", false);
      if (s.kind === "checkpoint") arch(s.z0 + s.len / 2, "#06d6a0", false);
      if (s.kind === "finish") arch(this.course.finishZ, "#ffffff", true);

      s.bars?.forEach((b, k) => {
        if (k === 0) {
          const p = this.mesh(cyl, this.m("#ffffff", { map: "hazard", bump: "bumpMetal", rough: 0.4 }), 0, 0.95, b.cz);
          p.scale.set(0.45, 1.9, 0.45);
          g.add(p);
          g.add(this.mesh(this.g("cap", () => new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), steel(), 0, 1.9, b.cz));
        }
        const pivot = new THREE.Group();
        pivot.position.set(0, b.y, b.cz);
        const bar = this.mesh(this.g(`bar${b.len}`, () => new THREE.CapsuleGeometry(0.19, b.len * 2 - 0.4, 4, 12)), this.m(b.y < 1 ? "#ffffff" : "#ffe2c2", { map: "candy", bump: "bumpVinyl", rough: 0.25 }));
        bar.rotation.z = Math.PI / 2;
        pivot.add(bar);
        g.add(pivot);
        dyn.push({ k: "bar", o: pivot, b });
      });

      s.hammers?.forEach((h) => {
        for (const sx of [-1, 1]) {
          const post = this.mesh(cyl, steel(), sx * (HALF + 0.55), (HAMMER_TOP + 0.4) / 2, h.cz);
          post.scale.set(0.2, HAMMER_TOP + 0.4, 0.2);
          g.add(post);
        }
        const beam = this.mesh(cyl, steel(), 0, HAMMER_TOP + 0.2, h.cz);
        beam.rotation.z = Math.PI / 2;
        beam.scale.set(0.18, 2 * HALF + 1.4, 0.18);
        g.add(beam);
        const pivot = new THREE.Group();
        pivot.position.set(0, HAMMER_TOP, h.cz);
        const arm = this.mesh(cyl, steel(), 0, -HAMMER_ARM / 2, 0);
        arm.scale.set(0.09, HAMMER_ARM, 0.09);
        pivot.add(arm);
        const head = this.mesh(this.g("hammerHead", () => new THREE.CapsuleGeometry(0.62, 0.7, 6, 16)), this.m("#f57316", { bump: "bumpVinyl", rough: 0.35 }), 0, -HAMMER_ARM, 0);
        head.rotation.x = Math.PI / 2;
        pivot.add(head);
        for (const sz of [-1, 1]) {
          const capM = this.mesh(this.g("hammerCap", () => new THREE.CylinderGeometry(0.5, 0.5, 0.12, 18)), steel(), 0, -HAMMER_ARM, sz * 0.98);
          capM.rotation.x = Math.PI / 2;
          pivot.add(capM);
        }
        g.add(pivot);
        dyn.push({ k: "hammer", o: pivot, h });
      });

      s.movers?.forEach((mv) => {
        const o = new THREE.Group();
        o.position.set(0, 0, mv.cz);
        o.add(this.mesh(this.rbox(mv.size, 0.6, mv.depth, 0.2), this.m("#39b5e6", { bump: "bumpVinyl", rough: 0.32 }), 0, -0.3, 0));
        for (const sz of [-1, 1]) o.add(this.mesh(this.rbox(mv.size * 0.6, 0.05, 0.3, 0.02), this.m("#ffffff", { rough: 0.5 }), 0, 0.01, sz * (mv.depth / 2 - 0.6), false, true));
        g.add(o);
        dyn.push({ k: "mover", o, m: mv });
      });

      s.tiles?.forEach((tl, k) => {
        const o = this.mesh(
          this.rbox(tl.size - 0.16, 0.5, tl.size - 0.16, 0.12),
          this.m((k + Math.floor(k / 4)) % 2 ? "#ffd84d" : "#f5b82e", { map: "honey", bump: "bumpVinyl", rough: 0.35 }),
          tl.x0 + tl.size / 2,
          -0.25,
          tl.z0 + tl.size / 2,
        );
        g.add(o);
        dyn.push({ k: "tile", o, key: tileKey(si, k), y0: -0.25, x0: tl.x0 + tl.size / 2 });
      });

      s.pushers?.forEach((p) => {
        g.add(this.mesh(this.rbox(0.9, 2.4, 2.8, 0.18), this.m("#ffffff", { map: "hazard", bump: "bumpMetal", rough: 0.45 }), p.side * (HALF + 0.85), 1.2, p.cz));
        const o = new THREE.Group();
        o.position.set(0, 0.95, p.cz);
        o.add(this.mesh(this.rbox(5.6, 1.7, 2.1, 0.32), this.m("#894ee0", { bump: "bumpVinyl", rough: 0.35 }), p.side < 0 ? -2.8 : 2.8, 0, 0));
        o.add(this.mesh(this.rbox(0.3, 1.5, 1.9, 0.14), this.m("#ffd1f2", { bump: "bumpVinyl", rough: 0.65 }), p.side < 0 ? -0.05 : 0.05, 0, 0));
        g.add(o);
        dyn.push({ k: "pusher", o, p });
      });

      s.bumpers?.forEach((bm, bi) => {
        const o = new THREE.Group();
        o.position.set(bm.x, 0, bm.cz);
        const col = bm.kind === "super" ? "#f23074" : "#f58822";
        const rimCol = bm.kind === "super" ? "#ffd94a" : "#ffffff";
        const stem = this.mesh(cyl, steel(), 0, 0.35, 0);
        stem.scale.set(bm.r * 0.45, 0.7, bm.r * 0.45);
        o.add(stem);
        const cap = this.mesh(
          this.g(`bmCap-${bm.r}`, () => new THREE.CylinderGeometry(bm.r, bm.r * 0.86, 0.55, this.lite ? 12 : 20)),
          this.m(col, { bump: "bumpVinyl", rough: 0.2, emissive: bm.kind === "super" ? "#40091c" : "#000000" }),
          0,
          0.88,
          0,
        );
        o.add(cap);
        const ring = this.mesh(
          this.g(`bmRing-${bm.r}`, () => new THREE.TorusGeometry(bm.r * 0.96, 0.11, 8, this.lite ? 14 : 24)),
          this.m(rimCol, { rough: 0.25, emissive: bm.kind === "super" ? "#5c4900" : "#1a1a1a" }),
          0,
          1.1,
          0,
          false,
          false,
        );
        ring.rotation.x = Math.PI / 2;
        o.add(ring);
        g.add(o);
        dyn.push({ k: "bumper", o, key: bumperKey(si, bi), b: bm });
      });

      s.stoppers?.forEach((st) => {
        const sw = st.x1 - st.x0,
          cx = (st.x0 + st.x1) / 2;
        g.add(this.mesh(this.rbox(sw + 0.14, 0.08, 0.74, 0.03), steel(), cx, 0.02, st.cz, false, true));
        const o = new THREE.Group();
        o.position.set(cx, 0, st.cz);
        const blockColor = st.kind === "hurdle" ? "#f5b80a" : "#eb4264";
        o.add(this.mesh(this.rbox(sw, st.h, 0.56, 0.1), this.m(blockColor, { map: "hazard", bump: "bumpMetal", rough: 0.35 }), 0, -st.h / 2, 0));
        o.add(this.mesh(this.rbox(sw - 0.08, 0.14, 0.58, 0.04), this.m(st.kind === "hurdle" ? "#ffd166" : "#ff758f", { rough: 0.22, emissive: "#3a1018" }), 0, -0.06, 0, false, false));
        g.add(o);
        dyn.push({ k: "stopper", o, st, baseX: cx });
      });

      s.rollers?.forEach((rr) => {
        const o = new THREE.Group();
        o.position.set(rr.x, rr.r, rr.cz);
        const ball = this.mesh(
          this.g(`rol-${rr.r}`, () => new THREE.SphereGeometry(rr.r, this.lite ? 12 : 20, this.lite ? 10 : 16)),
          this.m("#ffffff", { map: rr.style, bump: rr.style === "boulder" ? "bumpRock" : "bumpVinyl", rough: rr.style === "boulder" ? 0.85 : 0.2 }),
          0,
          0,
          0,
        );
        o.add(ball);
        g.add(o);
        dyn.push({ k: "roller", o, rr });
      });

      s.doors?.forEach((row, ri) => {
        for (let d = 0; d <= DOORS; d++) g.add(this.mesh(this.rbox(0.18, 2.9, 0.5, 0.08), steel(), -HALF + d * DOOR_W, 1.45, row.cz));
        g.add(this.mesh(this.rbox(2 * HALF + 0.4, 0.3, 0.5, 0.1), steel(), 0, 2.95, row.cz));
        const colors = ["#32a6e3", "#e8508e", "#4fc468", "#f0a626", "#8d5ee8"];
        for (let d = 0; d < DOORS; d++) {
          const o = new THREE.Group();
          o.position.set(-HALF + (d + 0.5) * DOOR_W, 0, row.cz + 0.12);
          o.add(this.mesh(this.rbox(DOOR_W - 0.22, 2.55, 0.24, 0.08), this.m(colors[(d + ri) % colors.length], { map: "door", bump: "bumpVinyl", rough: 0.35 }), 0, 1.3, 0));
          g.add(o);
          dyn.push({ k: "door", o, key: doorKey(si, ri, d), fall: 0 });
        }
      });

      g.visible = false;
      this.scene.add(g);
      this.secs.push({ g, z0: s.z0, z1: s.z0 + s.len, dyn });
    });
  }

  /** Realistic coastal mountain headlands rising out of the ocean + bobbing marine buoys */
  private buildEnvironment() {
    const len = this.course.length + 240;
    const zStart = -80;
    const segZ = this.lite ? 42 : 78;
    const segX = this.lite ? 10 : 16;

    const cRock = new THREE.Color(this.theme.rock);
    const cShore = new THREE.Color(this.theme.shore);
    const cFol = new THREE.Color(this.theme.foliage);

    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(140, len, segX, segZ);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i); // -70..+70
        const lz = pos.getZ(i) + len / 2 + zStart;
        const wx = side * (95 + lx * side); // inner edge ~25m from track center, outer ~165m
        // distFromInner: 0 at water edge, 1 at far ridge
        const t = Math.max(0, Math.min(1, (Math.abs(wx) - 28) / 115));
        const ridge = fbm2(wx * 0.028 + side * 7.3, lz * 0.018);
        const peaks = fbm2(wx * 0.065, lz * 0.055);
        // Smooth coastal bays: occasionally dip below water for natural coves!
        const bay = Math.sin(lz * 0.021 + side * 1.4) * 0.5 + 0.5;
        const h = -6.2 + Math.pow(t, 1.35) * (18 + 38 * ridge * (0.45 + 0.7 * bay) + 12 * peaks);
        pos.setXYZ(i, wx, h, lz);

        // Altitude-based terrain coloration (waterline rock -> shore -> foliage -> mountain peak)
        if (h < -2.6) _col.copy(cShore).lerp(cRock, 0.35);
        else if (h < 1.5) _col.copy(cShore).lerp(cFol, (h + 2.6) / 4.1);
        else if (h < 18) _col.copy(cFol).lerp(cRock, Math.max(0, (h - 9) / 14));
        else _col.copy(cRock).lerp(cShore, 0.2);

        colors[i * 3] = _col.r;
        colors[i * 3 + 1] = _col.g;
        colors[i * 3 + 2] = _col.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      this.geos.set(`coast-${side}`, geo);
      const mat = this.lite
        ? new THREE.MeshLambertMaterial({ vertexColors: true })
        : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02, envMapIntensity: 0.35 });
      this.mats.set(`coastMat-${side}`, mat);
      const terrain = new THREE.Mesh(geo, mat);
      if (this.shadows) terrain.receiveShadow = true;
      this.scene.add(terrain);
    }

    // Marine channel buoys bobbing in the water alongside the course
    const nb = this.lite ? 22 : 52;
    const bGeo = this.g("buoy", () => new THREE.CylinderGeometry(0.32, 0.48, 1.2, this.lite ? 8 : 12));
    this.buoys = new THREE.InstancedMesh(bGeo, this.m(this.theme.buoy, { bump: "bumpVinyl", rough: 0.3 }), nb);
    this.buoys.frustumCulled = false;
    for (let i = 0; i < nb; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (9.5 + (i % 4) * 3.5);
      const z = (i / nb) * this.course.length;
      this.buoyBase.push({ x, z, ph: i * 1.4, s: 0.9 + (i % 3) * 0.2 });
    }
    this.scene.add(this.buoys);
  }

  /* ---------------- particle bursts ---------------- */
  private spawnBurst(x: number, y: number, z: number, count: number, colorHex: string, speed = 5, up = 5, grav = 16, s0 = 1) {
    const n = this.lite ? Math.max(2, Math.ceil(count * 0.4)) : count;
    const len = this.particles.length;
    for (let i = 0; i < n; i++) {
      const p = this.particles[this.pCursor];
      this.pCursor = (this.pCursor + 1) % len;
      const a = Math.random() * Math.PI * 2;
      const sp = (0.4 + Math.random() * 0.8) * speed;
      p.x = x + (Math.random() - 0.5) * 0.35;
      p.y = y + Math.random() * 0.25;
      p.z = z + (Math.random() - 0.5) * 0.35;
      p.vx = Math.cos(a) * sp;
      p.vy = up * (0.6 + Math.random() * 0.7);
      p.vz = Math.sin(a) * sp;
      p.max = 0.35 + Math.random() * 0.35;
      p.life = p.max;
      p.s0 = s0 * (0.7 + Math.random() * 0.6);
      p.grav = grav;
      p.color.set(colorHex);
    }
  }

  emitEvent(r: Runner, ev: number, watched: boolean) {
    if (ev & EV.jump) this.spawnBurst(r.x, r.y + 0.1, r.z, 5, "#ffffff", 2.2, 2.0, 8, 0.75);
    if (ev & EV.land) this.spawnBurst(r.x, r.y + 0.1, r.z, 6, "#ffffff", 3.0, 1.8, 10, 0.8);
    if (ev & EV.spring) {
      this.spawnBurst(r.x, r.y + 0.3, r.z, 12, "#00f5d4", 5.5, 7.5, 10, 1.2);
      if (watched) this.shake = Math.max(this.shake, 0.16);
    }
    if (ev & EV.boing) {
      this.spawnBurst(r.x, r.y + 0.6, r.z, 10, "#ff4d9d", 6.5, 5.5, 14, 1.15);
      if (watched) this.shake = Math.max(this.shake, 0.18);
    }
    if (ev & (EV.hit | EV.bonk)) {
      this.spawnBurst(r.x, r.y + 0.9, r.z, 10, "#ffbe0b", 6.0, 5.0, 15, 1.1);
      if (watched) this.shake = Math.max(this.shake, 0.24);
    }
    if (ev & EV.door) this.spawnBurst(r.x, r.y + 1.0, r.z, 9, "#a0f0ff", 5.2, 4.0, 16, 1.0);
    if (ev & EV.boost) this.spawnBurst(r.x, r.y + 0.3, r.z - 0.3, 8, "#00f5d4", 3.5, 3.0, 6, 0.9);
    if (ev & EV.slime) this.spawnBurst(r.x, r.y + 0.2, r.z, 5, "#80ff40", 3.2, 3.2, 14, 0.85);
    if (ev & EV.fall) {
      this.spawnBurst(r.x, -4.0, r.z, 16, this.theme.foam, 6.5, 9.2, 18, 1.5);
      if (watched) this.shake = Math.max(this.shake, 0.22);
    }
    if (ev & (EV.cp | EV.fin)) {
      const cols = ["#ff5a5f", "#ffc531", "#06d6a0", "#3fa8ff", "#ff6fb5"];
      cols.forEach((c) => this.spawnBurst(r.x, r.y + 1.8, r.z, 4, c, 5.8, 7.5, 11, 1.0));
    }
  }

  /* ---------------- views ---------------- */
  setViews(seats: number[]) {
    this.views = seats.slice(0, 2);
    while (this.cams.length < this.views.length) {
      const cam = new THREE.PerspectiveCamera(64, 1, 0.3, 450);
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

  /* ---------------- frame ---------------- */
  render(t: number, list: Runner[], world: World, dt: number) {
    const wt = Math.max(0, t);
    this.sky.material.uniforms.time.value = wt + 120;
    this.waterMat.uniforms.uTime.value = wt;
    this.tex.conv.offset.y = (-wt * 1.4) % 1;
    this.tex.boost.offset.y = (-wt * 1.8) % 1;

    this.shake = Math.max(0, this.shake - dt);

    this.views.forEach((seat, vi) => {
      const r = list[seat];
      const cam = this.cams[vi];
      if (!r) return;
      const baseFov = cam.aspect < 1 ? 74 : 60;
      const goalFov = baseFov + (r.boost > 0 ? 9 : 0);
      if (Math.abs(cam.fov - goalFov) > 0.05) {
        cam.fov += (goalFov - cam.fov) * Math.min(1, dt * 8);
        cam.updateProjectionMatrix();
      }
      const y = r.fall > 0 ? Math.max(r.y, -3) : r.y;
      const k = 1 - Math.exp(-dt * (r.fall > 0 ? 2 : 6.8));
      const tx = r.x * 0.55,
        ty = y + 4.1,
        tz = r.fall > 0 ? cam.position.z : r.z - 7.4;
      cam.position.x += (tx - cam.position.x) * k;
      cam.position.y += (ty - cam.position.y) * k;
      cam.position.z += (tz - cam.position.z) * k;
      const sx = vi === 0 && this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.9 : 0;
      const sy = vi === 0 && this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.9 : 0;
      cam.lookAt(r.x * 0.75 + sx, y + 1 + sy, (r.fall > 0 ? cam.position.z + 7.4 : r.z) + 6);
    });

    const main = this.cams[0];
    const focus = list[this.views[0]];
    if (focus) {
      const fz = focus.fall > 0 ? main.position.z + 7 : focus.z + 6;
      this.sun.target.position.set(0, 0, fz);
      this.sun.position.copy(this.sunDir).multiplyScalar(28).add(this.sun.target.position);
      this.water.position.z = fz + 60;
      if (focus.boost > 0 && Math.random() < (this.lite ? 0.25 : 0.6)) {
        this.spawnBurst(focus.x, focus.y + 0.35, focus.z - 0.4, 1, "#00f5d4", 2.0, 1.5, 4, 0.7);
      }
    }

    if (this.buoys) {
      for (let i = 0; i < this.buoyBase.length; i++) {
        const b = this.buoyBase[i];
        _pos.set(b.x, -4.1 + Math.sin(wt * 2.1 + b.ph) * 0.14, b.z);
        _euler.set(Math.sin(wt * 1.7 + b.ph) * 0.12, 0, Math.cos(wt * 1.9 + b.ph) * 0.14);
        _quat.setFromEuler(_euler);
        _scale.setScalar(b.s);
        _mat4.compose(_pos, _quat, _scale);
        this.buoys.setMatrixAt(i, _mat4);
      }
      this.buoys.instanceMatrix.needsUpdate = true;
    }

    for (const s of this.secs) {
      let near = false;
      for (let vi = 0; vi < this.views.length; vi++) {
        const cz = this.cams[vi].position.z;
        if (s.z1 > cz - DRAW_BEHIND && s.z0 < cz + this.drawAhead) near = true;
      }
      s.g.visible = near;
      if (!near) continue;
      for (const d of s.dyn) this.updateDyn(d, wt, world, dt);
    }

    list.forEach((r, i) => {
      animateCharacter(this.runners[i], r, t, dt, this.charAssets.ledFaces);
      const c = this.clay[i];
      if (c) poseClay(c, r, t, dt, this.runners[i].phase);
    });
    this.stepParticles(dt);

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

  private stepParticles(dt: number) {
    let dirty = false;
    _quat.identity();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        _mat4.makeScale(0, 0, 0);
        this.pMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.s0 * (p.life / p.max);
      _pos.set(p.x, p.y, p.z);
      _scale.setScalar(s);
      _mat4.compose(_pos, _quat, _scale);
      this.pMesh.setMatrixAt(i, _mat4);
      this.pMesh.setColorAt(i, p.color);
    }
    if (dirty) {
      this.pMesh.instanceMatrix.needsUpdate = true;
      if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;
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
      case "spinner":
        d.o.rotation.y = -d.sp.w * t;
        break;
      case "seesaw":
        d.o.rotation.z = -seesawTilt(d.sw, t);
        break;
      case "gate": {
        const { halfGap } = gateGap(d.gt, t);
        d.left.position.x = -(halfGap + d.jawW / 2);
        d.right.position.x = halfGap + d.jawW / 2;
        break;
      }
      case "laser":
        d.o.position.y = laserY(d.ls, t);
        break;
      case "spring": {
        const hitAt = w.springPop.get(d.key);
        if (hitAt !== undefined) {
          const age = t - hitAt;
          if (age < 0.4) {
            const p = 1 + Math.sin(age * 32) * 0.55 * (1 - age / 0.4);
            d.o.scale.set(1, p, 1);
          } else {
            d.o.scale.set(1, 1, 1);
            w.springPop.delete(d.key);
          }
        }
        break;
      }
      case "bumper": {
        const hitAt = w.bumperPop.get(d.key);
        if (hitAt !== undefined) {
          const age = t - hitAt;
          if (age < 0.45) {
            const p = 1 + Math.sin(age * 36) * 0.28 * (1 - age / 0.45);
            d.o.scale.set(p, 2 - p, p);
          } else {
            d.o.scale.set(1, 1, 1);
            w.bumperPop.delete(d.key);
          }
        }
        break;
      }
      case "stopper": {
        const { y, warn } = stopperState(d.st, t);
        d.o.position.y = y;
        d.o.position.x = d.baseX + (warn ? Math.sin(t * 75) * 0.05 : 0);
        d.o.visible = y > 0.01 || warn;
        if (warn && y <= 0.01) d.o.position.y = 0.1;
        break;
      }
      case "roller": {
        const pos = rollerPos(d.rr, t);
        d.o.visible = pos.active;
        if (!pos.active) break;
        d.o.position.set(pos.x, pos.y, pos.z);
        d.o.scale.setScalar(pos.scale);
        if (d.rr.dir === "z") d.o.rotation.x = -pos.spin;
        else d.o.rotation.z = pos.spin;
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
    this.disposed = true;
    this.clay.forEach((c) => c && disposeClay(c));
    disposeCharAssets(this.charAssets);
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.envRT?.dispose();
    this.renderer.dispose();
  }
}
