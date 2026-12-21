/* Skyburn: an endless rocket climb. Launch on the gauge, then fire each burn as the ring closes:
   good timing goes furthest. Drop spent stages, catch fuel cells, dodge what's up there. The highest
   point reached goes to the leaderboard. React runs the hangar and the buttons; a flight (run.ts) and
   its drawing (render.ts) run in one animation loop that never re-renders React. */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Coins, Flame, Pause, Play, RotateCcw, Rocket, Volume2, VolumeX } from "lucide-react";
import type { GameProps } from "../index";
import { DEFAULT_ROCKET, MAX_UPGRADE, ROCKETS, UPGRADES, air, altitudeCoins, flightScore, planet, PLANETS, tuned, upgradeCost, xpForFlight, type UpgradeKey } from "./config";
import { Run, type EndReason, type RunEvent } from "./run";
import { drawRun, drawShowcase, pace, quality, zoneName } from "./render";
import { loadFlight, loadRocket, loadWorlds } from "./art";
import { rocketPicture, worldPicture } from "./pictures";
import * as sound from "./sound";
import { load, noUpgrades, store, type Save } from "./save";
import { isPhone, useImmersive } from "../useImmersive";
import { GameShopButton } from "../gameShop";
import { useShop } from "../../lib/shop";
import { isLite } from "../../lib/perf";
import "./skyburn.css";

type Screen = "hangar" | "flight";
type Phase = "flying" | "paused" | "over";
type Result = { why: EndReason; top: number; coins: number; bonus: number; best: boolean; xp: number; perfect: number; burns: number; streak: number; by: string | null; worlds: number; worldCoins: number };

const newSeed = () => 1 + Math.floor(Math.random() * 2_000_000_000);
/** an altitude as people say it */
function altitude(m: number) {
  if (m < 1000) return `${Math.max(0, Math.round(m))} m`;
  if (m < 100_000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m / 1000).toLocaleString()} km`;
}
const HIT_NAME: Record<string, string> = { bird: "a bird", plane: "a plane", balloon: "a weather balloon", meteor: "a meteor", satellite: "a satellite", debris: "space junk", asteroid: "an asteroid", ice: "a chunk of ice" };
/** "Moon", without the "the" */
const worldName = (n: number) => planet(n).name.replace("the ", "");
/** change the text in place: swapping the node makes the game page measure the whole game again */
function write(el: HTMLElement | null, text: string) {
  const n = el?.firstChild;
  if (n && n.nodeValue !== text) n.nodeValue = text;
}

export default function SkyburnGame({ onFinish }: GameProps) {
  const shop = useShop();
  const root = useRef<HTMLDivElement>(null);
  const full = useImmersive(root, "portrait");
  const [screen, setScreen] = useState<Screen>("hangar");
  const [phase, setPhase] = useState<Phase>("flying");
  const [save, setSave] = useState<Save>(load);
  const [ready, setReady] = useState(false);
  const [mute, setMute] = useState(sound.isMuted);
  const [result, setResult] = useState<Result | null>(null);

  const equipped = shop.equippedIn("sb_rocket") ?? DEFAULT_ROCKET;
  const rocket = ROCKETS[equipped] ? equipped : DEFAULT_ROCKET;
  const ups = save.up[rocket] ?? noUpgrades();

  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<Run | null>(null);
  const phaseRef = useRef<Phase>("flying");
  const saveRef = useRef(save);
  const keep = useCallback((s: Save) => {
    saveRef.current = s;
    store(s);
    setSave(s);
  }, []);
  const go = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  // HUD, written straight from the loop
  const altText = useRef<HTMLElement>(null);
  const speedText = useRef<HTMLSpanElement>(null);
  const zoneText = useRef<HTMLSpanElement>(null);
  const nextText = useRef<HTMLSpanElement>(null);
  const coinText = useRef<HTMLSpanElement>(null);
  const tanks = useRef<HTMLDivElement>(null);
  const heatBar = useRef<HTMLElement>(null);
  const hullText = useRef<HTMLSpanElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);
  const burnBtn = useRef<HTMLButtonElement>(null);
  const steer = useRef({ left: false, right: false, kLeft: false, kRight: false });

  // the pictures for the chosen rocket and the way up, behind the hangar
  useEffect(() => {
    let here = true;
    setReady(false);
    void loadFlight(rocket).then(() => here && setReady(true));
    return () => {
      here = false;
    };
  }, [rocket]);

  /** the height to beat on this flight */
  const bestBefore = useRef(0);
  const starts = useRef(0);
  const start = () => {
    sound.unlock();
    sound.play("click", 0.5);
    if (isPhone()) full.enter(); // (real full screen needs this tap)
    const turn = ++starts.current;
    void loadFlight(rocket).then(() => {
      if (turn !== starts.current) return; // tapped twice, or left meanwhile
      steer.current = { left: false, right: false, kLeft: false, kRight: false };
      const spec = tuned(ROCKETS[rocket], saveRef.current.up[rocket] ?? noUpgrades());
      const r = new Run(spec, newSeed(), (e: RunEvent, v?: number) => {
        sound.sfx(e, v);
        if (e === "planet") void loadWorlds(v ?? 0);
        if (e === "launch" || e === "burn") sound.roar(e === "launch" ? 1.2 : [1, 0.72, 0.4][v ?? 0] * (r.overdrive ? 1.22 : 1), Math.min(1, air(r.h) / 1.225 + 0.05), e === "launch" ? 1.1 : 0.6);
      });
      run.current = r;
      bestBefore.current = saveRef.current.best;
      if (import.meta.env.DEV) (window as unknown as { __skyburn: Run }).__skyburn = r; // for automated checks
      setResult(null);
      go("flying");
      setScreen("flight");
    });
  };

  /** the flight is over: bank coins, the best height and XP */
  const settle = (r: Run) => {
    const s = structuredClone(saveRef.current);
    const top = Math.round(r.top);
    const total = r.counts.perfect + r.counts.good + r.counts.miss;
    const out: Result = {
      why: r.ended!,
      top,
      coins: r.coins,
      bonus: altitudeCoins(top),
      best: top > s.best,
      xp: xpForFlight(top),
      perfect: r.counts.perfect,
      burns: total,
      streak: r.best,
      by: r.ended === "destroyed" ? (r.hitBy.length && r.hull <= 0 ? HIT_NAME[r.hitBy[r.hitBy.length - 1]] ?? null : "the ground") : null,
      worlds: r.worlds,
      worldCoins: r.worldCoins,
    };
    s.best = Math.max(s.best, top);
    s.flights++;
    s.worlds = Math.max(s.worlds, r.worlds);
    s.coins += out.coins + out.bonus + out.worldCoins;
    keep(s);
    setResult(out);
    go("over");
    if (out.xp > 0 && shop.signedIn) void shop.awardXp("skyburn", out.xp);
    if (flightScore(top) > 0) onFinish(flightScore(top));
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;

  /** coins picked up before quitting or restarting are kept */
  const bankPartial = () => {
    const r = run.current;
    if (r && phaseRef.current !== "over" && (r.coins > 0 || r.worlds > 0))
      keep({ ...saveRef.current, coins: saveRef.current.coins + r.coins + r.worldCoins, worlds: Math.max(saveRef.current.worlds, r.worlds) });
  };
  const leave = () => {
    starts.current++;
    bankPartial();
    run.current = null;
    full.exit();
    setScreen("hangar");
  };

  // a phone always flies full screen
  const { enter } = full;
  useEffect(() => {
    if (screen === "flight" && isPhone()) enter();
  }, [screen, enter]);

  const burn = () => {
    const r = run.current;
    if (!r || phaseRef.current !== "flying") return;
    sound.unlock();
    r.tap();
  };

  /* ----- the loop ----- */
  useEffect(() => {
    if (screen !== "flight") return;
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
      if (run.current && w && h) drawRun(g, run.current, rocket, w, h, bestBefore.current);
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
      if (!r || !w || !h) return;
      if (phaseRef.current !== "flying") return;
      const s = steer.current;
      r.stick = Number(s.right || s.kRight) - Number(s.left || s.kLeft);
      r.update(dt);
      drawRun(g, r, rocket, w, h, bestBefore.current);
      if (pace(gap)) fit();
      gauge -= dt;
      if (gauge <= 0) {
        gauge = 0.08;
        write(altText.current, altitude(r.h));
        write(speedText.current, `${Math.round(Math.abs(r.v)).toLocaleString()} m/s${r.warp > 1.5 ? ` · ×${Math.round(r.warp)}` : ""}`);
        write(zoneText.current, zoneName(r.zone));
        write(nextText.current, `${worldName(r.worlds)} in ${altitude(planet(r.worlds).at - r.h)}`);
        write(coinText.current, (r.coins + r.worldCoins).toLocaleString());
        write(hullText.current, "♥".repeat(Math.max(0, r.hull)));
        if (heatBar.current) {
          heatBar.current.style.transform = `scaleX(${Math.min(1, r.heat).toFixed(3)})`;
          heatBar.current.dataset.hot = String(r.heat > 0.7 || r.cut > 0);
        }
        const bars = tanks.current?.children;
        if (bars)
          for (let i = 0; i < bars.length; i++) {
            const el = bars[i] as HTMLElement;
            const f = i < r.stage ? 0 : r.fuel[i] / r.spec.stages[i].fuel;
            (el.firstChild as HTMLElement).style.transform = `scaleY(${f.toFixed(3)})`;
            el.dataset.state = i < r.stage ? "gone" : i === r.stage ? "on" : "wait";
          }
        let say = "";
        if (r.phase === "pad") say = "Tap Burn when the gauge is in the green";
        else if (r.ended === "apogee") say = "Top of the climb";
        else if (r.cut > 0) say = "Too hot! Engine cooling";
        else if (r.needsStaging) say = "Stage empty: tap to drop it";
        else if (r.fuelLeft <= 0 && r.burnLeft <= 0) say = "Out of fuel: coasting up";
        else if (r.time < 6 && r.phase === "flying") say = "Tap as the ring closes";
        write(hint.current, say || " ");
        if (burnBtn.current) burnBtn.current.dataset.ready = String(r.phase === "pad" ? r.gauge >= 0.8 && r.gauge <= 0.95 : r.ringAt >= 1 && r.cut <= 0);
      }
      if (r.ended && r.endT > (r.ended === "destroyed" ? 2 : 1.3)) settleRef.current(r);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [screen, rocket]);

  /* ----- keys, and pausing when the window loses focus ----- */
  useEffect(() => {
    if (screen !== "flight") return;
    const set = (e: KeyboardEvent, v: boolean) => {
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") steer.current.kLeft = v;
      else if (k === "arrowright" || k === "d") steer.current.kRight = v;
      else if (k === " " || k === "arrowup" || k === "w" || k === "enter") {
        if (v && !e.repeat) burn();
      } else if (v && !e.repeat && (k === "p" || k === "escape") && phaseRef.current !== "over") go(phaseRef.current === "paused" ? "flying" : "paused");
      else return;
      e.preventDefault();
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const away = () => {
      steer.current = { left: false, right: false, kLeft: false, kRight: false };
      if (phaseRef.current === "flying") go("paused");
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

  /** a steering button: held down, the rocket leans that way */
  const pad = (which: "left" | "right", label: string, Arrow: typeof ChevronLeft) => {
    const off = () => {
      steer.current[which] = false;
    };
    return (
      <button
        type="button"
        className={`sb-pad sb-pad-${which}`}
        onPointerDown={(e) => {
          e.preventDefault();
          steer.current[which] = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={off}
        onPointerCancel={off}
        onLostPointerCapture={off}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={label}
      >
        <Arrow size={34} strokeWidth={3} aria-hidden="true" />
      </button>
    );
  };

  const soundButton = (
    <button
      type="button"
      className="sb-icon"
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
    <span className="sb-purse" title="Skyburn coins, earned by flying">
      <Coins size={16} aria-hidden="true" /> {save.coins.toLocaleString()}
    </span>
  );

  /* ================= the flight ================= */
  if (screen === "flight") {
    const r = result;
    const stages = ROCKETS[rocket].stages.length;
    return (
      <div ref={root} className={`game-surface sb-surface sb-flight${full.on ? " is-full" : ""}`}>
        <div className="sb-stage">
          <canvas
            ref={canvas}
            className="sb-canvas"
            aria-label="Skyburn flight"
            onPointerDown={(e) => {
              if (e.pointerType === "mouse") burn();
            }}
          />
          <div className="sb-hud">
            <div className="sb-alt">
              <b ref={altText}>0 m</b>
              <span ref={speedText}>0 m/s</span>
              <span ref={zoneText} className="sb-zone">
                Launch
              </span>
              <span ref={nextText} className="sb-next">
                Moon
              </span>
            </div>
            <div className="sb-right">
              <span className="sb-chip">
                <Coins size={15} aria-hidden="true" /> <span ref={coinText}>0</span>
              </span>
              <button type="button" className="sb-icon" onClick={() => go(phase === "paused" ? "flying" : "paused")} disabled={phase === "over"} aria-label={phase === "paused" ? "Resume" : "Pause"}>
                {phase === "paused" ? <Play size={18} /> : <Pause size={18} />}
              </button>
              {soundButton}
            </div>
          </div>
          <div className="sb-gauges" aria-hidden="true">
            <div className="sb-tanks" ref={tanks}>
              {Array.from({ length: stages }, (_, i) => (
                <span key={i} data-state={i === 0 ? "on" : "wait"}>
                  <i />
                </span>
              ))}
            </div>
            <span className="sb-heat" title="Heat">
              <i ref={heatBar} />
            </span>
            <span className="sb-hull" ref={hullText}>
              ♥
            </span>
          </div>
          <p className="sb-hint" ref={hint} aria-live="polite">
            {" "}
          </p>
          <div className="sb-foot">
            <div className="sb-steer">
              {pad("left", "Lean left", ChevronLeft)}
              {pad("right", "Lean right", ChevronRight)}
            </div>
            <button
              type="button"
              ref={burnBtn}
              className="sb-burn"
              onPointerDown={(e) => {
                e.preventDefault();
                burn();
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <Flame size={30} aria-hidden="true" />
              <span>Burn</span>
            </button>
          </div>

          {phase === "paused" ? (
            <div className="sb-over" role="dialog" aria-label="Paused">
              <div className="sb-card">
                <h3>Paused</h3>
                <div className="sb-row">
                  <button type="button" className="sb-btn sb-btn-main" onClick={() => go("flying")}>
                    <Play size={16} /> Resume
                  </button>
                  <button
                    type="button"
                    className="sb-btn"
                    onClick={() => {
                      bankPartial();
                      start();
                    }}
                  >
                    <RotateCcw size={16} /> Restart
                  </button>
                  <button type="button" className="sb-btn" onClick={leave}>
                    Hangar
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {phase === "over" && r ? (
            <div className="sb-over" role="dialog" aria-live="assertive">
              <div className="sb-card">
                <h3>{r.why === "apogee" ? "Top of the climb" : "Rocket lost"}</h3>
                <p className="sb-big">
                  {altitude(r.top)} {r.best ? <em>New best!</em> : <small>best {altitude(save.best)}</small>}
                </p>
                {r.worlds ? (
                  <p className="sb-worlds-row" aria-label={`Worlds reached: ${r.worlds}`}>
                    {Array.from({ length: r.worlds }, (_, i) => (
                      <img key={i} src={worldPicture(planet(i).pic)} alt={planet(i).name} title={planet(i).name} width={40} height={40} />
                    ))}
                  </p>
                ) : null}
                {r.by ? <p className="sb-sub">Brought down by {r.by}.</p> : null}
                <p className="sb-sub">
                  Next: {planet(r.worlds).name}, {altitude(planet(r.worlds).at - r.top)} further
                </p>
                <p className="sb-sub">
                  {r.perfect} of {r.burns} burns perfect · best streak {r.streak}
                </p>
                <p className="sb-sub">
                  +{(r.coins + r.bonus + r.worldCoins).toLocaleString()} coins ({r.coins} picked up, {r.bonus} for height{r.worldCoins ? `, ${r.worldCoins} for worlds` : ""})
                  {r.xp > 0 && shop.signedIn ? ` · +${r.xp} XP` : ""}
                </p>
                <div className="sb-row">
                  <button type="button" className="sb-btn sb-btn-main" onClick={start}>
                    <RotateCcw size={16} /> Fly again
                  </button>
                  <button type="button" className="sb-btn" onClick={leave}>
                    Hangar
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  /* ================= the hangar ================= */
  const spec = ROCKETS[rocket];
  const buy = (k: UpgradeKey) => {
    const s = saveRef.current;
    const u = { ...(s.up[rocket] ?? noUpgrades()) };
    const cost = upgradeCost(u[k]);
    if (u[k] >= MAX_UPGRADE || s.coins < cost) return;
    u[k]++;
    sound.unlock();
    sound.play("bigcoin", 0.7);
    keep({ ...s, coins: s.coins - cost, up: { ...s.up, [rocket]: u } });
  };
  const mine = Object.keys(ROCKETS).filter((id) => id === DEFAULT_ROCKET || shop.owns(id));
  return (
    <div ref={root} className="game-surface sb-surface">
      <div className="sb-panel">
        <header className="sb-head">
          <h2>Skyburn</h2>
          {purse}
          {soundButton}
        </header>
        <div className="sb-hangar">
          <div className="sb-show">
            <Showcase id={rocket} ready={ready} />
            <div className="sb-launch">
              <p className="sb-big">{save.best ? `Best ${altitude(save.best)}` : "How high can you go?"}</p>
              <button type="button" className="sb-btn sb-btn-main sb-go" disabled={!ready} onClick={start}>
                <Rocket size={18} aria-hidden="true" /> Launch
              </button>
            </div>
          </div>
          <div className="sb-side">
            <div className="sb-pick-row">
              <img src={rocketPicture(rocket)} alt="" width={140} height={90} />
              <div>
                <b>{spec.name}</b>
                <p className="sb-sub">{spec.blurb}</p>
                <p className="sb-sub">
                  {spec.stages.length} stages · {spec.hull} hits · rhythm {spec.cycle.toFixed(2)} s
                </p>
              </div>
            </div>
            <div className="sb-row">
              {mine.length > 1
                ? mine.map((id) => (
                    <button key={id} type="button" className={`sb-pick${id === rocket ? " on" : ""}`} onClick={() => void shop.equip("sb_rocket", id).catch(() => {})} aria-pressed={id === rocket}>
                      {ROCKETS[id].name}
                    </button>
                  ))
                : null}
              <GameShopButton className="sb-btn" />
            </div>
            <ul className="sb-ups">
              {UPGRADES.map((u) => {
                const lv = ups[u.key];
                const cost = upgradeCost(lv);
                return (
                  <li key={u.key}>
                    <div>
                      <b>{u.name}</b>
                      <p className="sb-sub">{u.blurb}</p>
                      <span className="sb-pips" role="img" aria-label={`Level ${lv} of ${MAX_UPGRADE}`}>
                        {Array.from({ length: MAX_UPGRADE }, (_, i) => (
                          <i key={i} className={i < lv ? "on" : ""} />
                        ))}
                      </span>
                    </div>
                    <button type="button" className="sb-btn" disabled={lv >= MAX_UPGRADE || save.coins < cost} onClick={() => buy(u.key)} aria-label={`Upgrade ${u.name}`}>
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
            <p className="sb-sub">Each rocket has its own upgrades, kept on this device.</p>
          </div>
        </div>
        <section className="sb-route" aria-label="Worlds">
          <h3>
            Worlds <small>{save.worlds > PLANETS.length ? `all ${PLANETS.length}, and ${save.worlds - PLANETS.length} beyond` : `${save.worlds} of ${PLANETS.length}`}</small>
          </h3>
          <ol>
            {PLANETS.map((p, i) => (
              <li key={p.name} className={i < save.worlds ? "on" : ""}>
                <img src={worldPicture(p.pic)} alt="" width={64} height={64} loading="lazy" />
                <b>{worldName(i)}</b>
                <small>{i < save.worlds ? "Reached" : altitude(p.at)}</small>
              </li>
            ))}
          </ol>
        </section>
        <p className="sb-sub sb-how">
          Tap <b>Burn</b> (or Space) as the gauge hits green to launch, then each time the closing ring meets the circle: perfect timing pushes hardest. When a stage runs dry, tap to drop it. Lean with ← → to catch fuel and dodge. Reach a world and it swings you on, faster.
        </p>
      </div>
    </div>
  );
}

/** the hangar's picture: the rocket on its pad under a clear sky */
function Showcase({ id, ready }: { id: string; ready: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let here = true;
    let raf = 0;
    const lite = isLite();
    void loadRocket(id).then(() => {
      if (!here) return;
      const g = c.getContext("2d")!;
      let last = 0;
      const draw = (now: number) => {
        if (!lite) raf = requestAnimationFrame(draw);
        if (now - last < 60) return;
        last = now;
        const d = quality();
        const w = c.clientWidth;
        const h = c.clientHeight;
        if (!w || !h) return;
        if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
          c.width = Math.round(w * d);
          c.height = Math.round(h * d);
        }
        g.setTransform(d, 0, 0, d, 0, 0);
        drawShowcase(g, id, w, h, now / 1000);
      };
      raf = requestAnimationFrame(draw);
    });
    return () => {
      here = false;
      cancelAnimationFrame(raf);
    };
  }, [id, ready]);
  return <canvas ref={ref} className="sb-scene" aria-hidden="true" />;
}
