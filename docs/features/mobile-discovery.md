# A phone app that is easier to discover

Item 18 of the [backlog of 2026-11-12](next.md).

## Why

On 2026-11-14 the author had someone who did not know the app try it on a phone. What they found hard:

- "Close the loop" (and "Boucler le parcours") meant nothing to them.
- They could not find the panel at the bottom of the map.
- A pop-up (the welcome screen) must sit over the panel, with a dimmed background so it is clearly the thing to deal with.
- A long press on a point removed it at once, which felt violent.
- Beyond these: the buttons are not ranked between the important ones and the secondary ones (not in this round, see below).

## Decisions taken in the interview (2026-11-22)

- **In this round**: the four points above. **Not in this round**: ranking the buttons by importance (needs an audit and its own brief; it stays in the backlog).
- **Panel**: starts at half height, then slides down to the peek, which shows the gesture. The three heights stay; no tab bar. A label and a chevron ("Route ↑") beside the grip were tried and removed on 2026-11-22: on a phone they looked like a stray button inside the folded panel.
- **Point menu**: the same small floating menu on a phone (long press) and on a computer (right click), replacing the direct removal.
- **Words**: "Go back to the start" / "Retourner au départ" in place of "Close the loop" / "Boucler le parcours".

## What done looks like

1. **Pop-ups over the panel.** On a phone every pop-up (welcome, loop dialog, share, about, opened route, menus) is drawn above the sheet, with a dimmed backdrop; the welcome screen uses a native `<dialog>` opened as a modal (top layer, native backdrop, focus kept inside, Escape) instead of a `z-index` overlay. First reproduce what is hidden under the sheet (the welcome and the loop dialog are the suspects) and fix every case found.
2. **Words.** The button of a route ("Go back to the start"), the magnet on the start marker (`planner.loop.hint`), the title and the hint of the dialog follow the new words, in English and in French. The dialog's first choice, today "Back to the start" / "Retour au départ", is renamed so that it does not repeat the button ("Along your stops" / "Par vos étapes"). "Make a loop" / "Faire une boucle" (one point) is unchanged.
3. **Panel when the app loads.** (Changed on 2026-11-22 after a first look on a phone: it went down too fast, and it should do so at every visit.) On a phone the sheet starts half open. Once the welcome screen is gone (if it was shown) and the map is loaded, it waits one second and then glides down to its peek. A touch of the sheet or of anything in it, or a move of the sheet by hand, before that cancels the descent and the sheet stays where the visitor put it. With reduced motion it jumps. Wide screens: nothing changes.
4. **The handle stays a plain grip.** (Tried and removed on 2026-11-22: a label "Route" with a chevron beside the grip, shown at the peek. The visitor read it as a display bug, a button that had no business inside the folded panel. The slide from half to the peek is what shows that the sheet can be pulled.)
5. **Point menu.** A long press (phone) or a right click (computer) on a marker opens a small menu by the marker instead of removing it: **Remove** on every point, and on the **end** point of an open or closed route also **Continue after this point**, which turns the end into a stop and reopens the route (the same step as "Continue", one step of undo). The menu closes with Escape, a tap outside, or a choice; removal keeps its undo toast. A loop's combined start/end marker offers Remove only.

## How we check

- Specs: the welcome as a modal dialog (open state, dismissing, focus), the first-visit sheet height and its move on "Start" (and not at later visits), the handle's label per state, the menu for each kind of point and what each action does to the store, the new keys in both languages (the translations spec).
- A look in the browser pane at phone size: the welcome over the sheet with its backdrop, the sheet gliding down, the handle at the peek, the menu next to a marker (made-up route set in the store: the pane has no WebGL, so a long press on a real marker is checked by spec only).

## Out of scope

- The hierarchy of the buttons (important or secondary); a bottom tab bar; moving the half-open state; any change to the wide screen layout, except that the point menu also opens on a right click.
- Touch on a real phone is not checked here.

## Plan

One commit per step after lint, build and targeted tests.

- [x] **1. Pop-ups over the panel.** Reproduce at phone size which pop-ups sit under the sheet; the welcome screen becomes a native modal dialog; fix the others found; specs.
- [x] **2. Words.** New wording of the loop button, the magnet, the dialog and its first choice, in both languages; specs that name the old texts.
- [x] **3. Panel when the app loads.** Half height at the start on a phone, down to the peek a second after the welcome screen is gone and the map is loaded; cancelled by a touch; specs.
- [x] **4. A handle that says what it is.** Done, then removed the same day (see item 4): the handle is a plain grip.
- [x] **5. Point menu.** The floating menu on a long press and a right click, "Remove" and "Continue after this point"; store action for the continuation; specs.
- [ ] **6. Docs and look.** `docs/implementation.md`, the one-liners of `CLAUDE.md`, `CHANGELOG.md` under "Next version", the index and `next.md`, the look in the browser pane; fold this plan into "How it went".
