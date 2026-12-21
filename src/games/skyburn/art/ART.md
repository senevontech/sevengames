# Skyburn art

Made by the scripts in `asset-sources/skyburn/` (see its README). Sources:

- Textures and rocks: [Poly Haven](https://polyhaven.com), CC0. Textures concrete_floor_worn_001,
  aerial_grass_rock, rusty_metal_02; models moon_rock_03, 05 and 06.
- `space/earth.webp`, `space/limb.webp`: NASA Visible Earth, Blue Marble "Land_shallow_topo_2048"
  (public domain), its sea recoloured; clouds and air made in Blender.
- `worlds/moon.webp`: NASA Scientific Visualization Studio, LRO colour map (public domain).
- `worlds/mars.webp`: Viking colour mosaic MDIM 2.1, NASA/JPL/USGS (public domain), warmed a little.
- `worlds/jupiter.webp`: Cassini map PIA07782, NASA/JPL/Space Science Institute (public domain).
- `worlds/` saturn, uranus, neptune, exo0 to exo2 and `things/ice*`: made in Blender for this game.
  They are our own impressions, not maps of the real planets.
- `things/coin.webp`, `things/coinBig.webp`: Ridgeway's coins.
- Rockets, launch site, clouds, airliner, balloon, satellite, debris, fuel cell: made here.

| Files | What they are |
|---|---|
| `rockets/<name>/stage<k>.webp` | One stage of a rocket, bottom stage first, cropped from a render of the whole rocket standing upright. |
| `rockets/<name>/picture.webp` | The shop's and hangar's picture: the rocket climbing to the upper right. |
| `pad/pad.webp` | The launch site, side on, 16 px per metre. `meta.json` → `pad.deck` is where the rocket stands. |
| `pad/field.webp` | The field beside it, repeated sideways. `pad.fieldGround` is its ground line. |
| `clouds/cu*.webp`, `clouds/ci*.webp` | Heaped clouds and high thin ones. |
| `land/land0-5.webp` | One countryside seen from 40, 120, 360, 1,080, 3,240 and 9,720 m by the same level camera; see-through with distance. The game stretches each down about the horizon as you climb and fades into the next. `meta.json` → `land`. |
| `space/limb.webp` | The curve of the Earth from 300 km up; `meta.json` → `limbHorizon` is how far down the horizon is. |
| `space/earth.webp` | Whole globe, lit from the right. |
| `worlds/<name>.webp` | Square, globe centred, lit from the right. `meta.json` `worlds.<name>.r` is the globe's radius against the picture's width (rings need the room). |
| `things/*.webp` | What the rocket meets: plane (faces left), balloon, satellite, fuel cell, debris0–2, rock0–2. |
| `meta.json` | Where each cropped picture sat in its render, sizes and scales (written by `finish.py`). |

Replace a picture with one of the same name and shape to change it; remake `meta.json` with
`finish.py` if its size changes.
