/* One Ridgeway drive: ground + vehicle + coins, fuel cans, flips, the finish line and the ways a
   drive can end. No drawing and no React; render.ts reads this each frame. */
import { STEP_HZ, WORLDS, levelSpec, type VehicleSpec } from "./config";
import { Terrain } from "./terrain";
import { Car, type Tilt } from "./car";

export type Mode = { kind: "level"; index: number } | { kind: "endless"; world: number; seed: number };
export type EndReason = "finish" | "crash" | "fuel" | "stuck";
export type RunEvent = "coin" | "bigcoin" | "fuel" | "land" | "crash" | "finish" | "flip" | "lowfuel" | "empty";

export type Speck = { life: number; max: number; x: number; y: number; vx: number; vy: number; size: number; color: string; g: number };
export type Note = { t: number; text: string; color: string };

const COIN_REACH = 1.5;
const START_X = 10;

export class Run {
  mode: Mode;
  world: number;
  terrain: Terrain;
  car: Car;
  /** level goal (m driven to the flag) or null */
  length: number | null;
  par: number;
  time = 0;
  coins = 0;
  coinsTaken = 0;
  flips = 0;
  far = 0;
  ended: EndReason | null = null;
  /** seconds since it ended (the crash plays out before the results) */
  endT = 0;
  gas = false;
  brake = false;
  tilt: Tilt = 0;
  /** camera shake after a crash, 1 → 0 */
  shake = 0;
  cam = { x: 0, y: 0, zoom: 1 };
  specks: Speck[];
  notes: Note[] = [];
  onEvent: (e: RunEvent, v?: number) => void;
  private acc = 0;
  private nextSpeck = 0;
  private still = 0;
  private spun = 0;
  private lastA = 0;
  private warned = false;
  private coinFrom = 0;
  private canFrom = 0;

  constructor(mode: Mode, spec: VehicleSpec, lite: boolean, onEvent: (e: RunEvent, v?: number) => void) {
    this.mode = mode;
    this.onEvent = onEvent;
    if (mode.kind === "level") {
      const L = levelSpec(mode.index);
      this.world = L.world;
      this.length = L.length;
      this.par = L.par;
      this.terrain = new Terrain({ seed: L.seed, world: L.world, length: START_X + L.length, difficulty: L.difficulty, canGap: 230 });
    } else {
      this.world = mode.world;
      this.length = null;
      this.par = 0;
      this.terrain = new Terrain({ seed: mode.seed, world: mode.world, length: null, difficulty: null, canGap: 230 });
    }
    this.car = new Car(spec, START_X, this.terrain.h(START_X));
    this.specks = Array.from({ length: lite ? 50 : 160 }, () => ({ life: 0, max: 1, x: 0, y: 0, vx: 0, vy: 0, size: 1, color: "#fff", g: 0 }));
    this.cam.x = START_X;
    this.cam.y = this.car.y;
  }

  /** metres driven from the start line */
  get distance() {
    return Math.max(0, Math.floor(this.far));
  }
  get coinTotal() {
    return this.terrain.coins.length;
  }

  update(dt: number) {
    const car = this.car;
    const T = this.terrain;
    if (this.ended) this.endT += dt;
    else this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 1.4);
    // the moment of a crash plays in slow motion
    if (this.ended === "crash" && this.endT < 0.7) dt *= 0.35;
    T.ensure(car.x + 160);
    this.acc = Math.min(this.acc + dt, 0.1);
    const h = 1 / STEP_HZ;
    const live = !this.ended;
    const grip = WORLDS[this.world].grip;
    while (this.acc >= h) {
      this.acc -= h;
      car.step(h, live && this.gas, live ? this.brake : this.ended === "finish" && car.forward > 1.5, live ? this.tilt : 0, T, grip, {
        land: (v) => v > 5 && this.onEvent("land", v),
      });
    }
    // the start of the road is a wall: no driving off the back
    if (car.x < 3) {
      car.x = 3;
      car.vx = Math.max(0, car.vx);
    }
    this.far = Math.max(this.far, car.x - START_X);
    if (live) {
      this.pickUp();
      this.countFlips();
      this.checkEnd(dt);
    }
    this.dust(dt);
    this.moveSpecks(dt);
    for (const n of this.notes) n.t += dt;
    if (this.notes.length && this.notes[0].t > 1.4) this.notes.shift();
    // camera: looks ahead with speed, eases vertically, pulls back when fast
    // on a big jump it drops and pulls back, to keep the landing in view
    const air = Math.max(0, car.y - T.h(car.x) - 2);
    const k = 1 - Math.pow(0.02, dt);
    this.cam.x += (car.x + Math.max(-2, Math.min(4, car.vx * 0.16)) - this.cam.x) * (1 - Math.pow(0.0005, dt));
    this.cam.y += (car.y - Math.min(5, air * 0.55) - this.cam.y) * k;
    this.cam.zoom += (1 - Math.min(0.2, car.speed * 0.008) - Math.min(0.28, air * 0.035) - this.cam.zoom) * (1 - Math.pow(0.35, dt));
  }

  private pickUp() {
    const car = this.car;
    const T = this.terrain;
    const R = COIN_REACH + car.spec.length * 0.22;
    while (this.coinFrom < T.coins.length && T.coins[this.coinFrom].x < car.x - 12) this.coinFrom++;
    for (let i = this.coinFrom; i < T.coins.length && T.coins[i].x < car.x + 5; i++) {
      const c = T.coins[i];
      if (c.taken || (c.x - car.x) ** 2 + (c.y - car.y) ** 2 > R * R) continue;
      c.taken = true;
      this.coins += c.value;
      this.coinsTaken++;
      this.onEvent(c.value >= 25 ? "bigcoin" : "coin", c.value);
      this.burst(c.x, c.y, 5, "#ffd75e", 3);
    }
    while (this.canFrom < T.cans.length && T.cans[this.canFrom].x < car.x - 12) this.canFrom++;
    for (let i = this.canFrom; i < T.cans.length && T.cans[i].x < car.x + 5; i++) {
      const c = T.cans[i];
      if (c.taken || (c.x - car.x) ** 2 + (c.y - car.y) ** 2 > (R + 0.4) ** 2) continue;
      c.taken = true;
      car.fuel = car.spec.fuel;
      this.warned = false;
      this.note("Fuel full", "#7dff9a");
      this.onEvent("fuel");
      this.burst(c.x, c.y, 10, "#ff8a6a", 4);
    }
  }

  /** a full turn in the air, landed on the wheels, pays coins */
  private countFlips() {
    const car = this.car;
    if (!car.grounded) this.spun += car.a - this.lastA;
    else if (this.spun !== 0) {
      const n = Math.floor((Math.abs(this.spun) + 0.9) / (Math.PI * 2));
      if (n > 0 && Math.cos(car.a) > 0.3) {
        this.flips += n;
        this.coins += 50 * n;
        this.note(`${this.spun > 0 ? "Backflip" : "Front flip"}${n > 1 ? ` ×${n}` : ""} +${50 * n}`, "#ffd75e");
        this.onEvent("flip", n);
      }
      this.spun = 0;
    }
    this.lastA = car.a;
  }

  private checkEnd(dt: number) {
    const car = this.car;
    if (car.crashed) return this.end("crash", "crash");
    if (this.length !== null && this.far >= this.length) return this.end("finish", "finish");
    if (!this.warned && car.fuel < car.spec.fuel * 0.2) {
      this.warned = true;
      this.onEvent("lowfuel");
    }
    // out of fuel and rolled to a stop, or lying on the roof / side going nowhere
    const stopped = car.speed < 0.45;
    const tipped = Math.cos(car.a) < 0.25;
    this.still = stopped && (car.fuel <= 0 || tipped) ? this.still + dt : 0;
    if (this.still > 1.6) this.end(car.fuel <= 0 ? "fuel" : "stuck", "empty");
  }

  private end(why: EndReason, ev: RunEvent) {
    this.ended = why;
    this.onEvent(ev);
    if (why === "crash") {
      const car = this.car;
      car.wreck();
      this.shake = 1;
      const bits = ["#e8e2d4", ...car.spec.bits, "#2a2d33", "#cfe3ea"];
      for (const c of bits) this.burst(car.x, car.y, 9, c, 8);
    }
    if (why === "finish") for (const c of ["#ffd75e", "#ff7a5c", "#6ad0ff"]) this.burst(this.car.x + 2, this.car.y + 3, 14, c, 7);
  }

  note(text: string, color: string) {
    this.notes.push({ t: 0, text, color });
    if (this.notes.length > 3) this.notes.shift();
  }

  private speck() {
    const s = this.specks[this.nextSpeck];
    this.nextSpeck = (this.nextSpeck + 1) % this.specks.length;
    return s;
  }

  private burst(x: number, y: number, n: number, color: string, v: number) {
    for (let i = 0; i < n; i++) {
      const s = this.speck();
      const a = Math.random() * Math.PI * 2;
      const k = v * (0.4 + Math.random() * 0.6);
      s.x = x;
      s.y = y;
      s.vx = Math.cos(a) * k + this.car.vx * 0.3;
      s.vy = Math.sin(a) * k + 2;
      s.max = s.life = 0.35 + Math.random() * 0.4;
      s.size = 0.07 + Math.random() * 0.08;
      s.color = color;
      s.g = 9;
    }
  }

  /** what the tyres throw up: more when they slip */
  private dust(dt: number) {
    const car = this.car;
    if (car.wrecked) {
      // smoke off the wreck
      if (Math.random() < dt * 22) {
        const s = this.speck();
        s.x = car.x + (Math.random() - 0.5) * car.spec.length * 0.6;
        s.y = car.y;
        s.vx = (Math.random() - 0.5) * 0.8;
        s.vy = 1.5 + Math.random() * 1.5;
        s.max = s.life = 0.8 + Math.random() * 0.8;
        s.size = 0.3 + Math.random() * 0.3;
        s.color = "#3b3d42";
        s.g = -0.6;
      }
      return;
    }
    const col = WORLDS[this.world].dust;
    for (const w of car.wheels) {
      if (!w.contact) continue;
      const slip = Math.abs(w.spin * car.spec.wheelR - car.forward);
      if (Math.random() > dt * (Math.min(car.speed, 14) * 0.7 + slip * 5)) continue;
      const s = this.speck();
      s.x = w.cx - 0.2;
      s.y = w.cy - car.spec.wheelR * 0.85;
      s.vx = car.vx * 0.15 - Math.sign(w.spin || 1) * Math.min(4, slip * 0.4) * Math.random();
      s.vy = 0.6 + Math.random() * 1.6;
      s.max = s.life = 0.4 + Math.random() * 0.5;
      s.size = 0.14 + Math.random() * 0.22;
      s.color = col;
      s.g = 1.5;
    }
  }

  private moveSpecks(dt: number) {
    for (const s of this.specks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.vy -= s.g * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
  }
}
