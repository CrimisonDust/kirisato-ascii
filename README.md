# Kirisato ASCII

A one-player version of *Cats of Kirisato* drawn in coloured characters. It follows the build on the game's :8444 test server (0.17.0 MapEA, Yasu's 0.16m map work). It's a toy to play while the art is in progress, and a test bench for trying ideas.

- Page: https://crimisondust.github.io/kirisato-ascii/
- Plan: https://crimisondust.github.io/kirisato-ascii/plan/
- Ema's mood board: https://crimisondust.github.io/kirisato-ascii/ema/

Plain HTML and JavaScript, no build step. To try it locally, serve the folder with any small web server and open it in a browser.

Status: step 7 of 8 (taming, the journal and the Action Log). Walk the three 0.16m painted maps in glyphs. Mugi waits wild at the shrine steps; meet her, then tame her with a ration (Observe, Offer, Approach). Once Odori's shrine is raised, more wild cats turn up one at a time. Pet and feed tamed cats for trust hearts; at two hearts they change jobs or follow you. Gather with E, repair the stations and the shrine, cook, and move items to shared storage. J opens the journal (cats, map, field notes), L the Action Log. Start a world with a few cats already tamed, from a cast rolled like Crim's Cat Maker mock. Day and weather (step 3) are skipped for now.

The cats and travelers are small 3D models printed in characters (`game/figure.js`, `game/catart.js`, `game/travelers.js`). `tools/cat-preview.html` shows every pose, direction and coat, big.

To update the maps, the journal's map page and the cat, item, station, shrine, dialogue and log data from the game repo (read only): `node tools/sync-maps.mjs --repo ../catsofkirisato --commit origin/codex/map-ea-wip`. It needs only Node.
