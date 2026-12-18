/* Draws a Ridgeway run on a 2D canvas: sky and three parallax layers (already hazed by distance),
   beams of sunlight between them, the ground with its surface strip, coins, cans, the vehicle on
   its springs, and dust. The canvas can be any shape: the view is scaled by the smaller side, so
   nothing is ever stretched. */
import { layer, part, prop, type Layer } from "./art";
import { VEHICLES, WORLDS, type VehicleSpec } from "./config";
import { capDpr, isLite } from "../../lib/perf";
import type { Run } from "./run";

type G = CanvasRenderingContext2D;

/** pixels per metre for a canvas of this size */
const scaleFor = (w: number, h: number) => Math.min(h / 12.5, w / (w < h ? 14 : 22));
/** the canvas carries its own pixel ratio (set by the shell when it sizes it) */
const dprOf = (g: G) => Number(g.canvas.dataset.dpr) || 1;

function offscreen(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/* Painting pixels is what costs time here, above all on phones. So: every picture is kept at the
   size it is shown (never shrunk from a large one each frame), and whatever a nearer layer or the
   road will cover is not painted. */

/** a picture at about `px` device pixels wide, made once per size */
const sizes = new WeakMap<HTMLImageElement, Map<number, HTMLCanvasElement>>();
function sized(im: HTMLImageElement, px: number): HTMLCanvasElement | HTMLImageElement {
  // steps of 15%, so the camera's zoom doesn't make a new copy every frame
  const step = Math.ceil(Math.log(Math.max(8, px)) / Math.log(1.15));
  const w = Math.round(1.15 ** step);
  if (w >= im.naturalWidth) return im;
  let m = sizes.get(im);
  if (!m) sizes.set(im, (m = new Map()));
  let c = m.get(w);
  if (!c) {
    c = offscreen(w, (w * im.naturalHeight) / im.naturalWidth);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(im, 0, 0, c.width, c.height);
    if (m.size > 8) m.clear();
    m.set(w, c);
  }
  return c;
}

/* ---------- parallax layers ---------- */

/** scroll speed against the road, height and foot (below the road line) in units of the view, and
 *  `solid`: below this share of its height a layer has no gaps, so it hides what's behind it */
const DEPTHS: { l: Layer; par: number; tall: number; foot: number; solid: number }[] = [
  { l: "far", par: 0.035, tall: 0.46, foot: -0.07, solid: 0.62 },
  { l: "mid", par: 0.13, tall: 0.56, foot: 0.12, solid: 0.5 },
  { l: "near", par: 0.36, tall: 0.74, foot: 0.44, solid: 0.39 },
];

/** each layer at the exact size it is drawn: one device pixel to one */
const fitted = new Map<string, { im: HTMLImageElement; px: number; full: HTMLCanvasElement }>();
function fit(world: number, l: Layer, px: number) {
  const im = layer(world, l);
  if (!im) return null;
  const hit = fitted.get(l);
  if (hit && hit.im === im && hit.px === px) return hit.full;
  const full = offscreen((im.naturalWidth * px) / im.naturalHeight, px);
  const g = full.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(im, 0, 0, full.width, full.height);
  fitted.set(l, { im, px, full });
  return full;
}

const unit = (w: number, h: number) => Math.min(h, w * 0.95);

/** the sky, its horizon behind the hills. Returns where the sun is on screen */
function drawSky(g: G, world: number, w: number, h: number, road: number, floor: number) {
  const W = WORLDS[world];
  const horizon = road - unit(w, h) * 0.1;
  const im = layer(world, "sky");
  if (!im) {
    g.fillStyle = W.mist;
    g.fillRect(0, 0, w, floor);
    return { x: w * 0.75, y: 0 };
  }
  const k = Math.max(w / im.naturalWidth, horizon / (im.naturalHeight * W.horizon));
  const sw = im.naturalWidth * k;
  const sh = im.naturalHeight * k;
  // on a tall screen only part of the sky fits: choose the part with the sun in it
  const x = Math.min(0, Math.max(w - sw, w * 0.72 - W.sun[0] * sw));
  const y = horizon - sh * W.horizon;
  // only the part on screen and above the hills
  const bottom = Math.min(floor, y + sh);
  const src = sized(im, sw * dprOf(g));
  const q = (src instanceof HTMLImageElement ? src.naturalWidth : src.width) / sw;
  g.drawImage(src, -x * q, -y * q, w * q, bottom * q, 0, 0, w, bottom);
  if (bottom < floor) {
    g.fillStyle = W.mist;
    g.fillRect(0, bottom - 1, w, floor - bottom + 1);
  }
  // (a sun above the picture still has to light it: keep it just out of sight)
  return { x: x + W.sun[0] * sw, y: Math.max(-h * 0.07, y + W.sun[1] * sh) };
}

/** everything behind the road. Nothing is painted below `floor`: the road covers it all */
function drawBackdrop(g: G, world: number, w: number, h: number, ppm: number, camX: number, camY: number, road: number, floor: number, t: number) {
  const dpr = dprOf(g);
  const u = unit(w, h);
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const at = DEPTHS.map((d) => {
    const lift = Math.max(-0.05, Math.min(0.05, (camY * ppm * d.par * 0.1) / h)) * h;
    const px = Math.round(u * d.tall * dpr);
    const top = snap(road + u * d.foot + lift - px / dpr);
    const im = fit(world, d.l, px);
    return { d, im, top, solid: im ? top + (d.solid * px) / dpr : floor };
  });
  const sun = drawSky(g, world, w, h, road, Math.min(floor, at[1].solid));
  const beams = beamsFor(world, w, h, sun);
  at.forEach(({ d, im, top }, i) => {
    if (im) {
      const until = Math.min(floor, h, i < 2 ? at[i + 1].solid : Infinity);
      const from = Math.max(0, top);
      const sh = Math.min(im.height - (from - top) * dpr, Math.ceil((until - from) * dpr));
      const tw = im.width / dpr;
      const shift = camX * ppm * d.par;
      if (sh > 0)
        for (let x = snap(-(((shift % tw) + tw) % tw)); x < w; x += tw) {
          const sx = Math.max(0, -x) * dpr;
          const sw = Math.min(im.width - sx, Math.ceil((w - Math.max(0, x)) * dpr));
          if (sw > 0) g.drawImage(im, sx, (from - top) * dpr, sw, sh, Math.max(0, x), from, sw / dpr, sh / dpr);
        }
    }
    // the light comes between the woods and the trees by the road (which stand dark against it),
    // and a little of it in front of them
    if (beams && i > 0) {
      g.globalAlpha = i === 1 ? 0.86 + 0.14 * Math.sin(t * 0.6) : 0.42 + 0.1 * Math.sin(t * 0.43 + 2);
      const im2 = beams[i - 1];
      const bh = Math.min(h, floor);
      g.drawImage(im2, 0, 0, im2.width, (im2.height * bh) / h, 0, 0, w, bh);
      g.globalAlpha = 1;
    }
  });
  // the meadow's own colour below the last layer, for when the road dips far down
  const foot = road + u * 0.42;
  if (foot < floor) {
    g.fillStyle = WORLDS[world].near;
    g.fillRect(0, foot, w, Math.min(h, floor) - foot);
  }
}

/* ---------- light shafts ---------- */

/* Beams of sunlight, painted once for each screen size as two small see-through pictures (soft, so
   a fraction of the screen's size is plenty). Their strengths drift apart as they are drawn, which
   makes the beams shimmer. */
let beamsMade: { key: string; pair: HTMLCanvasElement[] } | null = null;

function beamsFor(world: number, w: number, h: number, sun: { x: number; y: number }) {
  if (isLite() || effects < 1) return null;
  const key = [world, w, h, sun.x | 0, sun.y | 0].join();
  if (beamsMade?.key !== key) beamsMade = { key, pair: [paintBeams(world, w, h, sun, 0), paintBeams(world, w, h, sun, 5)] };
  return beamsMade.pair;
}

function paintBeams(world: number, w: number, h: number, sun: { x: number; y: number }, seed: number) {
  const W = WORLDS[world];
  const k = 240 / Math.max(w, h);
  const c = offscreen(w * k, h * k);
  const g = c.getContext("2d")!;
  g.scale(k, k);
  const r = Math.hypot(w, h) * 0.85;
  const light = (a: number) => `rgba(${W.light.join()},${a * W.shafts})`;
  const glow = g.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, r);
  glow.addColorStop(0, light(0.95));
  glow.addColorStop(0.1, light(0.72));
  glow.addColorStop(0.45, light(0.36));
  glow.addColorStop(1, light(0));
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  // gaps between the beams, rubbed out in three widths on top of each other for a soft edge
  g.globalCompositeOperation = "destination-out";
  const n = 34;
  for (let j = 0; j < n; j++) {
    const i = j + seed * 3.7;
    const mid = ((j + 0.8 * Math.sin(i * 12.9)) / n) * Math.PI * 2;
    const half = 0.02 + 0.055 * Math.abs(Math.sin(i * 5.3));
    g.globalAlpha = 0.24 + 0.14 * Math.sin(i * 2.7);
    for (const part of [1, 0.7, 0.4]) {
      g.beginPath();
      g.moveTo(sun.x, sun.y);
      g.lineTo(sun.x + Math.cos(mid - half * part) * r * 1.2, sun.y + Math.sin(mid - half * part) * r * 1.2);
      g.lineTo(sun.x + Math.cos(mid + half * part) * r * 1.2, sun.y + Math.sin(mid + half * part) * r * 1.2);
      g.fill();
    }
  }
  return c;
}

/* ---------- keeping the frame rate ---------- */

/* Nobody can know beforehand what a device can paint. `pace` watches the time between frames and,
   when they keep coming late, takes the picture down a step: fewer pixels first, then no beams. */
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
/** the frame time one step up, and whether to stop trying */
let above = 0;
let settled = false;
/** the step to return to if trying full quality again turns out slower; -1 = not tried yet */
let back = -1;
let trial = false;

/** device pixels per CSS pixel to paint with right now */
export const quality = () => Math.min(capDpr(2), STEPS[step].dpr);

/** tell it about every frame while driving (ms since the one before); true = the quality changed */
export function pace(ms: number) {
  if (settled || ms > 250) return false; // (the tab was away, or a picture was loading)
  seen++;
  total += ms;
  if (ms > 21) late++; // under about 48 a second
  // judge after 45 frames, or about a second when they are very slow
  if (seen < 45 && (total < 1200 || seen < 6)) return false;
  const mean = total / seen;
  const slow = late > seen * 0.3;
  seen = late = total = 0;
  if (trial) {
    trial = false;
    // just as quick at full quality: the device holds the rate down itself (battery saver), so a
    // worse picture gains nothing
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
    // fewer pixels haven't helped: see whether full quality is really any slower
    back = step;
    trial = true;
    step = 0;
  } else if (step === STEPS.length - 1) return false;
  else {
    // on a screen with few pixels the first steps change nothing: go on to one that does
    const now = quality();
    do step++;
    while (step < STEPS.length - 1 && quality() === now && STEPS[step].effects === effects);
  }
  effects = STEPS[step].effects;
  return true;
}

/* ---------- ground ---------- */

const patterns = new WeakMap<object, CanvasPattern>();
/** metres covered by one repeat of the ground and surface pictures */
const GROUND_M = 10;
const SURFACE_M = 6;
/** where in the surface picture the drivable line is (0 = top edge): grass stands above it */
const SURFACE_LINE = 0.34;

/** fill the current path with soil, darker with depth; (ox, oy) is the world's origin on screen */
function soil(g: G, world: number, ppm: number, ox: number, oy: number, top: number, h: number) {
  const im = layer(world, "ground");
  g.fillStyle = WORLDS[world].soil;
  if (im) {
    const src = sized(im, GROUND_M * ppm * dprOf(g));
    let p = patterns.get(src);
    if (!p) patterns.set(src, (p = g.createPattern(src, "repeat")!));
    const s = (GROUND_M * ppm) / src.width;
    p.setTransform(new DOMMatrix([s, 0, 0, s, ox % (GROUND_M * ppm), oy % (GROUND_M * ppm)]));
    g.fillStyle = p;
  }
  g.fill();
  const dark = g.createLinearGradient(0, top, 0, h);
  dark.addColorStop(0, "rgba(0,0,0,0.05)");
  dark.addColorStop(1, "rgba(0,0,0,0.6)");
  g.fillStyle = dark;
  g.fill();
}

/** one metre of the surface strip starting at metre i, its left edge at (x, y), sheared to the slope */
function slice(g: G, im: HTMLCanvasElement | HTMLImageElement, i: number, x: number, y: number, slope: number, ppm: number) {
  const d = dprOf(g);
  const sw = im.width / SURFACE_M;
  // (the bottom rows have faded out: no need to paint them)
  const sh = im.height * 0.9;
  const thick = ((im.height * SURFACE_M) / im.width) * ppm;
  g.setTransform(d, d * slope, 0, d, d * x, d * (y - thick * SURFACE_LINE));
  g.drawImage(im, (((i % SURFACE_M) + SURFACE_M) % SURFACE_M) * sw, 0, sw, sh, 0, 0, ppm + 0.7, thick * 0.9);
}

/* ---------- small pieces ---------- */

/** a soft round puff in a colour, for dust and smoke */
const puffs = new Map<string, HTMLCanvasElement>();
function puff(color: string) {
  let c = puffs.get(color);
  if (!c) {
    c = offscreen(64, 64);
    const g = c.getContext("2d")!;
    // a few overlapping blobs, so it isn't a perfect disc
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const x = 32 + Math.cos(a) * (i ? 10 : 0);
      const y = 32 + Math.sin(a) * (i ? 9 : 0);
      const r = 14 + ((i * 7) % 8);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(0,0,0,0.38)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    }
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, 64, 64);
    puffs.set(color, c);
  }
  return c;
}

function specks(g: G, run: Run, X: (x: number) => number, Y: (y: number) => number, ppm: number) {
  for (const s of run.specks) {
    if (s.life <= 0) continue;
    const k = s.life / s.max;
    if (s.g > 5) {
      // bits: coin sparkle, broken parts
      g.globalAlpha = Math.min(1, k * 2);
      g.fillStyle = s.color;
      const r = s.size * ppm * 0.6;
      g.save();
      g.translate(X(s.x), Y(s.y));
      g.rotate(s.x * 9);
      g.fillRect(-r, -r * 0.6, r * 2, r * 1.2);
      g.restore();
    } else {
      g.globalAlpha = Math.min(1, k * 1.3) * 0.75;
      const r = s.size * ppm * (3.4 - k * 2);
      g.drawImage(puff(s.color), X(s.x) - r, Y(s.y) - r, r * 2, r * 2);
    }
  }
  g.globalAlpha = 1;
}

const shadowOf = () => puff("#000");
function shadow(g: G, x: number, y: number, a: number, half: number, tall: number, alpha: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.globalAlpha = alpha;
  g.drawImage(shadowOf(), -half, -tall, half * 2, tall * 2);
  g.restore();
}

/** the box a body picture covers, in metres (centred on the chassis) */
const bodyBox = (v: VehicleSpec) => ({ w: v.length * 1.12, h: v.height * 1.9 });

/** a vehicle at (x, y) on screen; wheels are given in screen pixels too */
function vehicle(g: G, id: string, spec: VehicleSpec, x: number, y: number, a: number, ppm: number, wheels: { x: number; y: number; a: number }[], wrecked = false) {
  const b = bodyBox(spec);
  const place = (im: HTMLImageElement | undefined) => {
    if (!im) return;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    if (wrecked) g.transform(0.94, 0.05, -0.09, 0.86, 0, 0); // crumpled
    g.drawImage(sized(im, b.w * ppm * dprOf(g)), (-b.w / 2) * ppm, (-b.h / 2 + spec.drop) * ppm, b.w * ppm, b.h * ppm);
    g.restore();
  };
  const turnWheels = () => {
    const im = part(id, "wheel");
    const r = spec.wheelR * ppm;
    const src = im && sized(im, r * 2 * dprOf(g));
    if (src)
      for (const q of wheels) {
        g.save();
        g.translate(q.x, q.y);
        g.rotate(q.a);
        g.drawImage(src, -r, -r, r * 2, r * 2);
        g.restore();
      }
  };
  place(part(id, "back"));
  if (!spec.openWheels) turnWheels();
  place(part(id, "body"));
  if (spec.openWheels) turnWheels();
}

/* ---------- a run ---------- */

const buf: number[] = [];

export function drawRun(g: G, run: Run, vehicleId: string, w: number, h: number) {
  const ppm = scaleFor(w, h) * run.cam.zoom;
  const { x: cx, y: cy } = run.cam;
  const ax = w * (w < h ? 0.4 : 0.36);
  const ay = h * (w < h ? 0.55 : 0.6);
  // a crash jolts the picture, dying away
  const jolt = run.shake * run.shake * ppm * 0.45;
  const jx = Math.sin(run.shake * 71) * jolt;
  const jy = Math.cos(run.shake * 53) * jolt;
  const X = (x: number) => ax + jx + (x - cx) * ppm;
  const Y = (y: number) => ay + jy - (y - cy) * ppm;
  const d = dprOf(g);
  g.setTransform(d, 0, 0, d, 0, 0);
  const T = run.terrain;
  const x0 = cx - ax / ppm - 1;
  const x1 = cx + (w - ax) / ppm + 1;
  T.samples(x0, x1, buf);
  let low = Infinity;
  for (let i = 1; i < buf.length; i += 2) low = Math.min(low, buf[i]);
  drawBackdrop(g, run.world, w, h, ppm, cx, cy, ay, Math.min(h, Math.max(0, Y(low) + 2)), run.time);

  g.beginPath();
  g.moveTo(Math.min(0, X(buf[0])), h + 2);
  g.lineTo(Math.min(0, X(buf[0])), Y(buf[1]));
  for (let i = 0; i < buf.length; i += 2) g.lineTo(X(buf[i]), Y(buf[i + 1]));
  g.lineTo(X(buf[buf.length - 2]), h + 2);
  g.closePath();
  soil(g, run.world, ppm, X(0), Y(0), ay, h);
  const edge = layer(run.world, "surface");
  const strip = edge && sized(edge, SURFACE_M * ppm * d);
  const surface = (from: number, to: number) => {
    if (!strip) return;
    for (let i = 0; i + 3 < buf.length; i += 2) if (buf[i] + 1 > from && buf[i] < to) slice(g, strip, buf[i], X(buf[i]), Y(buf[i + 1]), buf[i + 1] - buf[i + 3], ppm);
    g.setTransform(d, 0, 0, d, 0, 0);
  };
  surface(-Infinity, Infinity);

  // finish flag
  if (run.length !== null) {
    const im = prop("finish");
    const fx = 10 + run.length;
    const fh = 4.6 * ppm;
    if (im && fx > x0 - 4 && fx < x1) g.drawImage(im, X(fx), Y(T.h(fx)) - fh + ppm * 0.1, (fh * im.naturalWidth) / im.naturalHeight, fh);
  }
  // coins and cans
  const t = run.time;
  for (const c of T.coins) {
    if (c.taken || c.x < x0 || c.x > x1) continue;
    const big = c.value >= 25;
    const im = prop(big ? "coinBig" : "coin");
    if (!im) continue;
    const r = (big ? 0.6 : 0.42) * ppm;
    const turn = 0.14 + 0.86 * Math.abs(Math.cos(t * 2.4 + c.x * 0.4));
    g.drawImage(sized(im, r * 2 * d), X(c.x) - r * turn, Y(c.y) - r, r * 2 * turn, r * 2);
  }
  const can = prop("fuel");
  if (can)
    for (const c of T.cans) {
      if (c.taken || c.x < x0 || c.x > x1) continue;
      const hh = 1.35 * ppm;
      const ww = (hh * can.naturalWidth) / can.naturalHeight;
      shadow(g, X(c.x), Y(T.h(c.x)), -Math.atan(T.slope(c.x)), ww * 0.7, ppm * 0.16, 0.6);
      g.drawImage(sized(can, ww * d), X(c.x) - ww / 2, Y(c.y + Math.sin(t * 3 + c.x) * 0.1) - hh / 2, ww, hh);
    }

  // shadows: a soft one under the car, a dark one where each tyre meets the ground
  const car = run.car;
  const up = Math.max(0, 1 - (car.y - T.h(car.x) - 1) / 7);
  const lean = -Math.atan(T.slope(car.x));
  if (up > 0) shadow(g, X(car.x - 0.25), Y(T.h(car.x)), lean, car.spec.length * 0.78 * ppm, 0.34 * ppm, 0.95 * up);
  for (const q of car.wheels) if (q.contact) shadow(g, X(q.cx), Y(T.h(q.cx)), lean, car.spec.wheelR * 1.25 * ppm, 0.15 * ppm, 1);
  vehicle(g, vehicleId, car.spec, X(car.x), Y(car.y), -car.a, ppm, car.wheels.map((q) => ({ x: X(q.cx), y: Y(q.cy), a: -q.angle })), car.wrecked);
  // the grass, stones or snow nearest to us stands in front of the tyres
  g.globalAlpha = 0.85;
  surface(car.x - car.spec.length, car.x + car.spec.length);
  g.globalAlpha = 1;
  specks(g, run, X, Y, ppm);

  // floating notes (flips, fuel)
  g.textAlign = "center";
  run.notes.forEach((n, i) => {
    const k = n.t / 1.4;
    g.globalAlpha = Math.max(0, 1 - k * k);
    g.font = `800 ${Math.max(15, ppm * 0.6)}px Inter, system-ui, sans-serif`;
    g.lineWidth = 4;
    g.lineJoin = "round";
    g.strokeStyle = "rgba(20,16,10,0.75)";
    const ny = Y(car.y + 2.8) - k * 30 - i * 24;
    g.strokeText(n.text, X(car.x), ny);
    g.fillStyle = n.color;
    g.fillText(n.text, X(car.x), ny);
  });
  g.globalAlpha = 1;
}

/* ---------- menu ---------- */

/** how far below its mounts a standing vehicle's wheel centres hang (m) */
const REACH = 0.55;

/** your vehicle driving through a world: the banner over the menu */
export function drawScene(g: G, world: number, id: string, w: number, h: number, t: number) {
  const spec = VEHICLES[id];
  const d = dprOf(g);
  const ppm = h / 5.4;
  const road = h * 0.84;
  const camX = t * 5;
  g.setTransform(d, 0, 0, d, 0, 0);
  drawBackdrop(g, world, w, h, ppm, camX, 0, road, road + 2, t);
  g.beginPath();
  g.rect(0, road, w, h - road);
  soil(g, world, ppm, -camX * ppm, road, road, h);
  const edge = layer(world, "surface");
  const strip = edge && sized(edge, SURFACE_M * ppm * d);
  const surface = () => {
    if (!strip) return;
    for (let i = Math.floor(camX); (i - camX) * ppm < w; i++) slice(g, strip, i, (i - camX) * ppm, road, 0, ppm);
    g.setTransform(d, 0, 0, d, 0, 0);
  };
  surface();
  const reach = spec.rest * REACH;
  const x = w / 2;
  const y = road - (reach - spec.rear[1] + spec.wheelR) * ppm;
  shadow(g, x - 0.2 * ppm, road, 0, spec.length * 0.78 * ppm, 0.3 * ppm, 0.95);
  const turn = (camX / spec.wheelR) % (Math.PI * 2);
  vehicle(g, id, spec, x, y + Math.sin(t * 11) * 0.012 * ppm, Math.sin(t * 5.3) * 0.004, ppm, [spec.rear, spec.front].map(([ox, oy]) => ({ x: x + ox * ppm, y: y + (reach - oy) * ppm, a: turn })));
  g.globalAlpha = 0.85;
  surface();
  g.globalAlpha = 1;
}

/** a vehicle standing on its wheels, fitted into w × h (garage and shop) */
export function drawVehicle(g: G, id: string, w: number, h: number) {
  const spec = VEHICLES[id];
  const b = bodyBox(spec);
  const reach = spec.rest * REACH;
  const low = -spec.rear[1] + reach + spec.wheelR;
  const top = b.h / 2 - spec.drop;
  const wide = Math.max(b.w, spec.front[0] - spec.rear[0] + spec.wheelR * 2);
  const ppm = Math.min(w / (wide + 0.3), h / (top + low + 0.25));
  const x = w / 2;
  const y = (top + 0.05) * ppm + (h - ppm * (top + low + 0.25)) * 0.8;
  shadow(g, x, y + low * ppm, 0, spec.length * 0.75 * ppm, 0.22 * ppm, 0.8);
  vehicle(g, id, spec, x, y, 0, ppm, [spec.rear, spec.front].map(([ox, oy]) => ({ x: x + ox * ppm, y: y + (reach - oy) * ppm, a: 0 })));
}
