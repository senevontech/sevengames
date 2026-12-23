/* One ball of Flick Cricket, acted out: the run-up, the delivery, the stroke, the chase and what
   follows. sim.ts has already decided what happens; this moves people, ball and camera to match. */
import { Vector3 } from "three";
import type { Moves } from "./art";
import type { Actor, View } from "./scene";
import { BOWLER_AFTER, CREASE, Delivery, HIT_Z, ROPE, RUN_FIRST, RUN_NEXT, STEP, STUMPS, another, callRun, dash, eleven, resolve, slowOf, type Bowl, type Level, type Outcome, type P3, type Rand, type Spot, type Swing } from "./sim";
import * as sound from "./sound";

const PI = Math.PI;
/** in the bowling movement, when the ball leaves the hand */
const LET_GO = 0.62;
/** the best moment to tap, before the ball leaves the hand */
export const IDEAL = 0.16;
export { MEET };
/** in every stroke, when bat meets ball */
const MEET = 0.2;
/** where the bowler's feet are when the bowling movement starts */
const MARK_Z = -11.25;
const MARK_X = 0.387;
/** how far that movement carries them */
const CARRY = 3.54;
/** where the other batter waits */
const WAIT_X = -1.35;
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** share of a run done at time t of T, getting up to speed over `a` seconds and slowing over `b` */
const sprint = (t: number, T: number, a: number, b: number) => {
  t = Math.max(0, Math.min(T, t));
  const v = 1 / (T - (a + b) / 2);
  if (t < a) return (v * t * t) / (2 * a);
  if (t < T - b) return v * (t - a / 2);
  return 1 - (v * (T - t) * (T - t)) / (2 * b);
};
/** how much of a turn or a slowing-down gets done in dt, k being how brisk it is */
const ease = (dt: number, k: number) => 1 - Math.exp(-dt * k);
/** share of the way to the ball: flat out, then checking stride for a running pick-up */
const closing = (t: number, T: number, check: boolean) => {
  const at = (t: number) => dash(t) - (check ? 2.2 * Math.max(0, t - (T - 0.5)) ** 2 : 0);
  return at(Math.min(t, T)) / at(T);
};
/** the bowler gets up to speed over this long, and is at this point of a stride on reaching the mark */
const PICK_UP = 0.9;
const STEP_IN = 0.6;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type Stage = "wait" | "run" | "bowl" | "flight" | "after" | "done";
export type PlayEvents = {
  /** the ball has been struck, missed or let go */
  onMet: (o: Outcome) => void;
  /** the ball has left the hand */
  onLetGo: (b: Bowl) => void;
  /** the call, once it is plain what happened */
  onCall: (o: Outcome) => void;
  onDone: (o: Outcome) => void;
};
export type Setup = { youBat: boolean; level: Level; kind: Bowl["kind"]; field: Spot[]; rand: Rand };

export class Play {
  stage: Stage = "wait";
  t = 0;
  private set: Setup = { youBat: true, level: "normal", kind: "pace", field: [], rand: Math.random };
  men: Spot[] = [];
  d: Delivery | null = null;
  private slow = 1;
  private runFrom = 0;
  private runSpeed = 5;
  /** the batter's place, following the ball's line */
  private bx = -0.44;
  private bz = CREASE + 0.02;
  private bzTo = CREASE + 0.02;
  /** the other batter backs up as the ball is bowled */
  private back = 0;
  /** each run: when it starts and ends */
  private legs: { a: number; b: number }[] = [];
  /** the player's say over the ball as it leaves the hand: how far off the moment they tapped */
  private finish: ((err: number | null) => Bowl) | null = null;
  private tapped: number | null = null;
  private swing: Swing | null = null;
  private swungAt = -1;
  /** the computer's stroke, made up its mind when the ball leaves the hand */
  private cpuSwing: ((d: Delivery) => Swing | null) | null = null;
  private cpuPlan: Swing | null = null;
  out: Outcome | null = null;
  private tf = 0;
  private called = false;
  private met = false;
  private bowled = false;
  private hitT = 0;
  private chasers: number[] = [];
  private thrown: { from: P3; t0: number; t1: number; to: P3; lands: number } | null = null;
  private fieldActs = new Map<number, string>();
  slowmo = 1;
  private offAt = 0;
  private line: { x: number; z: number; n: number } | null = null;
  private turned = false;
  private crowdRope: { p: P3; v: P3 } | null = null;
  private broke = false;
  private cut = false;
  private side = false;
  /** used by the page's controls */
  target = { x: 0.15, z: 4.2 };
  showMark = true;

  constructor(
    private view: View,
    private moves: Moves,
    private ev: PlayEvents,
  ) {}

  /* ---------------- for the map ---------------- */
  /** seconds since the bat met the ball */
  get since() {
    return this.tf;
  }
  /** where the ball is, once it is moving */
  get ballAt(): { x: number; z: number } | null {
    return (this.stage === "flight" || this.stage === "after") && this.view.ball.visible ? this.view.ball.position : null;
  }
  spots(put: (x: number, z: number, who: "field" | "chase" | "bat") => void) {
    const w = this.view.who;
    if (!w) return;
    const hunt = this.stage === "after" && this.out?.flight ? (this.chasers[0] ?? -1) : -1;
    for (let i = 0; i < 11; i++) {
      const p = this.actor(i).root.position;
      put(p.x, i === 9 && this.stage === "wait" ? -16 : p.z, i === hunt ? "chase" : "field");
    }
    for (const a of [w.batter, w.partner]) put(a.root.position.x * 1.6, a.root.position.z, "bat");
  }

  /* ---------------- before the ball ---------------- */
  ready(s: Setup) {
    const w = this.view.who!;
    this.set = s;
    this.stage = "wait";
    this.t = 0;
    this.d = null;
    this.swing = null;
    this.cpuPlan = null;
    this.swungAt = -1;
    this.out = null;
    this.tf = 0;
    this.called = this.met = this.bowled = this.cut = false;
    this.thrown = null;
    this.broke = this.side = false;
    this.line = null;
    this.crowdRope = null;
    this.slowmo = 1;
    this.fieldActs.clear();
    this.men = eleven(s.field, s.kind);
    this.bx = -0.44;
    this.bz = this.bzTo = CREASE + 0.02;
    this.back = 0;
    this.legs = [];
    this.finish = null;
    this.tapped = null;
    this.last.clear();
    this.view.mendStumps();
    this.view.setBall(null);
    this.view.setMark(0, 0, false);
    this.view.drawAds("FLICK CRICKET", "#ff6a1a");
    const pace = s.kind === "pace";
    this.runSpeed = pace ? 5.1 : 2.7;
    this.runFrom = MARK_Z - (pace ? 10.5 : 4.2);
    w.batter.root.visible = w.partner.root.visible = w.bowler.root.visible = true;
    w.batter.put(this.bx, CREASE + 0.02, PI);
    w.batter.play("stance", 0.3);
    w.partner.put(WAIT_X, -CREASE + 0.4, 0);
    w.partner.play("batidle", 0.3);
    w.bowler.put(MARK_X, this.runFrom, 0);
    w.bowler.play("idle", 0.2);
    const k = this.men[10];
    w.keeper.put(k.x, k.z, PI);
    w.keeper.play("squat", 0.3);
    w.keeper.root.visible = true;
    w.umpire.put(-0.85, -13.4, 0);
    w.umpire.play("ump", 0.3);
    w.field.forEach((a, i) => {
      const m = this.men[i];
      a.put(m.x, m.z, Math.atan2(-m.x, CREASE - m.z));
      a.play("idle", 0.2, 0.85 + (i % 4) * 0.1, (i * 1.37) % 3.2, true);
    });
    this.camera(1, 1);
  }
  /** the computer's bat, asked when the ball is on its way */
  cpuBats(f: (d: Delivery) => Swing | null) {
    this.cpuSwing = f;
  }
  /** start the run-up */
  bowl(b: Bowl, finish: ((err: number | null) => Bowl) | null = null) {
    if (this.stage !== "wait") return;
    this.finish = finish;
    this.d = new Delivery(b);
    this.slow = slowOf(b, this.set.level);
    this.stage = "run";
    this.t = 0;
    const w = this.view.who!;
    const run = b.kind === "pace" ? "run" : "jog";
    const m = this.moves.get(run)!;
    // start on the foot that brings them to the mark on the right one
    const strides = (MARK_Z - this.runFrom) / (m.speed * m.T);
    w.bowler.play(run, 0.3, 0.05, (((STEP_IN - strides) % 1) + 1) % 1 * m.T, true);
    w.field.forEach((a, i) => a.play("wait", 0.6, 0.9 + (i % 3) * 0.12, (i * 0.9) % 3));
  }
  /** seconds until the ball leaves the hand; Infinity when nobody is running in */
  get toRelease() {
    if (this.stage === "run") return this.runUp - this.t;
    return this.stage === "bowl" ? LET_GO - this.t : Infinity;
  }
  /** the whole run-up, in seconds */
  get runUp() {
    return (MARK_Z - this.runFrom) / this.runSpeed + PICK_UP / 2 + LET_GO;
  }
  /** how far the bowler has come */
  private get runAt() {
    const t = this.t;
    return this.runFrom + this.runSpeed * (t < PICK_UP ? (t * t) / (2 * PICK_UP) : t - PICK_UP / 2);
  }
  /** the player lets the ball go; how far off they were, or null if it isn't the time */
  tap() {
    if (!this.finish || this.tapped !== null || this.toRelease > 0.6) return null;
    this.tapped = IDEAL - this.toRelease;
    return this.tapped;
  }
  /** what another run would risk (0 to 1), or null when there isn't one to take */
  get runRisk() {
    return this.set.youBat && this.stage === "after" && this.out && this.tf > 0.35 ? (another(this.out, this.tf)?.risk ?? null) : null;
  }
  takeRun() {
    if (this.runRisk === null) return;
    const a = callRun(this.out!, this.tf, this.set.rand);
    if (a) this.legs.push({ a: a.from, b: a.home });
  }

  /* ---------------- the stroke ---------------- */
  /** when the ball will reach the bat, in seconds from now (as shown) */
  get toBat() {
    return this.d && this.stage === "flight" ? this.d.tBat * this.slow - this.t : Infinity;
  }
  get canSwing() {
    return this.set.youBat && this.swungAt < 0 && this.stage === "flight";
  }
  hit(s: Omit<Swing, "err">) {
    if (!this.canSwing) return false;
    // a flick takes a moment to make: the bat comes through that much later
    this.commit({ ...s, err: -(this.toBat - MEET) });
    return true;
  }
  private commit(s: Swing) {
    const d = this.d!;
    this.swing = s;
    this.swungAt = this.t;
    this.out = resolve(d, s, this.men, this.set.level, this.set.youBat, this.set.rand);
    const c = this.out.contact!;
    const left = Math.max(0.03, this.toBat);
    const hits = c.v !== null;
    // meet the ball if there is contact, else swing at nothing in its own time
    const rate = hits ? clamp(MEET / left, 0.55, 3) : 1;
    this.view.who!.batter.play(c.stroke, 0.05, rate);
    sound.swish(s.power);
    const at = this.moves.get(c.stroke)?.ball;
    if (at && hits) {
      this.bxTo = clamp(d.bat.x + at.x, -1.15, 0.25);
      this.bzTo = clamp(HIT_Z + at.z, CREASE - 0.7, CREASE + 0.4);
    }
  }
  private bxTo = -0.44;

  /* ---------------- every frame ---------------- */
  update(dt: number) {
    const w = this.view.who;
    if (!w) return;
    const real = dt;
    dt *= this.slowmo;
    this.t += dt;
    const v = this.view;
    if (this.stage === "wait") {
      if (!this.set.youBat) v.setMark(this.target.x, this.target.z, this.showMark, 0.8, 0x7ef0c0);
      this.camera(0, 1 - Math.exp(-real * 5));
    } else if (this.stage === "run") {
      const z = this.runAt;
      const run = w.bowler.name === "jog" ? "jog" : "run";
      w.bowler.play(run, 0.3, (this.runSpeed * Math.min(1, this.t / PICK_UP)) / this.moves.get(run)!.speed);
      if (z >= MARK_Z) {
        this.stage = "bowl";
        this.t = 0;
        w.bowler.put(MARK_X, MARK_Z, 0);
        w.bowler.play("bowl", 0.12);
        w.partner.play("batwalk", 0.2);
        w.batter.play("ready", 0.2, 0.9);
      } else w.bowler.put(MARK_X, z, 0);
      sound.steps(this.t, this.runSpeed);
      w.bowler.grip(this.hand);
      v.setBall(this.hand);
      this.camera(0, 1 - Math.exp(-real * 5));
    } else if (this.stage === "bowl") {
      if (this.t >= LET_GO) {
        this.stage = "flight";
        this.t -= LET_GO;
        sound.release();
        if (this.finish) {
          this.d = new Delivery(this.finish(this.tapped));
          this.slow = slowOf(this.d.b, this.set.level);
        }
        this.ev.onLetGo(this.d!.b);
        this.bxTo = clamp(this.d!.bat.x - 0.44, -0.8, -0.14);
        if (!this.set.youBat && this.cpuSwing) this.cpuPlan = this.cpuSwing(this.d!);
      } else {
        w.bowler.grip(this.hand);
        v.setBall(this.hand);
      }
      this.camera(0, 1 - Math.exp(-real * 5));
    }
    if (this.stage === "bowl" || this.stage === "flight") {
      this.back = Math.min(1.5, this.back + dt * 1.42);
      w.partner.put(WAIT_X, -CREASE + 0.4 + this.back, 0);
      if (this.back >= 1.5) w.partner.play("batidle", 0.3);
    }
    if (this.stage === "flight") this.flight(real);
    else if (this.stage === "after") this.after(dt, real);
  }
  private hand = new Vector3();
  private pos: P3 = { x: 0, y: 0, z: 0 };

  private flight(real: number) {
    const d = this.d!;
    const w = this.view.who!;
    const tb = this.t / this.slow;
    const p = d.at(tb, this.pos);
    this.view.setBall(p, true);
    if (this.set.youBat) this.view.setMark(d.b.x, d.b.z, this.showMark && tb < d.tBounce + 0.05, 0.5);
    else this.view.setMark(0, 0, false);
    if (!this.met && tb >= d.tBounce && !this.bounced) {
      this.bounced = true;
      sound.bounce(0.6);
    }
    // the computer swings so as to be on the ball
    if (!this.set.youBat && this.swungAt < 0 && this.cpuPlan && this.toBat <= MEET - clamp(this.cpuPlan.err, -0.1, 0.1)) this.commit(this.cpuPlan);
    const quick = 1 - Math.exp(-real * (this.swungAt >= 0 ? 15 : 7));
    this.bx += (this.bxTo - this.bx) * quick;
    this.bz += (this.bzTo - this.bz) * quick;
    w.batter.put(this.bx, this.bz);
    w.bowler.face(0, 1);
    this.camera(0, 1 - Math.exp(-real * 6));
    const hit = this.out?.contact?.v;
    if (hit && tb >= d.tBat) {
      this.met = true;
      this.start(this.out!);
      sound.crack(this.out!.contact!.edge ? 0.25 : this.swing!.power, this.out!.contact!.timing === "perfect");
      this.ev.onMet(this.out!);
      if (this.out!.contact!.timing === "perfect" && this.swing!.power > 0.5) {
        this.view.jolt(1);
        this.slowmo = 0.45;
        this.hitT = 0.22;
      }
      return;
    }
    if (!hit && !this.met && tb >= d.tBat + 0.02) {
      this.met = true;
      this.out ??= resolve(d, null, this.men, this.set.level, this.set.youBat, this.set.rand);
      this.ev.onMet(this.out);
    }
    if (!hit && tb >= d.tStumps) {
      if (this.out!.out === "bowled" && !this.bowled) {
        this.bowled = true;
        this.view.breakStumps(0, d.atStumps.x, d.b.speed);
        sound.wickets();
        this.view.jolt(1.4);
        this.slowmo = 0.5;
        this.hitT = 0.5;
        this.start(this.out!);
        return;
      }
      if (tb >= d.tStumps + (this.men[10].z - STUMPS) / (d.b.speed * 0.8) - 0.02) {
        sound.glove();
        this.start(this.out!);
      }
    }
  }
  private bounced = false;

  private start(o: Outcome) {
    this.stage = "after";
    this.t = 0;
    this.tf = 0;
    this.bounced = false;
    this.view.setMark(0, 0, false);
    const f = o.flight;
    this.chasers = [];
    const RUN1 = 0.3;
    // they set off for a boundary too, then stop
    if (f && !o.out && !o.six) for (let i = 0; i < (o.four ? 1 : o.runs); i++) this.legs.push(i ? { a: RUN_FIRST + (i - 1) * RUN_NEXT, b: RUN_FIRST + i * RUN_NEXT } : { a: RUN1, b: RUN_FIRST });
    if (f) {
      // who goes after it: the one who gets there, and the nearest others
      const end = (f.rope >= 0 ? f.rope : f.n) * 3;
      const x = o.fielding && o.fielding.who >= 0 && !o.four && !o.six ? o.fielding.at.x : f.p[end];
      const z = o.fielding && o.fielding.who >= 0 && !o.four && !o.six ? o.fielding.at.z : f.p[end + 2];
      const near = this.men.map((m, i) => ({ i, d: Math.hypot(m.x - x, m.z - z) })).filter((q) => q.i < 9).sort((a, b) => a.d - b.d);
      const first = o.fielding && o.fielding.who >= 0 && !o.four && !o.six ? o.fielding.who : -1;
      this.chasers = [first, ...near.map((q) => q.i).filter((i) => i !== first)].slice(0, first < 0 ? 3 : 2);
      if (first < 0) this.chasers.shift();
    }
  }

  private actor(i: number): Actor {
    const w = this.view.who!;
    return i < 9 ? w.field[i] : i === 9 ? w.bowler : w.keeper;
  }

  private after(dt: number, real: number) {
    this.tf += dt;
    if (this.hitT > 0) {
      this.hitT -= real;
      if (this.hitT <= 0) this.slowmo = 1;
    }
    const t = this.tf;
    const o = this.out!;
    const w = this.view.who!;
    const v = this.view;
    const f = o.flight;
    const fd = o.fielding;
    const dead = o.four || o.six;
    // the bowler finishes the action, then walks into the field
    if (w.bowler.name === "bowl" && w.bowler.time >= 2.02) {
      w.bowler.put(BOWLER_AFTER.x, MARK_Z + CARRY, 0);
      w.bowler.play("idle", 0.25);
    }

    if (f) {
      // the ball
      const got = !dead && fd && fd.who >= 0 && t >= fd.t;
      if (!got) {
        const last = f.rope >= 0 ? f.rope : f.n;
        const q = Math.min(last, t / STEP);
        const i = Math.floor(q);
        const k = q - i;
        const j = Math.min(i + 1, last);
        const p = this.pos;
        p.x = f.p[i * 3] + (f.p[j * 3] - f.p[i * 3]) * k;
        p.y = f.p[i * 3 + 1] + (f.p[j * 3 + 1] - f.p[i * 3 + 1]) * k;
        p.z = f.p[i * 3 + 2] + (f.p[j * 3 + 2] - f.p[i * 3 + 2]) * k;
        if (f.rope >= 0 && t >= f.rope * STEP) this.beyond(f.rope, t - f.rope * STEP, dt);
        else v.setBall(p, true);
      } else if (fd) this.withBall(fd, t, o);
      this.chase(t, o, dead, dt);
    } else if (!this.bowled) {
      // through to the keeper
      w.keeper.play("take", 0.08, 1, 0.2);
      v.setBall(null);
    }
    this.running(t, o, dt);
    if (this.bowled) {
      const d = this.d!;
      // past the stumps
      const p = d.at(d.tStumps + (t / this.slow) * 0.5, this.pos);
      v.setBall(p, false);
    }

    // the call
    if (o.tOut && t >= o.tOut && !this.broke) {
      this.broke = true;
      const end = this.thrown?.to.z ?? STUMPS;
      v.breakStumps(end > 0 ? 0 : 1, 0.05, 20);
      sound.wickets();
    }
    const when = o.tOut ? o.tOut + 0.12 : o.out ? (this.bowled ? 0.12 : (fd?.t ?? 0) + 0.1) : dead ? f!.rope * STEP + 0.05 : o.wide ? 0.2 : Infinity;
    if (!this.called && t >= when) {
      this.called = true;
      this.ev.onCall(o);
      if (o.out) {
        v.cheer = this.set.youBat ? 0.7 : 1.4;
        sound.crowd(this.set.youBat ? 0.55 : 1);
        v.drawAds("OUT!", "#ff4a3d");
        w.bowler.play("joy", 0.2);
        w.field.forEach((a, i) => i !== fd?.who && a.play("joy", 0.2, 0.9 + (i % 4) * 0.08));
        if (fd?.who !== 10) w.keeper.play(this.men[10].z > 14 ? "joy" : "idle", 0.2);
        w.batter.play("batidle", 0.5);
        this.offAt = t;
      } else if (dead) {
        v.cheer = o.six ? 1.4 : 1;
        sound.crowd(o.six ? 1 : 0.75);
        v.drawAds(o.six ? "SIX!" : "FOUR!", o.six ? "#ffd23f" : "#4fe08a");
      }
    }
    // the long walk back
    if (this.called && o.out && !o.tOut) {
      const p = w.batter.root.position;
      const u = t - this.offAt;
      if (u > 0.5) {
        w.batter.face(PI * 1.22, 1 - Math.exp(-dt * 3));
        const y = w.batter.root.rotation.y;
        w.batter.put(p.x + Math.sin(y) * 1.42 * dt, p.z + Math.cos(y) * 1.42 * dt);
      } else w.batter.play("batidle", 0.4);
      if (u > 0.5) w.batter.play("batwalk", 0.3);
    }
    if (o.wide && t > 0.25) w.umpire.play("wide", 0.15);
    // a look at the umpire's signal
    const total = o.tDone + (o.out ? 0.9 : dead ? 1.1 : 0);
    if ((o.out || dead) && t > total - 1.75) {
      if (!this.cut) {
        this.cut = true;
        w.umpire.play(o.out ? "out" : o.six ? "six" : "four", 0.1);
        v.shoot(-0.45, 1.75, -7.9, -0.85, 1.35, -13.4, v.aspect < 1 ? 38 : 27, 1);
        v.focus(-0.85, -13.4);
        v.setBall(null);
        w.bowler.root.visible = w.partner.root.visible = false;
      }
    } else if (o.tOut && t > o.tOut - 0.75) {
      // side on to the stumps as the throw comes in
      const end = (this.thrown?.to.z ?? 1) > 0 ? 1 : -1;
      v.shoot(3.6, 1.35, end * 14.6, 0, 0.75, end * 9.1, v.aspect < 1 ? 46 : 34, this.side ? 1 - Math.exp(-real * 3) : 1);
      v.focus(0, end * 9);
      this.side = true;
    } else this.follow(t, o, real);
    if (t >= total) {
      this.stage = "done";
      this.ev.onDone(o);
    }
  }

  /** over the rope: into the crowd, or the boards */
  private beyond(i: number, dt: number, step: number) {
    const f = this.out!.flight!;
    if (!this.crowdRope) {
      const a = i * 3;
      const b = (i - 1) * 3;
      this.crowdRope = { p: { x: f.p[a], y: f.p[a + 1], z: f.p[a + 2] }, v: { x: (f.p[a] - f.p[b]) / STEP, y: (f.p[a + 1] - f.p[b + 1]) / STEP, z: (f.p[a + 2] - f.p[b + 2]) / STEP } };
    }
    const { p, v } = this.crowdRope;
    v.y -= 9.8 * step;
    p.x += v.x * step;
    p.y += v.y * step;
    p.z += v.z * step;
    const r = Math.hypot(p.x, p.z);
    if (p.y < 0.05) {
      p.y = 0.05;
      v.y *= -0.4;
    }
    if (r > 69.6 && p.y < 1.05) {
      // the boards stop it
      v.x *= -0.25;
      v.z *= -0.25;
      p.x *= 69.5 / r;
      p.z *= 69.5 / r;
      sound.bounce(0.5);
    }
    // in among the seats
    const seat = r < 77 ? -1 : r < 101 ? 1.9 + ((r - 77) * 11.7) / 24 : 100;
    this.view.setBall(dt > 3 || p.y < seat ? null : p, true);
  }

  private withBall(fd: NonNullable<Outcome["fielding"]>, t: number, o: Outcome) {
    const a = this.actor(fd.who);
    const v = this.view;
    if (fd.caught) {
      a.grip(this.hand);
      if (fd.who !== 10) this.hand.y += 0.05;
      v.setBall(this.hand);
      if (!this.fieldActs.has(100)) {
        this.fieldActs.set(100, "x");
        sound.glove();
      }
      if (t > fd.t + 0.85 && fd.who < 9) a.play("joy", 0.3);
      return;
    }
    const hold = fd.t + (fd.dropped ? 1.5 : 0);
    if (fd.dropped && t < hold) {
      // spilled: it drops at their feet
      const u = Math.min(1, (t - fd.t) / 0.45);
      this.pos.x = fd.at.x + 0.7 * u;
      this.pos.z = fd.at.z + 0.4 * u;
      this.pos.y = Math.max(0.04, fd.at.y * (1 - u * u));
      v.setBall(this.pos);
      return;
    }
    if (fd.who === 10) {
      v.setBall(null);
      return;
    }
    if (!this.thrown) {
      const end = Math.hypot(fd.at.x, fd.at.z - STUMPS) < Math.hypot(fd.at.x, fd.at.z + STUMPS) ? 1 : -1;
      const t0 = hold + 0.34 + this.moves.get("throw")!.hit;
      this.thrown = { from: { ...fd.at }, t0, t1: Math.max(t0 + 0.25, o.tBack), to: { x: 0.1, y: 0.9, z: end * (STUMPS + 0.4) }, lands: 0 };
    }
    const q = this.thrown;
    if (t < q.t0) {
      a.grip(this.hand);
      v.setBall(this.hand);
      if (t > hold + 0.34) a.play("throw", 0.14);
      if (t > hold + 0.2) a.face(Math.atan2(q.to.x - a.root.position.x, q.to.z - a.root.position.z), 0.16);
      Object.assign(q.from, { x: this.hand.x, y: this.hand.y, z: this.hand.z });
      return;
    }
    const u = (t - q.t0) / (q.t1 - q.t0);
    if (u >= 1) {
      v.setBall(null);
      if (!q.lands) {
        q.lands = 1;
        sound.glove();
      }
      return;
    }
    const T = q.t1 - q.t0;
    this.pos.x = q.from.x + (q.to.x - q.from.x) * u;
    this.pos.z = q.from.z + (q.to.z - q.from.z) * u;
    this.pos.y = q.from.y + (q.to.y - q.from.y) * u + 0.5 * 9.8 * T * T * u * (1 - u) * 0.8;
    v.setBall(this.pos, true);
  }

  /** move someone, their legs keeping up with the ground */
  private last = new Map<number, number>();
  private go(i: number, a: Actor, x: number, z: number, dt: number, legs: boolean) {
    const p = a.root.position;
    const v = dt > 0 ? Math.hypot(x - p.x, z - p.z) / dt : 0;
    const was = this.last.get(i) ?? 0;
    const s = was + (v - was) * ease(dt, 14);
    this.last.set(i, s);
    a.put(x, z);
    if (!legs) return;
    // a stride made for this speed; a little either side before changing, so it doesn't flicker
    const now = a.name === "jog" ? 0 : a.name === "run" ? 1 : a.name === "sprint" ? 2 : -1;
    const k = s < 3.8 + (now === 0 ? 0.35 : now > 0 ? -0.35 : 0) ? "jog" : s < 5.6 + (now === 2 ? -0.35 : now >= 0 ? 0.35 : 0) ? "run" : "sprint";
    a.play(k, 0.22, clamp(s / this.moves.get(k)!.speed, 0.5, 1.3));
  }
  /** fielders after the ball */
  private chase(t: number, o: Outcome, dead: boolean, dt: number) {
    const f = o.flight!;
    const fd = o.fielding;
    const w = this.view.who!;
    const react = 0.32;
    for (let n = 0; n < this.chasers.length; n++) {
      const i = this.chasers[n];
      const a = this.actor(i);
      const m = this.men[i];
      const mine = !dead && fd && fd.who === i;
      let tx: number;
      let tz: number;
      let at: number;
      if (mine) {
        // stop just short, so the hands meet it
        const d = Math.hypot(fd.at.x - m.x, fd.at.z - m.z) || 1;
        const s = Math.min(0.34, d);
        tx = fd.at.x - ((fd.at.x - m.x) / d) * s;
        tz = fd.at.z - ((fd.at.z - m.z) / d) * s;
        at = fd.t;
      } else {
        const e = Math.min(f.rope >= 0 ? f.rope : f.n, f.n) * 3;
        const d = Math.hypot(f.p[e] - m.x, f.p[e + 2] - m.z) || 1;
        const go = Math.max(0, Math.min(d - (dead ? 3.2 + n : 7 + n * 3), 5 * Math.max(0.1, (dead ? f.rope * STEP + 0.5 : fd!.t) - react)));
        tx = m.x + ((f.p[e] - m.x) / d) * go;
        tz = m.z + ((f.p[e + 2] - m.z) / d) * go;
        at = react + go / 5;
      }
      const far = Math.hypot(tx - m.x, tz - m.z);
      const T = Math.max(0.15, at - react);
      // flat out for the ball; the others ease up as they get near
      let u = clamp(mine ? closing(t - react, T, far > 3) : sprint(t - react, T, Math.min(0.7, T / 2), Math.min(0.9, T / 2)), 0, 1);
      if (t >= at) u = 1;
      const act = this.fieldActs.get(i);
      // turn to it first, then go
      if (far > 0.5 && t > 0.08 && t <= react) a.face(Math.atan2(tx - m.x, tz - m.z), ease(dt, 16));
      if (far > 0.5 && u > 0 && u < 1) {
        a.face(Math.atan2(tx - m.x, tz - m.z), ease(dt, 13));
        this.go(i, a, m.x + (tx - m.x) * u, m.z + (tz - m.z) * u, dt, !act);
      } else if (u >= 1 && !act) {
        a.put(tx, tz);
      } else if (u >= 1 && mine) {
        // the run carries them on a step
        const on = (act === "gather" ? 1.15 : Math.min(0.5, far * 0.09)) * (1 - Math.exp(-(t - at) / 0.24));
        if (act === "gather" && a.name === "gather") a.play("gather", 0, 1 - 0.45 * Math.min(1, (t - at) / 0.4));
        a.put(tx + ((tx - m.x) / (far || 1)) * on, tz + ((tz - m.z) / (far || 1)) * on);
      }
      if (u >= 1 && !act) {
        if (!mine) a.play("wait", 0.25);
      }
      if (mine && !act) {
        const how = i === 10 ? "take" : fd.at.y > 1.75 ? "catch" : fd.at.y > 0.6 ? "snag" : far > 3 ? "gather" : "pick";
        const lead = this.moves.get(how)!.hit;
        if (t >= fd.t - lead) {
          this.fieldActs.set(i, how);
          a.play(how, 0.14, 1, Math.max(0, t - (fd.t - lead)));
        }
      }
      if (mine && act !== "gather" && far < 3 && t > fd.t - 0.5 && t < fd.t + 0.2) {
        const p = Math.max(0, Math.min(f.n, Math.floor((t - 0.1) / STEP))) * 3;
        a.face(Math.atan2(f.p[p] - a.root.position.x, f.p[p + 2] - a.root.position.z) || 0, 0.2);
      }
    }
    // the rest turn to watch
    if (!o.out || t < (fd?.t ?? 0))
      w.field.forEach((a, i) => {
        if (this.chasers.includes(i)) return;
        a.face(Math.atan2(this.pos.x - a.root.position.x, this.pos.z - a.root.position.z), 0.06);
      });
    // the keeper comes up to the stumps for the throw
    if (fd && fd.who !== 10 && !dead && !o.out) {
      const u = smooth((t - 0.5) / 1.6);
      const k = this.men[10];
      const far = u > 0 && u < 1 && k.z > 13;
      this.go(10, w.keeper, k.x + (0.55 - k.x) * u, k.z + (STUMPS + 0.75 - k.z) * u, dt, far);
      if (far) w.keeper.face(PI, 1);
      else if (u >= 1) w.keeper.play(this.thrown && this.thrown.to.z > 0 && t > this.thrown.t1 - 0.3 ? "take" : "wait", 0.2);
    }
    if (w.bowler.name !== "bowl" && this.chasers.indexOf(9) < 0 && !o.out) w.bowler.face(Math.atan2(this.pos.x - BOWLER_AFTER.x, this.pos.z - BOWLER_AFTER.z), 0.08);
  }

  /** the batters cross */
  private running(t: number, o: Outcome, dt: number) {
    const w = this.view.who!;
    if (!o.flight || o.wide) return;
    if (!this.legs.length) return;
    if (t < this.legs[0].a) return;
    // they turn with the bat stretched over the line, so each run is a little short of the full pitch
    const END = CREASE - 0.9;
    let n = this.legs.length - 1;
    while (n > 0 && t < this.legs[n].a) n--;
    const leg = this.legs[n];
    const more = n < this.legs.length - 1;
    const T = o.four ? 1.9 : leg.b - leg.a;
    const u = sprint(t - leg.a, T, 0.45, o.four ? 0.9 : 0.3);
    const over = o.four ? 0 : smooth((t - leg.b) / 1.3) * (more ? 0 : 1.2);
    const across = smooth((t - this.legs[0].a) / 1.2);
    for (const [who, a, dir, x0, x1, z0] of [
      [20, w.batter, -1, this.bx, -1.15, this.bz],
      [21, w.partner, 1, WAIT_X, 1.25, -CREASE + 0.4 + this.back],
    ] as const) {
      const way = n % 2 === 0 ? dir : -dir;
      const from = n === 0 ? z0 : -way * END;
      const to = o.four ? from + way * 8.5 : way * END;
      const z = from + (to - from) * u + way * over;
      const p = a.root.position;
      const v = dt > 0 ? Math.abs(z - p.z) / dt : 0;
      const was = this.last.get(who) ?? 0;
      const s = was + (v - was) * ease(dt, 14);
      this.last.set(who, s);
      a.put(x0 + (x1 - x0) * across, z);
      a.face(way > 0 ? 0 : PI, ease(dt, 10));
      if (u < 1 || more) a.play("batrun", 0.22, clamp(s / this.moves.get("batrun")!.speed, 0.5, 1.3));
      else if (s > 0.35) a.play("batwalk", 0.25, clamp(s / 1.42, 0.5, 1.3));
      else a.play("batidle", 0.35);
    }
  }

  /* ---------------- cameras ---------------- */
  /** before and during the delivery */
  private camera(_n: number, k: number) {
    const v = this.view;
    const tall = v.aspect < 0.8;
    v.soft += ((this.set.youBat ? 1.1 : 0.7) - v.soft) * k;
    if (this.set.youBat) {
      // over the batter's shoulder
      const close = this.stage === "flight" || this.stage === "bowl" ? 1 : 0;
      v.shoot(0.12, tall ? 2.3 : 2.05, tall ? 14.6 : 14.1, 0.04, tall ? 1.12 : 1.0, -4, (tall ? 37 : 33) - close, k);
      v.focus(-0.2, 8.4);
    } else {
      // behind the bowler, following the run
      const z = this.stage === "wait" ? this.runFrom : this.stage === "run" ? this.runAt : MARK_Z + (this.stage === "bowl" ? this.t * 3 : 2);
      const back = tall ? 6 : 4.8;
      v.shoot(tall ? 0.6 : 0.3, tall ? 3.5 : 3, Math.min(z - back, -14), 0.15, 0.75, 6.5, this.stage === "wait" || this.stage === "run" ? (tall ? 40 : 34) : tall ? 27 : 24, k);
      v.focus(this.stage === "flight" ? -0.2 : 0.4, this.stage === "flight" ? 8.4 : clamp(z, -30, -9));
    }
  }
  /** after the stroke: from the same end, up and round after the ball */
  private follow(t: number, o: Outcome, real: number) {
    const v = this.view;
    const tall = v.aspect < 0.8;
    if (!o.flight) {
      if (this.bowled) v.shoot(this.set.youBat ? 0.5 : -0.4, 1.5, this.set.youBat ? 13.2 : 4.2, 0, 0.55, STUMPS - 0.6, tall ? 36 : 30, 1 - Math.exp(-real * 4));
      else this.camera(0, 1 - Math.exp(-real * 5));
      return;
    }
    const beyond = this.crowdRope?.p ?? this.pos;
    const f = o.flight;
    const fd = o.fielding;
    const caughtUp = fd && fd.who >= 0 && !o.four && !o.six && t > fd.t;
    // the shot's line, from the batter to where it ends up
    if (!this.line) {
      const e = (f.rope >= 0 ? f.rope : Math.min(f.n, Math.round((fd?.t ?? 2) / STEP))) * 3;
      const x = f.p[e] - this.bx;
      const z = f.p[e + 2] - 8.4;
      const n = Math.hypot(x, z) || 1;
      this.line = { x: x / n, z: z / n, n };
      this.turned = false;
    }
    const L = this.line;
    const s = this.set.youBat ? -1 : 1;
    if (t < 0.34 || L.n < 9) {
      // stay for the follow-through, only starting to turn
      this.camera(0, 1 - Math.exp(-real * 5));
      v.shoot(v.eye.x, v.eye.y, v.eye.z, beyond.x * 0.4, Math.max(0.7, beyond.y * 0.6), 8.4 + (beyond.z - 8.4) * 0.5, tall ? 46 : 38, 1 - Math.exp(-real * 2.2));
      v.focus(this.bx, 8.4);
      return;
    }
    v.soft *= Math.exp(-real * 6);
    // then up behind the shot, so the ball runs away up the picture towards the fielders
    const d = Math.hypot(beyond.x - this.bx, beyond.z - 8.4);
    const go = Math.max(0, d - 14) * 0.62;
    const cx = this.bx - L.x * 11 + L.x * go;
    const cz = 8.4 - L.z * 11 + L.z * go;
    const cy = 6.2 + Math.min(d, 60) * 0.075;
    const near = fd && fd.who >= 0 && !o.four && !o.six ? fd.who : this.chasers[0];
    const man = near !== undefined ? this.actor(near).root.position : null;
    let lx = beyond.x + L.x * 3;
    let lz = beyond.z + L.z * 3;
    if (man) {
      const m = caughtUp ? 0.5 : 0.36;
      lx += (man.x - lx) * m;
      lz += (man.z - lz) * m;
    }
    const ly = clamp(beyond.y * 0.75, 0.8, 26);
    let k = 1 - Math.exp(-real * 4.2);
    if (!this.turned) {
      this.turned = true;
      // round the back of the batter would be a dizzy swing: cut instead
      if (L.z * s < 0.25) k = 1;
    }
    v.shoot(cx, cy, cz, lx, ly, lz, tall ? 48 - Math.min(d, 60) * 0.18 : 36 - Math.min(d, 60) * 0.18, k);
    const who = o.fielding && o.fielding.who >= 0 && t > 1 ? this.actor(o.fielding.who).root.position : null;
    if (who && !o.four && !o.six) v.focus(who.x, who.z);
    else v.focus(this.bx, 8.4);
  }
}
export { HIT_Z, ROPE };
