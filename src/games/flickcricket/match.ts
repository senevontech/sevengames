/* Flick Cricket's scorebook: two innings of a few overs, the chase, and super overs. */
import type { FieldKey, HowOut, Level, Outcome } from "./sim";

export type BatCard = { runs: number; balls: number; fours: number; sixes: number; out: HowOut | null };
export type Innings = {
  /** who bats: the player or the computer */
  bat: "you" | "cpu";
  runs: number;
  wickets: number;
  /** legal balls */
  balls: number;
  extras: number;
  cards: BatCard[];
  striker: number;
  other: number;
  /** this over's balls, as shown: "1", "4", "W", "Wd" ... */
  over: string[];
  /** runs after each over */
  worm: number[];
};
export type MatchState = {
  overs: number;
  maxWkts: number;
  level: Level;
  you: string;
  them: string;
  innings: [Innings, Innings | null];
  /** main match totals while a super over is played */
  superOver: number;
  knockout: boolean;
};

const card = (): BatCard => ({ runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
const newInnings = (bat: "you" | "cpu"): Innings => ({ bat, runs: 0, wickets: 0, balls: 0, extras: 0, cards: [card(), card()], striker: 0, other: 1, over: [], worm: [] });

export function newMatch(you: string, them: string, overs: number, level: Level, youBatFirst: boolean, knockout: boolean): MatchState {
  return { overs, maxWkts: overs <= 2 ? 5 : 10, level, you, them, innings: [newInnings(youBatFirst ? "you" : "cpu"), null], superOver: 0, knockout };
}
export const current = (m: MatchState) => m.innings[1] ?? m.innings[0];
export const isChase = (m: MatchState) => m.innings[1] !== null;
export const targetOf = (m: MatchState) => m.innings[0].runs + 1;
export const oversText = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const ballsLeft = (m: MatchState) => m.overs * 6 - current(m).balls;

export function inningsOver(m: MatchState) {
  const i = current(m);
  return i.balls >= m.overs * 6 || i.wickets >= m.maxWkts || (isChase(m) && i.runs >= targetOf(m));
}

/** write a ball in the book */
export function record(m: MatchState, o: Pick<Outcome, "runs" | "out" | "wide">) {
  const i = current(m);
  if (i.over.length && i.balls % 6 === 0 && i.over.filter((x) => x !== "Wd").length >= 6) i.over = [];
  i.runs += o.runs;
  if (o.wide) {
    i.extras += o.runs;
    i.over.push("Wd");
    return;
  }
  const c = i.cards[i.striker];
  c.balls++;
  c.runs += o.runs;
  if (o.runs === 4) c.fours++;
  if (o.runs === 6) c.sixes++;
  i.balls++;
  i.over.push(o.out ? "W" : String(o.runs));
  if (o.out) {
    c.out = o.out;
    i.wickets++;
    if (i.wickets < m.maxWkts) {
      i.cards.push(card());
      i.striker = i.cards.length - 1;
    }
  } else if (o.runs % 2) [i.striker, i.other] = [i.other, i.striker];
  if (i.balls % 6 === 0) {
    i.worm.push(i.runs);
    [i.striker, i.other] = [i.other, i.striker];
  }
}

/** the second innings, or a super over after a tie; false when the match is done */
export function nextInnings(m: MatchState): boolean {
  if (!inningsOver(m)) return true;
  if (!m.innings[1]) {
    m.innings[1] = newInnings(m.innings[0].bat === "you" ? "cpu" : "you");
    return true;
  }
  if (m.innings[0].runs === m.innings[1].runs && m.knockout) {
    // the side that chased bats first in the super over
    m.innings = [newInnings(m.innings[1].bat), null];
    m.superOver++;
    m.overs = 1;
    m.maxWkts = 2;
    return true;
  }
  return false;
}
export type Verdict = { winner: "you" | "cpu" | "tie"; text: string };
export function verdict(m: MatchState): Verdict {
  const [a, b] = m.innings;
  if (!b) return { winner: "tie", text: "" };
  if (a.runs === b.runs) return { winner: "tie", text: "Match tied" };
  const w = a.runs > b.runs ? a : b;
  const left = m.maxWkts - b.wickets;
  const by = w === a ? `${a.runs - b.runs} run${a.runs - b.runs === 1 ? "" : "s"}` : `${left} wicket${left === 1 ? "" : "s"}`;
  return { winner: w.bat, text: m.superOver ? "Won in the super over" : `Won by ${by}` };
}

/** who bowls this over: pace first and last, spin in the middle */
export const bowlerKind = (m: MatchState): "pace" | "spin" => {
  const o = Math.floor(current(m).balls / 6);
  return m.overs <= 2 ? (o === 0 ? "pace" : "spin") : o % 3 === 1 || (m.overs >= 10 && o % 3 === 2 && o < m.overs - 2) ? "spin" : "pace";
};
export const fieldFor = (m: MatchState): FieldKey => {
  const i = current(m);
  const part = i.balls / (m.overs * 6);
  return part < 0.3 ? "attack" : part < 0.6 ? "ring" : "spread";
};
/** how much the batting side has to go for it, 0 to 1 */
export function risk(m: MatchState) {
  const i = current(m);
  const left = Math.max(1, ballsLeft(m));
  const wk = (m.maxWkts - i.wickets) / m.maxWkts;
  let r = m.overs <= 2 ? 0.62 : m.overs <= 5 ? 0.5 : 0.4;
  r += (1 - left / (m.overs * 6)) * 0.25 - (1 - wk) * 0.3;
  if (isChase(m)) r = 0.18 + (((targetOf(m) - i.runs) / left) * 6 - 5) * 0.055;
  return Math.max(0.1, Math.min(1, r));
}
