/* Ridgeway vehicle physics: a rigid chassis on two sprung wheels (ray-cast suspension), tyres
   with grip limited by the load on them, an engine that drives the wheel spin, braking and
   reversing, and tilting, in the air and on the wheels (its own two controls). The car crashes when the body hits the
   ground harder than it can take, or the driver's head touches it; a wreck loses its wheels and
   tumbles to a stop.
   Fixed small steps (STEP_HZ) keep it stable at any frame rate. y points up. */
import { GRAVITY, type VehicleSpec } from "./config";
import type { Terrain } from "./terrain";

export type Wheel = {
  ox: number;
  oy: number;
  /** wheel centre (world) */
  cx: number;
  cy: number;
  /** suspension compression (m) */
  comp: number;
  spin: number;
  angle: number;
  contact: boolean;
  driven: boolean;
  /** speed of its own, once it has come off in a crash */
  vx: number;
  vy: number;
};

/** tilt control: 1 nose up, -1 nose down, 0 none */
export type Tilt = -1 | 0 | 1;

/** metres per second straight into the ground that wrecks the car, by where it hits */
const CRASH = { belly: 13, ends: 8.5, roof: 4 };
/** how quickly the tilt controls turn the car in the air */
const AIR_TILT = 1.9;
/** leaning with the wheels on the ground. `push`: strength, as a share of what it takes to lift a
 *  wheel on the flat (so every vehicle can, whatever it weighs); `rate`: the turning speed (rad/s)
 *  it works up to, slow enough to catch with the other arrow before the car goes over */
export const LEAN = { push: 1.35, rate: 1.3 };

export type CarEvents = {
  land?: (speed: number) => void;
};

export class Car {
  spec: VehicleSpec;
  x: number;
  y: number;
  a = 0;
  vx = 0;
  vy = 0;
  w = 0;
  mass: number;
  inertia: number;
  wheels: Wheel[];
  fuel: number;
  /** throttle actually applied this step (for the engine sound) */
  throttle = 0;
  grounded = false;
  airTime = 0;
  crashed: "head" | "smash" | null = null;
  /** the wheels have come off */
  wrecked = false;
  /** body outline points (local) used for ground collision, with the speed into the ground (m/s)
   *  each can take: the belly a lot, nose and tail less, the roof hardly any */
  private hull: [number, number, number][];
  private wheelI: number;
  /** the hardest body hit so far, as a share of what that spot can take */
  worst = 0;

  constructor(spec: VehicleSpec, x: number, ground: number) {
    this.spec = spec;
    this.mass = spec.mass;
    this.inertia = (spec.mass * (spec.length ** 2 + spec.height ** 2)) / 12 * 1.25;
    this.wheelI = 0.9 * spec.wheelR * spec.wheelR * 12;
    this.x = x;
    this.y = ground - spec.rear[1] + spec.rest * 0.75 + spec.wheelR;
    this.fuel = spec.fuel;
    const mk = (o: [number, number], driven: boolean): Wheel => ({ ox: o[0], oy: o[1], cx: x + o[0], cy: this.y + o[1] - spec.rest, comp: 0, spin: 0, angle: 0, contact: false, driven, vx: 0, vy: 0 });
    this.wheels = [mk(spec.rear, true), mk(spec.front, spec.awd)];
    const L = spec.length / 2;
    const H = spec.height / 2;
    this.hull = [
      [-L, -H * 0.55, CRASH.ends],
      [L, -H * 0.55, CRASH.ends],
      [L * 0.95, H * 0.6, CRASH.roof],
      [-L * 0.95, H * 0.7, CRASH.roof],
      [0, H, CRASH.roof],
      [-L * 0.5, -H * 0.8, CRASH.belly],
      [L * 0.5, -H * 0.8, CRASH.belly],
    ];
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  /** forward speed along the car */
  get forward() {
    return this.vx * Math.cos(this.a) + this.vy * Math.sin(this.a);
  }

  /** world position of a point given in car coordinates */
  toWorld(lx: number, ly: number) {
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  /** the crash itself: the wheels fly off with the car's speed and a kick outwards */
  wreck() {
    if (this.wrecked) return;
    this.wrecked = true;
    this.wheels.forEach((q, i) => {
      const k = i ? 1 : -1;
      q.vx = this.vx * 0.8 + k * 2.5;
      q.vy = Math.max(0, this.vy * 0.4) + 4.5 + i * 1.5;
      q.contact = false;
    });
  }

  private looseWheels(dt: number, T: Terrain) {
    const r = this.spec.wheelR;
    for (const q of this.wheels) {
      q.vy -= GRAVITY * dt;
      q.cx += q.vx * dt;
      q.cy += q.vy * dt;
      q.angle -= q.spin * dt;
      const sl = T.slope(q.cx);
      const nl = Math.sqrt(1 + sl * sl);
      const gap = (q.cy - T.h(q.cx)) / nl - r;
      if (gap >= 0) continue;
      const nx = -sl / nl;
      const ny = 1 / nl;
      q.cx -= nx * gap;
      q.cy -= ny * gap;
      const vn = q.vx * nx + q.vy * ny;
      if (vn < 0) {
        q.vx -= nx * vn * 1.5;
        q.vy -= ny * vn * 1.5;
      }
      q.vx *= 1 - 0.5 * dt;
      q.spin = (q.vx * ny - q.vy * nx) / r;
    }
  }

  step(dt: number, gas: boolean, brake: boolean, tilt: Tilt, T: Terrain, worldGrip: number, ev: CarEvents) {
    const S = this.spec;
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    let fx = 0;
    let fy = -this.mass * GRAVITY;
    let tq = 0;
    const hasFuel = this.fuel > 0 && !this.crashed;
    const gasOn = gas && hasFuel;
    const brakeOn = brake && hasFuel;
    this.throttle = gasOn ? 1 : brakeOn ? 0.5 : 0;
    // down the suspension (car's -y)
    const dx = s;
    const dy = -c;
    let touching = 0;
    if (this.wrecked) this.looseWheels(dt, T);

    for (const wh of this.wrecked ? [] : this.wheels) {
      const ax = this.x + wh.ox * c - wh.oy * s;
      const ay = this.y + wh.ox * s + wh.oy * c;
      // distance from a wheel centre at depth t along the suspension to the ground (perpendicular)
      const gap = (t: number) => {
        const px = ax + dx * t;
        const py = ay + dy * t;
        const sl = T.slope(px);
        return (py - T.h(px)) / Math.sqrt(1 + sl * sl);
      };
      const r = S.wheelR;
      let t = S.rest;
      let contact = false;
      let extra = 0;
      if (gap(S.rest) < r) {
        contact = true;
        if (gap(0) <= r) {
          // bottomed out
          t = 0;
          extra = r - gap(0);
        } else {
          let lo = 0;
          let hi = S.rest;
          for (let k = 0; k < 10; k++) {
            const m = (lo + hi) / 2;
            if (gap(m) < r) hi = m;
            else lo = m;
          }
          t = lo;
        }
      }
      const comp = S.rest - t;
      const compV = (comp - wh.comp) / dt;
      if (contact && !wh.contact && compV > 4) ev.land?.(compV);
      wh.comp = comp;
      wh.cx = ax + dx * t;
      wh.cy = ay + dy * t;
      wh.contact = contact;
      // engine / brakes act on the spin
      let drive = 0;
      if (wh.driven) {
        const surf = wh.spin * r;
        if (gasOn) drive = S.torque * Math.max(0, 1 - Math.max(0, surf / S.vmax) ** 2);
        else if (brakeOn) {
          if (this.forward > 1.2 && wh.spin > 0) drive = -S.torque * 2.2;
          else drive = surf > -6 ? -S.torque * 0.55 : 0; // reverse, slowly
        }
      }
      if (brakeOn && !wh.driven && wh.spin > 0 && this.forward > 1.2) drive = -S.torque * 1.2;
      wh.spin += (drive / this.wheelI) * dt;
      wh.spin *= 1 - 0.25 * dt;
      if (!contact) {
        wh.angle -= wh.spin * dt;
        continue;
      }
      touching++;
      // spring + damper
      const fs = Math.max(0, S.spring * comp + S.damp * compV + extra * S.spring * 6);
      const ux = -dx;
      const uy = -dy;
      // the tyre on the ground
      const sl = T.slope(wh.cx);
      const nl = Math.sqrt(1 + sl * sl);
      const nx = -sl / nl;
      const ny = 1 / nl;
      const tx = 1 / nl;
      const ty = sl / nl;
      const load = fs * Math.max(0, ux * nx + uy * ny);
      // the push comes straight off the ground: along the tilted strut it would shove the car
      // backwards whenever it squats, and it couldn't climb
      fx += nx * load;
      fy += ny * load;
      tq += (ax - this.x) * (ny * load) - (ay - this.y) * (nx * load);
      const px = wh.cx - nx * r;
      const py = wh.cy - ny * r;
      const rx = px - this.x;
      const ry = py - this.y;
      const vpx = this.vx - this.w * ry;
      const vpy = this.vy + this.w * rx;
      const vt = vpx * tx + vpy * ty;
      const slip = vt - wh.spin * r;
      // the friction impulse that would stop the slip, limited by grip × load
      const rt = rx * ty - ry * tx;
      const meff = 1 / (1 / this.mass + (rt * rt) / this.inertia + (r * r) / this.wheelI);
      const lim = S.grip * worldGrip * load * dt;
      const j = Math.max(-lim, Math.min(lim, -slip * meff * 0.9));
      // applied as a force over this step
      fx += (j * tx) / dt;
      fy += (j * ty) / dt;
      tq += (rx * (j * ty) - ry * (j * tx)) / dt;
      wh.spin -= (j * r) / this.wheelI;
      wh.angle -= wh.spin * dt;
    }

    // tilting: free in the air; on the ground it leans the car over the wheel it pivots on
    const anyContact = touching > 0;
    if (tilt && !this.crashed) {
      if (!anyContact) tq += tilt * S.airTorque * AIR_TILT;
      else {
        const arm = tilt > 0 ? -S.rear[0] : S.front[0];
        const ease = Math.max(0, Math.min(1.5, 1 - (tilt * this.w) / LEAN.rate));
        tq += tilt * this.mass * GRAVITY * arm * LEAN.push * ease;
      }
    }
    if (!anyContact) {
      this.airTime += dt;
    } else this.airTime = 0;
    this.grounded = anyContact;

    // integrate
    this.vx += (fx / this.mass) * dt;
    this.vy += (fy / this.mass) * dt;
    this.w += (tq / this.inertia) * dt;
    this.vx *= 1 - 0.015 * dt;
    // (the air steadies the car when you let go, so a tilt can be stopped)
    this.w *= 1 - (this.wrecked ? 1.2 : anyContact ? 0.6 : tilt ? 0.3 : 1.1) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.a += this.w * dt;

    // the body against the ground
    this.collideBody(T);
    // and the driver's head
    const hd = this.toWorld(S.head[0], S.head[1]);
    if (!this.crashed && hd.y - 0.22 < T.h(hd.x)) this.crashed = "head";

    // fuel burns while you drive (a little even when idling)
    if (this.fuel > 0) this.fuel = Math.max(0, this.fuel - dt * (gasOn ? 1 : brakeOn ? 0.55 : 0.2));
  }

  private collideBody(T: Terrain) {
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    for (const [lx, ly, limit] of this.hull) {
      const px = this.x + lx * c - ly * s;
      const py = this.y + lx * s + ly * c;
      const g = T.h(px);
      if (py >= g) continue;
      const sl = T.slope(px);
      const nl = Math.sqrt(1 + sl * sl);
      const nx = -sl / nl;
      const ny = 1 / nl;
      const depth = (g - py) / nl;
      const rx = px - this.x;
      const ry = py - this.y;
      const vpx = this.vx - this.w * ry;
      const vpy = this.vy + this.w * rx;
      const vn = vpx * nx + vpy * ny;
      if (vn < 0) {
        this.worst = Math.max(this.worst, -vn / limit);
        if (-vn > limit) this.crashed ??= "smash";
        const rn = rx * ny - ry * nx;
        const jn = (-(1 + 0.12) * vn) / (1 / this.mass + (rn * rn) / this.inertia);
        this.applyImpulse(rx, ry, nx * jn, ny * jn);
        // scraping friction
        const tx = ny;
        const ty = -nx;
        const vt = (this.vx - this.w * ry) * tx + (this.vy + this.w * rx) * ty;
        const rtt = rx * ty - ry * tx;
        let jt = -vt / (1 / this.mass + (rtt * rtt) / this.inertia);
        jt = Math.max(-0.55 * jn, Math.min(0.55 * jn, jt));
        this.applyImpulse(rx, ry, tx * jt, ty * jt);
      }
      // push out of the ground
      this.x += nx * depth * 0.7;
      this.y += ny * depth * 0.7;
    }
  }

  private applyImpulse(rx: number, ry: number, jx: number, jy: number) {
    this.vx += jx / this.mass;
    this.vy += jy / this.mass;
    this.w += (rx * jy - ry * jx) / this.inertia;
  }
}
