# 3D relief (prototype)

## Why

Climbs and descents are easier to read on a tilted map with raised ground than on a flat hillshade. The map already reads elevation tiles (`raster-dem`, Terrarium) for the hillshade, so MapLibre's terrain costs no new data.

## What it does

A "3D relief (tilts the map)" checkbox in the layers panel. On: `terrain` (exaggeration 1.3) and a `sky` are added to the style, and the view tilts to 60°. Off: the style loses them and the view goes back to flat. It needs the relief to be shown (the box is disabled otherwise), and is kept for the visit only (not stored).

The terrain is part of the style built by `buildBasemapStyle` (`terrain` option, only with `relief`), so a style rebuild keeps it; the tilt is a `jumpTo({ pitch })` when the choice changes.

## Looked at

In a browser with WebGL on the Corrida route (flat town): the terrain, the sky option, the lanes, the numbers and the arrows draw in perspective. Not looked at: a steep route, a phone, the ghost of the next point and clicks while tilted.

## Open questions

- The local relief archive (`RELIEF_SOURCE_KIND=local`) holds shading, not elevations: no 3D there.
- Lane offsets and pass numbers are tuned for a flat view; check them on a steep route.
- Offline areas do not include the elevation tiles of the view yet; a phone needs testing for speed.
- Whether to keep the choice, tilt freely, or open routes in 3D.
