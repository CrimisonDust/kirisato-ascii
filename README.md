# Kirisato ASCII

A one-player version of *Cats of Kirisato* drawn in coloured characters. It follows the build on the game's preview server, with the maps from Yasu's newer 0.16m map work. It's a toy to play while the art is in progress, and a test bench for trying ideas.

- Page: https://crimisondust.github.io/kirisato-ascii/
- Plan: https://crimisondust.github.io/kirisato-ascii/plan/

Plain HTML and JavaScript, no build step. To try it locally, serve the folder with any small web server and open it in a browser.

Status: step 2 of 7 (the map): walk the three 0.16m painted maps, turned into glyphs, with phone or keyboard controls and saves.

To update the maps from the game repo (read only): `node tools/sync-maps.mjs --repo ../catsofkirisato --commit origin/codex/map-ea-wip`. It needs only Node.
