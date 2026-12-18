/* Ridgeway's pictures. They are renders of textured 3D scenes (how they are made, and the size of
   each one: art/ART.md). Replace any file in art/ with one of the same name to change it. */
const FILES = import.meta.glob("./art/**/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

const WORLD_DIRS = ["countryside", "desert", "snowpeaks"];
const VEHICLE_DIRS: Record<string, string> = { "rwveh:jeep": "jeep", "rwveh:buggy": "buggy", "rwveh:van": "camper", "rwveh:monster": "monster", "rwveh:rally": "rally" };
const LAYERS = ["sky", "far", "mid", "near", "ground", "surface"] as const;
const PROPS = ["coin", "coinBig", "fuel", "finish"] as const;
const PARTS = ["body", "back", "wheel"] as const;
export type Layer = (typeof LAYERS)[number];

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

export const loadVehicle = (id: string) => Promise.all(PARTS.map((p) => fetchArt(`vehicles/${VEHICLE_DIRS[id]}/${p}`))).then(() => {});

/** everything a drive in this world with this vehicle needs */
export const loadDrive = (world: number, vehicle: string) =>
  Promise.all([loadVehicle(vehicle), ...LAYERS.map((l) => fetchArt(`worlds/${WORLD_DIRS[world]}/${l}`)), ...PROPS.map((p) => fetchArt(`props/${p}`))]).then(() => {});

export const layer = (world: number, l: Layer) => done.get(`worlds/${WORLD_DIRS[world]}/${l}`);
export const prop = (p: (typeof PROPS)[number]) => done.get(`props/${p}`);
export const part = (vehicle: string, p: (typeof PARTS)[number]) => done.get(`vehicles/${VEHICLE_DIRS[vehicle]}/${p}`);
