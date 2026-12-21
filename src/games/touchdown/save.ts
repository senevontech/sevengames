/* Touchdown progress, kept on this device: stars per mission and the best survey score per world.
   (Bought landers live on the server, with the shop.) */
import { MISSION_COUNT, MISSIONS_PER_WORLD, WORLDS } from "./config";

export type Save = { stars: number[]; best: number[] };
const KEY = "senevon:touchdown";

export function load(): Save {
  const s: Save = { stars: Array(MISSION_COUNT).fill(0), best: WORLDS.map(() => 0) };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Save> | null;
    if (raw) {
      const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
      s.stars = s.stars.map((_, i) => num(raw.stars?.[i], 3));
      s.best = s.best.map((_, i) => num(raw.best?.[i], 9_999_999));
    }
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

/** missions open one after another (each world's first opens with the last world's tenth) */
export const missionOpen = (s: Save, i: number) => i === 0 || s.stars[i - 1] > 0;
/** a world's survey opens once its first five missions are done */
export const surveyOpen = (s: Save, w: number) => s.stars[w * MISSIONS_PER_WORLD + 4] > 0;
