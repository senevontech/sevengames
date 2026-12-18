/* Ridgeway terrain: a height field (one sample per metre) built from layered smooth noise, with
   the occasional ramp. The same code makes a finite level (flat start, finish flag) and the
   endless road (generated ahead of the car, harder the further you go). Coins and fuel cans are
   placed along it. Everything comes from the seed, so a level is the same every time. */
import { endlessDifficulty, WORLDS } from "./config";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** smooth 1D value noise in -1..1 */
function noise1(seed: number) {
  const cache = new Map<number, number>();
  const at = (i: number) => {
    let v = cache.get(i);
    if (v === undefined) {
      const r = rng(seed ^ Math.imul(i, 0x9e3779b1));
      r();
      v = r() * 2 - 1;
      cache.set(i, v);
    }
    return v;
  };
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return at(i) * (1 - u) + at(i + 1) * u;
  };
}

export type Coin = { x: number; y: number; value: number; taken: boolean };
export type Can = { x: number; y: number; taken: boolean };

export const START_FLAT = 28;
const END_FLAT = 45;

export class Terrain {
  readonly seed: number;
  readonly world: number;
  /** finish line x (levels); null on the endless road */
  readonly finish: number | null;
  private readonly fixedDifficulty: number | null;
  private ys: number[] = [];
  private n1: (x: number) => number;
  private n2: (x: number) => number;
  private n3: (x: number) => number;
  private r: () => number;
  /** the wanted height and the gradient at the last metre made */
  private target = 0;
  private bend = 0;
  private rampAt = 60;
  private nextCoins = 50;
  private nextCan: number;
  private canGap: number;
  coins: Coin[] = [];
  cans: Can[] = [];

  constructor(opts: { seed: number; world: number; length: number | null; difficulty: number | null; canGap: number }) {
    this.seed = opts.seed;
    this.world = opts.world;
    this.finish = opts.length;
    this.fixedDifficulty = opts.difficulty;
    this.n1 = noise1(opts.seed + 1);
    this.n2 = noise1(opts.seed + 2);
    this.n3 = noise1(opts.seed + 3);
    this.r = rng(opts.seed + 99);
    this.canGap = opts.canGap;
    this.nextCan = opts.canGap * 0.8;
    this.ensure(opts.length !== null ? opts.length + END_FLAT + 60 : 400);
  }

  private difficulty(x: number) {
    return this.fixedDifficulty ?? endlessDifficulty(x);
  }

  /** generate the ground up to x */
  ensure(x: number) {
    const W = WORLDS[this.world];
    while (this.ys.length <= x + 2) {
      const i = this.ys.length;
      const d = this.difficulty(i);
      // how much of the hills to show: none on the start flat, none after the finish
      let k = Math.min(1, Math.max(0, (i - START_FLAT) / 70));
      if (this.finish !== null) k *= Math.min(1, Math.max(0, (this.finish + 10 - i) / 30));
      const a1 = (5 + 17 * d) * W.hill;
      const a2 = (1.2 + 4.6 * d) * W.hill;
      const a3 = (0.15 + 0.7 * d) * W.rough;
      let y = k * (a1 * this.n1(i / 95) + a2 * this.n2(i / 34) + a3 * this.n3(i / 9));
      // a gentle overall climb, so it feels like going up into the hills
      y += k * i * 0.012 * (0.5 + d);
      // ramps: a run-up and a short drop (a kicker to jump from)
      if (i >= this.rampAt && i < this.rampAt + 14 && k > 0.9) {
        const t = i - this.rampAt;
        y += t < 11 ? (t / 11) * (1.6 + 2.6 * d) : (1.6 + 2.6 * d) * (1 - (t - 10) / 3.5);
      } else if (i >= this.rampAt + 14) {
        this.rampAt = i + Math.round(90 + this.r() * 160 - d * 60);
      }
      // keep it drivable: follow the wanted line, but cap the gradient, and cap how fast the
      // ground may bend (a sharp V traps a vehicle by its bumper; crests may be sharper, for jumps)
      if (i > 0) {
        const prev = this.ys[i - 1];
        const lim = (0.36 + 0.2 * Math.min(1, d)) * Math.sqrt(W.grip);
        const want = (y - prev) * 0.35 + (y - this.target) * 0.65;
        const s = Math.max(-lim * 1.2, Math.min(lim, Math.max(this.bend - 0.3, Math.min(this.bend + 0.13, want))));
        this.target = y;
        this.bend = s;
        y = prev + s;
      } else this.target = y;
      this.ys.push(y);
    }
    this.place(x);
  }

  private place(upTo: number) {
    const L = this.finish ?? Infinity;
    // coins: runs of 6–12 hugging the ground, a bigger coin now and then
    while (this.nextCoins < Math.min(upTo - 5, L - 10)) {
      const start = this.nextCoins;
      const n = 6 + Math.floor(this.r() * 7);
      const big = this.r() < 0.22;
      const value = this.finish === null ? (start > 3000 ? 10 : 5) : 5;
      for (let j = 0; j < n; j++) {
        const x = start + j * 1.8;
        if (x > L - 8) break;
        this.coins.push({ x, y: this.h(x) + 1.3, value: big && j === Math.floor(n / 2) ? value * 5 : value, taken: false });
      }
      this.nextCoins = start + n * 1.8 + 35 + this.r() * 70;
    }
    // fuel cans at steady gaps (a little further apart on the endless road as you go)
    while (this.nextCan < Math.min(upTo - 5, L - 30)) {
      const x = this.nextCan;
      this.cans.push({ x, y: this.h(x) + 1.1, taken: false });
      const grow = this.finish === null ? Math.min(220, x / 25) : 0;
      this.nextCan = x + this.canGap + grow + (this.r() - 0.5) * 60;
    }
  }

  /** ground height at x */
  h(x: number) {
    if (x <= 0) return this.ys[0] ?? 0;
    const i = Math.floor(x);
    if (i + 1 >= this.ys.length) this.ensure(i + 50);
    const f = x - i;
    return this.ys[i] * (1 - f) + this.ys[i + 1] * f;
  }

  /** ground slope dy/dx at x */
  slope(x: number) {
    return (this.h(x + 0.25) - this.h(x - 0.25)) / 0.5;
  }

  /** samples for drawing (every metre from x0 to x1) */
  samples(x0: number, x1: number, out: number[]) {
    out.length = 0;
    const a = Math.max(0, Math.floor(x0));
    const b = Math.ceil(x1);
    this.ensure(b + 2);
    for (let i = a; i <= b; i++) out.push(i, this.ys[i]);
    return out;
  }
}
