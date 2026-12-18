/* Ridgeway sound: an engine note that follows the wheel speed and the throttle (synthesised, so
   it can rev smoothly) and recorded effects from Kenney's CC0 packs. Muting is remembered. */
import type { RunEvent } from "./run";

const KEY = "senevon:ridgeway:sound";
const BASE = "/games/ridgeway/sfx/";
const NAMES = ["coin", "bigcoin", "fuel", "land", "crash", "finish", "click"] as const;
type Name = (typeof NAMES)[number];

let muted = (() => {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
})();
export const isMuted = () => muted;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<Name, AudioBuffer>();
let motor: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;

/** call from a tap: starts audio and loads the effects */
export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(ctx.destination);
      const a = ctx;
      for (const n of NAMES)
        void fetch(`${BASE}${n}.mp3`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
          .then((b) => a.decodeAudioData(b))
          .then((b) => buffers.set(n, b))
          .catch(() => {}); // silent without it
    }
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    /* no audio on this device */
  }
}

export function setMuted(on: boolean) {
  muted = on;
  try {
    localStorage.setItem(KEY, on ? "off" : "on");
  } catch {
    /* private mode */
  }
  if (master && ctx) master.gain.setTargetAtTime(on ? 0 : 0.7, ctx.currentTime, 0.03);
}

export function play(n: Name, vol = 1, rate = 1) {
  const b = buffers.get(n);
  if (!ctx || !master || !b || muted) return;
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(g).connect(master);
  s.start();
}

let lastCoin = 0;
let coinStep = 0;
export function sfx(e: RunEvent, v = 0) {
  if (e === "coin" || e === "bigcoin") {
    // a run of coins climbs in pitch
    const now = performance.now();
    coinStep = now - lastCoin < 500 ? Math.min(10, coinStep + 1) : 0;
    lastCoin = now;
    play(e, e === "coin" ? 0.45 : 0.7, 1 + coinStep * 0.04);
  } else if (e === "land") play("land", Math.min(0.8, v / 14));
  else if (e === "fuel") play("fuel", 0.8);
  else if (e === "flip") play("bigcoin", 0.9, 1.2);
  else if (e === "lowfuel") play("click", 0.9, 0.6);
  else if (e === "crash") {
    play("crash", 1);
    play("land", 1, 0.7);
  }
  else if (e === "empty") play("click", 0.9, 0.5);
  else if (e === "finish") play("finish", 0.9);
}

/** rev 0..1 (wheel speed against top speed) and throttle 0..1 */
export function engine(rev: number, throttle: number) {
  if (!ctx || !master) return;
  if (!motor) {
    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    a.type = "sawtooth";
    b.type = "square";
    f.type = "lowpass";
    g.gain.value = 0;
    a.connect(f);
    b.connect(f);
    f.connect(g).connect(master);
    a.start();
    b.start();
    motor = { a, b, f, g };
  }
  const t = ctx.currentTime;
  // three gears: the pitch climbs, drops back, climbs again
  const r = Math.min(1, Math.max(0, rev)) * 3;
  const gear = Math.min(2, Math.floor(r));
  const hz = 34 + (r - gear) * 42 + gear * 12 + throttle * 8;
  motor.a.frequency.setTargetAtTime(hz, t, 0.05);
  motor.b.frequency.setTargetAtTime(hz * 0.502, t, 0.05);
  motor.f.frequency.setTargetAtTime(180 + throttle * 420 + rev * 500, t, 0.06);
  motor.g.gain.setTargetAtTime(0.05 + throttle * 0.07, t, 0.06);
}

export function stopEngine() {
  if (!motor || !ctx) return;
  const m = motor;
  motor = null;
  m.g.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
  m.a.stop(ctx.currentTime + 0.4);
  m.b.stop(ctx.currentTime + 0.4);
}
