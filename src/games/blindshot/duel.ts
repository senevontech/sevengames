/* Blindshot: the state of a duel. Turn by turn: one player hides, the other shoots, then they swap.
   Online each device keeps its own copy and the hiding place stays secret until the shots are done
   (see net.ts). */
import { HP, WEAPONS, damageOf, judge, type Aim, type Hide, type WeaponId, type Zone } from "./config";

export type Side = 0 | 1;
export type Shot = { aim: Aim; zone: Zone | null; damage: number };
export type Phase = "hide" | "aim" | "over";
export const other = (s: Side): Side => (s ? 0 : 1);

export class Duel {
  phase: Phase = "hide";
  /** half-turns played so far */
  turn = 0;
  hp: [number, number] = [HP, HP];
  shots: Shot[] = [];
  /** the hider's place: known to them, and to the shooter once the turn is done */
  hide: Hide | null = null;
  /** the cover the noise came from, or the next one */
  noise = 0;
  winner: Side | null = null;
  heads: [number, number] = [0, 0];

  constructor(
    public first: Side,
    public weapons: [WeaponId, WeaponId],
  ) {}

  get shooter(): Side {
    return this.turn % 2 ? other(this.first) : this.first;
  }
  get hider(): Side {
    return other(this.shooter);
  }
  get weapon() {
    return WEAPONS[this.weapons[this.shooter]];
  }
  get left() {
    return this.weapon.shots - this.shots.length;
  }

  hidden(noise: number, hide: Hide | null) {
    this.hide = hide;
    this.noise = noise;
    this.shots = [];
    this.phase = "aim";
  }

  /** judge a shot where the hiding place is known */
  zoneFor(aim: Aim) {
    return this.hide ? judge(this.hide, aim, this.weapon) : null;
  }

  fired(aim: Aim, zone: Zone | null): Shot {
    const damage = zone ? damageOf(zone, this.weapon) : 0;
    const s: Shot = { aim, zone, damage };
    this.shots.push(s);
    const h = this.hider;
    this.hp[h] = Math.max(0, this.hp[h] - damage);
    if (zone === "head") this.heads[this.shooter]++;
    if (this.hp[h] <= 0) this.winner = this.shooter;
    return s;
  }

  get turnDone() {
    return this.winner !== null || this.left <= 0;
  }

  /** the shots are done (or time ran out): swap sides, or finish */
  next() {
    if (this.winner !== null) {
      this.phase = "over";
      return;
    }
    this.turn++;
    this.phase = "hide";
    this.hide = null;
    this.shots = [];
  }
}
