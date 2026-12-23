/* Flick Cricket's pictures, models and movements (made by script in Blender; how is in
   asset-sources/flickcricket, credits in art/ART.md). A team's kit is painted here, onto one shared
   grey kit, so 30 teams cost one download. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import meta from "./art/meta.json";
import type { Pattern, Team } from "./teams";

const files = import.meta.glob("./art/*.{webp,glb,hdr,bin,json}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const url = (p: string) => files[`./art/${p}`];
export const posterUrl = url("poster.webp");

let loader: GLTFLoader | null = null;
const gltf = () => {
  if (!loader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath("/draco/");
    loader = new GLTFLoader().setDRACOLoader(draco);
  }
  return loader;
};
const textures = new THREE.TextureLoader();
const tex = (p: string, srgb = true, aniso = 4, repeat = false) =>
  textures.loadAsync(url(p)).then((t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
const picture = (p: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error(p));
    i.src = url(p);
  });
const kept = new Map<string, Promise<unknown>>();
/** keep what loaded; try again after a failure */
function once<T>(key: string, make: () => Promise<T>) {
  let p = kept.get(key) as Promise<T> | undefined;
  if (!p) {
    p = make();
    p.catch(() => kept.delete(key));
    kept.set(key, p);
  }
  return p;
}

/* ---------------- the ground, by day or under lights ---------------- */
export type Venue = "day" | "night";
export type VenueArt = { id: Venue; quarters: THREE.Texture[]; light: THREE.Texture; env: THREE.DataTexture; exp: number; lightMax: number; zenith: THREE.Color; sun: THREE.Vector3 | null };
export const loadVenue = (id: Venue, lite: boolean) =>
  once(id + (lite ? "-lo" : ""), async (): Promise<VenueArt> => {
    const lo = lite ? "_lo" : "";
    const [light, env, ...quarters] = await Promise.all([tex(`${id}_light.webp`, true, 1), new HDRLoader().loadAsync(url(`${id}_env.hdr`)), ...[0, 1, 2, 3].map((q) => tex(`${id}${q}${lo}.webp`, true, 2))]);
    env.mapping = THREE.EquirectangularReflectionMapping;
    const m = (meta as Record<Venue, { exp: number; light: number; zenith: number[]; sun?: number[] }>)[id];
    return { id, quarters, light, env, exp: m.exp, lightMax: m.light, zenith: new THREE.Color().setRGB(m.zenith[0], m.zenith[1], m.zenith[2], THREE.SRGBColorSpace), sun: m.sun ? new THREE.Vector3(...(m.sun as [number, number, number])).normalize() : null };
  });
export type GroundArt = { grass: THREE.Texture; pitch: THREE.Texture; clay: THREE.Texture };
export const loadGround = () => once("ground", async (): Promise<GroundArt> => {
  const [grass, pitch, clay] = await Promise.all([tex("grass.webp", true, 8, true), tex("pitch.webp", true, 8), tex("clay.webp", true, 4, true)]);
  return { grass, pitch, clay };
});

/* ---------------- people ---------------- */
export type Model = "batter" | "fielder" | "fielder_lo" | "keeper" | "umpire";
export const loadModel = (k: Model) => once(k, () => gltf().loadAsync(url(`${k}.glb`)).then((g) => g.scene));

export type ClipName = "stance" | "ready" | "drive" | "cover" | "flick" | "pull" | "cut" | "loft" | "defend" | "run" | "jog" | "sprint" | "batrun" | "batwalk" | "batidle" | "snag" | "raise" | "bowl" | "wait" | "idle" | "catch" | "gather" | "pick" | "throw" | "joy" | "squat" | "take" | "ump" | "four" | "six" | "out" | "wide";
export type Move = { clip: THREE.AnimationClip; loop: boolean; ball: THREE.Vector3 | null; /** when hands or bat meet the ball */ hit: number; /** metres a second at normal pace */ speed: number; /** where the body has got to at the end (x, z) */ end: [number, number]; T: number };
type Raw = { T: number; loop: boolean; ball?: number[]; hit?: number; speed?: number; end?: [number, number]; tracks: [string, "q" | "p", number, number][] };
export const loadMoves = () =>
  once("moves", async () => {
    const [head, bin] = await Promise.all([fetch(url("anims.json")).then((r) => r.json() as Promise<Record<string, Raw>>), fetch(url("anims.bin")).then((r) => r.arrayBuffer())]);
    const n = new Int16Array(bin);
    const out = new Map<string, Move>();
    for (const [name, a] of Object.entries(head)) {
      const tracks = a.tracks.map(([bone, k, len, at]) => {
        const w = k === "q" ? 4 : 3;
        const v = Float32Array.from(n.subarray(at, at + len * w), (x) => x / (k === "q" ? 32767 : 8000));
        const t = Float32Array.from({ length: len }, (_, i) => (len > 1 ? (i / (len - 1)) * a.T : 0));
        return k === "q" ? new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, t as unknown as number[], v as unknown as number[]) : new THREE.VectorKeyframeTrack(`${bone}.position`, t as unknown as number[], v as unknown as number[]);
      });
      out.set(name, { clip: new THREE.AnimationClip(name, a.T, tracks), loop: a.loop, ball: a.ball ? new THREE.Vector3(...(a.ball as [number, number, number])) : null, hit: a.hit ?? 0, speed: a.speed ?? 0, end: a.end ?? [0, 0], T: a.T });
    }
    return out;
  });
export type Moves = Awaited<ReturnType<typeof loadMoves>>;

export type Skin = "light" | "brown" | "dark";
export type KitArt = { shade: HTMLImageElement; trim: HTMLImageElement; skins: Record<Skin, HTMLImageElement>; normal: THREE.Texture; rough: THREE.Texture };
export const loadKit = () => once("kit", async (): Promise<KitArt> => {
  const [shade, trim, light, brown, dark, normal, rough] = await Promise.all([picture("kit.webp"), picture("trim.webp"), picture("skin_light.webp"), picture("skin_brown.webp"), picture("skin_dark.webp"), tex("kit_n.webp", false, 4), tex("kit_r.webp", false, 1)]);
  normal.flipY = rough.flipY = false;
  return { shade, trim, skins: { light, brown, dark }, normal, rough };
});

export type Wear = { shirt: string; second: string; trim: string; trousers: string; cap: string; ink: string; pattern: Pattern; front: string; back: string; number: string };
export const wearOf = (t: Team, number: string): Wear => ({ shirt: t.shirt, second: t.second, trim: t.trim, trousers: t.trousers, cap: t.id === "aus" ? t.second : t.shirt, ink: t.ink, pattern: t.pattern, front: t.short, back: t.short, number });
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const apart = (a: string, b: string) => {
  const [p, q] = [rgb(a), rgb(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
/** dyed cloth: never as bright as a screen can go */
const cloth = (h: string) => {
  const c = rgb(h);
  const grey = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  return `#${c.map((v) => Math.round(Math.min(228, v + (grey - v) * 0.2) * 0.96).toString(16).padStart(2, "0")).join("")}`;
};
/** the fielding side's kit; if it is too like the batters', they change into their pale one */
export const awayOf = (t: Team, other: Team, number: string): Wear => {
  const w = wearOf(t, number);
  if (apart(t.shirt, other.shirt) > 95) return w;
  const pale = apart(other.shirt, "#ece8dc") > 150;
  return pale ? { ...w, shirt: "#e4e0d2", trousers: "#e4e0d2", second: t.shirt, trim: t.shirt, ink: t.shirt, cap: t.shirt } : { ...w, shirt: "#23272f", trousers: "#23272f", second: t.shirt, trim: t.shirt, ink: "#ffffff", cap: "#23272f" };
};
export const UMPIRE: Wear = { shirt: "#9cc3df", second: "#1d2433", trim: "#1d2433", trousers: "#22262f", cap: "#f2efe6", ink: "#1d2433", pattern: "plain", front: "", back: "", number: "" };

/** paint a kit; the layout is in asset-sources/flickcricket/tex.py */
export function paintKit(art: KitArt, wear: Wear, skin: Skin, size: number) {
  const w = { ...wear, shirt: cloth(wear.shirt), second: cloth(wear.second), trousers: cloth(wear.trousers), cap: cloth(wear.cap) };
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.scale(size / 2048, size / 2048);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 2048, 2048);
  // shirt: back panel x 15-350, front x 430-715, sleeves x 745-980; all y 15-395
  g.fillStyle = w.shirt;
  g.fillRect(0, 0, 1024, 395);
  g.fillStyle = w.second;
  const panels = [
    [15, 350],
    [430, 715],
  ];
  for (const [a, b] of panels) {
    const W = b - a;
    g.save();
    g.beginPath();
    g.rect(a, 0, W, 395);
    g.clip();
    if (w.pattern === "sash") {
      g.beginPath();
      g.moveTo(a, 330);
      g.lineTo(b, 90);
      g.lineTo(b, 165);
      g.lineTo(a, 405);
      g.fill();
    } else if (w.pattern === "hoops") {
      for (let y = 214; y < 395; y += 62) g.fillRect(a, y, W, 24);
    } else if (w.pattern === "sides") {
      g.beginPath();
      g.moveTo(a, 0);
      g.quadraticCurveTo(a + W * 0.3, 210, a + W * 0.13, 395);
      g.lineTo(a, 395);
      g.moveTo(b, 0);
      g.quadraticCurveTo(b - W * 0.3, 210, b - W * 0.13, 395);
      g.lineTo(b, 395);
      g.fill();
    } else if (w.pattern === "chest") {
      g.fillRect(a, 0, W, 118);
      g.fillStyle = w.trim;
      g.fillRect(a, 118, W, 7);
      g.fillStyle = w.second;
    } else if (w.pattern === "fade") {
      const f = g.createLinearGradient(0, 130, 0, 390);
      f.addColorStop(0, w.second + "00");
      f.addColorStop(1, w.second);
      g.fillStyle = f;
      g.fillRect(a, 0, W, 395);
      g.fillStyle = w.second;
    }
    g.restore();
  }
  if (w.pattern === "sides" || w.pattern === "chest") g.fillRect(735, 0, 260, 395);
  g.fillStyle = w.trousers;
  g.fillRect(0, 395, 1024, 629);
  g.fillStyle = w.cap;
  g.fillRect(0, 1536, 512, 512);
  // the piping
  const t = document.createElement("canvas");
  t.width = t.height = 1024;
  const q = t.getContext("2d")!;
  q.drawImage(art.trim, 0, 0, 1024, 1024);
  q.globalCompositeOperation = "source-in";
  q.fillStyle = w.trim;
  q.fillRect(0, 0, 1024, 1024);
  g.drawImage(t, 0, 0);
  // letters and number
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = w.ink;
  const font = '"Arial Black", "Roboto Black", Impact, sans-serif';
  if (w.back) {
    g.font = `900 40px ${font}`;
    g.fillText(w.back, 182, 104, 190);
    g.font = `900 140px ${font}`;
    g.fillText(w.number, 182, 212, 200);
  }
  if (w.front) {
    g.font = `900 46px ${font}`;
    g.fillText(w.front, 573, 172, 170);
  }
  // cloth, leather, wood and their shading over the colours
  g.globalCompositeOperation = "multiply";
  g.drawImage(art.shade, 0, 0, 2048, 2048);
  g.globalCompositeOperation = "source-over";
  g.drawImage(art.skins[skin], 1024, 0, 1024, 1024);
  // the eyebrows are see-through
  g.clearRect(768, 1024, 256, 256);
  const k = art.shade.naturalWidth / 2048;
  g.drawImage(art.shade, 768 * k, 1024 * k, 256 * k, 256 * k, 768, 1024, 256, 256);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 4;
  return map;
}
