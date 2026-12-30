# Viewing a saved route, and editing it on purpose

## Why

Two things are awkward with saved routes:

- After loading a GPX file (it becomes a saved route) and reloading the page, the map is empty: nothing keeps what was on screen.
- Opening a saved route puts it straight into editing: a click on the map adds a point, a marker or the line can be dragged by mistake. There is no way to look at a route (the profile, the passes, the surface) without risking a change, and no clear moment where one decides to use it as the base of a change.

## What done looks like

**Back after a reload.** The id of the saved route on screen is kept on the device (`localStorage`, never sent). At start, once the saved routes are read, that route is opened again, as a click in the list would, without any calculation. Nothing is restored when there was no saved route on screen (a route being planned, not saved, is lost as today; no draft is kept) or when the route no longer exists (nothing is said). A route edited since its save comes back as the saved one.

**Viewing and editing are two modes.**

- _Viewing_ is how a saved route opens (from the list, from an import, after a reload). The map does not react to clicks, the markers and the line do not move, the point menu (right click, long press) is off, Undo and Redo are not shown. The profile, the shared cursor, the zoom on a stretch, export, share and offline work as before.
- _Editing_ is today's behaviour. A route being planned (not saved) is in it from the start. A saved route enters it with a **"Edit this route"** button in the status line ("Saved: name"), also on the phone sheet; it edits the original (a change is written only by "Update"; "Save a copy" is the other choice, as now). "Done" goes back to viewing; with changes made, it asks first, and leaving puts the saved route back (as "Back to the saved route" does).

## How we check

- `saved-routes.spec.ts`: a route restored after a reload, nothing restored for a cleared or deleted one; the saved route opens in viewing, "Edit this route" switches, "Done" asks when edited.
- `planner-store.spec.ts`: the mode and the actions that are refused while viewing (add, move, remove, reverse, profile, loop…).
- `planner.spec.ts`: map clicks and drags do nothing while viewing.
- A look in a browser with WebGL: import a GPX, reload, see it again; try to click and drag in viewing, then edit.

## Out of scope

- Keeping a route that is not saved, or the changes made since a save, across a reload.
- Creating a copy when entering editing.
- Several routes at once.

## Plan

1. Back after a reload. → verify: spec and a reload in a browser.
2. The mode in `PlannerStore` and the actions it refuses. → verify: store spec. **Done.**
3. The map, the markers and the menus follow the mode; Undo and Redo hide. → verify: planner spec.
4. "Edit this route" and "Done" in the status line and the phone sheet; copy in en and fr; docs and changelog. → verify: spec and a look at the screen. **Done in the status line (the phone sheet shows the same one); a look at the screen is left.**
