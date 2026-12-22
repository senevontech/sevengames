/* Blindshot's 3D view. The world is always seen from one player's side: they are at z > 0, the
   other player at z < 0. The yard, covers and surroundings carry light baked in Blender, so they
   are drawn without any lighting; only the two people, their weapons and the shots are live. */
import * as THREE from "three";
import { COVERS, COVER_W, EYE, LINE, coverHeight, direction, placeOf, poseOf, type Aim, type Hide, type Weapon } from "./config";
import { attachOf, type ArenaArt, type PersonArt, type PersonId } from "./art";

export type Who = "me" | "foe";
export type Clip = "idle" | "stand" | "kneel" | "prone" | "dead" | "run" | "pistol" | "rifle" | "bow" | "bow_out" | "spear" | "spear_out";
export type Cam =
  | { kind: "menu" }
  /** behind your own covers, choosing one */
  | { kind: "hide"; x: number }
  /** over your shoulder, aiming */
  | { kind: "aim"; aim: Aim; fov: number }
  /** hidden, watching the other player aim */
  | { kind: "watch" }
  /** round the back of someone's cover */
  | { kind: "reveal"; who: Who };

const V = THREE.Vector3;
const Y = new V(0, 1, 0);
const tmp = new V();
const tmp2 = new V();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
/** Blender's axes to glTF's, for things hung on a bone */
const TO_BONE = new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), Math.PI / 2);
const ease = (k: number) => k * k * (3 - 2 * k);

/** a soft round spot, for shadows, smoke and dust */
function softSpot(power: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const d = g.createImageData(64, 64);
  for (let i = 0; i < 64 * 64; i++) {
    const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32;
    d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = 255;
    d.data[i * 4 + 3] = 255 * Math.max(0, 1 - r) ** power;
  }
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}

/* ---------------- a person ---------------- */
class Actor {
  root = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private bones = new Map<string, THREE.Object3D>();
  private now: Clip = "idle";
  private rate = 6;
  private arms = new Map<Weapon["key"], THREE.Group>();
  held: Weapon["key"] | null = null;
  /** lean the upper body up or down with the aim */
  pitch = 0;
  private kick = 0;
  private flinch = 0;
  private t = Math.random() * 9;
  private made: THREE.Material[] = [];
  private bent = new Map<THREE.Object3D, THREE.Quaternion>();

  constructor(
    private who: PersonId,
    art: PersonArt,
    lite: boolean,
  ) {
    this.root.add(art.scene);
    art.scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o);
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      m.castShadow = true;
      const s = m.material as THREE.MeshStandardMaterial;
      const hair = s.name.endsWith("hair") || s.name === "brows";
      if (hair) {
        s.transparent = false;
        s.alphaTest = 0.45;
        s.side = THREE.DoubleSide;
        s.depthWrite = true;
      }
      if (lite && !m.userData.lite) {
        m.userData.lite = true;
        const l = new THREE.MeshLambertMaterial({ map: s.map, alphaTest: s.alphaTest, side: s.side, name: s.name });
        this.made.push(l);
        m.userData.full = s;
        m.material = l;
      } else if (!lite && m.userData.full) {
        m.material = m.userData.full as THREE.Material;
        m.userData.lite = false;
      }
    });
    this.mixer = new THREE.AnimationMixer(art.scene);
    for (const c of art.clips) {
      const a = this.mixer.clipAction(c);
      a.play();
      a.setEffectiveWeight(c.name === "idle" ? 1 : 0);
      this.actions.set(c.name, a);
    }
  }

  give(k: Weapon["key"], model: THREE.Group) {
    const at = attachOf(this.who, k);
    const g = new THREE.Group();
    g.add(model.clone());
    g.traverse((o) => (o.castShadow = true));
    g.position.fromArray(at.pos);
    g.quaternion.fromArray(at.quat).multiply(TO_BONE);
    g.visible = false;
    this.bones.get(at.bone)?.add(g);
    this.arms.set(k, g);
  }
  hold(k: Weapon["key"] | null) {
    this.held = k;
    this.arms.forEach((g, n) => (g.visible = n === k));
  }
  weapon(k: Weapon["key"]) {
    return this.arms.get(k);
  }
  bone(n: string, out: THREE.Vector3) {
    const b = this.bones.get(n);
    return b ? b.getWorldPosition(out) : out.copy(this.root.position);
  }
  pose(c: Clip, rate = 6) {
    this.now = c;
    this.rate = rate;
    if (rate >= 99) this.actions.forEach((a, n) => a.setEffectiveWeight(n === c ? 1 : 0));
  }
  recoil(k: number) {
    this.kick = k;
  }
  hurt() {
    this.flinch = 1;
  }
  update(dt: number) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * this.rate);
    this.actions.forEach((a, n) => a.setEffectiveWeight(a.getEffectiveWeight() + ((n === this.now ? 1 : 0) - a.getEffectiveWeight()) * k));
    // the mixer skips bones whose value hasn't changed, so take last frame's extra turn off first
    this.bent.forEach((q, b) => b.quaternion.copy(q));
    this.bent.clear();
    this.mixer.update(dt);
    this.kick *= Math.exp(-dt * 9);
    this.flinch *= Math.exp(-dt * 5);
    if (this.now === "dead") return;
    // breathing, the lean of the aim, recoil and pain, on top of the pose
    const breath = Math.sin(this.t * 1.9) * 0.012;
    this.root.updateMatrixWorld(true);
    const right = tmp.set(1, 0, 0).applyQuaternion(this.root.quaternion);
    for (const [n, a] of [
      ["spine_02", breath - this.pitch * 0.5 - this.kick * 0.12 + this.flinch * 0.35],
      ["spine_03", -this.pitch * 0.5 - this.kick * 0.1],
    ] as const) {
      const b = this.bones.get(n);
      if (!b?.parent) continue;
      this.bent.set(b, b.quaternion.clone());
      b.parent.getWorldQuaternion(q1);
      q2.setFromAxisAngle(right, a);
      // world turn, told in the parent's axes
      b.quaternion.premultiply(q1.clone().invert().multiply(q2).multiply(q1));
    }
  }
  dispose() {
    this.mixer.stopAllAction();
    this.arms.forEach((g) => g.removeFromParent());
    this.made.forEach((m) => m.dispose());
    this.root.clear();
  }
}

/* ---------------- shots ---------------- */
type Flight = { o: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; T: number; arc: number; keep: boolean; done: () => void };
type Puff = { s: THREE.Sprite; v: THREE.Vector3; t: number; T: number; size: number; grow: number; a: number };
type Chip = { m: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3; t: number };

export class View {
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.08, 140);
  private sun = new THREE.DirectionalLight(0xfff0dd, 3);
  private actors: Partial<Record<Who, Actor>> = {};
  private blobs: Record<Who, THREE.Mesh>;
  private arena = new THREE.Group();
  private props: Partial<Record<Who, THREE.Mesh>> = {};
  private env: THREE.Texture | null = null;
  private owned: { dispose(): void }[] = [];
  private arenaOwned: { dispose(): void }[] = [];
  private spot = softSpot(1.6);
  private flights: Flight[] = [];
  private puffs: Puff[] = [];
  private pool: THREE.Sprite[] = [];
  private chips: Chip[] = [];
  private marks: THREE.Object3D[] = [];
  private flash: THREE.Sprite;
  private flashT = 0;
  private hole: THREE.Mesh;
  private string: THREE.Line;
  private nocked: THREE.Group | null = null;
  private arrow: THREE.Group | null = null;
  private spear: THREE.Group | null = null;
  private strung: Who | null = null;
  private drawn = 0;
  private shake = 0;
  private t = 0;
  private cam: Cam = { kind: "menu" };
  private from = { p: new V(), q: new THREE.Quaternion(), fov: 42 };
  private want = { p: new V(0, 2, 9), q: new THREE.Quaternion(), fov: 42 };
  private blend = 1;
  private blendT = 1;
  private feet: Record<Who, { x: number; z: number; goal: { x: number; z: number; then: Clip } | null }> = { me: { x: 0, z: 0, goal: null }, foe: { x: 0, z: 0, goal: null } };
  private ray = new THREE.Raycaster();

  constructor(
    canvas: HTMLCanvasElement,
    private lite: boolean,
  ) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: "high-performance" });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.shadowMap.enabled = !lite;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0x9fb6cc);
    this.scene.add(this.arena, this.sun, this.sun.target);
    if (!lite) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(1024, 1024);
      const c = this.sun.shadow.camera;
      c.left = c.bottom = -3.2;
      c.right = c.top = 3.2;
      c.near = 1;
      c.far = 30;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.02;
      // the live people's shadows on the baked ground
      const m = new THREE.ShadowMaterial({ opacity: 0.55 });
      const g = new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2);
      const s = new THREE.Mesh(g, m);
      s.position.y = 0.012;
      s.receiveShadow = true;
      s.renderOrder = 1;
      this.scene.add(s);
      this.owned.push(m, g);
    }
    const bm = new THREE.MeshBasicMaterial({ map: this.spot, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    const bg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.owned.push(bm, bg, this.spot);
    const blob = () => {
      const b = new THREE.Mesh(bg, bm);
      b.position.y = 0.015;
      b.renderOrder = 1;
      b.visible = false;
      this.scene.add(b);
      return b;
    };
    this.blobs = { me: blob(), foe: blob() };

    const fm = new THREE.SpriteMaterial({ map: this.spot, color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.flash = new THREE.Sprite(fm);
    this.flash.visible = false;
    this.scene.add(this.flash);
    const hm = new THREE.MeshBasicMaterial({ map: this.spot, color: 0x0a0604, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
    const hg = new THREE.CircleGeometry(1, 14);
    this.hole = new THREE.Mesh(hg, hm);
    const sg = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    const sm = new THREE.LineBasicMaterial({ color: 0xcfc6b2 });
    this.string = new THREE.Line(sg, sm);
    this.string.frustumCulled = false;
    this.string.visible = false;
    this.scene.add(this.string);
    this.owned.push(fm, hm, hg, sg, sm);
  }

  /* ---------------- what is on stage ---------------- */

  setArena(art: ArenaArt) {
    this.arenaOwned.forEach((o) => o.dispose());
    this.arenaOwned = [];
    this.arena.clear();
    this.clearMarks();
    const own = <T extends { dispose(): void }>(o: T) => {
      this.arenaOwned.push(o);
      return o;
    };
    const basic = (map: THREE.Texture) => own(new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide }));
    for (const [k, p] of [
      ["me", art.near],
      ["foe", art.far],
      [null, art.extras],
    ] as const) {
      const m = new THREE.Mesh(p.shape, basic(p.map));
      this.arena.add(m);
      if (k) this.props[k] = m;
    }
    // the ground: baked light with a fine grain on top, melting into the photograph's own ground
    const gm = own(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { map: { value: art.ground }, grain: { value: art.grain } },
        vertexShader: "varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform sampler2D map, grain; varying vec3 w;
          void main(){
            vec3 c = texture2D(map, vec2(w.x, -w.z) / 28.0 + 0.5).rgb;
            float d = distance(cameraPosition, w);
            float g = texture2D(grain, w.xz * 0.7).r * texture2D(grain, w.zx * 0.23 + 0.37).r * 4.0;
            c *= mix(1.0, g, 0.75 / (1.0 + d * d * 0.012));
            float r = length(w.xz * vec2(1.0, 0.92));
            gl_FragColor = vec4(c, 1.0 - smoothstep(9.6, 13.2, r + (g - 1.0) * 1.2));
            #include <colorspace_fragment>
          }`,
      }),
    );
    const ground = new THREE.Mesh(own(new THREE.PlaneGeometry(28, 28).rotateX(-Math.PI / 2)), gm);
    ground.renderOrder = -1;
    this.arena.add(ground);
    for (const [map, turn] of [
      [art.north, 0],
      [art.south, Math.PI],
    ] as const) {
      const m = new THREE.Mesh(own(surroundings()), basic(map));
      m.rotation.y = turn;
      m.renderOrder = -2;
      this.arena.add(m);
    }
    // plain boxes stand in for the covers when shadows are cast on people
    if (!this.lite) {
      const bm = own(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      for (const s of [1, -1])
        COVERS.forEach((c, i) => {
          const h = coverHeight(i);
          const b = new THREE.Mesh(own(new THREE.BoxGeometry(COVER_W - 0.06, h, 0.2)), bm);
          b.position.set(s * c.u, h / 2, s * (LINE + c.d));
          b.castShadow = true;
          this.arena.add(b);
        });
    }
    const pm = new THREE.PMREMGenerator(this.gl);
    this.env?.dispose();
    this.env = pm.fromEquirectangular(art.env).texture;
    pm.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 1.6;
    this.sun.position.copy(art.sun).multiplyScalar(14);
    this.sun.userData.dir = art.sun;
    const low = art.sun.y < 0.25;
    this.sun.color.set(low ? 0xffc890 : 0xfff0dc);
    this.sun.intensity = low ? 1.5 : 3.2;
    if (this.lite) {
      // simple materials take no light from the environment map
      const h = new THREE.HemisphereLight(low ? 0xcfd6e2 : 0xbfd4f0, low ? 0x6b5a48 : 0x8d6a45, low ? 2.4 : 1.9);
      this.arena.add(h);
    }
  }

  setPeople(me: { id: PersonId; art: PersonArt }, foe: { id: PersonId; art: PersonArt }) {
    for (const w of ["me", "foe"] as const) {
      this.actors[w]?.root.removeFromParent();
      this.actors[w]?.dispose();
      const p = w === "me" ? me : foe;
      const a = new Actor(p.id, p.art, this.lite);
      this.actors[w] = a;
      this.scene.add(a.root);
      a.root.visible = false;
    }
  }
  setWeapons(list: Map<Weapon["key"] | "arrow", THREE.Group>) {
    list.forEach((m, k) => {
      if (k === "arrow") this.arrow = m;
      else {
        this.actors.me?.give(k, m);
        this.actors.foe?.give(k, m);
        if (k === "spear") this.spear = m;
      }
    });
    this.nocked?.removeFromParent();
    this.nocked = this.arrow ? (this.arrow.clone() as THREE.Group) : null;
    if (this.nocked) {
      this.nocked.visible = false;
      this.scene.add(this.nocked);
    }
  }

  /* ---------------- direction ---------------- */

  show(who: Who, on: boolean) {
    const a = this.actors[who];
    if (a) a.root.visible = on;
    if (!on && this.strung === who) this.unstring();
  }

  /** put someone behind a cover (their own side); running there if they are on screen */
  hide(who: Who, h: Hide, run = false) {
    const a = this.actors[who];
    if (!a) return;
    const s = who === "me" ? -1 : 1;
    const p = placeOf(h);
    const f = this.feet[who];
    const goal = { x: p.x * s, z: p.z * s, then: poseOf(h) as Clip };
    a.hold(null);
    a.pitch = 0;
    if (this.strung === who) this.unstring();
    this.show(who, true);
    if (run && Math.hypot(goal.x - f.x, goal.z - f.z) > 0.8) f.goal = goal;
    else {
      const near = run;
      Object.assign(f, { x: near ? f.x : goal.x, z: near ? f.z : goal.z, goal: near ? goal : null });
      if (!near) this.face(who, who === "me" ? Math.PI : 0);
      a.pose(goal.then, near ? 9 : 99);
    }
  }
  private face(who: Who, yaw: number) {
    this.actors[who]?.root.quaternion.setFromAxisAngle(Y, yaw);
  }

  /** out in front, weapon up */
  arm(who: Who, w: Weapon) {
    const a = this.actors[who];
    if (!a) return;
    this.feet[who].goal = null;
    this.show(who, true);
    a.hold(w.key);
    a.pose(w.key, 99);
    this.unstring();
    if (w.key === "bow") {
      this.strung = who;
      this.drawn = 1;
    }
    this.point(who, { yaw: 0, pitch: 0 });
  }
  private unstring() {
    this.strung = null;
    this.string.visible = false;
    if (this.nocked) this.nocked.visible = false;
  }

  /** turn the shooter to where they aim */
  point(who: Who, aim: Aim) {
    const a = this.actors[who];
    if (!a) return;
    const s = who === "me" ? 1 : -1;
    // your own figure stays at the left of your view as you turn
    const [ox, oz] = who === "me" ? OWN : [-0.35, -1.5];
    const c = Math.cos(aim.yaw);
    const n = Math.sin(aim.yaw);
    const x = EYE.x + ox * c - oz * n;
    const z = EYE.z + oz * c + ox * n;
    Object.assign(this.feet[who], { x: x * s, z: z * s });
    this.face(who, (who === "me" ? Math.PI : 0) - aim.yaw);
    a.pitch = aim.pitch;
  }

  look(cam: Cam, secs = 0) {
    this.from.p.copy(this.camera.position);
    this.from.q.copy(this.camera.quaternion);
    this.from.fov = this.camera.fov;
    this.cam = cam;
    this.blend = secs > 0 ? 0 : 1;
    this.blendT = secs || 1;
  }
  /** same shot, new numbers */
  steer(cam: Cam) {
    this.cam = cam;
  }

  /** someone's shot: it leaves the weapon, breaks through what it hits and leaves a mark */
  fire(who: Who, aim: Aim, w: Weapon, landed: () => void) {
    const a = this.actors[who];
    const s = who === "me" ? 1 : -1;
    const d = direction(aim);
    const dir = new V(d[0] * s, d[1], d[2] * s);
    const eye = new V(EYE.x * s, EYE.y, EYE.z * s);
    this.ray.set(eye, dir);
    this.ray.far = 60;
    const target = this.props[who === "me" ? "foe" : "me"];
    const hit = target ? this.ray.intersectObject(target, false)[0] : undefined;
    let to: THREE.Vector3;
    let normal = new V(0, 0, s);
    let kind: "cover" | "ground" | "air" = "air";
    if (hit) {
      to = hit.point.clone();
      kind = "cover";
      if (hit.face) {
        normal = hit.face.normal.clone();
        if (normal.dot(dir) > 0) normal.negate();
      }
    } else {
      const g = dir.y < -0.01 ? -eye.y / dir.y : 99;
      kind = g < 24 ? "ground" : "air";
      to = eye.clone().addScaledVector(dir, Math.min(g, 24));
      if (kind === "ground") normal.set(0, 1, 0);
    }
    // where it starts: the weapon's business end
    const muzzle = new V();
    const g = a?.weapon(w.key);
    if (a?.root.visible && g) {
      g.updateWorldMatrix(true, false);
      muzzle.set(0, w.key === "pistol" ? 0.062 : w.key === "rifle" ? 0.04 : 0, w.key === "rifle" ? 0.95 : w.key === "pistol" ? 0.19 : 0.1).applyMatrix4(g.matrixWorld);
    } else muzzle.copy(eye);
    const dist = muzzle.distanceTo(to);
    const T = dist / w.speed;
    const slow = w.key === "spear" || w.key === "bow";
    let body: THREE.Object3D;
    if (w.key === "spear" && this.spear) body = this.spear.clone();
    else if (w.key === "bow" && this.arrow) body = this.arrow.clone();
    else {
      const m = new THREE.SpriteMaterial({ map: this.spot, color: 0xffe2b0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
      body = new THREE.Sprite(m);
      body.scale.setScalar(0.12);
    }
    a?.recoil(w.key === "rifle" ? 1 : w.key === "pistol" ? 0.6 : 0.2);
    if (slow) {
      a?.pose(w.key === "spear" ? "spear_out" : "bow_out", 20);
      if (w.key === "spear") a?.hold(null);
      if (this.strung === who) this.drawn = 0;
    } else {
      this.flash.position.copy(muzzle).addScaledVector(dir, 0.1);
      this.flash.scale.setScalar(w.key === "rifle" ? 0.75 : 0.45);
      this.flashT = 0.06;
      for (let i = 0; i < 4; i++) this.puff(muzzle, tmp.copy(dir).multiplyScalar(1.6 + i * 0.5).add(tmp2.set(rand(0.25), 0.25 + Math.random() * 0.2, rand(0.25))), 0xcfcac2, 0.09, 0.9, 0.9, 0.35);
      if (who === "me") this.shake = w.key === "rifle" ? 0.022 : 0.012;
    }
    this.scene.add(body);
    this.flights.push({
      o: body,
      from: muzzle,
      to,
      t: 0,
      T: Math.max(0.03, T),
      arc: slow ? (9.8 * T * T) / 8 : 0,
      keep: slow && kind !== "air",
      done: () => {
        if (kind !== "air") this.impact(to, normal, w, kind, who === "foe");
        if (slow && kind !== "air") {
          // it stays where it struck, sunk in
          const deep = w.key === "spear" ? 0.75 : 0.52;
          body.position.addScaledVector(tmp.set(0, 0, 1).applyQuaternion(body.quaternion), -deep);
          this.marks.push(body);
        } else {
          body.removeFromParent();
          if (body instanceof THREE.Sprite) body.material.dispose();
        }
        landed();
      },
    });
  }

  /** the next arrow or spear to hand */
  reload(who: Who, w: Weapon) {
    const a = this.actors[who];
    if (!a) return;
    a.hold(w.key);
    a.pose(w.key, 7);
    if (w.key === "bow") {
      this.strung = who;
      this.drawn = 1;
    }
  }

  private impact(p: THREE.Vector3, n: THREE.Vector3, w: Weapon, on: "cover" | "ground", close: boolean) {
    const big = w.key === "spear" ? 1.5 : w.key === "rifle" ? 1.25 : w.key === "pistol" ? 1 : 0.7;
    const m = this.hole.clone();
    m.position.copy(p).addScaledVector(n, 0.006);
    m.quaternion.setFromUnitVectors(tmp.set(0, 0, 1), n);
    m.scale.setScalar(0.045 * big);
    this.scene.add(m);
    this.marks.push(m);
    const dust = on === "ground" ? 0xb39a78 : 0xb8a288;
    for (let i = 0; i < (this.lite ? 5 : 9); i++) this.puff(p, tmp.copy(n).multiplyScalar(0.4 + Math.random() * 1.1).add(tmp2.set(rand(0.7), Math.random() * 0.7, rand(0.4))), dust, 0.1 * big, 1.3 * big, 0.7 + Math.random() * 0.6, 0.42);
    if (on === "cover")
      for (let i = 0; i < (this.lite ? 6 : 14); i++) {
        const c = new THREE.Mesh(CHIP, CHIP_M);
        const k = 0.4 + Math.random();
        c.scale.set(0.012 * k, 0.05 * k * big, 0.008);
        c.position.copy(p);
        this.scene.add(c);
        this.chips.push({ m: c, v: new V().copy(n).multiplyScalar(1 + Math.random() * 2.4).add(tmp.set(rand(1.6), 0.6 + Math.random() * 2, rand(0.8))), spin: new V(rand(20), rand(20), rand(20)), t: 0 });
      }
    if (close) this.shake = Math.max(this.shake, 0.03);
  }

  /** a stir of dust where the hider moved */
  rustle(noise: number) {
    const a = COVERS[noise];
    const b = COVERS[noise + 1];
    for (let i = 0; i < (this.lite ? 6 : 12); i++) {
      const k = Math.random();
      tmp.set(-(a.u + (b.u - a.u) * k) + rand(0.4), 0.15 + Math.random() * 0.9, -(LINE + 0.6 + Math.random() * 0.8));
      this.puff(tmp.clone(), new V(rand(0.25), 0.25 + Math.random() * 0.35, rand(0.1)), 0xc2ab8c, 0.35, 0.9, 1.6 + Math.random(), 0.3);
    }
  }

  private puff(at: THREE.Vector3, v: THREE.Vector3, color: number, size: number, grow: number, T: number, a: number) {
    let s = this.pool.pop();
    if (!s) {
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.spot, transparent: true, depthWrite: false, toneMapped: false }));
      this.owned.push(s.material);
    }
    s.material.color.set(color);
    s.position.copy(at);
    s.visible = true;
    this.scene.add(s);
    this.puffs.push({ s, v: v.clone(), t: 0, T, size, grow, a });
  }

  hurt(who: Who) {
    this.actors[who]?.hurt();
  }
  fall(who: Who) {
    const a = this.actors[who];
    a?.hold(null);
    a?.pose("dead", 5.5);
  }
  idle(who: Who) {
    this.actors[who]?.hold(null);
    this.actors[who]?.pose("idle", 5);
  }

  clearMarks() {
    this.marks.forEach((m) => m.removeFromParent());
    this.marks = [];
    this.flights.forEach((f) => f.o.removeFromParent());
    this.flights = [];
  }

  /** see the yard from the other side: the players change ends, and the marks with them */
  swap() {
    [this.actors.me, this.actors.foe] = [this.actors.foe, this.actors.me];
    this.unstring();
    const half = new THREE.Quaternion().setFromAxisAngle(Y, Math.PI);
    this.marks.forEach((m) => {
      m.position.set(-m.position.x, m.position.y, -m.position.z);
      m.quaternion.premultiply(half);
    });
  }

  /** a point of the world on the screen, 0..1; z > 1 is behind the camera */
  project(x: number, y: number, z: number) {
    tmp.set(x, y, z).project(this.camera);
    return { x: (tmp.x + 1) / 2, y: (1 - tmp.y) / 2, z: tmp.z };
  }

  /* ---------------- every frame ---------------- */

  private frameCam(dt: number) {
    const c = this.cam;
    const w = this.want;
    const m = this.camera;
    const at = (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number) => {
      w.p.set(px, py, pz);
      m.matrix.lookAt(w.p, tmp.set(tx, ty, tz), Y);
      w.q.setFromRotationMatrix(m.matrix);
      w.fov = fov;
    };
    if (c.kind === "menu") {
      const a = this.t * 0.06;
      at(Math.sin(a) * 3.2, 1.9, 9.8, Math.sin(a) * -1.5, 1.1, -3, 40);
    } else if (c.kind === "hide") at(c.x * 0.72, 2.75, 12.2, c.x * 0.84, 0.62, 5.2, 40);
    else if (c.kind === "aim") {
      const d = direction(c.aim);
      at(EYE.x, EYE.y, EYE.z, EYE.x + d[0], EYE.y + d[1], EYE.z + d[2], c.fov);
    } else if (c.kind === "watch") {
      const f = this.feet.me;
      const s = f.x > 0.5 ? -1 : 1;
      at(f.x + s * 0.75, 2.75, f.z + 2.9, f.x * 0.45, 0.95, f.z - 7, 42);
    } else {
      const f = this.feet[c.who];
      const s = c.who === "me" ? 1 : -1;
      const side = f.x > 0 ? -1 : 1;
      const k = this.t * 0.12;
      at(f.x + side * (1.55 + Math.sin(k) * 0.2), 1.75, f.z + s * 2.5, f.x, 0.62, f.z - s * 0.2, 44);
    }
    // narrow windows: keep what matters across in view
    if (m.aspect < 1.5 && c.kind !== "aim") w.fov = Math.min(75, w.fov * (1.5 / m.aspect) ** 0.8);
    this.blend = Math.min(1, this.blend + dt / this.blendT);
    const k = ease(this.blend);
    m.position.lerpVectors(this.from.p, w.p, k);
    m.quaternion.slerpQuaternions(this.from.q, w.q, k);
    const fov = this.from.fov + (w.fov - this.from.fov) * k;
    if (this.shake > 0.0005) {
      this.shake *= Math.exp(-dt * 8);
      m.rotateX(rand(this.shake));
      m.rotateY(rand(this.shake));
    }
    if (Math.abs(fov - m.fov) > 0.001) {
      m.fov = fov;
      m.updateProjectionMatrix();
    }
    m.updateMatrixWorld();
  }

  frame(dt: number) {
    this.t += dt;
    let focus: Who = "me";
    if ((this.cam.kind === "reveal" && this.cam.who === "foe") || (this.cam.kind === "watch" && this.lite)) focus = "foe";
    for (const w of ["me", "foe"] as const) {
      const a = this.actors[w];
      if (!a) continue;
      const f = this.feet[w];
      if (f.goal) {
        const dx = f.goal.x - f.x;
        const dz = f.goal.z - f.z;
        const d = Math.hypot(dx, dz);
        const step = (d > 0.8 ? 6.5 : 3) * dt;
        const home = w === "me" ? Math.PI : 0;
        if (d <= step) {
          f.x = f.goal.x;
          f.z = f.goal.z;
          a.pose(f.goal.then, 10);
          f.goal = null;
        } else {
          f.x += (dx / d) * step;
          f.z += (dz / d) * step;
          if (d > 0.8) a.pose("run", 14);
        }
        q1.setFromAxisAngle(Y, d > 0.8 ? Math.atan2(dx, dz) : home);
        a.root.quaternion.slerp(q1, 1 - Math.exp(-dt * 14));
      } else if (this.cam.kind === "hide" && w === "me") {
        q1.setFromAxisAngle(Y, Math.PI);
        a.root.quaternion.slerp(q1, 1 - Math.exp(-dt * 12));
      }
      a.root.position.set(f.x, 0, f.z);
      if (a.root.visible) a.update(dt);
      const b = this.blobs[w];
      b.visible = a.root.visible;
      if (b.visible) {
        a.bone("pelvis", tmp);
        const flat = tmp.y < 0.35;
        a.bone("head", tmp2);
        b.position.set((tmp.x + tmp2.x) / 2, 0.015, (tmp.z + tmp2.z) / 2);
        b.scale.set(flat ? 1.5 : 1.05, 1, flat ? 2.1 : 1.05);
      }
    }
    // the sun's shadow map follows whoever matters
    if (!this.lite && this.sun.userData.dir) {
      const f = this.feet[focus];
      this.sun.target.position.set(f.x, 0.6, f.z);
      this.sun.position.copy(this.sun.userData.dir as THREE.Vector3).multiplyScalar(14).add(this.sun.target.position);
    }
    this.frameCam(dt);
    this.bowString(dt);

    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.t = Math.min(1, f.t + dt / f.T);
      f.o.position.lerpVectors(f.from, f.to, f.t);
      f.o.position.y += f.arc * 4 * f.t * (1 - f.t);
      // nose along the path (models point along +z)
      tmp.subVectors(f.to, f.from);
      tmp.y += f.arc * 4 * (1 - 2 * f.t);
      if (!(f.o instanceof THREE.Sprite)) f.o.quaternion.setFromUnitVectors(tmp2.set(0, 0, 1), tmp.normalize());
      if (f.t >= 1) {
        this.flights.splice(i, 1);
        f.done();
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.t += dt / p.T;
      if (p.t >= 1) {
        p.s.removeFromParent();
        this.pool.push(p.s);
        this.puffs.splice(i, 1);
        continue;
      }
      p.v.multiplyScalar(Math.exp(-dt * 2.4));
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.setScalar(p.size + p.grow * Math.sqrt(p.t));
      p.s.material.opacity = p.a * (1 - p.t) * Math.min(1, p.t * 12);
    }
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i];
      c.t += dt;
      if (c.t > 1.6) {
        c.m.removeFromParent();
        this.chips.splice(i, 1);
        continue;
      }
      if (c.m.position.y > 0.01 || c.v.y > 0) {
        c.v.y -= 9.8 * dt;
        c.m.position.addScaledVector(c.v, dt);
        c.m.rotation.x += c.spin.x * dt;
        c.m.rotation.z += c.spin.z * dt;
      }
    }
    if (this.flashT > 0) {
      this.flashT -= dt;
      this.flash.visible = this.flashT > 0;
      this.flash.material.rotation = Math.random() * 6;
    }
    this.gl.render(this.scene, this.camera);
  }

  /** the bow's string, and the arrow on it */
  private bowString(dt: number) {
    const a = this.strung ? this.actors[this.strung] : null;
    const bow = a?.weapon("bow");
    if (!a || !bow || !a.root.visible) return;
    this.string.visible = true;
    bow.updateWorldMatrix(true, false);
    const p = this.string.geometry.attributes.position as THREE.BufferAttribute;
    const top = tmp.set(0, 0.672, -0.172).applyMatrix4(bow.matrixWorld);
    p.setXYZ(0, top.x, top.y, top.z);
    const low = tmp.set(0, -0.672, -0.172).applyMatrix4(bow.matrixWorld);
    p.setXYZ(2, low.x, low.y, low.z);
    const rest = tmp.set(0, 0.03, -0.175).applyMatrix4(bow.matrixWorld);
    // the fingers of the drawing hand
    const h = a.bone("index_02_r", tmp2);
    this.pull += ((this.drawn ? 1 : 0) - this.pull) * (1 - Math.exp(-dt * (this.drawn ? 8 : 60)));
    rest.lerp(h, this.pull);
    p.setXYZ(1, rest.x, rest.y, rest.z);
    p.needsUpdate = true;
    if (this.nocked) {
      this.nocked.visible = this.drawn > 0 && this.pull > 0.5;
      this.nocked.position.copy(rest);
      const grip = tmp2.set(-0.012, 0.045, 0).applyMatrix4(bow.matrixWorld);
      this.nocked.quaternion.setFromUnitVectors(new V(0, 0, 1), grip.sub(rest).normalize());
    }
  }
  private pull = 1;

  setSize(w: number, h: number, dpr: number) {
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.clearMarks();
    this.actors.me?.dispose();
    this.actors.foe?.dispose();
    this.owned.forEach((o) => o.dispose());
    this.arenaOwned.forEach((o) => o.dispose());
    this.env?.dispose();
    this.gl.dispose();
  }
}

/** your own figure while you aim, seen from the camera: to the left and ahead */
const OWN: [number, number] = [-0.62, -1.75];
const rand = (k: number) => (Math.random() * 2 - 1) * k;
const CHIP = new THREE.BoxGeometry(1, 1, 1);
const CHIP_M = new THREE.MeshBasicMaterial({ color: 0x8a6a48, toneMapped: false });

/** half of the photographed surroundings: its ground laid flat, the rest standing round it.
    Must match finish.py: 180 degrees across, 52 above to 38 below the horizon, taken 1.6 m up */
function surroundings() {
  const LO = -38;
  const HI = 52;
  const R = 46;
  const H = 1.6;
  const els: number[] = [];
  for (let e = LO; e < -2.2; e += e < -14 ? 3 : e < -6 ? 1 : 0.4) els.push(e);
  els.push((-Math.atan(H / R) * 180) / Math.PI, 0, 4, 10, 20, 32, 44, HI);
  const N = 60;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  els.forEach((e, j) => {
    const t = Math.tan((e * Math.PI) / 180);
    const flat = e < 0 && H / -t < R;
    const r = flat ? H / -t : R;
    for (let i = 0; i <= N; i++) {
      const a = (i / N - 0.5) * Math.PI;
      pos.push(Math.sin(a) * r, flat ? -0.02 : H + R * t, -Math.cos(a) * r);
      uv.push(i / N, (e - LO) / (HI - LO));
      if (i < N && j < els.length - 1) {
        const k = j * (N + 1) + i;
        idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
