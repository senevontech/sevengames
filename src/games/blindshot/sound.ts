/* Blindshot sound, made here from noise and tones (no files to fetch). Muting is remembered. */
import type { Weapon, Zone } from "./config";

const KEY = "senevon:blindshot:sound";
let muted = (() => {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
})();
export const isMuted = () => muted;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let hall: ConvolverNode | null = null;

/** call from a tap */
export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 0.8;
      const c = ctx.createDynamicsCompressor();
      out.connect(c).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // the open yard: a short, dark echo
      hall = ctx.createConvolver();
      const ir = ctx.createBuffer(2, ctx.sampleRate * 1.4, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const x = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < x.length; i++) {
          lp += ((Math.random() * 2 - 1) * Math.exp((-i / x.length) * 6) - lp) * 0.25;
          x[i] = lp;
        }
      }
      hall.buffer = ir;
      hall.connect(out);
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
  if (out && ctx) out.gain.setTargetAtTime(on ? 0 : 0.8, ctx.currentTime, 0.03);
}

type Burst = { type: BiquadFilterType; f: number; to?: number; q?: number; vol: number; len: number; at?: number; attack?: number; echo?: number };
function burst({ type, f, to, q = 0.7, vol, len, at = 0, attack = 0.002, echo = 0 }: Burst) {
  if (!ctx || !out || !noise || muted) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.Q.value = q;
  b.frequency.setValueAtTime(f, t);
  if (to) b.frequency.exponentialRampToValueAtTime(to, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(b).connect(g).connect(out);
  if (echo && hall) {
    const e = ctx.createGain();
    e.gain.value = echo;
    g.connect(e).connect(hall);
  }
  s.start(t, Math.random());
  s.stop(t + len + 0.05);
}
function tone(f: number, to: number, vol: number, len: number, type: OscillatorType = "sine", at = 0, echo = 0) {
  if (!ctx || !out || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  if (echo && hall) {
    const e = ctx.createGain();
    e.gain.value = echo;
    g.connect(e).connect(hall);
  }
  o.start(t);
  o.stop(t + len + 0.02);
}

export function shot(k: Weapon["key"], far = false) {
  const v = far ? 0.6 : 1;
  if (k === "spear") burst({ type: "bandpass", f: 300, to: 900, vol: 0.5 * v, len: 0.35, attack: 0.08 });
  else if (k === "bow") {
    tone(190, 90, 0.5 * v, 0.16, "triangle");
    burst({ type: "bandpass", f: 1500, to: 3200, vol: 0.25 * v, len: 0.25, attack: 0.02 });
  } else {
    const big = k === "rifle";
    burst({ type: "highpass", f: 900, vol: 0.9 * v, len: 0.06, echo: 0.8 });
    burst({ type: "lowpass", f: big ? 2400 : 3200, to: 160, vol: 1.4 * v, len: big ? 0.42 : 0.24, echo: 1.4 });
    tone(big ? 130 : 170, 38, 1.1 * v, big ? 0.3 : 0.18, "sine", 0, 0.8);
    if (big) {
      // working the bolt
      for (const at of [0.55, 0.72]) burst({ type: "bandpass", f: 2600, q: 3, vol: 0.22 * v, len: 0.05, at });
    }
  }
}
export function struck(k: Weapon["key"], near = false) {
  const v = near ? 1 : 0.7;
  tone(k === "spear" ? 120 : 210, 60, 0.6 * v, 0.14, "triangle");
  burst({ type: "bandpass", f: 700, to: 260, q: 1, vol: 0.7 * v, len: 0.16, echo: 0.3 });
  burst({ type: "highpass", f: 2600, vol: 0.18 * v, len: 0.12, at: 0.02 });
}
export function wound(z: Zone) {
  burst({ type: "lowpass", f: 420, to: 120, vol: 1.1, len: 0.16 });
  if (z === "head") tone(880, 660, 0.25, 0.5, "sine", 0.03);
}
export const rustle = () => {
  for (let i = 0; i < 5; i++) burst({ type: "bandpass", f: 1500 + Math.random() * 1400, q: 0.8, vol: 0.12 + Math.random() * 0.1, len: 0.11, at: i * 0.13 + Math.random() * 0.05, attack: 0.03 });
};
export const step = () => burst({ type: "lowpass", f: 500, to: 160, vol: 0.35, len: 0.09 });
export const click = () => tone(640, 520, 0.12, 0.05, "triangle");
export const tick = () => tone(980, 980, 0.12, 0.04, "square");
export const won = () => [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.22, 0.5, "triangle", i * 0.11, 0.4));
export const lost = () => [330, 294, 247].forEach((f, i) => tone(f, f * 0.98, 0.2, 0.6, "triangle", i * 0.17, 0.4));
