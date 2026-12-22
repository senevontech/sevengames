/* Touchdown: every tunable number. Landers, the three worlds, how the 30 missions and the
   endless survey are set up, scoring and XP. Units are metres, seconds, kilograms; y points up,
   x east, z south. */

/** one world's ground: a square this many metres across that repeats */
export const REGION = 4096;
/** physics steps per second */
export const STEP_HZ = 120;

/* ---------------- landers ---------------- */

export type LanderSpec = {
  name: string;
  blurb: string;
  /** empty mass and a full tank (kg); the engine (N) and what it burns at full throttle (kg/s) */
  dry: number;
  fuel: number;
  thrust: number;
  burn: number;
  /** how far (rad) and how quickly (rad/s) it leans to steer */
  maxTilt: number;
  tiltRate: number;
  /** side thrusters: push sideways (m/s²) without leaning */
  rcs: number;
  /** the hardest touchdown the legs take (m/s down), and the steepest ground it stands on (rad) */
  legs: number;
  slope: number;
  /** feet: how far out from the middle (m), and how tall a rock fits under the body (m) */
  footR: number;
  feet: number;
  clearance: number;
  /** from the feet to the top (m), for the camera and the shadow */
  height: number;
  /** half the body's width, for the shadow */
  bodyR: number;
  /** engine bells: the middle of each one's mouth and its radius (as built in asset-sources/touchdown/landers.py) */
  nozzles: { x: number; y: number; z: number; r: number }[];
};

export const LANDERS: Record<string, LanderSpec> = {
  "tdland:pathfinder": {
    name: "Pathfinder",
    blurb: "The classic four-legged lander. Steady, forgiving and good at everything.",
    dry: 1500, fuel: 900, thrust: 12000, burn: 11, maxTilt: 0.52, tiltRate: 0.8, rcs: 0,
    legs: 3.2, slope: 0.25, footR: 2.3, feet: 4, clearance: 0.55, height: 3.6, bodyR: 1.6,
    nozzles: [{ x: 0, y: 0.44, z: 0, r: 0.55 }],
  },
  "tdland:kestrel": {
    name: "Kestrel",
    blurb: "A small three-legged hopper. Light and nimble, with a small tank and delicate legs.",
    dry: 700, fuel: 420, thrust: 6800, burn: 6.2, maxTilt: 0.7, tiltRate: 1.5, rcs: 0,
    legs: 2.6, slope: 0.2, footR: 1.5, feet: 3, clearance: 0.4, height: 2.3, bodyR: 0.9,
    nozzles: [{ x: 0, y: 0.33, z: 0, r: 0.34 }],
  },
  "tdland:atlas": {
    name: "Atlas",
    blurb: "A heavy cargo lander. Huge tank and tough wide legs, but slow to turn.",
    dry: 4200, fuel: 3100, thrust: 36000, burn: 33, maxTilt: 0.4, tiltRate: 0.5, rcs: 0,
    legs: 4.2, slope: 0.31, footR: 3.3, feet: 4, clearance: 0.8, height: 4.9, bodyR: 2.4,
    nozzles: [{ x: 0.55, y: 0.64, z: 0, r: 0.42 }, { x: -0.42, y: 0.64, z: -0.42, r: 0.42 }, { x: -0.42, y: 0.64, z: 0.42, r: 0.42 }],
  },
  "tdland:vireo": {
    name: "Vireo",
    blurb: "Side thrusters push it sideways without leaning. Lines up on the target like no other.",
    dry: 1700, fuel: 1050, thrust: 14500, burn: 12.5, maxTilt: 0.5, tiltRate: 0.85, rcs: 1.5,
    legs: 3.2, slope: 0.25, footR: 2.3, feet: 4, clearance: 0.55, height: 3.2, bodyR: 1.7,
    nozzles: [{ x: 0, y: 0.44, z: 0, r: 0.52 }],
  },
  "tdland:halcyon": {
    name: "Halcyon",
    blurb: "A tall modern lander with a powerful engine and a deep tank. Quick, but mind the tall body.",
    dry: 2600, fuel: 2300, thrust: 30000, burn: 19, maxTilt: 0.6, tiltRate: 1.0, rcs: 0,
    legs: 3.6, slope: 0.21, footR: 2.0, feet: 4, clearance: 0.6, height: 6.2, bodyR: 1.2,
    nozzles: [{ x: 0, y: 0.48, z: 0, r: 0.72 }],
  },
};
export const DEFAULT_LANDER = "tdland:pathfinder";

/* ---------------- worlds ---------------- */

export type WorldSpec = {
  id: "moon" | "mars" | "europa";
  name: string;
  blurb: string;
  gravity: number;
  /** towards the sun (unit), its colour, and the light filling the shadows */
  sun: [number, number, number];
  sunColor: number;
  sunPower: number;
  fill: number;
  fillPower: number;
  /** air: haze colour and how quickly it thickens (0 = none), drag on the lander */
  haze: number;
  hazeDensity: number;
  drag: number;
  /** what the engine blows up off the ground, and how it moves: in air it hangs, in vacuum it flies flat */
  dust: number;
  dustHang: number;
  rockTint: number;
  /** how dark shadows are on the ground (no air to fill them on the Moon) */
  shade: number;
  /** a planet in the sky: picture, direction (unit) and how big (rad across) */
  planet: { pic: string; dir: [number, number, number]; size: number } | null;
  /** HUD and buttons */
  accent: string;
};

export const WORLDS: WorldSpec[] = [
  {
    id: "moon", name: "Moon", blurb: "Craters, black sky, no air: the dust flies flat and shadows are pitch black.",
    gravity: 1.62, sun: [-0.62, 0.34, -0.71], sunColor: 0xfff8f0, sunPower: 3.2, fill: 0x8c96a8, fillPower: 0.12,
    haze: 0x000000, hazeDensity: 0, drag: 0, dust: 0x8f8b85, dustHang: 0, rockTint: 0x9a968f, shade: 0.9,
    planet: { pic: "earth", dir: [0.42, 0.3, 0.86], size: 0.034 }, accent: "#9fb4c8",
  },
  {
    id: "mars", name: "Mars", blurb: "Thin dusty air, wind that pushes you off line, and more than twice the Moon's pull.",
    gravity: 3.0, sun: [0.55, 0.64, -0.53], sunColor: 0xffe9d2, sunPower: 2.6, fill: 0xd7a27a, fillPower: 0.42,
    haze: 0xc99a76, hazeDensity: 0.00045, drag: 0.03, dust: 0xa86b45, dustHang: 1, rockTint: 0x8d5a3d, shade: 0.62,
    planet: null, accent: "#e48a57",
  },
  {
    id: "europa", name: "Europa", blurb: "Ice ridges under Jupiter. Light pull, but jets of vapour burst out of the cracks.",
    gravity: 1.31, sun: [0.71, 0.42, 0.56], sunColor: 0xf2f6ff, sunPower: 2.5, fill: 0xd8b58c, fillPower: 0.1,
    haze: 0x000000, hazeDensity: 0, drag: 0, dust: 0xe8eef5, dustHang: 0.35, rockTint: 0xdfe6ee, shade: 0.8,
    planet: { pic: "jupiter", dir: [-0.55, 0.36, 0.75], size: 0.3 }, accent: "#8fd0ff",
  },
];

/* ---------------- missions ---------------- */

export const MISSIONS_PER_WORLD = 10;
export const MISSION_COUNT = MISSIONS_PER_WORLD * WORLDS.length;

export type MissionSpec = {
  world: number;
  seed: number;
  /** start: height above the ground, how far from the target, speed across and down */
  alt: number;
  away: number;
  across: number;
  sink: number;
  /** share of the tank loaded */
  load: number;
  /** landing zone radius (the bullseye is a third of it) */
  padR: number;
  /** rocks per 25 m², away from the zone */
  rocks: number;
  /** Mars: steady wind and gusts (m/s); Europa: vapour jets on the way */
  wind: number;
  gust: number;
  jets: number;
};

/** share of the tank each mission loads, worked out with the autopilot in the simulator so that a
 *  careful pilot in the free lander lands with some to spare */
const LOAD = [
  0.3, 0.41, 0.55, 0.49, 0.67, 0.72, 0.72, 0.74, 0.78, 0.95,
  0.61, 0.65, 0.71, 0.76, 0.8, 0.83, 0.85, 0.89, 0.91, 0.91,
  0.41, 0.58, 0.63, 0.68, 0.86, 0.75, 0.88, 0.95, 0.83, 0.89,
];

export function missionSpec(i: number): MissionSpec {
  const world = Math.floor(i / MISSIONS_PER_WORLD);
  const k = i % MISSIONS_PER_WORLD;
  const t = k / (MISSIONS_PER_WORLD - 1);
  const w = world * 0.08;
  return {
    world,
    seed: 1009 + i * 7919,
    alt: Math.round(180 + t * 820 + world * 60),
    away: Math.round(40 + t * 1050 + world * 80),
    across: 2 + t * 24 + world * 2,
    sink: 3 + t * 22,
    load: LOAD[i],
    padR: Math.round((26 - t * 12 - world * 1.5) * 10) / 10,
    rocks: 0.05 + (t + w) * 0.22,
    wind: world === 1 ? 1.5 + t * 7 : 0,
    gust: world === 1 ? 0.5 + t * 4 : 0,
    jets: world === 2 ? Math.round(t * 6) : 0,
  };
}

/** the endless survey: each site a little harder, and some fuel back for every landing */
export function surveySpec(world: number, n: number, seed: number): MissionSpec {
  const t = Math.min(1, n / 12);
  return {
    world,
    seed: seed + n * 104729,
    alt: Math.round(300 + t * 700),
    away: Math.round(250 + t * 900),
    across: 4 + t * 22,
    sink: 6 + t * 18,
    load: 1,
    padR: Math.round((24 - t * 12) * 10) / 10,
    rocks: 0.1 + t * 0.3,
    wind: world === 1 ? 2 + t * 6 : 0,
    gust: world === 1 ? 1 + t * 3.5 : 0,
    jets: world === 2 ? Math.round(1 + t * 5) : 0,
  };
}
/** share of the tank put back after each landing in the survey */
export const SURVEY_REFILL = 0.45;

/* ---------------- scoring ---------------- */

/** points for one landing: on target, how close to the middle, how soft, fuel kept */
export function landingPoints(dist: number, padR: number, sink: number, legs: number, fuelLeft: number) {
  const centre = Math.round(100 * Math.max(0, 1 - dist / padR));
  const soft = Math.round(50 * Math.max(0, 1 - sink / legs));
  const fuel = Math.round(50 * fuelLeft);
  return { centre, soft, fuel, total: 100 + centre + soft + fuel };
}

/** ★ landed in the zone, ★★ in the bullseye, ★★★ bullseye with a quarter of the load left */
export function starsFor(inZone: boolean, dist: number, padR: number, fuelShare: number) {
  if (!inZone) return 0;
  if (dist > padR / 3) return 1;
  return fuelShare >= 0.25 ? 3 : 2;
}

export const xpForMission = (stars: number, first: boolean) => (stars > 0 ? 10 + stars * 5 + (first ? 15 : 0) : 0);
export const xpForSurvey = (score: number) => Math.min(150, Math.floor(score / 40));
