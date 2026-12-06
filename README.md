# Kirisato ASCII

A one-player version of *Cats of Kirisato* drawn in coloured characters. It follows the game's 0.17 taming and maps build (`feature-taming-map-ea`), which is ahead of the :8444 test server for now. It's a toy to play while the art is in progress, and a test bench for trying ideas.

- Page: https://crimisondust.github.io/kirisato-ascii/
- Plan: https://crimisondust.github.io/kirisato-ascii/plan/
- Ema's mood board: https://crimisondust.github.io/kirisato-ascii/ema/

Plain HTML and JavaScript, no build step. To try it locally, serve the folder with any small web server and open it in a browser.

Status: all the plan's steps are built (day and weather skipped for now). Walk the three 0.16m painted maps in glyphs. Mugi waits wild at the shrine steps; tame her with Observe, Approach or Offer food: three points tame a cat, each cat dislikes one choice, and one counts double. Out in the world, Q observes, F offers food and C crouches. Once Odori's shrine is raised, more wild cats turn up one at a time. Pet and feed tamed cats for trust hearts; at two hearts they change jobs or follow you. Gather with E, repair the stations and the shrine, cook, and move items to shared storage. J opens the journal (cats, map, field notes), L the Action Log, and ` the console (`rations 20`, `repair fireplace`). New Game starts from scratch like :8444 (no tamed cats, an empty bag, everything broken, and the server's own cats in its order), or as a test sanctuary with some cats already tamed, from a cast rolled like Crim's Cat Maker mock.

The cats and travelers are small 3D models printed in characters (`game/figure.js`, `game/catart.js`, `game/travelers.js`). `tools/cat-preview.html` shows every pose, direction and coat, big.

**Building is ASCII only.** It isn't in the game; it's here to try the idea out. Press B in Shrine Hollow (open from the start while it's being tested) and place cushions, beds, toys, a cat tower, a shelter, lanterns, fences, stepping stones and flower pots. You can also move, resize or remove what's on the map, and save the layout as a file (`for_the_map` in it gives every change in the game map's own pixels). Moving is in `game/things.js`. The rules and costs are in `game/build.js`, the models in `game/buildart.js`, the bar in `game/buildview.js`. The rules for it aren't in `data/`, so the nightly check leaves it alone.

To update the maps, the journal's map page and the cat, item, station, shrine, dialogue and log data from the game repo (read only): `node tools/sync-maps.mjs --repo ../catsofkirisato --commit origin/feature-taming-map-ea`. It needs only Node (and ffmpeg for Mugi's portrait).

`node tools/check-game.mjs` says whether this game matches what the test server really runs. Crim's nightly task runs it with `--publish`: changed maps, art, lines and numbers are copied over, tried in a hidden browser (`tools/smoke.mjs`) and published; changed rules are ported by hand, so until then the title screen says "Rules behind". While the server runs an older build than this game, nothing is copied back and the title screen says "Ahead of the test server".
