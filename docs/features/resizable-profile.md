# Resizable elevation profile

Item 13 of the [backlog of 2026-11-12](next.md).

## Why

The profile under the map is either folded (a bar with the curve) or open at a fixed height (a 6 rem chart, then the legends and details, capped at 45 % of the window). Someone who wants a big chart to read the climbs, or a thin one to keep the map large, cannot choose.

## Who it is for

The author first, on a wide screen (mouse and keyboard). On a phone nothing changes: the light profile stays in the sheet, which already has its three heights ([mobile-sheet.md](mobile-sheet.md)).

## What done looks like

1. **A drawer with a free height.** On a wide screen the top edge of the profile is a handle: dragging it up or down sets the height of the drawer continuously, between a minimum and a maximum. The height is kept on the device as a share of the window (`localStorage`, `voie-libre.profile-height`, never sent) and applied again at the next visit and when the window is resized.
2. **The fold is the minimum.** The chevron goes. The lowest height is today's folded bar (title, thin curve, the figure of the cursor). A tap or Enter on the handle goes from the folded bar to the last height used (30 % of the window the first time) and back. The profile is folded by default, as today.
3. **Limits.** Minimum: the folded bar. Maximum: 60 % of the window, so the map keeps at least 40 %.
4. **The content follows the height**, in three tiers (thresholds are constants, to tune by eye):
   - **Low** (folded bar up to about 11 rem): the thin curve and the figure of the cursor; no axes, no bands.
   - **Medium** (about 11 to 20 rem): the curve with its axes, the grade bands and the distances; selecting a stretch still highlights it on the map.
   - **Tall** (above about 20 rem): add the surface bar and its legend, the grade legend, the "Colour the descents" switch, the figures of the stretch and the "Zoom on the map" bubble, the source line.
     The chart takes the height that the tier leaves it (it is 6 rem today); the drawer never scrolls in low and medium.
5. **Keyboard and screen readers.** The handle follows the window splitter pattern: `role="separator"` with `aria-orientation="horizontal"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax` (in percent of the window), a translated label; Arrow Up and Down change the height by a step (2 % of the window), Home and End go to the minimum and the maximum, Enter and Space fold or unfold. Dragging is pointer events (`touch-action: none` on the handle), one gesture for mouse and touch screens of a laptop.
6. **Phone and narrow windows**: unchanged; the drawer and its handle exist only where the full profile is shown today.

## How we check

- Specs for the pure rules: clamp between minimum and maximum, share of the window and back, the tier of a height, the keyboard steps, a stored value out of range.
- A spec for the storage (default, saved, corrupt value, `localStorage` unavailable).
- Component specs: the handle's attributes, keys, a drag through pointer events changing the height, the fold toggle returning to the last height, each tier showing the right parts, nothing resizable at phone width.
- A look in the browser pane at three heights, a window resize, both languages. The pane has no WebGL, so the route is made through the search fields.

## Out of scope

- The phone and the sheet; snapping to fixed heights; a different height per profile (road, gravel, trail); resizing the map side panel.
- Touch use of the handle on a tablet is not designed or checked here.

## Decisions taken in the interview (2026-11-22)

- Wide screens only.
- Free height with three content tiers, not snapped heights.
- The fold is the minimum height; the chevron goes.
- Maximum 60 % of the window.

## How it went

Built in 5 steps, one commit each: the pure rules (`profile-height.ts`); the storage (`ProfileHeightStore`); the drawer (handle, pull, keys, fold, chart height); the content by tier; docs.

### Changes from the brief

- A press on the handle that does not move is a tap and folds or unfolds; the whole title bar still does the same (and a swipe on it), so the chevron went without taking away the big target.
- An arrow up on the folded bar opens it at the last height rather than one step above the bar; an arrow down that reaches the bar folds.
- The chart never gets under 4 rem when it is medium or tall (1.5 rem when low); a very short window scrolls inside the drawer rather than squashing it.
- Folded is not kept between visits (the profile starts folded, as before); only the height is.

### Checked

Specs for the pure rules, the storage, the handle (attributes, keys, pointer pull, fold by pulling to the bar, tap, cancel, limit at 60 %) and each tier. In the browser pane (a made-up route put in the store, no map: the pane has no WebGL): folded bar 60 px, 240 px by arrow up (medium: axes and bands), 128 px low (the thin curve only), 403 px at the maximum (everything, no scrolling inside at any height); the screenshots looked right at medium and tall.

Not checked: a real mouse drag in the pane (the specs dispatch the pointer events), touch on a tablet, the thresholds of 11 and 20 rem on other screens (first guesses), a window resized while open. At the maximum the drawer was 403 px on an 800 px window, not 480: the stage shrinks it so that the map keeps its minimum height, while `aria-valuenow` still says 60 %.
