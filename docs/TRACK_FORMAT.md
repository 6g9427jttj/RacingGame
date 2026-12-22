# Track format

A track is one JSON file in `tracks/`, listed in `tracks/index.json`. `buildTrack()` in `js/game/track.js` turns it into a closed loop of short road segments. It throws a `TrackError` with a readable message when something is wrong (unknown sprite, negative length, ...), and `npm test` builds every listed track.

To add a track: create `tracks/<id>.json`, add an entry to `tracks/index.json`, run `npm test`, and look at it in `lab/track.html?track=<id>`.

## Top level

| Field | Default | Meaning |
|---|---|---|
| `name` | `"Untitled"` | Shown in menus. Must match the name in `index.json` (a test checks this). |
| `theme` | `"forest"` | Colour set: `forest` or `desert` (see `js/render/themes.js`). |
| `seed` | `1` | Seed for the scenery scatter. Same seed, same trees, always. |
| `roadWidth` | `3200` | Full road width in world units (the car size is decided in Part 4). |
| `lanes` | `3` | Number of lanes (only changes the painted lane lines). |
| `laps` | `3` | Laps in a race (1 to 20). |
| `segmentLength` | `200` | World units per segment. Leave this alone unless you re-tune everything. |
| `rumbleLength` | `3` | Segments per light/dark stripe. |
| `closeLoop` | `true` | If the sections do not end at the starting height, add a final climb or descent so the lap closes at ground level. Hand-balance the hills (sum of `hill` = 0) to avoid a long extra ramp. |
| `sections` | required | The road, in order (below). |
| `scenery`, `props`, `autoSigns` | none | Roadside objects (below). |

World units: one segment is 200 units long and a lane is about 1070 units wide. Top speed in the race is 12000 units per second, which is 60 segments per second.

## Sections

The road is a list of sections, driven in order. A section is a stretch that eases into a bend and/or hill, holds it, then eases out.

```json
{ "enter": 25, "hold": 40, "leave": 25, "curve": 2.5, "hill": -8 }
```

- `enter`, `hold`, `leave`: segment counts (whole numbers, default 0, at least 1 in total). Or give `length` alone, which splits 25% / 50% / 25%.
- `curve`: how hard the road bends, **positive = right, negative = left**. During `enter` the bend eases in from straight, during `hold` it stays, during `leave` it eases back to straight. Typical values: 2 gentle, 4 medium, 6 hard, 8-10 hairpin. Range -12 to 12.
- `hill`: height change over the whole section, in segment lengths (1 = 200 units), positive = uphill. The slope eases in and out, so hills never kink. Typical values: 8 small roll, 15 big hill, 25 steep. Range -150 to 150.

Every section ends exactly at its target height, so the loop closes cleanly. A section with only `hold` is a straight.

## Scenery

`scenery` scatters sprites along the road using seeded randomness:

```json
{ "sprite": "pine", "every": 3, "side": "both", "offset": 1.5, "spread": 3.5,
  "chance": 0.85, "scaleMin": 0.9, "scaleMax": 1.5, "from": 0, "to": 1500, "jitter": 1 }
```

- `sprite`: one of `pine`, `oak`, `bush`, `rock`, `cactus`, `sign_left`, `sign_right`, `billboard`, `gantry` (the start/finish banner over the road, only used as a prop at segment 0). Everything except `bush` and `gantry` is solid: the car crashes into it.
- `every`: try one slot every N segments (default 4). `chance`: probability a slot is used (default 1). `jitter`: random shift along the road, in segments.
- `side`: `both` (default), `left` or `right`.
- `offset` and `spread`: distance from the road centre in half-road-widths. `offset` 1 is the road edge; the sprite sits at `offset + random * spread`. Keep `offset` at 1.15 or more so nothing grows out of the rumble strip, and far enough out that a solid object's collision zone does not reach the road: a test checks that every solid object stays clear of the road up to `|x| = 0.95` (a big rock needs `offset` of about 1.5).
- `scaleMin`, `scaleMax`: size multiplier range. `from`, `to`: segment range.

`props` places single objects exactly:

```json
{ "sprite": "billboard", "at": 14, "offset": -2.1, "scale": 1.1 }
```

`at` is the segment number, `offset` is signed (negative = left of the road). Put `{ "sprite": "gantry", "at": 0, "offset": 0 }` in `props` to draw the start/finish banner at the line.

`autoSigns` puts a warning sign before every bend that is hard enough, on the outside of the bend, pointing the way the road turns:

```json
"autoSigns": { "minCurve": 4, "lead": 24 }
```

## How it is drawn (for reference)

- `js/render/road.js` projects the nearest 240 segments, skips those behind hills, and draws ground, rumble strips, road and lane lines in seven batched fills. Scenery follows, far to near, fading out over the last third of the draw distance, cut off where a hill crest hides it.
- Sprites are painted by code (`js/render/sprites.js`), the sky and hills too (`background.js`), so the repo contains no image files.
- Tuning knobs live in `RoadRenderer` (`drawDistance`, `cameraHeight`, `fov`, `horizon`). The track lab (`lab/track.html`) has sliders for speed, draw distance and resolution.
