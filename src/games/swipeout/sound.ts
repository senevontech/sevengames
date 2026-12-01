/* Swipeout sounds: funny synthesized Web Audio blips, boings, bonks, splashes & turbo cues. */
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

const lastPlayed = new Map<string, number>();
function canPlay(tag: string, cdMs = 65) {
  const now = performance.now();
  const prev = lastPlayed.get(tag) ?? 0;
  if (now - prev < cdMs) return false;
  lastPlayed.set(tag, now);
  return true;
}

function tone(f0: number, f1: number, dur: number, type: OscillatorType = "sine", vol = 0.16, delay = 0) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(25, f0), t);
  o.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noiseBurst(dur: number, filterHz: number, vol = 0.14, delay = 0) {
  const c = ac();
  if (!c) return;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const flt = c.createBiquadFilter();
  flt.type = "bandpass";
  flt.frequency.value = filterHz;
  flt.Q.value = 1.4;
  const g = c.createGain();
  const t = c.currentTime + delay;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(flt).connect(g).connect(c.destination);
  src.start(t);
}

export const sfx = {
  jump: () => canPlay("jump", 60) && tone(310, 660, 0.13, "triangle", 0.12),
  land: () => canPlay("land", 70) && tone(150, 75, 0.075, "sine", 0.09),
  hit: () => {
    if (!canPlay("hit", 90)) return;
    tone(240, 58, 0.2, "square", 0.11);
    tone(420, 140, 0.12, "triangle", 0.08);
  },
  bonk: () => {
    if (!canPlay("bonk", 90)) return;
    // hollow rubber cartoon bonk!
    tone(360, 135, 0.11, "sine", 0.18);
    tone(520, 260, 0.07, "triangle", 0.1, 0.02);
  },
  boing: () => {
    if (!canPlay("boing", 90)) return;
    // springy pinball boing
    tone(240, 780, 0.14, "sine", 0.15);
    tone(680, 420, 0.11, "triangle", 0.11, 0.07);
    tone(420, 620, 0.1, "sine", 0.09, 0.15);
  },
  spring: () => {
    if (!canPlay("spring", 120)) return;
    tone(210, 980, 0.24, "sine", 0.16);
    tone(420, 1280, 0.2, "triangle", 0.1, 0.04);
  },
  boost: () => {
    if (!canPlay("boost", 220)) return;
    tone(380, 760, 0.1, "sawtooth", 0.07);
    tone(560, 1120, 0.14, "triangle", 0.1, 0.05);
  },
  slime: () => {
    if (!canPlay("slime", 260)) return;
    tone(190, 95, 0.12, "sine", 0.11);
    tone(130, 240, 0.09, "sine", 0.09, 0.05);
  },
  bump: () => canPlay("bump", 85) && tone(185, 125, 0.07, "triangle", 0.09),
  door: () => canPlay("door", 90) && tone(520, 190, 0.12, "sawtooth", 0.07),
  fall: () => {
    if (!canPlay("fall", 250)) return;
    tone(680, 110, 0.55, "sine", 0.11);
    noiseBurst(0.28, 720, 0.16, 0.25); // comical wipeout splash!
  },
  cp: () => {
    tone(660, 660, 0.11, "triangle", 0.14);
    tone(990, 990, 0.18, "triangle", 0.14, 0.11);
  },
  beep: (go = false) => tone(go ? 880 : 520, go ? 880 : 520, go ? 0.34 : 0.14, "square", 0.08),
  finish: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, "triangle", 0.13, i * 0.1)),
};
