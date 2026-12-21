# Touchdown art

Made by the scripts in `asset-sources/touchdown/` (see its README). Sources:

- Ground detail textures and rocks: [Poly Haven](https://polyhaven.com), CC0. Textures moon_01,
  moon_02, moon_dusted_02, moon_meteor_01, moon_flat_macro_01, dirt_aerial_03, aerial_ground_rock,
  snow_02, snow_field_aerial; models moon_rock_01, 03, 05 and 06.
- `sky/earth.webp`: NASA, Apollo 17 photograph AS17-148-22727 (public domain).
- `sky/jupiter.webp`: NASA/JPL/University of Arizona, Cassini image PIA04866 (public domain).
- Terrain and landers: made here.

## Worlds: `worlds/moon/`, `worlds/mars/`, `worlds/europa/`

| File | Size (px) | What it is |
|---|---|---|
| `ground.webp` | 2048 × 2048 | The world lit by its sun, seen from straight above, 4096 m across. Repeats both ways. |
| `height.webp` | 1024 × 1024 | Lossless. Height in 16 bits: red is the high byte, green the low. |
| `detail.webp` | 1024 × 1024 | Fine relief, a few metres across: normal in red and green, brightness in blue. Repeats. |
| `meta.json` | | `lo`, `hi`: the height range in metres; `n`: the height picture's size. |

## Landers: `landers/<name>.glb` and `landers/<name>.webp`

The model stands with its feet at y = 0, engine nozzle down, metres. The picture is the shop's
and hangar's, on a transparent background. Names match `LANDERS` in `config.ts`.

`rocks.glb` holds four rocks; the game uses the first four meshes.
