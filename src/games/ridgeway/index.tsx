/* Ridgeway: a hill-driving game. 30 levels in three worlds, or an endless road whose distance
   goes to the leaderboard. React runs the menus, the garage and the arrow buttons; a drive (run.ts) and
   its drawing (render.ts) run in one animation loop that never re-renders React. */
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, Coins, Fuel, Infinity as Endless, Lock, Pause, Play, RotateCcw, Star, Volume2, VolumeX } from "lucide-react";
import type { GameProps } from "../index";
import { DEFAULT_VEHICLE, LEVELS_PER_WORLD, LEVEL_COUNT, MAX_UPGRADE, UPGRADES, VEHICLES, WORLDS, levelSpec, starsFor, tuned, upgradeCost, xpForEndless, xpForLevel, type UpgradeKey } from "./config";
import { Run, type EndReason, type Mode, type RunEvent } from "./run";
import { drawRun, drawScene, pace, quality } from "./render";
import { loadDrive } from "./art";
import * as sound from "./sound";
import { levelOpen, load, noUpgrades, store, worldOpen, type Save } from "./save";
import VehiclePreview from "./VehiclePreview";
import { isPhone, useImmersive } from "../useImmersive";
import { GameShopButton } from "../gameShop";
import { useShop } from "../../lib/shop";
import { isLite } from "../../lib/perf";
import "./ridgeway.css";

type Screen = "menu" | "garage" | "drive";
type Phase = "driving" | "paused" | "over";
type Result = { why: EndReason; mode: Mode; metres: number; time: number; par: number; coins: number; bonus: number; frac: number; stars: number; flips: number; best: boolean; xp: number };

const WHY: Record<EndReason, string> = { finish: "Finished!", crash: "Crashed!", fuel: "Out of fuel", stuck: "Stuck on your roof" };
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const newSeed = () => 1 + Math.floor(Math.random() * 2_000_000_000);
/** change the text in place: swapping the node makes the game page measure the whole game again */
function write(el: HTMLElement | null, text: string) {
  const n = el?.firstChild;
  if (n && n.nodeValue !== text) n.nodeValue = text;
}
const padsUp = () => ({ gas: false, brake: false, up: false, down: false, kGas: false, kBrake: false, kUp: false, kDown: false });

export default function RidgewayGame({ onFinish }: GameProps) {
  const shop = useShop();
  const root = useRef<HTMLDivElement>(null);
  const full = useImmersive(root, "landscape");
  const [screen, setScreen] = useState<Screen>("menu");
  const [tab, setTab] = useState<"levels" | "endless">("levels");
  const [phase, setPhase] = useState<Phase>("driving");
  const [save, setSave] = useState<Save>(load);
  const [world, setWorld] = useState(() => {
    const next = save.stars.findIndex((v) => v === 0);
    return next < 0 ? 0 : Math.floor(next / LEVELS_PER_WORLD);
  });
  const [ready, setReady] = useState(false);
  const [mute, setMute] = useState(sound.isMuted);
  const [result, setResult] = useState<Result | null>(null);

  const equipped = shop.equippedIn("rw_vehicle") ?? DEFAULT_VEHICLE;
  const vehicle = VEHICLES[equipped] ? equipped : DEFAULT_VEHICLE;
  const ups = save.up[vehicle] ?? noUpgrades();

  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<Run | null>(null);
  const phaseRef = useRef<Phase>("driving");
  const saveRef = useRef(save);
  const keep = useCallback((s: Save) => {
    saveRef.current = s;
    store(s);
    setSave(s);
  }, []);
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
    if (p !== "driving") sound.stopEngine();
  };

  // gauges, written straight from the loop
  const fuelBar = useRef<HTMLElement>(null);
  const coinText = useRef<HTMLSpanElement>(null);
  const distText = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const pads = useRef(padsUp());

  // the pictures for the chosen world and vehicle, behind the menu
  useEffect(() => {
    let here = true;
    setReady(false);
    void loadDrive(world, vehicle).then(() => here && setReady(true));
    return () => {
      here = false;
    };
  }, [world, vehicle]);

  const starts = useRef(0);
  const start = (mode: Mode) => {
    sound.unlock();
    sound.play("click", 0.5);
    if (isPhone()) full.enter(); // (real full screen needs this tap)
    const turn = ++starts.current;
    const where = mode.kind === "level" ? levelSpec(mode.index).world : mode.world;
    void loadDrive(where, vehicle).then(() => {
      if (turn !== starts.current) return; // tapped twice, or left meanwhile
      pads.current = padsUp();
      run.current = new Run(mode, tuned(VEHICLES[vehicle], ups), isLite(), (e: RunEvent, v?: number) => sound.sfx(e, v));
      if (import.meta.env.DEV) (window as unknown as { __ridgeway: Run }).__ridgeway = run.current; // for automated checks
      setResult(null);
      go("driving");
      setScreen("drive");
    });
  };

  /** the drive is over: bank coins, stars, best distance and XP */
  const settle = (r: Run) => {
    const s = structuredClone(saveRef.current);
    const why = r.ended!;
    const frac = r.coinTotal ? r.coinsTaken / r.coinTotal : 0;
    const out: Result = { why, mode: r.mode, metres: r.distance, time: r.time, par: r.par, coins: r.coins, bonus: 0, frac, stars: 0, flips: r.flips, best: false, xp: 0 };
    if (r.mode.kind === "level") {
      const i = r.mode.index;
      const before = s.stars[i];
      out.stars = starsFor(why === "finish", r.time, frac, r.par);
      if (out.stars > 0) {
        out.xp = xpForLevel(out.stars, before === 0);
        out.bonus = before === 0 ? 100 + i * 15 : 25;
        // the next level may be in a new world: fetch its pictures while the result shows
        if (i + 1 < LEVEL_COUNT) void loadDrive(levelSpec(i + 1).world, vehicle);
      }
      s.stars[i] = Math.max(before, out.stars);
    } else {
      const w = r.mode.world;
      out.best = r.distance > s.best[w];
      s.best[w] = Math.max(s.best[w], r.distance);
      out.bonus = Math.floor(r.distance / 10);
      out.xp = xpForEndless(r.distance);
    }
    s.coins += out.coins + out.bonus;
    keep(s);
    setResult(out);
    go("over");
    if (out.xp > 0 && shop.signedIn) void shop.awardXp("ridgeway", out.xp);
    if (r.mode.kind === "endless" && r.distance > 0) onFinish(r.distance);
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;

  /** coins picked up before quitting or restarting are kept */
  const bankPartial = () => {
    const r = run.current;
    if (r && phaseRef.current !== "over" && r.coins > 0) keep({ ...saveRef.current, coins: saveRef.current.coins + r.coins });
  };
  const leave = (to: Screen = "menu") => {
    starts.current++;
    bankPartial();
    run.current = null;
    sound.stopEngine();
    full.exit();
    if (to === "menu" && result?.mode.kind === "level") setWorld(levelSpec(result.mode.index).world);
    setScreen(to);
  };

  // a phone always drives full screen
  const { enter } = full;
  useEffect(() => {
    if (screen === "drive" && isPhone()) enter();
  }, [screen, enter]);

  /* ----- the loop ----- */
  useEffect(() => {
    if (screen !== "drive") return;
    const c = canvas.current!;
    const g = c.getContext("2d", { alpha: false })!;
    let w = 0;
    let h = 0;
    const fit = () => {
      const d = quality();
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = Math.max(1, Math.round(w * d));
      c.height = Math.max(1, Math.round(h * d));
      c.dataset.dpr = String(d);
      if (run.current && w && h) drawRun(g, run.current, vehicle, w, h);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    fit();
    let raf = 0;
    let last = performance.now();
    let gauge = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const gap = now - last;
      const dt = Math.min(0.05, Math.max(0, gap / 1000));
      last = now;
      const r = run.current;
      if (!r || phaseRef.current !== "driving" || !w || !h) return;
      const p = pads.current;
      r.gas = p.gas || p.kGas;
      r.brake = p.brake || p.kBrake;
      r.tilt = (Number(p.up || p.kUp) - Number(p.down || p.kDown)) as -1 | 0 | 1;
      r.update(dt);
      drawRun(g, r, vehicle, w, h);
      if (pace(gap)) fit();
      const car = r.car;
      const spin = Math.max(Math.abs(car.wheels[0].spin), Math.abs(car.wheels[1].spin)) * car.spec.wheelR;
      if (!r.ended) sound.engine(spin / car.spec.vmax, car.throttle);
      else sound.stopEngine();
      gauge -= dt;
      if (gauge <= 0) {
        gauge = 0.1;
        const f = car.fuel / car.spec.fuel;
        if (fuelBar.current) {
          fuelBar.current.style.transform = `scaleX(${f.toFixed(3)})`;
          fuelBar.current.dataset.low = String(f < 0.2);
        }
        write(coinText.current, r.coins.toLocaleString());
        write(distText.current, `${r.distance.toLocaleString()} m`);
        if (track.current && r.length) track.current.style.setProperty("--at", String(Math.min(1, r.far / r.length)));
      }
      if (r.ended && r.endT > (r.ended === "crash" ? 2.4 : 1.4)) settleRef.current(r);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      sound.stopEngine();
    };
  }, [screen, vehicle]);

  /* ----- keys, and pausing when the window loses focus ----- */
  useEffect(() => {
    if (screen !== "drive") return;
    const set = (e: KeyboardEvent, v: boolean) => {
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === "d") pads.current.kGas = v;
      else if (k === "arrowleft" || k === "a") pads.current.kBrake = v;
      else if (k === "arrowup" || k === "w") pads.current.kUp = v;
      else if (k === "arrowdown" || k === "s") pads.current.kDown = v;
      else if (v && !e.repeat && (k === "p" || k === "escape") && phaseRef.current !== "over") go(phaseRef.current === "paused" ? "driving" : "paused");
      else return;
      e.preventDefault();
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const away = () => {
      pads.current = padsUp();
      if (phaseRef.current === "driving") go("paused");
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

  /** one of the four arrow controls */
  const pad = (which: "gas" | "brake" | "up" | "down", label: string, Arrow: typeof ArrowUp) => {
    const off = () => {
      pads.current[which] = false;
    };
    return (
      <button
        type="button"
        className={`rw-pad rw-pad-${which}`}
        onPointerDown={(e) => {
          e.preventDefault();
          pads.current[which] = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={off}
        onPointerCancel={off}
        onLostPointerCapture={off}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Arrow size={30} strokeWidth={3} aria-hidden="true" />
        <span>{label}</span>
      </button>
    );
  };

  const soundButton = (
    <button
      type="button"
      className="rw-icon"
      onClick={() => {
        sound.setMuted(!mute);
        setMute(!mute);
      }}
      aria-label={mute ? "Turn sound on" : "Turn sound off"}
    >
      {mute ? <VolumeX size={18} /> : <Volume2 size={18} />}
    </button>
  );
  const purse = (
    <span className="rw-purse" title="Ridgeway coins, earned by driving">
      <Coins size={16} aria-hidden="true" /> {save.coins.toLocaleString()}
    </span>
  );
  const stars = (n: number, size = 14) => (
    <span className="rw-stars" role="img" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <Star key={i} size={size} className={i < n ? "on" : ""} aria-hidden="true" />
      ))}
    </span>
  );

  /* ================= the drive ================= */
  if (screen === "drive") {
    const mode = run.current?.mode;
    const r = result;
    const won = r?.mode.kind === "level" && r.stars > 0;
    return (
      <div ref={root} className={`game-surface rw-surface rw-drive${full.on ? " is-full" : ""}`}>
        <div className="rw-stage">
          <canvas ref={canvas} className="rw-canvas" aria-label="Ridgeway road" />
          <div className="rw-hud">
            <span className="rw-chip">
              <Coins size={16} aria-hidden="true" /> <span ref={coinText}>0</span>
            </span>
            {mode?.kind === "level" ? (
              <span className="rw-track" ref={track} aria-hidden="true">
                <i />
                <b />
              </span>
            ) : null}
            <span className="rw-chip" ref={distText}>
              0 m
            </span>
            <span className="rw-fuel">
              <Fuel size={16} aria-label="Fuel" />
              <span>
                <i ref={fuelBar} />
              </span>
            </span>
          </div>
          <div className="rw-tools">
            <button type="button" className="rw-icon" onClick={() => go(phase === "paused" ? "driving" : "paused")} disabled={phase === "over"} aria-label={phase === "paused" ? "Resume" : "Pause"}>
              {phase === "paused" ? <Play size={18} /> : <Pause size={18} />}
            </button>
            {soundButton}
          </div>
          <div className="rw-foot">
            <div>
              {pad("up", "Nose up", ArrowUp)}
              {pad("down", "Nose down", ArrowDown)}
            </div>
            <div>
              {pad("brake", "Brake", ArrowLeft)}
              {pad("gas", "Gas", ArrowRight)}
            </div>
          </div>

          {phase === "paused" ? (
            <div className="rw-over" role="dialog" aria-label="Paused">
              <div className="rw-card">
                <h3>Paused</h3>
                <div className="rw-row">
                  <button type="button" className="rw-btn rw-btn-main" onClick={() => go("driving")}>
                    <Play size={16} /> Resume
                  </button>
                  <button
                    type="button"
                    className="rw-btn"
                    onClick={() => {
                      bankPartial();
                      if (mode) start(mode);
                    }}
                  >
                    <RotateCcw size={16} /> Restart
                  </button>
                  <button type="button" className="rw-btn" onClick={() => leave()}>
                    Menu
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {phase === "over" && r ? (
            <div className="rw-over" role="dialog" aria-live="assertive">
              <div className="rw-card">
                <h3>{won && r.mode.kind === "level" ? `Level ${r.mode.index + 1} finished` : WHY[r.why]}</h3>
                {won ? (
                  <>
                    {stars(r.stars, 34)}
                    <p className="rw-sub">
                      {clock(r.time)} · {Math.round(r.frac * 100)}% of the coins
                    </p>
                    {r.stars < 3 ? <p className="rw-sub">{r.time > r.par ? `Finish within ${clock(r.par)} for the second star.` : "Take 75% of the coins for the third star."}</p> : null}
                  </>
                ) : r.mode.kind === "level" ? (
                  <p className="rw-sub">
                    {r.metres} of {levelSpec(r.mode.index).length} m
                  </p>
                ) : (
                  <p className="rw-big">
                    {r.metres.toLocaleString()} m {r.best ? <em>New best!</em> : <small>best {save.best[r.mode.world].toLocaleString()} m</small>}
                  </p>
                )}
                <p className="rw-sub">
                  +{(r.coins + r.bonus).toLocaleString()} coins
                  {r.flips ? ` · ${r.flips} flip${r.flips > 1 ? "s" : ""}` : ""}
                  {r.xp > 0 && shop.signedIn ? ` · +${r.xp} XP` : ""}
                </p>
                <div className="rw-row">
                  {won && r.mode.kind === "level" && r.mode.index + 1 < LEVEL_COUNT ? (
                    <button type="button" className="rw-btn rw-btn-main" onClick={() => r.mode.kind === "level" && start({ kind: "level", index: r.mode.index + 1 })}>
                      <Play size={16} /> Next level
                    </button>
                  ) : null}
                  <button type="button" className={`rw-btn${won ? "" : " rw-btn-main"}`} onClick={() => start(r.mode.kind === "endless" ? { ...r.mode, seed: newSeed() } : r.mode)}>
                    <RotateCcw size={16} /> Drive again
                  </button>
                  <button type="button" className="rw-btn" onClick={() => leave("garage")}>
                    Garage
                  </button>
                  <button type="button" className="rw-btn" onClick={() => leave()}>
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

  /* ================= the garage ================= */
  if (screen === "garage") {
    const spec = VEHICLES[vehicle];
    const buy = (k: UpgradeKey) => {
      const s = saveRef.current;
      const u = { ...(s.up[vehicle] ?? noUpgrades()) };
      const cost = upgradeCost(u[k]);
      if (u[k] >= MAX_UPGRADE || s.coins < cost) return;
      u[k]++;
      sound.unlock();
      sound.play("bigcoin", 0.7);
      keep({ ...s, coins: s.coins - cost, up: { ...s.up, [vehicle]: u } });
    };
    const mine = Object.keys(VEHICLES).filter((id) => id === DEFAULT_VEHICLE || shop.owns(id));
    return (
      <div ref={root} className="game-surface rw-surface">
        <div className="rw-panel">
          <header className="rw-head">
            <button type="button" className="rw-icon" onClick={() => setScreen("menu")} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
            <h2>Garage</h2>
            {purse}
          </header>
          <div className="rw-garage">
            <div className="rw-show">
              <VehiclePreview id={vehicle} w={280} h={170} />
              <b>{spec.name}</b>
              <p className="rw-sub">{spec.blurb}</p>
              <div className="rw-row">
                {mine.length > 1
                  ? mine.map((id) => (
                      <button key={id} type="button" className={`rw-pick${id === vehicle ? " on" : ""}`} onClick={() => void shop.equip("rw_vehicle", id).catch(() => {})} aria-pressed={id === vehicle}>
                        {VEHICLES[id].name}
                      </button>
                    ))
                  : null}
                <GameShopButton className="rw-btn" />
              </div>
            </div>
            <ul className="rw-ups">
              {UPGRADES.map((u) => {
                const lv = ups[u.key];
                const cost = upgradeCost(lv);
                return (
                  <li key={u.key}>
                    <div>
                      <b>{u.name}</b>
                      <p className="rw-sub">{u.blurb}</p>
                      <span className="rw-pips" role="img" aria-label={`Level ${lv} of ${MAX_UPGRADE}`}>
                        {Array.from({ length: MAX_UPGRADE }, (_, i) => (
                          <i key={i} className={i < lv ? "on" : ""} />
                        ))}
                      </span>
                    </div>
                    <button type="button" className="rw-btn" disabled={lv >= MAX_UPGRADE || save.coins < cost} onClick={() => buy(u.key)} aria-label={`Upgrade ${u.name}`}>
                      {lv >= MAX_UPGRADE ? (
                        "Max"
                      ) : (
                        <>
                          <Coins size={14} aria-hidden="true" /> {cost.toLocaleString()}
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="rw-sub">Each vehicle has its own upgrades, kept on this device.</p>
        </div>
      </div>
    );
  }

  /* ================= the menu ================= */
  const open = worldOpen(save, world);
  return (
    <div ref={root} className="game-surface rw-surface">
      <div className="rw-panel">
        <MenuScene world={world} vehicle={vehicle} ready={ready} />
        <header className="rw-head">
          <h2>Ridgeway</h2>
          {purse}
          {soundButton}
        </header>
        <div className="rw-tabs">
          <button type="button" aria-pressed={tab === "levels"} className={tab === "levels" ? "on" : ""} onClick={() => setTab("levels")}>
            Levels
          </button>
          <button type="button" aria-pressed={tab === "endless"} className={tab === "endless" ? "on" : ""} onClick={() => setTab("endless")}>
            <Endless size={16} aria-hidden="true" /> Endless
          </button>
          <button type="button" onClick={() => setScreen("garage")}>
            Garage
          </button>
        </div>
        <div className="rw-worlds" role="group" aria-label="World">
          {WORLDS.map((w, i) => (
            <button key={w.name} type="button" aria-pressed={i === world} className={i === world ? "on" : ""} onClick={() => setWorld(i)}>
              {w.name}
            </button>
          ))}
        </div>
        {tab === "levels" ? (
          <ol className="rw-levels">
            {Array.from({ length: LEVELS_PER_WORLD }, (_, k) => {
              const i = world * LEVELS_PER_WORLD + k;
              const can = levelOpen(save, i);
              return (
                <li key={i}>
                  <button type="button" disabled={!can || !ready} onClick={() => start({ kind: "level", index: i })} aria-label={can ? `Level ${i + 1}, ${save.stars[i]} of 3 stars` : `Level ${i + 1}, locked`}>
                    <b>{i + 1}</b>
                    {can ? stars(save.stars[i], 12) : <Lock size={14} aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="rw-endless">
            <p className="rw-big">{save.best[world] ? `Best ${save.best[world].toLocaleString()} m` : "How far can you get?"}</p>
            <p className="rw-sub">{open ? "The road never ends and the hills keep growing. Your distance goes to the leaderboard." : `Finish level ${world * 10 - 5} to open ${WORLDS[world].name}.`}</p>
            <button type="button" className="rw-btn rw-btn-main" disabled={!ready || !open} onClick={() => start({ kind: "endless", world, seed: newSeed() })}>
              {open ? <Play size={16} /> : <Lock size={16} />} Drive
            </button>
          </div>
        )}
        <p className="rw-sub">→ gas, ← brake. ↑ lifts the nose and ↓ drops it, on the ground and in the air. Keep your balance: tip over and you crash.</p>
      </div>
    </div>
  );
}

/** the banner over the menu: the chosen world drifting by behind your vehicle */
function MenuScene({ world, vehicle, ready }: { world: number; vehicle: string; ready: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !ready) return;
    const g = c.getContext("2d")!;
    const lite = isLite();
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      if (!lite) raf = requestAnimationFrame(draw);
      if (now - last < 30) return; // a banner: 30 a second is plenty
      last = now;
      const d = quality();
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (w && h) {
        if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
          c.width = Math.round(w * d);
          c.height = Math.round(h * d);
          c.dataset.dpr = String(d);
        }
        drawScene(g, world, vehicle, w, h, lite ? 0 : now / 1000);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [world, vehicle, ready]);
  return <canvas ref={ref} className="rw-scene" aria-hidden="true" />;
}
