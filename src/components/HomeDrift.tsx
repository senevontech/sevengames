/* Home page only: a few outlined shapes (circle, square, triangle; stroke only, corners rounded
   ~15%) drifting slowly behind the content, from the bottom-left to the top-right, swaying and
   tumbling like petals on a breeze.

   Cheap by design: 6 small elements (4 on phones), pure CSS animations of transform only
   (run by the compositor, no JavaScript per frame), no fill / blur / glow / shadow.
   Not drawn at all in Lite mode or with "reduce motion". Colours, sizes, opacities (5–50%),
   speeds and paths are picked at random once per visit.

   Events: on an event's dates (the calendar at the top of index.html, which sets
   window.__senevonEvent) the shapes come from that event's set in EVENT_SHAPES instead, same
   style and motion. No set for the event, or no event = the default circle / square / triangle. */
import { useMemo } from "react";
import { useStillIcons } from "./anim-icons";
import "./home-drift.css";

const COUNT = 6;

/* outlines only (24 × 24), corners rounded by ~15% of a side */
const DEFAULT_SHAPES: React.ReactNode[] = [
  <circle cx="12" cy="12" r="9" />,
  <rect x="3" y="3" width="18" height="18" rx="2.7" />,
  <path d="M10.62 6Q12 3.6 13.38 6L19.82 17.2Q21.2 19.6 18.43 19.6L5.57 19.6Q2.8 19.6 4.18 17.2Z" />,
];

/** six arms, each with a small V near its tip */
function snowflakePath() {
  let d = "";
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 - Math.PI / 2;
    const p = (r: number, da = 0) =>
      `${(12 + Math.cos(a + da) * r).toFixed(2)} ${(
        12 +
        Math.sin(a + da) * r
      ).toFixed(2)}`;
    const tip = (r: number, side: number) => {
      // a branch from the arm at radius r, angled 45° outwards
      const bx =
        12 + Math.cos(a) * r + Math.cos(a + side * (Math.PI / 4)) * 2.6;
      const by =
        12 + Math.sin(a) * r + Math.sin(a + side * (Math.PI / 4)) * 2.6;
      return `M${p(r)}L${bx.toFixed(2)} ${by.toFixed(2)}`;
    };
    d += `M12 12L${p(9.5)}${tip(5.8, 1)}${tip(5.8, -1)}`;
  }
  return d;
}
/** a five-point star (the round stroke joins soften its points) */
function starPath() {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const a = (k * Math.PI) / 5 - Math.PI / 2;
    const r = k % 2 ? 4.3 : 9.5;
    pts.push(
      `${(12 + Math.cos(a) * r).toFixed(2)} ${(12.6 + Math.sin(a) * r).toFixed(
        2
      )}`
    );
  }
  return `M${pts.join("L")}Z`;
}

/** each event's set (same outlined style; the ids match the calendar in index.html) */
const EVENT_SHAPES: Record<string, React.ReactNode[]> = {
  christmas: [
    <path d={snowflakePath()} />,
    <path d={starPath()} />,
    // a three-tier tree with a trunk
    <path d="M12 2.8L16.6 8.6H14.4L18.2 13.8H15.6L19.4 18.6H4.6L8.4 13.8H5.8L9.6 8.6H7.4ZM12 18.6V21.4" />,
    // a gift box with a ribbon and a bow
    <path d="M4.6 10.4H19.4V19.4Q19.4 21 17.8 21H6.2Q4.6 21 4.6 19.4ZM3.4 7.4H20.6V10.4H3.4ZM12 7.4V21M12 7.4C10.6 4.2 7 4 7.6 6.2 8 7.4 10.4 7.4 12 7.4ZM12 7.4C13.4 4.2 17 4 16.4 6.2 16 7.4 13.6 7.4 12 7.4Z" />,
    // a candy cane with stripes
    <path d="M9.4 21.2V8.6A3.6 3.6 0 0 1 16.6 8.6V10M9.4 18L11.4 16.8M9.4 14.4L11.4 13.2M9.4 10.8L11 9.6M12.2 5.4L13.4 7.2M15.6 6.2L14.2 7.4" />,
  ],
};

function eventShapes() {
  const id = (window as unknown as { __senevonEvent?: { id?: string } })
    .__senevonEvent?.id;
  return (id && EVENT_SHAPES[id]) || DEFAULT_SHAPES;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export default function HomeDrift() {
  const still = useStillIcons();
  const shapes = useMemo(() => {
    const set = eventShapes();
    return Array.from({ length: COUNT }, (_, i) => {
      const dur = rand(34, 52); // seconds for one trip across the screen
      return {
        shape: set[i % set.length],
        style: {
          "--size": `${Math.round(rand(22, 46))}px`,
          "--color": `hsl(${Math.round(rand(0, 360))} ${Math.round(
            rand(60, 85)
          )}% ${Math.round(rand(48, 62))}%)`,
          "--alpha": rand(0.05, 0.5).toFixed(2),
          // start somewhere along the bottom-left, end somewhere along the top-right
          "--x0": `${rand(-15, 35).toFixed(1)}vw`,
          "--x1": `${rand(75, 115).toFixed(1)}vw`,
          "--dur": `${dur.toFixed(1)}s`,
          // a negative delay spreads them out, so the screen isn't empty at first
          "--delay": `${(-rand(0, dur)).toFixed(1)}s`,
          "--sway": `${rand(2.5, 5).toFixed(1)}vh`,
          "--sway-dur": `${rand(5, 8).toFixed(1)}s`,
          "--spin-dur": `${rand(14, 24).toFixed(1)}s`,
          "--spin-dir": Math.random() < 0.5 ? "normal" : "reverse",
        } as React.CSSProperties,
      };
    });
  }, []);

  if (still) return null;
  return (
    <div className="hd-layer" aria-hidden="true">
      {shapes.map((s, i) => (
        <span key={i} className="hd-path" style={s.style}>
          <span className="hd-sway">
            <svg className="hd-shape" viewBox="0 0 24 24">
              {s.shape}
            </svg>
          </span>
        </span>
      ))}
    </div>
  );
}
