/* Touchdown ground: the rendered height map (smooth, repeating), fine bumps on top, the landing
   zone flattened, and rocks put down by a hash of their cell so the same ones are always in the
   same places. Shared by the physics and the drawing: what you see is what you hit.
   No DOM here, so the simulator can run it. */
import { REGION } from "./config";

export type Rock = { x: number; z: number; r: number; top: number; kind: number; turn: number };

/** a hash of two integers and a salt to 0..1 */
function hash(i: number, j: number, s: number) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** smooth value noise, about unit range */
function vnoise(x: number, z: number, s: number) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = x - i;
  const fz = z - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j, s);
  const b = hash(i + 1, j, s);
  const c = hash(i, j + 1, s);
  const d = hash(i + 1, j + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));

export type Zone = { x: number; z: number; r: number; y: number };

export class Terrain {
  readonly n: number;
  readonly step: number;
  private hm: Float32Array;
  /** landing zone, flattened */
  zone: Zone | null = null;
  /** rocks per 25 m² away from the zone */
  rockiness = 0.1;
  private salt: number;

  constructor(heights: Float32Array, n: number, salt = 1) {
    this.hm = heights;
    this.n = n;
    this.step = REGION / n;
    this.salt = salt;
  }

  private at(i: number, j: number) {
    const n = this.n;
    return this.hm[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
  }

  /** the rendered ground alone: smooth, as in the picture */
  base(x: number, z: number) {
    const gx = x / this.step - 0.5;
    const gz = z / this.step - 0.5;
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const tx = gx - i;
    const tz = gz - j;
    const row = (jj: number) => cr(this.at(i - 1, jj), this.at(i, jj), this.at(i + 1, jj), this.at(i + 2, jj), tx);
    return cr(row(j - 1), row(j), row(j + 1), row(j + 2), tz);
  }

  /** bumps smaller than the picture shows: a few centimetres to half a metre */
  micro(x: number, z: number) {
    return vnoise(x * 0.11, z * 0.11, 3) * 0.32 + vnoise(x * 0.37, z * 0.37, 5) * 0.11 + vnoise(x * 1.3, z * 1.3, 7) * 0.035;
  }

  /** how much of the zone's flattening applies here (1 inside) */
  flat(x: number, z: number) {
    const Z = this.zone;
    if (!Z) return 0;
    const d = Math.hypot(x - Z.x, z - Z.z);
    const t = Math.min(1, Math.max(0, (Z.r * 1.9 - d) / (Z.r * 0.7)));
    return t * t * (3 - 2 * t);
  }

  h(x: number, z: number) {
    const f = this.flat(x, z);
    const g = this.base(x, z) + this.micro(x, z) * (1 - f * 0.85);
    return f > 0 ? g + (this.zone!.y - g) * f * 0.92 : g;
  }

  /** ground normal (unit), from heights 0.6 m apart */
  normal(x: number, z: number, out: { x: number; y: number; z: number }) {
    const e = 0.6;
    const dx = this.h(x + e, z) - this.h(x - e, z);
    const dz = this.h(x, z + e) - this.h(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    out.x = -dx / l;
    out.y = (2 * e) / l;
    out.z = -dz / l;
    return out;
  }

  /** flatten a zone around (x, z) at the ground's mean height there */
  setZone(x: number, z: number, r: number) {
    this.zone = null;
    let s = 0;
    let c = 0;
    for (let a = 0; a < 12; a++)
      for (const q of [0, 0.5, 1]) {
        s += this.base(x + Math.cos(a * 0.52) * r * q, z + Math.sin(a * 0.52) * r * q);
        c++;
      }
    this.zone = { x, z, r, y: s / c };
  }

  /** flat enough places for a landing zone, flattest first (each has some room around it) */
  sites(steep = 0.09): { x: number; z: number; slope: number }[] {
    const out: { x: number; z: number; slope: number }[] = [];
    const R = 22;
    for (let z = 300; z < REGION - 300; z += 28)
      for (let x = 300; x < REGION - 300; x += 28) {
        const h0 = this.base(x, z);
        let worst = 0;
        let sum = 0;
        for (let a = 0; a < 8; a++) {
          for (const q of [0.5, 1]) {
            const d = this.base(x + Math.cos(a * 0.785) * R * q, z + Math.sin(a * 0.785) * R * q) - h0;
            worst = Math.max(worst, Math.abs(d) / (R * q));
            sum += d;
          }
        }
        // (a hollow's floor is no place to land: the rim hides it)
        if (worst < steep && sum / 16 < 1.2) out.push({ x, z, slope: worst });
      }
    // rough ground: take somewhat steeper places (the zone is flattened anyway)
    if (out.length < 200 && steep < 0.2) return this.sites(steep + 0.03);
    return out.sort((a, b) => a.slope - b.slope);
  }

  /** rocks per cell (5 m) here */
  density(x: number, z: number) {
    let d = this.rockiness * (0.35 + 1.3 * Math.max(0, vnoise(x * 0.012, z * 0.012, 11 + this.salt) + 0.35));
    const Z = this.zone;
    if (Z) {
      const k = Math.hypot(x - Z.x, z - Z.z) / Z.r;
      // the zone itself is clear; the ground just round it is strewn, so a miss is punished
      d = k < 1.15 ? 0 : k < 2.4 ? d * 1.8 : d;
    }
    return d;
  }

  static CELL = 5;

  /** every rock in the box, in a fixed order */
  rocks(x0: number, z0: number, x1: number, z1: number, cb: (r: Rock) => void) {
    const C = Terrain.CELL;
    const s = this.salt;
    for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++)
      for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) {
        const x = (i + hash(i, j, s + 1)) * C;
        const z = (j + hash(i, j, s + 2)) * C;
        if (hash(i, j, s) >= this.density(x, z)) continue;
        const k = hash(i, j, s + 3);
        const r = 0.18 + 1.6 * k * k * k;
        cb({ x, z, r, top: r * 0.8, kind: Math.floor(hash(i, j, s + 4) * 4), turn: hash(i, j, s + 5) * 6.283 });
      }
  }
}
