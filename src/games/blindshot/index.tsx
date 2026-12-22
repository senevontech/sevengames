/* Blindshot: a duel across a yard. One player hides behind one of five covers, the other guesses
   where and shoots through it, then they swap. A headshot ends it, limbs only hurt.
   vs Senevi, two on one device (passing it over), or online (find a match, or a friend's room).

   The rules are in config.ts and duel.ts, the 3D in scene.ts. This file runs the turns: `stage` says
   what the screen is for, and one animation loop moves the aim, the clock and the view without
   re-rendering React. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Crosshair, Ear, Globe, Lock, Maximize2, Minimize2, RotateCcw, Users, Volume2, VolumeX } from "lucide-react";
import type { GameProps } from "../index";
import {
  AIM_SECS, ARENAS, COVERS, DEFAULT_WEAPON, HIDE_SECS, LIMIT, LINE, WEAPONS, XP, clampAim, coverHeight, noiseFor, placeOf, poseName, poseOf, roundAim, weaponOf, winPoints,
  type Aim, type ArenaId, type Hide, type Weapon, type WeaponId, type Zone,
} from "./config";
import { Duel, other, type Side } from "./duel";
import { Bot, type Skill } from "./bot";
import { View } from "./scene";
import { loadArena, loadPerson, loadWeapon, type PersonId } from "./art";
import { honest, newSalt, seal, type Opened } from "./seal";
import { weaponPicture } from "./pictures";
import poster from "./art/poster.webp";
import * as sound from "./sound";
import PlayFlow from "../PlayFlow";
import ChipLine from "../../components/ChipLine";
import { GameShopButton, useGameShop } from "../gameShop";
import { isPhone, useImmersive } from "../useImmersive";
import { useAuthContext } from "../../context/AuthContext";
import { useAvatar } from "../../lib/avatar";
import { useShop } from "../../lib/shop";
import { capDpr, isLite } from "../../lib/perf";
import { GameRoom, type RoomMsg, type RoomPeer, type RoomStatus } from "../../lib/gameRoom";
import { useCarromLobby, type LobbyApi, type Matched } from "../carrom/matchmaking";
import { OnlineMenu, RoomWaiting, SignInToPlay } from "../../components/OnlineLobby";
import { useMatchChat } from "../../components/chat/MatchChat";
import { SENEVI_NAME, SeneviIcon, senevi, useSeneviProfiles } from "../../senevi/Senevi";
import "./blindshot.css";

const GAME = "blindshot";
type Mode = "cpu" | "pass" | "online";
type Stage =
  | "load"
  /** same device: hand it over */
  | "veil"
  | "hide"
  /** the other player is choosing */
  | "wait"
  | "aim"
  | "watch"
  | "reveal"
  | "over";
type End = { won: boolean; title: string; note: string; points: number; xp: number };
const PEOPLE: [PersonId, PersonId] = ["rook", "vance"];
const BOT_WEAPON: Record<Skill, WeaponId> = { easy: "bsw:spear", normal: "bsw:bow", hard: "bsw:pistol" };
const ZONE: Record<Zone, string> = { head: "Headshot", body: "Body hit", arm: "Arm hit", leg: "Leg hit" };
/** seconds without a word from the other player before the match is given up */
const SILENCE = 30;
const PREF = "senevon:blindshot";
type Pref = { arena: ArenaId; skill: Skill };
const readPref = (): Pref => {
  try {
    const p = JSON.parse(localStorage.getItem(PREF) ?? "{}") as Partial<Pref>;
    return { arena: p.arena && p.arena in ARENAS ? p.arena : "yard", skill: p.skill && p.skill in BOT_WEAPON ? p.skill : "normal" };
  } catch {
    return { arena: "yard", skill: "normal" };
  }
};
const write = (el: HTMLElement | null, s: string) => {
  if (el?.firstChild && el.firstChild.nodeValue !== s) el.firstChild.nodeValue = s;
};

/** one match, as it runs */
type Match = {
  id: number;
  mode: Mode;
  duel: Duel;
  names: [string, string];
  /** whose eyes the screen is */
  eyes: Side;
  arena: ArenaId;
  bot: Bot | null;
  hide: Hide;
  aim: Aim;
  /** steadiness: 0 settled, 1 just moved */
  wobble: number;
  scoped: boolean;
  /** a shot is on its way, or the weapon isn't ready */
  busy: boolean;
  /** shots that have left the weapon this turn */
  spent: number;
  /** when the turn's time is up (performance.now) */
  until: number;
  /** what the other side's shooter is aiming at, for show */
  foeAim: Aim;
  foeGoal: Aim;
  // online
  salt: string;
  hash: string;
  opened: Opened | null;
  pending: { i: number; aim: Aim; landed: boolean; zone: Zone | null | undefined } | null;
  heard: number;
  outbox: { t: string; p: Record<string, unknown>; at: number } | null;
  lastOpen: Record<string, unknown> | null;
  /** host: the start message, repeated until the guest is heard from */
  hello: { p: Record<string, unknown>; at: number } | null;
  /** which start this match came from */
  key: string;
  early: RoomMsg[];
  ended: boolean;
};

export default function BlindshotGame({ onFinish }: GameProps) {
  useSeneviProfiles();
  const { user } = useAuthContext();
  const { choice: myAvatar } = useAvatar(user);
  const shop = useShop();
  const store = useGameShop();
  const meta = user?.user_metadata ?? {};
  const myName = ((meta.full_name as string | undefined) || (meta.name as string | undefined) || user?.email?.split("@")[0] || "You").slice(0, 40);
  const equipped = weaponOf(shop.equippedIn("bs_weapon"));
  const myWeapon: WeaponId = equipped === DEFAULT_WEAPON || shop.owns(equipped) ? equipped : DEFAULT_WEAPON;

  const root = useRef<HTMLDivElement>(null);
  const full = useImmersive(root, "landscape");
  const [screen, setScreen] = useState<"menu" | "room" | "game">("menu");
  const [pref, setPref] = useState(readPref);
  const [stage, setStageState] = useState<Stage>("load");
  const [, redraw] = useState(0);
  const [veil, setVeil] = useState<{ title: string; text: string; go: () => void } | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "good" | "bad" | "plain"; id: number } | null>(null);
  const [end, setEnd] = useState<End | null>(null);
  const [failed, setFailed] = useState(false);
  const [mute, setMute] = useState(sound.isMuted);
  const [touch] = useState(() => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);

  const M = useRef<Match | null>(null);
  const view = useRef<View | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage>("load");
  const timers = useRef<number[]>([]);
  const hud = { clock: useRef<HTMLElement>(null), ring: useRef<SVGCircleElement>(null), noise: useRef<HTMLSpanElement>(null) };
  const keys = useRef(new Set<string>());

  const keepPref = (p: Partial<Pref>) => {
    const n = { ...pref, ...p };
    setPref(n);
    try {
      localStorage.setItem(PREF, JSON.stringify(n));
    } catch {
      /* private mode */
    }
  };
  const setStage = (s: Stage) => {
    stageRef.current = s;
    setStageState(s);
  };
  const draw = () => redraw((n) => n + 1);
  const say = (text: string, tone: "good" | "bad" | "plain" = "plain") => setToast({ text, tone, id: Date.now() });
  /** do something later, unless the match has changed by then */
  const later = (ms: number, fn: () => void) => {
    const id = M.current?.id;
    timers.current.push(window.setTimeout(() => M.current?.id === id && fn(), ms));
  };
  const stopTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  /* ---------------- online plumbing ---------------- */
  const room = useRef<GameRoom | null>(null);
  const [roomStatus, setRoomStatus] = useState<RoomStatus | null>(null);
  const [roomNote, setRoomNote] = useState<string | null>(null);
  const [peers, setPeers] = useState<RoomPeer[]>([]);
  const [matched, setMatched] = useState(false);
  const [guestWait, setGuestWait] = useState<string | null>(null);
  const hostMatch = useRef<Matched | null>(null);
  const autoStart = useRef(false);
  const lobbyRef = useRef<LobbyApi | null>(null);
  /** send, and keep sending until the other side answers */
  const tell = (t: string, p: Record<string, unknown>, keep = true) => {
    const m = M.current;
    room.current?.send(t, p);
    if (m) m.outbox = keep ? { t, p, at: performance.now() } : null;
  };

  /* ---------------- the turns ---------------- */
  /** which figure on screen is this player */
  const role = (s: Side) => (M.current!.eyes === s ? "me" : "foe") as "me" | "foe";
  const look = (s: Side) => {
    const m = M.current!;
    if (m.eyes !== s) {
      m.eyes = s;
      view.current?.swap();
    }
  };

  const beginTurn = () => {
    const m = M.current!;
    const d = m.duel;
    m.hide = { cover: 2, off: 0, low: false };
    m.opened = null;
    m.pending = null;
    m.busy = false;
    m.spent = 0;
    m.scoped = false;
    if (m.mode === "pass") {
      const h = m.names[d.hider];
      setStage("veil");
      view.current?.look({ kind: "menu" }, 0);
      view.current?.show("me", false);
      view.current?.show("foe", false);
      setVeil({ title: `${h}, hide`, text: `${m.names[d.shooter]}, look away. ${h} picks a hiding place.`, go: toHide });
    } else if (d.hider === m.eyes) toHide();
    else {
      setStage("wait");
      view.current?.show("foe", false);
      view.current?.idle("me");
      view.current?.look({ kind: "aim", aim: { yaw: 0, pitch: 0 }, fov: 42 }, 0.9);
      view.current?.show("me", false);
      if (m.mode === "cpu") {
        senevi({ type: "think", ms: 1200 });
        later(1300, () => {
          const h = m.bot!.hide();
          d.hidden(noiseFor(h.cover, Math.random()), h);
          toAim();
        });
      } else {
        m.heard = performance.now();
        const q = m.early.splice(0);
        q.forEach((x) => onMessageRef.current(x));
      }
    }
    draw();
  };

  const toHide = () => {
    const m = M.current!;
    setVeil(null);
    look(m.duel.hider);
    const v = view.current!;
    v.show("foe", false);
    // start from where they last hid, or the middle
    v.hide("me", m.hide);
    v.look({ kind: "hide", x: -placeOf(m.hide).x }, m.mode === "pass" ? 0 : 0.9);
    m.until = performance.now() + HIDE_SECS * 1000;
    setStage("hide");
    draw();
  };

  const moveTo = (h: Partial<Hide>) => {
    const m = M.current;
    if (!m || stageRef.current !== "hide") return;
    const n = { ...m.hide, ...h };
    if (n.cover === m.hide.cover && n.low === m.hide.low && Math.abs(n.off - m.hide.off) < 0.005) return;
    if (n.cover !== m.hide.cover || n.low !== m.hide.low) sound.step();
    m.hide = n;
    view.current?.hide("me", n, true);
    view.current?.steer({ kind: "hide", x: -placeOf(n).x });
    draw();
  };

  const ready = () => {
    const m = M.current;
    if (!m || stageRef.current !== "hide") return;
    const d = m.duel;
    sound.click();
    m.hide = { ...m.hide, off: Math.round(m.hide.off * 1000) / 1000 };
    const noise = noiseFor(m.hide.cover, Math.random());
    d.hidden(noise, m.hide);
    if (m.mode === "pass") {
      setStage("veil");
      const s = m.names[d.shooter];
      setVeil({ title: `${s}, your shot`, text: `Pass the device to ${s}.`, go: toAim });
      return;
    }
    toWatch();
    if (m.mode === "online") {
      const turn = d.turn;
      m.salt = newSalt();
      m.heard = performance.now();
      void seal({ hide: m.hide, salt: m.salt }, turn, noise).then((h) => {
        if (M.current === m && m.duel.turn === turn) tell("hid", { n: turn, h, noise });
      });
    } else later(1500, botShot);
  };

  const toAim = () => {
    const m = M.current!;
    const d = m.duel;
    setVeil(null);
    look(d.shooter);
    const v = view.current!;
    m.aim = { yaw: 0, pitch: -0.05 };
    m.wobble = 1;
    m.until = performance.now() + (AIM_SECS + 1) * 1000;
    v.show("foe", false);
    v.arm("me", d.weapon);
    v.look({ kind: "aim", aim: m.aim, fov: d.weapon.fov }, m.mode === "pass" ? 0 : 0.6);
    setStage("aim");
    later(500, () => {
      if (stageRef.current !== "aim") return;
      view.current?.rustle(d.noise);
      sound.rustle();
    });
    draw();
  };

  const toWatch = () => {
    const m = M.current!;
    const v = view.current!;
    v.hide("me", m.hide);
    v.arm("foe", m.duel.weapon);
    m.foeAim = m.foeGoal = { yaw: 0, pitch: -0.05 };
    m.until = performance.now() + (AIM_SECS + 1) * 1000;
    v.look({ kind: "watch" }, 0.9);
    setStage("watch");
    draw();
  };

  /** Senevi takes aim, then shoots */
  const botShot = () => {
    const m = M.current!;
    const d = m.duel;
    if (d.phase !== "aim" || d.turnDone) return;
    const a = roundAim(m.bot!.shoot(d.noise));
    m.foeGoal = a;
    later(1300 + Math.random() * 900, () => {
      const zone = d.zoneFor(a);
      m.foeAim = a;
      m.bot!.sawResult(zone);
      sound.shot(d.weapon.key, true);
      view.current!.fire("foe", a, d.weapon, () => settle(a, zone));
    });
  };

  const shoot = () => {
    const m = M.current;
    if (!m || stageRef.current !== "aim" || m.busy || m.duel.turnDone) return;
    const d = m.duel;
    const w = d.weapon;
    const a = roundAim(clampAim(swayed(m, w)));
    m.busy = true;
    m.spent++;
    sound.shot(w.key);
    if (m.bot) {
      // Senevi remembers which cover you went for
      const x = Math.tan(a.yaw) * (5 + LINE);
      m.bot.sawShot(COVERS.reduce((best, c, i) => (Math.abs(-c.u - x) < Math.abs(-COVERS[best].u - x) ? i : best), 0));
    }
    if (m.mode === "online") {
      const p = { i: d.shots.length, aim: a, landed: false, zone: undefined as Zone | null | undefined };
      m.pending = p;
      tell("shot", { n: d.turn, i: p.i, y: a.yaw, p: a.pitch });
      view.current!.fire("me", a, w, () => {
        p.landed = true;
        if (p.zone !== undefined) settle(a, p.zone);
      });
    } else {
      const zone = d.zoneFor(a);
      view.current!.fire("me", a, w, () => settle(a, zone));
    }
    draw();
  };

  /** a shot has landed and its result is known */
  const settle = (a: Aim, zone: Zone | null) => {
    const m = M.current;
    if (!m || m.ended) return;
    const d = m.duel;
    const w = d.weapon;
    m.pending = null;
    const mine = m.mode === "pass" || d.shooter === m.eyes;
    sound.struck(w.key, !mine);
    const s = d.fired(a, zone);
    if (zone) {
      sound.wound(zone);
      say(`${ZONE[zone]} −${s.damage}`, mine ? "good" : "bad");
      view.current?.hurt(role(d.hider));
      if (m.mode === "cpu") senevi({ type: mine ? "playerGood" : "cpuGood" });
      if (!mine) navigator.vibrate?.(zone === "head" ? 180 : 70);
    } else say(mine ? "Nobody there" : "Missed you", "plain");
    draw();
    if (d.turnDone) later(650, endTurn);
    else
      later(w.reload * 1000, () => {
        view.current?.reload(role(d.shooter), w);
        m.busy = false;
        draw();
        if (m.mode === "cpu" && d.shooter !== m.eyes) botShot();
      });
  };

  /** all shots used, someone is down, or the time ran out */
  const endTurn = () => {
    const m = M.current!;
    const d = m.duel;
    if (stageRef.current === "reveal" || m.ended) return;
    if (m.mode === "online") {
      if (d.shooter === m.eyes) {
        if (!m.opened) {
          // ask to see where they were; opened by "open"
          m.busy = true;
          if (m.outbox?.t !== "end") tell("end", { n: d.turn });
          return;
        }
      } else if (!m.lastOpen || m.lastOpen.n !== d.turn) return;
    }
    reveal();
  };

  const reveal = () => {
    const m = M.current!;
    const d = m.duel;
    const v = view.current!;
    const h = d.hide!;
    const who = role(d.hider);
    m.outbox = null;
    setStage("reveal");
    if (who === "foe") {
      v.show("me", false);
      v.hide("foe", h);
    } else v.show("foe", d.winner === null);
    v.look({ kind: "reveal", who }, 1.1);
    if (m.bot && d.hider === m.eyes) m.bot.sawHide(h);
    const down = d.winner !== null;
    if (down) later(1150, () => v.fall(who));
    later(down ? 3000 : 2500, () => {
      d.next();
      if (d.phase === "over") finish(d.winner!, "");
      else beginTurn();
    });
    draw();
  };

  const finish = (winner: Side, note: string) => {
    const m = M.current!;
    if (m.ended) return;
    m.ended = true;
    m.outbox = null;
    const d = m.duel;
    const mySide = m.mode === "pass" ? winner : m.eyes;
    const won = winner === mySide;
    const heads = d.heads[winner];
    const points = won && m.mode !== "pass" ? winPoints(d.hp[winner], Math.ceil((d.turn + 1) / 2), heads) : 0;
    let xp = 0;
    if (m.mode === "cpu") {
      xp = won ? XP.cpu[pref.skill] : XP.cpuLoss;
      senevi({ type: "over", result: won ? "player" : "cpu" });
    } else if (m.mode === "online") xp = won ? XP.online : XP.onlineLoss;
    if (!shop.signedIn) xp = 0;
    if (xp) void shop.awardXp(GAME, xp);
    if (points) onFinish(points);
    if (won) sound.won();
    else sound.lost();
    setEnd({ won, title: m.mode === "pass" ? `${m.names[winner]} wins` : won ? "You win" : "You're down", note: note || `${m.names[winner]} had ${d.hp[winner]} health left`, points, xp });
    setStage("over");
  };
  // the loop and the network call the newest versions of these
  const act = useRef({ shoot, ready, endTurn, finish, moveTo, settle, tell });
  act.current = { shoot, ready, endTurn, finish, moveTo, settle, tell };

  /* ---------------- starting ---------------- */
  const starting = useRef(0);
  const begin = useCallback(
    (o: { mode: Mode; names: [string, string]; weapons: [WeaponId, WeaponId]; first: Side; eyes: Side; arena: ArenaId; bot?: Skill; key?: string }) => {
      const id = ++starting.current;
      stopTimers();
      setFailed(false);
      setEnd(null);
      setVeil(null);
      setToast(null);
      setStage("load");
      setScreen("game");
      const lite = isLite();
      const kinds = [...new Set(o.weapons.map((w) => WEAPONS[w].key))];
      const m: Match = {
        id, mode: o.mode, duel: new Duel(o.first, o.weapons), names: o.names, eyes: o.eyes, arena: o.arena, bot: o.bot ? new Bot(o.bot) : null,
        hide: { cover: 2, off: 0, low: false }, aim: { yaw: 0, pitch: 0 }, wobble: 1, scoped: false, busy: false, spent: 0, until: Infinity, foeAim: { yaw: 0, pitch: 0 }, foeGoal: { yaw: 0, pitch: 0 },
        salt: "", hash: "", opened: null, pending: null, heard: performance.now(), outbox: null, lastOpen: null, hello: null, key: o.key ?? "", early: [], ended: false,
      };
      M.current = m;
      void Promise.all([
        loadArena(o.arena, lite),
        loadPerson(PEOPLE[0]),
        loadPerson(PEOPLE[1]),
        Promise.all([...kinds, ...(kinds.includes("bow") ? (["arrow"] as const) : [])].map(async (k) => [k, await loadWeapon(k)] as const)),
        // the view itself is made once its canvas is on the page
        new Promise<void>((r) => {
          const wait = () => (view.current || starting.current !== id ? r() : requestAnimationFrame(wait));
          wait();
        }),
      ])
        .then(([arena, p0, p1, arms]) => {
          const v = view.current;
          if (starting.current !== id || !v) return;
          v.setArena(arena);
          const cast = [
            { id: PEOPLE[0], art: p0 },
            { id: PEOPLE[1], art: p1 },
          ];
          v.setPeople(cast[o.eyes], cast[other(o.eyes)]);
          v.setWeapons(new Map(arms));
          v.look({ kind: "menu" });
          m.heard = performance.now();
          if (o.mode === "cpu") senevi({ type: "start" });
          beginRef.current();
        })
        .catch((e: unknown) => {
          if (import.meta.env.DEV) console.error(e);
          if (starting.current === id) setFailed(true);
        });
    },
    [],
  );
  const beginRef = useRef(beginTurn);
  beginRef.current = beginTurn;
  const lastFirst = useRef<Side>(1);

  const startLocal = (mode: "cpu" | "pass") => {
    sound.unlock();
    if (isPhone()) full.enter();
    room.current?.leave();
    room.current = null;
    // take turns at shooting first
    lastFirst.current = other(lastFirst.current);
    begin({
      mode, arena: pref.arena, first: lastFirst.current, eyes: 0,
      names: mode === "cpu" ? [myName, SENEVI_NAME] : ["Player 1", "Player 2"],
      weapons: [myWeapon, mode === "cpu" ? BOT_WEAPON[pref.skill] : myWeapon],
      bot: mode === "cpu" ? pref.skill : undefined,
    });
  };

  const leave = useCallback(() => {
    starting.current++;
    stopTimers();
    M.current = null;
    room.current?.leave();
    room.current = null;
    hostMatch.current = null;
    autoStart.current = false;
    setEnd(null);
    setVeil(null);
    full.exit();
    setScreen("menu");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full.exit]);
  useEffect(
    () => () => {
      starting.current++;
      stopTimers();
      room.current?.leave();
    },
    [],
  );
  const { enter } = full;
  useEffect(() => {
    if (screen === "game" && isPhone()) enter();
  }, [screen, enter]);

  /* ---------------- the view and the loop ---------------- */
  useEffect(() => {
    if (screen !== "game") return;
    const c = canvas.current!;
    const lite = isLite();
    let v: View;
    try {
      v = new View(c, lite);
    } catch {
      starting.current++;
      setFailed(true);
      return;
    }
    view.current = v;
    if (import.meta.env.DEV) (window as unknown as { __blindshot: unknown }).__blindshot = { get m() { return M.current; }, view: v, begin, get act() { return act.current; }, room, hostStart: () => hostStartRef.current(), recv: (x: RoomMsg) => onMessageRef.current(x), get stage() { return stageRef.current; } };
    const top = capDpr(lite ? 1 : 2);
    let dpr = top;
    let w = 0;
    let h = 0;
    const fit = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      if (w && h) v.setSize(w, h, dpr);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    fit();
    let raf = 0;
    let last = performance.now();
    let frames = 0;
    let slow = 0;
    let lastAim = 0;
    let ticked = 0;
    let shown = { yaw: 0, pitch: 0 };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const gap = now - last;
      const dt = Math.min(0.05, Math.max(0, gap / 1000));
      last = now;
      if (!w || !h) return;
      const m = M.current;
      const s = stageRef.current;
      if (m?.hello && !m.ended && now - m.hello.at > 3000) {
        m.hello.at = now;
        room.current?.send("start", m.hello.p);
      }
      if (m && s !== "load") {
        const d = m.duel;
        if (s === "aim") {
          const K = keys.current;
          const kx = Number(K.has("ArrowRight") || K.has("KeyD")) - Number(K.has("ArrowLeft") || K.has("KeyA"));
          const ky = Number(K.has("ArrowUp") || K.has("KeyW")) - Number(K.has("ArrowDown") || K.has("KeyS"));
          if (kx || ky) {
            const r = (m.scoped ? 0.1 : 0.35) * dt;
            m.aim = clampAim({ yaw: m.aim.yaw + kx * r, pitch: m.aim.pitch + ky * r });
          }
          const moved = Math.hypot(m.aim.yaw - shown.yaw, m.aim.pitch - shown.pitch);
          shown = m.aim;
          m.wobble = Math.min(1, Math.max(0, m.wobble + moved * 5 - dt * 0.9));
          const a = clampAim(swayed(m, d.weapon));
          v.point("me", a);
          v.show("me", !m.scoped);
          v.steer({ kind: "aim", aim: a, fov: m.scoped ? d.weapon.scope! : d.weapon.fov });
          if (m.mode === "online" && now - lastAim > 220) {
            lastAim = now;
            room.current?.send("aim", { n: d.turn, y: Math.round(a.yaw * 1e3) / 1e3, p: Math.round(a.pitch * 1e3) / 1e3 });
          }
          // where the noise came from
          if (hud.noise.current) {
            const x = -(COVERS[d.noise].u + COVERS[d.noise + 1].u) / 2;
            const p = v.project(x, 2.25, -LINE);
            hud.noise.current.style.transform = `translate(${p.x * w}px, ${Math.max(0.16, p.y) * h}px) translate(-50%, -50%)`;
            hud.noise.current.style.opacity = p.x > 0.02 && p.x < 0.98 && !m.scoped ? "1" : "0";
          }
        } else if (s === "watch") {
          const k = 1 - Math.exp(-dt * 3.2);
          m.foeAim = { yaw: m.foeAim.yaw + (m.foeGoal.yaw - m.foeAim.yaw) * k, pitch: m.foeAim.pitch + (m.foeGoal.pitch - m.foeAim.pitch) * k };
          v.point("foe", m.foeAim);
        }
        // the clock
        if (s === "hide" || s === "aim" || s === "watch") {
          const all = (s === "hide" ? HIDE_SECS : AIM_SECS) * 1000;
          const left = Math.max(0, Math.min(all, m.until - now));
          const secs = Math.ceil(left / 1000);
          write(hud.clock.current, String(secs));
          if (hud.ring.current) hud.ring.current.style.strokeDashoffset = String(100 - (left / all) * 100);
          if (secs <= 5 && secs !== ticked && s !== "watch" && left > 0) sound.tick();
          ticked = secs;
          if (left <= 0) {
            if (s === "hide") act.current.ready();
            else if (s === "aim" && !m.busy) {
              m.busy = true;
              act.current.endTurn();
            }
          }
        }
        if (m.mode === "online" && !m.ended && room.current) {
          const o = m.outbox;
          if (o && now - o.at > 3000) {
            o.at = now;
            room.current.send(o.t, o.p);
          }
          const waiting = s === "wait" || s === "watch" || (s === "aim" && m.busy);
          if (!waiting) m.heard = now;
          else if (now - m.heard > SILENCE * 1000) act.current.finish(m.eyes, "The other player stopped answering");
        }
      }
      v.frame(dt);
      if (gap < 250) {
        frames++;
        if (gap > 24) slow++;
        if (frames >= 60) {
          if (slow > 18 && dpr > 0.75) {
            dpr = Math.max(0.75, dpr - 0.25);
            fit();
          }
          frames = slow = 0;
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      v.dispose();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  /* ---------------- keys ---------------- */
  useEffect(() => {
    if (screen !== "game") return;
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable]")) return;
      const m = M.current;
      const s = stageRef.current;
      if (!m || (s !== "hide" && s !== "aim")) return;
      const k = e.code;
      if (s === "hide") {
        const h = m.hide;
        // your covers run left to right on screen
        if (k === "ArrowLeft") act.current.moveTo({ cover: Math.max(0, h.cover - 1), off: 0 });
        else if (k === "ArrowRight") act.current.moveTo({ cover: Math.min(COVERS.length - 1, h.cover + 1), off: 0 });
        else if (k === "ArrowUp" || k === "KeyW") act.current.moveTo({ low: false });
        else if (k === "ArrowDown" || k === "KeyS") act.current.moveTo({ low: true });
        else if (k === "KeyA") act.current.moveTo({ off: Math.max(-1, h.off - 0.2) });
        else if (k === "KeyD") act.current.moveTo({ off: Math.min(1, h.off + 0.2) });
        else if ((k === "Space" || k === "Enter") && !e.repeat) act.current.ready();
        else return;
      } else if (k === "Space" || k === "Enter") {
        if (!e.repeat) act.current.shoot();
      } else if (/^(Arrow|Key[WASD]$)/.test(k)) keys.current.add(k);
      else if (k === "ShiftLeft" && !e.repeat) scope();
      else return;
      e.preventDefault();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const clear = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  const scope = () => {
    const m = M.current;
    if (!m || stageRef.current !== "aim" || !m.duel.weapon.scope) return;
    m.scoped = !m.scoped;
    anchor.current = null;
    view.current?.look({ kind: "aim", aim: m.aim, fov: m.scoped ? m.duel.weapon.scope! : m.duel.weapon.fov }, 0.18);
    draw();
  };

  /* ---------------- pointer: choose a cover and shift, or aim ---------------- */
  const drag = useRef<{ id: number; x: number; y: number; far: number; off: number } | null>(null);
  const anchor = useRef<{ x: number; y: number; aim: Aim } | null>(null);
  /** where a pointer is on the game (0..1), also when the game is turned on its side */
  const spot = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    return full.on && window.matchMedia("(orientation: portrait)").matches ? { x: y, y: 1 - x } : { x, y };
  };
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button") || (e.pointerType === "mouse" && e.button === 2)) return;
    const m = M.current;
    if (!m) return;
    const p = spot(e);
    if (stageRef.current === "aim" && e.pointerType === "mouse") {
      shoot();
      return;
    }
    if (drag.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, ...p, far: 0, off: m.hide.off };
  };
  const onMove = (e: React.PointerEvent) => {
    const m = M.current;
    if (!m) return;
    const s = stageRef.current;
    const p = spot(e);
    if (s === "aim" && e.pointerType === "mouse") {
      if (m.scoped) {
        anchor.current ??= { ...p, aim: m.aim };
        const a = anchor.current;
        m.aim = clampAim({ yaw: a.aim.yaw + (p.x - a.x) * 0.5, pitch: a.aim.pitch - (p.y - a.y) * 0.28 });
      } else m.aim = clampAim({ yaw: (p.x - 0.5) * 2.1 * LIMIT.yaw, pitch: LIMIT.up - p.y * (LIMIT.up - LIMIT.down) });
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    d.far = Math.max(d.far, Math.abs(dx) + Math.abs(dy));
    if (s === "aim") {
      // the view turns with the finger, slower through the scope
      const v = ((m.scoped ? m.duel.weapon.scope! : m.duel.weapon.fov) * Math.PI) / 180;
      const wide = v * (view.current?.camera.aspect ?? 1.8);
      m.aim = clampAim({ yaw: m.aim.yaw + dx * wide * 0.85, pitch: m.aim.pitch - dy * v * 0.7 });
      d.x = p.x;
      d.y = p.y;
    } else if (s === "hide" && d.far > 0.02) moveTo({ off: Math.min(1, Math.max(-1, d.off + dx * 7)) });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const m = M.current;
    if (!m || stageRef.current !== "hide" || d.far > 0.02 || e.type !== "pointerup") return;
    // a tap: the nearest cover
    let best = -1;
    let gap = 0.16;
    COVERS.forEach((c, i) => {
      const q = view.current!.project(c.u, coverHeight(i) / 2, LINE + c.d);
      if (Math.abs(q.x - d.x) < gap) {
        gap = Math.abs(q.x - d.x);
        best = i;
      }
    });
    if (best >= 0 && best !== m.hide.cover) moveTo({ cover: best, off: 0 });
  };

  /* ---------------- online: messages ---------------- */
  const onMessage = (msg: RoomMsg) => {
    const r = room.current;
    if (!r) return;
    if (msg.t === "start") {
      if (r.isHost || msg.from !== r.players.find((p) => p.isHost)?.clientId) return;
      const names = Array.isArray(msg.names) ? msg.names.map((n) => String(n).slice(0, 40)) : [];
      const ws = Array.isArray(msg.weapons) ? msg.weapons.map((x) => weaponOf(String(x))) : [];
      const key = String(msg.key ?? "");
      if (names.length !== 2 || ws.length !== 2 || (key && M.current?.key === key)) return;
      begin({ mode: "online", names: [names[0], names[1]], weapons: [ws[0], ws[1]], first: msg.first === 1 ? 1 : 0, eyes: 1, arena: msg.arena === "freight" ? "freight" : "yard", key });
      return;
    }
    const m = M.current;
    if (!m || m.mode !== "online" || m.ended) return;
    if (!r.players.some((p) => p.clientId === msg.from)) return;
    const d = m.duel;
    const n = Number(msg.n);
    m.heard = performance.now();
    m.hello = null;
    const s = stageRef.current;
    const iShoot = d.shooter === m.eyes;
    if (msg.t === "hid") {
      if (n === d.turn && iShoot && s === "wait") {
        const noise = Number(msg.noise);
        if (typeof msg.h !== "string" || msg.h.length !== 64 || !Number.isInteger(noise) || noise < 0 || noise > COVERS.length - 2) return;
        m.hash = msg.h;
        d.hidden(noise, null);
        toAim();
      } else if (n > d.turn || s === "load" || (n === d.turn && s === "reveal")) {
        if (!m.early.some((x) => x.n === msg.n)) m.early.push(msg);
      }
    } else if (msg.t === "aim") {
      if (n === d.turn && !iShoot && s === "watch") {
        m.outbox = null; // they have my seal
        const y = Number(msg.y);
        const p = Number(msg.p);
        if (Number.isFinite(y) && Number.isFinite(p)) m.foeGoal = clampAim({ yaw: y, pitch: p });
      }
    } else if (msg.t === "shot") {
      if (n !== d.turn || iShoot || s !== "watch") {
        if (m.lastOpen && n === m.lastOpen.n) r.send("open", m.lastOpen);
        return;
      }
      m.outbox = null;
      const i = Number(msg.i);
      const old = d.shots[i] ?? (m.pending?.i === i ? { zone: m.pending.zone } : null);
      if (old) {
        r.send("res", { n, i, z: old.zone ?? null });
        return;
      }
      const a = roundAim(clampAim({ yaw: Number(msg.y), pitch: Number(msg.p) }));
      if (i !== d.shots.length || m.pending || d.turnDone || !Number.isFinite(a.yaw) || !Number.isFinite(a.pitch)) return;
      const zone = d.zoneFor(a);
      m.pending = { i, aim: a, landed: false, zone };
      m.foeAim = m.foeGoal = a;
      view.current?.point("foe", a);
      r.send("res", { n, i, z: zone });
      sound.shot(d.weapon.key, true);
      view.current?.fire("foe", a, d.weapon, () => settle(a, zone));
    } else if (msg.t === "res") {
      const p = m.pending;
      if (n !== d.turn || !iShoot || !p || p.zone !== undefined || Number(msg.i) !== p.i) return;
      m.outbox = null;
      p.zone = typeof msg.z === "string" && msg.z in ZONE ? (msg.z as Zone) : null;
      if (p.landed) settle(p.aim, p.zone);
    } else if (msg.t === "end") {
      if (m.lastOpen && n === m.lastOpen.n) r.send("open", m.lastOpen);
      else if (n === d.turn && !iShoot && s === "watch") {
        // their shots are done: show them where I was
        m.outbox = null;
        m.lastOpen = { n, o: { hide: m.hide, salt: m.salt } };
        r.send("open", m.lastOpen);
        const go = () => (m.pending ? later(200, go) : endTurn());
        go();
      }
    } else if (msg.t === "open") {
      if (n !== d.turn || !iShoot || s !== "aim" || m.opened) return;
      void honest(msg.o, m.hash, d.turn, d.noise, d.shots, d.weapon).then((o) => {
        if (M.current !== m || m.ended || d.turn !== n || m.opened) return;
        if (!o) {
          r.send("foul", {});
          finish(m.eyes, "The other player's answers didn't match their hiding place");
          return;
        }
        m.opened = o;
        d.hide = o.hide;
        endTurn();
      });
    } else if (msg.t === "foul") finish(other(m.eyes), "The match was stopped: the two devices disagreed");
  };
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  const hostStart = () => {
    const r = room.current;
    if (!r?.isHost || r.players.length < 2) return;
    sound.unlock();
    const guest = r.players[1];
    lastFirst.current = other(lastFirst.current);
    const go = { names: [myName, guest.name] as [string, string], weapons: [myWeapon, weaponOf(guest.look)] as [WeaponId, WeaponId], first: lastFirst.current, arena: pref.arena, key: newSalt() };
    r.send("start", go);
    begin({ mode: "online", eyes: 0, ...go });
    if (M.current) M.current.hello = { p: go, at: performance.now() };
  };
  const roomEvents = () => ({
    onStatus: (status: RoomStatus, note?: string) => {
      setRoomStatus(status);
      setRoomNote(note ?? null);
      const r = room.current;
      if (status === "lobby" && r?.isHost && hostMatch.current) {
        lobbyRef.current?.sendGo(hostMatch.current, r.code);
        hostMatch.current = null;
      }
    },
    onPeers: (list: RoomPeer[]) => {
      setPeers(list);
      const r = room.current;
      const m = M.current;
      if (!r) return;
      if (m?.mode === "online" && !m.ended && list.length < 2) act.current.finish(m.eyes, "The other player left");
      if (r.isHost && autoStart.current && list.length >= 2) {
        autoStart.current = false;
        window.setTimeout(() => room.current === r && hostStartRef.current(), 500);
      }
    },
    onMessage: (x: RoomMsg) => onMessageRef.current(x),
  });
  const hostStartRef = useRef(hostStart);
  hostStartRef.current = hostStart;
  const meRoom = () => ({ userId: user?.id ?? "", name: myName, avatar: myAvatar, look: myWeapon });
  const enterRoom = (make: () => GameRoom, wasMatched: boolean) => {
    sound.unlock();
    room.current?.leave();
    M.current = null;
    setMatched(wasMatched);
    setPeers([]);
    setRoomStatus(null);
    setRoomNote(null);
    room.current = make();
    setScreen("room");
  };
  const openRoom = (match?: Matched) => {
    hostMatch.current = match ?? null;
    autoStart.current = !!match;
    enterRoom(() => GameRoom.host(GAME, meRoom(), 2, {}, roomEvents()), !!match);
  };
  const joinRoom = (code: string, wasMatched = false) => enterRoom(() => GameRoom.join(GAME, code, meRoom(), roomEvents()), wasMatched);

  const lobby = useCarromLobby({
    enabled: GameRoom.configured && !!user && screen === "menu",
    channel: "blindshot-lobby",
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
  useMatchChat(screen !== "menu" && room.current ? `${GAME}:${room.current.code}` : null, { id: room.current?.clientId ?? "", name: myName });

  /* ================= render ================= */
  const soundButton = (
    <button
      type="button"
      className="bs-icon"
      onClick={() => {
        sound.setMuted(!mute);
        setMute(!mute);
      }}
      aria-label={mute ? "Turn sound on" : "Turn sound off"}
    >
      {mute ? <VolumeX size={17} /> : <Volume2 size={17} />}
    </button>
  );
  const arenaPick = (
    <div className="ol-seg" role="radiogroup" aria-label="Arena">
      {(Object.keys(ARENAS) as ArenaId[]).map((a) => (
        <button key={a} type="button" role="radio" aria-checked={pref.arena === a} className={pref.arena === a ? "active" : ""} onClick={() => keepPref({ arena: a })}>
          {ARENAS[a].name}
        </button>
      ))}
    </div>
  );

  if (screen === "room" && room.current) {
    const r = room.current;
    return (
      <div className="game-surface bs-surface">
        <RoomWaiting
          status={roomStatus}
          note={roomNote}
          code={r.code}
          peers={peers}
          myId={r.clientId}
          isHost={r.isHost}
          matched={matched}
          seats={2}
          title="Blindshot · a duel for two"
          blurb={`Your weapon: ${WEAPONS[myWeapon].name}`}
          hostSettings={arenaPick}
          canStart={peers.length >= 2}
          startLabel="Start duel"
          onStart={hostStart}
          onLeave={leave}
        />
      </div>
    );
  }

  if (screen === "menu") {
    return (
      <div className="game-surface bs-surface">
        <PlayFlow
          id={GAME}
          preview={
            <div className="pf-preview bs-poster" inert>
              <img src={poster} alt="" />
              <b>Blindshot</b>
            </div>
          }
          homeExtra={() => (
            <div className="bs-arms" role="radiogroup" aria-label="Your weapon">
              {(Object.keys(WEAPONS) as WeaponId[]).map((id) => {
                const mine = id === DEFAULT_WEAPON || shop.owns(id);
                const on = id === myWeapon;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={`bs-arm${on ? " is-on" : ""}${mine ? "" : " is-locked"}`}
                    title={WEAPONS[id].blurb}
                    onClick={() => {
                      if (!mine) store?.open();
                      else if (!on) void shop.equip("bs_weapon", id === DEFAULT_WEAPON ? null : id).catch(() => {});
                    }}
                  >
                    <img src={weaponPicture(id)} alt="" />
                    <span>{WEAPONS[id].name}</span>
                    {on ? <Check size={13} aria-hidden="true" /> : mine ? null : <Lock size={12} aria-label="In the shop" />}
                  </button>
                );
              })}
            </div>
          )}
          modes={[
            {
              key: "cpu",
              label: `vs ${SENEVI_NAME}`,
              icon: <SeneviIcon size={17} />,
              chips: <ChipLine kind="free" note="Free · XP for every duel" />,
              start: () => startLocal("cpu"),
              settings: (
                <div className="ol-card">
                  <p className="ol-sub">How good</p>
                  <div className="ol-seg" role="radiogroup" aria-label="Difficulty">
                    {(Object.keys(BOT_WEAPON) as Skill[]).map((k) => (
                      <button key={k} type="button" role="radio" aria-checked={pref.skill === k} className={pref.skill === k ? "active" : ""} onClick={() => keepPref({ skill: k })}>
                        {k[0].toUpperCase() + k.slice(1)}
                      </button>
                    ))}
                  </div>
                  <p className="ol-sub">Arena</p>
                  {arenaPick}
                </div>
              ),
            },
            {
              key: "pass",
              label: "Same device",
              icon: <Users size={15} />,
              chips: <ChipLine kind="free" note="Free · two players pass the device" />,
              start: () => startLocal("pass"),
              settings: (
                <div className="ol-card">
                  <p className="ol-sub">Both players use the weapon you picked.</p>
                  <p className="ol-sub">Arena</p>
                  {arenaPick}
                </div>
              ),
            },
            {
              key: "online",
              label: "Online",
              icon: <Globe size={15} />,
              chips: <ChipLine kind="free" note="Free · random match or a friend's room · XP" />,
              panel: !GameRoom.configured ? (
                <div className="ol-card">
                  <p className="ol-sub">Online play isn't available right now.</p>
                </div>
              ) : !user ? (
                <SignInToPlay what="duel online" />
              ) : (
                <OnlineMenu
                  lobby={lobby}
                  guestWait={guestWait}
                  inviteLabel="a Blindshot duel"
                  findLabel="Find a duel"
                  onCreate={() => openRoom()}
                  onJoin={(code) => joinRoom(code)}
                  fallback={{ label: `Duel ${SENEVI_NAME} instead`, run: () => startLocal("cpu") }}
                />
              ),
            },
          ]}
        />
      </div>
    );
  }

  /* ----- the duel ----- */
  const m = M.current;
  const d = m?.duel;
  const w = d?.weapon;
  const plate = (s: Side) => {
    if (!m || !d) return null;
    const hp = d.hp[s];
    return (
      <div className={`bs-plate${s === m.eyes ? "" : " is-foe"}`}>
        <span>
          {m.mode === "cpu" && s !== m.eyes ? <SeneviIcon size={13} /> : null}
          {m.names[s]}
        </span>
        <i role="img" aria-label={`${hp} health`}>
          <b style={{ transform: `scaleX(${hp / 100})` }} data-low={hp <= 35} />
        </i>
      </div>
    );
  };
  const ammo = d && w && (stage === "aim" || stage === "watch") ? Array.from({ length: w.shots }, (_, i) => i < w.shots - (m?.spent ?? 0)) : [];
  const headline =
    !m || !d ? "" : stage === "hide" ? "Pick your cover" : stage === "wait" ? `${m.names[d.hider]} is hiding` : stage === "aim" ? "Take your shot" : stage === "watch" ? `${m.names[d.shooter]} is aiming` : stage === "reveal" ? (d.winner !== null ? "Down" : role(d.hider) === "foe" ? "They were here" : "You were here") : "";
  const canFull = !isPhone();

  return (
    <div ref={root} className={`game-surface bs-surface bs-play${full.on ? " is-full" : ""}`}>
      <div className="bs-stage" data-stage={stage} data-scoped={!!m?.scoped && stage === "aim"} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(e) => {
        e.preventDefault();
        if (!touch) scope();
      }}>
        <canvas ref={canvas} className="bs-canvas" aria-label="Blindshot: the yard" />

        <div className="bs-top">
          {m ? plate(m.eyes) : <span />}
          <div className="bs-mid" aria-live="polite">
            {stage === "hide" || stage === "aim" || stage === "watch" ? (
              <span className="bs-clock" aria-hidden="true">
                <svg viewBox="0 0 36 36">
                  <circle cx="18" cy="18" r="15.9" />
                  <circle cx="18" cy="18" r="15.9" pathLength={100} ref={hud.ring} />
                </svg>
                <b ref={hud.clock}>{stage === "hide" ? HIDE_SECS : AIM_SECS}</b>
              </span>
            ) : null}
            {headline ? <span className="bs-headline">{headline}</span> : null}
          </div>
          {m ? plate(other(m.eyes)) : <span />}
        </div>

        {stage === "aim" ? (
          <>
            <i className="bs-cross" data-busy={!!m?.busy} aria-hidden="true" />
            <span className="bs-noise" ref={hud.noise}>
              <Ear size={14} aria-hidden="true" /> Noise here
            </span>
          </>
        ) : null}
        {toast ? (
          <b key={toast.id} className={`bs-toast is-${toast.tone}`} aria-live="assertive">
            {toast.text}
          </b>
        ) : null}

        <div className="bs-corner">
          {soundButton}
          {canFull ? (
            <button type="button" className="bs-icon" onClick={() => (full.on ? full.exit() : full.enter())} aria-label={full.on ? "Leave full screen" : "Full screen"}>
              {full.on ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          ) : null}
          <button type="button" className="bs-icon bs-quit" onClick={leave}>
            Leave
          </button>
        </div>

        {stage === "hide" && m ? (
          <div className="bs-bar">
            <div className="bs-seg" role="radiogroup" aria-label="How you hide">
              {[false, true].map((low) => (
                <button key={String(low)} type="button" role="radio" aria-checked={m.hide.low === low} className={m.hide.low === low ? "on" : ""} onClick={() => moveTo({ low })}>
                  {poseName[poseOf({ ...m.hide, low })]}
                </button>
              ))}
            </div>
            <span className="bs-tip">{touch ? "Tap a cover · drag to shift" : "Click a cover · drag to shift"}</span>
            <button type="button" className="bs-go" onClick={ready}>
              Hide here
            </button>
          </div>
        ) : null}

        {stage === "aim" && w ? (
          <div className="bs-bar is-aim">
            <span className="bs-ammo" role="img" aria-label={`${w.shots - (m?.spent ?? 0)} of ${w.shots} shots left`}>
              {ammo.map((on, i) => (
                <i key={i} data-on={on} />
              ))}
              <small>{w.name}</small>
            </span>
            <span className="bs-tip">{touch ? "Drag to aim" : w.scope ? "Click to fire · right-click for the scope" : "Move to aim · click to fire"}</span>
            <span className="bs-trigger">
              {w.scope ? (
                <button type="button" className="bs-icon bs-scope" aria-pressed={!!m?.scoped} onClick={scope}>
                  Scope
                </button>
              ) : null}
              {touch ? (
                <button type="button" className="bs-fire" disabled={!!m?.busy} onClick={shoot} aria-label="Fire">
                  <Crosshair size={30} />
                </button>
              ) : null}
            </span>
          </div>
        ) : null}

        {stage === "load" && !failed ? <div className="bs-over bs-wait">Setting up the yard…</div> : null}
        {failed ? (
          <div className="bs-over">
            <div className="bs-card">
              <h3>Couldn't load the yard</h3>
              <p>Check your connection and try again. Blindshot also needs a device with 3D graphics (WebGL).</p>
              <button type="button" className="bs-go" onClick={leave}>
                Back
              </button>
            </div>
          </div>
        ) : null}
        {veil && stage === "veil" ? (
          <div className="bs-over is-solid" role="dialog" aria-label={veil.title}>
            <div className="bs-card">
              <h3>{veil.title}</h3>
              <p>{veil.text}</p>
              <button type="button" className="bs-go" autoFocus onClick={veil.go}>
                I'm ready
              </button>
            </div>
          </div>
        ) : null}
        {stage === "over" && end && m ? (
          <div className="bs-over" role="dialog" aria-label="Result">
            <div className="bs-card">
              <h3 data-won={end.won}>{end.title}</h3>
              <p>{end.note}</p>
              {end.points || end.xp ? (
                <p className="bs-gain">
                  {end.points ? <b>{end.points} points</b> : null}
                  {end.xp ? <b>+{end.xp} XP</b> : null}
                </p>
              ) : null}
              <div className="bs-row">
                {m.mode !== "online" ? (
                  <button type="button" className="bs-go" onClick={() => startLocal(m.mode as "cpu" | "pass")}>
                    <RotateCcw size={15} /> Again
                  </button>
                ) : room.current?.isHost && peers.length > 1 ? (
                  <button type="button" className="bs-go" onClick={hostStart}>
                    <RotateCcw size={15} /> Again
                  </button>
                ) : peers.length > 1 ? (
                  <span className="bs-hold">Waiting for the host…</span>
                ) : null}
                <GameShopButton className="bs-ghost" onOpen={full.exit} />
                <button type="button" className="bs-ghost" onClick={leave}>
                  Menu
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** the aim with the hands' unsteadiness on it: worst just after moving */
function swayed(m: Match, w: Weapon): Aim {
  const t = performance.now() / 1000;
  const k = w.sway * (0.45 + m.wobble * 0.75) * (m.scoped ? 0.8 : 1);
  return { yaw: m.aim.yaw + (Math.sin(t * 1.13) * 0.7 + Math.sin(t * 2.31 + 1) * 0.3) * k, pitch: m.aim.pitch + (Math.sin(t * 1.57 + 2) * 0.65 + Math.sin(t * 2.9) * 0.25) * k };
}
