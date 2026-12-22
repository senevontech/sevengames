/* Blindshot: the numbers. No drawing and no React here, so the rules can be run anywhere.
   Metres. The shooter's view: the shooter stands at z > 0 and looks towards -z at the hider's five
   covers. A person's own axes: x to their left, y up, z the way they face. */

export type WeaponId = "bsw:spear" | "bsw:bow" | "bsw:pistol" | "bsw:rifle";
export type Weapon = {
  key: "spear" | "bow" | "pistol" | "rifle";
  name: string;
  blurb: string;
  /** shots each turn */
  shots: number;
  body: number;
  limb: number;
  /** half the width of what flies: a thicker one catches more */
  r: number;
  /** how far the aim wanders (radians) */
  sway: number;
  /** m/s, for show: every shot lands where it was aimed */
  speed: number;
  /** field of view while aiming, and through the scope */
  fov: number;
  scope?: number;
  /** seconds before the next shot */
  reload: number;
};
/* Prices are on the server (supabase/shop.sql). Keep the ids in sync with it. */
export const WEAPONS: Record<WeaponId, Weapon> = {
  "bsw:spear": { key: "spear", name: "Spear", blurb: "One heavy throw a turn. Unsteady, but a hit to the body is the end of it.", shots: 1, body: 100, limb: 45, r: 0.06, sway: 0.016, speed: 19, fov: 40, reload: 1.5 },
  "bsw:bow": { key: "bow", name: "Bow", blurb: "Two arrows a turn. Quiet, quick and steadier than a spear.", shots: 2, body: 60, limb: 32, r: 0.035, sway: 0.011, speed: 38, fov: 38, reload: 1.3 },
  "bsw:pistol": { key: "pistol", name: "Pistol", blurb: "Three rounds a turn, so you can search a second hiding place.", shots: 3, body: 46, limb: 25, r: 0.025, sway: 0.009, speed: 120, fov: 34, reload: 0.7 },
  "bsw:rifle": { key: "rifle", name: "Rifle", blurb: "Two scoped rounds a turn. The steadiest aim there is.", shots: 2, body: 100, limb: 50, r: 0.025, sway: 0.005, speed: 200, fov: 36, scope: 15, reload: 1.2 },
};
export const DEFAULT_WEAPON: WeaponId = "bsw:spear";
export const weaponOf = (id: string | null | undefined): WeaponId => (id && id in WEAPONS ? (id as WeaponId) : DEFAULT_WEAPON);

export type ArenaId = "yard" | "freight";
export const ARENAS: Record<ArenaId, { name: string }> = { yard: { name: "Farmyard" }, freight: { name: "Rail yard" } };

/* The covers, from the hider's left to right as `u` grows (must match COVERS in asset-sources/blindshot/arena.py).
   Behind a tall one you stand or kneel, behind a low one you kneel or lie flat. */
export const COVERS = [
  { u: -4.7, d: 0.5, tall: true },
  { u: -2.35, d: 0, tall: false },
  { u: 0, d: 0.8, tall: true },
  { u: 2.35, d: 0, tall: false },
  { u: 4.7, d: 0.5, tall: true },
] as const;
export const COVER_W = 1.95;
export const coverHeight = (i: number) => (COVERS[i].tall ? 1.95 : 1.32);
/** from the middle of the yard to the covers */
export const LINE = 5.4;
/** where every shot starts */
export const EYE = { x: 0, y: 1.66, z: 5 };
/** how far to either side of a cover's middle you can shift */
export const SHIFT = 0.5;
/** how far behind the cover's middle you are */
const BACK = { stand: 0.84, kneel: 0.86, prone: 1.0 } as const;

export type Pose = "stand" | "kneel" | "prone";
/** `off`: -1 (their left) to 1 (their right) */
export type Hide = { cover: number; off: number; low: boolean };
export const poseOf = (h: Hide): Pose => (COVERS[h.cover].tall ? (h.low ? "kneel" : "stand") : h.low ? "prone" : "kneel");
export const poseName: Record<Pose, string> = { stand: "Standing", kneel: "Kneeling", prone: "Lying flat" };

/** where the hider's feet are, in the shooter's view. Off-centre covers are seen at an angle, so
    the hider moves outwards a little to stay in their shelter */
export function placeOf(h: Hide): { x: number; z: number } {
  const c = COVERS[h.cover];
  const cz = -(LINE + c.d);
  const z = cz - BACK[poseOf(h)];
  const k = (EYE.z - z) / (EYE.z - cz);
  return { x: -(c.u + h.off * SHIFT) * k, z };
}

export type Zone = "head" | "body" | "arm" | "leg";
type P3 = readonly [number, number, number];
type Capsule = { zone: Zone; a: P3; b: P3; r: number };
/* Joints of the posed people (out/people/rook.json, from people.py), so shots hit what is drawn. */
const J: Record<Pose, Record<"head" | "crown" | "neck" | "chest" | "pelvis" | "shoulder" | "elbow" | "hand" | "hip" | "kneeL" | "kneeR" | "footL" | "footR", P3>> = {
  stand: { head: [0, 1.583, 0.098], crown: [0, 1.74, 0.115], neck: [0, 1.491, 0.057], chest: [0, 1.145, -0.023], pelvis: [0, 0.929, 0.007], shoulder: [0.201, 1.386, 0.051], elbow: [0.332, 1.177, 0.131], hand: [0.2, 1.282, 0.33], hip: [0.114, 0.916, 0], kneeL: [0.136, 0.521, 0.192], kneeR: [-0.144, 0.486, 0.094], footL: [0.14, 0.073, 0.1], footR: [-0.14, 0.073, -0.1] },
  kneel: { head: [0, 1.067, 0.175], crown: [0, 1.224, 0.192], neck: [0, 0.983, 0.12], chest: [0, 0.678, -0.062], pelvis: [0, 0.463, -0.053], shoulder: [0.201, 0.884, 0.082], elbow: [0.286, 0.645, 0.134], hand: [0.18, 0.72, 0.36], hip: [0.114, 0.45, -0.063], kneeL: [0.133, 0.518, 0.372], kneeR: [-0.137, 0.07, -0.053], footL: [0.14, 0.073, 0.27], footR: [-0.13, 0.1, -0.5] },
  prone: { head: [0, 0.372, 0.217], crown: [0, 0.53, 0.218], neck: [0, 0.312, 0.137], chest: [0, 0.238, -0.211], pelvis: [0, 0.17, -0.42], shoulder: [0.201, 0.273, 0.038], elbow: [0.203, 0.147, 0.265], hand: [0.13, 0.06, 0.5], hip: [0.114, 0.18, -0.434], kneeL: [0.144, 0.089, -0.864], kneeR: [-0.144, 0.089, -0.864], footL: [0.17, 0.1, -1.32], footR: [-0.17, 0.1, -1.32] },
};
const flip = (p: P3): P3 => [-p[0], p[1], p[2]];
const mid = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const BODIES = Object.fromEntries(
  (Object.keys(J) as Pose[]).map((k) => {
    const j = J[k];
    const list: Capsule[] = [
      { zone: "head", a: mid(j.head, j.crown, 0.25), b: mid(j.head, j.crown, 0.7), r: 0.105 },
      { zone: "body", a: mid(j.neck, j.chest, 0.3), b: j.pelvis, r: 0.165 },
    ];
    for (const s of [1, -1]) {
      const m = (p: P3) => (s > 0 ? p : flip(p));
      list.push({ zone: "body", a: mid(m(j.shoulder), j.neck, 0.35), b: mid(m(j.hip), j.pelvis, 0.2), r: 0.11 });
      list.push({ zone: "arm", a: m(j.shoulder), b: m(j.elbow), r: 0.062 }, { zone: "arm", a: m(j.elbow), b: m(j.hand), r: 0.055 });
      const knee = s > 0 ? j.kneeL : j.kneeR;
      const foot = s > 0 ? j.footL : j.footR;
      list.push({ zone: "leg", a: m(j.hip), b: knee, r: 0.085 }, { zone: "leg", a: knee, b: foot, r: 0.065 });
    }
    return [k, list];
  }),
) as Record<Pose, Capsule[]>;

export type Aim = { yaw: number; pitch: number };
/** to the right and up are positive */
export const direction = (a: Aim): P3 => [Math.sin(a.yaw) * Math.cos(a.pitch), Math.sin(a.pitch), -Math.cos(a.yaw) * Math.cos(a.pitch)];
export const aimAt = (x: number, y: number, z: number): Aim => ({ yaw: Math.atan2(x - EYE.x, EYE.z - z), pitch: Math.atan2(y - EYE.y, Math.hypot(x - EYE.x, z - EYE.z)) });
/** how far you can turn while aiming */
export const LIMIT = { yaw: 0.62, up: 0.12, down: -0.24 };
export const clampAim = (a: Aim): Aim => ({ yaw: Math.min(LIMIT.yaw, Math.max(-LIMIT.yaw, a.yaw)), pitch: Math.min(LIMIT.up, Math.max(LIMIT.down, a.pitch)) });
/** what is sent and judged: the same numbers on both devices */
export const roundAim = (a: Aim): Aim => ({ yaw: Math.round(a.yaw * 1e5) / 1e5, pitch: Math.round(a.pitch * 1e5) / 1e5 });

/** shortest distance between a line from the eye and a segment */
function lineToSegment(d: P3, a: P3, b: P3) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const wx = a[0] - EYE.x, wy = a[1] - EYE.y, wz = a[2] - EYE.z;
  const uu = ux * ux + uy * uy + uz * uz;
  const ud = ux * d[0] + uy * d[1] + uz * d[2];
  const wu = wx * ux + wy * uy + wz * uz;
  const wd = wx * d[0] + wy * d[1] + wz * d[2];
  const den = uu - ud * ud;
  const s = den < 1e-9 ? 0 : Math.min(1, Math.max(0, (ud * wd - wu) / den));
  const t = wd + ud * s;
  return Math.hypot(wx + ux * s - d[0] * t, wy + uy * s - d[1] * t, wz + uz * s - d[2] * t);
}

/** what a shot hits behind the covers: every cover can be shot through */
export function judge(h: Hide, aim: Aim, w: Weapon): Zone | null {
  const at = placeOf(h);
  const d = direction(aim);
  let best: Zone | null = null;
  const rank: Record<Zone, number> = { head: 3, body: 2, leg: 1, arm: 1 };
  for (const c of BODIES[poseOf(h)]) {
    const put = (p: P3): P3 => [p[0] + at.x, p[1], p[2] + at.z];
    if (lineToSegment(d, put(c.a), put(c.b)) <= c.r + w.r && (!best || rank[c.zone] > rank[best])) best = c.zone;
  }
  return best;
}
export const damageOf = (z: Zone, w: Weapon) => (z === "head" ? 100 : z === "body" ? w.body : w.limb);

/** the middle of a part of the hider, to aim at */
export function targetOf(h: Hide, part: "head" | "body"): P3 {
  const at = placeOf(h);
  const j = J[poseOf(h)];
  const p = part === "head" ? mid(j.head, j.crown, 0.45) : mid(j.neck, j.pelvis, 0.45);
  return [p[0] + at.x, p[1], p[2] + at.z];
}

export const HP = 100;
export const HIDE_SECS = 15;
export const AIM_SECS = 20;

/** the noise a hider makes: it came from behind this cover or the next one (the lower of the two) */
export const noiseFor = (cover: number, rnd: number) => (cover === 0 ? 0 : cover === COVERS.length - 1 ? COVERS.length - 2 : rnd < 0.5 ? cover - 1 : cover);
export const noiseFits = (noise: number, cover: number) => cover === noise || cover === noise + 1;

export const validHide = (h: unknown): h is Hide => {
  const x = h as Hide;
  return !!x && Number.isInteger(x.cover) && x.cover >= 0 && x.cover < COVERS.length && typeof x.off === "number" && Math.abs(x.off) <= 1 && typeof x.low === "boolean";
};

/** for the leaderboard: a quick win with health left scores most */
export const winPoints = (hp: number, turns: number, headshots: number) => 300 + hp * 4 + headshots * 100 + Math.max(0, 12 - turns) * 25;
export const XP = { cpu: { easy: 15, normal: 25, hard: 40 }, cpuLoss: 8, online: 60, onlineLoss: 20 } as const;
