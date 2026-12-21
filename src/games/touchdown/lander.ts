/* Touchdown lander physics. A point mass with an engine along its body axis: lean to steer, the
   main engine to brake, side thrusters on some. It gets lighter as it burns fuel, so it pushes
   harder the longer you fly. Touchdown is judged on the spot: how hard, how fast across, how
   leant over, the slope under it and rocks under its feet. No DOM here. */
import type { LanderSpec } from "./config";
import { Terrain } from "./terrain";

export type V3 = { x: number; y: number; z: number };
export type State = "flying" | "down" | "crashed";
export type CrashWhy = "hard" | "sliding" | "tipped" | "slope" | "rock" | "fuel";
export type Controls = { x: number; z: number; thrust: boolean };
export type LanderEvents = { touch?: (sink: number) => void; liftoff?: () => void; crash?: (why: CrashWhy) => void };

/** rotate v about the unit axis k by angle a (Rodrigues) */
function rotate(v: V3, k: V3, a: number, out: V3) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const d = (k.x * v.x + k.y * v.y + k.z * v.z) * (1 - c);
  out.x = v.x * c + (k.y * v.z - k.z * v.y) * s + k.x * d;
  out.y = v.y * c + (k.z * v.x - k.x * v.z) * s + k.y * d;
  out.z = v.z * c + (k.x * v.y - k.y * v.x) * s + k.z * d;
  return out;
}

export class Lander {
  spec: LanderSpec;
  /** the point between the feet, at their soles */
  p: V3;
  v: V3 = { x: 0, y: 0, z: 0 };
  /** lean: angle towards +x and towards +z (rad) */
  tx = 0;
  tz = 0;
  /** engine 0..1 (it spools up and down), and the side thrusters' push */
  throttle = 0;
  side = { x: 0, z: 0 };
  fuel: number;
  state: State = "flying";
  why: CrashWhy | null = null;
  /** time resting with the engine off */
  settled = 0;
  /** speed down at the last touchdown */
  sink = 0;
  private g: number;
  private drag: number;
  private ground: V3 = { x: 0, y: 1, z: 0 };

  constructor(spec: LanderSpec, at: V3, gravity: number, drag: number, fuelShare: number) {
    this.spec = spec;
    this.p = { ...at };
    this.g = gravity;
    this.drag = drag;
    this.fuel = spec.fuel * fuelShare;
  }

  get mass() {
    return this.spec.dry + this.fuel;
  }

  /** where the engine points (unit, body up) */
  axis(out: V3 = { x: 0, y: 0, z: 0 }) {
    const x = Math.tan(this.tx);
    const z = Math.tan(this.tz);
    const l = Math.hypot(x, 1, z);
    out.x = x / l;
    out.y = 1 / l;
    out.z = z / l;
    return out;
  }

  /** a point given in the lander's own frame (y up from the feet), in the world */
  toWorld(l: V3, out: V3) {
    const u = this.axis();
    const k = { x: u.z, y: 0, z: -u.x };
    const s = Math.hypot(k.x, k.z);
    if (s < 1e-6) {
      out.x = l.x;
      out.y = l.y;
      out.z = l.z;
    } else {
      k.x /= s;
      k.z /= s;
      rotate(l, k, Math.acos(Math.min(1, u.y)), out);
    }
    out.x += this.p.x;
    out.y += this.p.y;
    out.z += this.p.z;
    return out;
  }

  /** feet in the world */
  feet(out: V3[]) {
    const S = this.spec;
    for (let i = 0; i < S.feet; i++) {
      const a = (i / S.feet) * Math.PI * 2 + Math.PI / 4;
      this.toWorld({ x: Math.cos(a) * S.footR, y: 0, z: Math.sin(a) * S.footR }, out[i] ?? (out[i] = { x: 0, y: 0, z: 0 }));
    }
    out.length = S.feet;
    return out;
  }

  /** how far the soles are above the ground under the middle */
  altitude(T: Terrain) {
    return this.p.y - T.h(this.p.x, this.p.z);
  }

  /** the lean from the ground's normal right now */
  get lean() {
    const u = this.axis();
    return Math.acos(Math.min(1, u.y));
  }

  private crash(why: CrashWhy, ev: LanderEvents) {
    if (this.state === "crashed") return;
    this.state = "crashed";
    this.why = why;
    this.throttle = 0;
    ev.crash?.(why);
  }

  private feetBuf: V3[] = [];

  step(dt: number, c: Controls, T: Terrain, push: V3, ev: LanderEvents) {
    if (this.state === "crashed") return;
    const S = this.spec;
    const hasFuel = this.fuel > 0;
    // the engine spools: a tap is a short soft push, not a kick
    const want = c.thrust && hasFuel ? 1 : 0;
    const rate = want > this.throttle ? 7 : 9;
    this.throttle += Math.max(-rate * dt, Math.min(rate * dt, want - this.throttle));

    if (this.state === "down") {
      // resting: sits along the ground; lifts off when the engine beats gravity
      this.v.x = this.v.y = this.v.z = 0;
      this.settled = this.throttle < 0.05 ? this.settled + dt : 0;
      const up = (this.throttle * S.thrust) / this.mass;
      if (up * Math.cos(this.lean) > this.g * 1.05) {
        this.state = "flying";
        this.settled = 0;
        this.p.y += 0.05;
        ev.liftoff?.();
      } else {
        this.fuel = Math.max(0, this.fuel - S.burn * this.throttle * dt);
        return;
      }
    }

    // lean towards what the stick asks for, no faster than the lander turns
    const mx = Math.hypot(c.x, c.z);
    const k = mx > 1 ? 1 / mx : 1;
    const wx = c.x * k * S.maxTilt;
    const wz = c.z * k * S.maxTilt;
    const dx = wx - this.tx;
    const dz = wz - this.tz;
    const dl = Math.hypot(dx, dz);
    const turn = S.tiltRate * dt;
    if (dl <= turn) {
      this.tx = wx;
      this.tz = wz;
    } else {
      this.tx += (dx / dl) * turn;
      this.tz += (dz / dl) * turn;
    }

    const u = this.axis();
    const a = (this.throttle * S.thrust) / this.mass;
    let ax = u.x * a + push.x;
    let ay = u.y * a - this.g + push.y;
    let az = u.z * a + push.z;
    // side thrusters: straight across, from the same tank
    this.side.x = this.side.z = 0;
    if (S.rcs > 0 && hasFuel && mx > 0.05) {
      this.side.x = c.x * k * S.rcs;
      this.side.z = c.z * k * S.rcs;
      ax += this.side.x;
      az += this.side.z;
      this.fuel -= S.burn * 0.06 * Math.min(1, mx) * dt;
    }
    // air (Mars): the lander is carried towards the wind's speed
    if (this.drag > 0) {
      ax += (this.windX - this.v.x) * this.drag;
      az += (this.windZ - this.v.z) * this.drag;
      ay += -this.v.y * this.drag * 0.4;
    }
    this.v.x += ax * dt;
    this.v.y += ay * dt;
    this.v.z += az * dt;
    this.p.x += this.v.x * dt;
    this.p.y += this.v.y * dt;
    this.p.z += this.v.z * dt;
    this.fuel = Math.max(0, this.fuel - S.burn * this.throttle * dt);

    // the feet against the ground
    const feet = this.feet(this.feetBuf);
    let low = Infinity;
    for (const f of feet) low = Math.min(low, f.y - T.h(f.x, f.z));
    const near = this.p.y - T.h(this.p.x, this.p.z);
    if (near < 6) this.rocks(T, feet, ev);
    if (this.state !== "flying" || low > 0) return;
    this.touch(T, ev);
  }

  /** wind (set by the run each step) */
  windX = 0;
  windZ = 0;

  private rocks(T: Terrain, feet: V3[], ev: LanderEvents) {
    const S = this.spec;
    const R = S.footR + 2;
    T.rocks(this.p.x - R, this.p.z - R, this.p.x + R, this.p.z + R, (r) => {
      if (this.state === "crashed" || r.top < 0.28) return;
      const top = T.h(r.x, r.z) + r.top;
      if (this.p.y > top) return;
      let hit = Math.hypot(r.x - this.p.x, r.z - this.p.z) < S.bodyR + r.r * 0.6 && r.top > S.clearance;
      for (const f of feet) if (Math.hypot(r.x - f.x, r.z - f.z) < r.r + 0.3 && f.y < top) hit = true;
      if (hit) this.crash("rock", ev);
    });
  }

  private touch(T: Terrain, ev: LanderEvents) {
    const S = this.spec;
    const n = T.normal(this.p.x, this.p.z, this.ground);
    const sink = -this.v.y;
    const across = Math.hypot(this.v.x, this.v.z);
    const u = this.axis();
    const lean = Math.acos(Math.min(1, u.x * n.x + u.y * n.y + u.z * n.z));
    const slope = Math.acos(Math.min(1, n.y));
    this.sink = sink;
    ev.touch?.(sink);
    if (sink > S.legs) return this.crash(this.fuel > 0 ? "hard" : "fuel", ev);
    if (across > 2.4) return this.crash("sliding", ev);
    if (lean > 0.36) return this.crash("tipped", ev);
    if (slope > S.slope) return this.crash("slope", ev);
    // down: stands along the ground
    this.state = "down";
    this.settled = 0;
    this.p.y = T.h(this.p.x, this.p.z);
    this.tx = Math.atan2(n.x, n.y);
    this.tz = Math.atan2(n.z, n.y);
    this.v.x = this.v.y = this.v.z = 0;
  }
}
