/* Blindshot pictures and models (made in Blender from Poly Haven and MakeHuman CC0 sources; how is
   in asset-sources/blindshot, credits in art/ART.md). Each arena is fetched when it is played. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import attach from "./art/people/attach.json";
import type { ArenaId, Weapon } from "./config";

const files = import.meta.glob("./art/**/*.{webp,glb,hdr}", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const metas = import.meta.glob("./art/*/meta.json", { eager: true, import: "default" }) as Record<string, { sun: [number, number, number]; amb: [number, number, number] }>;
const url = (p: string) => files[`./art/${p}`];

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
const tex = (p: string, srgb = true, aniso = 4) =>
  textures.loadAsync(url(p)).then((t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    return t;
  });

/** keep what loaded; try again after a failure */
function once<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>) {
  let p = cache.get(key);
  if (!p) {
    p = make();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export type Props = { shape: THREE.BufferGeometry; map: THREE.Texture };
export type ArenaArt = {
  /** covers on the near (z > 0) and far side, and the clutter round the edge */
  near: Props;
  far: Props;
  extras: Props;
  ground: THREE.Texture;
  grain: THREE.Texture;
  /** the surroundings: 180 degrees ahead (-z) and behind */
  north: THREE.Texture;
  south: THREE.Texture;
  env: THREE.DataTexture;
  sun: THREE.Vector3;
};
const arenas = new Map<string, Promise<ArenaArt>>();
export function loadArena(id: ArenaId, lite: boolean) {
  return once(arenas, id + (lite ? "-lo" : ""), async () => {
    const props = async (k: string): Promise<Props> => {
      const [g, map] = await Promise.all([gltf().loadAsync(url(`${id}/${k}.glb`)), tex(`${id}/${k}.webp`)]);
      map.flipY = false;
      let shape: THREE.BufferGeometry | null = null;
      g.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) shape = (o as THREE.Mesh).geometry;
      });
      return { shape: shape!, map };
    };
    const lo = lite ? "_lo" : "";
    const [near, far, extras, ground, grain, north, south, env] = await Promise.all([
      props("a"),
      props("b"),
      props("x"),
      tex(`${id}/ground.webp`, true, 8),
      tex(`${id}/grain.webp`, false, 8),
      tex(`${id}/north${lo}.webp`),
      tex(`${id}/south${lo}.webp`),
      new HDRLoader().loadAsync(url(`${id}/env.hdr`)),
    ]);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    env.mapping = THREE.EquirectangularReflectionMapping;
    return { near, far, extras, ground, grain, north, south, env, sun: new THREE.Vector3(...metas[`./art/${id}/meta.json`].sun) };
  });
}

export type PersonId = "rook" | "vance";
export type PersonArt = { scene: THREE.Group; clips: THREE.AnimationClip[] };
const people = new Map<string, Promise<PersonArt>>();
export const loadPerson = (id: PersonId) => once(people, id, () => gltf().loadAsync(url(`people/${id}.glb`)).then((g) => ({ scene: g.scene, clips: g.animations })));

const weapons = new Map<string, Promise<THREE.Group>>();
export const loadWeapon = (k: Weapon["key"] | "arrow") => once(weapons, k, () => gltf().loadAsync(url(`weapons/${k}.glb`)).then((g) => g.scene));

type Attach = Record<Weapon["key"], { bone: string; pos: number[]; quat: number[] }>;
export const attachOf = (who: PersonId, k: Weapon["key"]) => (attach as Record<PersonId, Attach>)[who][k];
