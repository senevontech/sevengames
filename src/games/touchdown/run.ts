/* One Touchdown flight: a mission (one landing) or the endless survey (landing after landing until
   something goes wrong). Picks the landing zone, sets the lander off on its approach, blows the
   Martian wind, fires Europa's vapour jets, and decides how it ends. No drawing and no React. */
import { REGION, STEP_HZ, SURVEY_REFILL, WORLDS, landingPoints, missionSpec, surveySpec, type LanderSpec, type MissionSpec } from "./config";
import { Terrain } from "./terrain";
import { Lander, type Controls, type CrashWhy, type V3 } from "./lander";

export type Mode = { kind: "mission"; index: number } | { kind: "survey"; world: number; seed: number };
export type EndReason = "landed" | "crash" | "missed" | "lost";
export type RunEvent = "touch" | "landed" | "crash" | "liftoff" | "lowfuel" | "empty" | "offzone" | "jet" | "site";
export type Jet = { x: number; z: number; period: number; phase: number; on: number };
export type Landing = { dist: number; sink: number; points: number; fuelShare: number };

/** a small seeded random generator */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** vapour jets: on for this long in each period */
const JET_ON = 2.6;
const JET_R = 9;

export class Run {
  mode: Mode;
  world: number;
  terrain: Terrain;
  lander: Lander;
  spec!: MissionSpec;
  /** the landing zone */
  zone = { x: 0, z: 0, r: 20 };
  jets: Jet[] = [];
  wind = { x: 0, z: 0, now: 0 };
  time = 0;
  ended: EndReason | null = null;
  endT = 0;
  why: CrashWhy | null = null;
  /** survey: landings so far and their points */
  landings: Landing[] = [];
  score = 0;
  /** a survey landing is being counted before the next site */
  between = 0;
  controls: Controls = { x: 0, z: 0, thrust: false };
  /** the share of this landing's load still in the tank */
  load = 1;
  onEvent: (e: RunEvent, v?: number) => void;
  private sites: { x: number; z: number; slope: number }[];
  private acc = 0;
  private warned = false;
  private offNoted = false;
  private rand: () => number;
  private push: V3 = { x: 0, y: 0, z: 0 };

  constructor(mode: Mode, lander: LanderSpec, terrain: Terrain, sites: { x: number; z: number; slope: number }[], onEvent: (e: RunEvent, v?: number) => void) {
    this.mode = mode;
    this.onEvent = onEvent;
    this.terrain = terrain;
    this.sites = sites;
    const spec = mode.kind === "mission" ? missionSpec(mode.index) : surveySpec(mode.world, 0, mode.seed);
    this.world = spec.world;
    this.rand = rng(spec.seed);
    const W = WORLDS[this.world];
    this.lander = new Lander(lander, { x: 0, y: 0, z: 0 }, W.gravity, W.drag, spec.load);
    this.begin(spec, null);
  }

  /** set up one approach: a zone, where the lander starts and how it is moving */
  private begin(spec: MissionSpec, from: { x: number; z: number } | null) {
    this.spec = spec;
    const r = this.rand;
    const T = this.terrain;
    // the zone: one of the flattest places (for the survey, one a fair way from the last)
    const pool = this.sites.slice(0, Math.max(8, Math.floor(this.sites.length * 0.45)));
    let site = pool[Math.floor(r() * pool.length)];
    if (from) {
      const far = pool.filter((s) => {
        const d = Math.hypot(s.x - from.x, s.z - from.z);
        return d > 500 && d < 1600;
      });
      if (far.length) site = far[Math.floor(r() * far.length)];
    }
    T.setZone(site.x, site.z, spec.padR);
    T.rockiness = spec.rocks;
    this.zone = { x: site.x, z: site.z, r: spec.padR };
    // the approach: from some way off, at height, carrying speed towards and across the zone
    let a = r() * Math.PI * 2;
    let sx = site.x + Math.cos(a) * spec.away;
    let sz = site.z + Math.sin(a) * spec.away;
    // keep the start over the ground we have (it repeats, but the far side is a different view)
    if (sx < 200 || sx > REGION - 200 || sz < 200 || sz > REGION - 200) {
      a += Math.PI;
      sx = site.x + Math.cos(a) * spec.away;
      sz = site.z + Math.sin(a) * spec.away;
    }
    const L = this.lander;
    L.p.x = sx;
    L.p.z = sz;
    L.p.y = T.h(sx, sz) + spec.alt;
    const tx = -Math.cos(a);
    const tz = -Math.sin(a);
    const side = r() < 0.5 ? -1 : 1;
    const along = spec.across * (0.4 + r() * 0.5);
    const cross = spec.across * (0.4 + r() * 0.4) * side;
    L.v = { x: tx * along - tz * cross, y: -spec.sink, z: tz * along + tx * cross };
    L.tx = L.tz = 0;
    L.state = "flying";
    L.throttle = 0;
    L.settled = 0;
    this.load = L.fuel;
    // Mars: one wind direction per approach; Europa: jets between the start and the zone
    const wa = r() * Math.PI * 2;
    this.wind = { x: Math.cos(wa), z: Math.sin(wa), now: spec.wind };
    this.jets = [];
    for (let i = 0; i < spec.jets; i++) {
      const f = 0.25 + (0.6 * (i + r() * 0.6)) / Math.max(1, spec.jets);
      const off = (r() - 0.5) * 120;
      this.jets.push({ x: site.x + (sx - site.x) * f - tz * off, z: site.z + (sz - site.z) * f + tx * off, period: 6 + r() * 5, phase: r() * 10, on: 0 });
    }
    this.warned = false;
    this.offNoted = false;
  }

  get inZone() {
    const L = this.lander;
    return Math.hypot(L.p.x - this.zone.x, L.p.z - this.zone.z) <= this.zone.r;
  }
  get dist() {
    const L = this.lander;
    return Math.hypot(L.p.x - this.zone.x, L.p.z - this.zone.z);
  }
  /** fuel as a share of a full tank */
  get fuelShare() {
    return this.lander.fuel / this.lander.spec.fuel;
  }

  update(dt: number) {
    if (this.ended) this.endT += dt;
    else this.time += dt;
    // the moment of a crash plays slower
    if (this.ended === "crash" && this.endT < 0.6) dt *= 0.4;
    this.acc = Math.min(this.acc + dt, 0.1);
    const h = 1 / STEP_HZ;
    const L = this.lander;
    const T = this.terrain;
    const W = WORLDS[this.world];
    while (this.acc >= h) {
      this.acc -= h;
      const t = this.time;
      // gusts: two slow waves on top of the steady wind
      const gust = this.spec.gust * (Math.sin(t * 0.37 + 1) * 0.6 + Math.sin(t * 1.13) * 0.4);
      this.wind.now = this.spec.wind + gust;
      L.windX = this.wind.x * this.wind.now;
      L.windZ = this.wind.z * this.wind.now;
      // jets: a column of vapour that throws the lander up and outwards
      this.push.x = this.push.y = this.push.z = 0;
      for (const j of this.jets) {
        const ph = (t + j.phase) % j.period;
        j.on = ph < JET_ON ? Math.sin((ph / JET_ON) * Math.PI) : 0;
        if (j.on <= 0) continue;
        const dx = L.p.x - j.x;
        const dz = L.p.z - j.z;
        const d = Math.hypot(dx, dz);
        const up = L.p.y - T.h(j.x, j.z);
        if (d < JET_R * (1 + up * 0.01) && up < 450) {
          const k = j.on * (1 - d / (JET_R * 2));
          this.push.y += 14 * k;
          this.push.x += (dx / (d || 1)) * 6 * k;
          this.push.z += (dz / (d || 1)) * 6 * k;
          if (!this.ended && L.state === "flying" && Math.random() < 0.02) this.onEvent("jet");
        }
      }
      const c = this.ended || this.between > 0 ? { x: 0, z: 0, thrust: false } : this.controls;
      L.step(h, c, T, this.push, {
        touch: (s) => this.onEvent("touch", s),
        liftoff: () => {
          this.offNoted = false;
          this.onEvent("liftoff");
        },
        crash: (why) => {
          this.why = why;
          if (!this.ended) this.end("crash");
        },
      });
    }
    if (!this.ended) this.check(dt);
  }

  private check(dt: number) {
    const L = this.lander;
    if (this.between > 0) {
      this.between -= dt;
      if (this.between <= 0) this.nextSite();
      return;
    }
    if (!this.warned && L.fuel < L.spec.fuel * 0.12 && L.fuel > 0) {
      this.warned = true;
      this.onEvent("lowfuel");
    }
    if (L.state === "down" && L.settled > 1.2) {
      if (this.inZone) return this.landed();
      if (L.fuel <= 0.5) return this.end("missed");
      if (!this.offNoted) {
        this.offNoted = true;
        this.onEvent("offzone");
      }
    }
    if (L.state === "flying" && L.fuel <= 0 && L.throttle < 0.01 && !this.emptyNoted) {
      this.emptyNoted = true;
      this.onEvent("empty");
    }
    if (this.dist > 2600 || L.altitude(this.terrain) > this.spec.alt + 700) this.end("lost");
  }
  private emptyNoted = false;

  /** the last landing, judged */
  last: Landing | null = null;

  private landed() {
    const L = this.lander;
    const share = this.load > 0 ? L.fuel / this.load : 0;
    const p = landingPoints(this.dist, this.zone.r, L.sink, L.spec.legs, Math.min(1, share));
    this.last = { dist: this.dist, sink: L.sink, points: p.total, fuelShare: share };
    this.landings.push(this.last);
    this.score += p.total;
    this.onEvent("landed", p.total);
    if (this.mode.kind === "mission") this.end("landed");
    else this.between = 2.2;
  }

  /** survey: refuel a little and fly on to the next site */
  private nextSite() {
    const L = this.lander;
    const from = { x: L.p.x, z: L.p.z };
    L.fuel = Math.min(L.spec.fuel, L.fuel + L.spec.fuel * SURVEY_REFILL);
    const spec = surveySpec(this.world, this.landings.length, (this.mode as { seed: number }).seed);
    this.begin(spec, from);
    this.emptyNoted = false;
    this.onEvent("site", this.landings.length + 1);
  }

  private end(why: EndReason) {
    this.ended = why;
    this.endT = 0;
    if (why !== "landed") this.onEvent(why === "crash" ? "crash" : "empty");
  }
}
