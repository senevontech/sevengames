/* The field from above, drawn live in the corner of the picture. "Up" is the way the player is
   looking: down the pitch when batting, towards the batter when bowling. */
import type { Play } from "./play";
import { RING, ROPE, STEP, STUMPS } from "./sim";

export type RadarLook = { field: string; ink: string };
export function drawRadar(g: CanvasRenderingContext2D, size: number, p: Play, youBat: boolean, look: RadarLook) {
  const c = size / 2;
  const k = (c - 3) / (ROPE + 3);
  const s = youBat ? 1 : -1;
  const X = (x: number) => c + x * k * s;
  const Y = (z: number) => c + z * k * s;
  const disc = (x: number, z: number, r: number, fill: string) => {
    g.beginPath();
    g.arc(X(x), Y(z), r, 0, 7);
    g.fillStyle = fill;
    g.fill();
  };
  g.clearRect(0, 0, size, size);
  disc(0, 0, c - 1, "rgba(7,12,22,.72)");
  disc(0, 0, ROPE * k, "#2c7a35");
  disc(0, 0, RING * k, "#378d41");
  g.lineWidth = size * 0.009;
  g.strokeStyle = "rgba(255,255,255,.85)";
  g.beginPath();
  g.arc(c, c, ROPE * k, 0, 7);
  g.stroke();
  g.setLineDash([size * 0.022, size * 0.026]);
  g.strokeStyle = "rgba(255,255,255,.5)";
  g.beginPath();
  g.arc(c, c, RING * k, 0, 7);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = "#dcc79a";
  g.fillRect(c - size * 0.014, c - STUMPS * k, size * 0.028, STUMPS * 2 * k);
  const o = p.out;
  const f = o?.flight;
  const live = p.stage === "after" && f;
  if (live) {
    // the ball's path so far
    const n = Math.min(f.rope >= 0 ? f.rope : f.n, Math.floor(Math.min(p.since, o.fielding && !o.four && !o.six ? o.fielding.t : 99) / STEP));
    g.beginPath();
    for (let i = 0; i <= n; i += 2) g.lineTo(X(f.p[i * 3]), Y(f.p[i * 3 + 2]));
    g.strokeStyle = "#fff";
    g.lineWidth = size * 0.014;
    g.stroke();
  }
  const r = size * 0.027;
  p.spots((x, z, who) => {
    if (who === "bat") return disc(x, z, r * 0.8, "#ff8a3d");
    if (who === "chase") disc(x, z, r * 1.75, "rgba(255,255,255,.45)");
    disc(x, z, r * 1.22, look.ink);
    disc(x, z, r, look.field);
  });
  const b = p.ballAt;
  if (b) {
    disc(b.x, b.z, r * 0.95, "#10141d");
    disc(b.x, b.z, r * 0.72, "#fff");
  }
}
