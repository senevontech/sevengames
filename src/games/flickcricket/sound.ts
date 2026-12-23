/* Flick Cricket sound, made here from noise and tones (no files to fetch). Muting is remembered. */
const KEY = "senevon:flickcricket:sound";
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

/* the crowd: a low murmur that swells */
let hum: GainNode | null = null;
export function murmur(on: boolean) {
  if (!ctx || !out || !noise) return;
  if (!on) {
    hum?.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    return;
  }
  if (!hum) {
    hum = ctx.createGain();
    hum.gain.value = 0;
    hum.connect(out);
    for (const [f, q, v] of [
      [420, 0.7, 0.5],
      [950, 0.9, 0.3],
      [210, 0.6, 0.45],
    ]) {
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      s.playbackRate.value = 0.7 + f / 2400;
      const b = ctx.createBiquadFilter();
      b.type = "bandpass";
      b.frequency.value = f;
      b.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = v;
      // it breathes a little
      const l = ctx.createOscillator();
      l.frequency.value = 0.11 + f / 9000;
      const lg = ctx.createGain();
      lg.gain.value = v * 0.35;
      l.connect(lg).connect(g.gain);
      l.start();
      s.connect(b).connect(g).connect(hum);
      s.start(0, Math.random());
    }
  }
  hum.gain.setTargetAtTime(0.11, ctx.currentTime, 0.8);
}
/** a roar: 0 to 1 */
export function crowd(v: number) {
  if (!ctx || muted) return;
  burst({ type: "bandpass", f: 620, to: 520, q: 0.6, vol: 0.85 * v, len: 3.2, attack: 0.28, echo: 0.3 });
  burst({ type: "bandpass", f: 1350, to: 1000, q: 0.8, vol: 0.5 * v, len: 2.6, attack: 0.4, echo: 0.3 });
  burst({ type: "bandpass", f: 2500, to: 1900, q: 1.2, vol: 0.16 * v, len: 2, attack: 0.5 });
  for (let i = 0; i < 18 * v; i++) burst({ type: "bandpass", f: 1500 + Math.random() * 1600, q: 1.5, vol: 0.05 + Math.random() * 0.06, len: 0.05, at: 0.5 + Math.random() * 2.2 });
  if (v > 0.7) for (const f of [1900, 2300]) tone(f, f * 1.12, 0.035, 0.6, "sine", 0.5 + Math.random() * 0.8);
}
/** willow on leather */
export function crack(power: number, clean: boolean) {
  const v = 0.45 + power * 0.6;
  burst({ type: "highpass", f: 1700, vol: 0.5 * v, len: 0.028, echo: 0.5 });
  burst({ type: "bandpass", f: clean ? 1050 : 780, to: 420, q: 1.6, vol: 1.1 * v, len: 0.09, echo: 0.6 });
  tone(clean ? 520 : 390, 190, 0.6 * v, 0.08, "triangle", 0, 0.5);
  tone(165, 90, 0.5 * v, 0.1);
}
export const swish = (p: number) => burst({ type: "bandpass", f: 500, to: 1500 + p * 1200, q: 0.8, vol: 0.12 + p * 0.14, len: 0.17, attack: 0.07 });
export const bounce = (v: number) => {
  burst({ type: "lowpass", f: 700, to: 180, vol: 0.55 * v, len: 0.07 });
  tone(150, 70, 0.4 * v, 0.07);
};
export const release = () => burst({ type: "bandpass", f: 900, to: 1700, vol: 0.07, len: 0.16, attack: 0.05 });
export const glove = () => {
  burst({ type: "lowpass", f: 900, to: 200, vol: 0.7, len: 0.07, echo: 0.2 });
  tone(210, 90, 0.35, 0.07);
};
export const wickets = () => {
  for (const [f, at] of [
    [940, 0],
    [1210, 0.035],
    [800, 0.08],
    [1080, 0.16],
    [700, 0.27],
  ]) {
    tone(f, f * 0.7, 0.35, 0.09, "triangle", at, 0.5);
    burst({ type: "bandpass", f: f * 1.7, q: 2, vol: 0.5, len: 0.06, at, echo: 0.4 });
  }
};
let foot = -1;
/** the run-up's footfalls */
export function steps(t: number, speed: number) {
  const n = Math.floor(t * speed * 0.62);
  if (n === foot) return;
  foot = n;
  burst({ type: "lowpass", f: 420, to: 130, vol: 0.2, len: 0.07 });
}
export const click = () => tone(640, 520, 0.12, 0.05, "triangle");
export const coin = () => [2100, 2650, 2380].forEach((f, i) => tone(f, f, 0.12, 0.5, "sine", i * 0.05, 0.4));
export const won = () => [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.2, 0.5, "triangle", i * 0.11, 0.4));
export const lost = () => [330, 294, 247].forEach((f, i) => tone(f, f * 0.98, 0.18, 0.6, "triangle", i * 0.17, 0.4));
