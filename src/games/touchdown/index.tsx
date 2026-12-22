/* Touchdown: fly a lander down onto the Moon, Mars and Europa. 30 missions (one landing each, for
   up to three stars) or the endless survey of a world (landing after landing, for the leaderboard).
   React runs the menus, the hangar and the cards; a flight (run.ts) and its 3D view (scene.ts) run in
   one animation loop that writes the HUD straight into the page and never re-renders React. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ChevronLeft, Lock, Pause, Play, RotateCcw, Star, Volume2, VolumeX } from "lucide-react";
import type { GameProps } from "../index";
import { DEFAULT_LANDER, LANDERS, MISSIONS_PER_WORLD, MISSION_COUNT, WORLDS, landingPoints, missionSpec, starsFor, xpForMission, xpForSurvey, type LanderSpec } from "./config";
import { Run, type EndReason, type Mode, type RunEvent } from "./run";
import { Terrain } from "./terrain";
import { View, standInLander, type CamMode } from "./scene";
import { landerModel, landerPicture, loadModel, loadWorld, worldPicture, type WorldArt } from "./art";
import type { CrashWhy } from "./lander";
import * as sound from "./sound";
import { load, missionOpen, store, surveyOpen, type Save } from "./save";
import { isPhone, useImmersive } from "../useImmersive";
import { GameShopButton } from "../gameShop";
import { useShop } from "../../lib/shop";
import { capDpr, isLite } from "../../lib/perf";
import type * as THREE from "three";
import "./touchdown.css";

type Screen = "menu" | "hangar" | "fly";
type Phase = "flying" | "paused" | "over";
type Result = {
  why: EndReason;
  crash: CrashWhy | null;
  mode: Mode;
  stars: number;
  points: { centre: number; soft: number; fuel: number; total: number } | null;
  sink: number;
  dist: number;
  score: number;
  landings: number;
  best: boolean;
  xp: number;
};

const CRASH: Record<CrashWhy, string> = {
  hard: "Came down too hard",
  sliding: "Touched down sliding sideways",
  tipped: "Tipped over",
  slope: "Too steep to stand on",
  rock: "Hit a rock",
  fuel: "Out of fuel",
};
const ENDS: Record<Exclude<EndReason, "crash" | "landed">, string> = { missed: "Down outside the zone, and out of fuel", lost: "Lost the landing site" };
const newSeed = () => 1 + Math.floor(Math.random() * 2_000_000_000);
/** change the text in place: swapping the node makes the game page measure the whole game again */
function write(el: HTMLElement | null, text: string) {
  const n = el?.firstChild;
  if (n && n.nodeValue !== text) n.nodeValue = text;
}
const keysUp = () => ({ l: false, r: false, f: false, b: false, thrust: false });

/** one world's ground and its landing sites, worked out once */
type Ground = { art: WorldArt; terrain: Terrain; sites: { x: number; z: number; slope: number }[] };
const grounds = new Map<number, Promise<Ground>>();
function loadGround(w: number) {
  let p = grounds.get(w);
  if (!p) {
    const W = WORLDS[w];
    p = loadWorld(W.id, W.planet?.pic ?? null).then((art) => {
      const terrain = new Terrain(art.heights, art.n, w + 1);
      return { art, terrain, sites: terrain.sites() };
    });
    p.catch(() => grounds.delete(w));
    grounds.set(w, p);
  }
  return p;
}
/** a lander's model, or a plain stand-in if it can't be fetched */
const landerFor = (id: string) => loadModel(landerModel(id)).catch(() => standInLander(LANDERS[id]));
const rocksModel = () => loadModel("rocks").catch(() => null);

/** the cameras, in the order the button goes through them */
const CAMS: { id: CamMode; name: string; feed: string }[] = [
  { id: "chase", name: "Chase camera", feed: "" },
  { id: "hull", name: "Onboard camera", feed: "ONBOARD CAM" },
  { id: "probe", name: "Descent camera", feed: "DESCENT CAM" },
  { id: "orbit", name: "Orbital control", feed: "ORBITAL CONTROL" },
];
const nextCam = (c: CamMode) => CAMS[(CAMS.findIndex((x) => x.id === c) + 1) % CAMS.length];

/** what the hangar shows of a lander: bars out of 1 */
function ratings(s: LanderSpec) {
  const full = s.dry + s.fuel;
  return [
    { name: "Engine", v: Math.min(1, s.thrust / full / 9) },
    { name: "Fuel", v: Math.min(1, s.fuel / s.burn / 120) },
    { name: "Legs", v: Math.min(1, s.legs / 4.5) },
    { name: "Agility", v: Math.min(1, s.tiltRate / 1.6) },
  ];
}

export default function TouchdownGame({ onFinish }: GameProps) {
  const shop = useShop();
  const root = useRef<HTMLDivElement>(null);
  const full = useImmersive(root, "landscape");
  const [screen, setScreen] = useState<Screen>("menu");
  const [tab, setTab] = useState<"missions" | "survey">("missions");
  const [phase, setPhase] = useState<Phase>("flying");
  const [save, setSave] = useState<Save>(load);
  const [world, setWorld] = useState(() => {
    const next = save.stars.findIndex((v) => v === 0);
    return next < 0 ? 0 : Math.floor(next / MISSIONS_PER_WORLD);
  });
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mute, setMute] = useState(sound.isMuted);
  const [cam, setCam] = useState<CamMode>("chase");
  const [result, setResult] = useState<Result | null>(null);

  const equipped = shop.equippedIn("td_lander") ?? DEFAULT_LANDER;
  const lander = LANDERS[equipped] ? equipped : DEFAULT_LANDER;

  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);
  const run = useRef<Run | null>(null);
  const flight = useRef<{ ground: Ground; world: number; model: THREE.Group; rocks: THREE.Group | null; lander: string } | null>(null);
  const shown = useRef({ world: -1, lander: "" });
  const phaseRef = useRef<Phase>("flying");
  const camRef = useRef<CamMode>("chase");
  camRef.current = cam;
  const saveRef = useRef(save);
  const keep = useCallback((s: Save) => {
    saveRef.current = s;
    store(s);
    setSave(s);
  }, []);
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
    if (p !== "flying") sound.stopEngine();
  };

  // the HUD, written straight from the loop
  const hud = {
    alt: useRef<HTMLElement>(null),
    vs: useRef<HTMLElement>(null),
    hs: useRef<HTMLElement>(null),
    dist: useRef<HTMLElement>(null),
    fuel: useRef<HTMLElement>(null),
    warn: useRef<HTMLElement>(null),
    note: useRef<HTMLElement>(null),
    score: useRef<HTMLElement>(null),
    mark: useRef<HTMLElement>(null),
    arrow: useRef<HTMLElement>(null),
    knob: useRef<HTMLElement>(null),
    track: useRef<HTMLElement>(null),
    clock: useRef<HTMLElement>(null),
  };
  const keys = useRef(keysUp());
  const stick = useRef({ x: 0, y: 0, id: -1, cx: 0, cy: 0, thrust: false });
  const note = useRef({ text: "", t: 0 });

  /** a short line in the middle of the screen */
  const say = (text: string, t = 2.2) => {
    note.current = { text, t };
  };

  const switchCam = () => {
    const c = nextCam(camRef.current);
    camRef.current = c.id;
    setCam(c.id);
    say(c.name, 1.4);
  };
  const switchRef = useRef(switchCam);
  switchRef.current = switchCam;

  const onEvent = (e: RunEvent, v?: number) => {
    sound.sfx(e, v);
    const r = run.current;
    if (e === "offzone") say("Outside the zone: lift off and hop over");
    else if (e === "lowfuel") say("Low fuel");
    else if (e === "empty" && r && !r.ended) say("Tank empty");
    else if (e === "landed" && r?.mode.kind === "survey") say(`Landed · +${v ?? 0}`);
    else if (e === "site") say(`Site ${v ?? 0}: fuel topped up`);
  };
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  /** put the flight's world and lander into the view (only what changed) */
  const show = useCallback(() => {
    const v = view.current;
    const f = flight.current;
    if (!v || !f || !run.current) return;
    if (shown.current.world !== f.world) {
      v.setWorld(f.world, f.ground.art, f.ground.terrain);
      v.setRocks(f.rocks);
      shown.current.world = f.world;
      shown.current.lander = "";
    }
    if (shown.current.lander !== f.lander) {
      v.setLander(f.model.clone(), LANDERS[f.lander]);
      shown.current.lander = f.lander;
    }
    v.reset();
  }, []);

  const starts = useRef(0);
  const start = (mode: Mode) => {
    sound.unlock();
    sound.play("click", 0.5);
    if (isPhone()) full.enter(); // (real full screen needs this tap)
    const turn = ++starts.current;
    const w = mode.kind === "mission" ? missionSpec(mode.index).world : mode.world;
    setLoading(true);
    setFailed(false);
    void Promise.all([loadGround(w), landerFor(lander), rocksModel()])
      .then(([ground, model, rocks]) => {
        if (turn !== starts.current) return; // tapped twice, or left meanwhile
        keys.current = keysUp();
        stick.current = { x: 0, y: 0, id: -1, cx: 0, cy: 0, thrust: false };
        note.current = { text: "", t: 0 };
        run.current = new Run(mode, LANDERS[lander], ground.terrain, ground.sites, (e, v) => onEventRef.current(e, v));
        flight.current = { ground, world: w, model, rocks, lander };
        if (import.meta.env.DEV)
          // for automated checks
          (window as unknown as { __touchdown: unknown }).__touchdown = { run: run.current, stick: stick.current, keys: keys.current, get view() { return view.current; } };
        setResult(null);
        go("flying");
        setScreen("fly");
        show();
        say(mode.kind === "mission" ? "Land in the green ring" : "Survey: land, refuel, fly on", 3);
      })
      .catch((e: unknown) => {
        if (import.meta.env.DEV) console.error(e);
        if (turn === starts.current) setFailed(true);
      })
      .finally(() => turn === starts.current && setLoading(false));
  };

  /** the flight is over: stars, best score and XP */
  const settle = (r: Run) => {
    const s = structuredClone(saveRef.current);
    const why = r.ended!;
    const out: Result = { why, crash: r.why, mode: r.mode, stars: 0, points: null, sink: r.lander.sink, dist: r.dist, score: r.score, landings: r.landings.length, best: false, xp: 0 };
    if (r.mode.kind === "mission") {
      const i = r.mode.index;
      const before = s.stars[i];
      if (why === "landed" && r.last) {
        out.stars = starsFor(true, r.last.dist, r.zone.r, r.last.fuelShare);
        out.points = landingPoints(r.last.dist, r.zone.r, r.last.sink, r.lander.spec.legs, Math.min(1, r.last.fuelShare));
        out.xp = xpForMission(out.stars, before === 0);
        out.dist = r.last.dist;
        out.sink = r.last.sink;
        // the next mission may be on a new world: fetch it while the result shows
        if (i + 1 < MISSION_COUNT) void loadGround(missionSpec(i + 1).world);
      }
      s.stars[i] = Math.max(before, out.stars);
    } else {
      const w = r.mode.world;
      out.best = r.score > s.best[w];
      s.best[w] = Math.max(s.best[w], r.score);
      out.xp = xpForSurvey(r.score);
    }
    keep(s);
    setResult(out);
    go("over");
    if (out.xp > 0 && shop.signedIn) void shop.awardXp("touchdown", out.xp);
    if (r.mode.kind === "survey" && r.score > 0) onFinish(r.score);
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;

  const leave = (to: Screen = "menu") => {
    starts.current++;
    run.current = null;
    sound.stopEngine();
    full.exit();
    if (result?.mode.kind === "mission") setWorld(missionSpec(result.mode.index).world);
    setScreen(to);
  };

  // a phone always flies full screen
  const { enter } = full;
  useEffect(() => {
    if (screen === "fly" && isPhone()) enter();
  }, [screen, enter]);

  /* ----- the view and the loop ----- */
  useEffect(() => {
    if (screen !== "fly") return;
    const c = canvas.current!;
    const lite = isLite();
    let v: View;
    try {
      v = new View(c, lite);
    } catch {
      // no WebGL here
      run.current = null;
      setFailed(true);
      setScreen("menu");
      return;
    }
    view.current = v;
    shown.current = { world: -1, lander: "" };
    show();
    // sharpness: the screen's, stepped down while frames come too slowly
    const top = capDpr(lite ? 1 : 2);
    let dpr = top;
    let w = 0;
    let h = 0;
    const fit = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      if (w && h) v.setSize(w, h, dpr);
      c.dataset.dpr = String(dpr);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    fit();
    let raf = 0;
    let last = performance.now();
    let gauge = 0;
    let frames = 0;
    let slow = 0;
    let span = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const gap = now - last;
      const dt = Math.min(0.05, Math.max(0, gap / 1000));
      last = now;
      const r = run.current;
      if (!r || !w || !h) return;
      if (phaseRef.current === "paused") return;
      // controls: the stick (or keys) leans the lander, relative to where the camera looks
      const k = keys.current;
      const st = stick.current;
      let sx = st.x + Number(k.r) - Number(k.l);
      let sy = st.y + Number(k.f) - Number(k.b);
      const m = Math.hypot(sx, sy);
      if (m > 1) {
        sx /= m;
        sy /= m;
      }
      const yaw = v.heading;
      const fx = Math.sin(yaw);
      const fz = -Math.cos(yaw);
      r.controls.x = Math.cos(yaw) * sx + fx * sy;
      r.controls.z = Math.sin(yaw) * sx + fz * sy;
      r.controls.thrust = st.thrust || k.thrust;
      r.update(dt);
      v.frame(r, dt, camRef.current);
      const L = r.lander;
      if (!r.ended && phaseRef.current === "flying") sound.engine(L.throttle);
      else sound.stopEngine();

      // adaptive sharpness
      if (gap < 250) {
        frames++;
        span += gap;
        if (gap > 24) slow++;
        if (frames >= 60) {
          if (slow > frames * 0.3 && dpr > 0.75) {
            dpr = Math.max(0.75, Math.round((dpr - 0.25) * 4) / 4);
            fit();
          }
          frames = slow = span = 0;
        }
      }

      // the zone marker: on it when in view, an arrow at the edge when not
      const S = v.screen;
      if (hud.mark.current && hud.arrow.current) {
        if (S.zOn) {
          hud.mark.current.style.transform = `translate(${((S.zx + 1) / 2) * w}px, ${((1 - S.zy) / 2) * h}px)`;
          hud.mark.current.style.opacity = "1";
          hud.arrow.current.style.opacity = "0";
        } else {
          const a = Math.atan2(-S.zy, S.zx);
          const rx = w / 2 - 34;
          const ry = h / 2 - 34;
          const t = Math.min(rx / Math.abs(Math.cos(a) || 1e-6), ry / Math.abs(Math.sin(a) || 1e-6));
          hud.arrow.current.style.transform = `translate(${w / 2 + Math.cos(a) * t}px, ${h / 2 + Math.sin(a) * t}px) rotate(${a}rad)`;
          hud.arrow.current.style.opacity = r.ended ? "0" : "1";
          hud.mark.current.style.opacity = "0";
        }
      }

      if (hud.track.current) hud.track.current.style.transform = `translate(${((S.lx + 1) / 2) * w}px, ${((1 - S.ly) / 2) * h}px)`;

      gauge -= dt;
      if (gauge <= 0) {
        gauge = 0.1;
        const alt = Math.max(0, L.altitude(r.terrain));
        const vs = L.v.y;
        const hs = Math.hypot(L.v.x, L.v.z);
        write(hud.alt.current, alt < 100 ? alt.toFixed(1) : String(Math.round(alt)));
        write(hud.vs.current, vs.toFixed(1));
        write(hud.hs.current, hs.toFixed(1));
        write(hud.dist.current, String(Math.round(r.dist)));
        if (hud.clock.current) {
          const lost = L.state === "crashed" && camRef.current !== "orbit";
          write(hud.clock.current, lost ? "SIGNAL LOST" : `T+${String(Math.floor(r.time / 60)).padStart(2, "0")}:${String(Math.floor(r.time % 60)).padStart(2, "0")}`);
        }
        if (hud.vs.current) hud.vs.current.dataset.bad = String(L.state === "flying" && -vs > L.spec.legs && alt < 60);
        if (hud.hs.current) hud.hs.current.dataset.bad = String(L.state === "flying" && hs > 2.4 && alt < 25);
        if (hud.fuel.current) {
          const f = L.fuel / L.spec.fuel;
          hud.fuel.current.style.transform = `scaleY(${f.toFixed(3)})`;
          hud.fuel.current.dataset.low = String(f < 0.12);
        }
        let warn = "";
        if (!r.ended && L.state === "flying") {
          if (alt < 60 && -vs > L.spec.legs) warn = "SINK RATE";
          else if (alt < 25 && hs > 2.4) warn = "DRIFT";
          else if (alt < 15 && L.lean > 0.3) warn = "LEVEL OUT";
          else if (L.fuel <= 0) warn = "NO FUEL";
        }
        write(hud.warn.current, warn || "\u00a0");
        if (hud.warn.current) hud.warn.current.dataset.on = String(!!warn);
        if (r.mode.kind === "survey") write(hud.score.current, r.score.toLocaleString());
      }
      const n = note.current;
      if (n.t > 0) {
        n.t -= dt;
        write(hud.note.current, n.text || "\u00a0");
        if (hud.note.current) hud.note.current.style.opacity = String(Math.min(1, n.t * 2));
      } else if (hud.note.current && hud.note.current.style.opacity !== "0") hud.note.current.style.opacity = "0";

      if (r.ended && r.endT > (r.ended === "crash" ? 2.8 : 1.6) && phaseRef.current === "flying") settleRef.current(r);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      sound.stopEngine();
      v.dispose();
      view.current = null;
    };
  }, [screen, show]);

  /* ----- keys, and pausing when the window loses focus ----- */
  useEffect(() => {
    if (screen !== "fly") return;
    const set = (e: KeyboardEvent, on: boolean) => {
      const k = e.key.toLowerCase();
      const K = keys.current;
      if (k === "arrowleft" || k === "a") K.l = on;
      else if (k === "arrowright" || k === "d") K.r = on;
      else if (k === "arrowup" || k === "w") K.f = on;
      else if (k === "arrowdown" || k === "s") K.b = on;
      else if (k === " " || k === "shift") K.thrust = on;
      else if (on && !e.repeat && k === "c") switchRef.current();
      else if (on && !e.repeat && (k === "p" || k === "escape") && phaseRef.current !== "over") go(phaseRef.current === "paused" ? "flying" : "paused");
      else return;
      e.preventDefault();
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const away = () => {
      Object.assign(keys.current, keysUp());
      stick.current.x = stick.current.y = 0;
      stick.current.thrust = false;
      stick.current.id = -1;
      if (phaseRef.current === "flying" && !run.current?.ended) go("paused");
    };
    const hidden = () => document.hidden && away();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [screen]);

  /* ----- the touch stick: drag anywhere on the left half ----- */
  const turned = () => full.on && window.matchMedia("(orientation: portrait)").matches;
  const STICK_R = 52;
  const moveStick = (px: number, py: number) => {
    const st = stick.current;
    let dx = px - st.cx;
    let dy = py - st.cy;
    if (turned()) [dx, dy] = [dy, -dx]; // the game is turned a quarter on the screen
    const m = Math.hypot(dx, dy);
    if (m > STICK_R) {
      dx = (dx / m) * STICK_R;
      dy = (dy / m) * STICK_R;
    }
    st.x = dx / STICK_R;
    st.y = -dy / STICK_R;
    if (hud.knob.current) hud.knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const stickHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const st = stick.current;
      if (st.id !== -1) return;
      st.id = e.pointerId;
      const b = e.currentTarget.querySelector(".td-stick-base")!.getBoundingClientRect();
      st.cx = b.left + b.width / 2;
      st.cy = b.top + b.height / 2;
      e.currentTarget.setPointerCapture(e.pointerId);
      moveStick(e.clientX, e.clientY);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId === stick.current.id) moveStick(e.clientX, e.clientY);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== stick.current.id) return;
      const st = stick.current;
      st.id = -1;
      st.x = st.y = 0;
      if (hud.knob.current) hud.knob.current.style.transform = "";
    },
  };
  const thrustOff = () => {
    stick.current.thrust = false;
  };

  const soundButton = (
    <button
      type="button"
      className="td-icon"
      onClick={() => {
        sound.setMuted(!mute);
        setMute(!mute);
      }}
      aria-label={mute ? "Turn sound on" : "Turn sound off"}
    >
      {mute ? <VolumeX size={18} /> : <Volume2 size={18} />}
    </button>
  );
  const stars = (n: number, size = 14) => (
    <span className="td-stars" role="img" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <Star key={i} size={size} className={i < n ? "on" : ""} aria-hidden="true" />
      ))}
    </span>
  );

  /* ================= the flight ================= */
  if (screen === "fly") {
    const r = result;
    const mode = run.current?.mode;
    const accent = WORLDS[flight.current?.world ?? world].accent;
    const won = r?.mode.kind === "mission" && r.stars > 0;
    const title = !r ? "" : r.why === "landed" ? (r.stars >= 3 ? "Perfect touchdown" : "Touchdown") : r.why === "crash" ? (r.crash ? CRASH[r.crash] : "Crashed") : ENDS[r.why];
    return (
      <div ref={root} className={`game-surface td-surface td-fly${full.on ? " is-full" : ""}`} style={{ "--td-accent": accent } as React.CSSProperties}>
        <div className="td-stage" ref={stage}>
          <canvas ref={canvas} className="td-canvas" aria-label="Touchdown: the lander over the ground" />
          <span className="td-mark" ref={hud.mark} aria-hidden="true" />
          <span className="td-arrow" ref={hud.arrow} aria-hidden="true" />
          {cam !== "chase" ? (
            <div className="td-feed" aria-hidden="true">
              {cam === "orbit" ? <i className="td-track" ref={hud.track} /> : null}
              <span>
                {CAMS.find((c) => c.id === cam)?.feed} <b ref={hud.clock}>T+00:00</b>
              </span>
            </div>
          ) : null}
          <div className="td-hud" aria-hidden="true">
            <span className="td-read">
              <small>ALT</small>
              <b ref={hud.alt}>0</b>
              <small>m</small>
            </span>
            <span className="td-read">
              <small>V/S</small>
              <b ref={hud.vs}>0</b>
              <small>m/s</small>
            </span>
            <span className="td-read">
              <small>H/S</small>
              <b ref={hud.hs}>0</b>
              <small>m/s</small>
            </span>
            <span className="td-read">
              <small>ZONE</small>
              <b ref={hud.dist}>0</b>
              <small>m</small>
            </span>
            {mode?.kind === "survey" ? (
              <span className="td-read">
                <small>SCORE</small>
                <b ref={hud.score}>0</b>
              </span>
            ) : null}
          </div>
          <div className="td-fuel" aria-hidden="true">
            <span>
              <i ref={hud.fuel} />
            </span>
            <small>FUEL</small>
          </div>
          <b className="td-warn" ref={hud.warn} aria-live="polite">
            {"\u00a0"}
          </b>
          <span className="td-note" ref={hud.note} aria-live="polite">
            {"\u00a0"}
          </span>
          <div className="td-tools">
            <button type="button" className="td-icon" onClick={() => go(phase === "paused" ? "flying" : "paused")} disabled={phase === "over"} aria-label={phase === "paused" ? "Resume" : "Pause"}>
              {phase === "paused" ? <Play size={18} /> : <Pause size={18} />}
            </button>
            <button type="button" className="td-icon" onClick={switchCam} aria-label={`Switch to ${nextCam(cam).name.toLowerCase()}`} title={nextCam(cam).name}>
              <Camera size={18} />
            </button>
            {soundButton}
          </div>
          <div className="td-stick" {...stickHandlers} onPointerCancel={stickHandlers.onPointerUp} onLostPointerCapture={stickHandlers.onPointerUp} onContextMenu={(e) => e.preventDefault()}>
            <span className="td-stick-base">
              <i ref={hud.knob} />
            </span>
            <small>Lean</small>
          </div>
          <button
            type="button"
            className="td-thrust"
            onPointerDown={(e) => {
              e.preventDefault();
              stick.current.thrust = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={thrustOff}
            onPointerCancel={thrustOff}
            onLostPointerCapture={thrustOff}
            onContextMenu={(e) => e.preventDefault()}
          >
            Thrust
          </button>

          {phase === "paused" ? (
            <div className="td-over" role="dialog" aria-label="Paused">
              <div className="td-card">
                <h3>Paused</h3>
                <div className="td-row">
                  <button type="button" className="td-btn td-btn-main" onClick={() => go("flying")}>
                    <Play size={16} /> Resume
                  </button>
                  <button type="button" className="td-btn" onClick={() => mode && start(mode.kind === "survey" ? { ...mode, seed: newSeed() } : mode)}>
                    <RotateCcw size={16} /> Restart
                  </button>
                  <button type="button" className="td-btn" onClick={() => leave()}>
                    Menu
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {phase === "over" && r ? (
            <div className="td-over" role="dialog" aria-live="assertive">
              <div className="td-card">
                <h3>{r.mode.kind === "survey" && r.landings > 0 && r.why !== "landed" ? `Survey over: ${title.toLowerCase()}` : title}</h3>
                {r.mode.kind === "mission" ? (
                  won && r.points ? (
                    <>
                      {stars(r.stars, 34)}
                      <ul className="td-points">
                        <li>
                          Landed <b>100</b>
                        </li>
                        <li>
                          On target ({r.dist.toFixed(1)} m out) <b>{r.points.centre}</b>
                        </li>
                        <li>
                          Softness ({r.sink.toFixed(1)} m/s) <b>{r.points.soft}</b>
                        </li>
                        <li>
                          Fuel kept <b>{r.points.fuel}</b>
                        </li>
                      </ul>
                      {r.stars < 3 ? <p className="td-sub">{r.stars < 2 ? "Land inside the inner ring for two stars." : "Keep a quarter of your fuel for the third star."}</p> : null}
                    </>
                  ) : (
                    <p className="td-sub">{r.why === "crash" ? (r.crash === "hard" ? `${r.sink.toFixed(1)} m/s down. The legs take ${LANDERS[lander].legs} m/s.` : "Come down slow, upright and still.") : "Mind the fuel: hover only when you must."}</p>
                  )
                ) : (
                  <>
                    <p className="td-big">
                      {r.score.toLocaleString()} {r.best ? <em>New best!</em> : <small>best {save.best[r.mode.world].toLocaleString()}</small>}
                    </p>
                    <p className="td-sub">
                      {r.landings} landing{r.landings === 1 ? "" : "s"}
                    </p>
                  </>
                )}
                {r.xp > 0 && shop.signedIn ? <p className="td-sub">+{r.xp} XP</p> : null}
                <div className="td-row">
                  {won && r.mode.kind === "mission" && r.mode.index + 1 < MISSION_COUNT ? (
                    <button type="button" className="td-btn td-btn-main" onClick={() => r.mode.kind === "mission" && start({ kind: "mission", index: r.mode.index + 1 })}>
                      <Play size={16} /> Next mission
                    </button>
                  ) : null}
                  <button type="button" className={`td-btn${won ? "" : " td-btn-main"}`} onClick={() => start(r.mode.kind === "survey" ? { ...r.mode, seed: newSeed() } : r.mode)}>
                    <RotateCcw size={16} /> Fly again
                  </button>
                  <button type="button" className="td-btn" onClick={() => leave("hangar")}>
                    Hangar
                  </button>
                  <button type="button" className="td-btn" onClick={() => leave()}>
                    Menu
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          {loading ? <div className="td-over td-wait">Loading…</div> : null}
        </div>
      </div>
    );
  }

  /* ================= the hangar ================= */
  if (screen === "hangar") {
    const spec = LANDERS[lander];
    const mine = Object.keys(LANDERS).filter((id) => id === DEFAULT_LANDER || shop.owns(id));
    return (
      <div ref={root} className="game-surface td-surface">
        <div className="td-panel">
          <header className="td-head">
            <button type="button" className="td-icon" onClick={() => setScreen("menu")} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
            <h2>Hangar</h2>
          </header>
          <div className="td-hangar">
            <div className="td-show">
              <img src={landerPicture(lander)} alt={spec.name} width={220} height={200} />
              <b>{spec.name}</b>
              <p className="td-sub">{spec.blurb}</p>
            </div>
            <div>
              <ul className="td-bars">
                {ratings(spec).map((b) => (
                  <li key={b.name}>
                    <span>{b.name}</span>
                    <i>
                      <b style={{ width: `${Math.round(b.v * 100)}%` }} />
                    </i>
                  </li>
                ))}
                <li>
                  <span>Side jets</span>
                  <em>{spec.rcs > 0 ? "Yes" : "No"}</em>
                </li>
              </ul>
              <p className="td-sub">
                Legs take {spec.legs} m/s · stands on slopes up to {Math.round((Math.atan(spec.slope) * 180) / Math.PI)}° · {Math.round(spec.fuel / spec.burn)} s of full thrust
              </p>
            </div>
          </div>
          <div className="td-row">
            {mine.length > 1
              ? mine.map((id) => (
                  <button key={id} type="button" className={`td-pick${id === lander ? " on" : ""}`} onClick={() => void shop.equip("td_lander", id).catch(() => {})} aria-pressed={id === lander}>
                    {LANDERS[id].name}
                  </button>
                ))
              : null}
            <GameShopButton className="td-btn" />
          </div>
          <p className="td-sub">More landers are in the Touchdown shop, each with its own handling.</p>
        </div>
      </div>
    );
  }

  /* ================= the menu ================= */
  const W = WORLDS[world];
  const open = surveyOpen(save, world);
  return (
    <div ref={root} className="game-surface td-surface" style={{ "--td-accent": W.accent } as React.CSSProperties}>
      <div className="td-panel">
        <div className="td-banner" style={{ backgroundImage: `url(${worldPicture(W.id)})` }}>
          <img src={landerPicture(lander)} alt="" aria-hidden="true" />
          <p>
            <b>{W.name}</b> · {W.gravity} m/s² · {W.blurb}
          </p>
        </div>
        <header className="td-head">
          <h2>Touchdown</h2>
          {soundButton}
        </header>
        <div className="td-worlds" role="group" aria-label="World">
          {WORLDS.map((w, i) => (
            <button key={w.id} type="button" aria-pressed={i === world} className={i === world ? "on" : ""} onClick={() => setWorld(i)}>
              {w.name}
            </button>
          ))}
        </div>
        <div className="td-tabs">
          <button type="button" aria-pressed={tab === "missions"} className={tab === "missions" ? "on" : ""} onClick={() => setTab("missions")}>
            Missions
          </button>
          <button type="button" aria-pressed={tab === "survey"} className={tab === "survey" ? "on" : ""} onClick={() => setTab("survey")}>
            Survey
          </button>
          <button type="button" onClick={() => setScreen("hangar")}>
            Hangar
          </button>
        </div>
        {tab === "missions" ? (
          <ol className="td-levels">
            {Array.from({ length: MISSIONS_PER_WORLD }, (_, k) => {
              const i = world * MISSIONS_PER_WORLD + k;
              const can = missionOpen(save, i);
              return (
                <li key={i}>
                  <button type="button" disabled={!can || loading} onClick={() => start({ kind: "mission", index: i })} aria-label={can ? `Mission ${i + 1}, ${save.stars[i]} of 3 stars` : `Mission ${i + 1}, locked`}>
                    <b>{i + 1}</b>
                    {can ? stars(save.stars[i], 12) : <Lock size={14} aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="td-endless">
            <p className="td-big">{save.best[world] ? `Best ${save.best[world].toLocaleString()}` : "How many landings in a row?"}</p>
            <p className="td-sub">
              {open
                ? "Land, take on some fuel, and fly on to the next site, a little further and harder each time. One crash ends it. Your score goes to the leaderboard."
                : `Finish mission ${world * MISSIONS_PER_WORLD + 5} to open the ${W.name} survey.`}
            </p>
            <button type="button" className="td-btn td-btn-main" disabled={loading || !open} onClick={() => start({ kind: "survey", world, seed: newSeed() })}>
              {open ? <Play size={16} /> : <Lock size={16} />} Fly
            </button>
          </div>
        )}
        {loading ? <p className="td-sub">Loading {W.name}…</p> : null}
        {failed ? <p className="td-sub td-bad">Couldn't load the world. Check your connection and try again.</p> : null}
        <p className="td-sub">
          Hold Thrust to fire the engine and lean with the stick (or WASD / arrows, Space to thrust) to move across. Land in the ring slowly, upright and without sliding. C changes the camera.
        </p>
      </div>
    </div>
  );
}
