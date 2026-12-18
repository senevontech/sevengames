# Ridgeway art

Renders of textured 3D scenes. The scripts that make them, and where the photo textures come from,
are in `asset-sources/ridgeway/` (see its README). To use a picture of your own instead, replace a
file here with one of the same name; keep the shape and the notes below.

## Worlds: `worlds/countryside/`, `worlds/desert/`, `worlds/snowpeaks/`

| File | Size (px) | Background | What it is |
|---|---|---|---|
| `sky.webp` | 1920 × 1080 | solid | Doesn't scroll. `WORLDS` in `config.ts` says where its horizon and sun are; the light shafts start at the sun. |
| `far.webp` | 2560 × 640 | transparent above | Mountains. Scrolls slowest, haziest. |
| `mid.webp` | 2560 × 640 | transparent above | Wooded hills. |
| `near.webp` | 2560 × 1024 | transparent above | Meadow with trees, right behind the road. |
| `ground.webp` | 1024 × 1024 | solid | Soil seen from the side, 10 m across. Repeats both ways. |
| `surface.webp` | 1536 × 288 | transparent above | The road's top edge, 6 m long. The wheels roll 34% down from the top; it fades out at the bottom into `ground`. |

All but the sky repeat sideways, so their left and right edges must match. The haze of distance is
part of the pictures. Light comes from the upper right.

## Vehicles: `vehicles/jeep/`, `buggy/`, `camper/`, `monster/`, `rally/`

- `body.webp`: side view facing right, without wheels, driver inside.
- `back.webp`: the same frame; what shows behind the wheels (wheel wells, springs, arms).
- `wheel.webp`: 384 × 384, seen straight on and filling the square. It spins, so it is lit evenly.

`body` and `back` cover a box of length × 1.12 by height × 1.9 metres around the chassis centre
(`VEHICLES` in `config.ts`), drawn `drop` metres lower.

## Props: `props/`

`coin.webp`, `coinBig.webp` (256 × 256, seen flat on: the game turns them), `fuel.webp`,
`finish.webp` (2.68 × 4.6 m, the pole at the left, standing on the bottom edge).
