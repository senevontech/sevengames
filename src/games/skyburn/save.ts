/* Skyburn progress, kept on this device: coins, each rocket's upgrades, the highest flight and
   how many worlds have been reached. (Bought rockets live on the server, with the shop.) */
import { MAX_UPGRADE, type UpgradeKey } from "./config";

export type Save = { coins: number; up: Record<string, Record<UpgradeKey, number>>; best: number; flights: number; worlds: number };
const KEY = "senevon:skyburn";
export const noUpgrades = (): Record<UpgradeKey, number> => ({ engine: 0, tanks: 0, hull: 0, fins: 0 });

export function load(): Save {
  const s: Save = { coins: 0, up: {}, best: 0, flights: 0, worlds: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Save> | null;
    if (raw) {
      const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
      s.coins = num(raw.coins, 99_999_999);
      s.best = num(raw.best, 4_000_000_000);
      s.worlds = num(raw.worlds, 9999);
      s.flights = num(raw.flights, 9_999_999);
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
