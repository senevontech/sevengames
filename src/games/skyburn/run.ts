/* One Skyburn flight: the pad, the launch gauge, the timed burns, staging, heat, steering, and the
   things on the track (fuel cells, coins, hazards). Physics in fixed steps; no drawing and no React.
   The flight ends at the top of the climb (no fuel left and falling) or when the rocket is lost. */
import {
  AHEAD, CELL_BURNS, COOL, GAUGE_BAND, GAUGE_PERIOD, GOOD, HAZARDS, LAUNCH_KICK, MIN_GAP, OVERDRIVE, OVERDRIVE_AT, PERFECT, PULSE, Q_SAFE, Q_SCALE,
  QUALITY, RADIUS, STEP_HZ, TRACK, ZONES, air, cellGap, gravity, planet, scrollSpeed, warpMax, zoneAt,
  type Quality, type RocketSpec, type ThingKind,
} from "./config";

export type Phase = "pad" | "flying" | "ended";
export type EndReason = "apogee" | "destroyed";
export type RunEvent = "launch" | "burn" | "stage" | "empty" | "cell" | "coin" | "hit" | "overheat" | "overdrive" | "zone" | "planet" | "apogee" | "destroyed";
export type Thing = { kind: ThingKind; x: number; y: number; vx: number; vy: number; r: number; spin: number; gone: number; seed: number };
/** a spent stage falling away */
export type Drop = { stage: number; x: number; tilt: number; t: number; spin: number };

/** a small seeded random generator */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** seconds of safety after a hit */
const SAFE = 1.2;

export class Run {
  spec: RocketSpec;
  phase: Phase = "pad";
  ended: EndReason | null = null;
  endT = 0;
  time = 0;
  /** altitude (m), speed up (m/s), the highest point so far */
  h = 0;
  v = 0;
  top = 0;
  /** across the track (units), lean (rad), the stick (-1..1) */
  x = 0;
  tilt = 0;
  stick = 0;
  /** the stage burning now, and the propellant left in each */
  stage = 0;
  fuel: number[];
  drops: Drop[] = [];
  /** the burn in progress: seconds left, thrust multiplier */
  burnLeft = 0;
  burnMult = 0;
  /** the ring: seconds since it started closing */
  ring = 0;
  last: Quality | null = null;
  lastAt = -9;
  streak = 0;
  best = 0;
  overdrive = false;
  counts = { perfect: 0, good: 0, miss: 0 };
  /** the launch gauge (0..1), and how good the launch was */
  gauge = 0;
  launch = 0;
  heat = 0;
  /** seconds the engine stays shut down after overheating */
  cut = 0;
  /** seconds as the player lives them (time below hurries while coasting) */
  clock = 0;
  /** a moment after a hit when nothing else can, on that clock */
  safeUntil = 0;
  hitAt = -9;
  /** what hit the rocket */
  hitBy: ThingKind[] = [];
  /** time runs this much faster while coasting with dry tanks (the track does not) */
  warp = 1;
  hull: number;
  hits = 0;
  coins = 0;
  zone = 0;
  /** worlds reached so far, seconds since the last one, and the coins they gave */
  worlds = 0;
  worldAt = -99;
  worldCoins = 0;
  /** the track: how far it has rolled (units), and what is on it */
  rolled = 0;
  things: Thing[] = [];
  onEvent: (e: RunEvent, v?: number) => void;
  private acc = 0;
  private rand: () => number;
  private nextCell = 3;
  private nextCoin = 1.5;
  private nextHazard = 2;
  private lastTap = -9;

  constructor(spec: RocketSpec, seed: number, onEvent: (e: RunEvent, v?: number) => void = () => {}) {
    this.spec = spec;
    this.fuel = spec.stages.map((s) => s.fuel);
    this.hull = spec.hull;
    this.rand = rng(seed);
    this.onEvent = onEvent;
  }

  get mass() {
    let m = this.spec.payload;
    for (let i = this.stage; i < this.spec.stages.length; i++) m += this.spec.stages[i].dry + this.fuel[i];
    return m;
  }
  /** the current stage is dry and another waits above it */
  get needsStaging() {
    return this.fuel[this.stage] <= 0 && this.stage + 1 < this.spec.stages.length;
  }
  get fuelLeft() {
    let f = 0;
    for (let i = this.stage; i < this.fuel.length; i++) f += this.fuel[i];
    return f;
  }
  /** 0..1: how full the stage burning now is */
  get stageFill() {
    return this.fuel[this.stage] / this.spec.stages[this.stage].fuel;
  }
  /** 0..1 how far the ring has closed (1 = closed: tap now) */
  get ringAt() {
    return Math.min(1, this.ring / this.spec.cycle);
  }
  /** dynamic pressure on the hull (Pa) */
  get q() {
    return 0.5 * air(this.h) * this.v * this.v;
  }

  /** the one button: launch, burn, or drop a spent stage and light the next */
  tap() {
    if (this.ended) return;
    if (this.phase === "pad") {
      const [a, b] = GAUGE_BAND;
      const g = this.gauge;
      this.launch = g >= a && g <= b ? 1 : Math.max(0.25, 1 - Math.min(Math.abs(g - a), Math.abs(g - b)) * 2.5);
      this.phase = "flying";
      this.v = LAUNCH_KICK * this.launch;
      this.ring = this.spec.cycle; // the first burn comes at once
      this.lastTap = this.time;
      this.burn("perfect");
      this.onEvent("launch", this.launch);
      return;
    }
    if (this.time - this.lastTap < MIN_GAP) return;
    this.lastTap = this.time;
    if (this.cut > 0) {
      this.onEvent("empty");
      return;
    }
    const err = Math.abs(this.ring - this.spec.cycle);
    const q: Quality = err <= PERFECT ? "perfect" : err <= GOOD ? "good" : "miss";
    if (this.fuel[this.stage] <= 0) {
      if (this.stage + 1 >= this.spec.stages.length) {
        this.onEvent("empty");
        return;
      }
      this.drops.push({ stage: this.stage, x: this.x, tilt: this.tilt, t: 0, spin: (this.rand() - 0.5) * 1.4 });
      this.stage++;
      this.onEvent("stage", this.stage);
    }
    this.score(q);
    this.burn(q);
  }

  private score(q: Quality) {
    this.last = q;
    this.lastAt = this.time;
    this.counts[q]++;
    if (q === "perfect") {
      this.streak++;
      this.best = Math.max(this.best, this.streak);
      if (this.streak === OVERDRIVE_AT) {
        this.overdrive = true;
        this.onEvent("overdrive");
      }
    } else {
      this.streak = 0;
      this.overdrive = false;
    }
  }

  private burn(q: Quality) {
    const S = this.spec.stages[this.stage];
    const use = Math.min(this.fuel[this.stage], S.perBurn);
    if (use <= 0) return;
    this.fuel[this.stage] -= use;
    this.burnLeft = PULSE;
    this.burnMult = QUALITY[q] * (this.overdrive ? OVERDRIVE : 1) * (use / S.perBurn);
    this.ring = 0;
    this.onEvent("burn", ["perfect", "good", "miss"].indexOf(q));
  }

  update(dt: number) {
    if (this.ended) this.endT += dt;
    // coasting up with nothing left to burn: hurry to the top
    const coast = this.phase === "flying" && this.fuelLeft <= 0 && this.burnLeft <= 0 && this.v > 0;
    this.warp = coast ? Math.min(warpMax(this.h), this.warp + dt * 2.5) : Math.max(1, this.warp - dt * 20);
    this.acc = Math.min(this.acc + dt * this.warp, 0.1 * this.warp);
    const h = 1 / STEP_HZ;
    while (this.acc >= h) {
      this.acc -= h;
      this.step(h);
    }
  }

  private step(dt: number) {
    this.time += dt;
    this.clock += dt / this.warp;
    const S = this.spec;
    if (this.phase === "pad") {
      // the gauge swings up and down
      const p = (this.time % GAUGE_PERIOD) / GAUGE_PERIOD;
      this.gauge = p < 0.5 ? p * 2 : 2 - p * 2;
      return;
    }
    for (const d of this.drops) d.t += dt;
    if (this.drops.length && this.drops[0].t > 6) this.drops.shift();
    if (this.ended === "destroyed") return;

    // the ring keeps closing; left alone, it opens again and waits for the next beat
    this.ring += dt;
    if (this.ring > S.cycle + GOOD) this.ring -= S.cycle + GOOD;

    // lean and drift across the track
    const want = this.ended ? 0 : this.stick * S.lean;
    this.tilt += Math.max(-S.turn * dt, Math.min(S.turn * dt, want - this.tilt));
    this.x += Math.sin(this.tilt) * 1.5 * dt * Math.min(1, 0.3 + Math.max(0, this.v) / 300);
    if (Math.abs(this.x) > TRACK) {
      this.x = Math.sign(this.x) * TRACK;
      this.tilt *= 0.5;
    }

    // forces
    const m = this.mass;
    let a = -gravity(this.h);
    if (this.burnLeft > 0) {
      const f = S.stages[this.stage].thrust * this.burnMult;
      a += (f * Math.cos(this.tilt)) / m;
      this.burnLeft -= dt;
    }
    const rho = air(this.h);
    if (rho > 0) a -= (0.5 * rho * this.v * Math.abs(this.v) * S.cda) / m;
    this.v += a * dt;
    this.h += this.v * dt;
    if (this.h > this.top) this.top = this.h;

    // heat: thick air at speed
    const over = this.q - Q_SAFE * S.heat;
    if (over > 0) this.heat += (over / Q_SCALE) * dt;
    else this.heat = Math.max(0, this.heat - COOL * dt);
    if (this.heat >= 1 && !this.ended) {
      // too hot: the engine shuts itself down for a moment, and the streak is gone
      this.heat = 0.35;
      this.cut = 1.6;
      this.burnLeft = 0;
      this.streak = 0;
      this.overdrive = false;
      this.onEvent("overheat");
    }
    if (this.cut > 0) this.cut -= dt;

    const z = zoneAt(this.h);
    if (z !== this.zone) {
      if (z > this.zone) this.onEvent("zone", z);
      this.zone = z;
    }

    this.track(dt / this.warp);
    if (!this.ended && this.h >= planet(this.worlds).at) this.swingBy();

    if (this.ended) return;
    if (this.h <= 0 && this.v < 0) {
      this.h = 0;
      this.end("destroyed");
    } else if (this.v < 0 && this.fuelLeft <= 0 && this.burnLeft <= 0) this.end("apogee");
  }

  /** move the track along, add what comes next, and see what the rocket touches */
  private track(dt: number) {
    const r = this.rand;
    const s = this.v > 0 ? scrollSpeed(this.v) : 0;
    this.rolled += s * dt;
    for (const t of this.things) {
      t.y += (t.vy - s) * dt;
      t.x += t.vx * dt;
      t.spin += dt;
      if (t.gone) t.gone += dt;
    }
    this.things = this.things.filter((t) => t.y > -1.5 && Math.abs(t.x) < TRACK + 0.6 && t.gone < 0.6);
    if (this.h < 200 || this.ended) return;
    const D = this.rolled;
    const add = (kind: ThingKind, x: number, y = AHEAD, vx = 0, vy = 0) =>
      this.things.push({ kind, x, y: y + (D - this.rolled), vx, vy, r: RADIUS[kind], spin: r() * 6, gone: 0, seed: r() });
    if (D >= this.nextCell) {
      this.nextCell = D + cellGap(this.h) * (0.75 + r() * 0.5);
      add("fuel", (r() * 2 - 1) * TRACK * 0.85);
    }
    if (D >= this.nextCoin) {
      this.nextCoin = D + 1.6 + r() * 2.2;
      // a line of coins, straight or curving, now and then a big one at the end
      const x0 = (r() * 2 - 1) * TRACK * 0.8;
      const bend = (r() - 0.5) * 0.5;
      const n = 4 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const x = Math.max(-TRACK, Math.min(TRACK, x0 + Math.sin((i / n) * Math.PI) * bend));
        add(i === n - 1 && r() < 0.35 ? "bigcoin" : "coin", x, AHEAD + i * 0.11);
      }
    }
    if (D >= this.nextHazard) {
      const Z = ZONES[this.zone];
      this.nextHazard = D + (-Math.log(1 - r() * 0.95) / Z.density) * 1.1 + 0.25;
      const kind = Z.hazards[Math.floor(r() * Z.hazards.length)];
      const side = r() < 0.5 ? -1 : 1;
      const x = (r() * 2 - 1) * TRACK;
      if (kind === "plane") add(kind, -side * (TRACK + 0.3), AHEAD - 0.4 + r() * 0.4, side * (0.14 + r() * 0.1));
      else if (kind === "bird") add(kind, x, AHEAD, (r() - 0.5) * 0.3);
      else if (kind === "meteor") add(kind, x - side * 0.3, AHEAD, side * (0.15 + r() * 0.15), -(0.3 + r() * 0.4));
      else if (kind === "balloon") add(kind, x, AHEAD, (r() - 0.5) * 0.05, 0.05);
      else if (kind === "satellite") add(kind, -side * (TRACK + 0.2), AHEAD - r() * 0.6, side * (0.08 + r() * 0.1));
      else add(kind, x, AHEAD, (r() - 0.5) * 0.15, (r() - 0.5) * 0.1);
    }
    // touching: the rocket is a line from its tail to its nose
    const half = this.spec.size * 0.45;
    const sx = Math.sin(this.tilt);
    const cy = Math.cos(this.tilt);
    const body = 0.035 * (this.spec.size / 0.3);
    for (const t of this.things) {
      if (t.gone) continue;
      const k = Math.max(-half, Math.min(half, (t.x - this.x) * sx + t.y * cy));
      const d = Math.hypot(t.x - (this.x + sx * k), t.y - cy * k);
      if (d > t.r + body) continue;
      t.gone = 0.001;
      if (t.kind === "fuel") {
        const i = this.stage;
        const S = this.spec.stages[i];
        this.fuel[i] = Math.min(S.fuel, this.fuel[i] + S.perBurn * CELL_BURNS);
        this.onEvent("cell");
      } else if (t.kind === "coin" || t.kind === "bigcoin") {
        const n = t.kind === "coin" ? 1 : 5;
        this.coins += n;
        this.onEvent("coin", n);
      } else if (HAZARDS.includes(t.kind)) {
        if (this.clock < this.safeUntil) continue;
        this.safeUntil = this.clock + SAFE;
        this.hitAt = this.clock;
        if (this.v > 0) this.v *= 0.94;
        this.hitBy.push(t.kind);
        this.onEvent("hit");
        this.damage();
      }
    }
  }

  /** reached a world: swing round it, faster, with some fuel, coins and a heart back */
  private swingBy() {
    const p = planet(this.worlds);
    this.worlds++;
    this.worldAt = this.clock;
    this.v = Math.max(0, this.v) + p.boost;
    const S = this.spec.stages[this.stage];
    this.fuel[this.stage] = Math.min(S.fuel, this.fuel[this.stage] + S.perBurn * p.burns);
    this.hull = Math.min(this.spec.hull, this.hull + 1);
    this.worldCoins += p.coins;
    this.safeUntil = Math.max(this.safeUntil, this.clock + 3);
    this.onEvent("planet", this.worlds);
  }

  private damage() {
    this.hits++;
    this.hull--;
    this.streak = 0;
    this.overdrive = false;
    if (this.hull <= 0) this.end("destroyed");
  }

  private end(why: EndReason) {
    if (this.ended) return;
    this.ended = why;
    this.phase = "ended";
    this.endT = 0;
    this.burnLeft = 0;
    this.onEvent(why);
  }
}
