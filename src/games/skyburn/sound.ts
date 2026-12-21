/* Skyburn sound: each burn is a roar of shaped noise (synthesised, so it follows the timing and the
   air outside: it thins to a hiss in space), and recorded effects from Kenney's CC0 packs. Muting is
   remembered. */
import type { RunEvent } from "./run";

const KEY = "senevon:skyburn:sound";
const BASE = "/games/skyburn/sfx/";
const NAMES = ["click", "coin", "bigcoin", "pickup", "warning", "finish", "hit", "boom", "zone", "overdrive", "stage"] as const;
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

/** call from a tap: starts audio and loads the effects */
export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(ctx.destination);
      // two seconds of brown-ish noise for the engine
      const n = ctx.sampleRate * 2;
      noise = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < n; i++) {
        last = (last + 0.06 * (Math.random() * 2 - 1)) / 1.06;
        d[i] = last * 3.2;
      }
      const a = ctx;
      for (const nm of NAMES)
        void fetch(`${BASE}${nm}.mp3`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
          .then((b) => a.decodeAudioData(b))
          .then((b) => buffers.set(nm, b))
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

/** a burn: power 0..1.3 (the timing), air 0..1 (thick at the ground, none in space) */
export function roar(power: number, air: number, long = 0.6) {
  if (!ctx || !master || !noise || muted) return;
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  s.loopStart = Math.random();
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 260 + 900 * air + 300 * power;
  f.Q.value = 0.8;
  const g = ctx.createGain();
  const peak = (0.16 + 0.22 * power) * (0.35 + 0.65 * air);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.04);
  g.gain.setTargetAtTime(peak * 0.7, t + 0.08, 0.15);
  g.gain.setTargetAtTime(0.0001, t + long, 0.12);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random());
  s.stop(t + long + 0.8);
}

let lastCoin = 0;
let coinStep = 0;
export function sfx(e: RunEvent, v = 0) {
  if (e === "coin") {
    // a run of coins climbs in pitch
    const now = performance.now();
    coinStep = now - lastCoin < 450 ? Math.min(10, coinStep + 1) : 0;
    lastCoin = now;
    play(v > 1 ? "bigcoin" : "coin", v > 1 ? 0.7 : 0.4, 1 + coinStep * 0.04);
  } else if (e === "cell") play("pickup", 0.8);
  else if (e === "stage") play("stage", 0.9, 0.8);
  else if (e === "empty") play("click", 0.8, 0.5);
  else if (e === "hit") play("hit", 0.9);
  else if (e === "overheat") play("warning", 0.8);
  else if (e === "overdrive") play("overdrive", 0.7);
  else if (e === "planet") {
    play("overdrive", 0.9, 0.85);
    play("finish", 0.7);
    roar(1.3, 0.35, 1.6);
  } else if (e === "zone") play("zone", 0.55);
  else if (e === "apogee") play("finish", 0.8);
  else if (e === "destroyed") play("boom", 1);
}
