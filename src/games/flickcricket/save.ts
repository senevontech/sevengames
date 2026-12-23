/* Flick Cricket's progress, kept on this device: settings, both competitions as they stand, records. */
import { FIELDS, placeName, ROPE, type Level, type Spot } from "./sim";
import type { Kind, Tour } from "./tour";
import { teamOf } from "./teams";

export type Save = {
  level: Level;
  overs: number;
  team: Record<Kind, string>;
  tours: Partial<Record<Kind, Tour>>;
  titles: Record<Kind, number>;
  best: { score: number; runs: number; sixes: number };
  played: number;
  won: number;
  taught: { bat: boolean; bowl: boolean };
  /** the player's own field setting */
  field: Spot[] | null;
};
const KEY = "senevon:flickcricket";
const fresh = (): Save => ({ level: "normal", overs: 2, team: { world: "ind", league: "kol" }, tours: {}, titles: { world: 0, league: 0 }, best: { score: 0, runs: 0, sixes: 0 }, played: 0, won: 0, taught: { bat: false, bowl: false }, field: null });

const good = (t: Tour | undefined) => (t && Array.isArray(t.rounds) && Array.isArray(t.groups) && teamOf(t.you).id === t.you ? t : undefined);
export function load(): Save {
  const s = fresh();
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Save> | null;
    if (!r) return s;
    if (r.level === "easy" || r.level === "hard") s.level = r.level;
    if ([1, 2, 5, 10].includes(Number(r.overs))) s.overs = Number(r.overs);
    for (const k of ["world", "league"] as const) {
      const id = r.team?.[k];
      if (id && teamOf(id).id === id) s.team[k] = id;
      s.tours[k] = good(r.tours?.[k]);
      s.titles[k] = Math.max(0, Number(r.titles?.[k]) || 0);
    }
    for (const k of ["score", "runs", "sixes"] as const) s.best[k] = Math.max(0, Number(r.best?.[k]) || 0);
    s.played = Math.max(0, Number(r.played) || 0);
    s.won = Math.max(0, Number(r.won) || 0);
    s.taught = { bat: !!r.taught?.bat, bowl: !!r.taught?.bowl };
    if (Array.isArray(r.field) && r.field.length === FIELDS.ring.length && r.field.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z) && Math.hypot(p.x, p.z) < ROPE)) s.field = r.field.map(({ x, z }) => ({ x, z, name: placeName(x, z) }));
  } catch {
    /* nothing saved, or storage blocked */
  }
  return s;
}
export function store(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* not remembered */
  }
}
