/* Flick Cricket: bat and bowl with a flick. World Cup (20 countries), City Super League (ten cities)
   or a single match, always against Senevi. React runs the menus and the scorebook; a ball is acted
   out by play.ts in scene.ts' 3D view, in one animation loop that never re-renders React. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as Ptr } from "react";
import { ChevronLeft, ChevronRight, FastForward, Pause, Play as PlayIcon, RotateCcw, Trophy, Users, Volume2, VolumeX } from "lucide-react";
import type { GameProps } from "../index";
import { CITIES, LEAGUE_NAME, NATIONS, teamOf, type Team } from "./teams";
import { BALLS, cpuBat, cpuBowl, Delivery, eleven, FIELDS, gauss, HIT_Z, resolve, rng, type BallType, type Bowl, type FieldKey, type Level, type Outcome, type Spot } from "./sim";
import { ballsLeft, bowlerKind, current, fieldFor, inningsOver, isChase, newMatch, nextInnings, oversText, record, risk, targetOf, verdict, type Innings, type MatchState } from "./match";
import { finishRound, groupOf, newTour, nrr, table, TOUR_NAME, yourGame, type Fixture, type Kind, type Score, type Tour } from "./tour";
import { loadGround, loadKit, loadModel, loadMoves, loadVenue, posterUrl, type Model, type Venue } from "./art";
import { View, type People } from "./scene";
import { IDEAL, MEET, Play, type Setup } from "./play";
import { drawRadar } from "./radar";
import { strokeName, talk } from "./talk";
import { deepCount, FieldMap, Scorecard, Shirt, Wagon, type Shot } from "./parts";
import * as sound from "./sound";
import { load, store, type Save } from "./save";
import { isPhone, useImmersive } from "../useImmersive";
import { useShop } from "../../lib/shop";
import { capDpr, isLite } from "../../lib/perf";
import { SENEVI_NAME, SeneviIcon, senevi } from "../../senevi/Senevi";
import "./flickcricket.css";

type Screen = "menu" | "pick" | "tour" | "match";
type Sheet = null | "toss" | "break" | "result" | "paused" | "leave" | "field";
type Plan = "auto" | FieldKey | "own";
type Call = { text: string; sub: string; tone: "good" | "bad" | "plain" } | null;
type Setting = { you: string; them: string; overs: number; level: Level; venue: Venue; knockout: boolean; tour: Kind | null; title: string };
type End = { won: "you" | "cpu" | "tie"; text: string; score: number; xp: number; best: boolean };

const LEVELS: { id: Level; name: string }[] = [
  { id: "easy", name: "Easy" },
  { id: "normal", name: "Normal" },
  { id: "hard", name: "Hard" },
];
const seedNow = () => 1 + Math.floor(Math.random() * 2_000_000_000);

/** everything a match needs, fetched together (twice quicker than one by one) */
function loadAll(venue: Venue, lite: boolean) {
  const names: Model[] = ["batter", "fielder", "fielder_lo", "keeper", "umpire"];
  return Promise.all([loadVenue(venue, lite), loadGround(), loadKit(), loadMoves(), ...names.map(loadModel)]).then(([v, g, kit, moves, ...m]) => ({ venue: v, ground: g, kit, moves, models: Object.fromEntries(names.map((n, i) => [n, m[i]])) as unknown as People }));
}
type All = Awaited<ReturnType<typeof loadAll>>;

export default function FlickCricketGame({ onFinish }: GameProps) {
  const shop = useShop();
  const root = useRef<HTMLDivElement>(null);
  const full = useImmersive(root, "portrait");
  const [screen, setScreen] = useState<Screen>("menu");
  const [save, setSave] = useState<Save>(load);
  const [picking, setPicking] = useState<{ kind: Kind; quick: boolean; you: string | null }>({ kind: "world", quick: false, you: null });
  const [tourKind, setTourKind] = useState<Kind>("world");
  const [tab, setTab] = useState<"next" | "table" | "results">("next");
  const [set, setSet] = useState<Setting | null>(null);
  const [m, setM] = useState<MatchState | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toss, setToss] = useState<"call" | "choose" | "lost">("call");
  const [call, setCall] = useState<Call>(null);
  const [timing, setTiming] = useState<{ text: string; tone: string; n: number } | null>(null);
  const [says, setSays] = useState<string | null>(null);
  const [pace, setPace] = useState<string | null>(null);
  const [run, setRun] = useState<"safe" | "maybe" | "risky" | null>(null);
  const [ball, setBall] = useState<Record<Bowl["kind"], number>>({ pace: 0, spin: 0 });
  const [plan, setPlan] = useState<Plan>("auto");
  const [men, setMen] = useState<Spot[]>(FIELDS.ring);
  const [picked, setPicked] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [kind, setKind] = useState<Bowl["kind"]>("pace");
  const [aiming, setAiming] = useState(false);
  const [end, setEnd] = useState<End | null>(null);
  const [mute, setMute] = useState(sound.isMuted);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<View | null>(null);
  const play = useRef<Play | null>(null);
  const all = useRef<All | null>(null);
  const match = useRef<MatchState | null>(null);
  const setting = useRef<Setting | null>(null);
  const paused = useRef(false);
  const lastBowl = useRef<Bowl | null>(null);
  const autoBall = useRef(0);
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const ballRef = useRef(ball);
  ballRef.current = ball;
  const planRef = useRef(plan);
  planRef.current = plan;
  const shots = useRef<{ you: Shot[]; cpu: Shot[] }>({ you: [], cpu: [] });
  const radar = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const trail = useRef<SVGPolylineElement>(null);
  const rand = useRef(rng(seedNow()));
  const saveRef = useRef(save);
  const sixes = useRef(0);
  const keep = useCallback((s: Save) => {
    saveRef.current = s;
    store(s);
    setSave(s);
  }, []);

  /* ================= a match ================= */
  const youBat = () => current(match.current!).bat === "you";
  /** a fresh copy, so React sees the book change */
  const show = () => setM(structuredClone(match.current));

  const drawBoard = () => {
    const mt = match.current;
    if (!mt || !view.current) return;
    const i = current(mt);
    const t = teamOf(i.bat === "you" ? mt.you : mt.them);
    view.current.drawScreen({
      a: t.name.toUpperCase(),
      score: `${i.runs}/${i.wickets}`,
      overs: oversText(i.balls),
      line: isChase(mt) ? `NEED ${Math.max(0, targetOf(mt) - i.runs)} FROM ${ballsLeft(mt)}` : mt.superOver ? "SUPER OVER" : `${mt.overs} OVER MATCH`,
      colour: t.shirt,
    });
  };

  const dress = () => {
    const a = all.current!;
    const mt = match.current!;
    const you = teamOf(mt.you);
    const them = teamOf(mt.them);
    const bat = youBat();
    view.current!.setPeople(a.models, a.moves, a.kit, bat ? you : them, bat ? them : you, 1 + mt.superOver * 7 + (isChase(mt) ? 3 : 0));
  };

  /** who stands where for the next ball */
  const nine = (mt: MatchState): Spot[] => {
    const p = planRef.current;
    if (current(mt).bat === "you" || p === "auto") return FIELDS[fieldFor(mt)];
    return p === "own" ? (saveRef.current.field ?? FIELDS.ring) : FIELDS[p];
  };

  /** set the next ball up */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reads refs only
  const nextBall = useCallback(() => {
    const mt = match.current;
    const p = play.current;
    if (!mt || !p) return;
    const bat = current(mt).bat === "you";
    const k = bat ? bowlerKind(mt) : kindRef.current;
    const s: Setup = { youBat: bat, level: mt.level, kind: k, field: nine(mt), rand: rand.current };
    setMen(s.field);
    setRun(null);
    p.showMark = !bat || mt.level !== "hard";
    p.ready(s);
    setCall(null);
    setAiming(!bat);
    if (!bat)
      p.cpuBats((d) => {
        const w = cpuBat(d, teamOf(mt.them).rating, mt.level, { risk: risk(mt), last: lastBowl.current, men: p.men.slice(0, 9) }, rand.current);
        lastBowl.current = d.b;
        return w;
      });
    const t = saveRef.current.taught;
    setHint(bat ? (t.bat ? null : "Flick the way you want to hit as the ring closes. A gentle flick keeps it down, a hard one sends it up.") : t.bowl ? null : "Drag the green mark to where it should land and press Bowl. Then tap as the needle meets the green.");
    // the computer bowls when it is ready
    autoBall.current = bat ? (t.bat ? 1.15 : 3.2) : 0;
  }, []);

  const onDone = useRef<(o: Outcome) => void>(() => {});
  onDone.current = (o) => {
    const mt = match.current!;
    if (current(mt).bat === "you" && o.six) sixes.current++;
    if (play.current?.d) setSays(talk(o, play.current.d.b));
    if (o.flight && !o.out && o.runs) {
      const f = o.flight;
      const e = Math.min(f.n, o.four || o.six ? f.rope : Math.round((o.fielding?.t ?? 1) * 50)) * 3;
      shots.current[current(mt).bat].push({ x: f.p[e], z: f.p[e + 2], runs: o.runs, out: false });
    }
    record(mt, o);
    drawBoard();
    show();
    const t = saveRef.current.taught;
    if (youBat() ? !t.bat && o.contact?.v : !t.bowl) keep({ ...saveRef.current, taught: { ...t, [youBat() ? "bat" : "bowl"]: true } });
    if (inningsOver(mt)) afterInnings();
    else {
      // the bowler's end of an over: whoever suits the next one, unless the player chose
      if (current(mt).balls % 6 === 0 && !o.wide && !youBat()) {
        kindRef.current = bowlerKind(mt);
        setKind(kindRef.current);
      }
      nextBall();
    }
  };

  const afterInnings = () => {
    const mt = match.current!;
    setAiming(false);
    setHint(null);
    const tied = mt.innings[1] && mt.innings[0].runs === mt.innings[1].runs && mt.knockout;
    if (!mt.innings[1] || tied) {
      setSheet("break");
      return;
    }
    finishMatch();
  };
  const goOn = () => {
    const mt = match.current!;
    nextInnings(mt);
    lastBowl.current = null;
    kindRef.current = bowlerKind(mt);
    setKind(kindRef.current);
    setSays(null);
    setPace(null);
    setSheet(null);
    show();
    dress();
    drawBoard();
    nextBall();
  };

  const totals = useRef({ runs: 0, wkts: 0, line: null as null | { you: Score; them: Score } });
  /** keep the main match's figures when a super over starts */
  const mainScore = (mt: MatchState) => {
    const of = (w: "you" | "cpu"): Score => {
      const i = mt.innings.find((x) => x?.bat === w) as Innings | undefined;
      return { runs: i?.runs ?? 0, wkts: i?.wickets ?? 0, balls: i && i.wickets >= mt.maxWkts ? mt.overs * 6 : (i?.balls ?? 0) };
    };
    return { you: of("you"), them: of("cpu") };
  };

  const finishMatch = () => {
    const mt = match.current!;
    const st = setting.current!;
    const v = verdict(mt);
    const line = totals.current.line ?? mainScore(mt);
    const mult = { easy: 1, normal: 1.5, hard: 2 }[mt.level];
    const score = Math.round((line.you.runs + line.them.wkts * 8 + (v.winner === "you" ? 40 : v.winner === "tie" ? 15 : 0)) * mult);
    const xp = Math.min(150, Math.round((20 + line.you.runs * 0.5 + (v.winner === "you" ? 40 : 0)) * (0.7 + mult * 0.3)));
    const s = structuredClone(saveRef.current);
    const best = score > s.best.score;
    s.played++;
    if (v.winner === "you") s.won++;
    s.best = { score: Math.max(score, s.best.score), runs: Math.max(line.you.runs, s.best.runs), sixes: Math.max(sixes.current, s.best.sixes) };
    const t = st.tour ? s.tours[st.tour] : undefined;
    if (st.tour && t) {
      const g = yourGame(t);
      if (g) {
        const home = g.a === t.you;
        const win = v.winner === "tie" ? "tie" : v.winner === "you" ? st.you : st.them;
        finishRound(t, { ...g, sa: home ? line.you : line.them, sb: home ? line.them : line.you, win });
        if (t.champion === t.you) s.titles[st.tour]++;
      }
    }
    keep(s);
    setEnd({ won: v.winner, text: v.text, score, xp, best });
    setSheet("result");
    if (v.winner === "you") {
      sound.won();
      sound.crowd(1);
      if (view.current) view.current.cheer = 1.4;
    } else sound.lost();
    senevi({ type: "over", result: v.winner === "you" ? "player" : v.winner === "cpu" ? "cpu" : "draw" });
    if (shop.signedIn) void shop.awardXp("flickcricket", xp);
    if (score > 0) onFinish(score);
  };

  /** play the rest of this innings out by numbers */
  const simulate = () => {
    const mt = match.current!;
    const r = rand.current;
    let last: Bowl | null = null;
    let guard = 0;
    while (!inningsOver(mt) && guard++ < 400) {
      const k = bowlerKind(mt);
      const mine = youBat();
      const b = cpuBowl(k, teamOf(mine ? mt.them : mt.you).rating, mt.level, r);
      const d = new Delivery(b);
      const w = cpuBat(d, teamOf(mine ? mt.you : mt.them).rating, mt.level, { risk: risk(mt), last, men: FIELDS[fieldFor(mt)] }, r);
      last = b;
      record(mt, resolve(d, w, eleven(FIELDS[fieldFor(mt)], k), mt.level, false, r));
    }
    // the ball in play is dropped, not counted twice
    if (play.current) play.current.stage = "done";
    setAiming(false);
    paused.current = false;
    setCall(null);
    setRun(null);
    drawBoard();
    show();
    afterInnings();
  };

  const prepare = async (st: Setting) => {
    sound.unlock();
    sound.click();
    if (isPhone()) full.enter();
    setSet(st);
    setting.current = st;
    setFailed(null);
    setLoading(true);
    try {
      all.current = await loadAll(st.venue, isLite());
      setting.current = st;
      match.current = null;
      setM(null);
      setEnd(null);
      setToss("call");
      setSheet("toss");
      setScreen("match");
      sound.murmur(true);
    } catch (e) {
      if (import.meta.env.DEV) console.error(e);
      setFailed("Couldn't load the ground. Check your connection and try again.");
      full.exit();
    } finally {
      setLoading(false);
    }
  };

  const begin = (youFirst: boolean) => {
    const st = setting.current!;
    match.current = newMatch(st.you, st.them, st.overs, st.level, youFirst, st.knockout);
    totals.current.line = null;
    sixes.current = 0;
    rand.current = rng(seedNow());
    lastBowl.current = null;
    setKind((kindRef.current = bowlerKind(match.current)));
    shots.current = { you: [], cpu: [] };
    setSays(null);
    setPace(null);
    setSheet(null);
    show();
    dress();
    drawBoard();
    view.current?.warm();
    nextBall();
    senevi({ type: "start" });
  };

  const leave = () => {
    sound.murmur(false);
    full.exit();
    play.current = null;
    match.current = null;
    paused.current = false;
    setSheet(null);
    setCall(null);
    setHint(null);
    const st = setting.current;
    if (st?.tour) {
      setTourKind(st.tour);
      setTab("next");
      setScreen("tour");
    } else setScreen("menu");
  };

  const pause = (on: boolean) => {
    paused.current = on;
    setSheet(on ? "paused" : null);
  };
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;

  /* ----- the view and its loop ----- */
  useEffect(() => {
    if (screen !== "match") return;
    const a = all.current!;
    const lite = isLite();
    let v: View;
    try {
      v = new View(canvas.current!, lite);
    } catch {
      setFailed("This device can't show 3D games.");
      setScreen("menu");
      return;
    }
    view.current = v;
    v.setVenue(a.venue, a.ground);
    v.drawScreen({ a: "FLICK CRICKET", score: "TOSS", overs: "", line: setting.current?.title.toUpperCase() ?? "", colour: "#1b3fae" });
    const p = new Play(v, a.moves, {
      onMet: (o) => {
        const c = o.contact;
        if (youBat() && c) {
          const when = { perfect: "Perfect", good: "Good timing", early: "Too early", late: "Too late", miss: "Missed" }[c.timing];
          const text = c.timing === "miss" ? when : c.edge ? "Edged!" : `${strokeName(o)} · ${when}`;
          setTiming({ text, tone: c.timing === "perfect" ? "best" : c.timing === "good" ? "good" : "off", n: Date.now() });
        }
      },
      onLetGo: (b) => {
        setPace(`${Math.round(b.speed * 3.6)} km/h`);
        // the last ball's line is old news
        setSays(null);
      },
      onCall: (o) => {
        const mine = youBat();
        if (play.current?.d) setSays(talk(o, play.current.d.b));
        if (o.out) {
          setCall({ text: "OUT", sub: o.out[0].toUpperCase() + o.out.slice(1), tone: mine ? "bad" : "good" });
          senevi({ type: mine ? "cpuGood" : "playerGood" });
        } else if (o.six) {
          setCall({ text: "SIX", sub: "", tone: mine ? "good" : "bad" });
          senevi({ type: mine ? "playerGood" : "cpuGood" });
        } else if (o.four) setCall({ text: "FOUR", sub: "", tone: mine ? "good" : "bad" });
        else if (o.wide) setCall({ text: "Wide", sub: "1 extra", tone: "plain" });
      },
      onDone: (o) => onDone.current(o),
    });
    play.current = p;
    if (import.meta.env.DEV)
      // for automated checks
      (window as unknown as { __fc: unknown }).__fc = { view: v, play: p, match };
    // sharpness: the screen's, stepped down while frames come too slowly
    let dpr = capDpr(lite ? 1.1 : 2);
    let w = 0;
    let h = 0;
    const c = canvas.current!;
    const fit = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      if (w && h) v.setSize(w, h, dpr);
    };
    // the page's own buttons can lie over the picture's top corner: ours go below them
    const clear = () => {
      const s = c.parentElement!;
      const r = s.getBoundingClientRect();
      const g = s.closest(".gp-stage")?.querySelector(".gp-float")?.getBoundingClientRect();
      const over = !s.closest(".is-full.fc-play") && g?.width && g.left < r.right && g.right > r.right - 180 && g.bottom > r.top;
      s.style.setProperty("--clear", over ? `${Math.max(0, Math.round((g.bottom - r.top) / (r.width / s.offsetWidth || 1)))}px` : "0px");
    };
    clear();
    const clearing = window.setInterval(clear, 400);
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    fit();
    v.shoot(38, 9, 40, 0, 3, 0, 48, 1);
    let raf = 0;
    let last = performance.now();
    let n = 0;
    let slow = 0;
    let turn = 0;
    const map = radar.current!;
    const mg = map.getContext("2d")!;
    const looks = () => {
      const mt = match.current;
      const t = mt ? teamOf(current(mt).bat === "you" ? mt.them : mt.you) : null;
      return { field: t?.shirt ?? "#fff", ink: "#fff" };
    };
    let odd = false;
    let ran: typeof run = null;
    /** the bits of the picture's furniture that move every frame, without React */
    const overlay = () => {
      const mt = match.current;
      if (!mt || !p.men.length) return;
      const bat = current(mt).bat === "you";
      odd = !odd;
      if (odd) {
        const px = Math.round(map.clientWidth * Math.min(2, window.devicePixelRatio || 1));
        if (px && map.width !== px) map.width = map.height = px;
        if (px) drawRadar(mg, px, p, bat, looks());
      }
      const el = ring.current;
      if (el) {
        const left = p.toBat - MEET;
        const on = bat && mt.level !== "hard" && p.canSwing && p.d && left > -0.12;
        el.style.opacity = on ? "1" : "0";
        if (on && p.d) {
          const q = v.project(p.d.bat.x, Math.max(0.25, p.d.bat.y), HIT_Z);
          el.style.transform = `translate(${((q.x + 1) / 2) * w}px, ${((1 - q.y) / 2) * h}px)`;
          el.style.setProperty("--k", String(1 + Math.max(0, left) * 3.4));
          el.dataset.now = String(Math.abs(left) < 0.07);
        }
      }
      const bar = meter.current;
      if (bar) {
        const left = p.toRelease;
        const on = !bat && left < 1.3;
        bar.dataset.on = String(on);
        if (on) bar.style.setProperty("--x", `${Math.max(0, Math.min(100, 78 - ((left - IDEAL) / 1.14) * 78))}%`);
      }
      const k = p.runRisk;
      const next = k === null ? null : k < 0.2 ? "safe" : k < 0.55 ? "maybe" : "risky";
      if (next !== ran) setRun((ran = next));
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const gap = now - last;
      last = now;
      if (!w || !h || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0, gap / 1000));
      if (paused.current) return;
      const mt = match.current;
      if (!mt) {
        // slowly round the ground while the coin is in the air
        turn += dt * 0.05;
        v.shoot(Math.sin(turn + 0.7) * 46, 8, Math.cos(turn + 0.7) * 46, 0, 9, 0, 52, 0.05);
      } else {
        if (autoBall.current > 0 && p.stage === "wait" && !sheetRef.current) {
          autoBall.current -= dt;
          if (autoBall.current <= 0) p.bowl(cpuBowl(bowlerKind(mt), teamOf(mt.them).rating, mt.level, rand.current));
        }
        if (p.stage !== "done") p.update(dt);
      }
      overlay();
      v.frame(dt * p.slowmo);
      if (gap < 250) {
        n++;
        if (gap > 23) slow++;
        if (n >= 60) {
          if (slow > n * 0.35 && dpr > 0.8) {
            dpr = Math.max(0.8, Math.round((dpr - 0.25) * 4) / 4);
            fit();
          }
          n = slow = 0;
        }
      }
    };
    raf = requestAnimationFrame(frame);
    const away = () => {
      if (!sheetRef.current && match.current) pauseRef.current(true);
      sound.murmur(false);
    };
    const vis = () => (document.hidden ? away() : sound.murmur(true));
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.clearInterval(clearing);
      document.removeEventListener("visibilitychange", vis);
      sound.murmur(false);
      v.dispose();
      view.current = null;
      play.current = null;
    };
  }, [screen]);

  /* ----- flicking ----- */
  type Touch = { id: number; x: number; y: number; t: number; on: boolean; tm: number; mark: boolean; fired: boolean };
  const touch = useRef<Touch | null>(null);
  /** bat: which way, how hard */
  const swingFrom = (dx: number, dy: number, ms: number) => {
    const c = canvas.current!;
    const size = Math.min(c.clientHeight, c.clientWidth * 1.9);
    const len = Math.hypot(dx, dy) / size;
    const speed = len / Math.max(0.02, ms / 1000);
    const power = Math.max(0, Math.min(1, (speed - 0.25) / 1.65)) * 0.65 + Math.max(0, Math.min(1, (len - 0.03) / 0.22)) * 0.35;
    play.current?.hit({ dir: Math.atan2(dx, -dy), power, loft: power > 0.72 });
  };
  const bowlNow = () => {
    const p = play.current;
    if (!p || p.stage !== "wait" || !aiming) return;
    const r = rand.current;
    const k = kindRef.current;
    const T: BallType = BALLS[k][ballRef.current[k]];
    /** how well it was let go decides how near the mark it lands */
    const make = (err: number | null): Bowl => {
      const e = err === null ? 9 : Math.abs(err);
      const stray = e < 0.04 ? 0.3 : e < 0.1 ? 0.8 : e < 0.2 ? 1.4 : 1.9;
      const x = p.target.x + gauss(r) * 0.13 * stray;
      const z = p.target.z + gauss(r) * 0.42 * stray;
      const base = k === "pace" ? 36 : 22.5;
      return { kind: k, x: Math.max(-1, Math.min(1.2, x)), z: Math.max(-3, Math.min(8.1, z)), speed: base + T.speed + (e < 0.04 ? 1.2 : err === null ? -1.5 : 0) + gauss(r) * 0.4, swing: T.swing * (e < 0.1 ? 1.15 : 0.7), turn: T.turn * (e < 0.1 ? 1.1 : 0.7) + gauss(r) * 0.2 };
    };
    setAiming(false);
    setHint(null);
    setSays(null);
    sound.click();
    p.bowl(make(null), make);
  };
  const letGo = () => {
    const e = play.current?.tap() ?? null;
    if (e === null) return;
    const a = Math.abs(e);
    setTiming({ text: a < 0.04 ? "Perfect release" : a < 0.1 ? "Good release" : e < 0 ? "Too early" : "Too late", tone: a < 0.04 ? "best" : a < 0.1 ? "good" : "off", n: Date.now() });
  };
  const place = (cx: number, cy: number) => {
    const c = canvas.current!.getBoundingClientRect();
    const g = view.current?.groundAt(((cx - c.left) / c.width) * 2 - 1, 1 - ((cy - c.top) / c.height) * 2);
    if (g && play.current) play.current.target = { x: Math.max(-0.75, Math.min(1.0, g.x)), z: Math.max(-2.2, Math.min(7.9, g.z)) };
  };
  const down = (e: Ptr<HTMLCanvasElement>) => {
    if (touch.current || sheet) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    letGo();
    let mark = false;
    const p = play.current;
    if (aiming && p && view.current) {
      const c = canvas.current!.getBoundingClientRect();
      const q = view.current.project(p.target.x, 0, p.target.z);
      const d = Math.hypot(((q.x + 1) / 2) * c.width + c.left - e.clientX, ((1 - q.y) / 2) * c.height + c.top - e.clientY);
      mark = d < 64;
    }
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), on: false, tm: 0, mark, fired: false };
    draw(e, true);
  };
  /** the finger's path, drawn as it goes */
  const line = useRef("");
  const draw = (e: Ptr<HTMLCanvasElement>, start = false) => {
    const el = trail.current;
    if (!el || aiming) return;
    const c = canvas.current!.getBoundingClientRect();
    const q = `${(e.clientX - c.left).toFixed(0)},${(e.clientY - c.top).toFixed(0)}`;
    line.current = start ? q : `${line.current} ${q}`;
    el.setAttribute("points", line.current);
    el.dataset.on = "true";
  };
  const move = (e: Ptr<HTMLCanvasElement>) => {
    const s = touch.current;
    if (!s || s.id !== e.pointerId || s.fired) return;
    if (s.mark) {
      // hold the mark a little above the finger
      place(e.clientX, e.clientY - 26);
      return;
    }
    draw(e);
    const now = performance.now();
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.hypot(dx, dy) < 9) {
        // resting a finger isn't a flick: it starts when it moves
        if (now - s.t > 60) Object.assign(s, { x: e.clientX, y: e.clientY, t: now });
        return;
      }
      s.on = true;
      s.tm = Math.min(now, s.t + 60);
    }
    // enough of it seen: play the shot without waiting for the finger to lift
    if (!aiming && now - s.t > 95) {
      s.fired = true;
      swingFrom(dx, dy, now - s.t);
    }
  };
  const up = (e: Ptr<HTMLCanvasElement>) => {
    const s = touch.current;
    if (!s || s.id !== e.pointerId) return;
    touch.current = null;
    if (trail.current) trail.current.dataset.on = "false";
    if (s.mark || s.fired) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const ms = Math.max(16, performance.now() - s.t);
    const d = Math.hypot(dx, dy);
    if (d < 9) return;
    if (aiming) {
      if (-dy > 24) bowlNow();
    } else swingFrom(dx, dy, ms);
  };

  /* ----- keys ----- */
  const held = useRef({ l: false, r: false, u: false, d: false, s: false });
  const keyBowl = useRef(bowlNow);
  keyBowl.current = bowlNow;
  const keyTap = useRef(letGo);
  keyTap.current = letGo;
  const aimRef = useRef(aiming);
  aimRef.current = aiming;
  useEffect(() => {
    if (screen !== "match") return;
    const set = (e: KeyboardEvent, on: boolean) => {
      const H = held.current;
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") H.l = on;
      else if (k === "arrowright" || k === "d") H.r = on;
      else if (k === "arrowup" || k === "w") H.u = on;
      else if (k === "arrowdown" || k === "s") H.d = on;
      else if (k === "shift") H.s = on;
      else if (k === " " && on && !e.repeat && !sheetRef.current) {
        if (aimRef.current) keyBowl.current();
        else if (play.current && play.current.toRelease < Infinity) keyTap.current();
        else if (play.current?.runRisk != null) play.current.takeRun();
        else {
          const x = Number(H.r) - Number(H.l);
          const y = Number(H.d) - Number(H.u);
          play.current?.hit({ dir: x || y ? Math.atan2(x, -y || (x ? 0.25 : 1)) : 0, power: H.s ? 0.92 : 0.55, loft: H.s });
        }
      } else if (on && !e.repeat && (k === "p" || k === "escape") && match.current) {
        if (!sheetRef.current) pauseRef.current(true);
        else if (sheetRef.current === "paused" || sheetRef.current === "field") pauseRef.current(false);
        else return;
      } else return;
      if (sheetRef.current && k === " ") return;
      e.preventDefault();
      const p = play.current;
      if (on && aimRef.current && p && k.startsWith("arrow")) p.target = { x: Math.max(-0.75, Math.min(1, p.target.x + (Number(H.r) - Number(H.l)) * 0.09)), z: Math.max(-2.2, Math.min(7.9, p.target.z + (Number(H.u) - Number(H.d)) * 0.35)) };
    };
    const dn = (e: KeyboardEvent) => set(e, true);
    const upk = (e: KeyboardEvent) => set(e, false);
    window.addEventListener("keydown", dn);
    window.addEventListener("keyup", upk);
    return () => {
      window.removeEventListener("keydown", dn);
      window.removeEventListener("keyup", upk);
    };
  }, [screen]);

  /* ================= bits of page ================= */
  const soundButton = (
    <button
      type="button"
      className="fc-icon"
      onClick={() => {
        sound.unlock();
        sound.setMuted(!mute);
        setMute(!mute);
      }}
      aria-label={mute ? "Turn sound on" : "Turn sound off"}
    >
      {mute ? <VolumeX size={18} /> : <Volume2 size={18} />}
    </button>
  );
  const options = () => (
    <div className="fc-options">
      <div className="fc-seg" role="group" aria-label="Overs">
        <span>Overs</span>
        {[1, 2, 5, 10].map((o) => (
          <button key={o} type="button" aria-pressed={save.overs === o} onClick={() => keep({ ...save, overs: o })}>
            {o}
          </button>
        ))}
      </div>
      <div className="fc-seg" role="group" aria-label="Level">
        <span>Level</span>
        {LEVELS.map((l) => (
          <button key={l.id} type="button" aria-pressed={save.level === l.id} onClick={() => keep({ ...save, level: l.id })}>
            {l.name}
          </button>
        ))}
      </div>
    </div>
  );
  const oversOf = (i: Innings) => `${oversText(i.balls)} ov`;

  /* ================= the match ================= */
  if (screen === "match" && set) {
    const you = teamOf(set.you);
    const them = teamOf(set.them);
    const i = m ? current(m) : null;
    const side = i ? (i.bat === "you" ? you : them) : you;
    const other = side === you ? them : you;
    const mine = i?.bat === "you";
    const need = m && isChase(m) ? targetOf(m) - m.innings[1]!.runs : 0;
    const t = set.tour ? save.tours[set.tour] : undefined;
    const openField = () => {
      paused.current = true;
      setSheet("field");
    };
    const choosePlan = (k: Plan, own?: Spot[]) => {
      if (own) keep({ ...saveRef.current, field: own });
      planRef.current = k;
      setPlan(k);
      if (match.current) setMen(nine(match.current));
    };
    const closeField = () => {
      paused.current = false;
      setSheet(null);
      if (!mine && play.current?.stage === "wait") nextBall();
    };
    return (
      <div ref={root} className={`game-surface fc-surface fc-play${full.on ? " is-full" : ""}`}>
        <div className="fc-stage" data-fit-solid style={{ "--fc-a": side.shirt, "--fc-ink": side.ink, "--fc-b": other.shirt } as CSSProperties}>
          <canvas ref={canvas} className="fc-canvas" aria-label="Flick Cricket: the pitch" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (touch.current = null)} onContextMenu={(e) => e.preventDefault()} />
          <div className="fc-vignette" />
          <svg className="fc-trail" aria-hidden="true">
            <polyline ref={trail} data-on="false" />
          </svg>
          <span ref={ring} className="fc-ring" aria-hidden="true">
            <i />
            <b />
          </span>

          {m && i ? (
            <div className="fc-bug" aria-label="Score">
              <span className="fc-bug-side">{side.short}</span>
              <b className="fc-bug-score">
                {i.runs}
                <i>-{i.wickets}</i>
              </b>
              <span className="fc-bug-overs">
                <b>{oversText(i.balls)}</b>
                <small>of {m.overs}</small>
              </span>
              <span className="fc-bug-note">
                {need > 0 ? (
                  <>
                    <b>{need}</b> off <b>{ballsLeft(m)}</b>
                  </>
                ) : m.superOver ? (
                  "Super over"
                ) : (
                  <>
                    <small>v</small> {other.short}
                  </>
                )}
              </span>
              <span className="fc-over" aria-label="This over">
                {Array.from({ length: Math.max(6, i.over.length) }, (_, k) => i.over[k] ?? "").slice(-8).map((b, k) => (
                  <i key={k} data-b={b}>
                    {b === "0" ? "•" : b}
                  </i>
                ))}
              </span>
            </div>
          ) : null}
          <div className="fc-tools">
            {m ? (
              <button type="button" className="fc-icon" onClick={() => pause(true)} disabled={!!sheet} aria-label="Pause">
                <Pause size={18} />
              </button>
            ) : (
              soundButton
            )}
          </div>
          <button type="button" className="fc-radar" hidden={!m || !!sheet} onClick={openField} aria-label={mine ? "See the field" : "Set your field"}>
            <canvas ref={radar} />
            {!mine ? <span>Field</span> : null}
          </button>
          {m && i && !sheet ? (
            <div className="fc-left">
              {[i.striker, i.other].map((n, k) => (
                <span key={n} data-on={k === 0}>
                  <i>No. {n + 1}</i>
                  <b>{i.cards[n].runs}</b>
                  <small>{i.cards[n].balls}</small>
                </span>
              ))}
              {pace ? <span className="fc-kmh">{pace}</span> : null}
            </div>
          ) : null}

          {timing && !sheet ? (
            <span key={timing.n} className="fc-timing" data-tone={timing.tone} aria-live="polite">
              {timing.text}
            </span>
          ) : null}
          {call && !sheet ? (
            <div key={call.text + (i?.balls ?? 0)} className="fc-call" data-tone={call.tone} role="status">
              <b>{call.text}</b>
              {call.sub ? <small>{call.sub}</small> : null}
            </div>
          ) : null}
          {m && i && !sheet ? (
            <div className="fc-foot">
              {hint ? <p className="fc-hint">{hint}</p> : says ? <p className="fc-says">{says}</p> : null}
              {run && mine ? (
                <button type="button" className="fc-run" data-risk={run} onClick={() => play.current?.takeRun()}>
                  <b>Run</b>
                  <small>{run === "safe" ? "Safe" : run === "maybe" ? "Tight" : "Risky"}</small>
                </button>
              ) : null}
              {!mine ? (
                <div ref={meter} className="fc-meter" data-on="false" aria-hidden="true">
                  <span>Tap in the green</span>
                  <div>
                    <i />
                    <b />
                  </div>
                </div>
              ) : null}
              {!mine && aiming ? (
                <div className="fc-bowl">
                  <div className="fc-bowl-top">
                    <span className="fc-tabs" role="group" aria-label="Bowler">
                      {(["pace", "spin"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={kind === k}
                          onClick={() => {
                            setKind(k);
                            kindRef.current = k;
                            nextBall();
                          }}
                        >
                          {k === "pace" ? "Pace" : "Spin"}
                        </button>
                      ))}
                    </span>
                    <small>{BALLS[kind][ball[kind]].note}</small>
                  </div>
                  <div className="fc-balls" role="group" aria-label="Ball">
                    {BALLS[kind].map((b, n) => (
                      <button key={b.id} type="button" aria-pressed={ball[kind] === n} onClick={() => setBall({ ...ball, [kind]: n })}>
                        {b.name}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="fc-btn fc-btn-main" onClick={bowlNow}>
                    Bowl
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {sheet === "field" && m ? (
            <div className="fc-over-sheet">
              <div className="fc-card fc-card-field" role="dialog" aria-label="The field">
                <h3>{mine ? `${them.name}'s field` : "Set your field"}</h3>
                {!mine ? (
                  <div className="fc-tabs">
                    {(
                      [
                        ["auto", "Auto"],
                        ["attack", "Attack"],
                        ["ring", "Balanced"],
                        ["spread", "Defend"],
                        ["own", "My own"],
                      ] as const
                    ).map(([k, n]) => (
                      <button key={k} type="button" aria-pressed={plan === k} onClick={() => choosePlan(k)}>
                        {n}
                      </button>
                    ))}
                  </div>
                ) : null}
                <FieldMap men={men} youBat={!!mine} colour={mine ? them.shirt : you.shirt} ink="#fff" onMove={mine ? undefined : (x) => choosePlan("own", x)} />
                <p>{mine ? "You are at the bottom, looking up the pitch." : `Drag anyone to move them. ${deepCount(men)}.`}</p>
                <button type="button" className="fc-btn fc-btn-main" onClick={closeField}>
                  Back to the match
                </button>
              </div>
            </div>
          ) : null}

          {sheet === "toss" ? (
            <div className="fc-over-sheet">
              <div className="fc-card" role="dialog" aria-label="Toss">
                <Versus a={you} b={them} title={set.title} />
                {toss === "call" ? (
                  <>
                    <p>Call the toss.</p>
                    <div className="fc-row">
                      {["Heads", "Tails"].map((h) => (
                        <button
                          key={h}
                          type="button"
                          className="fc-btn fc-btn-main"
                          onClick={() => {
                            sound.coin();
                            setToss(Math.random() < 0.5 ? "choose" : "lost");
                          }}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  </>
                ) : toss === "choose" ? (
                  <>
                    <p>You won the toss.</p>
                    <div className="fc-row">
                      <button type="button" className="fc-btn fc-btn-main" onClick={() => begin(true)}>
                        Bat first
                      </button>
                      <button type="button" className="fc-btn" onClick={() => begin(false)}>
                        Bowl first
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>
                      {them.name} won the toss and will {set.them.charCodeAt(0) % 2 ? "bowl" : "bat"} first.
                    </p>
                    <button type="button" className="fc-btn fc-btn-main" onClick={() => begin(set.them.charCodeAt(0) % 2 === 1)}>
                      <PlayIcon size={16} /> Start
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : null}

          {sheet === "break" && m && i ? (
            <div className="fc-over-sheet">
              <div className="fc-card" role="dialog" aria-label="Innings over">
                {m.innings[1] ? (
                  <>
                    <h3>Scores level</h3>
                    <p>It goes to a super over: one over each, two wickets. The side that batted second goes first.</p>
                  </>
                ) : (
                  <>
                    <div className="fc-strip">
                      <Shirt team={side} size={52} />
                      <span>
                        <small>{side.name}</small>
                        <b>
                          {i.runs}-{i.wickets}
                        </b>
                      </span>
                      <em>{oversOf(i)}</em>
                    </div>
                    <div className="fc-split">
                      <Wagon shots={shots.current[i.bat]} />
                      <Scorecard inn={i} />
                    </div>
                    <p>
                      <b>{mine ? them.name : "You"}</b> need <b>{i.runs + 1}</b> to win from {m.overs * 6} balls.
                    </p>
                  </>
                )}
                <button
                  type="button"
                  className="fc-btn fc-btn-main"
                  onClick={() => {
                    if (m.innings[1] && !totals.current.line) totals.current.line = mainScore(match.current!);
                    shots.current[(m.innings[1] ? m.innings[1].bat === "you" : !mine) ? "you" : "cpu"] = [];
                    goOn();
                  }}
                >
                  <PlayIcon size={16} /> {(m.innings[1] ? m.innings[1].bat !== "you" : mine) ? "Bowl" : "Bat"}
                </button>
              </div>
            </div>
          ) : null}

          {sheet === "result" && m && end ? (
            <div className="fc-over-sheet">
              <div className="fc-card" role="dialog" aria-label="Result" data-won={end.won}>
                {t?.champion === set.you ? (
                  <p className="fc-title">
                    <Trophy size={34} /> {TOUR_NAME[t.kind]} champions
                  </p>
                ) : null}
                <h3>{end.won === "you" ? "You win!" : end.won === "cpu" ? `${them.name} win` : "Match tied"}</h3>
                {end.won !== "tie" ? <p>{end.text}</p> : null}
                {m.innings.map((x, k) =>
                  x ? (
                    <div className="fc-strip" key={k}>
                      <Shirt team={x.bat === "you" ? you : them} size={40} />
                      <span>
                        <small>{(x.bat === "you" ? you : them).name}</small>
                        <b>
                          {x.runs}-{x.wickets}
                        </b>
                      </span>
                      <em>{oversOf(x)}</em>
                    </div>
                  ) : null,
                )}
                {shots.current.you.length ? (
                  <div className="fc-split">
                    <Wagon shots={shots.current.you} />
                    <Scorecard inn={m.innings.find((x) => x?.bat === "you")!} />
                  </div>
                ) : null}
                <p className="fc-points">
                  <b>{end.score}</b> points {end.best ? <em>New best</em> : null}
                  {shop.signedIn ? <small>+{end.xp} XP</small> : null}
                </p>
                <div className="fc-row">
                  <button type="button" className="fc-btn fc-btn-main" onClick={leave}>
                    {set.tour ? "Continue" : "Menu"}
                  </button>
                  {!set.tour ? (
                    <button
                      type="button"
                      className="fc-btn"
                      onClick={() => {
                        match.current = null;
                        setM(null);
                        setEnd(null);
                        setToss("call");
                        setSheet("toss");
                      }}
                    >
                      Play again
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {sheet === "paused" || sheet === "leave" ? (
            <div className="fc-over-sheet">
              <div className="fc-card" role="dialog" aria-label="Paused">
                {sheet === "paused" ? (
                  <>
                    <div className="fc-card-head">
                      <h3>Paused</h3>
                      {soundButton}
                    </div>
                    {i ? <Scorecard inn={i} /> : null}
                    <div className="fc-col">
                      <button type="button" className="fc-btn fc-btn-main" onClick={() => pause(false)}>
                        <PlayIcon size={16} /> Resume
                      </button>
                      <button type="button" className="fc-btn" onClick={simulate}>
                        <FastForward size={16} /> Skip to the end of this innings
                      </button>
                      <button type="button" className="fc-btn" onClick={() => setSheet("leave")}>
                        Leave the match
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3>Leave the match?</h3>
                    <p>{set.tour ? "This match will start again from the toss. Your tournament is kept." : "This match won't be kept."}</p>
                    <div className="fc-row">
                      <button type="button" className="fc-btn fc-btn-main" onClick={() => setSheet("paused")}>
                        Stay
                      </button>
                      <button type="button" className="fc-btn" onClick={leave}>
                        Leave
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  /* ================= choosing a side ================= */
  if (screen === "pick") {
    const list = picking.kind === "world" ? NATIONS : CITIES;
    const choosingRival = picking.quick && picking.you;
    const usual = save.team[picking.kind];
    const now = teamOf(list.some((t) => t.id === picked) && picked !== picking.you ? picked! : choosingRival ? list.find((t) => t.id !== picking.you)!.id : usual);
    const go = () => {
      sound.unlock();
      sound.click();
      const id = now.id;
      if (picking.quick) {
        if (!picking.you) setPicking({ ...picking, you: id });
        else void prepare({ you: picking.you, them: id, overs: save.overs, level: save.level, venue: picking.kind === "world" ? "day" : "night", knockout: false, tour: null, title: "Quick match" });
        return;
      }
      const t = newTour(picking.kind, id, save.overs, save.level, seedNow());
      keep({ ...save, team: { ...save.team, [picking.kind]: id }, tours: { ...save.tours, [picking.kind]: t } });
      setTourKind(picking.kind);
      setTab("next");
      setScreen("tour");
    };
    return (
      <div ref={root} className="game-surface fc-surface">
        <div className="fc-panel">
          <header className="fc-head">
            <button type="button" className="fc-icon" onClick={() => (choosingRival ? setPicking({ ...picking, you: null }) : setScreen("menu"))} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
            <h2>{choosingRival ? "Pick your rival" : "Pick your side"}</h2>
          </header>
          {picking.quick && !picking.you ? (
            <div className="fc-tabs">
              {(["world", "league"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={picking.kind === k} onClick={() => setPicking({ kind: k, quick: true, you: null })}>
                  {k === "world" ? "Countries" : "Cities"}
                </button>
              ))}
            </div>
          ) : null}
          <div className="fc-choice" style={{ "--fc-a": now.shirt, "--fc-b": now.second } as CSSProperties}>
            <Shirt team={now} size={76} />
            <span>
              <b>{now.name}</b>
              <small>Strength {now.rating}</small>
              <i role="presentation">
                <u style={{ width: `${(now.rating - 50) * 2.2}%` }} />
              </i>
            </span>
            <button type="button" className="fc-btn fc-btn-main" disabled={loading} onClick={go}>
              {loading ? "Loading…" : choosingRival ? "Play" : "Next"} {loading ? null : <ChevronRight size={18} />}
            </button>
          </div>
          {!choosingRival ? options() : null}
          <ul className="fc-teams">
            {list.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  disabled={loading || t.id === picking.you}
                  aria-pressed={now.id === t.id}
                  onClick={() => {
                    sound.click();
                    setPicked(t.id);
                  }}
                >
                  <Shirt team={t} size={54} />
                  <b>{t.name}</b>
                </button>
              </li>
            ))}
          </ul>
          {failed ? <p className="fc-sub fc-bad">{failed}</p> : null}
        </div>
      </div>
    );
  }

  /* ================= a competition ================= */
  const tour = save.tours[tourKind];
  if (screen === "tour" && tour) {
    const you = teamOf(tour.you);
    const g = tour.champion ? null : yourGame(tour);
    const rd = tour.rounds[tour.at];
    const rival = g ? teamOf(g.a === tour.you ? g.b : g.a) : null;
    const done = tour.rounds.filter((r) => r.games.some((x) => x.win));
    const mineAt = groupOf(tour, tour.you);
    const groups = tour.kind === "world" ? [mineAt, ...tour.groups.map((_, i) => i).filter((i) => i !== mineAt)] : [0];
    const start = () => void prepare({ you: tour.you, them: rival!.id, overs: tour.overs, level: tour.level, venue: tour.kind === "world" ? (rd.ko ? "night" : "day") : tour.at % 3 === 2 ? "day" : "night", knockout: rd.ko, tour: tour.kind, title: `${TOUR_NAME[tour.kind]} · ${rd.name}` });
    const again = () => {
      setPicking({ kind: tour.kind, quick: false, you: null });
      setPicked(null);
      setScreen("pick");
    };
    return (
      <div ref={root} className="game-surface fc-surface">
        <div className="fc-panel">
          <header className="fc-head">
            <button type="button" className="fc-icon" onClick={() => setScreen("menu")} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
            <h2>{TOUR_NAME[tour.kind]}</h2>
            <Shirt team={you} size={40} />
          </header>
          <div className="fc-tabs">
            {(
              [
                ["next", tour.champion ? "Result" : "Next match"],
                ["table", tour.kind === "world" ? "Groups" : "Table"],
                ["results", "Results"],
              ] as const
            ).map(([k, n]) => (
              <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>
                {n}
              </button>
            ))}
          </div>
          {tab === "next" ? (
            g && rival && rd ? (
              <div className="fc-next">
                <Versus a={you} b={rival} title={rd.name} />
                <p className="fc-sub">
                  {tour.overs} over{tour.overs === 1 ? "" : "s"} each · {LEVELS.find((l) => l.id === tour.level)?.name}
                </p>
                <button type="button" className="fc-btn fc-btn-main fc-btn-big" disabled={loading} onClick={start}>
                  <PlayIcon size={18} /> {loading ? "Opening the ground…" : "Play"}
                </button>
                {failed ? <p className="fc-sub fc-bad">{failed}</p> : null}
              </div>
            ) : (
              <div className="fc-next">
                <Trophy size={52} color="#ffc72e" />
                <h3>{tour.champion === tour.you ? "Champions!" : `${teamOf(tour.champion ?? tour.you).name} are champions`}</h3>
                {tour.champion !== tour.you ? <p>{you.name} went out in the {tour.out}.</p> : <p>{you.name} win the {TOUR_NAME[tour.kind]}.</p>}
                <button type="button" className="fc-btn fc-btn-main" onClick={again}>
                  Play it again
                </button>
              </div>
            )
          ) : null}
          {tab === "next" && tour.kind === "world" && !rd?.ko && !tour.champion ? <Table tour={tour} k={mineAt} /> : null}
          {tab === "table" ? (
            <div className="fc-tables">
              {groups.map((k) => (
                <Table key={k} tour={tour} k={k} />
              ))}
            </div>
          ) : null}
          {tab === "results" ? (
            done.length ? (
              <div className="fc-results">
                {[...done].reverse().map((r) => (
                  <section key={r.name}>
                    <h3>{r.name}</h3>
                    {r.games
                      .filter((x) => x.win)
                      .sort((a, b) => Number(isMine(b, tour)) - Number(isMine(a, tour)))
                      .map((x) => (
                        <p key={x.a + x.b} data-me={isMine(x, tour)}>
                          <span data-w={x.win === x.a}>
                            {teamOf(x.a).name}{" "}
                            <b>
                              {x.sa?.runs}-{x.sa?.wkts}
                            </b>
                          </span>
                          <span data-w={x.win === x.b}>
                            {teamOf(x.b).name}{" "}
                            <b>
                              {x.sb?.runs}-{x.sb?.wkts}
                            </b>
                          </span>
                        </p>
                      ))}
                  </section>
                ))}
              </div>
            ) : (
              <p className="fc-sub">No matches played yet.</p>
            )
          ) : null}
        </div>
      </div>
    );
  }

  /* ================= the menu ================= */
  const modes: { kind: Kind; name: string; sub: string; show: string[] }[] = [
    { kind: "world", name: "World Cup", sub: "20 countries", show: ["aus", "ind", "eng"] },
    { kind: "league", name: LEAGUE_NAME, sub: "10 Indian cities", show: ["che", "mum", "kol"] },
  ];
  const openPick = (kind: Kind, quick: boolean) => {
    sound.unlock();
    sound.click();
    setFailed(null);
    setPicked(null);
    setPicking({ kind, quick, you: null });
    setScreen("pick");
  };
  return (
    <div ref={root} className="game-surface fc-surface">
      <div className="fc-panel">
        <div className="fc-hero" style={{ backgroundImage: `url(${posterUrl})` }}>
          <h2>
            Flick <br />
            Cricket
          </h2>
          <span className="fc-hero-tools">{soundButton}</span>
        </div>
        <div className="fc-modes">
          {modes.map((x) => {
            const t = save.tours[x.kind];
            const on = t && !t.champion;
            const show = on ? [t.you] : x.show;
            return (
              <div key={x.kind} className="fc-mode" data-kind={x.kind}>
                <button
                  type="button"
                  className="fc-mode-main"
                  onClick={() => {
                    if (!on) return openPick(x.kind, false);
                    sound.unlock();
                    sound.click();
                    setFailed(null);
                    setTourKind(x.kind);
                    setTab("next");
                    setScreen("tour");
                  }}
                >
                  <span className="fc-mode-shirts">
                    {show.map((id) => (
                      <Shirt key={id} team={teamOf(id)} size={on ? 74 : 62} />
                    ))}
                  </span>
                  <b>{x.name}</b>
                  <small>{on ? t.rounds[t.at]?.name : x.sub}</small>
                  <em>
                    {on ? "Continue" : "Play"} <ChevronRight size={16} />
                  </em>
                </button>
                {save.titles[x.kind] ? (
                  <span className="fc-mode-cups" aria-label={`${save.titles[x.kind]} won`}>
                    <Trophy size={13} /> {save.titles[x.kind]}
                  </span>
                ) : null}
                {on ? (
                  <button type="button" className="fc-mode-new" onClick={() => openPick(x.kind, false)} aria-label={`Start a new ${x.name}`}>
                    <RotateCcw size={15} />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        <button type="button" className="fc-btn fc-btn-wide" onClick={() => openPick("world", true)}>
          <Users size={17} /> Quick match
        </button>
        {failed ? <p className="fc-sub fc-bad">{failed}</p> : null}
        {save.played ? (
          <p className="fc-sub">
            Played {save.played} · Won {save.won} · Top score {save.best.runs} · Best {save.best.score} points
          </p>
        ) : (
          <p className="fc-sub">You bat and bowl with a flick. {SENEVI_NAME} plays for the other side.</p>
        )}
      </div>
    </div>
  );
}

const isMine = (f: Fixture, t: Tour) => f.a === t.you || f.b === t.you;

function Versus({ a, b, title }: { a: Team; b: Team; title: string }) {
  return (
    <div className="fc-vs" style={{ "--fc-a": a.shirt, "--fc-b": b.shirt } as CSSProperties}>
      <small>{title}</small>
      <span>
        <Shirt team={a} size={92} />
        <b>{a.name}</b>
        <i>You</i>
      </span>
      <span>
        <Shirt team={b} size={92} />
        <b>{b.name}</b>
        <i>
          <SeneviIcon size={13} /> {SENEVI_NAME}
        </i>
      </span>
    </div>
  );
}

function Table({ tour, k }: { tour: Tour; k: number }) {
  return (
    <table className="fc-table">
      <thead>
        <tr>
          <th>{tour.kind === "world" ? `Group ${"ABCD"[k]}` : "Side"}</th>
          <th>P</th>
          <th>W</th>
          <th>L</th>
          <th>NRR</th>
          <th>Pts</th>
        </tr>
      </thead>
      <tbody>
        {table(tour, k).map((r, n) => (
          <tr key={r.id} data-me={r.id === tour.you} data-in={n < (tour.kind === "world" ? 2 : 4)}>
            <td>
              <Shirt team={teamOf(r.id)} size={26} /> {teamOf(r.id).name}
            </td>
            <td>{r.p}</td>
            <td>{r.w}</td>
            <td>{r.l}</td>
            <td>
              {nrr(r) >= 0 ? "+" : "−"}
              {Math.abs(nrr(r)).toFixed(2)}
            </td>
            <td>
              <b>{r.pts}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
