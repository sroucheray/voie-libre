# What's new in Voie Libre

What changed in each version, written for the people who use the app. The newest comes first. The code, the reasons behind each change and the technical notes are in [docs/features](docs/features/README.md).

## 0.6.5 — December 31, 2026

- **A route that is only shown has its fields greyed.** The place fields, the sport choice, the loop button and the number of routes offered are greyed while a route is opened for looking, until you press "Edit this route".

## 0.6.4 — December 31, 2026

- **3D relief (to try).** A new box in the layers panel raises the ground and tilts the map, to see the hills of a route. It needs the relief to be on.

## 0.6.3 — December 30, 2026

- **Your route is still there after a reload.** The saved route (or imported track) on screen comes back when you reload the page, as if you had opened it from the list. A route you were planning and had not saved is not kept.
- **A saved route opens for looking, and editing is a choice.** A route opened from the list, imported or brought back after a reload can no longer be changed by mistake: press "Edit this route" to change it, and "Done" to go back to looking (it asks first if you made changes, which are dropped). A route you are planning is editable as before.

## 0.6.2 — December 30, 2026

- **The shade shows with surface and grade colours too.** The light-to-dark shade along a route with several passes was hidden under the colours of the surface and of the grade, which are on by default: a thin line of the shade now sits on top of them.

## 0.6.1 — December 30, 2026

- **Passes over the same street are told apart.** When a route goes through the same place more than once (a loop that comes back along a street, several laps), each pass now has its own line beside the other, with its own arrow, instead of one line drawn over itself. The two-way arrow is gone: the arrows now show each pass. Each pass also has its number (1, 2, 3…) on its line, always readable from the bottom even when you turn the map, and a route like this is shaded from a light colour at its start to a dark one at its end (when the route is not coloured by surface or grade).

## 0.6.0 — December 30, 2026

- **A Running profile.** Next to Road, Gravel and Trail, "Running" plans a run on streets, cycle paths and firm tracks, away from main roads. Trail keeps footpaths and tracks first. Points you place snap to the nearest street or path, loops by duration start from 10 km/h, and an exported course is a running one.
- **The name of a shared route in the preview.** When you send the link of a shared route in a message or on a social network, the preview now shows the name of the route, with its distance and climb.
- **A start screen instead of plain text.** While the app loads, you now see the logo on a clean background instead of a page of unstyled text.
- **You can tell what is on screen.** A route you edited says which saved route it comes from, with a button to go back to it (and undo brings your edit back). An imported track says it is shown as in the file and not calculated, and warns you when an edit will calculate it again. While you edit, the saved route stays on the map as a thin grey dashed line, so you can see what changed.
- **Update a saved route, or keep a copy.** When you edit a route that comes from a saved one, "Update" replaces the saved route and "Save a copy" adds a new one beside it.
- **An imported track keeps its shape when you edit it.** Before, moving a point or calculating again turned a GPX track into the shortest way between its ends. Now the first edit places stops along the track, so the new route follows it.

## 0.5.1 — December 29, 2026

- **Climb of an imported route now works.** A GPX file without elevation could not get its climb calculated on the website, so it could not be shared either. "Calculate the climb" now finds the elevations, the route shows its profile, and it can be shared.

## 0.5.0 — November 22, 2026

- **Clearer on a phone.** The welcome screen and the loop window now open over the bottom panel, with a dimmed background. The panel starts half open so you can see it is there, then slides down by itself a second after the map has loaded; touch it first and it stays where you put it.
- **"Go back to the start".** The button, the start marker and the window that used to say "Close the loop" now say "Go back to the start", and its first choice reads "Along your stops".
- **A menu on a point.** A long press (phone) or a right click (computer) on a point no longer removes it at once: a small menu offers "Remove this point" and, on the end of a finished route, "Continue after this point".
- **Choose the height of the elevation profile.** On a computer, pull the top edge of the profile up or down (or use the arrow keys when it is selected). The higher it is, the more it shows: a thin curve first, then the axes and the steepness colours, then the surface, the legends and the figures of a selected stretch. Your choice is remembered on your device. The little arrow to fold it is gone: pull it down to the bottom, or press Enter, to fold it.

## 0.4.2 — November 14, 2026

- **Import more kinds of files, several at once.** "Import…" now takes GPX files, FIT files (from a watch or a bike computer) and the routes file made by "Export all…", and you can pick many files in one go. A short message sums up what was added and names the files that could not be read.
- **Pop-ups for file actions.** Importing, exporting all your routes, choosing a file format for one route and deleting a route now open a pop-up, instead of changing the list in place. Renaming still happens in the route's card.
- **See at a glance which routes are shared.** A route with an active link shows a badge "Link active until…", and its button reads "Manage sharing". "Delete the sharing" stops the link right away.

## 0.4.1 — November 14, 2026

- **One kind of link, easier to understand.** Sharing now always makes a short link whose copy is kept for a day, a week or a month, then removed. The older link that carried the whole route inside its address is gone.
- **"Share…" saves the route first** if you had not saved it yet, so you never have to think about it.
- You can share the same route again as soon as its link has expired.

## 0.4.0 — November 14, 2026

- **Anonymous visit counts.** The app now counts visits and the use of a few features, in aggregate: no cookie, no identifier, nothing about you, your places or your routes. You can switch it off in the "About" window, and it is off when your browser asks not to be tracked.
- **Short links work for long routes.** A long route used to be refused when you made a link.

## 0.3.2 — November 14, 2026

- **Share a route.** Copy a link, show a QR code to scan with a phone, or use your phone's share menu. Whoever opens the link is asked what to do: save the route, just look at it, or export it as a file.
- **Back up all your routes in one file**, and bring them back on another device.
- **The map opens on all of France** the first time, then where you left it.
- **Install the app** on your phone or computer, from the "About" window, to open it from its own icon.
- On a phone, the panel takes the whole width, you can swipe it from anywhere, and swiping down no longer reloads the page. The full screen button, which did not work on Android, is gone.
- Better previews when the site is shared in a message, and easier to find in search engines.

## 0.2.2 — November 13, 2026

- **Build a route point by point.** Each click adds a place after the last one, until you press "Finish here". "Continue the route" opens it again.
- **Arrows on the route** show which way it goes: an arrow where you ride a stretch once, a double arrow where you ride it both ways.
- **Colour the route** by the kind of way (paved road, cycle track, unpaved way, path) or by how steep it is.
- **A closer look at the elevation profile.** Select a stretch to read its distance, climb, descent and grade in a bubble, with a button to zoom the map on it. Descents can be coloured or left plain, as you prefer for each sport.
- **Loops by time.** Ask for a loop of a given duration, based on your own speed for each sport, and choose how many alternatives to compare.
- **A phone-friendly panel.** On a phone the panel is a sheet you pull up and down, with a short summary when it is folded, and the header makes room for the map.
- A clearer route panel, a side panel you can widen, and a "My position" button at the end of each place field.
- A welcome screen on your first visit, a way to support the project, and the version number in the "About" window.

## 0.1.0 — November 12, 2026

The first public version: plan road, gravel and trail routes on a map of France, with loops, elevation profile, shaded relief and optional aerial photos. Routes are kept on your device and can be exported as GPX or FIT files. It works offline for the areas you keep, in English and in French, with no account and no advertising.

_Versions 0.2.0, 0.2.1, 0.3.0 and 0.3.1 were never put online; what they held is in the next version listed here._
