# Lanes: telling the passes of a route apart

## Why

A loop that comes back along a street it already took (a circuit of out-and-backs, a race of several laps) is drawn as one line over itself: the two passes cannot be told apart, and the ⇄ of the direction arrows says "both ways" but not which pass comes when.

## What done looks like

Where the route passes the same place more than once, each pass gets its own line, side by side, like the lanes of a road:

- **Opposite directions** (an out-and-back): each pass is drawn to the right of its own way of travel, so the two lines part by themselves. Each keeps its own → arrow. The ⇄ goes away.
- **Same direction** (the same street taken twice): the first pass is drawn to the right, the later one to the left.
- **Taken once**: on the centre, as before.

The offset is in pixels (`line-offset`), so it stays about one line width at every zoom, and it applies to everything drawn on the route: the line, its white halo, the colours of the surface and of the grade, and the arrows.

A stretch counts as shared when most of it lies within 12 m of another part of the route, as `directionRuns` already decides for the out-and-backs; for the same direction the other part must be at least 100 m further along the route (a straight line never meets itself). A stretch under 30 m between two of the same lane takes that lane.

## How we check

- `route-direction.spec.ts`: one pass, out-and-back (same vertices, a few meters off, another road), the same street twice in the same direction, a stem with a loop.
- `route-geojson.spec.ts`: lines, surfaces and grades are cut where the lane changes and carry it.
- A look at the real map (a browser with WebGL) on the route of the shared link `ei3y6py3bt` and on a made-up loop of two laps.

## Out of scope

- The stretch highlighted from the chart, the cursor and the markers stay on the centre line.
- A street ridden three times or more: the third pass shares a lane with another.
- A number or a colour per pass.

## How it went

Asked after the shared route of a Saint-Sylvestre race: its data had almost no stretch ridden twice the same way (6 of 151 segments) but 94 ridden in opposite directions, so the first cut was the out-and-backs; the same-direction case came second. `segmentLanes` reuses the 8 m samples, the 12 m grid and the 30 m smoothing of the old `directionRuns`, which it replaces (no `kind`, no `echo`). Same-direction passes needed a gap along the route (100 m) so that a line never meets itself. Lanes are cut into the data (`lane` property) and moved by `line-offset`, because a pixel offset keeps its look at every zoom, where a shift in meters would vanish zoomed out. Seen on a real map with the route of the shared link: the long street of the race shows two lines, `←` and `→`, side by side, and so do the other shared streets. A third pass over a street shares a lane with another one.
