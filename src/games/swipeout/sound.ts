/* Swipeout sounds: tiny synthesised blips (Web Audio), nothing to download. */
const KEY = "senevon:swipeout:muted";
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
})();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(KEY, m ? "1" : "0");
  } catch {
    /* not remembered */
  }
}

function ac() {
  if (muted) return null;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(f0: number, f1: number, dur: number, type: OscillatorType = "sine", vol = 0.18, delay = 0) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  jump: () => tone(320, 620, 0.14, "triangle", 0.12),
  land: () => tone(140, 70, 0.08, "sine", 0.1),
  hit: () => tone(220, 60, 0.22, "square", 0.12),
  bump: () => tone(180, 120, 0.07, "triangle", 0.1),
  door: () => tone(500, 200, 0.12, "sawtooth", 0.07),
  fall: () => tone(700, 90, 0.6, "sine", 0.12),
  cp: () => {
    tone(660, 660, 0.12, "triangle", 0.14);
    tone(990, 990, 0.18, "triangle", 0.14, 0.12);
  },
  beep: (go = false) => tone(go ? 880 : 520, go ? 880 : 520, go ? 0.35 : 0.14, "square", 0.08),
  finish: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, "triangle", 0.13, i * 0.11)),
};
