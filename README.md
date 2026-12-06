# Kirisato ASCII

A one-player version of *Cats of Kirisato* drawn in coloured characters. It follows the build on the game's :8444 test server (0.17.0 MapEA, Yasu's 0.16m map work). It's a toy to play while the art is in progress, and a test bench for trying ideas.

- Page: https://crimisondust.github.io/kirisato-ascii/
- Plan: https://crimisondust.github.io/kirisato-ascii/plan/
- Ema's mood board: https://crimisondust.github.io/kirisato-ascii/ema/

Plain HTML and JavaScript, no build step. To try it locally, serve the folder with any small web server and open it in a browser.

Status: step 6 of 8 (stations and the shrine). Walk the three 0.16m painted maps in glyphs. Tamed cats wander, nap at the nap spots and notice you; tap one for its card. Press E by a pick-up to gather it into your bag (I, or the Bag button), as the test server does. Press E by a station or the shrine to repair it, cook, or move items to shared storage; once its station is repaired, a tamed cat works its talent job. Start a world with a few cats already tamed, from a cast rolled like Crim's Cat Maker mock. Day and weather (step 3) are skipped for now.

The cats and travelers are small 3D models printed in characters (`game/figure.js`, `game/catart.js`, `game/travelers.js`). `tools/cat-preview.html` shows every pose, direction and coat, big.

To update the maps and the cat, item, station and shrine data from the game repo (read only): `node tools/sync-maps.mjs --repo ../catsofkirisato --commit origin/codex/map-ea-wip`. It needs only Node.
