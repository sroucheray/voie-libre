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

**Added after the first look** (the user asked to try the other two ideas too):

- **Numbers**: a white disc with the number of the pass (1, 2, 3…, beyond 5 the picture of 5) every 360 px along each lane, from zoom 13. A pass is the order in which a place is ridden; a place passed once has none. The disc is upright whatever the map's rotation.
- **Shade**: a route that has lanes goes from a light colour (`--map-route-start`) at its start to a dark one (`--map-route-end`) at its end, in about a hundred pieces. It is the line under the surface and grade colours, which cover it, so a thin line of the same shade is drawn over them; a route without shared stretches keeps its single colour.

## Out of scope

- The stretch highlighted from the chart, the cursor and the markers stay on the centre line.
- A street ridden three times or more: the third pass shares a lane with another.
- A number or a colour per pass.

## How it went

Asked after the shared route of a Saint-Sylvestre race: its data had almost no stretch ridden twice the same way (6 of 151 segments) but 94 ridden in opposite directions, so the first cut was the out-and-backs; the same-direction case came second. `segmentLanes` reuses the 8 m samples, the 12 m grid and the 30 m smoothing of the old `directionRuns`, which it replaces (no `kind`, no `echo`). Same-direction passes needed a gap along the route (100 m) so that a line never meets itself. Lanes are cut into the data (`lane` property) and moved by `line-offset`, because a pixel offset keeps its look at every zoom, where a shift in meters would vanish zoomed out. Seen on a real map with the route of the shared link: the long street of the race shows two lines, `←` and `→`, side by side, and so do the other shared streets. A third pass over a street shares a lane with another one.

**Numbers and shade:** the numbers could not be moved sideways by the style without turning with the line (an icon offset turns with the icon, an upright icon ignores the line), so the lanes of the numbers are shifted by hand in meters (`offsetLine`, from the pixels of `LANE_OFFSETS` at the current zoom) and recomputed on `zoomend`; with the icon aligned to the viewport the digits stay readable from the bottom even when the map is turned (a first try with `icon-keep-upright` left digits sideways on vertical streets). The pass number counts the separate earlier passes (100 m or more apart along the route) near each sample, so a street ridden three times shows 1, 2, 3. The shade is a property (`along`, from 0 to 1, or -1 for no shade) of pieces cut every hundredth of the route, read by an `interpolate` on the line colour. Seen on the real map, turned 70 degrees: the two passes of the long street read 1 and 2, light and dark.

**Shade on phones:** the first release showed the shade only under the plain colour, but surface is the default, so it was hidden for nearly everyone; the thin line over the surface and grade colours came after a report from a phone.
