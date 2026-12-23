/* Flick Cricket's competitions. World Cup: 20 countries in four groups of five, the top two of each
   to the quarter-finals. City Super League: ten cities all play each other once, the top four to the
   play-offs. The other matches are worked out from the sides' strength. */
import { CITIES, NATIONS, teamOf } from "./teams";
import { gauss, rng, type Level } from "./sim";

export type Kind = "world" | "league";
export type Row = { id: string; p: number; w: number; l: number; t: number; pts: number; rf: number; bf: number; ra: number; ba: number };
export type Score = { runs: number; wkts: number; balls: number };
export type Fixture = { a: string; b: string; sa?: Score; sb?: Score; win?: string | "tie" };
export type Round = { name: string; ko: boolean; games: Fixture[] };
export type Tour = {
  kind: Kind;
  you: string;
  overs: number;
  level: Level;
  seed: number;
  groups: string[][];
  rounds: Round[];
  /** the round being played */
  at: number;
  /** set when it is over for you or altogether */
  champion?: string;
  out?: string;
};

export const TOUR_NAME: Record<Kind, string> = { world: "World Cup", league: "City Super League" };

/** everyone meets everyone once (the circle method); with an odd number someone rests */
function roundRobin(ids: string[]): Fixture[][] {
  const t = ids.length % 2 ? [...ids, ""] : [...ids];
  const n = t.length;
  const out: Fixture[][] = [];
  for (let r = 0; r < n - 1; r++) {
    const g: Fixture[] = [];
    for (let i = 0; i < n / 2; i++) if (t[i] && t[n - 1 - i]) g.push(r % 2 ? { a: t[n - 1 - i], b: t[i] } : { a: t[i], b: t[n - 1 - i] });
    out.push(g);
    t.splice(1, 0, t.pop()!);
  }
  return out;
}

export function newTour(kind: Kind, you: string, overs: number, level: Level, seed: number): Tour {
  const r = rng(seed);
  const mix = <T,>(a: T[]) => {
    const c = [...a];
    for (let i = c.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [c[i], c[j]] = [c[j], c[i]];
    }
    return c;
  };
  let groups: string[][];
  if (kind === "world") {
    // one side of each strength in every group
    groups = [[], [], [], []];
    for (let pot = 0; pot < 5; pot++) mix(NATIONS.slice(pot * 4, pot * 4 + 4)).forEach((t, i) => groups[i].push(t.id));
  } else groups = [mix(CITIES).map((t) => t.id)];
  const each = groups.map((g) => roundRobin(mix(g)));
  const rounds: Round[] = each[0].map((_, i) => ({ name: kind === "world" ? `Group match ${i + 1}` : `Match ${i + 1}`, ko: false, games: each.flatMap((g) => g[i]) }));
  const t: Tour = { kind, you, overs, level, seed, groups, rounds, at: 0 };
  // a rest day in a group of five is played out without you
  while (!yourGame(t) && t.at < t.rounds.length - 1) playOthers(t);
  return t;
}

export const yourGame = (t: Tour): Fixture | null => t.rounds[t.at]?.games.find((g) => g.a === t.you || g.b === t.you) ?? null;

export function table(t: Tour, group: number): Row[] {
  const rows = new Map(t.groups[group].map((id) => [id, { id, p: 0, w: 0, l: 0, t: 0, pts: 0, rf: 0, bf: 0, ra: 0, ba: 0 } as Row]));
  for (const rd of t.rounds) {
    if (rd.ko) continue;
    for (const g of rd.games) {
      if (!g.win || !g.sa || !g.sb) continue;
      for (const [me, my, their] of [
        [g.a, g.sa, g.sb],
        [g.b, g.sb, g.sa],
      ] as const) {
        const w = rows.get(me);
        if (!w) continue;
        w.p++;
        w.rf += my.runs;
        w.bf += my.balls;
        w.ra += their.runs;
        w.ba += their.balls;
        if (g.win === "tie") {
          w.t++;
          w.pts++;
        } else if (g.win === me) {
          w.w++;
          w.pts += 2;
        } else w.l++;
      }
    }
  }
  return [...rows.values()].sort((x, y) => y.pts - x.pts || y.w - x.w || nrr(y) - nrr(x) || teamOf(y.id).rating - teamOf(x.id).rating);
}
/** net run rate */
export const nrr = (r: Row) => (r.bf ? (r.rf / r.bf) * 6 : 0) - (r.ba ? (r.ra / r.ba) * 6 : 0);
export const groupOf = (t: Tour, id: string) => t.groups.findIndex((g) => g.includes(id));

/** a match nobody watched */
export function quickGame(a: string, b: string, overs: number, r: () => number, ko: boolean): Fixture {
  const max = overs * 6;
  const wk = overs <= 2 ? 5 : 10;
  const rate = overs <= 2 ? 10.5 : overs <= 5 ? 9.8 : 8.8;
  const side = (me: string, them: string) => Math.max(0.2, 1 + (teamOf(me).rating - teamOf(them).rating) * 0.009 + gauss(r) * (overs <= 2 ? 0.26 : 0.2));
  const first = Math.max(4, Math.round(rate * overs * side(a, b)));
  let second = Math.max(3, Math.round(rate * overs * side(b, a)));
  const sa: Score = { runs: first, wkts: Math.min(wk - 1, Math.floor(r() * (wk * 0.8))), balls: max };
  if (second === first && ko) second += r() < 0.5 ? 1 : -1;
  const chased = second > first;
  if (chased) second = first + 1 + Math.floor(r() * 4);
  const sb: Score = { runs: second, wkts: chased ? Math.floor(r() * wk * 0.7) : r() < 0.35 ? wk : Math.floor(wk * (0.4 + r() * 0.5)), balls: chased ? max - Math.floor(r() * Math.min(9, max * 0.3)) : max };
  return { a, b, sa, sb, win: second === first ? "tie" : chased ? b : a };
}

/** play the rest of this round and move on; draws the next stage when the groups are done */
export function playOthers(t: Tour) {
  const rd = t.rounds[t.at];
  const r = rng(t.seed * 31 + t.at * 7919 + 5);
  rd.games = rd.games.map((g) => (g.win ? g : quickGame(g.a, g.b, t.overs, r, rd.ko)));
  t.at++;
  if (t.at >= t.rounds.length) draw(t);
}

const won = (g: Fixture) => g.win!;
const lost = (g: Fixture) => (g.win === g.a ? g.b : g.a);
function draw(t: Tour) {
  const last = t.rounds[t.rounds.length - 1];
  const add = (name: string, games: Fixture[]) => t.rounds.push({ name, ko: true, games });
  if (!last.ko) {
    if (t.kind === "world") {
      const [A, B, C, D] = t.groups.map((_, i) => table(t, i));
      add("Quarter-final", [
        { a: A[0].id, b: B[1].id },
        { a: C[0].id, b: D[1].id },
        { a: B[0].id, b: A[1].id },
        { a: D[0].id, b: C[1].id },
      ]);
    } else {
      const T = table(t, 0);
      add("Qualifier 1 and Eliminator", [
        { a: T[0].id, b: T[1].id },
        { a: T[2].id, b: T[3].id },
      ]);
    }
  } else if (last.name === "Quarter-final") {
    const w = last.games.map(won);
    add("Semi-final", [
      { a: w[0], b: w[1] },
      { a: w[2], b: w[3] },
    ]);
  } else if (last.name === "Semi-final") add("Final", [{ a: won(last.games[0]), b: won(last.games[1]) }]);
  else if (last.name.startsWith("Qualifier 1")) add("Qualifier 2", [{ a: lost(last.games[0]), b: won(last.games[1]) }]);
  else if (last.name === "Qualifier 2") add("Final", [{ a: won(t.rounds[t.rounds.length - 2].games[0]), b: won(last.games[0]) }]);
  else t.champion = won(last.games[0]);
}

/** still able to win it? */
const alive = (t: Tour): boolean => {
  if (t.champion) return t.champion === t.you;
  const rd = t.rounds[t.at];
  if (!rd?.ko) return true;
  if (yourGame(t)) return true;
  // straight into the final from Qualifier 1
  const q1 = t.rounds.find((x) => x.name.startsWith("Qualifier 1"));
  return rd.name === "Qualifier 2" && q1?.games[0].win === t.you;
};

/** your result; then the others', on to your next game (or the end) */
export function finishRound(t: Tour, mine: Fixture) {
  const rd = t.rounds[t.at];
  rd.games = rd.games.map((g) => (g.a === mine.a && g.b === mine.b ? mine : g));
  do playOthers(t);
  while (!t.champion && alive(t) && !yourGame(t));
  if (!alive(t) && !t.out) t.out = stageOf(t);
  while (!t.champion && t.out) playOthers(t);
}
/** the last stage you played in, for the summary */
export function stageOf(t: Tour) {
  for (let i = t.rounds.length - 1; i >= 0; i--) {
    const g = t.rounds[i].games.find((x) => x.a === t.you || x.b === t.you);
    if (g?.win) return t.rounds[i].ko ? (t.rounds[i].name.startsWith("Qualifier 1") ? "play-offs" : t.rounds[i].name.toLowerCase()) : t.kind === "world" ? "group stage" : "league stage";
  }
  return "group stage";
}
