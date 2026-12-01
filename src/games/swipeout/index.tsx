/* Swipeout: a 3D Wipeout obstacle race for 2–8 runners.
   - Curated themed Levels (1..8) + Quick Race (random course & theme).
   - vs Senevi (1 + 1–7 Senevis), Same device (2 players split screen + up to 4 Senevis), Online (2–8).
   - Enhanced mobile controls: floating/thumb-friendly Virtual Joystick + Jump/Duck buttons,
     plus optional Swipe & Tap mode toggle (with multi-touch steer + jump).
   - Adaptive performance: Auto (respects perf.ts), High (full PBR/shadows/particles), or Lite (max FPS). */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Gamepad2,
  Globe,
  Hand,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { GameProps } from "../index";
import {
  EV,
  LEVELS,
  NO_INPUT,
  botInput,
  bump,
  makeCourse,
  newBot,
  newRunner,
  newWorld,
  progress as courseProgress,
  spawnX,
  stepRunner,
  touchTiles,
  type Bot,
  type Course,
  type Input,
  type Runner,
  type ThemeId,
  type World,
} from "./world";
import { RaceScene, type SeatLook } from "./scene";
import { isMuted, setMuted, sfx } from "./sound";
import { useAuthContext } from "../../context/AuthContext";
import { useAvatar, type AvatarChoice } from "../../lib/avatar";
import { useShop } from "../../lib/shop";
import { levelForXp, xpForLevel } from "../../lib/shopCatalog";
import { useGameProgress } from "../../lib/progress";
import { capDpr, isLite } from "../../lib/perf";
import { GameRoom, type RoomMsg, type RoomPeer, type RoomStatus } from "../../lib/gameRoom";
import { useCarromLobby, type LobbyApi, type Matched } from "../carrom/matchmaking";
import { OnlineMenu, RoomWaiting, SignInToPlay } from "../../components/OnlineLobby";
import { useMatchChat } from "../../components/chat/MatchChat";
import PlayFlow from "../PlayFlow";
import ChipLine from "../../components/ChipLine";
import { SENEVI_NAME, SeneviIcon, senevi, seneviBotName, useSeneviProfiles } from "../../senevi/Senevi";
import "./swipeout.css";

const GAME = "swipeout";
const COLORS = ["#ff5a5f", "#3fa8ff", "#2ecc71", "#ffc531", "#a66cff", "#ff8c42", "#1ccad8", "#ff6fb5"];
const SKILL = { easy: 0.55, normal: 0.75, hard: 0.92 } as const;
type Skill = keyof typeof SKILL;
type Mode = "cpu" | "pass" | "online";
type CtrlMode = "joystick" | "swipe";
type GfxMode = "auto" | "high" | "lite";
type Seat = { kind: "human" | "cpu"; name: string; color: string; clientId?: string; userId?: string; avatar?: AvatarChoice | null; left?: boolean };

const CTRL_KEY = "senevon:swipeout:ctrl";
const GFX_KEY = "senevon:swipeout:gfx";
const COUNTDOWN_MS = 3500;
const FINISH_WINDOW = 40;
const MAX_RACE = 420;
const XP = { cpu: [45, 34, 26, 22, 18, 15, 13, 10], online: [65, 50, 40, 32, 26, 22, 18, 15] };
const PLACE_PTS = [300, 220, 170, 140, 120, 105, 95, 85];
const racePoints = (place: number, secs: number) => PLACE_PTS[Math.min(7, place)] + Math.max(0, Math.round(420 - secs));
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

const THEME_BADGE: Record<ThemeId, string> = {
  sky: "#3fa8ff",
  slime: "#5cd62a",
  candy: "#ff6fb5",
  ice: "#63e6ff",
  canyon: "#ff8c42",
  cyber: "#a66cff",
  lava: "#ff4800",
  crown: "#ffc531",
};

const readLs = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writeLs = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};

/* network: a runner as a short array */
const F = { crouch: 1, ground: 2, fall: 4, stun: 8, boost: 16, slime: 32 };
const pack = (r: Runner) =>
  [r.x, r.y, r.z, r.vx, r.vy, r.vz]
    .map((v) => Math.round(v * 100) / 100)
    .concat([
      (r.crouch ? F.crouch : 0) |
        (r.ground ? F.ground : 0) |
        (r.fall > 0 ? F.fall : 0) |
        (r.stun > 0 ? F.stun : 0) |
        (r.boost > 0 ? F.boost : 0) |
        (r.slime > 0 ? F.slime : 0),
      r.cp,
    ]);
const validPack = (s: unknown): s is number[] => Array.isArray(s) && s.length === 8 && s.every((v) => typeof v === "number" && Number.isFinite(v));

type Pad = { steer: number; jump: boolean; crouch: boolean };
type Result = { seat: number; time: number | null; prog: number };
type Hud = {
  t: number;
  place: number;
  cp: number;
  dots: { color: string; p: number; me: boolean; seat: number }[];
  toast: string | null;
  results: Result[] | null;
};

export default function SwipeoutGame({ onFinish }: GameProps) {
  useSeneviProfiles();
  const { user } = useAuthContext();
  const { choice: myAvatar } = useAvatar(user);
  const shop = useShop();
  const gameProg = useGameProgress(GAME);
  const unlockedLv = Math.min(LEVELS.length, Math.max(1, gameProg.level));

  const meta = user?.user_metadata ?? {};
  const myName = ((meta.full_name as string | undefined) || (meta.name as string | undefined) || user?.email?.split("@")[0] || "You").slice(0, 40);

  const [screen, setScreen] = useState<"menu" | "room" | "game">("menu");
  const [menuTab, setMenuTab] = useState<Mode>("cpu");
  const [mode, setMode] = useState<Mode>("cpu");
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [levelInit, setLevelInit] = useState(false);
  const [cpuBots, setCpuBots] = useState(5);
  const [skill, setSkill] = useState<Skill>("normal");
  const [passBots, setPassBots] = useState(2);
  const [roomSeats, setRoomSeats] = useState(6);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [hud, setHud] = useState<Hud | null>(null);
  const [xpGain, setXpGain] = useState<number | null>(null);
  const [unlockedNext, setUnlockedNext] = useState<number | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const [hostGone, setHostGone] = useState(false);
  const [raceId, setRaceId] = useState(0);
  const [touchUi] = useState(() => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
  const [ctrlMode, setCtrlMode] = useState<CtrlMode>(() => (readLs(CTRL_KEY) === "swipe" ? "swipe" : "joystick"));
  const [gfxMode, setGfxMode] = useState<GfxMode>(() => {
    const v = readLs(GFX_KEY);
    return v === "high" || v === "lite" ? v : "auto";
  });
  const [fullscreen, setFullscreen] = useState(false);

  // Sync default selected level once saved progress loads
  useEffect(() => {
    if (gameProg.ready && !levelInit) {
      setSelectedLevel(Math.min(LEVELS.length, Math.max(1, gameProg.level)));
      setLevelInit(true);
    }
  }, [gameProg.ready, gameProg.level, levelInit]);

  const setCtrl = (next: CtrlMode) => {
    setCtrlMode(next);
    writeLs(CTRL_KEY, next);
  };
  const setGfx = (next: GfxMode) => {
    setGfxMode(next);
    writeLs(GFX_KEY, next);
  };

  const skillRef = useRef(skill);
  skillRef.current = skill;
  const gfxRef = useRef(gfxMode);
  gfxRef.current = gfxMode;

  const race = useRef<{
    course: Course;
    world: World;
    runners: Runner[];
    bots: (Bot | null)[];
    local: boolean[];
    pad: number[];
    startAt: number;
    remote: Map<number, { s: number[]; at: number }>;
    firstFin: number | null;
    over: boolean;
    results: Result[] | null;
  } | null>(null);

  const pads = useRef<Pad[]>([
    { steer: 0, jump: false, crouch: false },
    { steer: 0, jump: false, crouch: false },
  ]);
  const toast = useRef<{ text: string; until: number; prio: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const awarded = useRef(false);

  // online
  const roomRef = useRef<GameRoom | null>(null);
  const [roomStatus, setRoomStatus] = useState<RoomStatus | null>(null);
  const [roomNote, setRoomNote] = useState<string | null>(null);
  const [peers, setPeers] = useState<RoomPeer[]>([]);
  const [matched, setMatched] = useState(false);
  const matchedRef = useRef(false);
  const [guestWait, setGuestWait] = useState<string | null>(null);
  const hostMatch = useRef<Matched | null>(null);
  const autoStart = useRef(false);
  const lobbyRef = useRef<LobbyApi | null>(null);
  const seatsRef = useRef(seats);
  seatsRef.current = seats;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const online = mode === "online" && roomRef.current !== null;
  const isAuthority = !online || roomRef.current!.isHost;
  const mySeats = useMemo(() => {
    if (mode === "pass") return seats.map((s, i) => (s.kind === "human" ? i : -1)).filter((i) => i >= 0);
    if (mode === "cpu") return [0];
    const id = roomRef.current?.clientId;
    return seats.map((s, i) => (s.clientId === id ? i : -1)).filter((i) => i >= 0);
  }, [mode, seats]);
  const me = mySeats[0] ?? -1;

  /* ---------------- starting a race ---------------- */
  const beginRace = useCallback(
    (seed: number, list: Seat[], m: Mode, inMs: number, local: boolean[], levelId = 0, theme?: ThemeId) => {
      const course = makeCourse(seed, { levelId: levelId > 0 ? levelId : undefined, theme });
      const n = list.length;
      const runners = list.map((_, i) => newRunner(spawnX(i, n), course.checkpoints[0]));
      let padN = 0;
      const pad = list.map((s, i) => (local[i] && s.kind === "human" ? padN++ : -1));
      const bots = list.map((s, i) => (local[i] && s.kind === "cpu" ? newBot(m === "online" ? SKILL.normal : SKILL[skillRef.current], seed + i * 7919) : null));
      race.current = { course, world: newWorld(course), runners, bots, local, pad, startAt: performance.now() + inMs, remote: new Map(), firstFin: null, over: false, results: null };
      pads.current.forEach((p) => Object.assign(p, NO_INPUT));
      toast.current = null;
      awarded.current = false;
      setXpGain(null);
      setUnlockedNext(null);
      setHostGone(false);
      setSeats(list);
      seatsRef.current = list;
      setMode(m);
      modeRef.current = m;
      setHud(null);
      setScreen("game");
      setRaceId((r) => r + 1);
      if (m === "cpu") window.setTimeout(() => senevi({ type: "start" }), 500);
    },
    [],
  );

  function startLocal(m: Mode, lvOverride?: number) {
    roomRef.current?.leave();
    roomRef.current = null;
    const lv = lvOverride ?? selectedLevel;
    const list: Seat[] =
      m === "cpu"
        ? [{ kind: "human", name: myName, color: COLORS[0], userId: user?.id, avatar: myAvatar }, ...Array.from({ length: cpuBots }, (_, i) => ({ kind: "cpu" as const, name: seneviBotName(i + 1), color: COLORS[i + 1] }))]
        : [
            { kind: "human", name: "Player 1", color: COLORS[0] },
            { kind: "human", name: "Player 2", color: COLORS[1] },
            ...Array.from({ length: passBots }, (_, i) => ({ kind: "cpu" as const, name: seneviBotName(i + 1), color: COLORS[i + 2] })),
          ];
    beginRace((Math.random() * 2 ** 31) | 0, list, m, COUNTDOWN_MS, list.map(() => true), lv);
  }

  /* ---------------- ending a race ---------------- */
  const finishRace = useCallback((results: Result[]) => {
    const rc = race.current;
    if (!rc || rc.over) return;
    rc.over = true;
    rc.results = results;
    if (roomRef.current?.isHost && modeRef.current === "online") roomRef.current.send("end", { order: results.map((r) => [r.seat, r.time, r.prog]) });
  }, []);

  const rankNow = (rc: NonNullable<typeof race.current>): Result[] =>
    rc.runners
      .map((r, seat) => ({ seat, time: r.fin, prog: courseProgress(rc.course, r) }))
      .sort((a, b) => (a.time !== null && b.time !== null ? a.time - b.time : a.time !== null ? -1 : b.time !== null ? 1 : b.prog - a.prog));

  /* XP, level progression, leaderboard and Senevi's reaction once results are in */
  useEffect(() => {
    const res = hud?.results;
    if (!res || awarded.current) return;
    awarded.current = true;
    const place = res.findIndex((r) => r.seat === me);
    if (mode === "cpu") senevi({ type: "over", result: place === 0 ? "player" : "cpu" });
    if (mode === "pass" || place < 0) return;
    const mine = res[place];
    // Unlock next level if player finished on the podium (top 3, or 1st in 2-runner race)
    const lv = race.current?.course.level ?? 0;
    const qualify = seats.length <= 2 ? place === 0 : place <= 2;
    if (mode === "cpu" && lv > 0 && qualify && mine.time !== null && lv >= unlockedLv && lv < LEVELS.length) {
      const nextLv = lv + 1;
      gameProg.save(nextLv);
      setUnlockedNext(nextLv);
    }
    if (user) {
      const amount = (mode === "online" ? XP.online : XP.cpu)[Math.min(7, place)];
      setXpGain(amount);
      void shop.awardXp(GAME, amount);
    }
    if (mine.time !== null) onFinish(racePoints(place, mine.time));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud?.results]);

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  useEffect(() => {
    if (screen !== "game" && fullscreen) {
      setFullscreen(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    }
  }, [screen, fullscreen]);

  /* ---------------- controls: keyboard + touch ---------------- */
  useEffect(() => {
    if (screen !== "game") return;
    const two = mySeats.length >= 2;
    const keyPad = (code: string): [number, keyof Pad | "left" | "right"] | null => {
      const wasd: Record<string, keyof Pad | "left" | "right"> = { KeyA: "left", KeyD: "right", KeyW: "jump", KeyS: "crouch" };
      const arrows: Record<string, keyof Pad | "left" | "right"> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "jump", ArrowDown: "crouch" };
      if (wasd[code]) return [0, wasd[code]];
      if (arrows[code]) return [two ? 1 : 0, arrows[code]];
      if (code === "Space") return [0, "jump"];
      if (code === "Enter" && two) return [1, "jump"];
      return null;
    };
    const held = new Set<string>();
    const apply = () => {
      for (let p = 0; p < 2; p++) {
        let l = false,
          r = false,
          c = false;
        held.forEach((code) => {
          const k = keyPad(code);
          if (!k || k[0] !== p) return;
          if (k[1] === "left") l = true;
          if (k[1] === "right") r = true;
          if (k[1] === "crouch") c = true;
        });
        if (held.size || !touchActive.current) {
          pads.current[p].steer = (r ? 1 : 0) - (l ? 1 : 0);
          pads.current[p].crouch = c;
        }
      }
    };
    const down = (e: KeyboardEvent) => {
      const k = keyPad(e.code);
      if (!k) return;
      e.preventDefault();
      if (k[1] === "jump" && !e.repeat) pads.current[k[0]].jump = true;
      held.add(e.code);
      apply();
    };
    const up = (e: KeyboardEvent) => {
      held.delete(e.code);
      apply();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [screen, mySeats.length]);

  const touches = useRef(new Map<number, { pad: number; x0: number; y0: number; t0: number; jumped: boolean; moved: boolean }>());
  const touchActive = useRef(false);
  const padFor = (e: React.PointerEvent) => {
    if (mySeats.length < 2) return 0;
    const r = e.currentTarget.getBoundingClientRect();
    return r.width > r.height ? (e.clientX - r.left < r.width / 2 ? 0 : 1) : e.clientY - r.top < r.height / 2 ? 0 : 1;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, .so-results, .so-joy-zone, .so-pad")) return;
    // In joystick mode on touch, only allow direct canvas swipe/tap if not touching pad areas
    e.currentTarget.setPointerCapture?.(e.pointerId);
    touchActive.current = true;
    const pad = padFor(e);
    touches.current.set(e.pointerId, { pad, x0: e.clientX, y0: e.clientY, t0: performance.now(), jumped: false, moved: false });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const tp = touches.current.get(e.pointerId);
    if (!tp) return;
    const dx = e.clientX - tp.x0,
      dy = e.clientY - tp.y0;
    if (Math.hypot(dx, dy) > 10) tp.moved = true;
    const p = pads.current[tp.pad];
    // First touch in this pad steers; additional touches can tap/swipe to jump without hijacking steer
    const firstForPad = [...touches.current.entries()].find(([, v]) => v.pad === tp.pad)?.[0] === e.pointerId;
    if (firstForPad) p.steer = Math.max(-1, Math.min(1, dx / 40));
    if (dy < -30 && !tp.jumped) {
      p.jump = true;
      tp.jumped = true;
      tp.y0 = e.clientY;
    }
    if (dy > -10) tp.jumped = dy < -30 ? tp.jumped : false;
    if (firstForPad) p.crouch = dy > 32;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const tp = touches.current.get(e.pointerId);
    if (!tp) return;
    touches.current.delete(e.pointerId);
    const p = pads.current[tp.pad];
    const quick = performance.now() - tp.t0 < 230 && !tp.moved;
    if (quick && !tp.jumped) p.jump = true;
    if (![...touches.current.values()].some((x) => x.pad === tp.pad)) {
      p.steer = 0;
      p.crouch = false;
    }
    if (!touches.current.size) touchActive.current = false;
  };

  /* ---------------- the frame loop ---------------- */
  useEffect(() => {
    const rc = race.current;
    const canvas = canvasRef.current;
    if (screen !== "game" || !rc || !canvas) return;
    const gm = gfxRef.current;
    const lite = gm === "lite" ? true : gm === "high" ? false : isLite();
    const list = seatsRef.current;
    const looks: SeatLook[] = list.map((s, i) => ({ color: s.color, name: s.name, senevi: s.kind === "cpu", me: mySeats.includes(i) }));
    let scene: RaceScene;
    try {
      scene = new RaceScene(canvas, rc.course, looks, lite, capDpr(lite ? 1 : 1.55));
    } catch {
      toast.current = { text: "3D isn't available on this device", until: performance.now() + 60_000, prio: 9 };
      return;
    }
    const viewSeats = mySeats.length ? mySeats.slice(0, 2) : [0];
    scene.setViews(viewSeats);
    const ro = new ResizeObserver(() => scene.resize());
    ro.observe(canvas);

    const STEP = 1 / 60;
    const mode0 = modeRef.current;
    const nHumans = list.filter((s) => s.kind === "human").length;
    const sendEvery = nHumans > 4 ? 0.2 : nHumans > 2 ? 0.15 : 0.125;
    let acc = 0;
    let last = performance.now();
    let simT = (last - rc.startAt) / 1000;
    let lastSend = 0;
    let lastHud = 0;
    let beeped = 4;
    let raf = 0;

    const say = (text: string, ms = 1400, prio = 1) => {
      const now = performance.now();
      if (toast.current && toast.current.until > now && toast.current.prio > prio) return;
      toast.current = { text, until: now + ms, prio };
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.25) dt = 0.25;
      const raceT = (now - rc.startAt) / 1000;

      if (raceT < 0) {
        const n = Math.ceil(-raceT);
        if (n < beeped && n <= 3) {
          beeped = n;
          sfx.beep();
        }
        simT = raceT;
      } else {
        if (beeped > 0) {
          beeped = 0;
          sfx.beep(true);
        }
        if (simT < 0) simT = 0;
        acc += dt;
        let steps = 0;
        while (acc >= STEP && steps < 6) {
          simulate(simT, STEP);
          simT += STEP;
          acc -= STEP;
          steps++;
        }
        if (steps === 6) acc = 0;
        if (Math.abs(simT - raceT) > 0.5) simT = raceT;
      }

      rc.remote.forEach(({ s, at }, i) => {
        const r = rc.runners[i];
        if (!r || rc.local[i]) return;
        const age = Math.min(0.35, (now - at) / 1000);
        const tx = s[0] + s[3] * age,
          ty = s[1] + (s[6] & F.ground ? 0 : s[4] * age),
          tz = s[2] + s[5] * age;
        const far = Math.abs(tx - r.x) + Math.abs(tz - r.z) > 6;
        const k = far ? 1 : 1 - Math.exp(-dt * 12);
        r.x += (tx - r.x) * k;
        r.y += (ty - r.y) * k;
        r.z += (tz - r.z) * k;
        r.vx = s[3];
        r.vy = s[4];
        r.vz = s[5];
        r.crouch = Boolean(s[6] & F.crouch);
        r.ground = Boolean(s[6] & F.ground);
        r.fall = s[6] & F.fall ? 1 : 0;
        r.stun = s[6] & F.stun ? 0.3 : 0;
        r.boost = s[6] & F.boost ? 0.3 : 0;
        r.slime = s[6] & F.slime ? 0.2 : 0;
        r.cp = s[7];
        if (raceT > 0) touchTiles(rc.world, r, raceT);
      });

      scene.render(simT, rc.runners, rc.world, dt);

      if (mode0 === "online" && roomRef.current && raceT > -0.5 && now - lastSend > sendEvery * 1000 && !rc.over) {
        lastSend = now;
        const room = roomRef.current;
        if (room.isHost) {
          const b: number[][] = [];
          rc.local.forEach((l, i) => l && b.push([i, ...pack(rc.runners[i])]));
          room.send("b", { s: b });
        } else mySeats.forEach((i) => room.send("p", { i, s: pack(rc.runners[i]) }));
      }

      if (now - lastHud > 140) {
        lastHud = now;
        const ranked = rankNow(rc);
        const tt = toast.current && toast.current.until > now ? toast.current.text : null;
        setHud({
          t: raceT,
          place: Math.max(0, ranked.findIndex((r) => r.seat === viewSeats[0])),
          cp: rc.runners[viewSeats[0]]?.cp ?? 0,
          dots: rc.runners.map((r, i) => ({ color: list[i].color, p: courseProgress(rc.course, r), me: viewSeats.includes(i), seat: i })),
          toast: tt,
          results: rc.results,
        });
      }
    };

    function simulate(t: number, dt: number) {
      if (!rc || rc.over) return;
      const w = rc.world;
      rc.runners.forEach((r, i) => {
        if (!rc.local[i] || seatsRef.current[i]?.left) return;
        const bot = rc.bots[i];
        let input: Input;
        if (bot) input = botInput(bot, r, w, t, dt);
        else {
          const p = pads.current[Math.max(0, rc.pad[i])];
          input = { steer: -p.steer, jump: p.jump, crouch: p.crouch };
          p.jump = false;
        }
        const wasFin = r.fin !== null;
        stepRunner(r, input, w, t, dt, bot ? bot.speed : 1);
        bump(r, rc.runners);
        if (r.ev) {
          const watched = viewSeats.includes(i);
          scene.emitEvent(r, r.ev, watched);
          if (watched) {
            if (r.ev & EV.jump) sfx.jump();
            if (r.ev & EV.spring) {
              sfx.spring();
              say("LAUNCH!", 950, 2);
            } else if (r.ev & EV.boing) {
              sfx.boing();
              say("BOING!", 900, 2);
            } else if (r.ev & EV.bonk) {
              sfx.bonk();
              say("BONK!", 900, 2);
            } else if (r.ev & EV.hit) {
              sfx.hit();
              say("WHOOPS!", 900, 2);
            } else if (r.ev & EV.bump) sfx.bump();
            if (r.ev & EV.door) {
              sfx.door();
              say("SMASH!", 800, 1);
            }
            if (r.ev & EV.boost) {
              sfx.boost();
              say("TURBO!", 800, 1);
            }
            if (r.ev & EV.slime) {
              sfx.slime();
              say("SLIMED!", 800, 1);
            }
            if (r.ev & EV.land) sfx.land();
            if (r.ev & EV.fall) {
              sfx.fall();
              say(r.cp ? `SPLASH! Back to CP ${r.cp}` : "SPLASH! Back to start", 1600, 3);
            }
            if (r.ev & EV.cp) {
              sfx.cp();
              say(`Checkpoint ${r.cp} of ${rc.course.checkpoints.length - 1}`, 1500, 3);
            }
          }
          r.ev = 0;
        }
        if (!wasFin && r.fin !== null) {
          rc.firstFin ??= r.fin;
          if (viewSeats.includes(i)) {
            sfx.finish();
            say(`${seatsRef.current[i]?.name ?? "You"} finished · ${fmt(r.fin)}`, 2800, 4);
          }
          if (mode0 === "online" && !rc.bots[i]) roomRef.current?.send("fin", { i, tm: r.fin });
        }
      });
      if (mode0 !== "online" || roomRef.current?.isHost) {
        const humans = rc.runners.filter((_, i) => seatsRef.current[i]?.kind === "human" && !seatsRef.current[i]?.left);
        const allIn = humans.length > 0 && humans.every((r) => r.fin !== null);
        const everyone = rc.runners.every((r, i) => r.fin !== null || seatsRef.current[i]?.left);
        if (allIn || everyone || (rc.firstFin !== null && t > rc.firstFin + FINISH_WINDOW) || t > MAX_RACE) finishRace(rankNow(rc));
      }
    }

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, raceId, gfxMode]);

  /* ---------------- online ---------------- */
  const meRoom = () => ({ userId: user?.id ?? "", name: myName, avatar: myAvatar });

  const onMessage = useCallback(
    (msg: RoomMsg) => {
      const room = roomRef.current;
      if (!room) return;
      const rc = race.current;
      if (msg.t === "start" && !room.isHost) {
        const list = Array.isArray(msg.seats) ? (msg.seats as Seat[]).slice(0, 8) : [];
        const seed = Number(msg.seed);
        const levelId = Number(msg.levelId) || 0;
        if (!list.length || !Number.isFinite(seed)) return;
        const clean = list.map((s, i) => ({ ...s, color: COLORS[i], name: String(s.name ?? "").slice(0, 40) }));
        beginRace(seed, clean, "online", Math.max(500, Math.min(6000, Number(msg.inMs) || COUNTDOWN_MS)), clean.map((s) => s.clientId === room.clientId), levelId);
        return;
      }
      if (!rc) return;
      const now = performance.now();
      if (msg.t === "p") {
        const i = Number(msg.i);
        const seat = seatsRef.current[i];
        if (!seat || rc.local[i] || seat.clientId !== msg.from || !validPack(msg.s)) return;
        rc.remote.set(i, { s: msg.s, at: now });
      } else if (msg.t === "b") {
        if (!Array.isArray(msg.s)) return;
        const host = seatsRef.current.findIndex((s) => s.clientId === msg.from);
        for (const row of msg.s as unknown[]) {
          if (!Array.isArray(row) || row.length !== 9) continue;
          const i = Number(row[0]);
          const s = row.slice(1);
          const seat = seatsRef.current[i];
          if (!seat || rc.local[i] || !validPack(s) || (seat.kind === "human" && i !== host)) continue;
          rc.remote.set(i, { s, at: now });
        }
      } else if (msg.t === "fin") {
        const i = Number(msg.i);
        const tm = Number(msg.tm);
        const seat = seatsRef.current[i];
        if (!seat || rc.local[i] || seat.clientId !== msg.from || !Number.isFinite(tm)) return;
        rc.runners[i].fin = tm;
        rc.firstFin ??= tm;
      } else if (msg.t === "end" && !room.isHost) {
        if (!Array.isArray(msg.order)) return;
        const res: Result[] = (msg.order as unknown[])
          .filter((x): x is [number, number | null, number] => Array.isArray(x) && x.length === 3)
          .map(([seat, time, prog]) => ({ seat: Number(seat), time: time === null ? null : Number(time), prog: Number(prog) }));
        rc.over = true;
        rc.results = res;
      }
    },
    [beginRace],
  );
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  function hostStartOnline() {
    const room = roomRef.current;
    if (!room?.isHost) return;
    const n = Math.max(2, Number(room.settings.seats) || 2);
    const list: Seat[] = Array.from({ length: n }, (_, i) => {
      const p = room.players[i];
      return p ? { kind: "human", name: p.name, color: COLORS[i], clientId: p.clientId, userId: p.userId, avatar: p.avatar } : { kind: "cpu", name: seneviBotName(i), color: COLORS[i] };
    });
    const seed = (Math.random() * 2 ** 31) | 0;
    const levelId = selectedLevel;
    room.send("start", { seed, levelId, seats: list, inMs: COUNTDOWN_MS });
    beginRace(seed, list, "online", COUNTDOWN_MS, list.map((s) => s.clientId === room.clientId || s.kind === "cpu"), levelId);
  }

  const roomEvents = () => ({
    onStatus: (status: RoomStatus, note?: string) => {
      setRoomStatus(status);
      setRoomNote(note ?? null);
      const room = roomRef.current;
      if (status === "lobby" && room?.isHost && hostMatch.current) {
        lobbyRef.current?.sendGo(hostMatch.current, room.code);
        hostMatch.current = null;
      }
    },
    onPeers: (list: RoomPeer[], settings: Record<string, unknown>) => {
      setPeers(list);
      if (typeof settings.seats === "number") setRoomSeats(settings.seats);
      const room = roomRef.current;
      if (!room) return;
      if (!room.isHost) {
        if (!list.some((p) => p.isHost) && screenRef.current === "game") setHostGone(true);
        return;
      }
      const present = new Set(list.map((p) => p.clientId));
      const cur = seatsRef.current;
      if (screenRef.current === "game" && cur.some((x) => x.kind === "human" && x.clientId && !x.left && !present.has(x.clientId))) {
        const next = cur.map((x) => (x.kind === "human" && x.clientId && !present.has(x.clientId) ? { ...x, left: true, name: `${x.name} (left)` } : x));
        setSeats(next);
        seatsRef.current = next;
      }
      if (autoStart.current && list.length >= (matchedRef.current ? 2 : Number(room.settings.seats || 2))) {
        autoStart.current = false;
        window.setTimeout(() => roomRef.current === room && hostStartOnline(), 400);
      }
    },
    onMessage: (msg: RoomMsg) => onMessageRef.current(msg),
  });

  function openRoom(match?: Matched) {
    roomRef.current?.leave();
    hostMatch.current = match ?? null;
    autoStart.current = Boolean(match);
    setMatched(Boolean(match));
    matchedRef.current = Boolean(match);
    setHostGone(false);
    setPeers([]);
    setRoomStatus(null);
    setRoomNote(null);
    roomRef.current = GameRoom.host(GAME, meRoom(), roomSeats, {}, roomEvents());
    setScreen("room");
  }
  function joinRoom(code: string, wasMatched = false) {
    roomRef.current?.leave();
    setMatched(wasMatched);
    matchedRef.current = wasMatched;
    setHostGone(false);
    setPeers([]);
    setRoomStatus(null);
    setRoomNote(null);
    roomRef.current = GameRoom.join(GAME, code, meRoom(), roomEvents());
    setScreen("room");
  }
  function leaveOnline() {
    roomRef.current?.leave();
    roomRef.current = null;
    race.current = null;
    hostMatch.current = null;
    autoStart.current = false;
    setMode("cpu");
    modeRef.current = "cpu";
    setScreen("menu");
    setMenuTab("online");
  }
  useEffect(() => () => roomRef.current?.leave(), []);

  const lobby = useCarromLobby({
    enabled: GameRoom.configured && Boolean(user) && menuTab === "online",
    channel: "swipeout-lobby",
    userId: user?.id ?? null,
    name: myName,
    avatar: myAvatar,
    available: screen === "menu" && !guestWait,
    onMatched: (m) => {
      if (m.role === "host") {
        setGuestWait(null);
        openRoom(m);
      } else setGuestWait(m.partnerName);
    },
    onGo: (_m, code) => {
      setGuestWait(null);
      joinRoom(code, true);
    },
  });
  lobbyRef.current = lobby;
  useEffect(() => {
    if (lobby.note) setGuestWait(null);
  }, [lobby.note]);

  useMatchChat(mode === "online" || screen === "room" ? (roomRef.current ? `${GAME}:${roomRef.current.code}` : null) : null, {
    id: roomRef.current?.clientId ?? "",
    name: myName,
  });

  /* ================= render ================= */
  const xp = shop.xpOf(GAME);
  const lv = levelForXp(xp);
  const activeLvDef = LEVELS.find((l) => l.id === selectedLevel) ?? null;

  const picker = <T extends string | number>(value: T, set: (v: T) => void, options: T[], label: string, show: (v: T) => string) => (
    <div className="ol-seg" role="radiogroup" aria-label={label}>
      {options.map((n) => (
        <button key={String(n)} type="button" className={value === n ? "active" : ""} onClick={() => set(n)}>
          {show(n)}
        </button>
      ))}
    </div>
  );

  const soundBtn = (
    <button
      type="button"
      className="so-icon-btn"
      aria-label={muted ? "Sound off" : "Sound on"}
      aria-pressed={!muted}
      onClick={() => {
        setMuted(!muted);
        setMutedState(!muted);
      }}
    >
      {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
    </button>
  );

  function toggleFull() {
    const el = stageRef.current?.parentElement;
    if (!fullscreen) {
      setFullscreen(true);
      void el?.requestFullscreen?.().catch(() => {});
      void (window.screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation?.lock?.("landscape")?.catch(() => {});
    } else {
      setFullscreen(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    }
  }

  const courseStrip = (allowLocked = false) => (
    <div className="so-levels" aria-label="Course level">
      <div className="so-levels-head">
        <span>{activeLvDef ? `Level ${activeLvDef.id}: ${activeLvDef.name}` : "Quick Race · Random Course"}</span>
        <small>{activeLvDef ? activeLvDef.subtitle : "Fresh seed & mixed obstacles every race"}</small>
      </div>
      <div className="so-levels-row">
        <button type="button" className={`so-lv-btn${selectedLevel === 0 ? " active" : ""}`} onClick={() => setSelectedLevel(0)}>
          <Sparkles size={13} />
          <span>Quick</span>
        </button>
        {LEVELS.map((l) => {
          const locked = !allowLocked && l.id > unlockedLv;
          return (
            <button
              key={l.id}
              type="button"
              disabled={locked}
              title={locked ? `Finish Level ${l.id - 1} in the top 3 to unlock` : `${l.name}: ${l.subtitle}`}
              className={`so-lv-btn${selectedLevel === l.id ? " active" : ""}${locked ? " is-locked" : ""}`}
              onClick={() => setSelectedLevel(l.id)}
            >
              <i className="so-lv-dot" style={{ background: THEME_BADGE[l.theme] }} />
              {locked ? <Lock size={11} /> : <span>{l.id}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (screen === "room" && roomRef.current) {
    const room = roomRef.current;
    return (
      <div className="game-surface so-surface">
        <RoomWaiting
          status={roomStatus}
          note={roomNote}
          code={room.code}
          peers={peers}
          myId={room.clientId}
          isHost={room.isHost}
          matched={matched}
          seats={roomSeats}
          title={`Swipeout · up to ${roomSeats} runners`}
          blurb={`Empty lanes are run by ${SENEVI_NAME} when the race starts.`}
          hostSettings={
            <>
              {picker(
                roomSeats,
                (n) => {
                  setRoomSeats(n);
                  room.setMeta({ seats: n });
                },
                [2, 3, 4, 5, 6, 7, 8],
                "Runners",
                (n) => String(n),
              )}
              {courseStrip(true)}
            </>
          }
          canStart={peers.length >= 1}
          startLabel={peers.length < roomSeats ? `Start · ${roomSeats - peers.length} ${SENEVI_NAME}` : "Start race"}
          onStart={hostStartOnline}
          onLeave={leaveOnline}
        />
      </div>
    );
  }

  if (screen === "menu") {
    return (
      <div className="game-surface so-surface">
        <PlayFlow
          id={GAME}
          preview={<SwipeoutPreview level={activeLvDef} />}
          corner={
            user ? (
              <div className="so-xp" title={`${xp} XP`}>
                <span>Swipeout level {lv}</span>
                <i style={{ width: `${lv >= 30 ? 100 : ((xp - xpForLevel(lv)) / (xpForLevel(lv + 1) - xpForLevel(lv))) * 100}%` }} />
              </div>
            ) : null
          }
          homeExtra={() => courseStrip(false)}
          modes={[
            {
              key: "cpu",
              chips: <ChipLine kind="free" note="Free · XP & level unlocks" />,
              label: `vs ${SENEVI_NAME}`,
              icon: <SeneviIcon size={17} />,
              start: () => startLocal("cpu"),
              settings: (
                <div className="ol-card">
                  <p className="ol-sub">Finish Top 3 in any Level to unlock the next stage. Fall in the pool and you respawn at your last checkpoint.</p>
                  <p className="ol-sub">{SENEVI_NAME} runners</p>
                  {picker(cpuBots, setCpuBots, [1, 3, 5, 7], `${SENEVI_NAME} runners`, (n) => String(n))}
                  <p className="ol-sub">How good</p>
                  {picker<Skill>(skill, setSkill, ["easy", "normal", "hard"], "Difficulty", (s) => s[0].toUpperCase() + s.slice(1))}
                  <p className="ol-sub">Graphics quality</p>
                  {picker<GfxMode>(gfxMode, setGfx, ["auto", "high", "lite"], "Graphics quality", (g) => (g === "lite" ? "Smooth (Lite)" : g[0].toUpperCase() + g.slice(1)))}
                  {touchUi ? (
                    <>
                      <p className="ol-sub">Mobile controls</p>
                      {picker<CtrlMode>(ctrlMode, setCtrl, ["joystick", "swipe"], "Mobile controls", (c) => (c === "joystick" ? "Joystick + Buttons" : "Swipe & Tap"))}
                    </>
                  ) : null}
                </div>
              ),
            },
            {
              key: "pass",
              chips: <ChipLine kind="free" note="Free · two players, split screen" />,
              label: "Same device",
              icon: <Users size={15} />,
              start: () => startLocal("pass"),
              settings: (
                <div className="ol-card">
                  <p className="ol-sub">Two players, one screen each. Keyboard: A/D + W/S and ←/→ + ↑/↓. Touch: each player uses their half.</p>
                  <p className="ol-sub">{SENEVI_NAME} runners</p>
                  {picker(passBots, setPassBots, [0, 2, 4], `${SENEVI_NAME} runners`, (n) => String(n))}
                  <p className="ol-sub">Graphics quality</p>
                  {picker<GfxMode>(gfxMode, setGfx, ["auto", "high", "lite"], "Graphics quality", (g) => (g === "lite" ? "Smooth (Lite)" : g[0].toUpperCase() + g.slice(1)))}
                </div>
              ),
            },
            {
              key: "online",
              chips: <ChipLine kind="free" note="Free · 2–8 runners · XP for every race" />,
              label: "Online",
              icon: <Globe size={15} />,
              panel: !GameRoom.configured ? (
                <div className="ol-card">
                  <p className="ol-sub">Online play isn't available right now.</p>
                </div>
              ) : !user ? (
                <SignInToPlay what="race online" />
              ) : (
                <OnlineMenu
                  lobby={lobby}
                  guestWait={guestWait}
                  inviteLabel="a Swipeout race"
                  findLabel="Find a race"
                  matchSettings={
                    <>
                      <p className="ol-sub">Runners · {SENEVI_NAME} fills the empty lanes</p>
                      {picker(roomSeats, setRoomSeats, [2, 4, 6, 8], "Runners", (n) => String(n))}
                    </>
                  }
                  onCreate={() => openRoom()}
                  onJoin={(code) => joinRoom(code)}
                  fallback={{ label: `Race ${SENEVI_NAME} instead`, run: () => startLocal("cpu") }}
                />
              ),
            },
          ]}
        />
      </div>
    );
  }

  /* ----- the race ----- */
  const h = hud;
  const n = seats.length;
  const counting = h ? h.t < 0 : true;
  const results = h?.results ?? null;
  const myPlace = results ? results.findIndex((r) => r.seat === me) : -1;
  const curCourse = race.current?.course;

  return (
    <div className="game-surface so-surface so-racing">
      <div
        className={`so-stage${fullscreen ? " is-full" : ""}${touchUi && ctrlMode === "joystick" ? " has-pad" : ""}`}
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <canvas ref={canvasRef} className="so-canvas" />
        {mySeats.length >= 2 ? <div className="so-split" aria-hidden="true" /> : null}

        <div className="so-hud">
          <div className="so-chip">{h ? fmt(Math.max(0, h.t)) : "0:00.0"}</div>
          {mode !== "pass" ? (
            <div className="so-chip">
              {h ? ordinal(h.place + 1) : "–"} <small>/ {n}</small>
            </div>
          ) : null}
          <div className="so-chip">
            CP {h?.cp ?? 0}
            <small>/{curCourse ? curCourse.checkpoints.length - 1 : 4}</small>
          </div>
          {curCourse ? <div className="so-chip so-chip-lv">{curCourse.title}</div> : null}
          {touchUi ? (
            <button
              type="button"
              className="so-icon-btn so-ctrl-btn"
              title={ctrlMode === "joystick" ? "Switch to Swipe & Tap" : "Switch to Virtual Joystick"}
              aria-label="Toggle mobile control style"
              onClick={() => setCtrl(ctrlMode === "joystick" ? "swipe" : "joystick")}
            >
              {ctrlMode === "joystick" ? <Gamepad2 size={17} /> : <Hand size={17} />}
            </button>
          ) : null}
          {soundBtn}
          <button type="button" className="so-icon-btn so-full-btn" aria-label={fullscreen ? "Exit full screen" : "Full screen"} onClick={toggleFull}>
            {fullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
          </button>
        </div>

        {touchUi && ctrlMode === "joystick" && !results
          ? (mySeats.length >= 2 ? [0, 1] : [0]).map((p) => <TouchPad key={p} pad={p} split={mySeats.length >= 2} pads={pads} />)
          : null}

        <div className="so-progress" aria-hidden="true">
          <i className="so-progress-line" />
          {curCourse?.checkpoints.slice(1).map((z, k) => (
            <b key={k} className="so-progress-cp" style={{ left: `${(z / curCourse.finishZ) * 100}%` }} />
          ))}
          {h?.dots.map((d) => (
            <span key={d.seat} className={`so-dot${d.me ? " is-me" : ""}`} style={{ left: `${d.p * 100}%`, background: d.color }} />
          ))}
        </div>

        {counting && h ? <div className="so-count">{Math.min(3, Math.ceil(-h.t))}</div> : null}
        {h && h.t >= 0 && h.t < 0.8 ? <div className="so-count so-go">GO!</div> : null}
        {h?.toast && !results ? <div className="so-toast">{h.toast}</div> : null}
        {h && h.t > -3 && h.t < 6 && !results ? (
          <p className="so-help">
            {touchUi
              ? ctrlMode === "joystick"
                ? "Thumbstick to steer · Tap Jump or Duck · Switch to Swipe anytime at top"
                : "Drag to steer · Tap or swipe up to jump · Swipe down to duck"
              : "←/→ or A/D steer · ↑/W/Space jump · ↓/S duck (edge-grip)"}
          </p>
        ) : null}
        {hostGone && !results ? <div className="so-toast">The host left, so this race can't finish.</div> : null}

        {results ? (
          <div className="so-results" role="dialog" aria-label="Results">
            <h3>{mode === "pass" ? `${seats[results[0].seat]?.name} wins!` : myPlace === 0 ? "You win!" : myPlace > 0 ? `You came ${ordinal(myPlace + 1)}` : "Race over"}</h3>
            <ol>
              {results.map((r, k) => (
                <li key={r.seat} className={mySeats.includes(r.seat) ? "is-me" : ""}>
                  <span className="so-res-dot" style={{ background: seats[r.seat]?.color }} />
                  <span className="so-res-name">
                    {seats[r.seat]?.kind === "cpu" ? <SeneviIcon size={13} /> : null} {seats[r.seat]?.name}
                  </span>
                  <span className="so-res-time">{r.time !== null ? fmt(r.time) : `${Math.round(r.prog * 100)}%`}</span>
                  <b>{k + 1}</b>
                </li>
              ))}
            </ol>
            {xpGain ? <p className="so-xp-gain">+{xpGain} XP</p> : null}
            {unlockedNext ? <p className="so-unlock-note">Level {unlockedNext} unlocked!</p> : null}
            <div className="so-actions">
              {online ? (
                <>
                  {isAuthority && !hostGone ? (
                    <button type="button" className="so-btn so-btn-main" onClick={hostStartOnline}>
                      <RotateCcw size={15} /> Race again
                    </button>
                  ) : !hostGone ? (
                    <span className="so-wait">Waiting for the host…</span>
                  ) : null}
                  <button type="button" className="so-btn" onClick={leaveOnline}>
                    Leave
                  </button>
                </>
              ) : (
                <>
                  {mode === "cpu" && curCourse && curCourse.level > 0 && curCourse.level < LEVELS.length && curCourse.level < unlockedLv ? (
                    <button
                      type="button"
                      className="so-btn so-btn-main"
                      onClick={() => {
                        const next = curCourse.level + 1;
                        setSelectedLevel(next);
                        startLocal(mode, next);
                      }}
                    >
                      Next level <ChevronRight size={15} />
                    </button>
                  ) : null}
                  <button type="button" className={`so-btn${unlockedNext ? "" : " so-btn-main"}`} onClick={() => startLocal(mode)}>
                    <RotateCcw size={15} /> Race again
                  </button>
                  <button type="button" className="so-btn" onClick={() => setScreen("menu")}>
                    Menu
                  </button>
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>
      {!results ? (
        <div className="so-bar">
          {online ? (
            <button type="button" className="so-btn" onClick={leaveOnline}>
              Leave race
            </button>
          ) : (
            <>
              <button type="button" className="so-btn" onClick={() => startLocal(mode)}>
                <RotateCcw size={15} /> Restart
              </button>
              <button type="button" className="so-btn" onClick={() => setScreen("menu")}>
                Menu
              </button>
            </>
          )}
          <span className="so-legend">
            {seats.map((s, i) => (
              <span key={i} className="so-legend-item">
                <i style={{ background: s.color }} />
                {s.name}
              </span>
            ))}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** Floating/thumb-friendly Virtual Joystick on the left, big Jump & Duck buttons on the right. */
function TouchPad({ pad, split, pads }: { pad: number; split: boolean; pads: React.MutableRefObject<Pad[]> }) {
  const [joy, setJoy] = useState<{ active: boolean; ox: number; oy: number; dx: number; dy: number }>({
    active: false,
    ox: 0,
    oy: 0,
    dx: 0,
    dy: 0,
  });
  const [duckHeld, setDuckHeld] = useState(false);
  const [jumpHeld, setJumpHeld] = useState(false);
  const joyPid = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number; localX: number; localY: number }>({ x: 0, y: 0, localX: 0, localY: 0 });
  const MAX_R = 42;

  const vibrate = (ms = 10) => {
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* not supported */
    }
  };

  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (joyPid.current !== null) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    joyPid.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    const localX = Math.max(46, Math.min(rect.width - 46, e.clientX - rect.left));
    const localY = Math.max(46, Math.min(rect.height - 46, e.clientY - rect.top));
    joyOrigin.current = { x: e.clientX, y: e.clientY, localX, localY };
    setJoy({ active: true, ox: localX, oy: localY, dx: 0, dy: 0 });
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPid.current) return;
    e.stopPropagation();
    let dx = e.clientX - joyOrigin.current.x;
    let dy = e.clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_R) {
      dx = (dx / dist) * MAX_R;
      dy = (dy / dist) * MAX_R;
    }
    // deadzone of 4px for crisp straight running
    const normX = Math.abs(dx) < 4 ? 0 : dx / MAX_R;
    pads.current[pad].steer = Math.max(-1, Math.min(1, normX));
    setJoy((prev) => ({ ...prev, dx, dy }));
  };

  const onJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPid.current) return;
    e.stopPropagation();
    joyPid.current = null;
    pads.current[pad].steer = 0;
    setJoy({ active: false, ox: 0, oy: 0, dx: 0, dy: 0 });
  };

  const hold = (on: (v: boolean) => void, setVis: (v: boolean) => void, vib = false) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      if (vib) vibrate(12);
      setVis(true);
      on(true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      setVis(false);
      on(false);
    },
    onPointerCancel: () => {
      setVis(false);
      on(false);
    },
    onLostPointerCapture: () => {
      setVis(false);
      on(false);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const p = pads.current[pad];
  return (
    <div className={`so-pad${split ? ` so-pad-${pad}` : ""}`} aria-label={split ? `Player ${pad + 1} controls` : "Controls"}>
      <div
        className={`so-joy-zone${joy.active ? " is-active" : ""}`}
        onPointerDown={onJoyDown}
        onPointerMove={onJoyMove}
        onPointerUp={onJoyUp}
        onPointerCancel={onJoyUp}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Steering joystick"
      >
        <div
          className="so-joy-base"
          style={joy.active ? { left: `${joy.ox}px`, top: `${joy.oy}px`, transform: "translate(-50%, -50%)" } : undefined}
        >
          <span className="so-joy-arrows" aria-hidden="true">
            ‹ ›
          </span>
          <i className="so-joy-knob" style={{ transform: `translate(${joy.dx}px, ${joy.dy * 0.4}px)` }} />
        </div>
      </div>
      <div className="so-pad-act">
        <button
          type="button"
          className={`so-pb so-pb-duck${duckHeld ? " is-held" : ""}`}
          aria-label="Duck (hold)"
          {...hold((v) => (p.crouch = v), setDuckHeld)}
        >
          <ChevronsDown size={24} />
          <span>Duck</span>
        </button>
        <button
          type="button"
          className={`so-pb so-pb-jump${jumpHeld ? " is-held" : ""}`}
          aria-label="Jump"
          {...hold((v) => v && (p.jump = true), setJumpHeld, true)}
        >
          <ChevronsUp size={32} />
          <span>Jump</span>
        </button>
      </div>
    </div>
  );
}

/** the menu's picture: a stylised Wipeout course (no 3D in the menu, to keep it light) */
function SwipeoutPreview({ level }: { level: (typeof LEVELS)[number] | null }) {
  const theme = level?.theme ?? "sky";
  return (
    <div className={`pf-preview so-preview theme-${theme}`} inert>
      <div className="so-pv-sky" />
      <div className="so-pv-pool" />
      <div className="so-pv-track">
        <i className="so-pv-bar" />
        <i className="so-pv-hammer" />
        <i className="so-pv-bumper so-pv-b1" />
        <i className="so-pv-bumper so-pv-b2" />
        <i className="so-pv-gate" />
      </div>
      {COLORS.slice(0, 5).map((c, i) => (
        <span key={c} className="so-pv-runner" style={{ background: c, left: `${30 + i * 9}%`, bottom: `${16 + (i % 2) * 5}%`, animationDelay: `${i * -0.13}s` }} />
      ))}
      <span className="so-pv-word">Swipeout</span>
      <span className="so-pv-badge">{level ? `Lv.${level.id} · ${level.name}` : "Quick Race"}</span>
    </div>
  );
}
