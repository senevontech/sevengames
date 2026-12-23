# Flick Cricket art

Everything here is made by the scripts in `asset-sources/flickcricket/` (Blender, headless). Don't edit
by hand: change the script and run it again.

| Files | What |
| --- | --- |
| `day0-3`, `night0-3` (`_lo` for lite mode) | the stadium, rendered with Cycles, one quarter each |
| `*_light.webp`, `*_env.hdr`, `meta.json` | light on the ground, reflections, exposure and sun |
| `grass`, `pitch`, `clay` | the ground |
| `batter`, `fielder`, `fielder_lo`, `keeper`, `umpire` `.glb` | people, one skeleton, one texture layout |
| `kit`, `kit_n`, `kit_r`, `trim`, `skin_*` | cloth and skin; team colours are painted on in the browser (`art.ts`) |
| `anims.bin`, `anims.json` | 32 movements at 30 frames a second (running at 60), packed to 16 bits |
| `poster.webp` | start screen |

Movements: the strokes, bowling action, catches and throws start from recordings in the Carnegie Mellon
motion capture database (mocap.cs.cmu.edu; free to use, including in products that are sold; created with
funding from NSF EIA-0196217), then reshaped by `clips.py`. Running (jog, run, sprint, batters' run) is made by `gait.py`; the keeper and umpire are posed by script.

Credits, all CC0: people from MakeHuman / MPFB; from Poly Haven `kloofendal_48d_partly_cloudy_puresky`,
`clay_floor_001` and `cracked_red_ground`. The rest is our own. No real team, league or maker's badge
is used; the bats and boards carry Senevon's name.
