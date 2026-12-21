/* Touchdown pictures and models (rendered in Blender from Poly Haven's CC0 scans; how is in
   asset-sources/touchdown). Each world's files are fetched only when that world is flown. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const files = import.meta.glob("./art/**/*.{webp,glb}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const metas = import.meta.glob("./art/worlds/*/meta.json", { eager: true, import: "default" }) as Record<string, { lo: number; hi: number; n: number }>;
const url = (p: string) => files[`./art/${p}`];

export type WorldArt = {
  /** the ground lit by its sun, seen from straight above (REGION metres across) */
  ground: THREE.Texture;
  /** fine relief: normal in red and green, brightness in blue */
  detail: THREE.Texture;
  heights: Float32Array;
  n: number;
  planet: THREE.Texture | null;
};

const textures = new THREE.TextureLoader();
const tex = (u: string, srgb: boolean) =>
  textures.loadAsync(u).then((t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  });

/** heights are kept as 16 bits in red (high) and green (low) of a lossless picture */
async function heights(id: string) {
  const meta = metas[`./art/worlds/${id}/meta.json`];
  const blob = await (await fetch(url(`worlds/${id}/height.webp`))).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
  const out = new Float32Array(bmp.width * bmp.height);
  const k = (meta.hi - meta.lo) / 65535;
  for (let i = 0; i < out.length; i++) out[i] = meta.lo + (px[i * 4] * 256 + px[i * 4 + 1]) * k;
  const n = bmp.width;
  bmp.close();
  return { heights: out, n };
}

const worlds = new Map<string, Promise<WorldArt>>();
export function loadWorld(id: string, planet: string | null): Promise<WorldArt> {
  let p = worlds.get(id);
  if (!p) {
    p = Promise.all([tex(url(`worlds/${id}/ground.webp`), true), tex(url(`worlds/${id}/detail.webp`), false), heights(id), planet ? tex(url(`sky/${planet}.webp`), true) : null]).then(
      ([ground, detail, h, pl]) => {
        if (pl) pl.wrapS = pl.wrapT = THREE.ClampToEdgeWrapping;
        return { ground, detail, heights: h.heights, n: h.n, planet: pl };
      },
    );
    p.catch(() => worlds.delete(id));
    worlds.set(id, p);
  }
  return p;
}

const gltf = new GLTFLoader();
const models = new Map<string, Promise<THREE.Group>>();
/** a lander or the rocks, loaded once (callers clone it) */
export function loadModel(name: string): Promise<THREE.Group> {
  let p = models.get(name);
  if (!p) {
    p = gltf.loadAsync(url(`${name}.glb`)).then((g) => g.scene);
    p.catch(() => models.delete(name));
    models.set(name, p);
  }
  return p;
}

export { landerPicture } from "./pictures";

export const landerModel = (id: string) => `landers/${id.split(":")[1]}`;

/** the world seen from above (the menu's backdrop) */
export const worldPicture = (id: string) => url(`worlds/${id}/ground.webp`);
