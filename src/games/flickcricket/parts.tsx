/* Pieces of Flick Cricket's pages: shirts, the field map, the wagon wheel, the scorecard. */
import { useId, useRef, type PointerEvent as Ptr } from "react";
import { MAX_DEEP, RING, ROPE, STUMPS, isDeep, moveFielder, type Spot } from "./sim";
import type { Innings } from "./match";
import type { Team } from "./teams";

const BODY = "M30 9 12 17 3 40l14 7 4-9v53h58V38l4 9 14-7-9-23-18-8c-3 7-9 10-20 10S33 16 30 9Z";
/** a side's shirt */
export function Shirt({ team, size = 48 }: { team: Team; size?: number }) {
  const id = useId();
  const { shirt: a, second: b, trim: c, pattern: p } = team;
  return (
    <svg className="fc-shirt" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <path d={BODY} />
        </clipPath>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset=".25" stopColor={b} stopOpacity="0" />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2=".35">
          <stop offset="0" stopColor="#fff" stopOpacity=".2" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".34" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill={a} />
        {p === "sash" ? <path d="M0 92 100 34v20L0 112Z" fill={b} /> : null}
        {p === "hoops" ? <path d="M21 50h58v8H21Zm0 18h58v8H21Zm0 18h58v8H21Z" fill={b} /> : null}
        {p === "sides" ? <path d="M0 0h17l4 38c7 20 7 38 3 60H0ZM100 0H83l-4 38c-7 20-7 38-3 60h24Z" fill={b} /> : null}
        {p === "chest" ? <path d="M0 0h100v40H0Z" fill={b} /> : null}
        {p === "chest" ? <path d="M21 40h58v3H21Z" fill={c} /> : null}
        {p === "fade" ? <rect width="100" height="100" fill={`url(#${id}f)`} /> : null}
        <path d="M3 40l14 7M97 40l-14 7" stroke={c} strokeWidth="5" />
        <path d="M30 9c3 7 9 10 20 10s17-3 20-10" fill="none" stroke={c} strokeWidth="6" />
        <rect width="100" height="100" fill={`url(#${id}s)`} />
        <path d="M21 38v12M79 38v12" stroke="#000" strokeOpacity=".25" strokeWidth="1.6" />
      </g>
      <text x="50" y="66" textAnchor="middle" fontSize="19" fontWeight="900" fill={team.ink}>
        {team.short}
      </text>
    </svg>
  );
}

/** the ground from above, 200 units across; s turns it to face the way the player looks */
function Ground() {
  return (
    <>
      <circle r={ROPE + 3} fill="#1f5c2a" />
      <circle r={ROPE} fill="#2f7f39" stroke="#fff" strokeWidth=".8" />
      <circle r={RING} fill="#3b9246" stroke="#fff" strokeOpacity=".65" strokeWidth=".5" strokeDasharray="2 2.2" />
      <rect x="-1.9" y={-STUMPS - 1} width="3.8" height={STUMPS * 2 + 2} fill="#dcc79a" />
    </>
  );
}

/** the field with everyone's position; draggable when `onMove` is given */
export function FieldMap({ men, youBat, colour, ink, onMove }: { men: Spot[]; youBat: boolean; colour: string; ink: string; onMove?: (m: Spot[]) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const held = useRef(-1);
  const s = youBat ? 1 : -1;
  const at = (e: Ptr) => {
    const r = svg.current!.getBoundingClientRect();
    const k = 146 / r.width;
    return { x: (e.clientX - r.left - r.width / 2) * k * s, z: (e.clientY - r.top - r.height / 2) * k * s };
  };
  return (
    <svg
      ref={svg}
      className="fc-map"
      data-drag={!!onMove}
      viewBox="-73 -73 146 146"
      role="img"
      aria-label={`The field: ${men.map((m) => m.name).join(", ")}`}
      onPointerDown={(e) => {
        if (!onMove) return;
        const p = at(e);
        const d = men.map((m) => Math.hypot(m.x - p.x, m.z - p.z));
        const i = d.indexOf(Math.min(...d));
        if (d[i] > 14) return;
        held.current = i;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (held.current < 0 || !onMove) return;
        const p = at(e);
        onMove(moveFielder(men, held.current, p.x, p.z));
      }}
      onPointerUp={() => (held.current = -1)}
      onPointerCancel={() => (held.current = -1)}
    >
      <Ground />
      <circle cx={0} cy={-13 * s} r="2" fill={ink} />
      <circle cx={0} cy={14 * s} r="2" fill={ink} />
      {men.map((m, i) => (
        <g key={i} transform={`translate(${m.x * s} ${m.z * s})`}>
          <circle r="3.6" fill={ink} />
          <circle r="2.9" fill={colour} />
          <text y={m.z * s > 50 ? -5.4 : 8.6} textAnchor={Math.abs(m.x) > 46 ? (m.x * s > 0 ? "end" : "start") : "middle"} x={Math.abs(m.x) > 46 ? (m.x * s > 0 ? 5 : -5) : 0}>
            {m.name}
          </text>
        </g>
      ))}
    </svg>
  );
}
export const deepCount = (men: Spot[]) => `${men.filter(isDeep).length} of ${MAX_DEEP} outside the circle`;

export type Shot = { x: number; z: number; runs: number; out: boolean };
/** where an innings' runs were scored */
export function Wagon({ shots }: { shots: Shot[] }) {
  return (
    <figure className="fc-wagon">
      <svg viewBox="-73 -73 146 146" role="img" aria-label="Where the runs were scored">
        <Ground />
        {[...shots]
          .sort((a, b) => a.runs - b.runs)
          .map((q, i) => (
            <line key={i} x1="0" y1="8.8" x2={q.x} y2={q.z} data-r={q.out ? "w" : q.runs > 3 ? q.runs : "1"} />
          ))}
      </svg>
      <figcaption>
        <span data-r="1">1–3</span>
        <span data-r="4">4</span>
        <span data-r="6">6</span>
      </figcaption>
    </figure>
  );
}

export function Scorecard({ inn }: { inn: Innings }) {
  const list = inn.cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.runs - a.c.runs || b.c.balls - a.c.balls)
    .slice(0, 3);
  return (
    <table className="fc-cardlist">
      <tbody>
        {list.map(({ c, i }) => (
          <tr key={i}>
            <td>No. {i + 1}</td>
            <td>{c.out ?? "not out"}</td>
            <td>
              <b>{c.runs}</b> <small>({c.balls})</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
