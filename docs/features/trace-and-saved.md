# Voie Libre — Brief: saved route, edited route, imported trace

Follow-up to [route-panel.md](route-panel.md) and [undo.md](undo.md). This brief covers what the person understands about the route on screen: is it a saved route, a route being edited, an imported trace?

## Problem

A GPX file is imported: the route has a start, an end and no stop between them, but hundreds of points of geometry. The person moves a point or asks to calculate again, and the trace is gone: the engine only knows the two ends and draws the shortest way between them. Nothing said it would happen, nothing says what is on screen (the trace, a calculation, the saved copy), and the way back (undo, or opening the saved route again) is not offered. "Save" always makes a new copy, so the saved route and the one on screen drift apart without a word.

## Who and where

The author, desktop and phone. Local first: nothing here goes to the server.

## Scope

1. **A status line under the name of the route** says what is on screen, in a few words: "Imported trace" (geometry from a file, not calculated), "Saved" (what is on screen is the saved route), "Edited since saved" (with the name of the saved route). The line is hidden when there is no route.
2. **Back to the saved route.** While the route on screen came from a saved route and differs from it, a "Back to the saved route" button puts the saved copy back (`loadSaved` from the store, no request, one step of history so that undo brings the edit back).
3. **The saved trace stays visible while editing.** The saved geometry is drawn on the map as a thin grey dashed line while the route on screen differs from it. It goes away when the two are the same again, or when the route is saved or cleared.
4. **A warning before a calculation replaces a trace.** When the route on screen is an imported trace that was edited, the "Changed since" notice adds "The route is calculated again from its points, so it can differ from the imported track", next to "Back to the saved route" (a line that stays, instead of a toast shown once: nothing to dismiss, and it is still there when the calculation is slow or fails).
5. **Two save buttons for a route that comes from a saved route and was edited.** "Update" replaces the saved route (same id and name, new geometry, points and numbers); "Save a copy" makes a new one, as "Save" does today. A route that does not come from a saved one keeps the single "Save".
6. **An imported trace keeps its shape when edited.** On the first edit of an imported trace (a drag, a new stop, a profile change, "Calculate again"), the trace is converted into stops placed along it, then the edit is applied: the calculation follows the trace through them instead of taking the shortest way between the ends. Nothing changes until the first edit: the import stays exactly as saved, and opening it never computes.
   - Stops are placed by simplifying the geometry (Douglas-Peucker on projected points, with a budget): at most one per 3 km of track and never more than the API accepts (20 points in all), none where the track strays less than 50 m from a straight line, never at the ends. A track under 3 km, or an almost straight one, gets none.
   - The stops are plain stops: the person can move, remove and reorder them like any other. They get no name.
   - The saved copy is not touched by the conversion (see 5).

## Out of scope

Merging two routes, comparing two saved routes, a history of versions of a saved route, shared links (they stay a copy of a saved route), editing the trace point by point, snapping the trace to the ways (the stops follow the trace, the engine chooses the way between them).

## Constraints

- The state and the rules live in `PlannerStore`; the line, the buttons and the message in `Planner` and `saved-routes`; the grey line in the map driver next to the preview line (`setPreview`). No API change.
- Whether a route is an imported trace comes from what was saved (a flag on the stored route, absent for routes saved before: those are treated as calculated, nothing is guessed from their geometry).
- "Back to the saved route" and "Update" need the saved record: read it from `ROUTE_STORE` by id; a saved route deleted meanwhile makes both disappear (`forgetSaved`).
- No hard-coded UI string: Transloco keys in `en.json` and `fr.json`.

## Done means

- `planner-store.spec.ts`: the status of a loaded saved route, an edited one, an undone edit, an imported trace; "back to the saved route" restores points and geometry with no request and can be undone; the stops of a trace (count, ends excluded, straight line gets none, cap of 40).
- `route-planner.spec.ts`: an edit of an imported trace sends the stops, not only the two ends; opening one sends nothing.
- `saved-routes.spec.ts`: "Update" keeps id and name and replaces the content; "Save a copy" adds one; a flag `trace` is stored for imports.
- Seen in the browser: import a GPX, drag a point, read the line and the message, go back; edit a calculated saved route and update it.

## How it went

Done in five steps, each committed with its tests:

1. **Status line and back to the saved route.** `PlannerStore.editedFrom`, `revertToSaved` (one step of history), `SavedRoute.trace` set by the importers and kept in the backup file. The notice is a template of its own so it stays while the route is being calculated or failed: the first version hid it with the save form, which showed in the browser as soon as the API was unreachable.
2. **The saved route on the map and the warning.** A `setSavedTrace` layer (thin, grey, dashed, under the route lines). The warning is a line in the notice instead of a toast shown once: nothing to dismiss, and it is still there when the calculation is slow or fails.
3. **Update and Save a copy.** `RouteStore.replaceContent` keeps id, name, laps and share and drops `trace`.
4. **Trace to stops.** All edits go through `PlannerStore.setPoints`, so one hook (`shapeLikeTrace`) covers a click, a move, a reversal; the drag, the loop closing, the profile, the alternatives and "Recalculate" have their own call because they do not go through it. A drag keeps working because it is computed from where it started. Checked against a real BRouter with a made-up GPX: a profile change on the track turned its two points into seven and the calculated route followed the track's shape.
5. **Docs and changelog.**

Left as it is: the stops sit on the track, not on a way, so a track that is not on roads (or a road the engine cannot use) makes the route detour around a stop; the points of a track that came with its own `<rtept>` are kept as they are (no stops added).
