/* Senevi's side of a duel: where he hides, and where he thinks you are. He remembers your habits. */
import { COVERS, aimAt, clampAim, noiseFits, targetOf, type Aim, type Hide, type Zone } from "./config";

export type Skill = "easy" | "normal" | "hard";
const TUNE: Record<Skill, { reads: number; error: number; head: number; care: number }> = {
  easy: { reads: 0, error: 0.03, head: 0.1, care: 0 },
  normal: { reads: 0.6, error: 0.016, head: 0.25, care: 0.6 },
  hard: { reads: 1, error: 0.008, head: 0.4, care: 1 },
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
function pick<T>(list: T[], weight: (x: T) => number): T {
  const w = list.map(weight);
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0) return list[i];
  return list[list.length - 1];
}
const ALL = COVERS.flatMap((_, cover) => [false, true].map((low) => ({ cover, low })));

export class Bot {
  /** what the player did before: hiding places, and where they shot */
  private seen: Hide[] = [];
  private shotAt = COVERS.map(() => 0);
  private last: Hide | null = null;
  private tried: { h: Hide; zone: Zone | null }[] = [];

  constructor(private skill: Skill) {}

  sawHide(h: Hide) {
    this.seen.push(h);
    this.tried = [];
  }
  sawShot(cover: number | null) {
    this.shotAt = this.shotAt.map((v, i) => v * 0.7 + (i === cover ? 1 : 0));
  }
  sawResult(zone: Zone | null) {
    const t = this.tried[this.tried.length - 1];
    if (t) t.zone = zone;
  }

  hide(): Hide {
    const care = TUNE[this.skill].care;
    // away from where the player keeps shooting, and rarely the same place twice
    const p = pick(ALL, (c) => (1 / (1 + care * this.shotAt[c.cover])) * (this.last?.cover === c.cover ? (this.last.low === c.low ? 0.25 : 0.6) : 1));
    const h: Hide = { ...p, off: Math.round((Math.random() * 2 - 1) * 100) / 100 };
    this.last = h;
    return h;
  }

  shoot(noise: number): Aim {
    const t = TUNE[this.skill];
    const hit = this.tried.find((x) => x.zone);
    let g: Hide;
    if (hit) g = hit.h; // found them: the same place again
    else {
      const p = pick(
        ALL.filter((c) => noiseFits(noise, c.cover)),
        (c) => {
          let w = 1;
          this.seen.forEach((h, i) => {
            const fresh = 0.75 ** (this.seen.length - 1 - i);
            if (h.cover === c.cover) w += t.reads * fresh * 0.8;
            if (h.low === c.low) w += t.reads * fresh * 0.5;
          });
          for (const x of this.tried) if (x.h.cover === c.cover) w *= x.h.low === c.low ? 0.3 : 0.8;
          return w;
        },
      );
      const same = this.tried.filter((x) => x.h.cover === p.cover && x.h.low === p.low);
      const off = same.length ? (same[0].h.off > 0 ? -0.6 : 0.6) : (Math.random() * 2 - 1) * 0.7;
      g = { ...p, off };
    }
    this.tried.push({ h: g, zone: null });
    const [x, y, z] = targetOf(g, Math.random() < t.head ? "head" : "body");
    const a = aimAt(x, y, z);
    return clampAim({ yaw: a.yaw + gauss() * t.error, pitch: a.pitch + gauss() * t.error * 0.7 });
  }
}
