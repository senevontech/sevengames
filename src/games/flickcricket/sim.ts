/* Flick Cricket's ball: bowled, struck, fielded. Pure numbers, no graphics, so the same code plays a
   match, works out what the computer does, and runs in automated checks.
   Metres. x: + is the off side of the (right-handed) batter. z: the batter's stumps are at +10.06,
   the bowler's at -10.06. y is up. Real seconds; play.ts slows the delivery down for the player. */
export const STUMPS = 10.06;
export const CREASE = 8.84;
export const ROPE = 66;
/** where bat meets ball */
export const HIT_Z = 8.35;
const G = 9.81;

export type Level = "easy" | "normal" | "hard";
export type Rand = () => number;
export function rng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (r: Rand) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* ---------------- the delivery ---------------- */
export type Bowl = {
  kind: "pace" | "spin";
  /** where it pitches */
  x: number;
  z: number;
  /** m/s */
  speed: number;
  /** swing in the air: metres at the middle of the flight, + bends it in from the off */
  swing: number;
  /** turn off the pitch, m/s sideways */
  turn: number;
};
export type P3 = { x: number; y: number; z: number };
export const RELEASE: P3 = { x: 0.41, y: 1.9, z: -8.8 };

/** the balls a bowler can choose from */
export type BallType = { id: string; name: string; note: string; speed: number; swing: number; turn: number };
export const BALLS: Record<Bowl["kind"], BallType[]> = {
  pace: [
    { id: "fast", name: "Fast", note: "Straight and quick", speed: 1.5, swing: 0, turn: 0 },
    { id: "in", name: "Inswing", note: "Bends in at the stumps", speed: -0.5, swing: 0.3, turn: -0.5 },
    { id: "out", name: "Outswing", note: "Bends away, finds the edge", speed: -0.5, swing: -0.3, turn: 0.5 },
    { id: "slow", name: "Slower", note: "Looks fast, arrives late", speed: -9, swing: 0, turn: 0.7 },
  ],
  spin: [
    { id: "off", name: "Off break", note: "Turns in at the batter", speed: 0, swing: 0.06, turn: -2.3 },
    { id: "leg", name: "Leg break", note: "Turns away", speed: -0.4, swing: -0.06, turn: 2.3 },
    { id: "arm", name: "Quicker", note: "Skids straight on", speed: 5, swing: 0, turn: 0.1 },
    { id: "loop", name: "Floater", note: "Slow and high", speed: -3.6, swing: 0, turn: 1.1 },
  ],
};

export class Delivery {
  readonly tBounce: number;
  /** when it reaches the bat, and where */
  readonly tBat: number;
  readonly bat: P3;
  readonly tStumps: number;
  readonly atStumps: P3;
  private vy: number;
  private vy2: number;
  private vx2: number;
  private vz2: number;
  constructor(readonly b: Bowl) {
    const d = b.z - RELEASE.z;
    this.tBounce = d / b.speed;
    const T = this.tBounce;
    this.vy = (0.036 - RELEASE.y + 0.5 * G * T * T) / T;
    const down = this.vy - G * T;
    this.vy2 = -down * (b.kind === "spin" ? 0.62 : 0.56);
    this.vz2 = b.speed * (b.kind === "spin" ? 0.8 : 0.88);
    // carries on along the line it had when it landed, plus the turn
    this.vx2 = (b.x - RELEASE.x) / T - (b.swing * 4) / T + b.turn;
    this.tBat = T + (HIT_Z - b.z) / this.vz2;
    this.bat = this.at(this.tBat);
    this.tStumps = T + (STUMPS - b.z) / this.vz2;
    this.atStumps = this.at(this.tStumps);
  }
  at(t: number, out: P3 = { x: 0, y: 0, z: 0 }): P3 {
    const b = this.b;
    const T = this.tBounce;
    if (t <= T) {
      const u = t / T;
      out.x = RELEASE.x + (b.x - RELEASE.x) * u + b.swing * 4 * u * (1 - u);
      out.y = RELEASE.y + this.vy * t - 0.5 * G * t * t;
      out.z = RELEASE.z + b.speed * t;
    } else {
      let s = t - T;
      out.x = b.x + this.vx2 * s;
      out.z = b.z + this.vz2 * s;
      // further bounces, for a ball let through
      let v = this.vy2;
      while (s > (2 * v) / G && v > 0.6) {
        s -= (2 * v) / G;
        v *= 0.5;
      }
      out.y = Math.max(0.036, 0.036 + v * s - 0.5 * G * s * s);
    }
    return out;
  }
  get hitsStumps() {
    return Math.abs(this.atStumps.x) < 0.148 && this.atStumps.y < 0.75;
  }
  /** too far from the batter to reach */
  get wide() {
    return this.bat.x > 0.95 || this.bat.x < -0.62;
  }
}

/* ---------------- the stroke ---------------- */
export type StrokeName = "drive" | "cover" | "flick" | "pull" | "cut" | "loft" | "defend";
export type Swing = {
  /** 0 straight back past the bowler, + to the off, radians */
  dir: number;
  /** 0 to 1 */
  power: number;
  loft: boolean;
  /** seconds the bat is late (+) or early (-) */
  err: number;
};
export type Timing = "perfect" | "good" | "early" | "late" | "miss";
export type Contact = { timing: Timing; stroke: StrokeName; edge: boolean; /** velocity off the bat */ v: P3 } | { timing: "miss"; stroke: StrokeName; edge: false; v: null };

/** how much the timing forgives, in seconds as the player sees them */
export const WINDOWS: Record<Level, { perfect: number; good: number; touch: number }> = {
  easy: { perfect: 0.06, good: 0.13, touch: 0.24 },
  normal: { perfect: 0.045, good: 0.1, touch: 0.19 },
  hard: { perfect: 0.032, good: 0.075, touch: 0.145 },
};

export function strokeFor(s: Swing, ballY: number): StrokeName {
  const a = (s.dir * 180) / Math.PI;
  if (s.power < 0.16) return "defend";
  if (Math.abs(a) > 125) return a > 0 ? "cut" : "flick";
  if (a > 62) return "cut";
  if (a > 20 && !(s.loft && a < 32)) return "cover";
  if (a < -50 && ballY > 0.5) return "pull";
  if (a < -18 && !(s.loft && a > -34)) return "flick";
  return s.loft ? "loft" : "drive";
}

export function strike(d: Delivery, s: Swing, level: Level, r: Rand): Contact {
  const w = WINDOWS[level];
  const e = Math.abs(s.err);
  const stroke = strokeFor(s, d.bat.y);
  // reaching for it makes it harder; so does a yorker
  const reach = Math.max(0, Math.abs(d.bat.x - 0.12) - 0.42);
  const k = 1 - clamp(reach * 0.5, 0, 0.35) - (d.b.z > 7 ? 0.12 : 0);
  if (e > w.touch * k || d.wide) return { timing: "miss", stroke, edge: false, v: null };
  const timing: Timing = e <= w.perfect * k ? "perfect" : e <= w.good * k ? "good" : s.err < 0 ? "early" : "late";
  const off = timing === "perfect" ? 0 : (e - w.perfect * k) / (w.touch * k - w.perfect * k); // 0 clean, 1 barely
  // does the shot suit the ball? full balls go straight, short ones square
  const square = Math.min(1, Math.abs(s.dir) / 1.4);
  const short = clamp((3.2 - d.b.z) / 5, 0, 1);
  const suits = 1 - 0.16 * Math.abs(square - (0.25 + short * 0.6)) - (s.dir < -0.5 && d.bat.x > 0.45 ? 0.12 : 0) - (s.dir > 0.7 && d.bat.x < -0.05 ? 0.14 : 0);
  if (off > 0.62 && r() < (off - 0.5) * 1.1) {
    // a thin edge, behind the wicket
    const side = s.err > 0 || r() < 0.6 ? 1 : -1;
    const a = Math.PI - side * (0.1 + r() * 0.5);
    const sp = 15 + r() * 9;
    return { timing, stroke, edge: true, v: { x: Math.sin(a) * sp, y: 1 + r() * 4.5, z: -Math.cos(a) * sp } };
  }
  // early drags it to leg, late slices it to the off
  const dir = s.dir + clamp(s.err / w.good, -1.7, 1.7) * (timing === "perfect" ? 0.05 : 0.3) + gauss(r) * 0.035;
  let speed = stroke === "defend" ? 5 + 5 * s.power : (15 + 26 * s.power) * suits * (1 - off * 0.52);
  let up: number;
  if (stroke === "defend") up = 0.02;
  else if (s.loft) up = 0.56 + gauss(r) * 0.05 + (s.err < 0 ? off * 0.34 : -off * 0.16);
  else up = 0.03 + r() * 0.05 + (off > 0.3 ? off * (s.err < 0 ? 0.42 : 0.26) * r() : 0);
  if (d.b.speed > 34 && Math.abs(s.dir) > 1) speed += 2;
  const c = Math.cos(up) * speed;
  return { timing, stroke, edge: false, v: { x: Math.sin(dir) * c, y: Math.sin(up) * speed, z: -Math.cos(dir) * c } };
}

/* ---------------- the ball's journey ---------------- */
export const STEP = 1 / 50;
export type Flight = {
  /** x, y, z for every STEP */
  p: Float32Array;
  n: number;
  /** step of the first bounce */
  bounce: number;
  /** step at which it crossed the rope, or -1 */
  rope: number;
  six: boolean;
};
export function fly(from: P3, v0: P3, max = 9): Flight {
  const N = Math.round(max / STEP);
  const p = new Float32Array((N + 1) * 3);
  let { x, y, z } = from;
  let { x: vx, y: vy, z: vz } = v0;
  let bounce = -1;
  let rolling = false;
  let n = 0;
  for (let i = 0; i <= N; i++) {
    p[i * 3] = x;
    p[i * 3 + 1] = y;
    p[i * 3 + 2] = z;
    n = i;
    if (Math.hypot(x, z) >= ROPE) return { p, n: i, bounce: bounce < 0 ? i : bounce, rope: i, six: bounce < 0 };
    const h = Math.hypot(vx, vz);
    if (rolling && h < 0.4) break;
    const sp = Math.hypot(vx, vy, vz);
    const drag = 0.0068 * sp + (rolling ? 0 : 0);
    vx -= vx * drag * STEP;
    vz -= vz * drag * STEP;
    if (rolling) {
      const k = Math.max(0, 1 - (3.1 * STEP) / Math.max(h, 0.1));
      vx *= k;
      vz *= k;
    } else {
      vy -= (G + vy * drag) * STEP;
      y += vy * STEP;
    }
    x += vx * STEP;
    z += vz * STEP;
    if (y <= 0.036 && vy < 0) {
      y = 0.036;
      if (bounce < 0) bounce = i + 1;
      vy = -vy * 0.48;
      const f = clamp(1 - 0.05 * Math.abs(vy), 0.72, 0.97);
      vx *= f;
      vz *= f;
      if (vy < 0.7) {
        rolling = true;
        vy = 0;
      }
    }
  }
  return { p, n, bounce: bounce < 0 ? n : bounce, rope: -1, six: false };
}

/* ---------------- the field ---------------- */
export type Spot = { x: number; z: number; name: string };
const s = (name: string, x: number, z: number): Spot => ({ name, x, z });
/** nine fielders; the bowler and keeper make eleven */
export const FIELDS: Record<"attack" | "ring" | "spread", Spot[]> = {
  attack: [s("slip", 1.9, 20), s("point", 27, 7), s("cover", 23, -9), s("mid-off", 9, -25), s("mid-on", -10, -25), s("midwicket", -24, -8), s("square leg", -26, 9), s("fine leg", -30, 50), s("third man", 33, 49)],
  ring: [s("point", 28, 8), s("cover", 25, -10), s("mid-off", 11, -27), s("long-on", -19, -57), s("midwicket", -25, -9), s("deep square leg", -59, 14), s("fine leg", -29, 50), s("deep cover", 57, -22), s("third man", 33, 48)],
  spread: [s("point", 27, 9), s("extra cover", 22, -16), s("long-off", 20, -57), s("long-on", -20, -57), s("deep midwicket", -56, -23), s("deep square leg", -59, 14), s("midwicket", -23, -10), s("deep cover", 57, -21), s("short third", 14, 24)],
};
export type FieldKey = keyof typeof FIELDS;
/** the circle, and how many may stand outside it */
export const RING = 30;
export const MAX_DEEP = 5;
export const isDeep = (p: { x: number; z: number }) => Math.hypot(p.x, p.z) > RING;
/** what a part of the ground is called, seen from a right-handed batter */
export function placeName(x: number, z: number) {
  const r = Math.hypot(x, z - CREASE);
  const a = (Math.abs(Math.atan2(x, CREASE - z)) * 180) / Math.PI;
  const deep = isDeep({ x, z });
  if (x >= 0) {
    if (a < 24) return deep ? "long-off" : "mid-off";
    if (a < 48) return deep ? "deep extra cover" : "extra cover";
    if (a < 78) return deep ? "deep cover" : "cover";
    if (a < 108) return deep ? "deep point" : "point";
    if (a < 150) return deep ? "third man" : r < 17 ? "gully" : "backward point";
    return deep ? "third man" : r < 19 ? "slip" : "short third";
  }
  if (a < 26) return deep ? "long-on" : "mid-on";
  if (a < 72) return deep ? "deep midwicket" : "midwicket";
  if (a < 112) return deep ? "deep square leg" : "square leg";
  if (a < 142) return deep ? "deep backward square" : "backward square leg";
  return deep ? "fine leg" : "short fine leg";
}
/** put a fielder where the player drags them, inside the rules */
export function moveFielder(men: Spot[], i: number, x: number, z: number): Spot[] {
  let r = Math.hypot(x, z);
  const others = men.filter((m, k) => k !== i && isDeep(m)).length;
  const most = others >= MAX_DEEP ? RING - 0.5 : ROPE - 4;
  if (r > most) {
    x *= most / r;
    z *= most / r;
    r = most;
  }
  // not on the pitch, nor on the batter's toes
  if (Math.abs(z) < 15 && Math.abs(x) < 5) x = x < 0 ? -5 : 5;
  return men.map((m, k) => (k === i ? { x, z, name: placeName(x, z) } : m));
}
export const BOWLER_AFTER: Spot = { name: "bowler", x: 0.35, z: -7.7 };
export const keeperAt = (kind: Bowl["kind"]): Spot => ({ name: "keeper", x: 0.35, z: kind === "spin" ? 11.9 : 19 });

export type Fielding = {
  /** index in the list given; -1: nobody gets there */
  who: number;
  /** seconds after contact */
  t: number;
  at: P3;
  caught: boolean;
  dropped: boolean;
  high: boolean;
};
/** how far a fielder has run after t seconds: it takes a moment to reach full speed */
const TOP = 7.1;
const PICKUP = 0.42;
export const dash = (t: number) => (t <= 0 ? 0 : TOP * (t - PICKUP * (1 - Math.exp(-t / PICKUP))));
/** who gets to the ball first, and whether it is a catch */
export function field(f: Flight, men: Spot[], level: Level, human: boolean, r: Rand): Fielding {
  let best: Fielding = { who: -1, t: Infinity, at: { x: 0, y: 0, z: 0 }, caught: false, dropped: false, high: false };
  const end = f.rope >= 0 ? f.rope : f.n;
  for (let m = 0; m < men.length; m++) {
    const near = Math.hypot(men[m].x - f.p[0], men[m].z - f.p[2]) < 15;
    const react = near ? 0.2 : 0.34;
    for (let i = 4; i <= end; i++) {
      const t = i * STEP;
      if (t >= best.t) break;
      const y = f.p[i * 3 + 1];
      if (y > 2.35) continue;
      const x = f.p[i * 3];
      const z = f.p[i * 3 + 2];
      const d = Math.hypot(x - men[m].x, z - men[m].z);
      const reach = 0.75 + dash(t - react);
      if (d > reach) continue;
      const air = i < f.bounce;
      if (!air && y > 1.3) continue;
      // hard chances: short time, long run
      let caught = false;
      let dropped = false;
      if (air) {
        const push = d / reach;
        const p = clamp((t < 0.9 ? 0.46 : 0.97) - Math.max(0, push - 0.82) * 1.5, 0.12, 0.97) - (human ? { easy: 0.2, normal: 0.07, hard: 0 }[level] : 0.04);
        if (r() < p) caught = true;
        else if (t < 0.9) continue; // past them
        else dropped = true;
      }
      best = { who: m, t, at: { x, y, z }, caught, dropped, high: y > 1.25 };
      break;
    }
    // and if it stops short of everyone, they walk to it
    if (f.rope < 0) {
      const x = f.p[f.n * 3];
      const z = f.p[f.n * 3 + 2];
      const t = Math.max(f.n * STEP, react + PICKUP + (Math.hypot(x - men[m].x, z - men[m].z) - 0.75) / TOP);
      if (t < best.t) best = { who: m, t, at: { x, y: 0.036, z }, caught: false, dropped: false, high: false };
    }
  }
  return best;
}

/* ---------------- one ball, start to finish ---------------- */
export type HowOut = "bowled" | "caught" | "caught behind" | "run out";
export type Outcome = {
  runs: number;
  out: HowOut | null;
  wide: boolean;
  four: boolean;
  six: boolean;
  contact: Contact | null;
  flight: Flight | null;
  fielding: Fielding | null;
  /** when the ball is dead, seconds after contact (or after passing the bat) */
  tDone: number;
  /** when it is back over the stumps, after contact */
  tBack: number;
  /** when the stumps are broken, for a run-out */
  tOut?: number;
};
export const RUN_FIRST = 3.0;
export const RUN_NEXT = 2.75;

/** the eleven: nine fielders, then the bowler, then the keeper */
export const eleven = (nine: Spot[], kind: Bowl["kind"]): Spot[] => [...nine, BOWLER_AFTER, keeperAt(kind)];

export function resolve(d: Delivery, swing: Swing | null, men: Spot[], level: Level, human: boolean, r: Rand): Outcome {
  const none = { flight: null, fielding: null, four: false, six: false };
  const contact = swing ? strike(d, swing, level, r) : null;
  if (!contact || !contact.v) {
    if (d.wide) return { ...none, runs: 1, out: null, wide: true, contact, tDone: 1.5, tBack: 1 };
    return { ...none, runs: 0, out: d.hitsStumps ? "bowled" : null, wide: false, contact, tDone: d.hitsStumps ? 2.6 : 1.4, tBack: 1 };
  }
  const flight = fly({ x: d.bat.x, y: Math.max(0.1, d.bat.y), z: HIT_Z }, contact.v);
  const f = field(flight, men, level, human, r);
  const keeper = men.length - 1;
  const out: Outcome = { runs: 0, out: null, wide: false, four: false, six: false, contact, flight, fielding: f, tDone: 0, tBack: 0 };
  const rope = flight.rope >= 0 ? flight.rope * STEP : Infinity;
  if (f.caught && f.t < rope) {
    out.out = f.who === keeper || (contact.edge && men[f.who].name === "slip") ? "caught behind" : "caught";
    if (men[f.who].name === "slip") out.out = "caught";
    out.tDone = f.t + 2.4;
    return out;
  }
  if (rope < f.t) {
    out.four = !flight.six;
    out.six = flight.six;
    out.runs = flight.six ? 6 : 4;
    out.tDone = rope + (flight.six ? 2.4 : 1.7);
    return out;
  }
  // back to the nearer set of stumps
  const back = f.t + (f.dropped ? 1.5 : 0) + 0.8 + Math.min(Math.hypot(f.at.x, f.at.z - STUMPS), Math.hypot(f.at.x, f.at.z + STUMPS)) / 27;
  out.tBack = back;
  let t = RUN_FIRST;
  while (back > t && out.runs < 3 && contact.stroke !== "defend") {
    out.runs++;
    t += RUN_NEXT;
  }
  if (contact.stroke === "defend" && back > 5) out.runs = 1;
  out.tDone = Math.max(f.t + 1.3, out.runs ? RUN_FIRST + (out.runs - 1) * RUN_NEXT + 0.3 : 0);
  return out;
}

/* ---------------- one more run? ---------------- */
/** the player calls for another run `now` seconds after contact: when they would be home, and the
    chance of being run out; null when it can't be asked for */
export function another(o: Outcome, now: number): { from: number; home: number; risk: number } | null {
  if (!o.flight || o.out || o.four || o.six || o.runs >= 3 || now > o.tBack - 0.25) return null;
  const from = Math.max(now, o.runs ? RUN_FIRST + (o.runs - 1) * RUN_NEXT : 0);
  const home = from + (o.runs ? RUN_NEXT : RUN_FIRST - 0.25);
  return { from, home, risk: clamp(0.1 + (home - o.tBack) * 0.46, 0.03, 0.95) };
}
export function callRun(o: Outcome, now: number, r: Rand) {
  const a = another(o, now);
  if (!a) return null;
  if (r() < a.risk) {
    o.out = "run out";
    o.tOut = a.home - 0.12;
    o.tDone = Math.max(o.tDone, a.home + 1.5);
  } else {
    o.runs++;
    o.tDone = Math.max(o.tDone, a.home + 0.4);
  }
  return a;
}

/* ---------------- how the ball looks slowed down ---------------- */
/** a ball's flight is played this many times slower than life */
export const slowOf = (b: Bowl, level: Level) => (b.kind === "spin" ? 1.35 : 1.95) * { easy: 1.2, normal: 1, hard: 0.84 }[level];

/* ---------------- the computer bowls ---------------- */
export function cpuBowl(kind: Bowl["kind"], rating: number, level: Level, r: Rand): Bowl {
  const sharp = { easy: 1.2, normal: 0.92, hard: 0.72 }[level] * (1.35 - rating / 250);
  // a plan, then how far the ball strays from it
  const q = r();
  const plan = kind === "pace" ? (q < 0.2 ? [0.05, 7.4] : q < 0.62 ? [0.2, 4.1] : q < 0.8 ? [0.1, 5.8] : [0.05, -0.6]) : q < 0.65 ? [0.15, 5.2] : q < 0.85 ? [0.25, 6.4] : [0.0, 3.2];
  const x = plan[0] + gauss(r) * 0.15 * sharp;
  const z = clamp(plan[1] + gauss(r) * 0.6 * sharp, -2.5, 8.1);
  if (kind === "pace") return { kind, x: clamp(x, -0.5, 0.86), z, speed: 34 + r() * 6 + (rating - 75) * 0.06, swing: gauss(r) * 0.1, turn: gauss(r) * 0.5 };
  const t = (r() < 0.68 ? 1 : -1) * (0.8 + r() * 1.5);
  return { kind, x: clamp(x - t * 0.09, -0.55, 0.9), z, speed: 21.5 + r() * 4, swing: -t * 0.05, turn: t };
}

/* ---------------- the computer bats ---------------- */
export type Need = {
  /** 0 block, 1 swing at everything */
  risk: number;
  last: Bowl | null;
  /** the fielders, to look for the gaps between */
  men?: Spot[];
};
/** how far a stroke in this direction passes from the nearest fielder, in radians */
const gapAt = (dir: number, men: Spot[]) => men.reduce((g, m) => {
  const a = Math.abs(Math.atan2(m.x, CREASE - m.z) - dir) % (Math.PI * 2);
  return Math.min(g, a > Math.PI ? Math.PI * 2 - a : a);
}, 9);
export function cpuBat(d: Delivery, rating: number, level: Level, need: Need, r: Rand): Swing | null {
  const b = d.b;
  if (d.wide) return null;
  if (!d.hitsStumps && Math.abs(d.bat.x) > 0.55 && r() < 0.35 * (1 - need.risk)) return null; // left alone
  // how hard the ball is to time
  let hard = 0.85;
  if (b.z > 6.7 && b.z < 8.4) hard += 0.65 * (Math.abs(b.x) < 0.4 ? 1 : 0.6); // yorker
  else if (b.z > 2.6 && b.z < 5.4) hard += 0.24; // good length
  else if (b.z > 8.4) hard -= 0.25; // full toss, nearly
  else if (b.z < 0) hard += b.speed > 36 ? 0.2 : -0.12;
  hard += Math.abs(b.swing) * 1.5 + (b.kind === "spin" ? Math.abs(b.turn) * 0.13 : Math.abs(b.turn) * 0.1);
  if (Math.abs(b.x) > 0.5) hard -= 0.1;
  if (need.last) {
    const same = Math.hypot(need.last.x - b.x, (need.last.z - b.z) / 3) < 0.35 && Math.abs(need.last.speed - b.speed) < 2;
    if (same) hard -= 0.24;
    hard += Math.min(0.35, Math.abs(need.last.speed - b.speed) * 0.035);
  }
  const loft = r() < 0.1 + need.risk * 0.42;
  const power = clamp(0.42 + need.risk * 0.35 + gauss(r) * 0.16, 0.1, 1);
  const base = { easy: 0.082, normal: 0.05, hard: 0.0335 }[level] * (1.55 - rating / 160);
  const err = gauss(r) * base * hard * (0.72 + 0.4 * power + (loft ? 0.14 : 0));
  const short = b.z < 2.2;
  let dir = short ? (r() < (b.x > 0.3 ? 0.25 : 0.72) ? -1.25 : 1.3) : r() < 0.5 + b.x * 0.7 ? 0.65 : -0.5;
  if (!short && r() < 0.34) dir = 0;
  if (need.men && r() < { easy: 0.25, normal: 0.5, hard: 0.75 }[level]) {
    const men = need.men;
    dir = [dir, dir - 0.32, dir + 0.32].sort((a, b) => gapAt(b, men) - gapAt(a, men))[0];
  }
  return { dir: dir + gauss(r) * 0.32, power: need.risk < 0.25 && r() < 0.35 ? 0.1 : loft ? Math.max(0.68, power) : Math.min(0.72, power), loft, err };
}
