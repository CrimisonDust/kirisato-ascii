# Changelog

Newest first.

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
