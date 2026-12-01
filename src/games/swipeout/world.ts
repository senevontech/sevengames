/* Swipeout: the race world. Pure logic, no rendering: the same on every device.

   - Curated themed Levels (1..8) + Quick Race (random seed & obstacle mix).
   - Same seed = same course for everyone in a room. Every moving obstacle (bars, hammers,
     movers, pushers, pop-up stoppers, rolling balls, spinning turntables, tilting seesaws,
     closing piston gates, oscillating lasers) is a pure function of the race clock `t`.
   - Runners auto-run forward. Input: steer (-1…1), jump, crouch (duck + edge-grip).
   Units: metres and seconds. x = across the track (-HALF…HALF), y = up, z = along the course. */

export const HALF = 4; // half the track width
export const R = 0.4; // runner radius
export const H_STAND = 1.7;
export const H_CROUCH = 0.95;
const RUN = 8.0;
const CROUCH_RUN = 2.6;
const STEER = 6.6;
const G = 26;
const JUMP = 10.6;
/** time in the air for a jump on flat ground */
const AIR_T = (2 * JUMP) / G;
const RESPAWN_S = 1.05;

/* ---------------- seeded random ---------------- */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- themes & curated levels ---------------- */
export type ThemeId = "sky" | "slime" | "candy" | "ice" | "canyon" | "cyber" | "lava" | "crown";

export type LevelDef = {
  id: number;
  name: string;
  subtitle: string;
  theme: ThemeId;
  seed: number;
  sections: number;
  cpEvery: number;
  baseLvl: number;
  maxLvl: number;
  pool: Kind[];
};

export type Kind =
  | "start"
  | "run"
  | "sweeper"
  | "headbar"
  | "hammers"
  | "gaps"
  | "movers"
  | "tiles"
  | "pushers"
  | "doors"
  | "bumpers"
  | "stoppers"
  | "rollers"
  | "conveyors"
  | "turntable"
  | "seesaws"
  | "gates"
  | "lasers"
  | "beams"
  | "springs"
  | "slalom"
  | "gauntlet"
  | "pinball"
  | "boulderRun"
  | "stopperWave"
  | "springVault"
  | "beamGauntlet"
  | "tiltRun"
  | "crushAlley"
  | "chaosBridge"
  | "checkpoint"
  | "finish";

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: "Splashy Sky Park",
    subtitle: "Spring pads, sweepers, mystery doors & bumpers",
    theme: "sky",
    seed: 104729,
    sections: 18,
    cpEvery: 4,
    baseLvl: 0,
    maxLvl: 1,
    pool: ["sweeper", "doors", "bumpers", "gaps", "springs", "stoppers", "headbar", "slalom", "springVault"],
  },
  {
    id: 2,
    name: "Slime Factory",
    subtitle: "Closing piston jaws, slime pools, conveyors & stoppers",
    theme: "slime",
    seed: 229937,
    sections: 22,
    cpEvery: 5,
    baseLvl: 0,
    maxLvl: 2,
    pool: ["conveyors", "stoppers", "gates", "crushAlley", "pushers", "slalom", "sweeper", "tiles", "stopperWave"],
  },
  {
    id: 3,
    name: "Candy Bounce",
    subtitle: "Pinball bumpers, spring vaults, honeycomb tiles & turntables",
    theme: "candy",
    seed: 391843,
    sections: 26,
    cpEvery: 5,
    baseLvl: 1,
    maxLvl: 2,
    pool: ["bumpers", "pinball", "springs", "springVault", "tiles", "turntable", "doors", "movers", "slalom"],
  },
  {
    id: 4,
    name: "Frostbite Slide",
    subtitle: "Tilting ice bridges, narrow beams, hammers & movers",
    theme: "ice",
    seed: 482711,
    sections: 30,
    cpEvery: 5,
    baseLvl: 1,
    maxLvl: 3,
    pool: ["seesaws", "tiltRun", "beams", "movers", "hammers", "headbar", "gaps", "conveyors", "turntable", "gauntlet"],
  },
  {
    id: 5,
    name: "Sunset Canyon",
    subtitle: "Rolling boulders, balance beams, closing jaws & wave gates",
    theme: "canyon",
    seed: 571903,
    sections: 34,
    cpEvery: 5,
    baseLvl: 2,
    maxLvl: 3,
    pool: ["rollers", "boulderRun", "beams", "beamGauntlet", "gates", "pushers", "stopperWave", "hammers", "seesaws"],
  },
  {
    id: 6,
    name: "Neon Cyber Run",
    subtitle: "Shock lasers, turbo strips, fast conveyors & crush alleys",
    theme: "cyber",
    seed: 683419,
    sections: 38,
    cpEvery: 5,
    baseLvl: 2,
    maxLvl: 4,
    pool: ["lasers", "chaosBridge", "crushAlley", "conveyors", "stoppers", "stopperWave", "turntable", "gauntlet", "springVault"],
  },
  {
    id: 7,
    name: "Lava Wipeout",
    subtitle: "Fiery boulders, tilting gauntlets, lasers & narrow beams",
    theme: "lava",
    seed: 794153,
    sections: 42,
    cpEvery: 5,
    baseLvl: 3,
    maxLvl: 4,
    pool: ["boulderRun", "tiltRun", "chaosBridge", "beamGauntlet", "gauntlet", "lasers", "hammers", "movers", "crushAlley"],
  },
  {
    id: 8,
    name: "Royal Crown Gauntlet",
    subtitle: "Full championship run — every obstacle, stopper & pattern",
    theme: "crown",
    seed: 912547,
    sections: 48,
    cpEvery: 6,
    baseLvl: 3,
    maxLvl: 4,
    pool: [
      "sweeper",
      "headbar",
      "hammers",
      "gaps",
      "movers",
      "tiles",
      "pushers",
      "doors",
      "bumpers",
      "stoppers",
      "rollers",
      "conveyors",
      "turntable",
      "seesaws",
      "gates",
      "lasers",
      "beams",
      "springs",
      "slalom",
      "gauntlet",
      "pinball",
      "boulderRun",
      "stopperWave",
      "springVault",
      "beamGauntlet",
      "tiltRun",
      "crushAlley",
      "chaosBridge",
    ],
  },
];

export const ALL_THEMES: ThemeId[] = ["sky", "slime", "candy", "ice", "canyon", "cyber", "lava", "crown"];

/* ---------------- course data types ---------------- */
export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type ZoneKind = "boost" | "slime" | "ice" | "convL" | "convR" | "convFwd" | "convBack";
export type Zone = Rect & { kind: ZoneKind };
export type Bar = { cz: number; len: number; y: number; w: number; ph: number };
export type Hammer = { cz: number; amp: number; w: number; ph: number };
export type Mover = { cz: number; amp: number; w: number; ph: number; size: number; depth: number };
export type Tile = { x0: number; z0: number; size: number };
export type Pusher = { cz: number; side: -1 | 1; ph: number; period: number; reach: number };
export type DoorRow = { cz: number; real: boolean[] };
export type Bumper = { x: number; cz: number; r: number; kind: "spring" | "super" };
export type Stopper = { x0: number; x1: number; cz: number; h: number; period: number; ph: number; duty: number; kind: "wall" | "hurdle" };
export type Roller = {
  cz: number;
  zLen: number;
  x: number;
  amp: number;
  r: number;
  speed: number;
  ph: number;
  dir: "z" | "x";
  style: "beach" | "boulder" | "spike";
};
export type Spinner = { x: number; cz: number; r: number; w: number };
export type Seesaw = { z0: number; z1: number; width: number; maxTilt: number; w: number; ph: number };
export type Gate = { cz: number; period: number; ph: number; minGap: number };
export type Laser = { cz: number; yMin: number; yMax: number; w: number; ph: number; x0: number; x1: number };
export type SpringPad = { x: number; cz: number; r: number; vy: number; vzBoost: number };

export type Section = {
  kind: Kind;
  z0: number;
  len: number;
  floors: Rect[];
  zones?: Zone[];
  bars?: Bar[];
  hammers?: Hammer[];
  movers?: Mover[];
  tiles?: Tile[];
  pushers?: Pusher[];
  doors?: DoorRow[];
  bumpers?: Bumper[];
  stoppers?: Stopper[];
  rollers?: Roller[];
  spinners?: Spinner[];
  seesaws?: Seesaw[];
  gates?: Gate[];
  lasers?: Laser[];
  springs?: SpringPad[];
  walls?: boolean;
  /** checkpoint index (gate in the middle of the section) */
  cp?: number;
};

export type Course = {
  seed: number;
  level: number; // 0 = quick race, 1..8 = curated level
  title: string;
  theme: ThemeId;
  sections: Section[];
  checkpoints: number[];
  finishZ: number;
  length: number;
};

export const DOORS = 5;
export const DOOR_W = (2 * HALF) / DOORS;
export const HAMMER_ARM = 3.9;
export const HAMMER_TOP = 4.7;

const full = (z0: number, len: number): Rect[] => [{ x0: -HALF, x1: HALF, z0, z1: z0 + len }];

function build(kind: Kind, z0: number, rnd: () => number, lvl: number, theme: ThemeId): Section {
  const sgn = () => (rnd() < 0.5 ? -1 : 1);
  const ph = () => rnd() * Math.PI * 2;
  const rollerStyle = (): Roller["style"] => (theme === "lava" || theme === "canyon" ? "boulder" : theme === "cyber" || theme === "slime" ? "spike" : "beach");

  switch (kind) {
    case "sweeper": {
      const len = 20;
      const bars: Bar[] = [{ cz: z0 + 10, len: 4.4, y: 0.42, w: sgn() * (1.35 + 0.24 * lvl), ph: ph() }];
      const zones: Zone[] = lvl >= 2 ? [{ x0: -HALF + 0.5, x1: -1.8, z0: z0 + 2, z1: z0 + 6, kind: "boost" }] : [];
      return { kind, z0, len, floors: full(z0, len), bars, zones: zones.length ? zones : undefined };
    }
    case "headbar": {
      const len = 20;
      const bars: Bar[] = [{ cz: z0 + 10, len: 4.4, y: 1.32, w: sgn() * (1.15 + 0.2 * lvl), ph: ph() }];
      if (lvl >= 2) bars.push({ cz: z0 + 10, len: 4.4, y: 0.42, w: bars[0].w, ph: bars[0].ph + Math.PI / 2 });
      return { kind, z0, len, floors: full(z0, len), bars };
    }
    case "hammers": {
      const len = 26;
      const w = 1.7 + 0.2 * lvl;
      return { kind, z0, len, floors: full(z0, len), hammers: [6, 13, 20].map((d) => ({ cz: z0 + d, amp: 3.1, w, ph: ph() })) };
    }
    case "gaps": {
      const floors: Rect[] = [];
      const zones: Zone[] = [];
      let z = z0;
      floors.push({ x0: -HALF, x1: HALF, z0: z, z1: z + 4 });
      z += 4;
      for (let k = 0; k < 4; k++) {
        const gap = Math.min(4.1, 2.4 + rnd() * 1.15 + lvl * 0.22);
        z += gap;
        const piece = Math.max(3.1 + rnd() * 2, 7 - gap);
        const width = lvl >= 2 ? 4.4 + rnd() * 3.5 : 2 * HALF;
        const cx = (HALF - width / 2) * (rnd() * 2 - 1);
        const f = { x0: cx - width / 2, x1: cx + width / 2, z0: z, z1: z + piece };
        floors.push(f);
        if (theme === "ice" && k % 2 === 1) zones.push({ ...f, kind: "ice" });
        z += piece;
      }
      floors.push({ x0: -HALF, x1: HALF, z0: z, z1: z + 4 });
      z += 4;
      return { kind, z0, len: z - z0, floors, zones: zones.length ? zones : undefined };
    }
    case "movers": {
      const floors: Rect[] = [{ x0: -HALF, x1: HALF, z0, z1: z0 + 4 }];
      const movers: Mover[] = [];
      let z = z0 + 4;
      const size = 3.7,
        depth = 5.4;
      for (let k = 0; k < 3; k++) {
        z += 1.3;
        movers.push({ cz: z + depth / 2, amp: 2.35, w: 1.0 + 0.18 * lvl, ph: ph(), size, depth });
        z += depth;
      }
      z += 1.3;
      floors.push({ x0: -HALF, x1: HALF, z0: z, z1: z + 5 });
      return { kind, z0, len: z + 5 - z0, floors, movers };
    }
    case "tiles": {
      const floors: Rect[] = [{ x0: -HALF, x1: HALF, z0, z1: z0 + 3 }];
      const tiles: Tile[] = [];
      const size = 2;
      const rows = 7;
      for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) tiles.push({ x0: -HALF + c * size, z0: z0 + 3 + r * size, size });
      const end = z0 + 3 + rows * size;
      floors.push({ x0: -HALF, x1: HALF, z0: end, z1: end + 4 });
      return { kind, z0, len: end + 4 - z0, floors, tiles };
    }
    case "pushers": {
      const len = 24;
      const first = sgn();
      const pushers: Pusher[] = [4.5, 9.5, 14.5, 19.5].map((d, k) => ({
        cz: z0 + d,
        side: (k % 2 === 0 ? first : -first) as -1 | 1,
        ph: rnd(),
        period: Math.max(1.6, 2.45 - 0.16 * lvl),
        reach: 5.2,
      }));
      return { kind, z0, len, floors: full(z0, len), pushers };
    }
    case "doors": {
      const len = 20;
      const row = (cz: number): DoorRow => {
        const nReal = lvl >= 2 ? 1 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 2);
        const real = Array.from({ length: DOORS }, () => false);
        while (real.filter(Boolean).length < nReal) real[Math.floor(rnd() * DOORS)] = true;
        return { cz, real };
      };
      return { kind, z0, len, floors: full(z0, len), doors: [row(z0 + 6), row(z0 + 14)], walls: true };
    }
    case "bumpers": {
      const len = 22;
      const bumpers: Bumper[] = [
        { x: -2.0, cz: z0 + 5.5, r: 0.95, kind: "spring" },
        { x: 2.0, cz: z0 + 5.5, r: 0.95, kind: "spring" },
        { x: 0, cz: z0 + 10.5, r: 1.15, kind: "super" },
        { x: -2.4, cz: z0 + 15.5, r: 0.95, kind: "spring" },
        { x: 2.4, cz: z0 + 15.5, r: 0.95, kind: "spring" },
      ];
      if (lvl >= 2) bumpers.push({ x: sgn() * 1.1, cz: z0 + 18.5, r: 0.85, kind: "super" });
      return { kind, z0, len, floors: full(z0, len), bumpers };
    }
    case "stoppers": {
      const len = 24;
      const period = Math.max(1.9, 2.8 - 0.18 * lvl);
      const stoppers: Stopper[] = [
        { x0: -HALF, x1: -0.2, cz: z0 + 6, h: 2.0, period, ph: 0, duty: 0.45, kind: "wall" },
        { x0: 0.2, x1: HALF, cz: z0 + 6, h: 2.0, period, ph: 0.5, duty: 0.45, kind: "wall" },
        { x0: -2.2, x1: 2.2, cz: z0 + 12.5, h: 1.05, period: period * 0.9, ph: 0.25, duty: 0.48, kind: "hurdle" },
        { x0: -HALF, x1: -1.4, cz: z0 + 18.5, h: 2.0, period, ph: 0.15, duty: 0.46, kind: "wall" },
        { x0: 1.4, x1: HALF, cz: z0 + 18.5, h: 2.0, period, ph: 0.15, duty: 0.46, kind: "wall" },
        { x0: -1.3, x1: 1.3, cz: z0 + 18.5, h: 2.0, period, ph: 0.65, duty: 0.46, kind: "wall" },
      ];
      return { kind, z0, len, floors: full(z0, len), stoppers, walls: true };
    }
    case "rollers": {
      const len = 26;
      const st = rollerStyle();
      const sp = 0.24 + 0.04 * lvl;
      const rollers: Roller[] = [
        { cz: z0 + 13, zLen: 20, x: -2.3, amp: 0, r: 0.92, speed: sp, ph: 0.1, dir: "z", style: st },
        { cz: z0 + 13, zLen: 20, x: 0, amp: 0, r: 0.98, speed: sp * 1.15, ph: 0.52, dir: "z", style: st },
        { cz: z0 + 13, zLen: 20, x: 2.3, amp: 0, r: 0.92, speed: sp, ph: 0.78, dir: "z", style: st },
      ];
      if (lvl >= 2) rollers.push({ cz: z0 + 19, zLen: 0, x: 0, amp: 2.8, r: 0.85, speed: 1.8 + 0.2 * lvl, ph: ph(), dir: "x", style: st });
      return { kind, z0, len, floors: full(z0, len), rollers };
    }
    case "conveyors": {
      const len = 24;
      const dir1: ZoneKind = sgn() < 0 ? "convL" : "convR";
      const dir2: ZoneKind = dir1 === "convL" ? "convR" : "convL";
      const zones: Zone[] = [
        { x0: -HALF, x1: HALF, z0: z0 + 2, z1: z0 + 8.5, kind: dir1 },
        { x0: -HALF, x1: -0.4, z0: z0 + 9.5, z1: z0 + 16, kind: theme === "ice" ? "ice" : "slime" },
        { x0: 0.4, x1: HALF, z0: z0 + 9.5, z1: z0 + 16, kind: "boost" },
        { x0: -HALF, x1: HALF, z0: z0 + 17, z1: z0 + 22.5, kind: dir2 },
      ];
      const stoppers: Stopper[] = [{ x0: 0.4, x1: HALF, cz: z0 + 14.5, h: 1.05, period: 2.2, ph: 0.2, duty: 0.45, kind: "hurdle" }];
      return { kind, z0, len, floors: full(z0, len), zones, stoppers };
    }
    case "turntable": {
      const len = 24;
      const w1 = sgn() * (1.2 + 0.22 * lvl);
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 3.5 },
        { x0: -2.6, x1: 2.6, z0: z0 + 10.8, z1: z0 + 13.2 },
        { x0: -HALF, x1: HALF, z0: z0 + len - 3.5, z1: z0 + len },
      ];
      const spinners: Spinner[] = [
        { x: -0.9, cz: z0 + 7.2, r: 3.2, w: w1 },
        { x: 0.9, cz: z0 + 16.8, r: 3.2, w: -w1 },
      ];
      const bars: Bar[] = lvl >= 2 ? [{ cz: z0 + 12.0, len: 4.1, y: 0.44, w: -w1 * 1.1, ph: ph() }] : [];
      return { kind, z0, len, floors, spinners, bars: bars.length ? bars : undefined };
    }
    case "seesaws": {
      const len = 26;
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 4 },
        { x0: -HALF, x1: HALF, z0: z0 + len - 4, z1: z0 + len },
      ];
      const w = 1.4 + 0.2 * lvl;
      const seesaws: Seesaw[] = [
        { z0: z0 + 4.4, z1: z0 + 12.4, width: 6.4, maxTilt: 0.34, w, ph: 0 },
        { z0: z0 + 13.4, z1: z0 + 21.4, width: 6.4, maxTilt: 0.34, w, ph: Math.PI },
      ];
      return { kind, z0, len, floors, seesaws };
    }
    case "gates": {
      const len = 24;
      const period = Math.max(2.0, 2.9 - 0.16 * lvl);
      const gates: Gate[] = [
        { cz: z0 + 6.5, period, ph: 0, minGap: 0.3 },
        { cz: z0 + 12.5, period, ph: 0.5, minGap: 0.3 },
        { cz: z0 + 18.5, period: period * 0.9, ph: 0.25, minGap: 0.25 },
      ];
      return { kind, z0, len, floors: full(z0, len), gates, walls: true };
    }
    case "lasers": {
      const len = 24;
      const w = 1.9 + 0.25 * lvl;
      const lasers: Laser[] = [
        { cz: z0 + 6, yMin: 0.35, yMax: 1.55, w, ph: 0, x0: -HALF, x1: HALF },
        { cz: z0 + 12.5, yMin: 0.35, yMax: 1.55, w, ph: Math.PI * 0.65, x0: -HALF, x1: HALF },
        { cz: z0 + 19, yMin: 0.35, yMax: 1.55, w: w * 1.15, ph: Math.PI * 1.3, x0: -HALF, x1: HALF },
      ];
      return { kind, z0, len, floors: full(z0, len), lasers, walls: true };
    }
    case "beams": {
      const len = 24;
      const bw = Math.max(1.35, 1.75 - 0.1 * lvl);
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 3.5 },
        // Twin narrow parallel beams with a cross-bridge in the middle
        { x0: -2.4 - bw / 2, x1: -2.4 + bw / 2, z0: z0 + 3.5, z1: z0 + 11.5 },
        { x0: 2.4 - bw / 2, x1: 2.4 + bw / 2, z0: z0 + 3.5, z1: z0 + 11.5 },
        { x0: -HALF, x1: HALF, z0: z0 + 11.0, z1: z0 + 13.5 },
        { x0: -bw / 2, x1: bw / 2, z0: z0 + 13.5, z1: z0 + 20.5 },
        { x0: -HALF, x1: HALF, z0: z0 + 20.5, z1: z0 + len },
      ];
      const pushers: Pusher[] = [{ cz: z0 + 12.2, side: sgn() as -1 | 1, ph: 0.2, period: 2.4, reach: 3.4 }];
      return { kind, z0, len, floors, pushers };
    }
    case "springs": {
      const len = 24;
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 6.5 },
        // Giant water gap from z0+6.5 to z0+16.5 (10m! requires spring pad!)
        { x0: -HALF, x1: HALF, z0: z0 + 16.5, z1: z0 + len },
      ];
      const springs: SpringPad[] = [-2.7, -0.9, 0.9, 2.7].map((x) => ({ x, cz: z0 + 5.2, r: 1.0, vy: 15.8, vzBoost: 12.6 }));
      const bumpers: Bumper[] = [{ x: 0, cz: z0 + 19.5, r: 0.9, kind: "spring" }];
      return { kind, z0, len, floors, springs, bumpers };
    }
    case "springVault": {
      const len = 28;
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 7.5 },
        { x0: -3.4, x1: 3.4, z0: z0 + 17.5, z1: z0 + len },
      ];
      const zones: Zone[] = [{ x0: -1.6, x1: 1.6, z0: z0 + 1.5, z1: z0 + 5.0, kind: "boost" }];
      const springs: SpringPad[] = [-2.7, -0.9, 0.9, 2.7].map((x) => ({ x, cz: z0 + 6.2, r: 1.02, vy: 16.2, vzBoost: 13.0 }));
      // Tall blocker right after the spring so you soar OVER it!
      const stoppers: Stopper[] = [{ x0: -HALF, x1: HALF, cz: z0 + 10.5, h: 2.6, period: 99, ph: 0.2, duty: 0.99, kind: "wall" }];
      const hammers: Hammer[] = [{ cz: z0 + 22.5, amp: 2.8, w: 1.8 + 0.16 * lvl, ph: ph() }];
      return { kind, z0, len, floors, zones, springs, stoppers, hammers };
    }
    case "beamGauntlet": {
      const len = 26;
      const bw = Math.max(1.4, 1.8 - 0.1 * lvl);
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 3.5 },
        { x0: -2.2 - bw / 2, x1: -2.2 + bw / 2, z0: z0 + 3.5, z1: z0 + 14.5 },
        { x0: 2.2 - bw / 2, x1: 2.2 + bw / 2, z0: z0 + 3.5, z1: z0 + 14.5 },
        { x0: -HALF, x1: HALF, z0: z0 + 14.5, z1: z0 + len },
      ];
      const bars: Bar[] = [{ cz: z0 + 9.0, len: 4.3, y: 0.44, w: sgn() * (1.2 + 0.18 * lvl), ph: ph() }];
      const gates: Gate[] = [{ cz: z0 + 20, period: 2.5, ph: 0.3, minGap: 0.35 }];
      return { kind, z0, len, floors, bars, gates };
    }
    case "tiltRun": {
      const len = 28;
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 4 },
        { x0: -HALF, x1: HALF, z0: z0 + 22, z1: z0 + len },
      ];
      const seesaws: Seesaw[] = [
        { z0: z0 + 4.4, z1: z0 + 12.8, width: 6.2, maxTilt: 0.36, w: 1.5 + 0.2 * lvl, ph: 0.4 },
        { z0: z0 + 13.4, z1: z0 + 21.6, width: 6.2, maxTilt: 0.36, w: 1.6 + 0.2 * lvl, ph: 3.5 },
      ];
      const bumpers: Bumper[] = [
        { x: -1.4, cz: z0 + 8.5, r: 0.75, kind: "spring" },
        { x: 1.4, cz: z0 + 17.5, r: 0.75, kind: "spring" },
      ];
      return { kind, z0, len, floors, seesaws, bumpers };
    }
    case "crushAlley": {
      const len = 26;
      const gates: Gate[] = [
        { cz: z0 + 7, period: 2.3, ph: 0, minGap: 0.25 },
        { cz: z0 + 18, period: 2.3, ph: 0.5, minGap: 0.25 },
      ];
      const zones: Zone[] = [
        { x0: -1.3, x1: 1.3, z0: z0 + 9, z1: z0 + 16, kind: theme === "ice" ? "ice" : "slime" },
        { x0: -HALF, x1: -1.6, z0: z0 + 9.5, z1: z0 + 15.5, kind: "boost" },
        { x0: 1.6, x1: HALF, z0: z0 + 9.5, z1: z0 + 15.5, kind: "boost" },
      ];
      const stoppers: Stopper[] = [
        { x0: -HALF, x1: -1.6, cz: z0 + 14.5, h: 1.05, period: 2.2, ph: 0.1, duty: 0.45, kind: "hurdle" },
        { x0: 1.6, x1: HALF, cz: z0 + 14.5, h: 1.05, period: 2.2, ph: 0.6, duty: 0.45, kind: "hurdle" },
      ];
      return { kind, z0, len, floors: full(z0, len), gates, zones, stoppers, walls: true };
    }
    case "chaosBridge": {
      const len = 28;
      const w1 = sgn() * (1.2 + 0.2 * lvl);
      const floors: Rect[] = [
        { x0: -HALF, x1: HALF, z0, z1: z0 + 4 },
        { x0: -2.8, x1: 2.8, z0: z0 + 11.5, z1: z0 + 16.5 },
        { x0: -HALF, x1: HALF, z0: z0 + 24, z1: z0 + len },
      ];
      const spinners: Spinner[] = [
        { x: 0, cz: z0 + 7.7, r: 3.4, w: w1 },
        { x: 0, cz: z0 + 20.2, r: 3.4, w: -w1 },
      ];
      const lasers: Laser[] = [{ cz: z0 + 14.0, yMin: 0.35, yMax: 1.55, w: 2.2 + 0.2 * lvl, ph: 0, x0: -2.8, x1: 2.8 }];
      return { kind, z0, len, floors, spinners, lasers };
    }
    case "slalom": {
      const len = 24;
      const zones: Zone[] = [
        { x0: -3.5, x1: -1.1, z0: z0 + 4, z1: z0 + 10, kind: "boost" },
        { x0: 0.8, x1: 3.5, z0: z0 + 4, z1: z0 + 10, kind: theme === "ice" ? "ice" : "slime" },
        { x0: 1.1, x1: 3.5, z0: z0 + 13, z1: z0 + 19, kind: "boost" },
        { x0: -3.5, x1: -0.8, z0: z0 + 13, z1: z0 + 19, kind: theme === "ice" ? "ice" : "slime" },
      ];
      const bumpers: Bumper[] = [
        { x: -2.2, cz: z0 + 11, r: 0.85, kind: "spring" },
        { x: 2.2, cz: z0 + 20, r: 0.85, kind: "spring" },
        { x: 0, cz: z0 + 6.5, r: 0.9, kind: "super" },
      ];
      return { kind, z0, len, floors: full(z0, len), zones, bumpers };
    }
    case "gauntlet": {
      const len = 26;
      const zones: Zone[] = [
        { x0: -HALF, x1: HALF, z0: z0 + 3, z1: z0 + 11, kind: sgn() < 0 ? "convL" : "convR" },
        { x0: -1.5, x1: 1.5, z0: z0 + 15, z1: z0 + 21, kind: theme === "ice" ? "ice" : "convBack" },
      ];
      const hammers: Hammer[] = [{ cz: z0 + 7.5, amp: 3.0, w: 1.8 + 0.18 * lvl, ph: ph() }];
      const bars: Bar[] = [{ cz: z0 + 18, len: 4.3, y: 0.42, w: sgn() * (1.4 + 0.2 * lvl), ph: ph() }];
      return { kind, z0, len, floors: full(z0, len), zones, hammers, bars };
    }
    case "pinball": {
      const len = 26;
      const bumpers: Bumper[] = [
        { x: -2.2, cz: z0 + 5.5, r: 0.9, kind: "spring" },
        { x: 2.2, cz: z0 + 5.5, r: 0.9, kind: "spring" },
        { x: 0, cz: z0 + 9.5, r: 1.15, kind: "super" },
        { x: -2.5, cz: z0 + 13.5, r: 0.95, kind: "super" },
        { x: 2.5, cz: z0 + 13.5, r: 0.95, kind: "super" },
        { x: -1.3, cz: z0 + 18.5, r: 0.85, kind: "spring" },
        { x: 1.3, cz: z0 + 18.5, r: 0.85, kind: "spring" },
      ];
      const pushers: Pusher[] = [
        { cz: z0 + 10.5, side: -1, ph: 0.1, period: 2.2, reach: 3.2 },
        { cz: z0 + 16.5, side: 1, ph: 0.6, period: 2.2, reach: 3.2 },
      ];
      return { kind, z0, len, floors: full(z0, len), bumpers, pushers };
    }
    case "boulderRun": {
      const len = 28;
      const st = rollerStyle();
      const sp = 0.25 + 0.045 * lvl;
      const rollers: Roller[] = [
        { cz: z0 + 14, zLen: 22, x: -2.5, amp: 0, r: 0.95, speed: sp, ph: 0.05, dir: "z", style: st },
        { cz: z0 + 14, zLen: 22, x: 0, amp: 0, r: 1.02, speed: sp * 1.15, ph: 0.38, dir: "z", style: st },
        { cz: z0 + 14, zLen: 22, x: 2.5, amp: 0, r: 0.95, speed: sp, ph: 0.72, dir: "z", style: st },
      ];
      const stoppers: Stopper[] = [
        { x0: -1.4, x1: 1.4, cz: z0 + 9, h: 1.0, period: 2.5, ph: 0.1, duty: 0.42, kind: "hurdle" },
        { x0: -HALF, x1: -1.5, cz: z0 + 19, h: 1.0, period: 2.5, ph: 0.6, duty: 0.42, kind: "hurdle" },
        { x0: 1.5, x1: HALF, cz: z0 + 19, h: 1.0, period: 2.5, ph: 0.6, duty: 0.42, kind: "hurdle" },
      ];
      const zones: Zone[] = [
        { x0: -3.5, x1: -1.5, z0: z0 + 3, z1: z0 + 7, kind: "boost" },
        { x0: 1.5, x1: 3.5, z0: z0 + 14, z1: z0 + 18, kind: "boost" },
      ];
      return { kind, z0, len, floors: full(z0, len), rollers, stoppers, zones };
    }
    case "stopperWave": {
      const len = 26;
      const period = Math.max(1.85, 2.6 - 0.15 * lvl);
      const laneW = (2 * HALF) / 4;
      const stoppers: Stopper[] = [];
      for (let r = 0; r < 2; r++) {
        const cz = z0 + 6 + r * 11;
        for (let c = 0; c < 4; c++) {
          stoppers.push({
            x0: -HALF + c * laneW + 0.08,
            x1: -HALF + (c + 1) * laneW - 0.08,
            cz,
            h: 2.0,
            period,
            ph: (c * 0.22 + r * 0.45) % 1,
            duty: 0.44,
            kind: "wall",
          });
        }
      }
      const bars: Bar[] = [{ cz: z0 + 11.5, len: 4.3, y: 1.32, w: sgn() * (1.2 + 0.15 * lvl), ph: ph() }];
      return { kind, z0, len, floors: full(z0, len), stoppers, bars, walls: true };
    }
    case "checkpoint":
      return { kind, z0, len: 8, floors: full(z0, 8) };
    case "finish":
      return { kind, z0, len: 18, floors: full(z0, 18), walls: true };
    case "start":
      return { kind, z0, len: 10, floors: full(z0, 10), walls: true };
    default:
      return { kind: "run", z0, len: 10, floors: full(z0, 10) };
  }
}

const OBSTACLES: Kind[] = [
  "sweeper",
  "headbar",
  "hammers",
  "gaps",
  "movers",
  "tiles",
  "pushers",
  "doors",
  "bumpers",
  "stoppers",
  "rollers",
  "conveyors",
  "turntable",
  "seesaws",
  "gates",
  "lasers",
  "beams",
  "springs",
  "slalom",
  "gauntlet",
  "pinball",
  "boulderRun",
  "stopperWave",
  "springVault",
  "beamGauntlet",
  "tiltRun",
  "crushAlley",
  "chaosBridge",
];
export const SECTIONS = 32;
export const CP_EVERY = 5;

export function makeCourse(seed: number, opts?: { levelId?: number; theme?: ThemeId }): Course {
  const def = opts?.levelId ? LEVELS.find((l) => l.id === opts.levelId) : undefined;
  const realSeed = def ? def.seed : seed;
  const rnd = mulberry32(realSeed);
  const theme: ThemeId = def ? def.theme : opts?.theme ?? ALL_THEMES[Math.floor(rnd() * ALL_THEMES.length)];
  const totalSections = def ? def.sections : SECTIONS;
  const cpEvery = def ? def.cpEvery : CP_EVERY;
  const pool = def ? def.pool : OBSTACLES;

  const sections: Section[] = [];
  const checkpoints: number[] = [];
  let z = 0;
  const push = (s: Section) => {
    sections.push(s);
    z = s.z0 + s.len;
  };
  push(build("start", z, rnd, 0, theme));
  checkpoints.push(4);
  let last: Kind | null = null;
  let bag: Kind[] = [];
  for (let i = 0; i < totalSections; i++) {
    if (i > 0 && i % cpEvery === 0) {
      const cp = build("checkpoint", z, rnd, 0, theme);
      cp.cp = checkpoints.length;
      checkpoints.push(cp.z0 + cp.len / 2);
      push(cp);
    }
    if (!bag.length) {
      bag = [...pool];
      for (let k = bag.length - 1; k > 0; k--) {
        const j = Math.floor(rnd() * (k + 1));
        [bag[k], bag[j]] = [bag[j], bag[k]];
      }
      if (bag.length > 1 && bag[bag.length - 1] === last) bag.unshift(bag.pop()!);
    }
    const kind = bag.pop()!;
    last = kind;
    const frac = i / Math.max(1, totalSections - 1);
    const lvl = def
      ? Math.min(def.maxLvl, Math.round(def.baseLvl + frac * (def.maxLvl - def.baseLvl)))
      : Math.min(4, Math.floor((i / totalSections) * 5));
    push(build(kind, z, rnd, lvl, theme));
    if (rnd() < 0.12) push(build("run", z, rnd, lvl, theme));
  }
  const fin = build("finish", z, rnd, 0, theme);
  push(fin);
  return {
    seed: realSeed,
    level: def ? def.id : 0,
    title: def ? `Lv.${def.id} · ${def.name}` : "Quick Race",
    theme,
    sections,
    checkpoints,
    finishZ: fin.z0 + 4,
    length: z,
  };
}

/* ---------------- moving things (functions of the race clock) ---------------- */
export const barAngle = (b: Bar, t: number) => b.ph + b.w * t;
export const hammerX = (h: Hammer, t: number) => h.amp * Math.sin(h.w * t + h.ph);
export const hammerVX = (h: Hammer, t: number) => h.amp * h.w * Math.cos(h.w * t + h.ph);
export const hammerY = (hx: number) => HAMMER_TOP - HAMMER_ARM * Math.cos(Math.asin(Math.max(-0.99, Math.min(0.99, hx / HAMMER_ARM))));
export const moverX = (m: Mover, t: number) => m.amp * Math.sin(m.w * t + m.ph);
export const moverVX = (m: Mover, t: number) => m.amp * m.w * Math.cos(m.w * t + m.ph);

export function pusherOut(p: Pusher, t: number) {
  const q = (((t / p.period + p.ph) % 1) + 1) % 1;
  if (q < 0.12) return { e: p.reach * (q / 0.12), punching: true };
  if (q < 0.42) return { e: p.reach, punching: false };
  if (q < 0.9) return { e: p.reach * (1 - (q - 0.42) / 0.48), punching: false };
  return { e: 0, punching: false };
}

export function stopperState(st: Stopper, t: number): { y: number; warn: boolean; rising: boolean } {
  const q = (((t / st.period + st.ph) % 1) + 1) % 1;
  if (q < 0.08) return { y: st.h * (q / 0.08), warn: false, rising: true };
  if (q < st.duty) return { y: st.h, warn: false, rising: false };
  if (q < st.duty + 0.1) return { y: st.h * (1 - (q - st.duty) / 0.1), warn: false, rising: false };
  return { y: 0, warn: q > 0.84, rising: false };
}

export function rollerPos(rr: Roller, t: number): { x: number; y: number; z: number; vx: number; vz: number; active: boolean; scale: number; spin: number } {
  if (rr.dir === "x") {
    const x = rr.x + rr.amp * Math.sin(rr.speed * t + rr.ph);
    const vx = rr.amp * rr.speed * Math.cos(rr.speed * t + rr.ph);
    return { x, y: rr.r * 0.96, z: rr.cz, vx, vz: 0, active: true, scale: 1, spin: -x / rr.r };
  }
  const q = (((t * rr.speed + rr.ph) % 1) + 1) % 1;
  const z = rr.cz + rr.zLen * (0.5 - q);
  const vz = -rr.zLen * rr.speed;
  const edge = Math.min(q, 1 - q);
  const scale = edge < 0.08 ? edge / 0.08 : 1;
  return { x: rr.x, y: rr.r * 0.96 * scale, z, vx: 0, vz, active: edge > 0.04, scale, spin: (q * rr.zLen) / rr.r };
}

export const seesawTilt = (sw: Seesaw, t: number) => sw.maxTilt * Math.sin(sw.w * t + sw.ph);
export function gateGap(gt: Gate, t: number): { halfGap: number; closing: boolean } {
  const q = (((t / gt.period + gt.ph) % 1) + 1) % 1;
  // 0..0.15 slam shut, 0.15..0.45 closed, 0.45..0.65 open, 0.65..1.0 open
  const maxHalf = HALF * 0.82;
  if (q < 0.15) {
    const u = q / 0.15;
    return { halfGap: maxHalf * (1 - u) + gt.minGap * u, closing: true };
  }
  if (q < 0.45) return { halfGap: gt.minGap, closing: false };
  if (q < 0.65) {
    const u = (q - 0.45) / 0.2;
    return { halfGap: gt.minGap + (maxHalf - gt.minGap) * u, closing: false };
  }
  return { halfGap: maxHalf, closing: false };
}
export const laserY = (ls: Laser, t: number) => ls.yMin + (ls.yMax - ls.yMin) * (0.5 + 0.5 * Math.sin(ls.w * t + ls.ph));

export const TILE_SHAKE = 0.55;
export const TILE_BACK = 5.5;

/* ---------------- the world: course + what each device tracks itself ---------------- */
export type World = {
  course: Course;
  tiles: Map<number, number>;
  broken: Set<number>;
  bumperPop: Map<number, number>;
  springPop: Map<number, number>;
};
export const newWorld = (course: Course): World => ({ course, tiles: new Map(), broken: new Set(), bumperPop: new Map(), springPop: new Map() });
export const tileKey = (si: number, ti: number) => si * 1000 + ti;
export const doorKey = (si: number, row: number, i: number) => si * 1000 + 500 + row * 10 + i;
export const bumperKey = (si: number, bi: number) => si * 1000 + 800 + bi;
export const springKey = (si: number, spi: number) => si * 1000 + 900 + spi;

export function sectionAt(c: Course, z: number) {
  let lo = 0,
    hi = c.sections.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (c.sections[mid].z0 <= z) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const inRect = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;

export function tileSolid(w: World, key: number, t: number) {
  const at = w.tiles.get(key);
  if (at === undefined) return true;
  if (t - at > TILE_BACK) {
    w.tiles.delete(key);
    return true;
  }
  return t - at < TILE_SHAKE;
}

/** Floor surface query: height `floorY`, tilt slide `slideVx`, platform carry, and zone. */
export function floorAt(
  w: World,
  x: number,
  z: number,
  t: number,
): { ok: boolean; y: number; carryX: number; carryZ: number; slideVx: number; tile?: number; zone?: ZoneKind } {
  const c = w.course;
  const i0 = sectionAt(c, z);
  for (let i = Math.max(0, i0 - 1); i <= Math.min(c.sections.length - 1, i0 + 1); i++) {
    const s = c.sections[i];
    let zone: ZoneKind | undefined;
    if (s.zones) {
      for (const zn of s.zones) {
        if (inRect(zn, x, z, 0)) {
          zone = zn.kind;
          break;
        }
      }
    }
    for (const f of s.floors) if (inRect(f, x, z, 0.12)) return { ok: true, y: 0, carryX: 0, carryZ: 0, slideVx: 0, zone };
    if (s.seesaws) {
      for (const sw of s.seesaws) {
        if (z >= sw.z0 - 0.12 && z <= sw.z1 + 0.12 && Math.abs(x) <= sw.width / 2 + 0.12) {
          const ang = seesawTilt(sw, t);
          // Positive angle tilts right side down (-x or +x: right edge is +x -> y = -x * tan(ang))
          const fy = -x * Math.sin(ang);
          const slideVx = Math.sin(ang) * 14.5;
          return { ok: true, y: fy, carryX: 0, carryZ: 0, slideVx, zone };
        }
      }
    }
    if (s.spinners) {
      for (const sp of s.spinners) {
        const dx = x - sp.x,
          dz = z - sp.cz;
        if (Math.hypot(dx, dz) <= sp.r + 0.12) {
          return { ok: true, y: 0, carryX: -sp.w * dz, carryZ: sp.w * dx, slideVx: 0, zone };
        }
      }
    }
    if (s.movers)
      for (const m of s.movers) {
        const mx = moverX(m, t);
        if (Math.abs(x - mx) <= m.size / 2 + 0.12 && Math.abs(z - m.cz) <= m.depth / 2 + 0.12) {
          return { ok: true, y: 0, carryX: moverVX(m, t), carryZ: 0, slideVx: 0, zone };
        }
      }
    if (s.tiles)
      for (let k = 0; k < s.tiles.length; k++) {
        const tl = s.tiles[k];
        if (x >= tl.x0 - 0.05 && x <= tl.x0 + tl.size + 0.05 && z >= tl.z0 - 0.05 && z <= tl.z0 + tl.size + 0.05) {
          const key = tileKey(i, k);
          if (!tileSolid(w, key, t)) continue;
          return { ok: true, y: 0, carryX: 0, carryZ: 0, slideVx: 0, tile: key, zone };
        }
      }
  }
  return { ok: false, y: 0, carryX: 0, carryZ: 0, slideVx: 0 };
}

/* ---------------- runners ---------------- */
export type Input = { steer: number; jump: boolean; crouch: boolean };
export const NO_INPUT: Input = { steer: 0, jump: false, crouch: false };

export type Runner = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ground: boolean;
  crouch: boolean;
  stun: number;
  fall: number;
  cp: number;
  fin: number | null;
  safe: number;
  jumpBuf: number;
  coyote: number;
  hitCd: number;
  ev: number;
  spawnX: number;
  falls: number;
  fake: number;
  boost: number;
  slime: number;
  ice: boolean;
};
export const EV = {
  jump: 1,
  hit: 2,
  fall: 4,
  cp: 8,
  fin: 16,
  bump: 32,
  land: 64,
  door: 128,
  boing: 256,
  bonk: 512,
  boost: 1024,
  slime: 2048,
  spring: 4096,
};

export function newRunner(spawnX: number, z: number): Runner {
  return {
    x: spawnX,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    ground: true,
    crouch: false,
    stun: 0,
    fall: 0,
    cp: 0,
    fin: null,
    safe: 0,
    jumpBuf: 0,
    coyote: 0,
    hitCd: 0,
    ev: 0,
    spawnX,
    falls: 0,
    fake: -1,
    boost: 0,
    slime: 0,
    ice: false,
  };
}
export const spawnX = (i: number, n: number) => (n <= 1 ? 0 : -3 + (6 * i) / (n - 1));

function knock(r: Runner, vx: number, vz: number, vy = 5, stun = 0.55, evFlag = EV.hit) {
  r.vx = vx;
  r.vz = vz;
  r.vy = Math.max(r.vy, vy);
  r.ground = false;
  r.stun = stun;
  r.hitCd = 0.34;
  r.ev |= evFlag;
}

/** obstacles at the runner's position: knocks, boings, springs, gates, lasers, stoppers */
function collide(r: Runner, w: World, t: number): boolean {
  let onStopper = false;
  const c = w.course;
  const h = r.crouch ? H_CROUCH : H_STAND;
  const i0 = sectionAt(c, r.z);
  for (let i = Math.max(0, i0 - 1); i <= Math.min(c.sections.length - 1, i0 + 1); i++) {
    const s = c.sections[i];
    if (s.walls && r.z >= s.z0 && r.z <= s.z0 + s.len) r.x = Math.max(-HALF + R, Math.min(HALF - R, r.x));
    if (s.bars)
      for (const b of s.bars) {
        const dz = r.z - b.cz;
        const pd = Math.hypot(r.x, dz);
        if (pd < 0.45 + R && pd > 0.001) {
          r.x = (r.x / pd) * (0.45 + R);
          r.z = b.cz + (dz / pd) * (0.45 + R);
        }
        if (r.hitCd > 0 || r.safe > 0) continue;
        if (r.y > b.y + 0.18 || r.y + h < b.y - 0.18) continue;
        const th = barAngle(b, t);
        const cs = Math.cos(th),
          sn = Math.sin(th);
        const proj = Math.max(-b.len, Math.min(b.len, r.x * cs + dz * sn));
        const ex = r.x - proj * cs,
          ez = dz - proj * sn;
        if (Math.hypot(ex, ez) > R + 0.2) continue;
        let tx = -proj * sn * b.w,
          tz = proj * cs * b.w;
        const tl = Math.hypot(tx, tz) || 1;
        const mag = Math.max(8, Math.min(15, 7 + Math.abs(b.w * proj) * 1.4));
        tx /= tl;
        tz /= tl;
        knock(r, tx * mag, tz * mag * 0.7, 5);
      }
    if (s.hammers && r.hitCd <= 0 && r.safe <= 0)
      for (const hm of s.hammers) {
        const hx = hammerX(hm, t);
        const hy = hammerY(hx);
        if (Math.abs(r.x - hx) > 0.75 + R || Math.abs(r.z - hm.cz) > 0.55 + R) continue;
        if (r.y > hy + 0.8 || r.y + h < hy - 0.8) continue;
        const v = hammerVX(hm, t);
        const dir = Math.abs(v) > 0.6 ? Math.sign(v) : Math.sign(r.x - hx) || 1;
        knock(r, dir * 13, r.vz * 0.3 - 2, 5.5);
      }
    if (s.pushers)
      for (const p of s.pushers) {
        if (Math.abs(r.z - p.cz) > 1.1 + R || r.y > 1.8) continue;
        const { e, punching } = pusherOut(p, t);
        if (e <= 0.05) continue;
        const face = p.side < 0 ? -HALF + e : HALF - e;
        const inside = p.side < 0 ? r.x - R < face : r.x + R > face;
        if (!inside) continue;
        if (punching && r.hitCd <= 0 && r.safe <= 0) knock(r, -p.side * 15, r.vz * 0.4, 4.5, 0.7);
        else r.x = p.side < 0 ? face + R : face - R;
      }
    if (s.gates)
      for (const gt of s.gates) {
        if (Math.abs(r.z - gt.cz) > 0.45 + R || r.y > 2.2) continue;
        const { halfGap, closing } = gateGap(gt, t);
        if (Math.abs(r.x) + R <= halfGap) continue;
        if (closing && r.hitCd <= 0 && r.safe <= 0) {
          knock(r, -Math.sign(r.x || 1) * 7, -6.5, 4.5, 0.38, EV.bonk);
        } else if (r.z < gt.cz - 0.15) {
          r.z = gt.cz - 0.45 - R - 0.01;
          r.vz = Math.min(0, r.vz);
        } else {
          r.x = Math.sign(r.x || 1) * Math.max(0, halfGap - R - 0.02);
        }
      }
    if (s.lasers && r.hitCd <= 0 && r.safe <= 0)
      for (const ls of s.lasers) {
        if (Math.abs(r.z - ls.cz) > 0.25 + R || r.x + R < ls.x0 || r.x - R > ls.x1) continue;
        const ly = laserY(ls, t);
        if (r.y > ly + 0.16 || r.y + h < ly - 0.16) continue;
        knock(r, r.vx * 0.4, -7.2, 5.2, 0.42, EV.bonk);
      }
    if (s.springs)
      s.springs.forEach((sp, spi) => {
        if (r.y > 0.85 || r.vy > 8) return;
        if (Math.hypot(r.x - sp.x, r.z - sp.cz) > sp.r + R * 0.6) return;
        r.vy = sp.vy;
        r.vz = Math.max(r.vz, sp.vzBoost);
        r.ground = false;
        r.crouch = false;
        r.boost = Math.max(r.boost, 0.9);
        r.ev |= EV.spring;
        w.springPop.set(springKey(i, spi), t);
      });
    if (s.bumpers)
      s.bumpers.forEach((bm, bi) => {
        if (r.y > 1.45) return;
        const dx = r.x - bm.x,
          dz = r.z - bm.cz;
        const d = Math.hypot(dx, dz);
        const minD = bm.r + R;
        if (d >= minD || d < 0.0001) return;
        const nx = dx / d,
          nz = dz / d;
        r.x = bm.x + nx * (minD + 0.03);
        r.z = bm.cz + nz * (minD + 0.03);
        if (r.safe > 0) return;
        const force = bm.kind === "super" ? 13.5 : 10.5;
        r.vx = nx * force;
        r.vz = nz * force * 0.75 + 1.5;
        r.vy = Math.max(r.vy, bm.kind === "super" ? 7.2 : 5.4);
        r.ground = false;
        r.stun = Math.max(r.stun, 0.22);
        r.ev |= EV.boing;
        w.bumperPop.set(bumperKey(i, bi), t);
      });
    if (s.stoppers)
      for (const st of s.stoppers) {
        const { y: sy, rising } = stopperState(st, t);
        if (sy <= 0.14) continue;
        if (r.x + R < st.x0 || r.x - R > st.x1 || Math.abs(r.z - st.cz) > 0.34 + R) continue;
        if (r.y >= sy - 0.18) {
          if (r.vy <= 0 && r.y <= sy + 0.12) {
            r.y = sy;
            r.vy = 0;
            r.ground = true;
            onStopper = true;
          }
          continue;
        }
        if (rising && r.y < sy && r.hitCd <= 0 && r.safe <= 0) {
          knock(r, (r.x - (st.x0 + st.x1) / 2) * 1.4, -5.5, 7.6, 0.42, EV.bonk);
          continue;
        }
        const dz = r.z - st.cz;
        const dLeft = r.x - (st.x0 - R),
          dRight = st.x1 + R - r.x;
        const dFront = st.cz - (0.34 + R) - r.z;
        if (dz < 0 && Math.abs(dFront) <= Math.min(dLeft, dRight) + 0.2) {
          r.z = st.cz - 0.34 - R - 0.01;
          if (r.hitCd <= 0 && r.safe <= 0) knock(r, r.vx * 0.4, -6.2, 4.2, 0.32, EV.bonk);
        } else if (dLeft < dRight) {
          r.x = st.x0 - R - 0.01;
          r.vx = Math.min(0, r.vx);
        } else {
          r.x = st.x1 + R + 0.01;
          r.vx = Math.max(0, r.vx);
        }
      }
    if (s.rollers && r.hitCd <= 0 && r.safe <= 0)
      for (const rr of s.rollers) {
        const pos = rollerPos(rr, t);
        if (!pos.active) continue;
        const dx = r.x - pos.x,
          dz = r.z - pos.z;
        const d = Math.hypot(dx, dz);
        const rad = rr.r * pos.scale;
        if (d >= rad + R || r.y > rad * 1.85 || r.y + h < 0.05) continue;
        const nx = d > 0.001 ? dx / d : 0,
          nz = d > 0.001 ? dz / d : -1;
        const mag = rr.dir === "x" ? 12.5 : 11.5;
        knock(r, nx * mag + pos.vx * 0.35, nz * mag * 0.7 - 3, 6.2, 0.55, EV.bonk);
      }
    if (s.doors)
      s.doors.forEach((row, ri) => {
        if (Math.abs(r.z - row.cz) > 0.25 + R || r.y > 2.3) return;
        const di = Math.max(0, Math.min(DOORS - 1, Math.floor((r.x + HALF) / DOOR_W)));
        const key = doorKey(i, ri, di);
        if (w.broken.has(key)) return;
        if (row.real[di]) {
          w.broken.add(key);
          r.vz *= 0.65;
          r.ev |= EV.door;
        } else if (r.z < row.cz) {
          r.z = row.cz - 0.25 - R - 0.01;
          r.vz = -5.5;
          r.stun = Math.max(r.stun, 0.35);
          r.fake = key;
          r.ev |= EV.bonk;
        }
      });
  }
  return onStopper;
}

/** One fixed step for a runner this device controls. */
export function stepRunner(r: Runner, input: Input, w: World, t: number, dt: number, speedMul = 1) {
  const c = w.course;
  r.hitCd = Math.max(0, r.hitCd - dt);
  r.safe = Math.max(0, r.safe - dt);
  r.boost = Math.max(0, r.boost - dt);
  r.slime = Math.max(0, r.slime - dt);
  if (r.fin !== null) {
    r.vz += (0 - r.vz) * Math.min(1, dt * 1.5);
    r.vx *= 0.9;
    r.x += r.vx * dt;
    r.z = Math.min(c.length - 2, r.z + r.vz * dt);
    r.y = 0;
    r.ground = true;
    r.crouch = false;
    return;
  }
  if (r.fall > 0) {
    r.fall -= dt;
    r.vy -= G * dt;
    r.y = Math.max(-18, r.y + r.vy * dt);
    if (r.fall <= 0) {
      r.x = r.spawnX;
      r.z = c.checkpoints[r.cp] + 0.5;
      r.y = 0;
      r.vx = r.vy = 0;
      r.vz = 2;
      r.ground = true;
      r.stun = 0;
      r.boost = 0;
      r.slime = 0;
      r.ice = false;
      r.safe = 1.2;
    }
    return;
  }
  r.stun = Math.max(0, r.stun - dt);
  r.crouch = input.crouch && r.ground;
  const control = r.stun > 0 ? 0.16 : 1;

  const curFloor = r.ground ? floorAt(w, r.x, r.z, t) : null;
  const zone = curFloor?.zone;
  if (zone === "boost") {
    if (r.boost <= 0.1) r.ev |= EV.boost;
    r.boost = 0.65;
    r.slime = 0;
  } else if (zone === "slime") {
    if (r.slime <= 0.05) r.ev |= EV.slime;
    r.slime = 0.22;
    r.boost = 0;
  }
  r.ice = zone === "ice" && r.ground;

  let zoneFwd = 0,
    zoneSide = 0;
  if (zone === "convL") zoneSide = -3.7;
  else if (zone === "convR") zoneSide = 3.7;
  else if (zone === "convFwd") zoneFwd = 3.6;
  else if (zone === "convBack") zoneFwd = -3.5;

  const boostMul = r.boost > 0 ? 1.58 : 1;
  const slimeMul = r.slime > 0 ? 0.48 : 1;
  const iceMul = r.ice ? 1.14 : 1;
  const run = (r.crouch ? CROUCH_RUN : RUN) * speedMul * boostMul * slimeMul * iceMul + zoneFwd;
  const k = (r.ground ? (r.ice ? 2.8 : 6.2) : 2.2) * control;
  r.vz += (run - r.vz) * Math.min(1, dt * k);
  const steerK = (r.ground ? (r.ice ? 2.5 : 10.5) : 4.2) * control;
  r.vx += (input.steer * STEER * (r.slime > 0 ? 0.72 : 1) - r.vx) * Math.min(1, dt * steerK);
  if (curFloor && curFloor.slideVx !== 0) r.vx += curFloor.slideVx * dt;

  if (input.jump) r.jumpBuf = 0.13;
  else r.jumpBuf = Math.max(0, r.jumpBuf - dt);
  r.coyote = r.ground ? 0.11 : Math.max(0, r.coyote - dt);
  if (r.jumpBuf > 0 && r.coyote > 0 && r.stun <= 0) {
    r.vy = JUMP * (r.slime > 0 ? 0.72 : 1);
    r.ground = false;
    r.coyote = 0;
    r.jumpBuf = 0;
    r.crouch = false;
    r.ev |= EV.jump;
  }

  const wasAbove = r.y >= (curFloor ? curFloor.y - 0.18 : -0.18);
  const px = r.x,
    pz = r.z;
  const ducking = r.crouch && r.ground;
  r.vy -= G * dt;
  r.x += (r.vx + zoneSide) * dt;
  r.z += r.vz * dt;
  r.y += r.vy * dt;
  if (ducking && !floorAt(w, r.x, r.z, t).ok) {
    r.x = px;
    r.z = pz;
    r.vx = 0;
    r.vz = 0;
    r.y = curFloor?.y ?? 0;
    r.vy = 0;
  }

  const onStopper = collide(r, w, t);

  const f = floorAt(w, r.x, r.z, t);
  if (f.ok && r.y <= f.y + 0.08 && wasAbove && r.vy <= 2) {
    if (!r.ground && r.vy < -4) r.ev |= EV.land;
    r.y = f.y;
    r.vy = 0;
    r.ground = true;
    r.x += f.carryX * dt;
    r.z += f.carryZ * dt;
    if (f.tile !== undefined && !w.tiles.has(f.tile)) w.tiles.set(f.tile, t);
  } else if (!onStopper && (!f.ok || r.y > f.y + 0.12)) {
    r.ground = false;
  }

  if (r.y < -2.2) {
    r.fall = RESPAWN_S;
    r.falls++;
    r.ev |= EV.fall;
  }

  while (r.cp + 1 < c.checkpoints.length && r.z >= c.checkpoints[r.cp + 1]) {
    r.cp++;
    r.ev |= EV.cp;
  }
  if (r.z >= c.finishZ) {
    r.fin = t;
    r.ev |= EV.fin;
  }
}

export function touchTiles(w: World, r: Runner, t: number) {
  if (r.fall > 0 || r.y > 0.05) return;
  const f = floorAt(w, r.x, r.z, t);
  if (f.tile !== undefined && !w.tiles.has(f.tile)) w.tiles.set(f.tile, t);
}

export function bump(r: Runner, others: Runner[]) {
  if (r.fall > 0 || r.safe > 0 || r.fin !== null) return;
  for (const o of others) {
    if (o === r || o.fall > 0 || o.fin !== null) continue;
    if (Math.abs(o.y - r.y) > 1.3) continue;
    const dx = r.x - o.x,
      dz = r.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d >= 2 * R || d < 0.0001) continue;
    const nx = dx / d,
      nz = dz / d;
    const push = 2 * R - d;
    r.x += nx * push * 0.6;
    r.z += nz * push * 0.6;
    const rel = (o.vx - r.vx) * -nx + (o.vz - r.vz) * -nz;
    const s = 2.2 + Math.max(0, rel) * 0.9;
    r.vx += nx * s;
    r.vz += nz * s * 0.5;
    r.ev |= EV.bump;
  }
}

export const progress = (c: Course, r: Runner) => (r.fin !== null ? 1 : Math.max(0, Math.min(1, (r.fall > 0 ? c.checkpoints[r.cp] : r.z) / c.finishZ)));

/* ---------------- Senevi: the bots ---------------- */
export type Bot = { skill: number; speed: number; think: number; aimX: number; lane: number; doorFake: Set<number>; sloppy: number; rnd: () => number; last: Input };
export function newBot(skill: number, seed: number): Bot {
  const rnd = mulberry32(seed);
  return { skill, speed: 0.9 + skill * 0.1, think: 0, aimX: 0, lane: (rnd() * 2 - 1) * 1.5, doorFake: new Set(), sloppy: 0, rnd, last: { ...NO_INPUT } };
}

/** 0 safe · 1 low (jump) · 2 high (duck) · 3 avoid · 4 no floor · -1 boost/spring (prefer!) */
function danger(w: World, bot: Bot, x: number, z: number, t: number): number {
  const c = w.course;
  if (Math.abs(x) > HALF - 0.2) return 4;
  const i = sectionAt(c, z);
  const s = c.sections[i];
  if (s.springs)
    for (const sp of s.springs) {
      if (Math.hypot(x - sp.x, z - sp.cz) <= sp.r + 0.3) return -1;
    }
  const fl = floorAt(w, x, z, t);
  if (!fl.ok) return 4;
  if (s.bars)
    for (const b of s.bars) {
      const dz = z - b.cz;
      if (Math.hypot(x, dz) < 0.45 + R + 0.1) return 3;
      const th = barAngle(b, t);
      const proj = Math.max(-b.len, Math.min(b.len, x * Math.cos(th) + dz * Math.sin(th)));
      if (Math.hypot(x - proj * Math.cos(th), dz - proj * Math.sin(th)) < R + 0.45) return b.y < 1 ? 1 : 2;
    }
  if (s.hammers)
    for (const h of s.hammers) {
      const hx = hammerX(h, t);
      if (Math.abs(x - hx) < 0.75 + R + 0.3 && Math.abs(z - h.cz) < 0.55 + R + 0.3 && hammerY(hx) - 0.8 < H_STAND) return 3;
    }
  if (s.pushers)
    for (const p of s.pushers) {
      if (Math.abs(z - p.cz) > 1.1 + R + 0.2) continue;
      const e = Math.max(pusherOut(p, t).e, pusherOut(p, t + 0.25).e, pusherOut(p, t + 0.45).e);
      if (p.side < 0 ? x - R < -HALF + e + 0.4 : x + R > HALF - e - 0.4) return 3;
    }
  if (s.gates)
    for (const gt of s.gates) {
      if (Math.abs(z - gt.cz) > 0.8) continue;
      const g0 = gateGap(gt, t).halfGap;
      if (Math.abs(x) + R > g0 - 0.15) return 3;
    }
  if (s.lasers)
    for (const ls of s.lasers) {
      if (Math.abs(z - ls.cz) > 0.65 || x < ls.x0 - R || x > ls.x1 + R) continue;
      const ly = laserY(ls, t);
      if (ly < 0.85) return 1;
      if (ly < H_STAND + 0.1) return 2;
    }
  if (s.bumpers)
    for (const bm of s.bumpers) {
      if (Math.hypot(x - bm.x, z - bm.cz) < bm.r + R + 0.25) return 3;
    }
  if (s.stoppers)
    for (const st of s.stoppers) {
      if (Math.abs(z - st.cz) > 0.7 || x < st.x0 - R || x > st.x1 + R) continue;
      const s0 = stopperState(st, t);
      const s1 = stopperState(st, t + 0.2);
      if (s0.y > 0.2 || s1.y > 0.2 || s0.warn) return st.kind === "hurdle" ? 1 : 3;
    }
  if (s.rollers)
    for (const rr of s.rollers) {
      const pos = rollerPos(rr, t);
      if (pos.active && Math.hypot(x - pos.x, z - pos.z) < rr.r + R + 0.55) return 3;
    }
  if (s.doors)
    for (let ri = 0; ri < s.doors.length; ri++) {
      if (Math.abs(z - s.doors[ri].cz) > 0.9) continue;
      const di = Math.max(0, Math.min(DOORS - 1, Math.floor((x + HALF) / DOOR_W)));
      if (bot.doorFake.has(doorKey(i, ri, di))) return 3;
    }
  if (fl.zone === "slime") return 5;
  if (fl.zone === "boost") return -1;
  return 0;
}

const LANES = [-3, -2, -1, 0, 1, 2, 3];

export function botInput(bot: Bot, r: Runner, w: World, t: number, dt: number): Input {
  if (r.fall > 0 || r.fin !== null) return NO_INPUT;
  if (r.fake >= 0) {
    bot.doorFake.add(r.fake);
    r.fake = -1;
  }
  bot.think -= dt;
  const vz = Math.max(3, r.vz);
  if (bot.think <= 0) {
    bot.think = 0.14 + bot.rnd() * 0.06;
    if (bot.sloppy <= 0 && bot.rnd() < (1 - bot.skill) * 0.18) bot.sloppy = 0.35 + bot.rnd() * 0.4;
    let best = r.x,
      bestCost = Infinity;
    for (const lx of LANES) {
      const cx = lx + bot.lane * 0.25;
      let cost = Math.abs(cx - r.x) * 0.12 + Math.abs(cx - bot.lane) * 0.03;
      for (let k = 1; k <= 5; k++) {
        const tau = k * 0.2;
        const px = r.x + (cx - r.x) * Math.min(1, tau / 0.45);
        const d = danger(w, bot, px, r.z + vz * tau, t + tau);
        cost += d === 3 ? 5 / k : d === 4 ? (k <= 2 ? 3.2 : 0.95) : d === 5 ? 0.65 : d === -1 ? -0.8 : d ? 0.25 : 0;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = cx;
      }
    }
    bot.aimX = best;
    bot.last.crouch = bestCost > 4.8;
  }
  if (bot.sloppy > 0) {
    bot.sloppy -= dt;
    return { steer: bot.last.steer, jump: false, crouch: false };
  }
  const steer = Math.max(-1, Math.min(1, (bot.aimX - r.x) * 1.45));
  let jump = false,
    crouch = bot.last.crouch;
  if (r.ground) {
    const dirX = r.vx / vz;
    for (let d = 0.3; d <= 3; d += 0.3) {
      if (floorAt(w, r.x + dirX * d, r.z + d, t + d / vz).ok) continue;
      const land =
        floorAt(w, r.x + r.vx * AIR_T, r.z + vz * AIR_T, t + AIR_T).ok &&
        floorAt(w, r.x + r.vx * (AIR_T + 0.1), r.z + vz * (AIR_T + 0.1), t + AIR_T + 0.1).ok;
      if (land && d <= 2.1) jump = true;
      else if (!land && d <= Math.max(0.6, vz * 0.1)) crouch = true;
      break;
    }
    if (!jump)
      for (const tau of [0.08, 0.16, 0.24, 0.32, 0.42]) {
        const d = danger(w, bot, r.x + r.vx * tau, r.z + vz * tau, t + tau);
        if (d === 1) {
          jump = true;
          break;
        }
        if (d === 2) {
          crouch = true;
          break;
        }
      }
  }
  bot.last = { steer, jump, crouch: crouch && !jump };
  return bot.last;
}
