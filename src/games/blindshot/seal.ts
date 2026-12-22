/* Blindshot online: the hider's place never leaves their device while they are being shot at.
   They send a seal (a hash of the place and a secret), answer each shot with what it hit, and open
   the seal when the turn is over. The shooter then checks every answer against it. */
import { judge, noiseFits, validHide, type Aim, type Hide, type Weapon, type Zone } from "./config";

export type Opened = { hide: Hide; salt: string };

const text = (o: Opened, turn: number, noise: number) => `${turn}|${noise}|${o.hide.cover}|${o.hide.off.toFixed(3)}|${o.hide.low ? 1 : 0}|${o.salt}`;
export const newSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function seal(o: Opened, turn: number, noise: number) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text(o, turn, noise)));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** does what the hider showed match what they promised and what they answered? */
export async function honest(o: unknown, hash: string, turn: number, noise: number, shots: { aim: Aim; zone: Zone | null }[], w: Weapon): Promise<Opened | null> {
  const x = o as Opened;
  if (!x || !validHide(x.hide) || typeof x.salt !== "string" || x.salt.length > 64) return null;
  if (!noiseFits(noise, x.hide.cover)) return null;
  if ((await seal(x, turn, noise)) !== hash) return null;
  return shots.every((s) => judge(x.hide, s.aim, w) === s.zone) ? x : null;
}
