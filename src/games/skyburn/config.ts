/* Skyburn: every tunable number — rockets, the timing of a burn, the air, the zones on the way up,
   what you meet there, coin upgrades and XP. Units: metres, seconds, kilograms, newtons. Altitude is
   real physics; what you fly past (fuel cells, coins, hazards) moves on a "track" measured in track
   units (the track is 1 unit wide), at a speed that grows with yours but stays readable. */

export const STEP_HZ = 120;

/* ---------------- the planet and its air ---------------- */

export const R_EARTH = 6_371_000;
export const G0 = 9.81;
/** a game's gravity: true up to 200 km, then it eases off sooner than the real thing (the planets
 *  are closer than the real ones too), but never to nothing, or a good pilot would leave for good */
export const G_FLOOR = 1.5;
export const gravity = (h: number) => {
  const up = Math.max(0, h);
  return Math.max(G_FLOOR, (G0 * (R_EARTH / (R_EARTH + up)) ** 2) / (1 + Math.max(0, up - 200_000) / 260_000));
};
/** air density (kg/m³) */
export const air = (h: number) => (h > 140_000 ? 0 : 1.225 * Math.exp(-Math.max(0, h) / 8500));

/* ---------------- the burn ---------------- */

/** one tap fires the engine for this long */
export const PULSE = 0.6;
/** taps closer together than this are ignored (no machine-gunning the button) */
export const MIN_GAP = 0.22;
/** how well a burn is timed: within PERFECT seconds of the ring closing, GOOD, or a miss */
export const PERFECT = 0.075;
export const GOOD = 0.17;
/** thrust of a burn for each timing (the fuel it costs is the same) */
export const QUALITY = { perfect: 1, good: 0.72, miss: 0.4 } as const;
export type Quality = keyof typeof QUALITY;
/** this many perfect burns in a row light the overdrive: more thrust until the streak breaks */
export const OVERDRIVE_AT = 5;
export const OVERDRIVE = 1.22;
/** the launch: a pressure gauge swings 0..1 and back over this many seconds; release in the band */
export const GAUGE_PERIOD = 1.5;
export const GAUGE_BAND: [number, number] = [0.8, 0.95];
/** speed up off the pad for a launch in the band, scaled down outside it */
export const LAUNCH_KICK = 70;

/* ---------------- heat ---------------- */

/** dynamic pressure (Pa) the hull takes without heating, and how fast heat builds above it */
export const Q_SAFE = 40_000;
export const Q_SCALE = 70_000;
/** heat lost per second */
export const COOL = 0.22;

/* ---------------- rockets ---------------- */

export type StageSpec = {
  /** empty mass and propellant (kg), thrust (N), propellant per burn (kg) */
  dry: number;
  fuel: number;
  thrust: number;
  perBurn: number;
};

/** a stage from its masses, thrust-to-weight when it lights (× g, with everything above it) and
 *  how many burns its tank holds */
function stages(payload: number, list: [dry: number, fuel: number, twr: number, burns: number][]): StageSpec[] {
  const out: StageSpec[] = [];
  let above = payload;
  for (let i = list.length - 1; i >= 0; i--) {
    const [dry, fuel, twr, burns] = list[i];
    const thrust = Math.round(twr * G0 * (above + dry + fuel));
    out.unshift({ dry, fuel, thrust, perBurn: fuel / burns });
    above += dry + fuel;
  }
  return out;
}

export type RocketSpec = {
  name: string;
  blurb: string;
  /** bottom stage first */
  stages: StageSpec[];
  /** what sits on top (kg) */
  payload: number;
  /** seconds for the ring to close: the rhythm of the burns */
  cycle: number;
  /** drag area (Cd × A, m²) */
  cda: number;
  /** most it leans (rad) and how fast (rad/s) */
  lean: number;
  turn: number;
  /** hits it takes, and heat tolerance (× Q_SAFE) */
  hull: number;
  heat: number;
  /** how big it is drawn, in track units (its height) */
  size: number;
};

export const ROCKETS: Record<string, RocketSpec> = {
  "skr:sparrow": {
    name: "Sparrow",
    blurb: "Two stages, honest and steady. Learn the rhythm here.",
    stages: stages(320, [[2200, 6500, 2.8, 40], [650, 1800, 4, 40]]),
    payload: 320, cycle: 0.95, cda: 1.1, lean: 0.38, turn: 1.6, hull: 3, heat: 1, size: 0.3,
  },
  "skr:comet": {
    name: "Comet",
    blurb: "Light and quick: a fast rhythm and a tight window. Three small stages.",
    stages: stages(150, [[1300, 4000, 3.2, 36], [450, 1400, 4.4, 34], [160, 500, 4.4, 30]]),
    payload: 150, cycle: 0.72, cda: 0.75, lean: 0.45, turn: 2.2, hull: 3, heat: 0.9, size: 0.3,
  },
  "skr:titan": {
    name: "Titan",
    blurb: "A heavy lifter: huge tanks, slow mighty burns, tough skin. Turns like a ship.",
    stages: stages(900, [[6500, 26000, 2.7, 34], [1800, 7600, 3.8, 30], [500, 2000, 3.8, 28]]),
    payload: 900, cycle: 1.25, cda: 2.6, lean: 0.3, turn: 1.0, hull: 5, heat: 1.25, size: 0.36,
  },
  "skr:ion": {
    name: "Lumen",
    blurb: "Four stages, each sipping fuel. Weak in thick air, superb up high.",
    stages: stages(80, [[1900, 6000, 3.1, 32], [700, 2300, 3.7, 33], [260, 950, 3.7, 33], [90, 400, 3.7, 33]]),
    payload: 80, cycle: 0.95, cda: 1.0, lean: 0.38, turn: 1.6, hull: 3, heat: 0.85, size: 0.34,
  },
  "skr:phoenix": {
    name: "Phoenix",
    blurb: "Heat-shielded and armoured: punch through the thick air at full burn.",
    stages: stages(400, [[2600, 8000, 3.3, 40], [800, 2400, 4.4, 40]]),
    payload: 400, cycle: 0.9, cda: 1.2, lean: 0.38, turn: 1.6, hull: 4, heat: 1.6, size: 0.31,
  },
};
export const DEFAULT_ROCKET = "skr:sparrow";

/* ---------------- coin upgrades (kept on the device, per rocket) ---------------- */

export type UpgradeKey = "engine" | "tanks" | "hull" | "fins";
export const UPGRADES: { key: UpgradeKey; name: string; blurb: string }[] = [
  { key: "engine", name: "Engines", blurb: "More thrust from every burn." },
  { key: "tanks", name: "Tanks", blurb: "More fuel in every stage." },
  { key: "hull", name: "Heat shield", blurb: "Takes more heat, and an extra hit at levels 2 and 4." },
  { key: "fins", name: "Fins", blurb: "Less drag, quicker steering." },
];
export const MAX_UPGRADE = 5;
export const upgradeCost = (lv: number) => [250, 600, 1300, 2600, 5000][lv] ?? Infinity;

export function tuned(spec: RocketSpec, up: Record<UpgradeKey, number>): RocketSpec {
  return {
    ...spec,
    stages: spec.stages.map((s) => ({ ...s, thrust: s.thrust * (1 + 0.07 * up.engine), fuel: s.fuel * (1 + 0.1 * up.tanks) })),
    heat: spec.heat * (1 + 0.12 * up.hull),
    hull: spec.hull + (up.hull >= 2 ? 1 : 0) + (up.hull >= 4 ? 1 : 0),
    cda: spec.cda * (1 - 0.06 * up.fins),
    turn: spec.turn * (1 + 0.08 * up.fins),
  };
}

/* ---------------- the way up ---------------- */

export type ThingKind = "fuel" | "coin" | "bigcoin" | "bird" | "plane" | "balloon" | "meteor" | "satellite" | "debris" | "asteroid" | "ice";
export const HAZARDS: ThingKind[] = ["bird", "plane", "balloon", "meteor", "satellite", "debris", "asteroid", "ice"];

export type Zone = {
  name: string;
  /** from this altitude (m) */
  from: number;
  /** hazards here, and how many per track unit flown */
  hazards: ThingKind[];
  density: number;
};

export const ZONES: Zone[] = [
  { name: "Launch", from: 0, hazards: ["bird"], density: 0.25 },
  { name: "Clouds", from: 2_000, hazards: ["bird", "bird", "plane"], density: 0.3 },
  { name: "Stratosphere", from: 12_000, hazards: ["balloon", "balloon", "plane"], density: 0.3 },
  { name: "Mesosphere", from: 50_000, hazards: ["meteor"], density: 0.35 },
  { name: "Low orbit", from: 100_000, hazards: ["satellite", "debris"], density: 0.4 },
  { name: "High orbit", from: 400_000, hazards: ["satellite", "debris"], density: 0.42 },
  { name: "Beyond the Moon", from: 1_000_000, hazards: ["asteroid", "debris"], density: 0.4 },
  { name: "Asteroid belt", from: 2_000_000, hazards: ["asteroid"], density: 0.5 },
  { name: "Beyond Jupiter", from: 3_500_000, hazards: ["asteroid", "ice"], density: 0.45 },
  { name: "Saturn's ice", from: 5_500_000, hazards: ["ice"], density: 0.5 },
  { name: "The outer dark", from: 8_000_000, hazards: ["ice", "asteroid"], density: 0.48 },
  { name: "Between the stars", from: 11_000_000, hazards: ["asteroid", "ice"], density: 0.52 },
];
export const zoneAt = (h: number) => {
  let z = 0;
  while (z + 1 < ZONES.length && h >= ZONES[z + 1].from) z++;
  return z;
};

/* ---------------- the planets ---------------- */

/** the worlds on the way out, far closer together than the real ones. Reaching one swings the rocket
 *  round it: a push of `boost` m/s, `burns` burns of fuel, `coins`, and a heart back. */
export type Planet = { name: string; at: number; pic: string; boost: number; burns: number; coins: number };
export const PLANETS: Planet[] = [
  { name: "the Moon", at: 1_000_000, pic: "moon", boost: 900, burns: 14, coins: 150 },
  { name: "Mars", at: 2_000_000, pic: "mars", boost: 1000, burns: 14, coins: 250 },
  { name: "Jupiter", at: 3_500_000, pic: "jupiter", boost: 1500, burns: 14, coins: 400 },
  { name: "Saturn", at: 5_500_000, pic: "saturn", boost: 1500, burns: 14, coins: 600 },
  { name: "Uranus", at: 8_000_000, pic: "uranus", boost: 1500, burns: 14, coins: 800 },
  { name: "Neptune", at: 11_000_000, pic: "neptune", boost: 1500, burns: 14, coins: 1000 },
];
const WILD = ["exo0", "exo1", "exo2"];
/** the n-th world (0 = the Moon). After Neptune come nameless ones, further and further apart. */
export function planet(n: number): Planet {
  if (n < PLANETS.length) return PLANETS[n];
  const k = n - PLANETS.length + 1;
  return { name: `New world ${k}`, at: 11_000_000 + 4_000_000 * k + 500_000 * k * (k - 1), pic: WILD[(k - 1) % WILD.length], boost: 1500, burns: 12, coins: 1000 };
}

/** how big things are (radius, track units) */
export const RADIUS: Record<ThingKind, number> = {
  fuel: 0.045, coin: 0.03, bigcoin: 0.042, bird: 0.03, plane: 0.065, balloon: 0.05, meteor: 0.04, satellite: 0.07, debris: 0.035, asteroid: 0.08, ice: 0.06,
};

/** the track's speed (units/s) at a given rocket speed (m/s) */
export const scrollSpeed = (v: number) => 0.3 + 1.1 * (1 - Math.exp(-Math.abs(v) / 1100));
/** half the track's width */
export const TRACK = 0.5;
/** things appear this far ahead (units) */
export const AHEAD = 2.4;

/** fuel cells: one per this many units, further apart as you climb; each puts back this many burns
 *  of the stage burning now */
export const cellGap = (h: number) => Math.min(CELL_GAP_MAX, 5 * (1 + h / 60_000));
export const CELL_GAP_MAX = 45;
export const CELL_BURNS = 3;

/** how much time may hurry while coasting on dry tanks, at a height (the legs grow longer) */
export const warpMax = (h: number) => Math.min(30, 10 + h / 250_000);

/* ---------------- scoring ---------------- */

/** what the leaderboard gets: whole kilometres (it takes nothing over a million) */
export const flightScore = (h: number) => Math.min(1_000_000, Math.round(h / 1000));

/** coins for an altitude, on top of the ones picked up */
export const altitudeCoins = (h: number) => Math.floor(h / 4000);
export const xpForFlight = (h: number) => Math.min(150, Math.round(h / 8000));
