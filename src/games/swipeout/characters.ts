/* Swipeout characters: sculpted claymation/vinyl mascot runners & Wipeout crash-test stunt-bots.
   - Replaces primitive capsules with sculpted Lathe profiles, cozy hood cutouts, mitten hands,
     laced sneakers, 8 distinct mascot suits (duck, shark, frog, dino, bunny, aviator, viking, chef),
     and tactile stitched-vinyl/clay bump textures.
   - Senevi bots are Wipeout crash-test stunt-bots with hazard decals, spring bobble antennas,
     and reactive 4-state LED visor faces (^ ^, O O, X_X, >_<).
   - Shared geometries & cached textures keep draw overhead and memory minimal on low-end phones. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Runner } from "./world";

export type CharLook = { color: string; name: string; senevi: boolean; me: boolean };

export type RunnerRig = {
  g: THREE.Group;
  body: THREE.Group;
  eyes: THREE.Object3D[];
  pupils: THREE.Object3D[];
  mouth: THREE.Object3D;
  mouthOpen: THREE.Object3D;
  tongue: THREE.Object3D | null;
  brows: THREE.Object3D[];
  stars: THREE.Group;
  sweat: THREE.Group;
  arms: [THREE.Object3D, THREE.Object3D];
  feet: [THREE.Object3D, THREE.Object3D];
  springParts: THREE.Object3D[];
  tail: THREE.Object3D | null;
  visorMat: THREE.MeshBasicMaterial | null;
  antennaBall: THREE.Mesh | null;
  shadow: THREE.Mesh | null;
  phase: number;
  spin: number;
  blink: number;
  squash: number;
  lastVy: number;
  wasGround: boolean;
  yaw: number;
  sprX: number;
  sprZ: number;
  sprVx: number;
  sprVz: number;
};

type Assets = {
  lite: boolean;
  geos: Map<string, THREE.BufferGeometry>;
  mats: Map<string, THREE.Material>;
  textures: THREE.Texture[];
  bump: THREE.Texture;
  shoeTex: THREE.Texture;
  crashTex: THREE.Texture;
  ledFaces: Record<"happy" | "air" | "bonk" | "fall", THREE.Texture>;
};

function makeTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createCharAssets(lite: boolean): Assets {
  const textures: THREE.Texture[] = [];
  const push = (t: THREE.Texture) => (textures.push(t), t);

  // Tactile claymation + stitched fabric weave bump heightmap
  const bump = push(
    makeTex(
      128,
      128,
      (x) => {
        x.fillStyle = "#888888";
        x.fillRect(0, 0, 128, 128);
        // subtle woven cloth cross-hatch
        x.strokeStyle = "#989898";
        x.lineWidth = 1;
        for (let i = 0; i < 128; i += 4) {
          x.beginPath();
          x.moveTo(i, 0);
          x.lineTo(i, 128);
          x.stroke();
          x.beginPath();
          x.moveTo(0, i);
          x.lineTo(128, i);
          x.stroke();
        }
        // stitched seam down the center & waist
        x.strokeStyle = "#484848";
        x.setLineDash([4, 3]);
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(64, 0);
        x.lineTo(64, 128);
        x.moveTo(0, 64);
        x.lineTo(128, 64);
        x.stroke();
        x.setLineDash([]);
        // organic clay micro-dimples
        for (let i = 0; i < 180; i++) {
          x.fillStyle = i % 2 ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)";
          x.beginPath();
          x.arc((i * 43) % 128, (i * 71) % 128, 2 + (i % 3), 0, Math.PI * 2);
          x.fill();
        }
      },
      false,
    ),
  );
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 2);

  // Sneaker canvas texture (white rubber toe + laces)
  const shoeTex = push(
    makeTex(128, 128, (x) => {
      x.fillStyle = "#ffffff";
      x.fillRect(0, 0, 128, 128);
      x.fillStyle = "rgba(0,0,0,0.08)";
      x.fillRect(0, 96, 128, 32);
      x.strokeStyle = "#2b2f45";
      x.lineWidth = 6;
      for (const y of [32, 52, 72]) {
        x.beginPath();
        x.moveTo(38, y);
        x.lineTo(90, y);
        x.stroke();
      }
    }),
  );

  // Crash-test stunt-bot torso texture (dark metallic body + hazard chest stripes + target badge)
  const crashTex = push(
    makeTex(256, 256, (x) => {
      x.fillStyle = "#262a3d";
      x.fillRect(0, 0, 256, 256);
      // hazard stripe belt
      x.fillStyle = "#f5b818";
      x.fillRect(0, 148, 256, 36);
      x.fillStyle = "#191b26";
      for (let i = -32; i < 288; i += 32) {
        x.beginPath();
        x.moveTo(i, 148);
        x.lineTo(i + 16, 148);
        x.lineTo(i + 32, 184);
        x.lineTo(i + 16, 184);
        x.fill();
      }
      // crash-test target circle on chest (+Z maps near u=0.25 or 0.75 depending on Lathe UV; draw on front & back)
      for (const cx of [64, 192]) {
        x.fillStyle = "#f5b818";
        x.beginPath();
        x.arc(cx, 108, 24, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = "#141622";
        x.beginPath();
        x.moveTo(cx, 108);
        x.arc(cx, 108, 24, 0, Math.PI / 2);
        x.closePath();
        x.fill();
        x.beginPath();
        x.moveTo(cx, 108);
        x.arc(cx, 108, 24, Math.PI, Math.PI * 1.5);
        x.closePath();
        x.fill();
      }
    }),
  );

  // Reactive 4-state LED visor faces for Senevi crash-test bots
  const makeLed = (draw: (x: CanvasRenderingContext2D) => void) =>
    push(
      makeTex(128, 64, (x) => {
        x.fillStyle = "#0b0e17";
        x.fillRect(0, 0, 128, 64);
        x.lineCap = "round";
        x.lineJoin = "round";
        draw(x);
      }),
    );

  const ledFaces = {
    happy: makeLed((x) => {
      x.strokeStyle = "#5ff7ff";
      x.lineWidth = 7;
      for (const cx of [38, 90]) {
        x.beginPath();
        x.moveTo(cx - 12, 30);
        x.quadraticCurveTo(cx, 16, cx + 12, 30);
        x.stroke();
      }
      x.lineWidth = 5;
      x.beginPath();
      x.arc(64, 40, 12, 0.2, Math.PI - 0.2);
      x.stroke();
    }),
    air: makeLed((x) => {
      x.strokeStyle = "#ffd93d";
      x.lineWidth = 6;
      for (const cx of [38, 90]) {
        x.beginPath();
        x.arc(cx, 26, 10, 0, Math.PI * 2);
        x.stroke();
      }
      x.fillStyle = "#ffd93d";
      x.beginPath();
      x.ellipse(64, 48, 8, 10, 0, 0, Math.PI * 2);
      x.fill();
    }),
    bonk: makeLed((x) => {
      x.strokeStyle = "#ff4d6d";
      x.lineWidth = 7;
      for (const cx of [38, 90]) {
        x.beginPath();
        x.moveTo(cx - 10, 16);
        x.lineTo(cx + 10, 34);
        x.moveTo(cx + 10, 16);
        x.lineTo(cx - 10, 34);
        x.stroke();
      }
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(46, 48);
      x.lineTo(55, 42);
      x.lineTo(64, 50);
      x.lineTo(73, 42);
      x.lineTo(82, 48);
      x.stroke();
    }),
    fall: makeLed((x) => {
      x.strokeStyle = "#ff922b";
      x.lineWidth = 7;
      // > _ < panic face
      x.beginPath();
      x.moveTo(26, 16);
      x.lineTo(44, 25);
      x.lineTo(26, 34);
      x.moveTo(102, 16);
      x.lineTo(84, 25);
      x.lineTo(102, 34);
      x.stroke();
      x.fillStyle = "#ff922b";
      x.beginPath();
      x.ellipse(64, 47, 13, 8, 0, 0, Math.PI * 2);
      x.fill();
    }),
  };

  return {
    lite,
    geos: new Map(),
    mats: new Map(),
    textures,
    bump,
    shoeTex,
    crashTex,
    ledFaces,
  };
}

export function disposeCharAssets(a: Assets) {
  a.geos.forEach((g) => g.dispose());
  a.mats.forEach((m) => m.dispose());
  a.textures.forEach((t) => t.dispose());
}

function geo<T extends THREE.BufferGeometry>(a: Assets, k: string, make: () => T): T {
  let g = a.geos.get(k) as T | undefined;
  if (!g) {
    g = make();
    a.geos.set(k, g);
  }
  return g;
}

function mat(
  a: Assets,
  color: string,
  o: { map?: THREE.Texture; bump?: boolean; rough?: number; metal?: number; basic?: boolean; opacity?: number; emissive?: string } = {},
) {
  const key = `${color}|${o.map?.uuid ?? ""}|${o.bump ? 1 : 0}|${o.rough ?? ""}|${o.metal ?? ""}|${o.basic ? 1 : 0}|${o.opacity ?? 1}|${o.emissive ?? ""}`;
  let m = a.mats.get(key);
  if (m) return m;
  const transparent = o.opacity !== undefined;
  if (o.basic) m = new THREE.MeshBasicMaterial({ color, map: o.map, transparent, opacity: o.opacity ?? 1, depthWrite: !transparent });
  else if (a.lite) m = new THREE.MeshLambertMaterial({ color, map: o.map, transparent, opacity: o.opacity ?? 1, emissive: o.emissive ?? "#000000" });
  else
    m = new THREE.MeshStandardMaterial({
      color,
      map: o.map,
      bumpMap: o.bump ? a.bump : undefined,
      bumpScale: o.bump ? 0.024 : 0,
      roughness: o.rough ?? 0.62,
      metalness: o.metal ?? 0.02,
      transparent,
      opacity: o.opacity ?? 1,
      emissive: o.emissive ?? "#000000",
      envMapIntensity: 0.75,
    });
  a.mats.set(key, m);
  return m;
}

function addMesh(
  parent: THREE.Object3D,
  g: THREE.BufferGeometry,
  m: THREE.Material,
  shadows: boolean,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true,
) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  if (shadows) {
    o.castShadow = cast;
    o.receiveShadow = receive;
  }
  parent.add(o);
  return o;
}

/** Organic sculpted pear-bean Lathe profile (chubby belly, pinched neck, rounded dome head) */
function makePearBodyGeo(segs: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.16),
    new THREE.Vector2(0.28, 0.18),
    new THREE.Vector2(0.42, 0.3),
    new THREE.Vector2(0.47, 0.5),
    new THREE.Vector2(0.45, 0.7),
    new THREE.Vector2(0.38, 0.88),
    new THREE.Vector2(0.36, 1.02),
    new THREE.Vector2(0.39, 1.18),
    new THREE.Vector2(0.37, 1.36),
    new THREE.Vector2(0.28, 1.5),
    new THREE.Vector2(0.14, 1.58),
    new THREE.Vector2(0.0, 1.6),
  ];
  const g = new THREE.LatheGeometry(pts, segs);
  // Subtle organic sculpt: chubbier front belly & cheek fullness
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const belly = y > 0.25 && y < 0.85 && z > 0 ? Math.sin(((y - 0.25) / 0.6) * Math.PI) * 0.06 : 0;
    p.setXYZ(i, x * 1.04, y, z * 0.96 + belly);
  }
  g.computeVertexNormals();
  return g;
}

/** Sculpted crash-test pod torso for Senevi bots */
function makeBotPodGeo(segs: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.18),
    new THREE.Vector2(0.3, 0.22),
    new THREE.Vector2(0.42, 0.42),
    new THREE.Vector2(0.44, 0.68),
    new THREE.Vector2(0.4, 0.94),
    new THREE.Vector2(0.42, 1.16),
    new THREE.Vector2(0.39, 1.38),
    new THREE.Vector2(0.26, 1.54),
    new THREE.Vector2(0.0, 1.59),
  ];
  const g = new THREE.LatheGeometry(pts, segs);
  g.computeVertexNormals();
  return g;
}

/** Sculpted tapered sleeve arm with rolled cuff */
function makeArmGeo(segs: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.085, -0.02),
    new THREE.Vector2(0.075, -0.15),
    new THREE.Vector2(0.068, -0.26),
    new THREE.Vector2(0.085, -0.29),
    new THREE.Vector2(0.06, -0.32),
    new THREE.Vector2(0.0, -0.32),
  ];
  return new THREE.LatheGeometry(pts, segs);
}

/** Curved horn geometry for viking / dino costumes */
function makeCurvedHornGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.08, 0),
    new THREE.Vector2(0.065, 0.12),
    new THREE.Vector2(0.042, 0.24),
    new THREE.Vector2(0.018, 0.34),
    new THREE.Vector2(0.0, 0.38),
  ];
  const g = new THREE.LatheGeometry(pts, 10);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setX(i, p.getX(i) + y * y * 0.85);
  }
  g.computeVertexNormals();
  return g;
}

export function buildCharacter(
  assets: Assets,
  scene: THREE.Scene,
  l: CharLook,
  i: number,
  shadows: boolean,
): RunnerRig {
  const segs = assets.lite ? 14 : 24;
  const g = new THREE.Group();
  const body = new THREE.Group();

  const eyes: THREE.Object3D[] = [];
  const pupils: THREE.Object3D[] = [];
  const brows: THREE.Object3D[] = [];
  const springParts: THREE.Object3D[] = [];
  let mouth: THREE.Object3D;
  let mouthOpen: THREE.Object3D;
  let tongue: THREE.Object3D | null = null;
  let tail: THREE.Object3D | null = null;
  let visorMat: THREE.MeshBasicMaterial | null = null;
  let antennaBall: THREE.Mesh | null = null;

  if (l.senevi) {
    // -------- Senevi: Wipeout Crash-Test Stunt-Bot --------
    const podGeo = geo(assets, "botPod", () => makeBotPodGeo(segs));
    addMesh(body, podGeo, mat(assets, "#ffffff", { map: assets.crashTex, bump: true, rough: 0.45, metal: 0.25 }), shadows, 0, 0, 0);

    // Shoulder pads with team color
    for (const sx of [-1, 1]) {
      addMesh(
        body,
        geo(assets, "pad", () => new THREE.SphereGeometry(0.16, 12, 8)),
        mat(assets, l.color, { bump: true, rough: 0.38, metal: 0.15 }),
        shadows,
        sx * 0.41,
        0.92,
        0,
      ).scale.set(0.9, 0.8, 1.1);
    }

    // Helmet visor shell & reactive LED face plate
    const helmetRim = addMesh(
      body,
      geo(assets, "helmRim", () => new THREE.TorusGeometry(0.35, 0.05, 8, 22)),
      mat(assets, l.color, { rough: 0.3, metal: 0.35 }),
      shadows,
      0,
      1.26,
      0.11,
      false,
      false,
    );
    helmetRim.scale.set(1.05, 0.85, 0.9);

    visorMat = new THREE.MeshBasicMaterial({ map: assets.ledFaces.happy });
    assets.mats.set(`visor-${i}`, visorMat);
    const visor = addMesh(
      body,
      geo(assets, "visorPlane", () => new RoundedBoxGeometry(0.5, 0.26, 0.1, 2, 0.04)),
      visorMat,
      shadows,
      0,
      1.26,
      0.37,
      false,
      false,
    );
    visor.rotation.x = -0.08;

    // Spring bobble antenna
    const antPivot = new THREE.Group();
    antPivot.position.set(0.14, 1.56, -0.05);
    addMesh(antPivot, geo(assets, "antStem", () => new THREE.CylinderGeometry(0.016, 0.02, 0.34, 6)), mat(assets, "#9aa5bd", { metal: 0.75, rough: 0.25 }), shadows, 0, 0.17, 0, false, false);
    antennaBall = addMesh(antPivot, geo(assets, "antBall", () => new THREE.SphereGeometry(0.065, 10, 8)), mat(assets, l.color, { basic: true }), shadows, 0, 0.36, 0, false, false);
    body.add(antPivot);
    springParts.push(antPivot);

    // Dummy mouth placeholders (unused on bot, visor shows expression)
    mouth = new THREE.Group();
    mouthOpen = new THREE.Group();
  } else {
    // -------- Human: Sculpted Vinyl/Claymation Mascot Suit --------
    const torsoGeo = geo(assets, "pearBody", () => makePearBodyGeo(segs));
    addMesh(body, torsoGeo, mat(assets, l.color, { bump: true, rough: 0.62, metal: 0.02 }), shadows, 0, 0, 0);

    // Soft contrasting belly patch
    const belly = addMesh(
      body,
      geo(assets, "belly", () => new THREE.SphereGeometry(0.32, 14, 10)),
      mat(assets, "#fff6eb", { bump: true, rough: 0.75 }),
      shadows,
      0,
      0.56,
      0.24,
      false,
      false,
    );
    belly.scale.set(0.95, 1.15, 0.52);

    // Cozy stitched hood cutout rim + warm sculpted face inside
    const hoodRim = addMesh(
      body,
      geo(assets, "hoodRim", () => new THREE.TorusGeometry(0.28, 0.055, 8, 22)),
      mat(assets, l.color, { bump: true, rough: 0.65 }),
      shadows,
      0,
      1.21,
      0.21,
      false,
      false,
    );
    hoodRim.scale.set(1.12, 0.96, 0.8);

    const face = addMesh(
      body,
      geo(assets, "faceMask", () => new THREE.SphereGeometry(0.27, 16, 12)),
      mat(assets, "#ffe0c8", { rough: 0.68 }),
      shadows,
      0,
      1.21,
      0.19,
      false,
      false,
    );
    face.scale.set(1.06, 0.92, 0.88);

    // Big glossy expressive cartoon eyes + eyebrows + rosy cheeks
    for (const sx of [-0.115, 0.115]) {
      const e = new THREE.Group();
      e.position.set(sx, 1.24, 0.4);
      addMesh(e, geo(assets, "eyeW", () => new THREE.SphereGeometry(0.095, 14, 10)), mat(assets, "#ffffff", { rough: 0.08 }), shadows, 0, 0, 0, false, false).scale.set(0.95, 1.12, 0.75);
      const p = new THREE.Group();
      p.position.z = 0.055;
      addMesh(p, geo(assets, "pupil", () => new THREE.SphereGeometry(0.052, 10, 8)), mat(assets, "#14151c", { rough: 0.05 }), shadows, 0, 0, 0, false, false);
      addMesh(p, geo(assets, "glint", () => new THREE.SphereGeometry(0.018, 6, 4)), mat(assets, "#ffffff", { basic: true }), shadows, 0.018, 0.022, 0.042, false, false);
      e.add(p);
      body.add(e);
      eyes.push(e);
      pupils.push(p);

      const brow = addMesh(
        body,
        geo(assets, "brow", () => new THREE.CapsuleGeometry(0.018, 0.09, 2, 6)),
        mat(assets, "#2d1d16", { rough: 0.7 }),
        shadows,
        sx,
        1.37,
        0.41,
        false,
        false,
      );
      brow.rotation.z = Math.PI / 2 + (sx < 0 ? -0.22 : 0.22);
      brows.push(brow);

      const cheek = addMesh(
        body,
        geo(assets, "cheek", () => new THREE.CircleGeometry(0.048, 12)),
        mat(assets, "#ff85a1", { basic: true, opacity: 0.55 }),
        shadows,
        sx * 1.65,
        1.13,
        0.41,
        false,
        false,
      );
      cheek.rotation.y = sx * 0.55;
    }

    // Smile & wide screaming O-mouth with pink tongue!
    mouth = addMesh(body, geo(assets, "smile", () => new THREE.TorusGeometry(0.068, 0.018, 6, 12, Math.PI)), mat(assets, "#361816"), shadows, 0, 1.11, 0.43, false, false);
    mouth.rotation.z = Math.PI;
    const mo = new THREE.Group();
    mo.position.set(0, 1.09, 0.42);
    mo.visible = false;
    addMesh(mo, geo(assets, "ohh", () => new THREE.SphereGeometry(0.065, 10, 8)), mat(assets, "#380d12"), shadows, 0, 0, 0, false, false).scale.set(1, 1.25, 0.45);
    tongue = addMesh(mo, geo(assets, "tongue", () => new THREE.SphereGeometry(0.036, 8, 6)), mat(assets, "#ff6b8b", { rough: 0.3 }), shadows, 0, -0.03, 0.025, false, false);
    tongue.scale.set(1.1, 0.7, 0.8);
    body.add(mo);
    mouthOpen = mo;

    // Mascot costume details (ears, fins, beaks, spikes, tails, capes)
    const mascot = addMascotCostume(assets, body, l, i, shadows);
    springParts.push(...mascot.springParts);
    tail = mascot.tail;
  }

  // -------- Dizzy orbiting stars (shown on bonk/stun) --------
  const stars = new THREE.Group();
  stars.position.y = 1.92;
  stars.visible = false;
  const starGeo = geo(assets, "dizzyStar", () => new THREE.OctahedronGeometry(0.085, 0));
  const starMat = mat(assets, "#ffe033", { basic: true });
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    addMesh(stars, starGeo, starMat, shadows, Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38, false, false);
  }
  body.add(stars);

  // -------- Cartoon panic sweat drops (shown when falling / slimed) --------
  const sweat = new THREE.Group();
  sweat.position.set(0, 1.38, 0.15);
  sweat.visible = false;
  const dropGeo = geo(assets, "sweatDrop", () => new THREE.ConeGeometry(0.038, 0.1, 8));
  const dropMat = mat(assets, "#5ce1ff", { basic: true });
  for (const sx of [-1, 1]) {
    const d = addMesh(sweat, dropGeo, dropMat, shadows, sx * 0.44, 0.08, 0, false, false);
    d.rotation.z = sx * -0.8;
  }
  body.add(sweat);

  // -------- Sculpted sleeved arms + plump thumb-mitten hands --------
  const armGeo = geo(assets, "sleeveArm", () => makeArmGeo(assets.lite ? 8 : 12));
  const handGeo = geo(assets, "mitten", () => new THREE.SphereGeometry(0.105, 10, 8));
  const thumbGeo = geo(assets, "thumb", () => new THREE.SphereGeometry(0.048, 8, 6));
  const arms: [THREE.Object3D, THREE.Object3D] = [new THREE.Group(), new THREE.Group()];
  const sleeveColor = l.senevi ? "#363b54" : l.color;
  const gloveColor = l.senevi ? "#f5b818" : "#ffffff";
  arms.forEach((a, k) => {
    const sx = k ? 1 : -1;
    a.position.set(sx * 0.4, 0.88, 0);
    addMesh(a, armGeo, mat(assets, sleeveColor, { bump: true, rough: 0.58 }), shadows, 0, 0, 0);
    const hand = addMesh(a, handGeo, mat(assets, gloveColor, { rough: 0.48 }), shadows, 0, -0.36, 0.02);
    hand.scale.set(0.95, 1.1, 1.05);
    addMesh(a, thumbGeo, mat(assets, gloveColor, { rough: 0.48 }), shadows, -sx * 0.06, -0.33, 0.07, false, false);
    a.rotation.z = k ? -0.32 : 0.32;
    body.add(a);
  });
  g.add(body);

  // -------- Sculpted chunky laced sneakers (or webbed duck feet for seat 0!) --------
  const feet: [THREE.Object3D, THREE.Object3D] = [new THREE.Group(), new THREE.Group()];
  const isDuck = !l.senevi && i % 8 === 0;
  feet.forEach((f, k) => {
    f.position.set(k ? 0.17 : -0.17, 0.1, 0);
    if (isDuck) {
      addMesh(f, geo(assets, "duckFoot", () => new RoundedBoxGeometry(0.28, 0.11, 0.4, 2, 0.05)), mat(assets, "#ff8c1a", { rough: 0.4 }), shadows, 0, -0.02, 0.07);
    } else {
      // Sneaker upper + rubber toe cap + colored sole
      addMesh(f, geo(assets, "shoeUp", () => new RoundedBoxGeometry(0.22, 0.16, 0.36, 2, 0.07)), mat(assets, l.senevi ? "#242738" : "#ffffff", { map: assets.shoeTex, rough: 0.55 }), shadows, 0, 0, 0.04);
      addMesh(f, geo(assets, "shoeToe", () => new THREE.SphereGeometry(0.11, 10, 8)), mat(assets, "#ffffff", { rough: 0.45 }), shadows, 0, -0.01, 0.16).scale.set(1.0, 0.72, 1.05);
      addMesh(f, geo(assets, "shoeSole", () => new RoundedBoxGeometry(0.24, 0.055, 0.39, 1, 0.025)), mat(assets, l.senevi ? "#f5b818" : l.color, { rough: 0.5 }), shadows, 0, -0.07, 0.05, false, false);
    }
    g.add(f);
  });

  let shadow: THREE.Mesh | null = null;
  if (!shadows) {
    shadow = new THREE.Mesh(geo(assets, "blob", () => new THREE.CircleGeometry(0.5, 16)), mat(assets, "#000000", { basic: true, opacity: 0.25 }));
    shadow.rotation.x = -Math.PI / 2;
    scene.add(shadow);
  }

  if (!l.me && !(assets.lite && l.senevi)) {
    const tex = makeTex(256, 64, (x) => {
      x.font = "800 30px Onest, system-ui, sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      const name = l.name.length > 14 ? `${l.name.slice(0, 13)}…` : l.name;
      // no background: white letters with a thin dark outline (readable on any floor or sky),
      // and a small dot in the runner's colour
      const w = Math.min(248, x.measureText(name).width + 24);
      x.lineJoin = "round";
      x.lineWidth = 6;
      x.strokeStyle = "rgba(10,12,20,0.75)";
      x.strokeText(name, 128 + 8, 33);
      x.fillStyle = "#ffffff";
      x.fillText(name, 128 + 8, 33);
      x.beginPath();
      x.arc(128 - w / 2 + 6, 32, 7, 0, Math.PI * 2);
      x.fillStyle = l.color;
      x.fill();
      x.lineWidth = 3;
      x.stroke();
    });
    assets.textures.push(tex);
    const sm = new THREE.SpriteMaterial({ map: tex, depthWrite: false });
    assets.mats.set(`label-${i}`, sm);
    const label = new THREE.Sprite(sm);
    label.scale.set(1.3, 0.325, 1); // ~35% smaller than before
    label.position.y = 2.05;
    g.add(label);
  }

  scene.add(g);
  return {
    g,
    body,
    eyes,
    pupils,
    mouth,
    mouthOpen,
    tongue,
    brows,
    stars,
    sweat,
    arms,
    feet,
    springParts,
    tail,
    visorMat,
    antennaBall,
    shadow,
    phase: Math.random() * 6,
    spin: 0,
    blink: 2 + Math.random() * 3,
    squash: 0,
    lastVy: 0,
    wasGround: true,
    yaw: Math.PI,
    sprX: 0,
    sprZ: 0,
    sprVx: 0,
    sprVz: 0,
  };
}

/** 8 sculpted funny mascot costumes for human seats */
function addMascotCostume(assets: Assets, body: THREE.Group, l: CharLook, i: number, shadows: boolean) {
  const springParts: THREE.Object3D[] = [];
  let tail: THREE.Object3D | null = null;
  const top = 1.56;

  switch (i % 8) {
    case 0: {
      // Silly Rubber Duck: big orange duck bill on hood, feather curl, bouncy duck tail!
      const bill = addMesh(body, geo(assets, "duckBill", () => new RoundedBoxGeometry(0.24, 0.08, 0.22, 2, 0.04)), mat(assets, "#ff9214", { rough: 0.35 }), shadows, 0, 1.47, 0.34, false, false);
      bill.rotation.x = -0.15;
      const tuft = new THREE.Group();
      tuft.position.set(0, top, 0.02);
      addMesh(tuft, geo(assets, "duckTuft", () => new THREE.CapsuleGeometry(0.045, 0.14, 3, 8)), mat(assets, l.color, { bump: true, rough: 0.6 }), shadows, 0, 0.08, 0).rotation.x = -0.4;
      body.add(tuft);
      springParts.push(tuft);
      tail = new THREE.Group();
      tail.position.set(0, 0.38, -0.44);
      addMesh(tail, geo(assets, "duckTail", () => new THREE.ConeGeometry(0.13, 0.26, 8)), mat(assets, l.color, { bump: true, rough: 0.6 }), shadows, 0, 0.04, -0.08).rotation.x = -1.1;
      body.add(tail);
      break;
    }
    case 1: {
      // Chubby Shark: dorsal fin on back, white zig-zag hood teeth, wagging shark tail!
      const fin = addMesh(body, geo(assets, "sharkFin", () => new THREE.ConeGeometry(0.14, 0.42, 6)), mat(assets, l.color, { bump: true, rough: 0.5 }), shadows, 0, top + 0.08, -0.05);
      fin.scale.set(0.35, 1, 1.2);
      fin.rotation.x = -0.35;
      const toothGeo = geo(assets, "tooth", () => new THREE.ConeGeometry(0.032, 0.075, 4));
      for (const tx of [-0.14, -0.05, 0.05, 0.14]) {
        const t = addMesh(body, toothGeo, mat(assets, "#ffffff", { rough: 0.3 }), shadows, tx, 1.44, 0.36, false, false);
        t.rotation.x = Math.PI - 0.25;
      }
      tail = new THREE.Group();
      tail.position.set(0, 0.42, -0.42);
      const tFin = addMesh(tail, geo(assets, "sharkTail", () => new THREE.ConeGeometry(0.16, 0.38, 6)), mat(assets, l.color, { bump: true, rough: 0.5 }), shadows, 0, 0, -0.14);
      tFin.scale.set(0.3, 1, 1.1);
      tFin.rotation.x = -1.25;
      body.add(tail);
      break;
    }
    case 2: {
      // Goofy Frog: big bulging frog eyes perched on top of the hood!
      for (const sx of [-0.16, 0.16]) {
        const bump = new THREE.Group();
        bump.position.set(sx, top - 0.04, 0.12);
        addMesh(bump, geo(assets, "frogEye", () => new THREE.SphereGeometry(0.12, 12, 10)), mat(assets, l.color, { bump: true, rough: 0.55 }), shadows, 0, 0, 0);
        addMesh(bump, geo(assets, "frogWhite", () => new THREE.SphereGeometry(0.08, 10, 8)), mat(assets, "#ffffff", { rough: 0.1 }), shadows, 0, 0.02, 0.075, false, false);
        addMesh(bump, geo(assets, "frogPupil", () => new THREE.SphereGeometry(0.042, 8, 6)), mat(assets, "#14151c", { rough: 0.1 }), shadows, 0, 0.02, 0.125, false, false);
        body.add(bump);
      }
      const crown = addMesh(body, geo(assets, "frogCrown", () => new THREE.CylinderGeometry(0.11, 0.11, 0.1, 7)), mat(assets, "#ffd23f", { metal: 0.8, rough: 0.25 }), shadows, 0, top + 0.06, 0);
      crown.rotation.z = 0.15;
      break;
    }
    case 3: {
      // Derpy Dino: chunky contrasting spikes down the hood & spine + bouncy dino tail!
      const spikeGeo = geo(assets, "dinoSpike", () => new THREE.ConeGeometry(0.09, 0.22, 6));
      const spikeMat = mat(assets, "#ffbe0b", { bump: true, rough: 0.45 });
      [
        [top + 0.02, 0.06, 0.1],
        [top - 0.08, -0.22, -0.6],
        [1.1, -0.38, -1.1],
        [0.75, -0.44, -1.35],
      ].forEach(([y, z, rx]) => {
        const sp = addMesh(body, spikeGeo, spikeMat, shadows, 0, y, z);
        sp.rotation.x = rx;
        sp.scale.set(0.55, 1, 1);
      });
      tail = new THREE.Group();
      tail.position.set(0, 0.35, -0.42);
      addMesh(tail, geo(assets, "dinoTail", () => new THREE.ConeGeometry(0.16, 0.42, 10)), mat(assets, l.color, { bump: true, rough: 0.6 }), shadows, 0, -0.02, -0.15).rotation.x = -1.35;
      body.add(tail);
      break;
    }
    case 4: {
      // Floppy Bunny Pajama Suit: springy floppy ears + cotton pompom tail!
      for (const sx of [-1, 1]) {
        const earPivot = new THREE.Group();
        earPivot.position.set(sx * 0.16, top - 0.06, -0.02);
        addMesh(earPivot, geo(assets, "earOut", () => new THREE.CapsuleGeometry(0.075, 0.36, 4, 10)), mat(assets, l.color, { bump: true, rough: 0.65 }), shadows, 0, 0.2, 0).rotation.z = sx * -0.18;
        addMesh(earPivot, geo(assets, "earIn", () => new THREE.CapsuleGeometry(0.04, 0.26, 3, 8)), mat(assets, "#ffb8ce", { rough: 0.7 }), shadows, 0, 0.2, 0.048, false, false).rotation.z = sx * -0.18;
        body.add(earPivot);
        springParts.push(earPivot);
      }
      tail = addMesh(body, geo(assets, "pomTail", () => new THREE.SphereGeometry(0.14, 10, 8)), mat(assets, "#ffffff", { bump: true, rough: 0.85 }), shadows, 0, 0.36, -0.44);
      break;
    }
    case 5: {
      // Stunt Aviator: brass goggles on hood + flapping spring scarf!
      for (const sx of [-0.13, 0.13]) {
        const rim = addMesh(body, geo(assets, "gogRim", () => new THREE.TorusGeometry(0.095, 0.022, 8, 16)), mat(assets, "#d49b38", { metal: 0.8, rough: 0.25 }), shadows, sx, 1.46, 0.34, false, false);
        rim.rotation.x = -0.25;
        const lens = addMesh(body, geo(assets, "gogLens", () => new THREE.CircleGeometry(0.08, 12)), mat(assets, "#4cc9f0", { rough: 0.1, metal: 0.4 }), shadows, sx, 1.46, 0.35, false, false);
        lens.rotation.x = -0.25;
      }
      const scarfPivot = new THREE.Group();
      scarfPivot.position.set(0.18, 0.94, -0.34);
      addMesh(scarfPivot, geo(assets, "scarf", () => new RoundedBoxGeometry(0.16, 0.04, 0.44, 1, 0.02)), mat(assets, "#ff4d6d", { bump: true, rough: 0.75 }), shadows, 0, 0, -0.2);
      body.add(scarfPivot);
      springParts.push(scarfPivot);
      break;
    }
    case 6: {
      // Viking Brawler: hammered steel helm + curved horns + billowing cape!
      addMesh(body, geo(assets, "vikHelm", () => new THREE.SphereGeometry(0.39, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mat(assets, "#9aa5b8", { metal: 0.78, rough: 0.3 }), shadows, 0, 1.32, 0);
      const hornGeo = geo(assets, "vikHorn", () => makeCurvedHornGeo());
      for (const sx of [-1, 1]) {
        const h = addMesh(body, hornGeo, mat(assets, "#fff3d6", { rough: 0.45 }), shadows, sx * 0.36, 1.44, 0);
        h.rotation.z = sx * -0.55;
        if (sx < 0) h.scale.x = -1;
      }
      const cape = new THREE.Group();
      cape.position.set(0, 0.95, -0.36);
      addMesh(cape, geo(assets, "cape", () => new RoundedBoxGeometry(0.56, 0.64, 0.05, 1, 0.02)), mat(assets, "#c92a2a", { bump: true, rough: 0.8 }), shadows, 0, -0.3, -0.03);
      body.add(cape);
      springParts.push(cape);
      break;
    }
    default: {
      // Chaotic Chef: pleated chef toque + curly mustache!
      addMesh(body, geo(assets, "chefBand", () => new THREE.CylinderGeometry(0.28, 0.28, 0.16, 16)), mat(assets, "#ffffff", { bump: true, rough: 0.75 }), shadows, 0, top - 0.04, 0);
      for (const [x, z] of [
        [0, 0],
        [0.13, 0.08],
        [-0.13, 0.06],
        [0.02, -0.12],
      ])
        addMesh(body, geo(assets, "chefPuff", () => new THREE.SphereGeometry(0.18, 12, 8)), mat(assets, "#ffffff", { bump: true, rough: 0.8 }), shadows, x, top + 0.14, z);
      for (const sx of [-1, 1]) {
        const stache = addMesh(body, geo(assets, "stache", () => new THREE.CapsuleGeometry(0.024, 0.08, 2, 6)), mat(assets, "#4a2c1d", { rough: 0.7 }), shadows, sx * 0.06, 1.15, 0.44, false, false);
        stache.rotation.z = Math.PI / 2 + sx * 0.25;
      }
      break;
    }
  }
  return { springParts, tail };
}

export function animateCharacter(v: RunnerRig | undefined, r: Runner, t: number, dt: number, ledFaces: Assets["ledFaces"]) {
  if (!v) return;
  v.g.visible = r.y > -16;
  v.g.position.set(r.x, r.y, r.z);
  const speed = Math.hypot(r.vx, r.vz);
  v.phase += dt * (r.ground ? 3.2 + speed * 1.45 : 0);
  const s = Math.sin(v.phase);

  // Feet & arms swing (frantic windmill when falling or launched)
  const swing = r.ground ? s * Math.min(0.32, speed * 0.045) : 0.1;
  v.feet[0].position.z = swing;
  v.feet[1].position.z = -swing;
  v.feet[0].position.y = 0.1 + (r.ground ? Math.max(0, s) * 0.095 : 0.06);
  v.feet[1].position.y = 0.1 + (r.ground ? Math.max(0, -s) * 0.095 : 0.06);

  const flail = !r.ground || r.fall > 0;
  const armSwing = Math.min(0.95, speed * 0.125);
  v.arms[0].rotation.x = flail ? Math.sin(t * 26) * 1.05 - 1.7 : -s * armSwing;
  v.arms[1].rotation.x = flail ? Math.sin(t * 26 + 1.6) * 1.05 - 1.7 : s * armSwing;

  // Belly-flop squash on heavy landing!
  if (r.ground && !v.wasGround) {
    v.squash = v.lastVy < -11 ? 1.55 : 1.0;
  }
  v.lastVy = r.vy;
  v.wasGround = r.ground;
  v.squash = Math.max(0, v.squash - dt * 5.2);

  const stretch = !r.ground ? Math.min(0.16, Math.max(-0.1, r.vy * 0.013)) : 0;
  const sq = v.squash * 0.2;
  const crouch = r.crouch ? 0.6 : 1;
  v.body.scale.set(1 + sq - stretch * 0.5, crouch * (1 - sq + stretch), 1 + sq - stretch * 0.5);
  v.body.position.y = r.ground ? Math.abs(s) * Math.min(0.08, speed * 0.012) : 0.04;
  v.body.rotation.x = r.crouch ? 0.36 : r.boost > 0 ? 0.38 : Math.min(0.24, r.vz * 0.022);
  v.body.rotation.z = Math.max(-0.24, Math.min(0.24, -r.vx * 0.035));

  // Spin on bonk/fall
  v.spin = r.stun > 0 || r.fall > 0 ? v.spin + dt * 15 : v.spin * Math.max(0, 1 - dt * 8);
  const show = t < 0 || r.fin !== null;
  const yawGoal = show ? Math.PI : Math.atan2(r.vx, Math.max(1, r.vz)) * 0.6;
  v.yaw += (yawGoal - v.yaw) * Math.min(1, dt * (show ? 4 : 9));
  v.g.rotation.y = v.yaw + v.spin;

  // Secondary spring-physics lag for floppy ears, capes, tufts & antennas
  const goalX = Math.max(-0.7, Math.min(0.7, -r.vz * 0.055 + r.vy * 0.035));
  const goalZ = Math.max(-0.6, Math.min(0.6, -r.vx * 0.065));
  v.sprVx += ((goalX - v.sprX) * 140 - v.sprVx * 11) * dt;
  v.sprVz += ((goalZ - v.sprZ) * 140 - v.sprVz * 11) * dt;
  v.sprX += v.sprVx * dt;
  v.sprZ += v.sprVz * dt;
  for (const sp of v.springParts) {
    sp.rotation.x = v.sprX;
    sp.rotation.z = v.sprZ;
  }
  if (v.tail) {
    v.tail.rotation.y = Math.sin(v.phase * 1.4) * 0.32;
    v.tail.rotation.x = v.sprX * 0.4;
  }

  // Dizzy stars & panic sweat drops
  v.stars.visible = r.stun > 0.05 && r.fall <= 0;
  if (v.stars.visible) v.stars.rotation.y = t * 7.5;
  v.sweat.visible = (r.fall > 0 || r.slime > 0) && r.fin === null;
  if (v.sweat.visible) v.sweat.position.y = 1.38 + Math.abs(Math.sin(t * 14)) * 0.09;

  // Countdown waving & finish victory wiggle dance!
  if (t < 0) {
    v.arms[1].rotation.x = -2.75 + Math.sin(t * 9 + v.phase) * 0.35;
    v.arms[1].rotation.z = -0.6 + Math.sin(t * 9 + v.phase) * 0.4;
  } else {
    v.arms[1].rotation.z = -0.32;
  }
  if (r.fin !== null && r.ground) {
    v.arms[0].rotation.x = v.arms[1].rotation.x = -2.85 + Math.sin(t * 11) * 0.3;
    v.body.position.y = Math.abs(Math.sin(t * 7.5)) * 0.28;
    v.body.rotation.z = Math.sin(t * 7.5) * 0.2;
  }

  // Reactive faces
  if (v.visorMat) {
    const face = r.fall > 0 ? ledFaces.fall : r.stun > 0 ? ledFaces.bonk : !r.ground ? ledFaces.air : ledFaces.happy;
    if (v.visorMat.map !== face) {
      v.visorMat.map = face;
      v.visorMat.needsUpdate = true;
    }
    if (v.antennaBall) v.antennaBall.visible = Math.sin(t * 7) > -0.25;
  } else {
    v.blink -= dt;
    const blinking = v.blink < 0.12;
    if (v.blink < 0) v.blink = 2 + Math.random() * 3.5;
    const bulge = r.stun > 0 || r.fall > 0 ? 1.26 : !r.ground ? 1.14 : 1;
    v.eyes.forEach((e) => {
      e.scale.set(bulge, blinking ? 0.12 : bulge, bulge);
    });
    v.pupils.forEach((p, idx) => {
      // cross-eyed when bonked!
      p.position.x = r.stun > 0 ? (idx === 0 ? 0.032 : -0.032) : Math.max(-0.032, Math.min(0.032, -r.vx * 0.005));
      p.position.y = !r.ground ? 0.025 : r.stun > 0 ? Math.sin(t * 32 + idx * 2) * 0.025 : 0;
    });
    const gasp = !r.ground || r.stun > 0 || r.fall > 0;
    v.mouth.visible = !gasp;
    v.mouthOpen.visible = gasp;
    if (v.tongue && gasp) v.tongue.position.y = -0.03 + Math.sin(t * 28) * 0.012;
  }

  if (v.shadow) {
    v.shadow.visible = r.fall <= 0 && r.y > -0.5;
    v.shadow.position.set(r.x, 0.02, r.z);
    v.shadow.scale.setScalar(Math.max(0.4, 1 - r.y * 0.18));
  }
}
