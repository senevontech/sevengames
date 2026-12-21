/* Skyburn's pictures: renders of textured 3D models and scenes (how they are made: art/ART.md).
   meta.json says where each cropped picture sat in its render, so stages stack up exactly. */
import META from "./art/meta.json";
import { planet } from "./config";

const FILES = import.meta.glob("./art/**/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

export const ROCKET_DIRS: Record<string, string> = { "skr:sparrow": "sparrow", "skr:comet": "comet", "skr:titan": "titan", "skr:ion": "lumen", "skr:phoenix": "phoenix" };

/** [x, y, w, h] of a cropped picture in its render */
type Box = [number, number, number, number];
export type RocketArt = { frame: [number, number]; ppm: number; stages: Box[] };
export const rocketMeta = (id: string) => (META.rockets as unknown as Record<string, RocketArt>)[ROCKET_DIRS[id]];
export const padMeta = META.pad as unknown as { ppm: number; deck: [number, number]; w: number; h: number; fieldGround: number };
export const CLOUDS = Object.keys(META.clouds);
/** one countryside seen from several heights (m); the horizon is `horizon` px from the top */
export const LAND = META.land;
/** where the horizon is in the limb picture (0 = top) */
export const LIMB_HORIZON = META.limbHorizon;
export const THINGS = META.things as unknown as Record<string, [number, number]>;

const done = new Map<string, HTMLImageElement>();
const busy = new Map<string, Promise<void>>();

/** load one picture; a failed one is tried again the next time it's asked for */
function fetchArt(slot: string): Promise<void> {
  if (done.has(slot)) return Promise.resolve();
  let p = busy.get(slot);
  if (!p) {
    const im = new Image();
    im.src = FILES[`./art/${slot}.webp`] ?? "";
    p = im
      .decode()
      .then(() => void done.set(slot, im))
      .catch(() => {}) // drawn without it
      .finally(() => busy.delete(slot));
    busy.set(slot, p);
  }
  return p;
}

const stageSlots = (id: string) => rocketMeta(id).stages.map((_, k) => `rockets/${ROCKET_DIRS[id]}/stage${k}`);
export const loadRocket = (id: string) => Promise.all(stageSlots(id).map(fetchArt)).then(() => {});

const WORLD = ["pad/pad", "pad/field", ...LAND.heights.map((_, i) => `land/land${i}`), ...CLOUDS.map((c) => `clouds/${c}`), ...Object.keys(THINGS).map((t) => `things/${t}`), "things/coin", "things/coinBig"];
const SPACE = ["space/limb", "space/earth"];
/** globe radius against the width of its (square) picture */
export const worldR = (pic: string) => (META.worlds as Record<string, { r: number }>)[pic]?.r ?? 0.48;
/** the n-th world's picture and the one after it, fetched on the way */
export const loadWorlds = (n: number) => Promise.all([planet(n), planet(n + 1)].map((p) => fetchArt(`worlds/${p.pic}`))).then(() => {});

/** what the launch and the first minute need, then the rest of the way up behind it */
export function loadFlight(id: string) {
  const first = Promise.all([loadRocket(id), ...WORLD.map(fetchArt)]).then(() => {});
  void first.then(() => Promise.all([...SPACE.map(fetchArt), loadWorlds(0)]));
  return first;
}

export const stageArt = (id: string, k: number) => done.get(`rockets/${ROCKET_DIRS[id]}/stage${k}`);
export const art = (slot: string) => done.get(slot);
