/* Ridgeway progress, kept on this device: coins, each vehicle's upgrades, stars per level, best
   endless distance per world. (Bought vehicles live on the server, with the shop.) */
import { LEVEL_COUNT, MAX_UPGRADE, WORLDS, type UpgradeKey } from "./config";

export type Save = { coins: number; up: Record<string, Record<UpgradeKey, number>>; stars: number[]; best: number[] };
const KEY = "senevon:ridgeway";
export const noUpgrades = (): Record<UpgradeKey, number> => ({ engine: 0, suspension: 0, tyres: 0, fuel: 0 });

export function load(): Save {
  const s: Save = { coins: 0, up: {}, stars: Array(LEVEL_COUNT).fill(0), best: WORLDS.map(() => 0) };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Save> | null;
    if (raw) {
      const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
      s.coins = num(raw.coins, 9_999_999);
      s.stars = s.stars.map((_, i) => num(raw.stars?.[i], 3));
      s.best = s.best.map((_, i) => num(raw.best?.[i], 9_999_999));
      for (const [id, u] of Object.entries(raw.up ?? {})) {
        const n = noUpgrades();
        for (const k of Object.keys(n) as UpgradeKey[]) n[k] = num(u?.[k], MAX_UPGRADE);
        s.up[id] = n;
      }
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

/** levels open one after another */
export const levelOpen = (s: Save, i: number) => i === 0 || s.stars[i - 1] > 0;
/** an endless world opens once its first five levels are done (the first is always open) */
export const worldOpen = (s: Save, w: number) => w === 0 || s.stars[w * 10 - 6] > 0;
