/* What the commentator says about a ball, in a line. */
import { placeName, STEP, type Bowl, type Outcome, type StrokeName } from "./sim";

const STROKE: Record<StrokeName, string> = { drive: "Straight drive", cover: "Cover drive", flick: "Flick off the pads", pull: "Pull shot", cut: "Square cut", loft: "Lofted straight", defend: "Defended" };
export const strokeName = (o: Outcome) => (o.contact?.edge ? "Edged" : o.contact ? STROKE[o.contact.stroke] : "");
const length = (b: Bowl) => (b.z > 7.9 ? "full toss" : b.z > 6.7 ? "yorker" : b.z > 5.1 ? "full ball" : b.z > 2.4 ? "good length" : "short ball");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function talk(o: Outcome, b: Bowl): string {
  if (o.wide) return "Too far from the batter: wide";
  if (o.out === "bowled") return `${cap(length(b))}, straight through: bowled!`;
  if (!o.flight || !o.contact?.v) return o.contact ? `${cap(length(b))}, swing and a miss` : `${cap(length(b))}, left alone`;
  const f = o.flight;
  const e = Math.min(f.n, o.four || o.six ? f.rope : Math.round((o.fielding?.t ?? 1) / STEP)) * 3;
  const place = placeName(f.p[e], f.p[e + 2]);
  const shot = strokeName(o);
  if (o.out === "run out") return `Run out! The throw from ${place} beats them`;
  if (o.out) return `${shot}, caught ${place === "slip" ? "at slip" : `at ${place}`}`;
  if (o.six) return `${shot}, all the way over ${place}!`;
  if (o.four) return `${shot}, four through ${place}`;
  if (o.fielding?.dropped) return `Dropped at ${place}!${o.runs ? ` They take ${o.runs}` : ""}`;
  if (!o.runs) return o.contact.stroke === "defend" ? "Solid defence, no run" : `${shot}, straight to ${place}`;
  return `${shot} to ${place}, ${o.runs === 1 ? "a single" : `${o.runs} runs`}`;
}
