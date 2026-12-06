# Changelog

Newest first.

## The 0.17 taming (2026-12-06)

This game now follows the game's 0.17 taming build (`feature-taming-map-ea`, 9fe8b8a). The :8444 test server doesn't run it yet, so the title screen says "Ahead of the test server".

- **Three choices: Observe, Approach or Offer food.** Every cat dislikes one, by its personality, and one counts double, by its job. Three points tame it. A try it dislikes gives nothing, and the cat walks off. After any try, it needs an in-game hour. Food is only eaten when the offer works.
- **You learn as you go.** A wild cat's card shows `Taming ●○○` and a new trait with each point (brave or cautious, sociable or reclusive, hardworking or lazy). The journal and the Action Log show it too.
- **Tame out in the world.** Near a wild cat, stand still a second and press Q to observe, or F to offer food. Hold C to crouch: slower, and shy cats don't back away. Phones have Observe, Offer and Crouch buttons.
- **Wild cats act like themselves.** Cautious cats keep their distance and watch you. Brave, sociable ones sometimes come and sit by you. In between they sniff at herbs, keep watch or trot about, by their job.
- **In worlds from scratch, a few cats get another job**, so that no cat dislikes the very choice its job doubles.
- **Your worlds carry over.** Tamed cats stay tamed, with their jobs and hearts. A wild cat you were partway through taming starts over.
- Two small things differ from the game's build on purpose: a cat that stops to sniff at herbs moves on afterwards (there it never does), and the log leaves out an empty "World action" line after each try.
- The nightly check knows when this game is ahead of the test server, and never copies older rules back.

## The ~ console (2026-12-06)

- **Press ` (or ~) to open it.** `rations 20` puts rations in your bag (1 to 999), and `repair fireplace` fixes a broken station for free. Options lists every command, and `help` explains them. On a phone, open it from Developer view in the menu.
- **Each station's panel has "Repair this station"** under Dev controls.
- Both follow the game's 0.17 taming build, with its rules and words, and show in the Action Log. The :8444 test server doesn't have them yet.

## Keys no longer open the browser's search (2026-12-06)

- Pressing ` (or any other letter or symbol key) in the game doesn't open Firefox's quick search any more. Typing in text boxes and Ctrl+F still work.

## Start from scratch, like :8444 (2026-12-06)

- **New Game asks how the world starts.** "From scratch, like :8444" is picked first: no tamed cats, an empty bag, every station and the shrine broken, and Mugi waiting wild.
- **The test server's own cats.** It doesn't roll them: each cat's name, coat, traits and job follow from its number. A scratch world uses those rules, so the same cats turn up in the same order (Mugi, Sora, Yuzu, Kohaku, Hana, Kumo...), drawn after the game's ten painted cats.
- **No building there**, as on the test server. It can be turned on for that world under Developer view in the menu.
- **"Test sanctuary"** is New Game as it was: rolled cats, some already tamed, and building. Worlds you already have don't change.

## The giant lantern is the right size (2026-12-06)

- The stone lantern behind the red torii at the shrine stairs is now the size of the other lanterns and stands on the ground beside the torii, as in the game's 0.17 taming + maps build. The :8444 test server still has the giant one; once it's fixed there, this game uses the server's.
- If you'd already moved it in build mode, it stays where you put it, at the nearest size.

## No more getting stuck zoomed in on a phone (2026-12-06)

- Double-tapping a button no longer zooms the whole page. If the page does get zoomed, a two-finger pinch works anywhere, the map included, so you can zoom back out.

## Build mode opens right away (2026-12-06)

- While it's being tested, building and moving work from the start of a world, broken stations and the shrine included. Pieces still cost materials; Dev in the menu has "Add 10 of each". To go back to repairing first, turn off the Build switch under Dev.

## Move the whole map (2026-12-06)

ASCII only, like building. The game's own map isn't changed.

- **Move what's on the map.** In build mode (B), click a station, Odori's shrine, a tree, gate, lantern, rock or pick-up, then drag it. Stations and the shrine can move once they're repaired. What they do moves too: cats work at the new spot, and you walk round things where they are now.
- **The lasso (L)** moves any other bit of the painting: draw round it and drag it away. A cut can stand up or lie flat.
- **Smaller, bigger, remove.** The - and + buttons change a thing's size; Remove takes it off the map and Bring back returns it. Stations, the shrine and pick-ups can't be removed. Put back returns anything to where the game has it.
- **You still can't block the way** to a station, pick-up, exit, nap spot, cat or yourself.
- **Layout files.** Under Layout in the menu: Save layout, Save picture and Open layout, with Undo. The file lists every change in the pixels of the game's own map, so it can be given to Claude with "change the map to look like this".
- **Four new pieces:** a yarn ball and a feather toy that cats play beside, a cat tower with two perches and a mat, and a shelter for three cats. Keys 1 to 9 and 0 choose a piece.
- **Saves keep what you've moved.** Older worlds open as they were. If the game's painting changes, things cut from it go back to where the game has them.

## Building (2026-12-06)

ASCII only: this isn't in the game. Crim asked to try base building here first.

- **Press B, or the Build button, in Shrine Hollow.** It opens once Odori's shrine reaches level 1. To try it right away, turn on "Build before the shrine is raised" under Dev in the menu.
- **Six pieces:** a straw cushion (a nap spot for one cat), a big cat bed (for three), a stone lantern that glows, a fence that joins up with its neighbours, stepping stones and a flower pot. They're small 3D models printed in characters, like the cats.
- **Cats choose them.** Cushions and beds are a little comfier than the ground, so sleepy cats nearby tend to nap where you put them.
- **Placing.** A see-through copy follows the mouse, green where it fits and red where it doesn't, with the reason in the bar. Click to place; drag to draw a line of fences or stones. On a phone, tap the ground to move it, then tap it again or press Place. Keys: 1 to 6 choose, R turns or recolors, M moves, X takes back, Esc goes back a step.
- **Nothing is lost.** Pieces use wood, stone and herbs from your bag, then shared storage. Taking one back puts everything it cost in your bag, and moving is free. A bed with a cat asleep on it stays put.
- **You can't block the way** to a station, pick-up, exit, nap spot, cat or yourself. Cats walk round fences.
- **Saves keep what you've built.** Older worlds open as they were, with nothing built. If a map changes and a piece no longer fits, its materials go back in your bag.

## Step 8: the sync and the nightly check (2026-12-06)

- **The game says whether it's up to date.** The title screen and the menu show "Matches the test server", or "Rules behind" and what's missing, such as the new taming once it reaches the test server.
- **A nightly check** compares this game with what the :8444 test server really runs, file by file. Changed maps, art, cat lines and numbers are copied over, tried out in a hidden browser and published. Changed rules are still carried over by hand, so the game stays as it is and the label says so. If an update doesn't work, the game goes back as it was.
- It only reads the game's repo, and it leaves this one alone while someone is working in it.
- That was the last step of the plan. Day and weather (step 3) are still skipped for now.

## The cat card looks like the game's (2026-12-06)

- **Clicking a cat opens the game's portrait view.** It sits along the bottom with the world in view above: the cat in its arched navy and gold frame, the nameplate with its blossom crest, the parchment with Bond, Pets, Mood, Energy and Traits, and the numbered plaques at the right. The frame, blossoms, waves and plaques are redrawn as shapes; no game art is copied.
- **Mugi's portrait is her own from the game**, printed in characters. Every other cat gets a close-up in the same pose, in its own coat and eye colour, also in characters. They breathe and blink, and close their eyes when asleep.
- **Orders works like the game's:** job tiles with levels and "Prefers", the forager's choices one step in, and follow and nap at the side. Keys 1 to 4 press the plaques, Esc goes back, E leaves.
- **On narrower screens and phones** it uses the game's smaller layouts. The thumb stick, Jog and E step aside while a cat's card is open; Leave brings them back. The camera keeps you in view above the card.
- Favorites are now set in the journal only, as in the game. The developer view is the Dev button on the card.
- The sync reads Mugi's portrait with ffmpeg; without ffmpeg it keeps the last one.

## Step 7: taming, the journal and the Action Log (2026-12-06)

- **Wild cats, from the :8444 test server.** A New Game starts with Mugi wild at the shrine steps. Once Odori's shrine reaches level 1, the next cat of your world's cast turns up at the game's sighting spots, one at a time. Walk within about 300 steps and it's logged: until it's tamed you know only its coat and where you first saw it ("Ginger tabby · Shrine Hollow"); its name, job and traits stay hidden, as in the game.
- **Taming, the test server's way (one meeting).** Open a wild cat's card up close, then Observe, Offer one ration from your bag, give it space while it sniffs and eats, and Approach when it's ready. Its name is revealed, it gets its first trust heart and starts its talent job. The 0.17 taming Crim and Yasu agreed isn't on the test server yet; the developer view shows those choices.
- **Bonding.** Pet and Offer food on a tamed cat's card; the first each day earns trust (1 and 2 points), and hearts come at 2, 5, 9 and 14 points. At two hearts you can change a cat's job, set a forager's focus and ask it to follow you. Petting after that is just for fun. Mugi's gift is hinted at three hearts and works at four: an extra ration each time she cooks.
- **Orders, naps and favorites.** Nap now, Resume routine, Wake a sleeping cat, and ☆ Favorite. A job change for a sleeping cat waits until it wakes. A follower walks with you and earns Pathfinder experience, but waits at the edge if you take a path to another map.
- **The journal (J, or the Journal button).** Cats: everyone you know, with search, filters, sorting and a profile; wild cats show ??? where the game hides things. Map: the test server's journal page in characters, with markers for your cats, wild cats where they were last seen, and you; mist covers areas you haven't walked into yet. Field Notes: landmarks you've found, the help line and the shrine's history.
- **The Action Log (L, or the Log button).** What the game logs: cats at work, resting and at play, bonds, wild cats, stock, inventory and the world. Filter by kind, by cat (tap a name) or problems only, show detail, search, pause, copy and download. It's not saved, like the game's.
- **Saves keep** wild cats and how far a meeting got, trust hearts and bonds, favorites, following, and the journal's finds. A world from step 6 opens with its tamed cats at one heart.
- **The title painting shows its real characters** now; before, every one was drawn as a dash.
- The sync now copies the game's dialogue, log events, exploration data and the journal's map page, and flags "rules behind" if the taming, bonding, orders, journal or log code changes.

## Step 6: stations and the shrine (2026-12-06)

- **The five stations and Odori's shrine, from the :8444 test server.** The fireplace, wood pile, mining pile, supply cache and map stand stand at their spots in Shrine Hollow. Until their pictures arrive, the test server draws each as a small hut, grey with a ring round it while broken; here it's the same hut in characters, with a label like "Fireplace · Broken" or "Level 1". The trail cache, where working cats leave what they find, is there too.
- **E opens a station or the shrine** when it's in reach and nearer than every cat and pick-up, as in the game. The hint line says "E · Fireplace". Walking away closes the panel.
- **Repairing.** A station's panel shows what the next level costs and what's been put in. Contribute 1 or Contribute all, from your bag or from shared storage. A station can go one level above the shrine at most, and the test server only allows level 1 for now. The shrine needs every station at its next level; its panel shows which are ready. Shrine level 1 unlocks wild cats (taming comes in step 7).
- **The fireplace cooks:** one herb into two rations, with a small fire while it burns. **The supply cache** moves items between your bag and shared storage, 1 or all at a time, and collects the trail cache into your bag. Like the game, storage works even while the cache is broken.
- **Cats at work.** Once its station is repaired, a tamed cat goes there and works its talent job, at the game's speeds: the hearthkeeper cooks shared herbs into rations, foragers and miners fill the trail cache (a gem every 5th mining task), couriers carry it into shared storage, and pathfinders scout (there are no wild cats to find yet). A cat's card shows where it works and how many tasks it has done. Cats keep their talent job, because changing jobs needs trust hearts.
- **Saves keep** each station's and the shrine's level and progress, the trail cache, and each cat's work. A world from step 5 opens with everything broken and an empty trail cache, as a New Game starts on the test server. A save with broken station data is turned away, not patched up.
- **Developer view:** "Repair everything" and "Break everything".
- With a panel open on the right, messages show in the space left of it.
- The sync now copies the game's station, shrine and job data, and flags "rules behind" if the station, shrine or job code changes.
- **The plan changed:** step 7 is now taming, the journal and the Action Log, and step 8 the sync and nightly. Mugi's tutorial is left out, because the test server has it switched off.

## Step 5: gathering and the bag (2026-12-06)

- **Gathering, from the :8444 test server.** Walk up to a branch, a rock or a herb patch and press E (or tap E): it takes 1¼ seconds, and the items go into your bag. Moving, or walking out of reach, stops it. After that the pick-up rests for 45 seconds. A cat in reach still comes first, as in the game.
- **A hint line** above the controls says what E does where you stand: "E · Gather wood (+3)", or how long a pick-up has left to rest.
- **How it looks:** the pick-up E would gather gets a gold ring on the ground; a resting one fades to about a third; a ring fills up over your head while you gather, and "+3 Wood" pops up when it's done. Crim and Yasu crouch and reach down to gather.
- **The bag.** Press I, or the Bag button at the top, for what you carry: wood, stone, herbs, rations and gems, with the game's own note. It's read only, as in the game; the supply cache, where items move to shared storage, comes with the stations in step 6.
- **Saves keep the bag** and which pick-ups are resting. A world from step 4 opens with an empty bag, as a New Game starts on the test server. A save with a broken bag is turned away, not patched up.
- **Developer view:** "Add 10 of each" puts 10 of every item in your bag.
- The sync now copies the game's item, gathering, bag and new-world data into `data/game/`, and flags "rules behind" if the gathering or bag code changes.
- On a phone, the place name sits under the buttons at the top, so the zoom no longer covers it.

## Ema's mood board (2026-12-06)

- **A public page for Ema**, at `/ema/`: her mood board for the game, Pinterest style, sorted by act and shrine, with her personality, the lore she's curious about and what she's added lately. Her icon is a wooden ema plaque with a calico cat face. Every picture is a simple sketch drawn in code; the real reference stills stay private, and no one is named.
- **Ema walks the page**, after the ema-pet widget: an ASCII cat along the bottom who walks while you scroll, naps when you stop, purrs when petted and talks when clicked. The × lets her nap out of sight; "Ema" calls her back. She stays still for reduced motion.
- **The board is transparent behind her** now, with a soft outline on her letters.
- **A yarn ball (`@`) to play with.** She chases it, crouches and wiggles, pounces in an arc and bats it away (`>w<` when she gets it). Tap the ball to toss it for her; now and then she plays on her own.
- **Ask Ema to find…** search under the title. It filters the pins (within the chosen board, if any), and she tells you how many she sniffed out, or that she couldn't find it yet.
- Tapping the board that's showing goes back to the full board, and the filters no longer get cut off on phones.

## Step 4: the cats (2026-12-06)

- **Title, New Game and Load screens** after Crim's Cat Maker mock. The title shows the game's title painting in glyphs, with Continue Game, New Game and Load Game (Cat Maker and Settings come later).
- **Several worlds per player.** New Game names the world and gives it a seed. Load Game lists your worlds with their day and tamed cats, plays one, or deletes it (it asks first, and keeps a copy aside). A world saved to a file comes back as a world of its own. Saves from steps 1 to 3 become that player's first world.
- **A demo sanctuary.** A world can start with some cats already tamed, from the top of its cast. The cast is rolled from the seed like Crim's Cat Maker mock: Mugi first, then generated cats with coats, jobs and personalities. New Game shows the whole cast in arrival order, as a developer table.
- **The cats' routine, from the :8444 test server.** Tamed cats wander, play, watch and hang about together; they get tired, walk to the nap spots, sleep in one of three poses and wake up. Near you they move every half second, as the game schedules them. The game's cat data is copied as it is into `data/game/`, and the sync now flags "rules behind" if the cat code changes.
- **Cat cards.** Click or tap a cat, or press E near one, for its card: coat, personality, job, what it's doing, mood, energy and where it is. The cat stops for you while you stand close.
- **Cats and travelers as 3D models printed in characters**, after Yasu's calico sheets and the traveler references. They turn smoothly to face where they go. Cats walk, sit to watch, groom, lie down and sleep, stretch, blink and meow when you open their card. Crim has her flowered headscarf, basket and pouch; Yasu his topknot, straw bundle and bag. Each character's colour and brightness come from the model, with outlines on the edges.
- **Detail follows the zoom:** the figures use as many characters as stay readable, up to three per map character. The menu's developer view can set it by hand.
- **Developer view** in the menu: how many cats are tamed, how fast the cats' day runs (up to 240×), labels showing what each cat is doing, and buttons to send every cat to nap or wake them all.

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
