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

## Plan

1. `laneRuns`: the lane of each stretch, pure, tested. → verify: spec.
2. The lines, surfaces, grades and arrows carry the lane; the driver offsets them; the ⇄ layer and image go. → verify: geojson spec, lint, type-check.
3. Look at the real map; docs and changelog. → verify: screenshot of both routes.
