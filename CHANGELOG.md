# Changelog

Newest first.

## Fix: phones turn sideways again (2026-12-06)

- Turning a phone sends a burst of resize events, and the step 2 update rebuilt the whole picture for each one, which could freeze the page mid-turn. It now rebuilds once per frame and checks again once the turn settles. It also listens for orientation and visual-viewport changes.
- The installed app may turn either way (`orientation: any`).

## Step 2, matched to the :8444 test server (2026-12-06)
- **Follows the :8444 test server**, 0.17.0 MapEA, instead of the 8443 preview server. Its map files are the same, byte for byte, as the ones here. Day and weather (step 3) are skipped for now.
- **Four times the detail:** one character now covers 4×8 game pixels instead of 8×16, so the paintings read almost as they do in the game.
- **The game's view and zoom:** 100% shows 1280×720 game pixels, as the game does. − and + at the top step 15% at a time, and the mouse wheel zooms too. It starts at 70%, the game's farthest, and goes out to 40%. On a phone held upright the view stays wide enough to read.
- **The traveler is the game sprite's size** and stays that size at every zoom. The camera follows its middle and stops 80 game pixels past the map's edge, like the game's.
- **Pick-ups show** where the test server draws them: branches, rocks and herbs with their soft shadows. Gathering itself comes in a later step.
- The map is drawn straight to pixels from pre-drawn characters: a full redraw takes about 16 ms instead of over a second. Water and wind redraw only the characters that change.
- The map files are smaller for their detail (1.2 MB for all three).

## Step 2: the map (2026-12-06)
- **The maps are Yasu's 0.16m painted maps** (branch `codex/map-ea-wip`, 0.17.0 at ca96d97): Shrine Hollow, the South Wilds and the East Wilds, with the trees and lanterns the game draws on top. These are newer than the preview server's art, at Crim's request.
- **Drawn like the Autumn Trail glyph demo:** brightness picks the character, edges become strokes, and each cell keeps the painting's colour. Open ground stays calm with dots, so paths read as paths.
- **It moves:** water ripples with a glint, and a slow gust rolls over leaves and grass. Reduced motion turns this off.
- **The game's collision and exits:** walls, water, the closed north path, the shrine, trees and the torii posts stop you, and walking into the east or south path takes you to the next map, as the game does.
- **You're an ASCII traveler** instead of an `@`: 7 characters wide and 8 tall, about the size of the game's own traveler sprite. Yasu wears a straw kasa and a blue robe, Crim a rose kimono with her hair up. Legs stride and arms swing as you walk, and the figure turns to face where you're going. Behind a tree or lantern it shows faintly.
- The top-left shows where you are (Work Yard, Cedar Whisperwood, South Wilds…). On a computer, Normal zoom matches the game's own scale.
- Saves keep the same format. A save whose spot is off the new map starts you at the arrival path, and says so.
- E no longer opens Firefox's quick find.

## Step 1: the shell (2026-12-06)
- The front page is now the game. You walk on a blank grid as a glowing `@` with your name above it.
- **Who's playing?** Pick Yasu or Crim. Each name keeps its own progress in this browser and shows "Continue" when there is some.
- **Walking matches the game** (preview 0.16.0): walk 130 and jog 190 game units a second, the same 1100 easing, the same spawn points and the same turn from screen directions to ground directions.
- **Phone controls like the hub demo:** a floating thumb stick in the lower left, a red E button, a Jog toggle and a ☰ menu. On a computer: WASD or arrows, Shift to jog, E to use, Esc for the menu.
- **Calm camera, as in Glyph Tank:** it holds still while you're near the middle and moves a whole character at a time.
- **Saves:** autosave every 5 seconds and when the page closes. Save to file / Load from file in the menu. Broken or unknown files are turned away with a message, and an unreadable browser save is kept aside, never deleted.
- Zoom (Far, Normal, Near) in the menu. The page can be added to a phone's home screen.

## 2026-12-06
- Plan page at `/plan`, styled with a glyph meadow header.
- Front page saying the game is coming, with a link to the plan.
