/* Swipeout: the race world. Pure logic, no rendering: the same on every device.

   - The course is built from a seed (same seed = same course for everyone in a room): a start
     pad, ~40 obstacle sections in a random order that gets harder towards the end, a checkpoint
     gate every 8 sections and the finish. Obstacles move as a function of the race clock only,
     so every device sees them in the same place.
   - Runners auto-run forward. Input: steer (-1…1), jump, crouch (crouch = duck + walk slower).
     Each device simulates its own runner(s) (and the host its Senevis); falling tiles and broken
     doors are worked out on each device from the runners it can see.
   - A fall (off the track) sends you back to the last checkpoint gate you passed.
   Units: metres and seconds. x = across the track (-HALF…HALF), y = up, z = along the course. */

export const HALF = 4; // half the track width
export const R = 0.4; // runner radius
export const H_STAND = 1.7;
export const H_CROUCH = 0.95;
const RUN = 7.6;
const CROUCH_RUN = 2.4;
const STEER = 6.2;
const G = 26;
const JUMP = 10.4;
/** time in the air for a jump on flat ground */
const AIR_T = (2 * JUMP) / 26;
const RESPAWN_S = 1.1;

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

/* ---------------- the course ---------------- */
export type Kind = "start" | "run" | "sweeper" | "headbar" | "hammers" | "gaps" | "movers" | "tiles" | "pushers" | "doors" | "checkpoint" | "finish";
export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type Bar = { cz: number; len: number; y: number; w: number; ph: number };
export type Hammer = { cz: number; amp: number; w: number; ph: number };
/** a platform sliding sideways: `size` across, `depth` along the course */
export type Mover = { cz: number; amp: number; w: number; ph: number; size: number; depth: number };
export type Tile = { x0: number; z0: number; size: number };
export type Pusher = { cz: number; side: -1 | 1; ph: number; period: number; reach: number };
export type DoorRow = { cz: number; real: boolean[] };
export type Section = {
  kind: Kind;
  z0: number;
  len: number;
  floors: Rect[];
  bars?: Bar[];
  hammers?: Hammer[];
  movers?: Mover[];
  tiles?: Tile[];
  pushers?: Pusher[];
  doors?: DoorRow[];
  walls?: boolean;
  /** checkpoint index (gate in the middle of the section) */
  cp?: number;
};
export type Course = { seed: number; sections: Section[]; checkpoints: number[]; finishZ: number; length: number };

export const DOORS = 5;
export const DOOR_W = (2 * HALF) / DOORS;
export const HAMMER_ARM = 3.9;
export const HAMMER_TOP = 4.7;

const full = (z0: number, len: number): Rect[] => [{ x0: -HALF, x1: HALF, z0, z1: z0 + len }];

function build(kind: Kind, z0: number, rnd: () => number, lvl: number): Section {
  const sgn = () => (rnd() < 0.5 ? -1 : 1);
  const ph = () => rnd() * Math.PI * 2;
  switch (kind) {
    case "sweeper": {
      const len = 20;
      return { kind, z0, len, floors: full(z0, len), bars: [{ cz: z0 + 10, len: 4.4, y: 0.42, w: sgn() * (1.35 + 0.22 * lvl), ph: ph() }] };
    }
    case "headbar": {
      const len = 20;
      const bars: Bar[] = [{ cz: z0 + 10, len: 4.4, y: 1.32, w: sgn() * (1.15 + 0.18 * lvl), ph: ph() }];
      // later on, a low bar on the same pillar too: jump one, duck the other
      if (lvl >= 2) bars.push({ cz: z0 + 10, len: 4.4, y: 0.42, w: bars[0].w, ph: bars[0].ph + Math.PI / 2 });
      return { kind, z0, len, floors: full(z0, len), bars };
    }
    case "hammers": {
      const len = 26;
      const w = 1.7 + 0.18 * lvl;
      return { kind, z0, len, floors: full(z0, len), hammers: [6, 13, 20].map((d) => ({ cz: z0 + d, amp: 3, w, ph: ph() })) };
    }
    case "gaps": {
      const floors: Rect[] = [];
      let z = z0;
      floors.push({ x0: -HALF, x1: HALF, z0: z, z1: z + 4 });
      z += 4;
      for (let k = 0; k < 4; k++) {
        const gap = Math.min(4, 2.4 + rnd() * 1.2 + lvl * 0.22);
        z += gap;
        // long enough that a full jump from the edge still lands on it (a jump carries ~6 m)
        const piece = Math.max(3 + rnd() * 2, 7 - gap);
        // later on the landings get narrower and shift sideways
        const width = lvl >= 2 ? 4.6 + rnd() * 3.4 : 2 * HALF;
        const cx = (HALF - width / 2) * (rnd() * 2 - 1);
        floors.push({ x0: cx - width / 2, x1: cx + width / 2, z0: z, z1: z + piece });
        z += piece;
      }
      floors.push({ x0: -HALF, x1: HALF, z0: z, z1: z + 4 });
      z += 4;
      return { kind, z0, len: z - z0, floors };
    }
    case "movers": {
      const floors: Rect[] = [{ x0: -HALF, x1: HALF, z0, z1: z0 + 4 }];
      const movers: Mover[] = [];
      let z = z0 + 4;
      // deeper than a jump is long minus the gap, so a jump from one edge lands on the next one
      const size = 3.4,
        depth = 5.4;
      for (let k = 0; k < 3; k++) {
        z += 1.3;
        movers.push({ cz: z + depth / 2, amp: 2.4, w: 1 + 0.18 * lvl, ph: ph(), size, depth });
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
        period: Math.max(1.7, 2.5 - 0.15 * lvl),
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
    case "checkpoint":
      return { kind, z0, len: 8, floors: full(z0, 8) };
    case "finish":
      return { kind, z0, len: 16, floors: full(z0, 16), walls: true };
    case "start":
      return { kind, z0, len: 10, floors: full(z0, 10), walls: true };
    default:
      return { kind: "run", z0, len: 10, floors: full(z0, 10) };
  }
}

const OBSTACLES: Kind[] = ["sweeper", "headbar", "hammers", "gaps", "movers", "tiles", "pushers", "doors"];
export const SECTIONS = 40;
export const CP_EVERY = 8;

export function makeCourse(seed: number): Course {
  const rnd = mulberry32(seed);
  const sections: Section[] = [];
  const checkpoints: number[] = [];
  let z = 0;
  const push = (s: Section) => {
    sections.push(s);
    z = s.z0 + s.len;
  };
  push(build("start", z, rnd, 0));
  checkpoints.push(4);
  let last: Kind | null = null;
  let bag: Kind[] = [];
  for (let i = 0; i < SECTIONS; i++) {
    if (i > 0 && i % CP_EVERY === 0) {
      const cp = build("checkpoint", z, rnd, 0);
      cp.cp = checkpoints.length;
      checkpoints.push(cp.z0 + cp.len / 2);
      push(cp);
    }
    // a shuffled bag of every obstacle, so each one comes up regularly and never twice in a row
    if (!bag.length) {
      bag = [...OBSTACLES];
      for (let k = bag.length - 1; k > 0; k--) {
        const j = Math.floor(rnd() * (k + 1));
        [bag[k], bag[j]] = [bag[j], bag[k]];
      }
      if (bag[bag.length - 1] === last) bag.unshift(bag.pop()!);
    }
    const kind = bag.pop()!;
    last = kind;
    const lvl = Math.min(4, Math.floor((i / SECTIONS) * 5));
    push(build(kind, z, rnd, lvl));
    if (rnd() < 0.18) push(build("run", z, rnd, lvl)); // a breather
  }
  const fin = build("finish", z, rnd, 0);
  push(fin);
  return { seed, sections, checkpoints, finishZ: fin.z0 + 4, length: z };
}

/* ---------------- moving things (functions of the race clock) ---------------- */
export const barAngle = (b: Bar, t: number) => b.ph + b.w * t;
export const hammerX = (h: Hammer, t: number) => h.amp * Math.sin(h.w * t + h.ph);
export const hammerVX = (h: Hammer, t: number) => h.amp * h.w * Math.cos(h.w * t + h.ph);
/** the hammer head's centre height (it swings on an arm, so it rises at the ends of the swing) */
export const hammerY = (hx: number) => HAMMER_TOP - HAMMER_ARM * Math.cos(Math.asin(Math.max(-0.99, Math.min(0.99, hx / HAMMER_ARM))));
export const moverX = (m: Mover, t: number) => m.amp * Math.sin(m.w * t + m.ph);
export const moverVX = (m: Mover, t: number) => m.amp * m.w * Math.cos(m.w * t + m.ph);
/** how far a pusher is out (0…reach) and whether it is punching out right now */
export function pusherOut(p: Pusher, t: number) {
  const q = (((t / p.period + p.ph) % 1) + 1) % 1;
  if (q < 0.12) return { e: p.reach * (q / 0.12), punching: true };
  if (q < 0.42) return { e: p.reach, punching: false };
  if (q < 0.9) return { e: p.reach * (1 - (q - 0.42) / 0.48), punching: false };
  return { e: 0, punching: false };
}
export const TILE_SHAKE = 0.55;
export const TILE_BACK = 5.5;

/* ---------------- the world: course + what each device tracks itself ---------------- */
export type World = {
  course: Course;
  /** falling tiles: key → race time it was stepped on */
  tiles: Map<number, number>;
  /** doors broken open (real doors someone ran through) */
  broken: Set<number>;
};
export const newWorld = (course: Course): World => ({ course, tiles: new Map(), broken: new Set() });
export const tileKey = (si: number, ti: number) => si * 1000 + ti;
export const doorKey = (si: number, row: number, i: number) => si * 1000 + 500 + row * 10 + i;

/** index of the section at z (sections are in order) */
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

/** Is there floor under (x, z) at time t? `carry`: sideways speed of a moving platform there. */
export function floorAt(w: World, x: number, z: number, t: number): { ok: boolean; carry: number; tile?: number } {
  const c = w.course;
  const i0 = sectionAt(c, z);
  for (let i = Math.max(0, i0 - 1); i <= Math.min(c.sections.length - 1, i0 + 1); i++) {
    const s = c.sections[i];
    for (const f of s.floors) if (inRect(f, x, z, 0.12)) return { ok: true, carry: 0 };
    if (s.movers)
      for (const m of s.movers) {
        const mx = moverX(m, t);
        if (Math.abs(x - mx) <= m.size / 2 + 0.12 && Math.abs(z - m.cz) <= m.depth / 2 + 0.12) return { ok: true, carry: moverVX(m, t) };
      }
    if (s.tiles)
      for (let k = 0; k < s.tiles.length; k++) {
        const tl = s.tiles[k];
        if (x >= tl.x0 - 0.05 && x <= tl.x0 + tl.size + 0.05 && z >= tl.z0 - 0.05 && z <= tl.z0 + tl.size + 0.05) {
          const key = tileKey(i, k);
          if (!tileSolid(w, key, t)) continue;
          return { ok: true, carry: 0, tile: key };
        }
      }
  }
  return { ok: false, carry: 0 };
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
  /** knocked: control is weak for a moment */
  stun: number;
  /** > 0 while falling / waiting to respawn */
  fall: number;
  /** last checkpoint passed (0 = the start) */
  cp: number;
  /** race time the finish line was crossed */
  fin: number | null;
  /** just respawned: obstacles and bumps can't touch you yet */
  safe: number;
  jumpBuf: number;
  coyote: number;
  hitCd: number;
  /** events since the last frame, for sounds and effects */
  ev: number;
  spawnX: number;
  falls: number;
  /** the last fake door this runner bounced off (-1: none), so Senevis remember it */
  fake: number;
};
export const EV = { jump: 1, hit: 2, fall: 4, cp: 8, fin: 16, bump: 32, land: 64, door: 128 };

export function newRunner(spawnX: number, z: number): Runner {
  return { x: spawnX, y: 0, z, vx: 0, vy: 0, vz: 0, ground: true, crouch: false, stun: 0, fall: 0, cp: 0, fin: null, safe: 0, jumpBuf: 0, coyote: 0, hitCd: 0, ev: 0, spawnX, falls: 0, fake: -1 };
}
/** where seat i lines up at the start and at checkpoints */
export const spawnX = (i: number, n: number) => (n <= 1 ? 0 : -3 + (6 * i) / (n - 1));

function knock(r: Runner, vx: number, vz: number, vy = 5, stun = 0.6) {
  r.vx = vx;
  r.vz = vz;
  r.vy = Math.max(r.vy, vy);
  r.ground = false;
  r.stun = stun;
  r.hitCd = 0.35;
  r.ev |= EV.hit;
}

/** obstacles at the runner's position: knocks and solid walls */
function collide(r: Runner, w: World, t: number) {
  const c = w.course;
  const h = r.crouch ? H_CROUCH : H_STAND;
  const i0 = sectionAt(c, r.z);
  for (let i = Math.max(0, i0 - 1); i <= Math.min(c.sections.length - 1, i0 + 1); i++) {
    const s = c.sections[i];
    if (s.walls && r.z >= s.z0 && r.z <= s.z0 + s.len) r.x = Math.max(-HALF + R, Math.min(HALF - R, r.x));
    if (s.bars)
      for (const b of s.bars) {
        const dz = r.z - b.cz;
        // the pillar is solid
        const pd = Math.hypot(r.x, dz);
        if (pd < 0.45 + R && pd > 0.001) {
          r.x = (r.x / pd) * (0.45 + R);
          r.z = b.cz + (dz / pd) * (0.45 + R);
        }
        if (r.hitCd > 0 || r.safe > 0) continue;
        if (r.y > b.y + 0.18 || r.y + h < b.y - 0.18) continue; // over or under it
        const th = barAngle(b, t);
        const cs = Math.cos(th),
          sn = Math.sin(th);
        const proj = Math.max(-b.len, Math.min(b.len, r.x * cs + dz * sn));
        const ex = r.x - proj * cs,
          ez = dz - proj * sn;
        if (Math.hypot(ex, ez) > R + 0.2) continue;
        // pushed along the bar's sweep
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
        const face = p.side < 0 ? -HALF + e : HALF - e; // the block's inner face
        const inside = p.side < 0 ? r.x - R < face : r.x + R > face;
        if (!inside) continue;
        if (punching && r.hitCd <= 0 && r.safe <= 0) knock(r, -p.side * 15, r.vz * 0.4, 4.5, 0.7);
        else r.x = p.side < 0 ? face + R : face - R; // the block is solid
      }
    if (s.doors)
      s.doors.forEach((row, ri) => {
        if (Math.abs(r.z - row.cz) > 0.25 + R || r.y > 2.3) return;
        const di = Math.max(0, Math.min(DOORS - 1, Math.floor((r.x + HALF) / DOOR_W)));
        const key = doorKey(i, ri, di);
        if (w.broken.has(key)) return;
        if (row.real[di]) {
          w.broken.add(key);
          r.vz *= 0.6;
          r.ev |= EV.door;
        } else if (r.z < row.cz) {
          r.z = row.cz - 0.25 - R - 0.01;
          r.vz = -5;
          r.stun = Math.max(r.stun, 0.35);
          r.fake = key;
          r.ev |= EV.hit;
        }
      });
  }
}

/** One fixed step for a runner this device controls. */
export function stepRunner(r: Runner, input: Input, w: World, t: number, dt: number, speedMul = 1) {
  const c = w.course;
  r.hitCd = Math.max(0, r.hitCd - dt);
  r.safe = Math.max(0, r.safe - dt);
  if (r.fin !== null) {
    // past the finish line: jog to a stop on the finish pad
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
      // back to the last checkpoint gate
      r.x = r.spawnX;
      r.z = c.checkpoints[r.cp] + 0.5;
      r.y = 0;
      r.vx = r.vy = 0;
      r.vz = 2;
      r.ground = true;
      r.stun = 0;
      r.safe = 1.2;
    }
    return;
  }
  r.stun = Math.max(0, r.stun - dt);
  r.crouch = input.crouch && r.ground;
  const control = r.stun > 0 ? 0.15 : 1;
  const run = (r.crouch ? CROUCH_RUN : RUN) * speedMul;
  const k = (r.ground ? 6 : 2.2) * control;
  r.vz += (run - r.vz) * Math.min(1, dt * k);
  r.vx += (input.steer * STEER - r.vx) * Math.min(1, dt * (r.ground ? 10 : 4) * control);

  // jumping: a short buffer before landing and a short grace after running off an edge
  if (input.jump) r.jumpBuf = 0.12;
  else r.jumpBuf = Math.max(0, r.jumpBuf - dt);
  r.coyote = r.ground ? 0.1 : Math.max(0, r.coyote - dt);
  if (r.jumpBuf > 0 && r.coyote > 0 && r.stun <= 0) {
    r.vy = JUMP;
    r.ground = false;
    r.coyote = 0;
    r.jumpBuf = 0;
    r.crouch = false;
    r.ev |= EV.jump;
  }

  const wasAbove = r.y >= -0.05;
  const px = r.x,
    pz = r.z;
  const ducking = r.crouch && r.ground;
  r.vy -= G * dt;
  r.x += r.vx * dt;
  r.z += r.vz * dt;
  r.y += r.vy * dt;
  // ducking grips the edge: you can't walk off while holding duck (wait for a platform)
  if (ducking && !floorAt(w, r.x, r.z, t).ok) {
    r.x = px;
    r.z = pz;
    r.vx = 0;
    r.vz = 0;
    r.y = 0;
    r.vy = 0;
  }

  collide(r, w, t);

  const f = floorAt(w, r.x, r.z, t);
  if (f.ok && r.y <= 0 && wasAbove) {
    if (!r.ground && r.vy < -4) r.ev |= EV.land;
    r.y = 0;
    r.vy = 0;
    r.ground = true;
    r.x += f.carry * dt;
    if (f.tile !== undefined && !w.tiles.has(f.tile)) w.tiles.set(f.tile, t);
  } else if (!f.ok || r.y > 0) {
    r.ground = false;
  }

  if (r.y < -1.5) {
    r.fall = RESPAWN_S;
    r.falls++;
    r.ev |= EV.fall;
  }

  // gates
  while (r.cp + 1 < c.checkpoints.length && r.z >= c.checkpoints[r.cp + 1]) {
    r.cp++;
    r.ev |= EV.cp;
  }
  if (r.z >= c.finishZ) {
    r.fin = t;
    r.ev |= EV.fin;
  }
}

/** Runners shown from other devices step on tiles too (so tiles fall the same everywhere). */
export function touchTiles(w: World, r: Runner, t: number) {
  if (r.fall > 0 || r.y > 0.05) return;
  const f = floorAt(w, r.x, r.z, t);
  if (f.tile !== undefined && !w.tiles.has(f.tile)) w.tiles.set(f.tile, t);
}

/** Bumping into other runners: only this device's runner moves (each device does its own). */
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
    // a shove: the faster runner hits harder
    const rel = (o.vx - r.vx) * -nx + (o.vz - r.vz) * -nz;
    const s = 2.2 + Math.max(0, rel) * 0.9;
    r.vx += nx * s;
    r.vz += nz * s * 0.5;
    r.ev |= EV.bump;
  }
}

/** how far along the course a runner is (0…1), for the progress bar and places */
export const progress = (c: Course, r: Runner) => (r.fin !== null ? 1 : Math.max(0, Math.min(1, (r.fall > 0 ? c.checkpoints[r.cp] : r.z) / c.finishZ)));

/* ---------------- Senevi: the bots ---------------- */
export type Bot = { skill: number; speed: number; think: number; aimX: number; lane: number; doorFake: Set<number>; sloppy: number; rnd: () => number; last: Input };
export function newBot(skill: number, seed: number): Bot {
  const rnd = mulberry32(seed);
  return { skill, speed: 0.9 + skill * 0.1, think: 0, aimX: 0, lane: (rnd() * 2 - 1) * 1.5, doorFake: new Set(), sloppy: 0, rnd, last: { ...NO_INPUT } };
}

/** 0 safe · 1 low (jump it) · 2 high (duck it) · 3 hits from the side (avoid) · 4 no floor */
function danger(w: World, bot: Bot, x: number, z: number, t: number): number {
  const c = w.course;
  if (Math.abs(x) > HALF - 0.2) return 4;
  const i = sectionAt(c, z);
  const s = c.sections[i];
  if (!floorAt(w, x, z, t).ok) return 4;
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
      const e = Math.max(pusherOut(p, t).e, pusherOut(p, t + 0.25).e);
      if (p.side < 0 ? x - R < -HALF + e + 0.3 : x + R > HALF - e - 0.3) return 3;
    }
  if (s.doors)
    for (let ri = 0; ri < s.doors.length; ri++) {
      if (Math.abs(z - s.doors[ri].cz) > 0.9) continue;
      const di = Math.max(0, Math.min(DOORS - 1, Math.floor((x + HALF) / DOOR_W)));
      if (bot.doorFake.has(doorKey(i, ri, di))) return 3;
    }
  return 0;
}

const LANES = [-3, -2, -1, 0, 1, 2, 3];

/** The bot's input for this step. Re-plans its line ~7 times a second. */
export function botInput(bot: Bot, r: Runner, w: World, t: number, dt: number): Input {
  if (r.fall > 0 || r.fin !== null) return NO_INPUT;
  // remember fake doors it bounced off
  if (r.fake >= 0) {
    bot.doorFake.add(r.fake);
    r.fake = -1;
  }
  bot.think -= dt;
  const vz = Math.max(3, r.vz);
  if (bot.think <= 0) {
    bot.think = 0.14 + bot.rnd() * 0.06;
    // now and then a lapse: it stops looking for a moment (weaker Senevis lapse more)
    if (bot.sloppy <= 0 && bot.rnd() < (1 - bot.skill) * 0.18) bot.sloppy = 0.35 + bot.rnd() * 0.4;
    // pick the lane with the least trouble over the next second
    let best = r.x,
      bestCost = Infinity;
    for (const lx of LANES) {
      const cx = lx + bot.lane * 0.3;
      let cost = Math.abs(cx - r.x) * 0.12 + Math.abs(cx - bot.lane) * 0.04;
      for (let k = 1; k <= 5; k++) {
        const tau = k * 0.2;
        const px = r.x + (cx - r.x) * Math.min(1, tau / 0.45);
        const d = danger(w, bot, px, r.z + vz * tau, t + tau);
        cost += d === 3 ? 5 / k : d === 4 ? (k <= 2 ? 3 : 0.9) : d ? 0.25 : 0;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = cx;
      }
    }
    bot.aimX = best;
    bot.last.crouch = bestCost > 4.5; // every line is bad: slow down and wait for a gap
  }
  if (bot.sloppy > 0) {
    bot.sloppy -= dt;
    return { steer: bot.last.steer, jump: false, crouch: false };
  }
  const steer = Math.max(-1, Math.min(1, (bot.aimX - r.x) * 1.4));
  let jump = false,
    crouch = bot.last.crouch;
  if (r.ground) {
    // gaps: jump right at the edge, if there is somewhere to land (else wait for a platform)
    const dirX = r.vx / vz;
    for (let d = 0.3; d <= 3; d += 0.3) {
      if (floorAt(w, r.x + dirX * d, r.z + d, t + d / vz).ok) continue;
      // a gap ahead: go as soon as the jump would land on something; at the edge, wait for it
      const land = floorAt(w, r.x + r.vx * AIR_T, r.z + vz * AIR_T, t + AIR_T).ok && floorAt(w, r.x + r.vx * (AIR_T + 0.1), r.z + vz * (AIR_T + 0.1), t + AIR_T + 0.1).ok;
      if (land && d <= 2.1) jump = true;
      else if (!land && d <= Math.max(0.6, vz * 0.1)) crouch = true;
      break;
    }
    // bars: jump the low ones, duck the high ones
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
