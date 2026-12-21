/* Touchdown sound: the engine is a rumble made here from noise (felt through the lander's frame,
   so it is low and muffled), with recorded effects from Kenney's CC0 packs. Muting is remembered. */
import type { RunEvent } from "./run";

const KEY = "senevon:touchdown:sound";
const BASE = "/games/touchdown/sfx/";
const NAMES = ["click", "land", "crash", "finish", "warning", "pickup"] as const;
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
let noise: AudioBuffer | null = null;
const buffers = new Map<Name, AudioBuffer>();
let motor: { src: AudioBufferSourceNode; lo: BiquadFilterNode; g: GainNode; hiss: GainNode } | null = null;

/** call from a tap: starts audio and loads the effects */
export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let b = 0;
      for (let i = 0; i < d.length; i++) {
        // brown-ish noise: a rumble rather than a hiss
        b = (b + (Math.random() * 2 - 1) * 0.08) * 0.985;
        d[i] = b * 3;
      }
      const a = ctx;
      for (const n of NAMES)
        void fetch(`${BASE}${n}.mp3`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
          .then((buf) => a.decodeAudioData(buf))
          .then((buf) => buffers.set(n, buf))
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

/** a burst of filtered noise (vapour jets) */
function hiss(vol: number, len: number) {
  if (!ctx || !master || !noise || muted) return;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 900;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.2);
  g.gain.linearRampToValueAtTime(0, t + len);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random());
  s.stop(t + len + 0.05);
}

let lastJet = 0;
export function sfx(e: RunEvent, v = 0) {
  if (e === "touch") play("land", Math.min(0.9, 0.25 + v / 6), 0.8);
  else if (e === "landed") play("finish", 0.9);
  else if (e === "crash") {
    play("crash", 1);
    play("land", 1, 0.6);
  } else if (e === "lowfuel") play("warning", 0.8);
  else if (e === "empty") play("warning", 0.9, 0.7);
  else if (e === "offzone") play("click", 0.8, 0.6);
  else if (e === "site") play("pickup", 0.8);
  else if (e === "jet") {
    const now = performance.now();
    if (now - lastJet > 1500) {
      lastJet = now;
      hiss(0.35, 1.6);
    }
  }
}

/** the engine: throttle 0..1 */
export function engine(throttle: number) {
  if (!ctx || !master || !noise) return;
  if (!motor) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const lo = ctx.createBiquadFilter();
    lo.type = "lowpass";
    lo.frequency.value = 200;
    lo.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0;
    const hi = ctx.createBiquadFilter();
    hi.type = "bandpass";
    hi.frequency.value = 1400;
    hi.Q.value = 0.6;
    const hissG = ctx.createGain();
    hissG.gain.value = 0;
    src.connect(lo).connect(g).connect(master);
    src.connect(hi).connect(hissG).connect(master);
    src.start();
    motor = { src, lo, g, hiss: hissG };
  }
  const t = ctx.currentTime;
  const k = Math.min(1, Math.max(0, throttle));
  motor.lo.frequency.setTargetAtTime(120 + k * 380, t, 0.05);
  motor.g.gain.setTargetAtTime(k * 0.9, t, 0.05);
  motor.hiss.gain.setTargetAtTime(k * 0.05, t, 0.05);
}

export function stopEngine() {
  if (!motor || !ctx) return;
  const m = motor;
  motor = null;
  m.g.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
  m.hiss.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
  m.src.stop(ctx.currentTime + 0.4);
}
