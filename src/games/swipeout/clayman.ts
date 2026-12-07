/* Swipeout: the clay-man runner (public/models/swipeout/runner.glb = CocoLand's player-clayman.glb,
   the normal-build version from player-clayman-normal.blend).

   A rigged clay figure: one skinned body on a 42-bone skeleton, googly eyes (EyeL/R with PupilL/R
   inside) and a tongue on the jaw. It has no animation clips: every move is posed in code from the
   runner's state each frame, ported from CocoLand's AvatarMesh (all its moves except shooting):

     run        long loping strides, knees lifting on the swing, arms counter-swinging, body twist
     idle       a loose sway and the occasional head tilt
     jump       arms flung up and out, one knee tucked, a happy shout
     fall       windmilling arms and legs, mouth wide open
     knocked    head wobbling dizzily (on top of whatever they're doing)
     duck       a deep squat, leaning forward, arms tucked
     countdown  waving at the camera;  finished: cheering with little hops
   plus squash & stretch on take-off and landing, googly pupils that slosh with every move, and
   fingers that curl as they run. Poses ease into each other (no snapping between states).

   Note: three.js strips the dots from glTF node names, so Blender's "thigh.L" is "thighL" here.

   Loading: the file (≈390 KB, Draco-compressed) is fetched once per visit, only when a race starts;
   until it arrives (or if it can't load) the built-in mascot runs instead.
   Lite mode (phones): plain clay and eyes (no sheen / clear-coat), no shadow casting unless the
   scene has shadows. Bones are posed with a handful of quaternion multiplies per frame. */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { Runner } from "./world";

const URL = "/models/swipeout/runner.glb";
/** the model is 1.88 m tall; runners are 1.7 m in the game */
const SCALE = 1.7 / 1.88;

let loading: Promise<GLTF> | null = null;
/** Fetch (once) and parse the model. */
export function loadClayman() {
  if (!loading) {
    const draco = new DRACOLoader();
    draco.setDecoderPath("/draco/");
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
    loading = loader.loadAsync(URL).catch((e) => {
      loading = null; // try again next race
      throw e;
    });
  }
  return loading;
}

/** A bone we drive, with its rest orientation in the model's own space */
type Driven = { bone: THREE.Object3D; rest: THREE.Quaternion; rw: THREE.Quaternion; rwInv: THREE.Quaternion };

/** Googly pupil: a little puck rolling over the eyeball, pushed by gravity and the body's motion */
type Googly = { pivot: THREE.Object3D; eyeRest: THREE.Quaternion; x: number; y: number; vx: number; vy: number };

const POSE_KEYS = [
  "lean", "twist", "neck", "headX", "headY", "headZ", "jaw",
  "armL", "armR", "outL", "outR", "elbowL", "elbowR",
  "thighL", "thighR", "shinL", "shinR", "footL", "footR", "splayL", "splayR", "curl", "hipDrop",
] as const;
type Pose = Record<(typeof POSE_KEYS)[number], number>;
const restPose = (): Pose => Object.fromEntries(POSE_KEYS.map((k) => [k, 0])) as Pose;

const FINGERS = ["index1", "index2", "middle1", "middle2", "ring1", "ring2", "pinky1", "pinky2"];

export type Clay = {
  /** what the scene places (scaled to runner size) */
  root: THREE.Object3D;
  /** squash & stretch happens here, under the root */
  squash: THREE.Group;
  bones: Map<string, Driven>;
  hips0: number;
  mats: THREE.Material[];
  /** for the head: a holder that keeps the model's axes (hats / visors go here) */
  headHolder: THREE.Object3D | null;
  googly: Googly[];
  pose: Pose;
  /** stride / flail phase */
  phase: number;
  time: number;
  wave: number;
  /** squash spring: positive = squashed */
  sq: number;
  sqVel: number;
  wasGround: boolean;
  lastVx: number;
  lastVy: number;
  lastVz: number;
  /** vertical speed last frame, for the googly eyes */
  lastVyG: number;
};

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _eu = new THREE.Euler();
const _ax = new THREE.Vector3(1, 0, 0);
const _ay = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();

/** A tinted, posable copy of the model for one runner. */
export function makeClay(gltf: GLTF, color: string, lite: boolean, shadows: boolean): Clay {
  const figure = cloneSkinned(gltf.scene) as THREE.Group;
  // rest orientations in the model's own space
  figure.updateMatrixWorld(true);
  const rootInv = figure.matrixWorld.clone().invert();
  const restOf = (o: THREE.Object3D) => {
    const q = new THREE.Quaternion();
    new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld).decompose(new THREE.Vector3(), q, new THREE.Vector3());
    return q;
  };
  const bones = new Map<string, Driven>();
  figure.traverse((o) => {
    if (!(o as THREE.Bone).isBone) return;
    const rw = restOf(o);
    bones.set(o.name, { bone: o, rest: o.quaternion.clone(), rw, rwInv: rw.clone().invert() });
  });

  // materials: the player's colour of clay over the baked greyscale clay atlas; glossy eyes
  const tint = new THREE.Color(color);
  const mats: THREE.Material[] = [];
  let clayMat: THREE.Material | null = null;
  const eyeWhite = lite
    ? new THREE.MeshLambertMaterial({ color: "#f4f1e8" })
    : new THREE.MeshPhysicalMaterial({ color: "#f4f1e8", roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
  const pupilMat = lite
    ? new THREE.MeshLambertMaterial({ color: "#0b0b0b" })
    : new THREE.MeshPhysicalMaterial({ color: "#0b0b0b", roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  mats.push(eyeWhite, pupilMat);
  figure.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.frustumCulled = false; // skinned bounds don't follow the pose
    m.receiveShadow = false;
    const src = m.material as THREE.MeshStandardMaterial;
    if (src.name === "ClayMain") {
      if (!clayMat) {
        clayMat = lite
          ? new THREE.MeshLambertMaterial({ map: src.map, color: tint })
          : new THREE.MeshPhysicalMaterial({
              color: tint,
              map: src.map,
              normalMap: src.normalMap,
              normalScale: src.normalScale.clone(),
              roughness: 0.82,
              metalness: 0,
              // plasticine: a soft, dusty sheen at grazing angles and the faintest waxy coat
              sheen: 0.7,
              sheenColor: tint.clone().lerp(new THREE.Color("#ffffff"), 0.55),
              sheenRoughness: 0.55,
              clearcoat: 0.06,
              clearcoatRoughness: 0.6,
            });
        mats.push(clayMat);
      }
      m.material = clayMat;
      m.castShadow = shadows;
    } else if (src.name === "EyeWhite") {
      m.material = eyeWhite;
    } else if (src.name === "Pupil") {
      m.material = pupilMat;
    }
  });

  // googly eyes: a pivot at each eyeball centre carries its pupil round the surface
  const googly: Googly[] = [];
  for (const side of ["L", "R"]) {
    const eye = figure.getObjectByName(`Eye${side}`);
    const pupil = figure.getObjectByName(`Pupil${side}`);
    if (!eye || !pupil) continue;
    const pivot = new THREE.Group();
    eye.add(pivot);
    pivot.add(pupil);
    googly.push({ pivot, eyeRest: restOf(eye), x: 0, y: -1, vx: 0, vy: 0 });
  }

  // a holder on the head bone whose axes match the model's (for things worn on the head)
  let headHolder: THREE.Object3D | null = null;
  const head = bones.get("head");
  if (head) {
    headHolder = new THREE.Group();
    head.bone.add(headHolder);
    headHolder.quaternion.copy(head.rw).invert();
  }

  const squash = new THREE.Group();
  squash.add(figure);
  const root = new THREE.Group();
  root.scale.setScalar(SCALE);
  root.add(squash);
  return {
    root,
    squash,
    bones,
    hips0: bones.get("hips")?.bone.position.y ?? 0,
    mats,
    headHolder,
    googly,
    pose: restPose(),
    phase: 0,
    time: Math.random() * 10,
    wave: 0,
    sq: 0,
    sqVel: 0,
    wasGround: true,
    lastVx: 0,
    lastVy: 0,
    lastVz: 0,
    lastVyG: 0,
  };
}

/** Set a bone from a rotation in MODEL axes (x = pitch, y = turn, z = roll), on top of its rest pose. */
function setBone(c: Clay, name: string, x: number, y: number, z: number) {
  const b = c.bones.get(name);
  if (!b) return;
  _qa.setFromEuler(_eu.set(x, y, z, "XYZ"));
  b.bone.quaternion.copy(b.rest).multiply(_qb.copy(b.rwInv).multiply(_qa).multiply(b.rw));
}

/** Pose the clay man from the runner's state. (`_phase`: the mascot's stride; the clay keeps its own.) */
export function poseClay(c: Clay, r: Runner, t: number, dt: number, _phase?: number) {
  c.time += dt;
  const speed = Math.hypot(r.vx, r.vz);
  const falling = r.fall > 0;
  const knocked = r.stun > 0 && !falling;
  const air = !r.ground && !falling;
  const finished = r.fin !== null && r.ground;
  const pre = t < 0;

  // --- squash & stretch: a damped spring, kicked on landing and take-off
  if (r.ground && !c.wasGround) c.sqVel += Math.min(9, Math.abs(c.lastVy) * 0.85);
  else if (!r.ground && c.wasGround && r.vy > 2) c.sqVel -= 6;
  c.wasGround = r.ground;
  c.lastVy = r.vy;
  c.sqVel += (-c.sq * 220 - c.sqVel * 13) * dt;
  c.sq += c.sqVel * dt;
  let sq = THREE.MathUtils.clamp(c.sq, -0.35, 0.45);
  if (air) sq += THREE.MathUtils.clamp(-Math.abs(r.vy) * 0.012, -0.12, 0);
  const sy = 1 - sq * 0.5 + Math.sin(c.time * 2.4) * 0.012;
  const sxz = 1 / Math.sqrt(Math.max(0.4, sy)); // keep the volume
  c.squash.scale.set(sxz, sy, sxz);

  // --- this frame's target pose
  const p: Pose = restPose();
  if (falling) {
    // off the edge: flailing, kicking, mouth wide open
    c.phase += dt * 24;
    const ph = c.phase;
    p.armL = -2.2 + Math.sin(ph) * 0.6;
    p.armR = -2.2 - Math.sin(ph) * 0.6;
    p.outL = p.outR = 0.7 + Math.sin(ph * 1.3) * 0.4;
    p.elbowL = p.elbowR = 0.5;
    p.thighL = Math.sin(ph * 1.3) * 0.7;
    p.thighR = -p.thighL;
    p.shinL = p.shinR = 0.8;
    p.headZ = Math.sin(ph * 0.9) * 0.25;
    p.headX = -0.25;
    p.jaw = 0.42;
    p.curl = -0.3;
  } else if (r.crouch && r.ground) {
    // ducking: a deep squat, leaning forward, arms tucked, shuffling along
    c.phase += dt * (5 + speed * 1.45);
    const step = Math.sin(c.phase) * 0.25 * Math.min(1, speed / 7.5);
    p.thighL = -1.25 + step;
    p.thighR = -1.25 - step;
    p.shinL = p.shinR = 1.7;
    p.footL = p.footR = -0.45;
    p.lean = 0.55;
    p.hipDrop = 0.36;
    p.armL = p.armR = -0.7;
    p.elbowL = p.elbowR = 1.2;
    p.outL = p.outR = 0.25;
    p.curl = 0.6;
  } else if (air) {
    // jumping: arms flung up and out, one knee tucked, a happy shout
    c.phase += dt * 14;
    const ph = c.phase;
    p.armL = p.armR = -0.35;
    p.outL = 1.9 + Math.sin(ph) * 0.25;
    p.outR = 1.9 - Math.sin(ph) * 0.25;
    p.elbowL = p.elbowR = 0.35;
    p.thighL = -0.95;
    p.shinL = 1.4;
    p.thighR = 0.15;
    p.shinR = 0.55;
    p.footR = 0.4;
    p.splayL = p.splayR = 0.12;
    p.headX = -0.15;
    p.jaw = r.vy > 0 ? 0.3 : 0.18;
    p.curl = -0.25;
  } else if (speed > 0.4) {
    // long loping strides: knees lift on the swing, arms swing opposite with bent elbows
    c.phase += dt * (5 + speed * 1.45);
    const run = THREE.MathUtils.clamp((speed - 4) / 4, 0, 1);
    const s = Math.sin(c.phase);
    const co = Math.cos(c.phase);
    const reach = 0.5 + run * 0.35;
    p.thighL = -reach * s;
    p.thighR = reach * s;
    p.shinL = 0.15 + (0.9 + run * 0.7) * Math.max(0, co);
    p.shinR = 0.15 + (0.9 + run * 0.7) * Math.max(0, -co);
    p.footL = -0.35 * Math.max(0, co) + 0.2 * Math.max(0, -co);
    p.footR = -0.35 * Math.max(0, -co) + 0.2 * Math.max(0, co);
    p.armL = (0.45 + run * 0.4) * s;
    p.armR = -(0.45 + run * 0.4) * s;
    p.elbowL = 0.25 + run * 0.9 + Math.max(0, -s) * 0.3;
    p.elbowR = 0.25 + run * 0.9 + Math.max(0, s) * 0.3;
    p.outL = p.outR = 0.1 + run * 0.08;
    p.lean = 0.08 + run * 0.18 + (r.boost > 0 ? 0.18 : 0);
    p.twist = -s * 0.18;
    p.neck = run * 0.15;
    p.headX = -run * 0.2;
    p.headZ = s * 0.06;
    p.curl = 0.35 + run * 0.6;
    p.hipDrop = Math.abs(co) * 0.04 * run;
    if (r.slime > 0) {
      // slipping in slime: wobbly, arms out for balance
      p.outL = p.outR = 0.7 + Math.sin(c.time * 11) * 0.25;
      p.twist += Math.sin(c.time * 7) * 0.2;
      p.jaw = 0.15;
    }
  } else {
    // idle: a loose sway, the occasional head tilt, fingers relaxed
    c.phase += dt * 2;
    p.armL = Math.sin(c.phase) * 0.05;
    p.armR = -Math.sin(c.phase) * 0.05;
    p.outL = p.outR = 0.1;
    p.elbowL = p.elbowR = 0.15;
    p.headZ = Math.sin(c.time * 0.45) * 0.12;
    p.headY = Math.sin(c.time * 0.31) * 0.2;
    p.twist = Math.sin(c.time * 1.1) * 0.04;
    p.curl = 0.3;
  }

  if (knocked) {
    // bonked: head wobbling dizzily, mouth hanging open, arms thrown out
    p.headZ += Math.sin(c.time * 9) * 0.3;
    p.headY += Math.cos(c.time * 7) * 0.25;
    p.jaw = Math.max(p.jaw, 0.25);
    p.outL = Math.max(p.outL, 0.6);
    p.outR = Math.max(p.outR, 0.6);
  }
  if (pre) {
    // the countdown: facing the camera, waving
    c.wave += dt;
    p.armR = -0.2;
    p.outR = 2.6 + Math.sin(c.wave * 9) * 0.35;
    p.elbowR = 0.6;
    p.headY = Math.sin(t * 2) * 0.25;
    p.jaw = 0.12;
  }
  if (finished) {
    // cheering with little hops
    p.armL = p.armR = -0.3;
    p.outL = 2.7 + Math.sin(t * 10) * 0.2;
    p.outR = 2.7 + Math.sin(t * 10) * 0.2;
    p.elbowL = p.elbowR = 0.3;
    p.jaw = 0.35;
    p.curl = -0.3;
    p.hipDrop = -Math.abs(Math.sin(t * 7)) * 0.18;
  }

  // --- ease toward it (no snapping between states) and apply
  const k = Math.min(1, dt * 14);
  const e = c.pose;
  for (const key of POSE_KEYS) e[key] += (p[key] - e[key]) * k;

  setBone(c, "spine", e.lean * 0.5, e.twist * 0.5, 0);
  setBone(c, "chest", e.lean * 0.5, e.twist * 0.5, 0);
  setBone(c, "neck", e.neck, -e.twist * 0.5, 0);
  setBone(c, "head", e.headX - e.lean * 0.6, e.headY - e.twist * 0.5, e.headZ);
  setBone(c, "jaw", e.jaw, 0, 0);
  setBone(c, "upper_armL", e.armL, 0, e.outL);
  setBone(c, "upper_armR", e.armR, 0, -e.outR);
  setBone(c, "forearmL", -e.elbowL, 0, 0);
  setBone(c, "forearmR", -e.elbowR, 0, 0);
  setBone(c, "thighL", e.thighL, 0, e.splayL);
  setBone(c, "thighR", e.thighR, 0, -e.splayR);
  setBone(c, "shinL", e.shinL, 0, 0);
  setBone(c, "shinR", e.shinR, 0, 0);
  setBone(c, "footL", e.footL, 0, 0);
  setBone(c, "footR", e.footR, 0, 0);
  // fingers curl toward the palm (palms face the thighs); negative = splayed
  for (const f of FINGERS) {
    const seg = f.endsWith("1") ? 0.8 : 1.1;
    setBone(c, `${f}L`, 0, 0, -e.curl * seg);
    setBone(c, `${f}R`, 0, 0, e.curl * seg);
  }
  const hips = c.bones.get("hips")?.bone;
  if (hips) hips.position.y = c.hips0 - e.hipDrop / SCALE;

  updateGoogly(c, r, dt);
}

/** Googly eyes: gravity pulls each pupil down; the body's acceleration sloshes it; in free fall it floats. */
function updateGoogly(c: Clay, r: Runner, dt: number) {
  if (dt <= 0 || !c.googly.length) return;
  const clampA = (v: number) => THREE.MathUtils.clamp(v, -45, 45);
  const ax = clampA((r.vx - c.lastVx) / dt);
  const az = clampA((r.vz - c.lastVz) / dt);
  const ay = clampA((r.vy - c.lastVyG) / dt);
  c.lastVx = r.vx;
  c.lastVz = r.vz;
  c.lastVyG = r.vy;
  // the body's sideways acceleration, in the figure's own axes (its left is +X)
  c.root.getWorldQuaternion(_qw);
  _v.set(ax, 0, az).applyQuaternion(_qw.invert());
  const right = _v.x;
  for (let i = 0; i < c.googly.length; i++) {
    const g = c.googly[i];
    const fx = -right * 0.09 + Math.sin(c.time * 3 + i) * 0.05;
    const fy = -(9.8 + (r.ground ? 0 : ay)) * 0.09 - (r.ground ? ay * 0.05 : 0);
    g.vx += (fx * 9 - g.vx * 3.2) * dt;
    g.vy += (fy * 9 - g.vy * 3.2) * dt;
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    const len = Math.hypot(g.x, g.y);
    if (len > 1) {
      // hit the rim: stay inside, lose the outward speed, keep sliding along it
      g.x /= len;
      g.y /= len;
      const out = g.vx * g.x + g.vy * g.y;
      if (out > 0) {
        g.vx -= out * g.x * 1.35;
        g.vy -= out * g.y * 1.35;
      }
    }
    _qa.setFromAxisAngle(_ay, g.x * 0.5);
    _qb.setFromAxisAngle(_ax, -g.y * 0.4);
    _qa.multiply(_qb);
    g.pivot.quaternion.copy(g.eyeRest).invert().multiply(_qa).multiply(g.eyeRest);
  }
}

export function disposeClay(c: Clay) {
  c.mats.forEach((m) => m.dispose());
  c.root.removeFromParent();
}
