/* Skyburn's drawing: the sky darkening with height, the launch site falling away, clouds rushing past,
   the Earth curving below and then a globe, the Moon; the rocket with its stages, plume and smoke;
   the timing ring; what's on the track. Canvas 2D, from the Blender renders in art/. */
import { GAUGE_BAND, OVERDRIVE_AT, R_EARTH, PLANETS, ZONES, air, planet, scrollSpeed, type ThingKind } from "./config";
import type { Run, Thing } from "./run";
import { CLOUDS, LAND, LIMB_HORIZON, art, padMeta, rocketMeta, stageArt, worldR } from "./art";
import { capDpr, isLite } from "../../lib/perf";

type G = CanvasRenderingContext2D;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ---------- keeping the frame rate ---------- */

/* Nobody can know beforehand what a device can paint. `pace` watches the time between frames and,
   when they keep coming late, takes the picture down a step: fewer pixels first, then no smoke. */
const STEPS = [
  { dpr: 2, effects: 1 },
  { dpr: 1.5, effects: 1 },
  { dpr: 1.25, effects: 1 },
  { dpr: 1, effects: 1 },
  { dpr: 1, effects: 0 },
  { dpr: 0.75, effects: 0 },
];
let step = 0;
let effects = 1;
let seen = 0;
let late = 0;
let total = 0;
let above = 0;
let settled = false;
let back = -1;
let trial = false;

/** device pixels per CSS pixel to paint with right now */
export const quality = () => Math.min(capDpr(2), STEPS[step].dpr);

/** tell it about every frame while flying (ms since the one before); true = the quality changed */
export function pace(ms: number) {
  if (settled || ms > 250) return false;
  seen++;
  total += ms;
  if (ms > 21) late++;
  if (seen < 45 && (total < 1200 || seen < 6)) return false;
  const mean = total / seen;
  const slow = late > seen * 0.3;
  seen = late = total = 0;
  if (trial) {
    trial = false;
    if (mean < above * 1.15) {
      settled = true;
      return false;
    }
    step = back;
    effects = STEPS[step].effects;
    return true;
  }
  if (!slow) return false;
  const gained = mean < above * 0.93;
  above = mean;
  if (step >= 3 && back < 0 && !gained) {
    back = step;
    trial = true;
    step = 0;
  } else if (step === STEPS.length - 1) return false;
  else {
    const now = quality();
    do step++;
    while (step < STEPS.length - 1 && quality() === now && STEPS[step].effects === effects);
  }
  effects = STEPS[step].effects;
  return true;
}
const rich = () => effects > 0 && !isLite();

/* ---------- the view ---------- */

/** pixels per track unit, where the rocket sits, and pixels per metre near the rocket */
export function view(w: number, h: number) {
  return { U: Math.min(w * 0.94, h / 2.15), x0: w / 2, y0: h * 0.66 };
}

/* ---------- sky ---------- */

// colours of the sky at the zenith and near the horizon, by altitude (m)
const SKY: [number, [number, number, number], [number, number, number]][] = [
  [0, [58, 120, 200], [184, 214, 240]],
  [6_000, [40, 96, 186], [150, 192, 236]],
  [18_000, [16, 48, 120], [86, 140, 210]],
  [40_000, [6, 18, 58], [36, 76, 150]],
  [75_000, [2, 5, 20], [12, 30, 74]],
  [120_000, [0, 0, 4], [3, 7, 20]],
];
function skyAt(h: number) {
  let i = 0;
  while (i + 1 < SKY.length && h > SKY[i + 1][0]) i++;
  const a = SKY[i];
  const b = SKY[Math.min(SKY.length - 1, i + 1)];
  const t = a === b ? 0 : smooth(a[0], b[0], h);
  const c = (x: [number, number, number], y: [number, number, number]) => `rgb(${x.map((v, k) => Math.round(mix(v, y[k], t))).join(",")})`;
  return [c(a[1], b[1]), c(a[2], b[2])];
}

let stars: { x: number; y: number; r: number; a: number }[] = [];
function starField() {
  if (stars.length) return stars;
  let s = 12345;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  stars = Array.from({ length: 220 }, () => ({ x: r(), y: r(), r: 0.4 + r() * r() * 1.6, a: 0.3 + r() * 0.7 }));
  return stars;
}

function drawSky(g: G, h: number, w: number, hh: number, t: number, scroll = 0, pxs = 0) {
  const [top, low] = skyAt(h);
  const gr = g.createLinearGradient(0, 0, 0, hh);
  gr.addColorStop(0, top);
  gr.addColorStop(1, low);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, hh);
  drawStars(g, h, w, hh, t, scroll, pxs);
}

/** stars in three depths sliding down past the rocket (scroll: pixels the track has moved; pxs:
 *  its speed now, px/s): far ones creep, near ones streak when you're fast */
function drawStars(g: G, h: number, w: number, hh: number, t: number, scroll: number, pxs: number) {
  const sa = smooth(25_000, 90_000, h);
  if (sa <= 0) return;
  g.save();
  g.fillStyle = "#fff";
  g.strokeStyle = "#fff";
  const list = starField();
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const k = STAR_DEPTH[i % 3];
    const y = (((s.y * hh + scroll * k) % hh) + hh) % hh;
    const len = pxs * k * 0.06;
    g.globalAlpha = sa * s.a * (0.85 + 0.15 * Math.sin(t * 2 + s.x * 40));
    if (len > 1.5) {
      g.lineWidth = s.r;
      g.beginPath();
      g.moveTo(s.x * w, y);
      g.lineTo(s.x * w, y - len);
      g.stroke();
    } else g.fillRect(s.x * w, y, s.r, s.r);
  }
  g.restore();
}
const STAR_DEPTH = [0.03, 0.08, 0.18];

/** a few numbers from one whole number: the same slot always gets the same cloud */
function hash(i: number, j: number) {
  let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(j + 0x632be5ab, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x27d4eb2d);
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

/* ---------- the ground, the Earth, the Moon ---------- */

/** the launch site: the pad (its deck at deckY) and the field beside it, repeated sideways */
function drawLaunchSite(g: G, w: number, hh: number, deckY: number, mPx: number) {
  const k = mPx / padMeta.ppm;
  const grassY = deckY + PAD_DECK * mPx;
  const field = art("pad/field");
  const fieldTop = grassY - padMeta.fieldGround * k;
  if (fieldTop - 10 > hh) return;
  if (field) {
    const fw = field.width * k;
    const fh = field.height * k;
    for (let x = w / 2 - fw * Math.ceil(w / 2 / fw + 0.5); x < w; x += fw) g.drawImage(field, x, fieldTop, fw + 1, fh);
    // nearer ground: the grass from the foot of the lowest land picture
    const y = fieldTop + fh - 1;
    g.fillStyle = "#5f7a30";
    g.fillRect(0, y, w, hh);
    const near = art("land/land0");
    if (near && y < hh) g.drawImage(near, 0, LAND.h * 0.5, LAND.w, LAND.h * 0.5, 0, y, w, Math.max(120, hh - y));
  } else {
    g.fillStyle = "#5d6b3a";
    g.fillRect(0, fieldTop, w, hh);
  }
  const pad = art("pad/pad");
  if (pad) g.drawImage(pad, w / 2 - padMeta.deck[0] * k, deckY - padMeta.deck[1] * k, pad.width * k, pad.height * k);
}
/** the deck stands this high over the field (m) */
const PAD_DECK = 3;

/** from the deck to just above the field's far edge, where the horizon is at launch (px, up is less) */
const fieldAbove = (mPx: number) => PAD_DECK * mPx - (padMeta.fieldGround * mPx) / padMeta.ppm - 16;

/** the horizon on screen: at the field's edge at launch, then the view tips down over the land, and
 *  back up as the land becomes the curve of the Earth */
function horizonAt(h: number, hh: number, launchY: number) {
  const up = mix(launchY, hh * 0.5, smooth(0, 700, h));
  return mix(mix(up, hh * 0.8, smooth(9_000, 48_000, h)), hh * 0.86, smooth(48_000, 300_000, h));
}

/** the land: a point on it lies (height / distance) below the horizon, so each picture is stretched
 *  down about the horizon as the rocket climbs, then the one from higher up takes over. Fields,
 *  woods and rivers slide down the screen and away. */
function drawLand(g: G, h: number, w: number, hh: number, horizon: number) {
  const gone = 1 - smooth(13_000, 24_000, h);
  if (gone <= 0) return;
  const eye = h + 14;
  const H = LAND.heights;
  let i = 0;
  while (i + 1 < H.length && eye >= H[i + 1]) i++;
  const lw = Math.max(w * 1.02, hh * 0.86);
  const k = lw / LAND.w;
  const one = (n: number, alpha: number) => {
    const im = art(`land/land${n}`);
    if (!im || alpha <= 0) return;
    const sy = (k * eye) / H[n];
    // only the part that shows
    const sw = Math.min(LAND.w, w / k);
    const sh = Math.min(LAND.h - LAND.horizon, (hh - horizon) / sy + 2);
    g.globalAlpha = gone * alpha;
    g.drawImage(im, (LAND.w - sw) / 2, LAND.horizon, sw, sh, w / 2 - (sw * k) / 2, horizon, sw * k, sh * sy);
    if (n === 0 && horizon + sh * sy < hh) {
      g.fillStyle = "#6c8636";
      g.fillRect(0, horizon + sh * sy - 1, w, hh);
    }
  };
  one(i, 1);
  if (i + 1 < H.length) one(i + 1, smooth(0.64, 0.97, eye / H[i + 1]));
  g.globalAlpha = 1;
}

/** the Earth below: its limb seen from low up, then a globe that shrinks as you leave */
function drawEarth(g: G, h: number, w: number, hh: number, horizonY: number) {
  const limb = art("space/limb");
  const globe = art("space/earth");
  const fade = smooth(8_000, 15_000, h);
  if (fade <= 0) return;
  const toGlobe = smooth(240_000, 560_000, h);
  g.save();
  if (limb && toGlobe < 1) {
    // the horizon sinks from near the rocket to the foot of the screen, and curves more with height
    const lw = w * clamp(2.2 * Math.pow(300_000 / Math.max(h, 1), 0.35), 1.6, 6.5);
    const lh = (lw * limb.height) / limb.width;
    g.globalAlpha = fade * (1 - toGlobe);
    g.drawImage(limb, w / 2 - lw / 2, horizonY - lh * LIMB_HORIZON, lw, lh);
    g.fillStyle = "#1d3550";
    g.fillRect(0, horizonY - lh * LIMB_HORIZON + lh - 1, w, hh);
  }
  if (globe && toGlobe > 0) {
    // (it dwindles sooner than the real one would: the planets are nearer here too)
    const R = Math.min(w, hh * 0.62) * 0.8 * Math.pow(1_000_000 / Math.max(h, 1), 1.05);
    const d = R * 2 * 1.08; // the render has a little room round the globe
    const cy = hh * 0.9 + Math.max(0, R - hh * 0.32);
    g.globalAlpha = toGlobe;
    g.drawImage(globe, w / 2 - d / 2, cy - d / 2, d, d);
  }
  g.restore();
}

/* ---------- the worlds on the way out ---------- */

/** how big each one looms as you swing by, against the screen's width */
const LOOM: Record<string, number> = { moon: 0.52, mars: 0.56, jupiter: 0.95, saturn: 0.56, uranus: 0.6, neptune: 0.68, exo0: 0.6, exo1: 0.7, exo2: 0.56 };

function drawGlobe(g: G, pic: string, x: number, y: number, R: number, alpha: number) {
  const im = art(`worlds/${pic}`);
  if (!im || alpha <= 0) return;
  const d = R / worldR(pic);
  g.globalAlpha = alpha;
  g.drawImage(im, x - d / 2, y - d / 2, d, d);
  g.globalAlpha = 1;
}

/** which side each world passes on (1 = right). The sun is on the right, so the big banded ones
 *  pass on the left, with their lit side towards the rocket. */
const SIDE: Record<string, number> = { moon: 1, saturn: 1, neptune: 1, exo0: 1 };
const sideOf = (n: number) => SIDE[planet(n).pic] ?? -1;
const ROLL = 0.11;
/** seconds until the next world at this speed */
const etaOf = (run: Run) => (planet(run.worlds).at - run.h) / (Math.max(run.v, 30) * run.warp);

/** the next world ahead, growing as it nears until it fills one side of the sky; and the last one,
 *  falling away behind */
function drawWorlds(g: G, run: Run, w: number, hh: number, y0: number) {
  const W = Math.min(w, hh * 0.62);
  if (run.worlds > 0) {
    const n = run.worlds - 1;
    const p = planet(n);
    const s = sideOf(n);
    const t = run.clock - run.worldAt;
    const f = 1 / (1 + Math.pow(t * 0.75, 1.7));
    const near = LOOM[p.pic] * W;
    const R = mix(W * 0.07, near, f);
    // it lingers behind for the first half of the way to the next
    const left = 1 - smooth(0.3, 0.6, (run.h - p.at) / (planet(n + 1).at - p.at));
    drawGlobe(g, p.pic, w / 2 + s * mix(w * 0.27, near * 0.86, f), mix(hh * 0.8, y0 - hh * 0.05, f), R, left);
  }
  const p = planet(run.worlds);
  const s = sideOf(run.worlds);
  const seen = run.worlds ? smooth(1.5, 4, run.clock - run.worldAt) : smooth(250_000, 420_000, run.h);
  const f = Math.pow(1.6 / (1.6 + Math.max(0, etaOf(run))), 1.35);
  const near = LOOM[p.pic] * W;
  drawGlobe(g, p.pic, w / 2 + s * mix(w * 0.2, near * 0.86, f), mix(hh * 0.2, y0 - hh * 0.05, Math.pow(f, 0.8)), mix(W * 0.055, near, f), seen);
}

/** how far the sky rolls as the rocket swings round a world (rad) */
function swingRoll(run: Run) {
  const t = run.clock - run.worldAt;
  if (run.worlds > 0 && t < 4) return -sideOf(run.worlds - 1) * ROLL * Math.exp(-((t / 1.3) ** 2));
  return -sideOf(run.worlds) * ROLL * Math.exp(-((Math.max(0, etaOf(run)) / 1.3) ** 2));
}

/** the name of the world just reached and what it gave */
function drawArrival(g: G, run: Run, w: number, hh: number) {
  const t = run.clock - run.worldAt;
  if (!run.worlds || t > 3.4) return;
  const p = planet(run.worlds - 1);
  const a = smooth(0, 0.25, t) * (1 - smooth(2.6, 3.4, t));
  const y = hh * 0.35 - smooth(0, 0.5, t) * 8;
  g.save();
  g.globalAlpha = a;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.lineJoin = "round";
  g.strokeStyle = "rgba(4,8,20,0.75)";
  const title = p.name.replace("the ", "").toUpperCase();
  let px = Math.min(46, w * 0.115);
  g.font = `900 ${px}px system-ui, sans-serif`;
  px *= Math.min(1, (w * 0.88) / g.measureText(title).width);
  g.font = `900 ${px}px system-ui, sans-serif`;
  g.lineWidth = 7;
  g.strokeText(title, w / 2, y);
  g.fillStyle = "#fff";
  g.fillText(title, w / 2, y);
  g.font = "800 14px system-ui, sans-serif";
  g.lineWidth = 4;
  const gain = `Swing-by: +${p.boost.toLocaleString()} m/s · fuel · +${p.coins.toLocaleString()} coins`;
  g.strokeText(gain, w / 2, y + 24);
  g.fillStyle = "#ffd36a";
  g.fillText(gain, w / 2, y + 24);
  g.restore();
}

/* ---------- clouds ---------- */

/** depths of the cloud field (how fast a layer passes) and metres between its clouds */
const CLOUD_LAYERS = [
  { d: 0.07, gap: 300 },
  { d: 0.22, gap: 240 },
  { d: 0.45, gap: 210 },
  { d: 0.9, gap: 320 },
];
const CU = () => CLOUDS.filter((c) => c.startsWith("cu"));
const CI = () => CLOUDS.filter((c) => c.startsWith("ci"));

/** clouds from 1 to 13 km, layer upon layer, nearer ones rushing past faster; front = the near layer,
 *  drawn over the rocket */
function drawClouds(g: G, h: number, w: number, hh: number, y0: number, front: boolean) {
  if (h > 16_000 || h < 200) return;
  const cu = CU();
  const ci = CI();
  for (let L = 0; L < CLOUD_LAYERS.length; L++) {
    const { d, gap } = CLOUD_LAYERS[L];
    if (front !== d > 0.7) continue;
    // metres of climb that carry it across one screen: near clouds rush by, far ones drift
    const span = 260 + 1150 * Math.pow(1 - d, 1.5);
    const lo = h - ((hh - y0) / hh + 0.7) * span;
    const hi = h + (y0 / hh + 0.7) * span;
    for (let i = Math.floor(lo / gap); i <= Math.ceil(hi / gap); i++) {
      const q = (n: number) => hash(i, L * 16 + n);
      const alt = i * gap + (q(0) - 0.5) * gap * 0.8;
      const dens = smooth(800, 1700, alt) * (1 - smooth(10_500, 13_500, alt)) * (alt < 7_500 ? 0.85 : 0.55);
      if (q(1) > dens) continue;
      const list = (alt > 7_500 ? q(2) < 0.75 : q(2) < 0.08) ? ci : cu;
      const im = art(`clouds/${list[Math.floor(q(3) * list.length)]}`);
      if (!im) continue;
      const cw = w * (0.5 + q(4) * 0.7) * (0.45 + d);
      const ch = (cw * im.height) / im.width;
      const y = y0 - ((alt - h) / span) * hh;
      if (y - ch > hh || y + ch < 0) continue;
      const x = w / 2 + (q(5) * 1.7 - 0.85) * w;
      g.globalAlpha = front ? 0.72 : clamp(0.5 + d);
      if (q(6) < 0.5) {
        g.save();
        g.translate(x, 0);
        g.scale(-1, 1);
        g.drawImage(im, -cw / 2, y - ch / 2, cw, ch);
        g.restore();
      } else g.drawImage(im, x - cw / 2, y - ch / 2, cw, ch);
    }
  }
  g.globalAlpha = 1;
}

/** high thin haze (stratosphere, mesosphere): faint veils sliding by behind the rocket */
function drawHaze(g: G, h: number, w: number, hh: number, scroll: number) {
  const band = smooth(11_000, 16_000, h) * (1 - smooth(60_000, 88_000, h));
  if (band <= 0) return;
  const ci = CI();
  const P = hh * 1.9;
  for (let i = 0; i < 5; i++) {
    const im = art(`clouds/${ci[i % ci.length]}`);
    if (!im) continue;
    const k = 0.22 + hash(i, 91) * 0.25;
    const y = (((hash(i, 92) * P + scroll * k) % P) + P) % P - hh * 0.4;
    const cw = w * (1 + hash(i, 93) * 0.9);
    const ch = (cw * im.height) / im.width;
    g.globalAlpha = band * (0.14 + 0.12 * hash(i, 94));
    g.drawImage(im, w / 2 + (hash(i, 95) - 0.5) * w - cw / 2, y - ch / 2, cw, ch);
  }
  g.globalAlpha = 1;
}

/** wind: long soft streaks down both sides of the screen, more of them the faster it goes, and in
 *  space a few drifting glints */
function drawFlow(g: G, h: number, w: number, hh: number, scroll: number, pxs: number, airD: number) {
  const fast = clamp((pxs - 90) / 330);
  if (fast < 0.05) return;
  const thick = clamp(airD * 5);
  const n = rich() ? 16 : 7;
  const P = hh * 1.5;
  g.save();
  for (let i = 0; i < n; i++) {
    const k = 1.5 + hash(i, 7) * 0.9;
    const len = pxs * k * (0.1 + 0.1 * hash(i, 12));
    const y = ((((hash(i, 8) * P + scroll * k) % P) + P) % P) - 20;
    // kept to the outer quarters, clear of the rocket
    const e = hash(i, 9) * 0.24;
    const x = (i % 2 ? 1 - e : e) * w;
    const a = fast * mix(0.1, 0.3, thick) * (0.4 + 0.6 * hash(i, 10));
    const gr = g.createLinearGradient(0, y, 0, y - len);
    gr.addColorStop(0, "rgba(255,255,255,0)");
    gr.addColorStop(0.25, `rgba(255,255,255,${a.toFixed(3)})`);
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(x, y - len, 1 + hash(i, 11) * 1.6, len);
  }
  g.restore();
}

/* ---------- what else is up here: far-off things sliding by, behind the clouds ---------- */

type Drifter = { pic: string | "birds" | "streak"; from: number; to: number; k: number; gap: number; size: number; a: number };
/** where each lives (m), how fast it passes (against the track), px between them, size (track
 *  units), how solid. Small and pale: these can't be hit. */
const DRIFTERS: Drifter[] = [
  { pic: "birds", from: 60, to: 3_000, k: 0.55, gap: 420, size: 0.022, a: 0.6 },
  { pic: "plane", from: 1_500, to: 15_000, k: 0.34, gap: 560, size: 0.09, a: 0.62 },
  { pic: "balloon", from: 9_000, to: 46_000, k: 0.4, gap: 430, size: 0.07, a: 0.6 },
  { pic: "streak", from: 42_000, to: 130_000, k: 0.6, gap: 260, size: 0.3, a: 0.6 },
  { pic: "satellite", from: 90_000, to: 1_300_000, k: 0.3, gap: 520, size: 0.1, a: 0.6 },
  { pic: "debris", from: 100_000, to: 1_600_000, k: 0.62, gap: 300, size: 0.026, a: 0.55 },
  { pic: "rock", from: 900_000, to: 6_000_000, k: 0.45, gap: 210, size: 0.04, a: 0.6 },
  { pic: "ice", from: 3_600_000, to: 4e9, k: 0.5, gap: 240, size: 0.034, a: 0.6 },
];

function drawDrifters(g: G, h: number, w: number, hh: number, U: number, scroll: number, t: number) {
  g.save();
  for (let D = 0; D < DRIFTERS.length; D++) {
    const d = DRIFTERS[D];
    const live = smooth(d.from, d.from * 1.35, h) * (1 - smooth(d.to * 0.8, d.to, h));
    if (live <= 0) continue;
    const s = scroll * d.k;
    // each gets a place of its own along the climb, so none ever repeats
    for (let n = Math.floor((s - hh - 150) / d.gap); n <= Math.ceil((s + 150) / d.gap); n++) {
      const q = (m: number) => hash(n, 300 + D * 16 + m);
      const y = s - (n + q(0) * 0.7) * d.gap;
      const dir = q(1) < 0.5 ? -1 : 1;
      const x = q(2) * w + dir * (y / hh - 0.5) * w * 0.35 * q(3);
      const size = d.size * U * (0.7 + 0.6 * q(4));
      g.globalAlpha = live * d.a;
      if (d.pic === "birds") {
        for (let b = 0; b < 5; b++) drawBird(g, x - dir * Math.abs(b - 2) * size * 1.7, y + (b - 2) * size * 1.3, size * 0.55, t + b * 0.13 + q(5), dir > 0);
        continue;
      }
      if (d.pic === "streak") {
        // a shooting star far off
        const lx = dir * size;
        const gr = g.createLinearGradient(x, y, x - lx, y - size * 0.8);
        gr.addColorStop(0, "rgba(255,240,215,0.95)");
        gr.addColorStop(1, "rgba(255,190,120,0)");
        g.strokeStyle = gr;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - lx, y - size * 0.8);
        g.stroke();
        continue;
      }
      const im = art(`things/${d.pic === "debris" || d.pic === "rock" ? d.pic + Math.floor(q(6) * 3) : d.pic === "ice" ? d.pic + Math.floor(q(6) * 2) : d.pic}`);
      if (!im) continue;
      const f = size / Math.max(im.width, im.height);
      g.save();
      g.translate(x, y);
      if (d.pic === "plane") {
        // its contrail
        const long = size * 6;
        const gr = g.createLinearGradient(-dir * size * 0.4, 0, -dir * long, 0);
        gr.addColorStop(0, "rgba(255,255,255,0.75)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr;
        g.fillRect(dir > 0 ? -long : size * 0.4, -size * 0.03, long - size * 0.4, size * 0.055);
        if (dir > 0) g.scale(-1, 1);
      } else if (d.pic !== "balloon") g.rotate(q(7) * 6 + t * (q(8) - 0.5) * 0.8);
      g.drawImage(im, (-im.width * f) / 2, (-im.height * f) / 2, im.width * f, im.height * f);
      g.restore();
    }
  }
  g.restore();
}

/** a band of far stars and glowing dust, a tall picture that repeats downwards */
let milky: HTMLCanvasElement | null = null;
function milkyWay() {
  if (milky) return milky;
  const W = 360;
  const H = 1200;
  milky = document.createElement("canvas");
  milky.width = W;
  milky.height = H;
  const c = milky.getContext("2d")!;
  c.globalCompositeOperation = "lighter";
  const mid = (y: number) => W * (0.5 + 0.2 * Math.sin((y / H) * Math.PI * 2) + 0.07 * Math.sin((y / H) * Math.PI * 6));
  const tints = ["96,120,205", "150,104,190", "205,140,120", "80,140,190"];
  for (let i = 0; i < 90; i++) {
    const y = hash(i, 501) * H;
    const x = mid(y) + (hash(i, 502) + hash(i, 503) - 1) * W * 0.34;
    const r = 34 + hash(i, 504) * 90;
    for (const dy of [-H, 0, H]) {
      if (y + dy + r < 0 || y + dy - r > H) continue;
      const gr = c.createRadialGradient(x, y + dy, 0, x, y + dy, r);
      gr.addColorStop(0, `rgba(${tints[i % 4]},${(0.05 + hash(i, 505) * 0.06).toFixed(3)})`);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = gr;
      c.fillRect(x - r, y + dy - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 1100; i++) {
    const y = hash(i, 511) * H;
    const x = mid(y) + (hash(i, 512) + hash(i, 513) + hash(i, 514) - 1.5) * W * 0.55;
    c.fillStyle = `rgba(230,236,255,${(0.15 + hash(i, 515) * 0.55).toFixed(2)})`;
    const r = 0.5 + hash(i, 516) * 0.8;
    c.fillRect(x, y, r, r);
  }
  return milky;
}
function drawMilkyWay(g: G, h: number, w: number, hh: number, scroll: number) {
  const a = smooth(55_000, 130_000, h);
  if (a <= 0) return;
  const im = milkyWay();
  const dh = (w * im.height) / im.width;
  g.globalAlpha = a * 0.85;
  for (let y = ((scroll * 0.09) % dh) - dh; y < hh; y += dh) g.drawImage(im, 0, y, w, dh + 1);
  g.globalAlpha = 1;
}

/* ---------- altitude lines ---------- */

/** heights with a line across the sky: 500 m, 1, 1.5, 2, 3, 5, 7.5 km, then the same ×10, ×100… */
const MARKS = (() => {
  const out = [500];
  for (let p = 1000; p < 1e9; p *= 10) for (const f of [1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9]) out.push(p * f);
  return out;
})();
const markText = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString()} km`);

/** lines at round heights sweeping down past the rocket, the start of each zone, and your best */
function drawMarks(g: G, run: Run, w: number, hh: number, y0: number, best: number) {
  // metres shown on one screen: about a second and a half of climbing
  const span = Math.max(260, Math.abs(run.v) * run.warp * 1.7);
  const at = (m: number) => y0 - ((m - run.h) / span) * hh;
  g.save();
  g.font = "800 12px system-ui, sans-serif";
  g.textBaseline = "bottom";
  const line = (m: number, text: string, rgb: string, strong: boolean) => {
    const y = at(m);
    if (y < -20 || y > hh + 20) return;
    const a = clamp((y - 40) / 90) * (strong ? 0.95 : 0.55);
    if (a <= 0) return;
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, `rgba(${rgb},0)`);
    gr.addColorStop(0.3, `rgba(${rgb},${a * 0.35})`);
    gr.addColorStop(1, `rgba(${rgb},${a})`);
    g.fillStyle = gr;
    g.fillRect(0, y, w, strong ? 2 : 1.2);
    g.textAlign = "right";
    g.fillStyle = `rgba(0,0,0,${a * 0.5})`;
    g.fillText(text, w - 9, y - 2);
    g.fillStyle = `rgba(${rgb},${a})`;
    g.fillText(text, w - 10, y - 3);
  };
  for (const m of MARKS) {
    const y = at(m);
    if (y > hh + 20) continue;
    if (y < -20) break;
    if (!ZONES.some((z) => z.from === m)) line(m, markText(m), "255,255,255", false);
  }
  for (const z of ZONES) if (z.from && !PLANETS.some((p) => p.at === z.from)) line(z.from, `${z.name} · ${markText(z.from)}`, "159,210,255", true);
  if (best > 300) line(best, "Your best", "255,196,84", true);
  g.restore();
}

/* ---------- effects that live with a run ---------- */

type Puff = { x: number; y: number; vx: number; vy: number; r: number; life: number; age: number; hot: number };
type Fx = { puffs: Puff[]; shift: number; last: number; blast: number; lastHit: number; trail: number; scroll: number };
const fxs = new WeakMap<Run, Fx>();
const fxOf = (r: Run) => {
  let f = fxs.get(r);
  if (!f) fxs.set(r, (f = { puffs: [], shift: NaN, last: r.clock, blast: -1, lastHit: -9, trail: 0, scroll: 0 }));
  return f;
};

/* ---------- the rocket ---------- */

/** where in the rocket's render the stack from `stage` up begins and ends (y, render pixels) */
function stackSpan(id: string, stage: number) {
  const m = rocketMeta(id);
  let top = Infinity;
  for (let k = stage; k < m.stages.length; k++) top = Math.min(top, m.stages[k][1]);
  const s = m.stages[stage];
  return { top, bottom: s[1] + s[3] };
}

/** draw the stages from `from` up; (x, y) is the rocket's middle on screen, k = screen px per render px */
function drawStack(g: G, id: string, from: number, x: number, y: number, tilt: number, k: number, shift: number) {
  const m = rocketMeta(id);
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  // upper stages first: a lower stage's interstage hides the engine of the one above
  for (let s = m.stages.length - 1; s >= from; s--) {
    const im = stageArt(id, s);
    const [bx, by, bw, bh] = m.stages[s];
    if (im) g.drawImage(im, (bx - m.frame[0] / 2) * k, (by - shift) * k, bw * k, bh * k);
  }
  g.restore();
}

/** the flame: a bright core and a glow, long and tight in thick air, a wide soft bloom in space */
function drawPlume(g: G, x: number, y: number, tilt: number, len: number, wid: number, power: number, airD: number, t: number) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.globalCompositeOperation = "lighter";
  const flick = 0.9 + 0.1 * Math.sin(t * 60) + 0.05 * Math.sin(t * 37);
  const L = len * power * flick;
  const spread = mix(2.6, 1, airD);
  // glow: a round gradient squeezed to an oval, so it fades to nothing all the way round
  const gw = wid * 2.3 * spread;
  const gh = L * 1.05;
  g.save();
  g.translate(0, L * 0.35);
  g.scale(gw / gh, 1);
  const gl = g.createRadialGradient(0, 0, 0, 0, 0, gh);
  gl.addColorStop(0, `rgba(255,170,80,${0.5 * power})`);
  gl.addColorStop(0.35, `rgba(255,120,45,${0.22 * power})`);
  gl.addColorStop(0.7, `rgba(255,95,30,${0.05 * power})`);
  gl.addColorStop(1, "rgba(255,80,20,0)");
  g.fillStyle = gl;
  g.fillRect(-gh, -gh, gh * 2, gh * 2);
  g.restore();
  // body of the flame
  const body = g.createLinearGradient(0, 0, 0, L);
  body.addColorStop(0, "rgba(255,250,230,0.95)");
  body.addColorStop(0.25, "rgba(255,200,110,0.8)");
  body.addColorStop(0.7, "rgba(255,110,40,0.35)");
  body.addColorStop(1, "rgba(200,60,20,0)");
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-wid * 0.5, 0);
  g.quadraticCurveTo(-wid * 0.62 * spread, L * 0.35, 0, L);
  g.quadraticCurveTo(wid * 0.62 * spread, L * 0.35, wid * 0.5, 0);
  g.closePath();
  g.fill();
  // shock diamonds in the core, in air
  if (airD > 0.2) {
    g.fillStyle = `rgba(255,255,255,${0.5 * airD})`;
    for (let i = 1; i <= 3; i++) {
      const d = (L * i) / 5.2;
      g.beginPath();
      g.ellipse(0, d, wid * 0.16, wid * 0.32, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

/* ---------- things on the track ---------- */

const PIC: Partial<Record<ThingKind, string>> = { fuel: "fuel", coin: "coin", bigcoin: "coinBig", plane: "plane", balloon: "balloon", satellite: "satellite" };
/** drawn size (track units, the picture's longer side) against the radius it collides with */
const SIZE: Record<ThingKind, number> = { fuel: 2.6, coin: 2.2, bigcoin: 2.2, bird: 2.6, plane: 3.3, balloon: 3.4, meteor: 2.4, satellite: 3.6, debris: 2.8, asteroid: 2.6, ice: 2.6 };

function pictureFor(t: Thing) {
  if (t.kind === "debris") return art(`things/debris${Math.floor(t.seed * 3)}`);
  if (t.kind === "asteroid" || t.kind === "meteor") return art(`things/rock${Math.floor(t.seed * 3)}`);
  if (t.kind === "ice") return art(`things/ice${Math.floor(t.seed * 2)}`);
  const p = PIC[t.kind];
  return p ? art(`things/${p}`) : undefined;
}

function drawBird(g: G, x: number, y: number, s: number, t: number, flip: boolean) {
  const f = Math.sin(t * 14) * 0.6;
  g.save();
  g.translate(x, y);
  if (flip) g.scale(-1, 1);
  g.strokeStyle = "#1d1f24";
  g.lineWidth = Math.max(1.4, s * 0.12);
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(-s, -s * f * 0.8);
  g.quadraticCurveTo(-s * 0.45, -s * (0.35 + f * 0.3), 0, 0);
  g.quadraticCurveTo(s * 0.45, -s * (0.35 + f * 0.3), s, -s * f * 0.8);
  g.stroke();
  g.fillStyle = "#1d1f24";
  g.beginPath();
  g.ellipse(0, s * 0.05, s * 0.22, s * 0.1, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawThing(g: G, t: Thing, sx: number, sy: number, U: number, time: number) {
  const size = t.r * SIZE[t.kind] * U;
  const gone = t.gone ? clamp(t.gone / 0.35) : 0;
  const take = t.kind === "fuel" || t.kind === "coin" || t.kind === "bigcoin";
  g.save();
  g.globalAlpha = 1 - gone;
  g.translate(sx, sy);
  if (take && gone) g.scale(1 + gone * 0.6, 1 + gone * 0.6);
  if (t.kind === "bird") {
    g.restore();
    g.save();
    g.globalAlpha = 1 - gone;
    drawBird(g, sx, sy, size * 0.5, time + t.seed * 3, t.vx > 0);
    g.restore();
    return;
  }
  if (t.kind === "fuel") {
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.9);
    const p = 0.35 + 0.15 * Math.sin(time * 5 + t.seed * 9);
    glow.addColorStop(0, `rgba(90,255,150,${p})`);
    glow.addColorStop(1, "rgba(90,255,150,0)");
    g.fillStyle = glow;
    g.fillRect(-size, -size, size * 2, size * 2);
  }
  if (t.kind === "meteor") {
    // a burning trail behind it
    const a = Math.atan2(-t.vy, t.vx);
    g.save();
    g.rotate(-a);
    g.globalCompositeOperation = "lighter";
    const tr = g.createLinearGradient(0, 0, -size * 5, 0);
    tr.addColorStop(0, "rgba(255,200,120,0.85)");
    tr.addColorStop(0.3, "rgba(255,120,50,0.45)");
    tr.addColorStop(1, "rgba(255,80,30,0)");
    g.fillStyle = tr;
    g.beginPath();
    g.moveTo(0, -size * 0.35);
    g.lineTo(-size * 5, 0);
    g.lineTo(0, size * 0.35);
    g.closePath();
    g.fill();
    g.restore();
  }
  const im = pictureFor(t);
  if (im) {
    const big = Math.max(im.width, im.height);
    let w = (im.width / big) * size;
    const h = (im.height / big) * size;
    if (t.kind === "coin" || t.kind === "bigcoin") w *= 0.25 + 0.75 * Math.abs(Math.cos(time * 3 + t.seed * 6));
    if (t.kind === "debris" || t.kind === "asteroid" || t.kind === "ice" || t.kind === "meteor") g.rotate(t.spin * (0.4 + t.seed));
    else if (t.kind === "satellite") g.rotate(Math.sin(t.spin * 0.5 + t.seed * 6) * 0.25);
    else if (t.kind === "balloon") g.rotate(Math.sin(time * 1.2 + t.seed * 6) * 0.06);
    if (t.kind === "plane" && t.vx > 0) g.scale(-1, 1);
    g.drawImage(im, -w / 2, -h / 2, w, h);
    if (t.kind === "meteor") {
      g.globalCompositeOperation = "lighter";
      g.fillStyle = "rgba(255,140,60,0.35)";
      g.beginPath();
      g.arc(0, 0, size * 0.45, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.fillStyle = take ? "#ffd34d" : "#888";
    g.beginPath();
    g.arc(0, 0, size / 2, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/* ---------- a whole frame ---------- */

export const ROCKET_FILL = 0.62;

/** best: the highest flight so far (m), drawn as a line to beat */
export function drawRun(g: G, run: Run, id: string, w: number, hh: number, best = 0) {
  const d = Number((g.canvas as HTMLCanvasElement).dataset.dpr) || 1;
  g.setTransform(d, 0, 0, d, 0, 0);
  // seconds as the player lives them (the run's own time hurries while coasting)
  const t = run.clock;
  const fx = fxOf(run);
  const dt = Math.max(0, Math.min(0.1, t - fx.last));
  fx.last = t;
  const { U, x0, y0 } = view(w, hh);
  const m = rocketMeta(id);
  const k = (run.spec.size * U) / m.frame[1]; // screen px per render px
  const mPx = k * m.ppm; // screen px per metre
  // the stack shown is centred; after staging it eases to its new middle
  const span = stackSpan(id, Math.min(run.stage, m.stages.length - 1));
  const want = (span.top + span.bottom) / 2;
  fx.shift = Number.isNaN(fx.shift) ? want : mix(fx.shift, want, clamp(dt * 3));
  const lost = run.ended === "destroyed";

  // shake: launch, hits, the blast
  let shake = 0;
  if (run.phase !== "pad" && run.h < 400 && run.burnLeft > 0) shake = 1.6 * (1 - run.h / 400);
  if (run.hitBy.length && run.clock - run.hitAt < 0.3) shake = 5;
  if (lost && run.endT < 0.6) shake = 8 * (1 - run.endT / 0.6);
  const ox = shake ? (Math.random() - 0.5) * shake : 0;
  const oy = shake ? (Math.random() - 0.5) * shake : 0;
  g.save();
  g.translate(ox, oy);

  // how far and how fast the world slides past (the same as the things on the track)
  const pxs = run.phase === "flying" && run.v > 0 ? scrollSpeed(run.v) * U : 0;
  fx.scroll += pxs * dt;
  const roll = run.h > 300_000 && !lost ? swingRoll(run) : 0;
  g.save();
  if (Math.abs(roll) > 0.002) {
    g.translate(x0, y0);
    g.rotate(roll);
    // just enough larger that the corners stay covered
    const a = Math.abs(roll);
    const far = Math.max(y0, hh - y0);
    const wide = Math.max(x0, w - x0);
    const near = Math.min(x0, w - x0);
    const up = Math.min(y0, hh - y0);
    const grow = Math.max((wide * Math.cos(a) + far * Math.sin(a)) / near, (far * Math.cos(a) + wide * Math.sin(a)) / far, (up * Math.cos(a) + wide * Math.sin(a)) / up);
    g.scale(grow, grow);
    g.translate(-x0, -y0);
  }
  drawSky(g, run.h, w, hh, t, fx.scroll, pxs);
  drawMilkyWay(g, run.h, w, hh, fx.scroll);
  // the rocket's tail (bottom of the whole stack at the start) on the deck at h = 0
  const mid = fx.shift;
  const tail0 = y0 + (m.stages[0][1] + m.stages[0][3] - mid) * k;
  const horizon = horizonAt(run.h, hh, tail0 + fieldAbove(mPx));
  drawEarth(g, run.h, w, hh, horizon);
  if (run.h > 200_000) drawWorlds(g, run, w, hh, y0);
  drawLand(g, run.h, w, hh, horizon);
  drawHaze(g, run.h, w, hh, fx.scroll);
  drawDrifters(g, run.h, w, hh, U, fx.scroll, t);
  g.restore();
  drawLaunchSite(g, w, hh, tail0 + run.h * mPx, mPx);
  drawClouds(g, run.h, w, hh, y0, false);

  if (run.phase !== "pad") drawMarks(g, run, w, hh, y0, best);

  const rx = x0 + run.x * U;
  const airD = clamp(air(run.h) / 1.225);

  // smoke and exhaust puffs (in track space: they fall behind as the track rolls)
  const P = fx.puffs;
  const tailLocal = (span.bottom - mid) * k; // tail below the middle, screen px
  const sx = Math.sin(run.tilt);
  const cy = Math.cos(run.tilt);
  const tx = rx - sx * tailLocal;
  const ty = y0 + cy * tailLocal;
  const burning = run.burnLeft > 0 && !lost;
  if (rich() || P.length < 60) {
    const smokeAir = clamp(air(run.h) / 0.4);
    if (burning && smokeAir > 0.02) {
      fx.trail += dt * 40;
      while (fx.trail > 1) {
        fx.trail--;
        P.push({ x: tx + (Math.random() - 0.5) * 6, y: ty + 4, vx: (Math.random() - 0.5) * 30, vy: 40 + Math.random() * 30, r: 6 + Math.random() * 6, life: 2.2 + Math.random() * 1.5, age: 0, hot: smokeAir });
      }
    }
  }
  // the screen moves up through the air at a speed that follows the rocket's
  const flow = run.phase === "pad" ? 0 : Math.min(run.v * mPx, 2400) * (run.h < 3000 ? 1 : 0.4);
  g.save();
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    p.age += dt;
    if (p.age > p.life) {
      P.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += (p.vy + flow) * dt;
    p.r += dt * (run.h < 200 ? 30 : 16);
    if (p.y - p.r > hh + 40) {
      P.splice(i, 1);
      continue;
    }
    const a = (1 - p.age / p.life) * 0.5 * p.hot;
    g.fillStyle = `rgba(232,230,226,${a.toFixed(3)})`;
    g.beginPath();
    g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // spent stages tumbling away
  for (const dr of run.drops) {
    const im = stageArt(id, dr.stage);
    if (!im) continue;
    const [bx, by, bw, bh] = m.stages[dr.stage];
    const fall = (dr.t * 40 + dr.t * dr.t * 70) * (run.h < 140_000 ? 1 : 0.6);
    const dx = x0 + dr.x * U + Math.sin(dr.tilt) * 20;
    g.save();
    g.globalAlpha = clamp(1 - (dr.t - 3) / 2.5);
    g.translate(dx, y0 + (by + bh / 2 - mid) * k + fall);
    g.rotate(dr.tilt + dr.spin * dr.t);
    g.drawImage(im, (bx - m.frame[0] / 2) * k, -bh * k * 0.5, bw * k, bh * k);
    g.restore();
  }

  // the plume, then the rocket over it
  if (burning) {
    const nozzle = m.stages[Math.min(run.stage, m.stages.length - 1)][2] * k;
    const len = (run.spec.size * U * (0.55 + 0.45 * run.burnMult)) * mix(1.25, 0.9, airD);
    const left = run.burnLeft / 0.6;
    drawPlume(g, tx, ty - 2, -run.tilt, len, nozzle * 0.55, clamp(0.55 + run.burnMult * 0.45) * (0.6 + 0.4 * left), airD, t);
  }
  if (!lost || run.endT < 0.05) drawStack(g, id, Math.min(run.stage, m.stages.length - 1), rx, y0, -run.tilt, k, mid);

  // heat glow on the nose in thick fast air
  if (run.heat > 0.25 && !lost) {
    const nx = rx + sx * (mid - span.top) * k;
    const ny = y0 - cy * (mid - span.top) * k;
    g.save();
    g.globalCompositeOperation = "lighter";
    const r = run.spec.size * U * 0.35;
    const gl = g.createRadialGradient(nx, ny, 0, nx, ny, r);
    gl.addColorStop(0, `rgba(255,150,60,${(run.heat * 0.7).toFixed(3)})`);
    gl.addColorStop(1, "rgba(255,60,20,0)");
    g.fillStyle = gl;
    g.fillRect(nx - r, ny - r, r * 2, r * 2);
    g.restore();
  }

  // things on the track
  for (const th of run.things) drawThing(g, th, x0 + th.x * U, y0 - th.y * U, U, t);

  drawClouds(g, run.h, w, hh, y0, true);
  // a rush of streaks just after a swing-by
  const rush = run.worlds ? 1 - smooth(0.4, 2.2, t - run.worldAt) : 0;
  drawFlow(g, run.h, w, hh, fx.scroll, pxs * (1 + rush), airD + rush * 0.2);
  drawArrival(g, run, w, hh);

  // the blast
  if (lost) {
    const e = run.endT;
    const r = run.spec.size * U * (0.3 + e * 1.4);
    g.save();
    g.globalCompositeOperation = "lighter";
    const gl = g.createRadialGradient(rx, y0, 0, rx, y0, r);
    const a = clamp(1 - e / 1.6);
    gl.addColorStop(0, `rgba(255,240,200,${a})`);
    gl.addColorStop(0.35, `rgba(255,150,50,${a * 0.8})`);
    gl.addColorStop(1, "rgba(120,30,10,0)");
    g.fillStyle = gl;
    g.fillRect(rx - r, y0 - r, r * 2, r * 2);
    g.restore();
  }

  if (run.phase === "pad") drawGauge(g, run, rx, y0, U);
  else if (!run.ended) drawRing(g, run, rx, y0, U);

  // hit flash
  if (run.hitBy.length && run.clock - run.hitAt < 0.35) {
    g.fillStyle = `rgba(255,40,30,${(0.28 * (1 - (run.clock - run.hitAt) / 0.35)).toFixed(3)})`;
    g.fillRect(0, 0, w, hh);
  }
  g.restore();
}

/** the timing ring round the rocket: the outer ring closes onto the fixed one; tap as they meet */
function drawRing(g: G, run: Run, x: number, y: number, U: number) {
  const R = run.spec.size * U * ROCKET_FILL;
  const at = run.ringAt;
  const r = R * (1 + 1.5 * (1 - at));
  const near = Math.abs(run.ring - run.spec.cycle);
  const can = run.cut <= 0 && (run.fuelLeft > 0 || run.burnLeft > 0);
  g.save();
  g.lineWidth = 3;
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.beginPath();
  g.arc(x, y, R, 0, Math.PI * 2);
  g.stroke();
  if (can) {
    const col = near <= 0.075 ? "120,255,160" : near <= 0.17 ? "255,214,90" : "255,255,255";
    g.lineWidth = at >= 1 ? 5 : 3;
    g.strokeStyle = `rgba(${col},${(0.35 + 0.6 * at).toFixed(3)})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }
  // how the last burn was timed, and the streak
  const since = run.time - run.lastAt;
  if (run.last && since < 0.7) {
    const word = run.last === "perfect" ? "Perfect" : run.last === "good" ? "Good" : "Miss";
    g.globalAlpha = clamp(1 - since / 0.7);
    g.font = "800 18px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillStyle = run.last === "perfect" ? "#7dffa8" : run.last === "good" ? "#ffd65a" : "#ff8a7a";
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.lineWidth = 4;
    const ty = y - R - 18 - since * 30;
    const text = run.last === "perfect" && run.streak > 1 ? `${word} ×${run.streak}` : word;
    g.strokeText(text, x, ty);
    g.fillText(text, x, ty);
  }
  if (run.overdrive) {
    g.globalAlpha = 0.5 + 0.3 * Math.sin(run.time * 8);
    g.strokeStyle = "#7dffa8";
    g.lineWidth = 2;
    g.setLineDash([6, 6]);
    g.beginPath();
    g.arc(x, y, R * 1.08, run.time * 2, run.time * 2 + Math.PI * 2);
    g.stroke();
  } else if (run.streak >= 2 && run.streak < OVERDRIVE_AT) {
    // pips counting toward the overdrive
    g.globalAlpha = 0.9;
    for (let i = 0; i < OVERDRIVE_AT; i++) {
      g.fillStyle = i < run.streak ? "#7dffa8" : "rgba(255,255,255,0.3)";
      g.beginPath();
      g.arc(x - ((OVERDRIVE_AT - 1) / 2) * 10 + i * 10, y + R + 14, 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

/** the launch gauge beside the rocket: release in the green band */
function drawGauge(g: G, run: Run, x: number, y: number, U: number) {
  const H = run.spec.size * U * 1.1;
  const gx = x + run.spec.size * U * 0.55 + 18;
  const top = y - H / 2;
  g.save();
  g.fillStyle = "rgba(10,16,30,0.6)";
  g.strokeStyle = "rgba(255,255,255,0.7)";
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(gx, top, 18, H, 9);
  g.fill();
  g.stroke();
  const [a, b] = GAUGE_BAND;
  g.fillStyle = "rgba(110,255,150,0.85)";
  g.fillRect(gx + 3, top + H * (1 - b), 12, H * (b - a));
  const v = run.gauge;
  const gy = top + H * (1 - v);
  const fill = g.createLinearGradient(0, top + H, 0, top);
  fill.addColorStop(0, "rgba(255,200,80,0.25)");
  fill.addColorStop(1, "rgba(255,90,40,0.55)");
  g.fillStyle = fill;
  g.fillRect(gx + 3, gy, 12, top + H - gy - 3);
  g.fillStyle = "#fff";
  g.beginPath();
  g.moveTo(gx - 3, gy);
  g.lineTo(gx - 13, gy - 6);
  g.lineTo(gx - 13, gy + 6);
  g.closePath();
  g.fill();
  g.restore();
}

/** a still of a rocket on its pad, for the hangar */
export function drawShowcase(g: G, id: string, w: number, hh: number, t: number) {
  const m = rocketMeta(id);
  drawSky(g, 0, w, hh, t);
  const k = (hh * 0.78) / m.frame[1];
  const mPx = k * m.ppm;
  const want = m.frame[1] / 2;
  const y0 = hh * 0.47;
  const tail0 = y0 + (m.stages[0][1] + m.stages[0][3] - want) * k;
  drawLand(g, 0, w, hh, tail0 + fieldAbove(mPx));
  drawLaunchSite(g, w, hh, tail0, mPx);
  drawStack(g, id, 0, w / 2, y0, 0, k, want);
}

/** zone names, for the HUD */
export const zoneName = (z: number) => ZONES[z]?.name ?? "";
