/* Ridgeway: every tunable number — vehicles, coin upgrades, the three worlds, how the 30 levels
   and the endless road are shaped, fuel, scoring. Units are metres, seconds and kilograms; the
   world's y axis points UP. */

export const GRAVITY = 13.5;
/** physics steps per second (each frame is split into fixed steps) */
export const STEP_HZ = 240;

/* ---------------- vehicles ---------------- */

export type VehicleSpec = {
  name: string;
  blurb: string;
  /** chassis mass (kg) and size (m) — the size is the physics box, not the picture */
  mass: number;
  length: number;
  height: number;
  /** wheel mounts on the chassis (x forward, y up, from the chassis centre) */
  rear: [number, number];
  front: [number, number];
  wheelR: number;
  /** suspension: rest length (m), stiffness (N/m), damping (N·s/m) */
  rest: number;
  spring: number;
  damp: number;
  /** drive: torque per driven wheel (N·m) and top speed (m/s); awd drives both wheels */
  torque: number;
  vmax: number;
  awd: boolean;
  /** tyre grip (friction coefficient) */
  grip: number;
  /** how hard the tilt controls turn the car in the air (on the ground: LEAN in car.ts) */
  airTorque: number;
  /** fuel tank (seconds of driving) */
  fuel: number;
  /** where the driver's head is (x, y from the chassis centre), just under the roof: it touching
   *  the ground ends the run */
  head: [number, number];
  /** how far (m) the body is drawn below the chassis, so it sits down over its wheels. The wheel
   *  arches in the art are cut for this (DROP in asset-sources/ridgeway/relief.py) */
  drop: number;
  /** the wheels stand outside the body (drawn in front of it) */
  openWheels?: boolean;
  /** colours of the bits that fly off in a crash */
  bits: [string, string];
};

export const VEHICLES: Record<string, VehicleSpec> = {
  "rwveh:jeep": {
    name: "Trail Jeep",
    blurb: "Sturdy all-rounder with four-wheel drive. Forgiving on any hill.",
    mass: 620, length: 3.3, height: 1.25, rear: [-1.15, -0.55], front: [1.15, -0.55], wheelR: 0.46,
    rest: 0.55, spring: 17000, damp: 1900, torque: 1150, vmax: 22, awd: true, grip: 1.15, airTorque: 1500, fuel: 42,
    head: [0.2, 0.6], drop: 0.17, bits: ["#c9452f", "#2b2f36"],
  },
  "rwveh:buggy": {
    name: "Dune Buggy",
    blurb: "Light and quick, with long-travel springs. Flips if you're careless.",
    mass: 420, length: 3.0, height: 1.0, rear: [-1.1, -0.45], front: [1.15, -0.45], wheelR: 0.5,
    rest: 0.7, spring: 11500, damp: 1250, torque: 1750, vmax: 27, awd: false, grip: 1.2, airTorque: 1300, fuel: 38,
    head: [-0.05, 0.58], drop: 0.12, openWheels: true, bits: ["#e9a320", "#8a919d"],
  },
  "rwveh:van": {
    name: "Camper",
    blurb: "Heavy and stable, with the biggest fuel tank of all.",
    mass: 900, length: 4.0, height: 1.9, rear: [-1.45, -0.85], front: [1.45, -0.85], wheelR: 0.48,
    rest: 0.5, spring: 23000, damp: 2700, torque: 3000, vmax: 19, awd: false, grip: 1.05, airTorque: 1700, fuel: 60,
    head: [1.1, 0.88], drop: 0.22, bits: ["#2f8f86", "#efe6cf"],
  },
  "rwveh:monster": {
    name: "Monster Truck",
    blurb: "Giant tyres and soft suspension. Rolls over anything.",
    mass: 980, length: 3.6, height: 1.4, rear: [-1.5, -0.45], front: [1.5, -0.45], wheelR: 0.82,
    rest: 0.75, spring: 21000, damp: 2500, torque: 2900, vmax: 21, awd: true, grip: 1.25, airTorque: 2600, fuel: 46,
    head: [0.2, 0.68], drop: 0.16, openWheels: true, bits: ["#3f6fd8", "#1b1d22"],
  },
  "rwveh:rally": {
    name: "Rally Car",
    blurb: "Low, fast and grippy. The quickest way through the levels.",
    mass: 560, length: 3.6, height: 1.05, rear: [-1.25, -0.45], front: [1.3, -0.45], wheelR: 0.42,
    rest: 0.45, spring: 19000, damp: 1900, torque: 1050, vmax: 31, awd: true, grip: 1.35, airTorque: 1250, fuel: 40,
    head: [0.0, 0.5], drop: 0.15, bits: ["#f1f1ee", "#d02b3a"],
  },
};
export const DEFAULT_VEHICLE = "rwveh:jeep";

/* ---------------- coin upgrades (kept on the device, per vehicle) ---------------- */

export type UpgradeKey = "engine" | "suspension" | "tyres" | "fuel";
export const UPGRADES: { key: UpgradeKey; name: string; blurb: string }[] = [
  { key: "engine", name: "Engine", blurb: "More torque and a higher top speed." },
  { key: "suspension", name: "Suspension", blurb: "Firmer springs, calmer landings." },
  { key: "tyres", name: "Tyres", blurb: "More grip on steep, sandy and icy slopes." },
  { key: "fuel", name: "Fuel tank", blurb: "Drive further between cans." },
];
export const MAX_UPGRADE = 5;
/** coins for the next level of an upgrade (from level `lv`) */
export const upgradeCost = (lv: number) => [300, 700, 1500, 3000, 6000][lv] ?? Infinity;

/** a vehicle with its upgrades applied */
export function tuned(spec: VehicleSpec, up: Record<UpgradeKey, number>): VehicleSpec {
  return {
    ...spec,
    torque: spec.torque * (1 + 0.12 * up.engine),
    vmax: spec.vmax * (1 + 0.06 * up.engine),
    spring: spec.spring * (1 + 0.06 * up.suspension),
    damp: spec.damp * (1 + 0.1 * up.suspension),
    grip: spec.grip * (1 + 0.07 * up.tyres),
    fuel: spec.fuel * (1 + 0.15 * up.fuel),
  };
}

/* ---------------- worlds ---------------- */

export type WorldSpec = {
  name: string;
  /** ground grip multiplier (sand and snow are slippery) */
  grip: number;
  /** terrain character */
  hill: number;
  rough: number;
  /** the sky picture: where its horizon is (from the top) and the sun (x, y), as fractions */
  horizon: number;
  sun: [number, number];
  /** colour of the sunlight, and how strong its shafts are */
  light: [number, number, number];
  shafts: number;
  /** colours behind the art: distant haze, the foot of the nearest layer, the soil */
  mist: string;
  near: string;
  soil: string;
  /** what the tyres throw up */
  dust: string;
};

export const WORLDS: WorldSpec[] = [
  {
    name: "Countryside", grip: 1, hill: 1, rough: 1, horizon: 0.857, sun: [0.8, 0.02], light: [255, 238, 198], shafts: 0.64,
    mist: "#a8bbd7", near: "#77823c", soil: "#5a3e24", dust: "#8d775c",
  },
  {
    name: "Desert", grip: 0.86, hill: 1.25, rough: 0.8, horizon: 0.753, sun: [0.708, 0.519], light: [255, 196, 120], shafts: 0.85,
    mist: "#f7d499", near: "#a67f5a", soil: "#703311", dust: "#d9b08a",
  },
  {
    name: "Snowpeaks", grip: 0.72, hill: 1.45, rough: 1.15, horizon: 0.774, sun: [0.707, 0.508], light: [255, 236, 208], shafts: 0.68,
    mist: "#b1bfc6", near: "#babfc3", soil: "#3f382c", dust: "#f2f6fb",
  },
];

/* ---------------- levels ---------------- */

export const LEVELS_PER_WORLD = 10;
export const LEVEL_COUNT = WORLDS.length * LEVELS_PER_WORLD;

export type LevelSpec = {
  index: number;
  world: number;
  seed: number;
  /** track length (m) */
  length: number;
  /** 0..1 how wild the hills get */
  difficulty: number;
  /** seconds for the second star */
  par: number;
};

/** seconds for the second star: 12% over the best time of a simulated driver in the Trail Jeep
 *  (world 2 and 3 with mid upgrades). Re-measure if terrain, car physics or lengths change. */
const PAR = [31, 34, 40, 44, 46, 53, 62, 68, 86, 90, 36, 40, 46, 48, 60, 55, 75, 93, 92, 104, 46, 48, 53, 54, 80, 89, 107, 90, 116, 125];

export function levelSpec(index: number): LevelSpec {
  const world = Math.floor(index / LEVELS_PER_WORLD);
  const inWorld = index % LEVELS_PER_WORLD;
  const length = Math.round(520 + inWorld * 55 + world * 160);
  const difficulty = Math.min(1, 0.12 + inWorld * 0.075 + world * 0.12);
  return { index, world, seed: 1013 + index * 7919, length, difficulty, par: PAR[index] };
}

/** stars: finish = 1, under par = 2, and 75% of the coins as well = 3 */
export function starsFor(finished: boolean, time: number, coinFrac: number, par: number) {
  if (!finished) return 0;
  return 1 + (time <= par ? 1 : 0) + (time <= par && coinFrac >= 0.75 ? 1 : 0);
}

/** endless: difficulty rises with distance and levels off */
export const endlessDifficulty = (x: number) => Math.min(1.15, 0.12 + x / 4000);

/* ---------------- XP (game_xp 'ridgeway') ---------------- */

export const xpForLevel = (stars: number, first: boolean) => (first ? 30 : 10) + stars * 10;
export const xpForEndless = (metres: number) => Math.min(150, Math.round(metres / 40));
