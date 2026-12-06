// Kirisato ASCII: the :8444 test server's game (0.17.0 MapEA) for one player.
// Walking the game's painted maps, turned into glyphs, with the game's own
// speeds, collision and exits; wild cats to meet and tame, and tamed cats living
// their routine, bonding with you and working at repaired stations (cats.js);
// pick-ups to gather into your bag (gather.js); the shrine stations and Odori's
// shrine to restore (stations.js); the journal (journal.js) and the Action Log
// (log.js, logview.js); a title screen, New Game and Load from Crim's Cat Maker
// mock; phone and keyboard controls; autosave and save/load as a file.
(() => {
  const $ = s => document.querySelector(s);
  const R = KA.rules;
  const W = KA.world;
  const C = KA.cats;
  const G = KA.gather;
  const ST = KA.stations;
  const J = KA.journal;
  const L = KA.log;
  const B = KA.build; // building (ASCII only)
  const BV = KA.buildView;

  // ---------- state ----------
  const state = {
    profile: null,
    world: null, // the world being played (see save.js)
    player: { x: 0, y: 0, vx: 0, vy: 0 },
    jog: false,
    playSeconds: 0,
    zoom: 1,
    dirty: false,
    lastSaved: null,
    timeScale: 1,   // developer view: how fast the cats' day runs
    labels: false,  // developer view: show what each cat is doing
    detail: 0,      // developer view: figure characters per map character (1-3; 0 picks by zoom)
    card: '',       // the cat whose card is open
    bag: false,     // the bag panel is open
    station: null,  // the station or shrine whose panel is open: { kind, id }
  };
  let paused = true; // true while the title, a panel or the menu is open
  let playing = false; // a world is loaded
  let loaded = false;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- drawing ----------
  // Everything on the canvas is in device pixels. One character cell covers
  // 4×8 game pixels (data/glyphs.json "cell"); on screen it is cw×ch device
  // pixels, always 1:2, so the map keeps the painting's proportions.
  const canvas = $('#view');
  const ctx = canvas.getContext('2d', { alpha: false });
  const layer = document.createElement('canvas'); // the map as drawn, kept between frames
  const lctx = layer.getContext('2d', { alpha: false });
  const view = { dpr: 1, cw: 4, ch: 8, cols: 0, rows: 0, fs: 7, scale: 1, k: 1 };
  const cam = { c: 0, r: 0, map: '', ready: false };
  let laid = null;           // what the layer holds: { map, c, r, cw }
  let anim = new Uint8Array(0); // what each view cell shows now: 0 still, else a water or gust step
  let pix = null;            // the layer's pixels; cells are painted here, then copied to the layer
  let dirty = null;          // the part of pix changed since the last copy: [x0, y0, x1, y1]
  let needsDraw = true;
  let lastCell = '';
  let lastAnim = 0;
  const mono = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';

  // The game shows 1280×720 game pixels at zoom 100% and scales that to fit the
  // window (project.godot: 1280×720, stretch mode canvas_items), with world zoom
  // from 70% to 175% in steps of 15% (bootstrap.gd _zoom). Here zoom starts at the
  // game's farthest, 70%, and can go farther out, to 40% (Crim asked for a wider
  // view). A phone held upright would get characters too small to see, so the
  // view never goes below 0.6 CSS pixels per game pixel before zoom.
  const GAME_VIEW = [1280, 720];
  const ZOOM = { min: 0.4, max: 1.75, step: 0.15, start: 0.7 };
  // Turning a phone sends a burst of resize events, and on some phones the first
  // ones still carry the old size. Rebuilding the picture is heavy, so wait for
  // the next frame, do it once, and check again when the turn has settled.
  let resizeQueued = false, settleTimer = null, sizeKey = '';
  const currentSizeKey = () => `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}z${state.zoom}`;
  function resizeIfChanged() { if (currentSizeKey() !== sizeKey) resize(); }
  function queueResize() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(resizeIfChanged, 350);
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; resizeIfChanged(); });
  }
  function resize() {
    sizeKey = currentSizeKey();
    const [gw, gh] = W.glyphs ? W.glyphs.cell : [4, 8];
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * view.dpr);
    canvas.height = Math.round(window.innerHeight * view.dpr);
    view.scale = Math.max(0.6, Math.min(window.innerWidth / GAME_VIEW[0], window.innerHeight / GAME_VIEW[1])) * state.zoom;
    // Cells are drawn whole-pixel sized on the layer, then the layer is scaled by k
    // so every zoom step shows exactly its share of the game.
    const want = gw * view.scale * view.dpr;
    view.cw = Math.max(2, Math.round(want));
    view.k = want / view.cw;
    view.ch = view.cw * (gh / gw);
    view.fs = Math.max(4, Math.round(view.cw / 0.6));
    view.cols = Math.ceil(canvas.width / view.k / view.cw);
    view.rows = Math.ceil(canvas.height / view.k / view.ch);
    layer.width = view.cols * view.cw;
    layer.height = view.rows * view.ch;
    if (!pix || pix.width !== layer.width || pix.height !== layer.height) pix = lctx.createImageData(layer.width, layer.height);
    if (W.glyphs) W.makeMasks(view.cw, view.ch, `600 ${view.fs}px ${mono}`);
    for (const c of [ctx, lctx]) {
      c.font = `600 ${view.fs}px ${mono}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
    }
    cam.ready = false;
    laid = null;
    needsDraw = true;
  }

  const currentMap = () => W.maps[W.mapAt(state.player.x, state.player.y)] || W.maps.shrine_hollow;

  // Where the player stands, in whole character cells of the current map.
  function playerCell() {
    const [sx, sy] = KA.iso.toScreen(state.player.x, state.player.y);
    return W.cellOf(currentMap().id, sx, sy);
  }

  // Glyph Tank camera: hold still while the player is near the middle, and move
  // a whole character at a time only when the player heads for the edge.
  // Like the game's camera, it stops 80 game pixels past the map's edge
  // (bootstrap.gd _apply_map: screen_rect.grow(80)).
  let cardCover = 0; // CSS pixels of the view's bottom under an open cat card
  function updateCamera(pc, pr) {
    const row = currentMap(), cells = row.cells, [gw, gh] = W.glyphs.cell;
    const under = Math.min(Math.round(view.rows * 0.7), Math.round(cardCover / Math.max(1, window.innerHeight) * view.rows)), open = view.rows - under;
    const before = cam.c + ',' + cam.r + ',' + cam.map;
    if (!cam.ready || cam.map !== row.id) {
      cam.c = pc - Math.floor(view.cols / 2);
      cam.r = pr - Math.floor(open / 2);
      cam.map = row.id;
      cam.ready = true;
    } else {
      const mx = Math.floor(view.cols * 0.3), my = Math.floor(open * 0.3);
      const lc = pc - cam.c, lr = pr - cam.r;
      if (lc < mx) cam.c = pc - mx;
      if (lc > view.cols - 1 - mx) cam.c = pc - (view.cols - 1 - mx);
      if (lr < my) cam.r = pr - my;
      if (lr > open - 1 - my) cam.r = pr - (open - 1 - my);
    }
    const clamp = (v, size, span, m) => size + 2 * m <= span ? Math.floor((size - span) / 2) : Math.max(-m, Math.min(size - span + m, v));
    cam.c = clamp(cam.c, cells.cols, view.cols, Math.round(80 / gw));
    cam.r = under ? Math.max(-Math.round(80 / gh), Math.min(cells.rows - open + Math.round(80 / gh), cam.r)) : clamp(cam.r, cells.rows, view.rows, Math.round(80 / gh));
    return before !== cam.c + ',' + cam.r + ',' + cam.map;
  }

  function markDirty(x0, y0, x1, y1) {
    if (!dirty) dirty = [x0, y0, x1, y1];
    else { dirty[0] = Math.min(dirty[0], x0); dirty[1] = Math.min(dirty[1], y0); dirty[2] = Math.max(dirty[2], x1); dirty[3] = Math.max(dirty[3], y1); }
  }
  function flush() {
    if (!dirty) return;
    lctx.putImageData(pix, 0, 0, dirty[0], dirty[1], dirty[2] - dirty[0], dirty[3] - dirty[1]);
    dirty = null;
  }

  // Paints view cells [c0, c1) × [r0, r1), still.
  function paintCells(c0, c1, r0, r1) {
    const row = currentMap(), cw = view.cw, ch = view.ch, d = pix.data, w = pix.width;
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) W.paintCell(d, w, row, cam.c + c, cam.r + r, c * cw, r * ch, cw, ch);
    }
    markDirty(c0 * cw, r0 * ch, c1 * cw, r1 * ch);
  }

  // Slides the pixels by whole cells: what was at (x + dx, y + dy) moves to (x, y).
  function shiftPixels(dx, dy) {
    const d = pix.data, w = pix.width, h = pix.height, len = (w - Math.abs(dx)) * 4;
    const rows = dy >= 0 ? [...Array(h - dy).keys()] : [...Array(h + dy).keys()].map(y => h - 1 - y);
    for (const y of rows) {
      const sy = y + dy, tx = Math.max(0, -dx), sx = tx + dx;
      d.copyWithin((y * w + tx) * 4, (sy * w + sx) * 4, (sy * w + sx) * 4 + len);
    }
    markDirty(0, 0, w, h);
  }

  // Brings the layer up to date with the camera. When the camera moved a little,
  // the old picture slides over (with what each cell shows) and only the new edge is painted.
  function paintLayer() {
    const row = currentMap(), cols = view.cols, rows = view.rows;
    if (laid && laid.map === row.id && laid.cw === view.cw && laid.moved === KA.things.state.version && anim.length === cols * rows) {
      const dc = cam.c - laid.c, dr = cam.r - laid.r;
      if (!dc && !dr) return;
      if (Math.abs(dc) < cols / 2 && Math.abs(dr) < rows / 2) {
        shiftPixels(dc * view.cw, dr * view.ch);
        const moved = new Uint8Array(cols * rows);
        for (let r = 0; r < rows; r++) {
          const or = r + dr;
          if (or < 0 || or >= rows) continue;
          for (let c = 0; c < cols; c++) {
            const oc = c + dc;
            if (oc >= 0 && oc < cols) moved[r * cols + c] = anim[or * cols + oc];
          }
        }
        anim = moved;
        if (dc > 0) paintCells(cols - dc, cols, 0, rows);
        if (dc < 0) paintCells(0, -dc, 0, rows);
        if (dr > 0) paintCells(0, cols, rows - dr, rows);
        if (dr < 0) paintCells(0, cols, 0, -dr);
        laid = { map: row.id, c: cam.c, r: cam.r, cw: view.cw, moved: KA.things.state.version };
        return;
      }
    }
    paintCells(0, cols, 0, rows);
    anim = new Uint8Array(cols * rows);
    laid = { map: row.id, c: cam.c, r: cam.r, cw: view.cw, moved: KA.things.state.version };
  }

  // Water ripples drift along with a glint on the crest; a slow gust rolls over
  // leaves and grass, lighting and leaning what it passes. Only cells whose step
  // changed are redrawn. Sizes are in game pixels, so they don't change with zoom.
  const WAVE = [0, -0.5, 0.2, 0.7, 0.9];  // a value for each water step 1..4
  const GUST = [0, 0.17, 0.5, 0.83];     // a value for each gust step 1..3
  function animate(t) {
    const row = currentMap(), cells = row.cells, motion = cells.motion, [gw, gh] = W.glyphs.cell;
    const cols = view.cols, rows = view.rows, cw = view.cw, ch = view.ch, s = t / 1000;
    for (let r = 0; r < rows; r++) {
      const mr = cam.r + r;
      if (mr < 0 || mr >= cells.rows) continue;
      const y = mr * gh;
      for (let c = 0; c < cols; c++) {
        const mc = cam.c + c;
        if (mc < 0 || mc >= cells.cols) continue;
        const m = motion[mr * cells.cols + mc];
        if (!m) continue;
        const x = mc * gw;
        let step;
        if (m === 1) {
          const w = Math.sin(x * 0.069 + y * 0.05 - s * 2.6) * 0.8 + Math.sin(x * 0.021 - y * 0.019 - s * 1.1) * 0.35;
          step = w > 0.8 ? 4 : w > 0.55 ? 3 : w > -0.15 ? 2 : 1;
        } else {
          const g = Math.sin(x * 0.0088 + y * 0.0031 - s * 1.7) * Math.sin(x * 0.0024 - y * 0.0007 - s * 0.45);
          step = g > 0.5 ? 1 + Math.min(2, Math.floor((g - 0.5) * 6)) : 0;
        }
        const k = r * cols + c;
        if (anim[k] === step) continue;
        anim[k] = step;
        if (m === 1) W.paintCell(pix.data, pix.width, row, mc, mr, c * cw, r * ch, cw, ch, 0, WAVE[step]);
        else W.paintCell(pix.data, pix.width, row, mc, mr, c * cw, r * ch, cw, ch, GUST[step]);
        markDirty(c * cw, r * ch, (c + 1) * cw, (r + 1) * ch);
      }
    }
  }

  function draw(t) {
    const row = currentMap(), cw = view.cw, ch = view.ch;
    paintLayer();
    if (!reducedMotion.matches) animate(t);
    flush();
    ctx.setTransform(view.k, 0, 0, view.k, 0, 0);
    ctx.imageSmoothingEnabled = view.k !== 1;
    ctx.drawImage(layer, 0, 0);
    drawSites(row);
    drawStations(row);
    drawFlatPieces(row);
    drawThings(row);

    // Everyone standing on this map, drawn back to front by where their feet are.
    // Cats and travelers are small 3D models drawn in characters (figure.js,
    // catart.js, travelers.js), finer than the map's own characters, at the
    // size of the game's sprites. Behind a tree or a lantern they show through
    // faintly, as the game hides you behind them. Name tags go on top of everything.
    const [pc, pr] = playerCell();
    const [psx, psy] = KA.iso.toScreen(state.player.x, state.player.y);
    const figures = [{ y: psy, sx: psx, kind: 'player', c: pc, r: pr }];
    for (const cat of C.all()) {
      // Asleep on a cat tower, it's up on its perch.
      const up = cat.nap.state === 'sleep' && B.perch(cat.nap.spot, cat.nap.slot), [x, y] = up ? [up.x, up.y] : catPoint(cat);
      if (W.mapAt(x, y) !== row.id) continue;
      const [sx, sy] = KA.iso.toScreen(x, y);
      const [c, r] = W.cellOf(row.id, sx, sy);
      figures.push({ y: up ? KA.iso.toScreen(...up.foot)[1] + 0.1 + (100 - up.z) / 1000 : sy, sy, sx, kind: 'cat', cat, c, r, up: up ? up.z * KA.fig.KZ : 0 });
    }
    for (const p of piecesOn(row)) {
      if (B.def(p.type).flat) continue;
      const [sx, sy] = KA.iso.toScreen(...standing(p)), [c, r] = W.cellOf(row.id, sx, sy);
      figures.push({ y: sy, sx, kind: 'piece', piece: p, c, r });
    }
    figures.sort((a, b) => a.y - b.y);
    const tags = [];
    let arc = null;
    hits = [];
    for (const f of figures) {
      const hidden = W.inFront(row, f.c, f.r, f.y);
      if (f.kind === 'player') {
        const box = drawSprite(travelerSprite(t), f.sx, f.y, hidden);
        tags.push({ x: box.mid, y: box.top, text: state.profile || '', colour: '#f4ecdc' });
        if (G.state.active) arc = { x: box.mid, y: box.top };
      } else if (f.kind === 'piece') {
        drawPiece(f.piece, f.sx, f.y, hidden);
      } else {
        // A cat asleep on something you've built lies on top of it.
        const cat = f.cat, up = f.up || (cat.nap.state === 'sleep' && cat.nap.spot.startsWith('built-') ? 4 : 0);
        const box = drawSprite(catSprite(cat, t), f.sx, f.sy - up, hidden);
        hits.push({ id: cat.id, x0: box.x0 * view.k / view.dpr, y0: box.top * view.k / view.dpr, x1: box.x1 * view.k / view.dpr, y1: box.bottom * view.k / view.dpr });
        const mark = catMark(cat, t);
        // A wild cat goes by its coat until it's tamed (D-004).
        const name = cat.rescued ? cat.name : cat.seen ? C.shortLabel(cat) : 'Wild cat';
        tags.push({ x: box.mid, y: box.top, text: name + (mark ? ' ' + mark : ''), colour: state.card === cat.id ? '#ffd56a' : cat.rescued ? '#f3e6c6' : '#d8c8f0',
          sub: state.labels ? (cat.rescued ? `${C.labelOf(cat.activity, cat)} · ${C.energyLabel(cat)} ${Math.round(cat.energy)}` : `${cat.activity.replace('WILD_', '').replace('_', ' ').toLowerCase()} · taming ${cat.taming_points} of ${KA.taming.toTame()}`) : '' });
      }
    }
    // The name tags keep one size at every zoom.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineWidth = 3 * view.dpr;
    ctx.strokeStyle = 'rgba(8,10,8,0.85)';
    for (const tag of tags) {
      const tx = tag.x * view.k, ty = tag.y * view.k - 9 * view.dpr;
      ctx.font = `600 ${Math.round(12 * view.dpr)}px system-ui, sans-serif`;
      ctx.strokeText(tag.text, tx, ty);
      ctx.fillStyle = tag.colour;
      ctx.fillText(tag.text, tx, ty);
      if (tag.sub) {
        ctx.font = `500 ${Math.round(10.5 * view.dpr)}px system-ui, sans-serif`;
        ctx.strokeText(tag.sub, tx, ty - 14 * view.dpr);
        ctx.fillStyle = '#cfe6d2';
        ctx.fillText(tag.sub, tx, ty - 14 * view.dpr);
      }
    }
    // The stations' and trail cache's labels, the game's light tags.
    drawPlaceLabels(row);
    // Gathering: a ring filling up over the traveler's head (avatar.gd), above the name.
    if (arc) {
      const ax = arc.x * view.k, ay = arc.y * view.k - 36 * view.dpr, rad = 9 * view.dpr;
      ctx.lineWidth = 3.5 * view.dpr;
      ctx.strokeStyle = 'rgba(8,10,8,0.85)';
      ctx.beginPath(); ctx.arc(ax, ay, rad, 0, TAU); ctx.stroke();
      ctx.strokeStyle = GOLD;
      ctx.beginPath(); ctx.arc(ax, ay, rad, -Math.PI / 2, -Math.PI / 2 + TAU * G.progress()); ctx.stroke();
    }
    ctx.font = `600 ${view.fs}px ${mono}`;
  }

  // ---------- pick-ups ----------
  // gathering.gd sites, drawn as Scenery draws them: a resting pick-up fades to
  // about a third (its art at alpha .32), and the one E would gather gets a gold
  // ring on the ground (radius 34, flattened to .48, colour #d6ae6b). Here the
  // fading paints the ground beside it over its characters at .68, so about a
  // third of the pick-up shows through; the ring is drawn in characters.
  const GOLD = '#d6ae6b';
  // For each pick-up: a picture of the ground next to it, cell for cell, the
  // size of its own cells, remade when the cell size changes.
  const veils = new Map();
  function veil(row, site) {
    const cells = row.cells, cw = view.cw, ch = view.ch;
    let v = veils.get(site.id);
    if (v && v.cw === cw && v.map === KA.things.state.version) return v;
    const at = site.cells.map(i => [i % cells.cols, (i / cells.cols) | 0]);
    const c0 = Math.min(...at.map(p => p[0])), r0 = Math.min(...at.map(p => p[1]));
    const c1 = Math.max(...at.map(p => p[0])) + 1, r1 = Math.max(...at.map(p => p[1])) + 1;
    const canvas = document.createElement('canvas');
    canvas.width = (c1 - c0) * cw; canvas.height = (r1 - r0) * ch;
    const img = new ImageData(canvas.width, canvas.height);
    const open = (c, r) => c >= 0 && r >= 0 && c < cells.cols && r < cells.rows && !cells.stamp[r * cells.cols + c] && cells.kind[r * cells.cols + c];
    for (const [mc, mr] of at) {
      // The nearest ground cell that isn't part of any picture (a pick-up, a tree, a lantern).
      let g = null;
      for (let d = 1; d <= 12 && !g; d++) {
        for (const [c, r] of [[mc - d, mr], [mc + d, mr], [mc, mr + d], [mc, mr - d]]) if (open(c, r)) { g = [c, r]; break; }
      }
      if (g) W.paintCell(img.data, canvas.width, row, g[0], g[1], (mc - c0) * cw, (mr - r0) * ch, cw, ch);
    }
    canvas.getContext('2d').putImageData(img, 0, 0);
    v = { cw, canvas, c0, r0, map: KA.things.state.version };
    veils.set(site.id, v);
    return v;
  }
  // The pick-up E would gather now (clearing.gd nearest_site), or the one being gathered.
  const selectedSite = () => (G.state.active ? G.siteById(G.state.active.site) : G.nearest(state.player.x, state.player.y));
  function drawSites(row) {
    const cells = row.cells, cw = view.cw, ch = view.ch, [gw, gh] = W.glyphs.cell;
    for (const site of row.sites) {
      if (!G.resting(site.id)) continue;
      if (!site.cells.length) continue; // in your hand
      const v = veil(row, site);
      ctx.globalAlpha = 0.68;
      ctx.drawImage(v.canvas, (v.c0 - cam.c) * cw, (v.r0 - cam.r) * ch);
      ctx.globalAlpha = 1;
    }
    const site = selectedSite();
    if (!site || site.mapId !== row.id) return;
    // The ring, in characters a readable size at every zoom (like the name tags),
    // each following the ring's slope.
    const [sx, sy] = KA.iso.toScreen(site.point[0], site.point[1]);
    const u = cw / gw * view.k; // screen pixels per game pixel
    const cx = ((sx - row.origin[0]) / gw - cam.c) * cw * view.k, cy = ((sy - row.origin[1]) / gh - cam.r) * ch * view.k;
    const rx = 34 * u, ry = 34 * 0.48 * u, size = Math.max(9 * view.dpr, Math.min(15 * view.dpr, rx / 3.2));
    const n = Math.max(12, Math.min(36, Math.round(TAU * Math.sqrt((rx * rx + ry * ry) / 2) / (size * 0.75))));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `700 ${Math.round(size)}px ${mono}`;
    ctx.lineWidth = Math.max(2, size / 4);
    ctx.strokeStyle = 'rgba(20,14,6,0.8)';
    ctx.fillStyle = GOLD;
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU, x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
      const tx = -Math.sin(a) * rx, ty = Math.cos(a) * ry * 1.6; // characters are taller than wide
      const sl = Math.abs(ty) / (Math.abs(tx) + Math.abs(ty) + 1e-6), down = (tx > 0) === (ty > 0);
      const chr = sl < 0.3 ? (Math.sin(a) > 0 ? '_' : '-') : sl > 0.8 ? '|' : down ? '\\' : '/';
      const yy = chr === '_' ? y - size * 0.35 : y;
      ctx.strokeText(chr, x, yy);
      ctx.fillText(chr, x, yy);
    }
    ctx.setTransform(view.k, 0, 0, view.k, 0, 0);
    ctx.font = `600 ${view.fs}px ${mono}`;
  }

  // ---------- stations ----------
  // The test server draws each station as a stand-in roof shape until the
  // station pictures arrive (station_visual.gd _draw_placeholder: a hut with a
  // roof and a pole, grey with a ring round it while broken), with a label under
  // it: "Fireplace · Broken". Here the hut is drawn in characters on the map's
  // grid, its outline in the line colour over a backing in the fill colour.
  const HUT = [
    '        |        ',
    '       /:\\       ',
    '     /:::::\\     ',
    '   /:::::::::\\   ',
    ' /_____________\\ ',
    '  |:::::::::::|  ',
    '  |___________|  ',
  ];
  const CRATE = [
    ' ______ ',
    '|[____]|',
    '|______|',
  ];
  // Draws characters from a template with its bottom middle at map cell (mc, mr).
  function drawTemplate(rows, mc, mr, line, fill, skip) {
    const cw = view.cw, ch = view.ch;
    const c0 = mc - Math.floor(rows[0].length / 2), r0 = mr - rows.length + 1;
    for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
      const chr = rows[j][i];
      if (chr === ' ' || (skip && skip(i, j))) continue;
      const x = (c0 + i - cam.c) * cw, y = (r0 + j - cam.r) * ch;
      if (x < -cw || y < -ch || x > view.cols * cw || y > view.rows * ch) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, cw, ch);
      if (chr === ':') continue;
      ctx.fillStyle = line;
      ctx.fillText(chr, x + cw / 2, y + ch / 2);
    }
  }
  const hashCell = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  let placeLabels = [];
  function drawStations(row) {
    const [gw, gh] = W.glyphs.cell;
    placeLabels = [];
    ctx.font = `700 ${view.fs}px ${mono}`;
    for (const m of ST.markers()) {
      if (W.mapAt(m.point[0], m.point[1]) !== row.id) continue;
      const [sx, sy] = KA.iso.toScreen(m.point[0], m.point[1]);
      const mc = Math.floor((sx - row.origin[0]) / gw), mr = Math.floor((sy - row.origin[1]) / gh);
      if (m.broken) {
        // Grey, with a few boards missing, and the ring round it (radius 48).
        drawTemplate(HUT, mc, mr, '#b3aa9c', 'rgba(74,70,64,0.72)', (i, j) => HUT[j][i] !== ':' && hashCell(i + mc, j) > 0.78);
        for (let k = 0; k < 40; k++) {
          const a = k / 40 * TAU, c = Math.floor((sx + Math.cos(a) * 48 - row.origin[0]) / gw), r = Math.floor((sy + Math.sin(a) * 48 - row.origin[1]) / gh);
          ctx.fillStyle = '#8a7a5f';
          ctx.fillText('.', (c - cam.c + 0.5) * view.cw, (r - cam.r + 0.5) * view.ch);
        }
      } else {
        drawTemplate(HUT, mc, mr, '#e2c08a', 'rgba(120,92,56,0.75)');
      }
      if (m.id === 'fireplace' && ST.hearthLit(C.list, G.state.shared)) drawFire(mc, mr);
      placeLabels.push({ sx, sy: sy + 10, text: `${m.label} · ${m.state_label}` });
    }
    // The trail cache, where working cats leave what they find (cat_station.gd).
    const cp = W.resolve(C.data.cats.cache_point);
    if (cp && W.mapAt(cp[0], cp[1]) === row.id) {
      const [sx, sy] = KA.iso.toScreen(cp[0], cp[1]);
      drawTemplate(CRATE, Math.floor((sx - row.origin[0]) / gw), Math.floor((sy - row.origin[1]) / gh), '#d9b27a', 'rgba(92,66,38,0.8)');
      const n = ST.cacheTotal();
      placeLabels.push({ sx, sy: sy + 10, text: 'Trail cache' + (n ? ` · ${n} materials` : '') });
    }
    ctx.font = `600 ${view.fs}px ${mono}`;
  }
  // A small fire flickering in the hearth while someone cooks (hearth_activity.gd).
  function drawFire(mc, mr) {
    const t = performance.now() / 120, chars = ['^', '*', "'", '^', ','];
    const cells = [[-1, -1], [0, -1], [1, -1], [0, -2]];
    cells.forEach(([dc, dr], k) => {
      const x = (mc + dc - cam.c) * view.cw, y = (mr + dr - cam.r) * view.ch;
      ctx.fillStyle = 'rgba(60,20,6,0.85)';
      ctx.fillRect(x, y, view.cw, view.ch);
      ctx.fillStyle = (Math.floor(t + k) % 2) ? '#ffcf5a' : '#ff8a2a';
      ctx.fillText(chars[Math.floor(t * 0.7 + k * 3) % chars.length], x + view.cw / 2, y + view.ch / 2);
    });
  }
  // The labels keep one size at every zoom: dark text on a light tag.
  function drawPlaceLabels(row) {
    const [gw, gh] = W.glyphs.cell;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `600 ${Math.round(11 * view.dpr)}px system-ui, sans-serif`;
    for (const l of placeLabels) {
      const x = ((l.sx - row.origin[0]) / gw - cam.c) * view.cw * view.k, y = ((l.sy - row.origin[1]) / gh - cam.r) * view.ch * view.k;
      const w = ctx.measureText(l.text).width + 10 * view.dpr, h = 16 * view.dpr;
      ctx.fillStyle = 'rgba(247,242,229,0.9)';
      ctx.fillRect(x - w / 2, y, w, h);
      ctx.fillStyle = '#20362d';
      ctx.fillText(l.text, x, y + h / 2);
    }
  }

  // ---------- what you've built (build.js) ----------
  let pieceHits = []; // where each piece was drawn, in CSS pixels
  function piecesOn(row) {
    if (row.id !== B.MAP) return [];
    const g = BV.ghost();
    return g ? [...B.state.pieces.filter(p => !BV.hidden(p.id)), g] : B.state.pieces;
  }
  // Where a piece stands: its middle, or a cat tower's post.
  const standing = p => (p.type === 'tower' ? [p.gx * B.TILE, p.gy * B.TILE] : B.middle(p.type, p.gx, p.gy));
  // part 'Mat': what lies on the ground under a tower or a shelter.
  function drawPiece(p, sx, sy, hidden, part = '') {
    const art = p.type + part;
    // A toy wobbles while a cat plays with it.
    if (B.def(p.type).toy && !p.ghost && !reducedMotion.matches && C.list.some(c => c.activity === 'PLAY' && Math.hypot(c.x - p.gx * B.TILE, c.y - p.gy * B.TILE) < 40)) sx += Math.round(Math.sin(performance.now() / 130 + p.id) * 2.5);
    // The shelter's roof fades while you're under it.
    const under = p.type === 'shelter' && !part && [p.gx, p.gy].every((v, i) => Math.abs([state.player.x, state.player.y][i] / B.TILE - v - 1) < 2);
    const box = KA.buildArt.BOXES[art], [gw, gh] = W.glyphs.cell, row = currentMap();
    const x = (sx + box.x0 - row.origin[0]) / gw - cam.c, y = (sy + box.y0 - row.origin[1]) / gh - cam.r;
    if (x > view.cols || y > view.rows || x + box.w / gw < 0 || y + box.h / gh < 0) return;
    const joins = p.type === 'fence' ? B.joins(p) : 0, look = joins ? 0 : p.look;
    const sp = sprite(`#${art}|${look}|${joins}`, box, () => KA.buildArt.look(art, look, joins, figDetail()));
    const b = drawSprite(sp, sx, sy, hidden, p.ghost ? (p.bad ? 0.5 : 0.8) : under ? 0.4 : 1), k = view.k / view.dpr;
    if (!p.ghost) pieceHits.push({ id: p.id, x0: b.x0 * k, y0: b.top * k, x1: b.x1 * k, y1: b.bottom * k });
  }
  // A ground point in screen pixels, and the ground under a click (CSS pixels).
  function groundAt(x, y) {
    const row = currentMap(), [gw, gh] = W.glyphs.cell, [sx, sy] = KA.iso.toScreen(x, y);
    return [((sx - row.origin[0]) / gw - cam.c) * view.cw * view.k, ((sy - row.origin[1]) / gh - cam.r) * view.ch * view.k];
  }
  const cellUnder = (cx, cy) => [cx * view.dpr / view.k / view.cw + cam.c, cy * view.dpr / view.k / view.ch + cam.r];
  function groundUnder(cx, cy) {
    const row = currentMap(), [gw, gh] = W.glyphs.cell;
    const sx = (cx * view.dpr / view.k / view.cw + cam.c) * gw + row.origin[0], sy = (cy * view.dpr / view.k / view.ch + cam.r) * gh + row.origin[1];
    return [sy + sx / 2, sy - sx / 2]; // projection.gd from_screen
  }
  // Cushions, beds and stepping stones lie under everyone's feet; then the
  // lanterns' light on the ground, and the grid while you build.
  function drawFlatPieces(row) {
    pieceHits = [];
    const list = piecesOn(row).map(p => ({ p, s: KA.iso.toScreen(...B.middle(p.type, p.gx, p.gy)) })).sort((a, b) => a.s[1] - b.s[1]);
    if (!list.length && !BV.isOpen()) return;
    for (const { p, s } of list) if (B.def(p.type).flat || B.def(p.type).mat) drawPiece(p, s[0], s[1], W.inFront(row, ...W.cellOf(row.id, s[0], s[1]), s[1]), B.def(p.type).mat ? 'Mat' : '');
    const rad = 84 * view.cw / W.glyphs.cell[0] * view.k;
    ctx.globalCompositeOperation = 'lighter';
    for (const { p } of list) {
      if (p.type !== 'lantern' || p.bad) continue;
      const [x, y] = groundAt(...B.middle(p.type, p.gx, p.gy));
      if (x < -rad || y < -rad || x > canvas.width + rad || y > canvas.height + rad) continue;
      const a = 0.42 + (reducedMotion.matches ? 0 : 0.04 * Math.sin(performance.now() / 420 + p.gx * 2 + p.gy));
      ctx.setTransform(1, 0, 0, 0.55, x, y);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
      g.addColorStop(0, `rgba(255,186,84,${a})`);
      g.addColorStop(0.5, `rgba(255,160,60,${a * 0.4})`);
      g.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-rad, -rad, rad * 2, rad * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (BV.isOpen()) BV.drawGround(ctx, groundAt, view.dpr);
    ctx.setTransform(view.k, 0, 0, view.k, 0, 0);
    ctx.font = `600 ${view.fs}px ${mono}`;
  }
  // While you build: a gold edge round what you point at or have picked, and the thing in your hand.
  function drawThings(row) {
    if (!BV.isOpen() || row.id !== B.MAP) return;
    const V = BV.state, TH = KA.things, cw = view.cw, ch = view.ch;
    const show = (id, dc, dr, edge, alpha) => {
      const t = TH.get(id);
      if (!t || !t.name || t.sort === 'cache') return;
      const cv = TH.picture(id, cw, ch, edge);
      ctx.globalAlpha = alpha;
      const b = TH.shape(id).box;
      ctx.drawImage(cv, (b[0] + dc - cam.c) * cw, (b[1] + dr - cam.r) * ch);
      ctx.globalAlpha = 1;
    };
    ctx.setTransform(view.k, 0, 0, view.k, 0, 0);
    if (V.carry) { const bad = !!BV.thingWhy(); show(V.thing, ...V.carry, false, bad ? 0.5 : 0.92); if (!bad) show(V.thing, ...V.carry, true, 0.5); return; }
    for (const id of new Set([V.over, V.thing])) { const m = id && TH.spot(id); if (id) show(id, m ? m.dc : 0, m ? m.dr : 0, true, id === V.thing ? 1 : 0.55); }
  }
  function openBuild() {
    if (!playing) return;
    closeCard(); closeBag(); closeStation();
    if (BV.open()) $('#btnBuild').setAttribute('aria-expanded', 'true');
    needsDraw = true;
  }
  function closeBuild() {
    if (!BV.isOpen()) return;
    BV.close();
    cardCover = 0;
    $('#btnBuild').setAttribute('aria-expanded', 'false');
    needsDraw = true;
  }
  const toggleBuild = () => (BV.isOpen() ? closeBuild() : openBuild());

  // ---------- figures ----------
  // Each look of a figure (a frame of a pose, turned one of 16 ways) is drawn
  // once into a small canvas at the screen's resolution, then reused until the
  // zoom or the detail changes.
  const sprites = new Map();
  let spriteSize = '';
  // Detail: as fine as the screen allows while each character stays at least
  // 4 screen pixels wide, so the figures still read as text.
  const figDetail = () => state.detail || Math.max(1, Math.min(3, Math.floor(view.cw * view.k / 4)));
  function sprite(key, box, make) {
    const size = `${view.cw}x${view.ch}x${view.k}x${figDetail()}`;
    if (size !== spriteSize) { sprites.clear(); spriteSize = size; }
    let sp = sprites.get(key);
    if (sp) return sp;
    if (sprites.size > 3000) sprites.clear();
    const art = make();
    // Where the figure's ink is in its box, for name tags and taps.
    let a = art.w, b = art.h, c = 0, d = 0;
    art.cells.forEach((cell, k) => {
      if (!cell || !cell.fg) return;
      const i = k % art.w, j = (k / art.w) | 0;
      a = Math.min(a, i); c = Math.max(c, i + 1); b = Math.min(b, j); d = Math.max(d, j + 1);
    });
    const [gw, gh] = W.glyphs.cell, w = box.w / gw * view.cw, h = box.h / gh * view.ch;
    sp = { canvas: KA.fig.paintCanvas(art, w * view.k, h * view.k, mono), box, w, h, ink: [a / art.w, b / art.h, c / art.w, d / art.h] };
    sprites.set(key, sp);
    return sp;
  }
  // Draws a figure with its feet at screen point (sx, sy) of the map; returns its box in layer pixels.
  function drawSprite(sp, sx, sy, hidden, alpha = 1) {
    const row = currentMap(), [gw, gh] = W.glyphs.cell;
    const left = ((sx + sp.box.x0 - row.origin[0]) / gw - cam.c) * view.cw;
    const top = ((sy + sp.box.y0 - row.origin[1]) / gh - cam.r) * view.ch;
    ctx.setTransform(view.k, 0, 0, view.k, 0, 0);
    ctx.globalAlpha = hidden ? 0.4 * alpha : alpha;
    ctx.drawImage(sp.canvas, left, top, sp.w, sp.h);
    ctx.globalAlpha = 1;
    const [a, b, c, d] = sp.ink;
    return { mid: left + sp.w * (a + c) / 2, top: top + sp.h * b, bottom: top + sp.h * d, x0: left + sp.w * a, x1: left + sp.w * c };
  }
  // Figures turn smoothly toward where they're heading; the drawings come in 16 turns.
  const TURNS = 16, TAU = Math.PI * 2;
  const turnOf = h => ((Math.round(h / TAU * TURNS) % TURNS) + TURNS) % TURNS;
  function turnToward(a, want, dt) {
    const d = ((want - a.h) % TAU + TAU * 1.5) % TAU - Math.PI;
    a.h += Math.sign(d) * Math.min(Math.abs(d), 7 * dt);
  }

  // ---------- cats ----------
  // Cats move a step every half second near you (the game's scheduler); in
  // between, they are drawn sliding from the last spot to the new one, as the
  // game's client smooths them.
  function catPoint(cat) {
    const S = C.state;
    if (!cat.moveTime) return [cat.x, cat.y];
    const k = Math.max(0, Math.min(1, (S.elapsed - cat.moveStart) / cat.moveTime));
    return [cat.px + (cat.x - cat.px) * k, cat.py + (cat.y - cat.py) * k];
  }
  const catMoving = cat => cat.moveTime && Math.hypot(cat.x - cat.px, cat.y - cat.py) > 2 && (C.state.elapsed - cat.moveStart) < cat.moveTime;
  // What a cat's body is doing, from what it's doing in the game: walking while
  // it moves; lying down, then asleep, at a nap spot; stretching as it wakes;
  // sitting to watch (OBSERVE) or to groom while it hangs about (HANG); a
  // stretch now and then while it plays; a meow when you open its card;
  // otherwise standing, breathing, with a slow blink every few seconds.
  // Frames a second for each kind of pose (catart.js FRAMES has how many).
  const A = KA.catArt;
  const FPS = { idle: 5, walk: 10, sit: 9, sitIdle: 4, groom: 6, lie: 7, sleep: 2.5, stretch: 5, meow: 7 };
  const ONCE = new Set(['sit', 'lie', 'meow']);
  const anims = new Map();
  function catPose(cat, t) {
    let a = anims.get(cat.id);
    if (!a) { a = { h: (cat.number * 2.4) % TAU, want: (cat.number * 2.4) % TAU, kind: 'idle', since: t, t, card: false }; anims.set(cat.id, a); }
    const moving = catMoving(cat);
    if (moving) a.want = Math.atan2(cat.y - cat.py, cat.x - cat.px);
    // A wild cat keeps an eye on you when you've met, or while it watches or sits near you.
    else if (!cat.rescued && (cat.met || (['WILD_WATCH', 'WILD_SIT'].includes(cat.activity) && Math.hypot(state.player.x - cat.x, state.player.y - cat.y) <= +C.data.wild_behavior.player_notice_radius))) a.want = Math.atan2(state.player.y - cat.y, state.player.x - cat.x);
    turnToward(a, a.want, Math.min(0.2, (t - a.t) / 1000));
    a.t = t;
    let want = 'idle';
    if (!cat.rescued) want = moving ? 'walk' : cat.activity === 'WILD_SNIFF' ? 'groom' : 'sitIdle';
    else if (cat.nap.state === 'sleep') want = 'sleep';
    else if (cat.nap.state === 'waking') want = 'stretch';
    else if (moving) want = 'walk';
    else if (cat.activity === 'OBSERVE' || cat.activity === 'WORK' || cat.activity.startsWith('WAITING')) want = 'sitIdle';
    else if (cat.activity === 'HANG') want = 'groom';
    else if (cat.activity === 'PLAY' && B.toys().some(p => Math.hypot(cat.x - p[0], cat.y - p[1]) < 40)) want = ['stretch', 'idle', 'sitIdle'][Math.floor(t / 900 + cat.number) % 3];
    else if (cat.activity === 'PLAY' && ((t / 1000 + cat.number * 0.9) % 4) < 0.8) want = 'stretch';
    const opened = state.card === cat.id;
    if (opened && !a.card && want === 'idle' && cat.rescued) { a.kind = 'meow'; a.since = t; }
    a.card = opened;
    const busy = ONCE.has(a.kind) && (t - a.since) / 1000 * FPS[a.kind] < A.FRAMES[a.kind];
    if (!busy || (want === 'walk' && a.kind !== 'walk')) {
      let next = want;
      if ((want === 'sitIdle' || want === 'groom') && !['sit', 'sitIdle', 'groom'].includes(a.kind)) next = 'sit';
      if (want === 'sleep' && !['lie', 'sleep'].includes(a.kind)) next = 'lie';
      if (next !== a.kind) { a.kind = next; a.since = t; }
    }
    const n = A.FRAMES[a.kind], run = (t - a.since) / 1000 * FPS[a.kind];
    const frame = ONCE.has(a.kind) ? Math.min(n - 1, Math.floor(run)) : Math.floor(run + cat.number) % n;
    const blink = (a.kind === 'idle' || a.kind === 'sitIdle') && ((t / 1000 + cat.number * 1.7) % 4.3) < 0.2;
    const nap = Math.max(0, cat.nap.pose | 0) % 3;
    return { pose: { kind: a.kind, frame, nap, blink }, turn: turnOf(a.h) };
  }
  function catSprite(cat, t) {
    const { pose, turn } = catPose(cat, t);
    const key = `${cat.id}|${pose.kind}|${pose.frame}|${pose.kind === 'lie' || pose.kind === 'sleep' ? pose.nap : ''}|${pose.blink ? 1 : 0}|${turn}`;
    return sprite(key, A.BOX, () => A.look(cat, pose, turn / TURNS * TAU, figDetail(), cat.id === 'mugi'));
  }
  // What floats by a cat's name: the game's activity marks, and z's while asleep.
  function catMark(cat, t) {
    if (!cat.rescued) return cat.seen ? C.wildMark(cat) : '?';
    if (cat.follow) return '♪';
    if (cat.nap.state === 'sleep') return ['z', 'z z', 'z z z'][Math.floor(t / 700 + cat.number) % 3];
    return C.markOf(cat.activity);
  }

  // ---------- the traveler ----------
  // Yasu and Crim, as in Yasu's sketches (D-040: Yasu male, Crim female):
  // facing where they walk, a step every 10 game units, breathing when still.
  let stride = 0; // game units walked
  const walker = { h: Math.PI / 4, want: Math.PI / 4, t: 0 };
  // Gathering, they crouch toward the pick-up: reach, then hold
  // (traveler_animation.gd: the gather pose, frame min(tick, 1) at 2.5 a second).
  const gatherFrame = () => Math.min(1, Math.floor(G.state.active.elapsed * 2.5));
  function travelerPose(t) {
    const p = state.player, moving = Math.hypot(p.vx, p.vy) > 5, gathering = G.state.active;
    if (gathering) {
      const site = G.siteById(gathering.site);
      if (site) walker.want = Math.atan2(site.point[1] - p.y, site.point[0] - p.x);
    } else if (moving) walker.want = Math.atan2(p.vy, p.vx);
    turnToward(walker, walker.want, Math.min(0.2, (t - walker.t) / 1000));
    walker.t = t;
    if (gathering) return { pose: { kind: 'gather', frame: gatherFrame() }, turn: turnOf(walker.h) };
    if (crouched && !moving) return { pose: { kind: 'gather', frame: 1 }, turn: turnOf(walker.h) };
    const kind = moving ? 'walk' : 'idle';
    const frame = moving ? Math.floor(stride / 10) % 8 : Math.floor(t / 1000 * 3) % 8;
    return { pose: { kind, frame }, turn: turnOf(walker.h) };
  }
  function travelerSprite(t) {
    const who = state.profile === 'Crim' ? 'Crim' : 'Yasu', T = KA.travelerArt;
    const { pose, turn } = travelerPose(t);
    return sprite(`@${who}|${pose.kind}|${pose.frame}|${turn}`, T.BOX, () => T.look(who, pose, turn / TURNS * TAU, figDetail()));
  }

  let shownPlace = '';
  function showPlace() {
    const place = W.regionName(state.player.x, state.player.y) || currentMap().name;
    if (place !== shownPlace) { $('#where').textContent = place; shownPlace = place; }
  }

  // ---------- input ----------
  const keys = new Set();
  const tapped = new Set(); // pressed since the last step, so a quick tap still counts once
  const held = k => keys.has(k) || tapped.has(k);
  const KEYMAP = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  };
  let jogToggle = false, crouchToggle = false; // the phone's Jog and Crouch buttons
  let crouched = false, still = 0; // crouching now, and how long you've stood still, in seconds

  // Firefox can open its quick find on any letter or symbol key the page leaves
  // alone (` for one). Only text boxes and lists need those keys; browser
  // shortcuts and Space on a button still work.
  const TYPING = 'textarea, select, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"])';
  // The ~ console comes first, so its keys never reach the game.
  const changed = () => { state.dirty = true; needsDraw = true; fillStation(); if (state.bag) fillBag(); if (state.card) fillCard(); };
  KA.console.init({
    typing: TYPING, changed,
    canOpen: () => playing && loaded && $('#menu').hidden && $('#title').hidden,
    opening: () => { keys.clear(); tapped.clear(); },
  });
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.key === ' ') return;
    if (e.key.length !== 1 && e.key !== 'Dead') return;
    if (!(e.target.closest && e.target.closest(TYPING))) e.preventDefault();
  }, true);
  addEventListener('keydown', e => {
    if (e.code === 'Escape') {
      e.preventDefault();
      if (!$('#newGame').hidden || !$('#loadGame').hidden) showTitle();
      else if (J.isOpen() && $('#menu').hidden) closeJournal();
      else if (KA.logView.isOpen() && $('#menu').hidden && !state.card && !state.bag && !state.station) KA.logView.toggle(false);
      else toggleMenu();
      return;
    }
    // Typing in the journal's or log's search box isn't walking.
    if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
    if (playing && loaded && $('#menu').hidden && $('#title').hidden) {
      if (e.code === 'KeyJ') { e.preventDefault(); if (!e.repeat) toggleJournal(); return; }
      if (e.code === 'KeyL' && L.enabled() && !BV.isOpen()) { e.preventDefault(); if (!e.repeat) KA.logView.toggle(); return; }
    }
    if (paused) return;
    if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); tapped.add(KEYMAP[e.code]); e.preventDefault(); }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.add('jog');
    if (e.code === 'KeyE') { e.preventDefault(); if (!e.repeat) use(); }
    // Taming out in the world: Q observes, F offers food, C (held) crouches.
    if (!BV.isOpen() && !e.ctrlKey && !e.metaKey) {
      if (e.code === 'KeyC') keys.add('crouch');
      if (e.code === 'KeyQ' && !e.repeat) tameHere('observe');
      if (e.code === 'KeyF' && !e.repeat) tameHere('offer');
    }
    // 1 to 4 choose from an open card, as in the game.
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (n && state.card) { e.preventDefault(); const b = $('#ccActs').querySelectorAll('button')[n[1] - 1]; if (b && !e.repeat) b.click(); }
    if (e.code === 'KeyI') { e.preventDefault(); if (!e.repeat) toggleBag(); }
    if (e.code === 'KeyB') { e.preventDefault(); if (!e.repeat) toggleBuild(); }
    else if (BV.isOpen() && BV.key(e)) { e.preventDefault(); needsDraw = true; }
    hideKeyHintSoon();
  });
  addEventListener('keyup', e => {
    if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.delete('jog');
    if (e.code === 'KeyC') keys.delete('crouch');
  });
  addEventListener('blur', () => { keys.clear(); tapped.clear(); });

  // Floating thumb stick: put your thumb down anywhere in the lower left.
  const zone = $('#joyzone'), joy = $('#joy'), knob = $('#knob'), RADIUS = 56;
  let jid = null, ox = 0, oy = 0, jx = 0, jy = 0, stickAt = 0;
  zone.addEventListener('pointerdown', e => {
    if (tapCat(e)) { e.preventDefault(); return; }
    stickAt = performance.now();
    jid = e.pointerId;
    ox = e.clientX; oy = e.clientY; jx = jy = 0;
    try { zone.setPointerCapture(jid); } catch (err) { /* the stick still works without capture */ }
    joy.style.left = ox + 'px'; joy.style.top = oy + 'px'; joy.hidden = false;
    knob.style.transform = 'translate(-50%,-50%)';
    $('#joyhint').hidden = true;
    e.preventDefault();
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== jid) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) { dx *= RADIUS / d; dy *= RADIUS / d; }
    jx = dx / RADIUS; jy = dy / RADIUS;
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  });
  const endStick = e => {
    if (e.pointerId !== jid) return;
    // While you build, a short tap in the thumb-stick area is a tap on the ground.
    const tap = BV.isOpen() && !paused && e.type === 'pointerup' && performance.now() - stickAt < 350 && Math.hypot(e.clientX - ox, e.clientY - oy) < 10;
    jid = null; jx = jy = 0; joy.hidden = true;
    if (tap) { BV.tap(e.clientX, e.clientY, true); BV.release(e.clientX, e.clientY); needsDraw = true; }
  };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  $('#btnE').addEventListener('pointerdown', e => { e.preventDefault(); if (!paused) use(); });
  // Crouching is slower than walking, so each of the two turns the other off.
  function gait(jog, crouch) {
    jogToggle = jog; crouchToggle = crouch;
    $('#btnJog').setAttribute('aria-pressed', String(jog));
    $('#btnCrouch').setAttribute('aria-pressed', String(crouch));
  }
  $('#btnJog').addEventListener('pointerdown', e => { e.preventDefault(); gait(!jogToggle, false); });
  $('#btnCrouch').addEventListener('pointerdown', e => { e.preventDefault(); gait(false, !crouchToggle); });
  for (const b of document.querySelectorAll('#tameBtns button')) b.addEventListener('pointerdown', e => { e.preventDefault(); if (!paused) tameHere(b.dataset.tame); });

  // Show the phone controls on touch screens, and as soon as anyone touches.
  function useTouch() { document.body.classList.add('touch'); }
  if (matchMedia('(pointer: coarse)').matches) useTouch();
  addEventListener('touchstart', useTouch, { passive: true, once: true });

  // The input direction on screen, clamped to length 1 like Godot's Input.get_vector.
  function inputVector() {
    let x = 0, y = 0;
    if (Math.hypot(jx, jy) > 0.18) { x = jx; y = jy; }
    else {
      x = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
      y = (held('down') ? 1 : 0) - (held('up') ? 1 : 0);
    }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return [x, y];
  }

  // E, in the game's order (session.gd, cat_client.gd): close what's open; else
  // a station or the shrine in reach, if it's nearer than every cat and pick-up
  // (_interaction_target); else the card of the nearest cat in reach
  // (cats.json interaction_select_range); else gather the pick-up in reach
  // (gathering.json interaction_range); else collect the trail cache.
  function stationInReach() {
    const x = state.player.x, y = state.player.y, t = ST.target(x, y);
    if (!t || G.state.active) return null;
    for (const c of C.all()) if (Math.hypot(c.x - x, c.y - y) < t.distance) return null;
    const site = G.nearest(x, y);
    if (site && Math.hypot(site.point[0] - x, site.point[1] - y) < t.distance) return null;
    return t;
  }
  function cacheInReach() {
    const cp = W.resolve(C.data.cats.cache_point);
    return !!cp && ST.cacheTotal() > 0 && Math.hypot(cp[0] - state.player.x, cp[1] - state.player.y) <= C.data.cats.interaction_keep_range;
  }
  function use() {
    if (J.isOpen()) { closeJournal(); return; }
    if (BV.isOpen()) { closeBuild(); return; }
    if (state.station) { closeStation(); return; }
    if (state.bag) { closeBag(); return; }
    if (state.card) { closeCard(); return; }
    const x = state.player.x, y = state.player.y;
    const t = stationInReach();
    if (t) { openStation(t.kind, t.id); return; }
    const cat = C.nearest(x, y);
    if (cat) { openCard(cat.id); return; }
    const site = G.state.active ? G.siteById(G.state.active.site) : G.nearest(x, y);
    if (site) { const why = G.begin(x, y, site.id); if (why) toast(why); needsDraw = true; return; }
    if (cacheInReach()) {
      const before = { ...G.state.bag };
      ST.collect(G.state.bag); toast(G.data.inventory.collect_success); state.dirty = true;
      L.emit('stock_added', { items: Object.fromEntries(Object.keys(G.state.bag).map(k => [k, G.state.bag[k] - (before[k] || 0)]).filter(([, n]) => n > 0)), source: 'trail cache' }, [], '', 1);
      return;
    }
    if (restingInReach()) { toast('This site is resting. Try another nearby.'); return; }
    toast(C.list.length ? 'Nothing in reach. Walk up to a cat, a pick-up or a station.' : 'Nothing in reach. Walk up to a pick-up or a station, or add cats in the menu.');
  }
  const restingInReach = () => KA.world.sites.find(s => G.resting(s.id) && Math.hypot(s.point[0] - state.player.x, s.point[1] - state.player.y) <= G.data.gathering.interaction_range);

  // session.gd _world_taming: Observe or Offer Food for the nearest wild cat in
  // reach, with no card open. You stop and turn to the cat.
  const nothingOpen = () => !state.card && !state.bag && !state.station && !J.isOpen() && !BV.isOpen();
  function tameHere(action) {
    if (!nothingOpen()) return;
    if (G.state.active) { toast('Finish your current interaction first.'); return; }
    const p = state.player, r = C.worldTame(action, here(), G.state.bag, still);
    if (r.ok) {
      p.vx = p.vy = 0;
      walker.want = Math.atan2(r.cat.y - p.y, r.cat.x - p.x);
      state.dirty = true;
    }
    if (!r.ok || !C.state.lastTaming.tamed) toast(r.message); // a tamed cat has its own message
    needsDraw = true;
  }

  // The line above the controls saying what E does here, and Q and F by a wild cat.
  let hintShown = null;
  function showHint() {
    let text = '', tame = null;
    if (playing && !paused && nothingOpen()) {
      const x = state.player.x, y = state.player.y, cat = C.nearest(x, y), t = stationInReach();
      if (G.state.active) text = `Gathering ${G.label(G.siteById(G.state.active.site).kind).toLowerCase()}…`;
      else if (t) text = t.hint;
      else if (cat) text = cat.rescued ? `E · Look at ${cat.name}` : `E · Meet ${cat.seen ? C.shortLabel(cat) : 'the wild cat'}`;
      else {
        const site = G.nearest(x, y), rest = site ? null : restingInReach();
        if (site) text = `E · Gather ${G.label(site.kind).toLowerCase()} (+${site.amount})`;
        else if (cacheInReach()) text = `E · Collect trail cache (${ST.cacheTotal()} materials)`;
        else if (rest) text = `${G.label(rest.kind)} resting · ${Math.ceil(G.state.rest[rest.id])} s`;
      }
      if (!G.state.active) {
        tame = C.worldActions([x, y], G.state.bag, still);
        // A touch screen has buttons for these instead.
        const touch = document.body.classList.contains('touch');
        const more = touch || t ? [] : ['observe', 'offer'].filter(k => tame[k].ok || tame[k].reason === 'stand_still').map(k => tame[k].label);
        if (crouched) more.push(C.data.taming.in_world.prompts.crouching.split(touch ? ' · ' : '\n')[0]);
        text = [text, ...more].filter(Boolean).join(' · ');
      }
    }
    showTameButtons(tame);
    if (text === hintShown) return;
    hintShown = text;
    $('#hint').textContent = text;
    $('#hint').hidden = !text;
  }

  // The phone's Observe and Offer, while a wild cat is in reach.
  let tameShown = '';
  function showTameButtons(tame) {
    const on = !!(tame && tame.cat), key = on ? ['observe', 'offer'].map(k => tame[k].ok + tame[k].reason).join() + KA.taming.foodLabel(G.state.bag) : '';
    if (key === tameShown) return;
    tameShown = key;
    $('#tameBtns').hidden = !on;
    if (!on) return;
    for (const b of document.querySelectorAll('#tameBtns button')) b.classList.toggle('dim', !tame[b.dataset.tame].ok);
    $('#btnOffer').textContent = C.data.taming.labels.offer_food.replace('{food}', KA.taming.foodLabel(G.state.bag));
  }

  // ---------- a cat's card ----------
  // What a player sees about a tamed cat. While it's open the cat holds still for
  // you, as the game does while you look at a cat (attendance), unless it's asleep.
  let hits = []; // where each cat was drawn, in CSS pixels, for clicks and taps
  // The cat under a click or tap. Each target is at least 44 px across (cats get
  // small when zoomed out, and they move) and takes in the name tag above it;
  // where targets overlap, the cat whose middle is closest wins.
  function catAt(x, y) {
    let best = '', bestD = Infinity;
    for (const h of hits) {
      const mx = (h.x0 + h.x1) / 2, my = (h.y0 + h.y1) / 2;
      const hw = Math.max((h.x1 - h.x0) / 2 + 6, 22), hh = Math.max((h.y1 - h.y0) / 2 + 4, 22);
      if (x < mx - hw || x > mx + hw || y < Math.min(my - hh, h.y0 - 18) || y > my + hh) continue;
      const d = Math.hypot(x - mx, y - my);
      if (d < bestD) { bestD = d; best = h.id; }
    }
    return best;
  }
  function openCard(id) {
    closeBuild();
    if (state.bag) closeBag();
    if (state.station) closeStation();
    if (state.card !== id) { cardNote = ''; cardView = 'main'; }
    state.card = id;
    C.attend(id);
    $('#catCard').hidden = false;
    // Opening a wild cat's card is meeting it, if you're near enough (overlay begin).
    const cat = C.get(id);
    if (cat && !cat.rescued) meet(cat, true);
    fillCard();
    KA.logView.focusCat(id);
    needsDraw = true;
  }
  function closeCard() {
    if (state.card) { const cat = C.get(state.card); if (cat && !cat.rescued && cat.met) C.command(cat.id, 'leave', '', here(), G.state.bag); }
    state.card = '';
    cardCover = 0;
    cardNote = '';
    C.attend('');
    KA.logView.focusCat('');
    $('#catCard').hidden = true;
    if (document.activeElement && $('#catCard').contains(document.activeElement)) document.activeElement.blur();
    needsDraw = true;
  }
  const here = () => [state.player.x, state.player.y];
  // Meets a wild cat when you're within reach (silently when you've only walked up).
  function meet(cat, asked) {
    if (cat.rescued || cat.met) return;
    const near = Math.hypot(cat.x - state.player.x, cat.y - state.player.y) <= C.data.cats.interaction_keep_range;
    if (near || asked) C.command(cat.id, 'begin', '', here(), G.state.bag);
  }
  $('#ccClose').addEventListener('click', closeCard);
  const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const facts = rows => rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('');
  let cardShown = '', cardNote = '';
  // What the card's buttons may do now, and why not: the game's overlay (web/overlay.js)
  // with cat_taming.gd for a wild cat and cat_knowledge.gd for a tamed one.
  // Each choice is one of the game's plaques: its number, its name, what it does.
  const SPRIG = '<svg class="sprig" viewBox="0 0 60 60" aria-hidden="true"><use href="#leaf" class="lf" transform="translate(30 34) rotate(-150) scale(.5)"/><use href="#leaf" class="lf" transform="translate(22 46) rotate(-175) scale(.42)"/><use href="#sakura" class="fl" transform="translate(40 18) scale(.36)"/><use href="#sakura" class="fl" transform="translate(44 44) rotate(20) scale(.42)"/><use href="#sakura" class="fl" transform="translate(22 32) rotate(-10) scale(.26)"/></svg>';
  const act = (label, a, ok, help, view) => ({ label, a, ok, help, view });
  const plaque = (x, i) => `<div class="cc-act"><button ${x.view ? `data-view="${esc(x.view)}"` : `data-act="${esc(x.a)}"`}${x.ok ? '' : ' disabled'} title="${esc(x.help)}" aria-label="${esc(x.label)}" aria-description="${esc(x.help)}"><kbd>${i + 1}</kbd><b>${esc(x.label)}</b><small>${esc(x.help)}</small>${SPRIG}</button><small class="under">${esc(x.help)}</small></div>`;
  const stat = (head, v, cls = '') => `<div class="stat ${cls}"><h3>${esc(head)}</h3>${v}</div>`;
  const pips = (n, max) => '◇'.repeat(Math.max(0, max - n)) + '◆'.repeat(Math.max(0, n));
  function hearts(cat) {
    const n = C.trustOf(cat), max = +C.data.cats.trust.maximum, prog = C.bondProgress(cat);
    let h = '';
    for (let i = 0; i < max; i++) h += `<span class="heart"><span style="width:${(i < n ? 1 : i === n ? prog : 0) * 100}%"></span></span>`;
    return `<span class="hearts" role="img" aria-label="${n} of ${max} trust hearts">${h}</span>`;
  }
  // 'main', 'orders', 'job:<id>' (a job's own options) or 'dev'.
  let cardView = 'main';
  function fillCard() {
    const cat = C.get(state.card);
    if (!cat) { closeCard(); return; }
    const K = KA.cast, D = C.data, M = D.cats.overlay_messages, jobs = D.jobs.jobs;
    if (!cat.rescued && cardView !== 'dev') cardView = 'main';
    const coat = cat.painted ? `${D.cats.coat_labels[cat.coatId] || 'Painted coat'}` : K.coatLabel(cat.coat);
    const where = C.regionLabel(cat.x, cat.y), ordering = cardView === 'orders' || cardView.startsWith('job:');
    const top = D.jobs.levels.length - 1;
    let line = cardNote || C.lineOf(cat), name, role, apt = '', level = '', body = '', acts;
    if (!cat.rescued) {
      // A wild cat: its coat, where it was first seen, and the traits it has shown so
      // far; the rest stays hidden (D-004).
      const v = C.tamingView(cat, G.state.bag, here()), chips = [0, 1, 2].map(i => (v.revealed[i] ? `<i>${esc(D.traits.traits[v.revealed[i]].label)}</i>` : '<i>?</i>')).join('');
      name = cat.seen ? C.shortLabel(cat) : 'Wild cat';
      role = 'Wild · ' + (cat.first_seen_region || where);
      if (!cardNote && Math.hypot(cat.x - state.player.x, cat.y - state.player.y) > D.cats.interaction_keep_range) line = 'Walk up to this cat to meet it.';
      body = `<div class="cc-steps"><span class="step taming" role="img" aria-label="Taming: ${v.points} of ${v.max}">Taming ${KA.taming.pips(v.points)}</span></div>` +
        `<div class="cc-stats">${stat('Mood', `<span>${esc(cat.mood)}</span>`, 'mood')}${stat('Coat', esc(coat))}${stat('Last seen', esc(where))}${stat('Traits · revealed as you tame', `<span class="chips">${chips}</span>`, 'wide')}</div>`;
      acts = ['observe', 'offer', 'approach'].map(k => act(v.acts[k].label, k, v.acts[k].ok, v.acts[k].help));
    } else {
      const bv = C.bondView(cat, G.state.bag, here()), rows = C.orders(cat);
      const lv = id => C.jobLevel(cat.xp[id] || 0), jobLabel = id => (jobs[id] ? jobs[id].label : id);
      name = cat.name;
      role = jobLabel(cat.job);
      apt = cat.aptitude ? (cat.aptitude === cat.job ? '★ Prefers this job' : 'Prefers ' + jobLabel(cat.aptitude)) : '';
      level = pips(lv(cat.job), top);
      const doing = C.labelOf(cat.activity, cat), len = +D.world.day_length_seconds, left = len - (((C.state.worldSeconds % len) + len) % len);
      if (ordering) {
        // Orders: the jobs as tiles (a job with its own options opens them), and the commands at the side.
        const of = cardView.startsWith('job:') ? cardView.slice(4) : '';
        const tile = r => {
          const opts = r.kind === 'job' ? rows.filter(o => o.kind === 'option' && o.job === r.job) : [], ok = opts.length ? opts.some(o => o.ok) : r.ok;
          const why = ok ? '' : r.why;
          return `<button class="tile" ${opts.length ? `data-view="job:${esc(r.job)}"` : `data-act="${esc(r.action + ':' + r.option)}"`} aria-pressed="${r.selected}"${ok ? '' : ' disabled'} title="${esc(why || r.label)}">` +
            `<b>${esc(r.label)}</b>${r.kind === 'job' ? `<span class="pips">${pips(lv(r.job), top)} Lv ${lv(r.job)}</span>${cat.aptitude === r.job ? '<em>★ Prefers</em>' : ''}` : ''}${r.selected ? '<em>Current</em>' : ''}${why && !r.selected ? `<small>${esc(why)}</small>` : ''}</button>`;
        };
        body = `<h3 class="cc-orders">Orders${of ? ' › ' + esc(jobLabel(of)) : ''}</h3><div class="tiles">${rows.filter(r => (of ? r.kind === 'option' && r.job === of : r.kind === 'job')).map(tile).join('')}</div>`;
        const cmds = rows.filter(r => r.kind === 'command');
        if (cat.rest_requested && !cat.nap.state) cmds.push({ action: 'resume', option: '', label: D.cats.orders.resume, ok: true, why: '' });
        acts = [act('Status', '', true, 'Return to mood, energy and bond.', 'main'), ...cmds.map(r => act(r.label, r.action + ':' + r.option, r.ok, r.why || 'Confirm this order.'))];
      } else {
        const type = ST.typeForJob(cat.job), broken = type && ST.level(type) < 1;
        const about = [cat.nap.has_pending_job ? `Next: ${jobLabel(cat.nap.pending_job)} when ${cat.pronoun === 'they' ? 'they wake' : cat.pronoun === 'he' ? 'he wakes' : 'she wakes'}` : '',
          broken ? `The ${ST.def(type).label} is broken` : type ? `${cat.task_count} ${cat.task_count === 1 ? 'task' : 'tasks'} done` : '',
          coat, `${K.EYE_LABEL[cat.eyes] || ''} eyes`, where].filter(Boolean).join(' · ');
        const sig = C.signatureText(cat);
        body = '<div class="cc-stats">' +
          stat('Bond', `${hearts(cat)}<span>${bv.bondedToday ? 'Done today ✓' : 'Today: open'}</span>`) +
          stat('Pets', `${bv.petsToday.toLocaleString('en-US')} today · ${cat.pets_total.toLocaleString('en-US')} total`) +
          stat('Mood', `<span>${esc(cat.mood)}</span>`, 'mood') +
          stat('Energy', `<span class="energy"><span style="width:${Math.round(cat.energy)}%"></span><i style="width:${C.tiredLine(cat)}%"></i></span><span>${esc(C.energyLabel(cat))}</span>`) +
          stat('Traits', `<span class="chips">${cat.traits.map(id => `<i>${esc((D.traits.traits[id] || {}).label || id)}</i>`).join('')}</span>`, 'wide') + '</div>' +
          (sig ? `<p class="cc-gift">${C.signatureState(cat) === 'unlocked' ? '✦ ' : '… '}${esc(sig)}</p>` : '') + `<p class="cc-about">${esc(about)}</p>`;
        acts = [act('Orders', '', true, doing || 'Choose a job or a command.', 'orders')];
        if (bv.napping) {
          acts.push(act('Let them sleep', 'sleep', true, 'The nap continues.'));
          acts.push(act('Wake gently', 'wake', bv.wake, bv.wake ? 'No food or daily bond spent.' : bv.inRange ? 'Not asleep yet.' : 'Walk closer to wake this cat.'));
        } else {
          acts.push(act('Offer ' + bv.foodLabel, 'feed', bv.feed, !bv.inRange ? 'Walk closer.' : bv.bondedToday ? `${cat.name} is content for today.` : !bv.food ? G.data.inventory.empty_food_reason : 'One meal from your bag'));
          acts.push(act('Pet', 'pet', bv.pet, !bv.inRange ? 'Walk closer.' : bv.bondedToday ? `No bond until tomorrow · ~${Math.max(1, Math.ceil(left / 60 / state.timeScale))} min` : 'Earns today’s bond'));
        }
      }
    }
    const tm = K.taming({ bravery: cat.traits[2], sociability: cat.traits[1], work: cat.traits[0] }, cat.aptitude);
    const nap = cat.nap, hr = C.hours(1);
    const devHtml = facts(cat.rescued ? [
      ['Arrived', `#${cat.slot} of the cast · ${esc(cat.category)}`],
      ['Bond', `${cat.bond_points} points · ${C.trustOf(cat)} hearts · last bond day ${cat.last_bond_day || '—'} (${esc(cat.last_bond_action || '—')})`],
      ['Energy', `${cat.energy.toFixed(1)} of 100 · naps at ${C.tiredLine(cat) - 10}, tired at ${C.tiredLine(cat)}`],
      ['Awake', `${(nap.awake / hr).toFixed(1)} h${nap.grace > 0 ? ` · first-hour grace ${(nap.grace / hr).toFixed(2)} h` : ''}`],
      ['Nap', nap.state ? `${esc(nap.state)} at ${esc(nap.spot)}${nap.slot ? ' slot ' + nap.slot : ''} · ${(nap.remaining / hr).toFixed(2)} h left · pose ${nap.pose}` : `none yet (${nap.count} so far)`],
      ['Activity', cat.brain.activity ? `${esc(cat.brain.activity)} · ${(cat.brain.remaining / hr).toFixed(2)} h left${cat.brain.partner ? ' with ' + esc(C.get(cat.brain.partner)?.name || '') : ''}` : '—'],
      ['Work', `level ${C.jobLevel(cat.xp[cat.job] || 0)} (${cat.xp[cat.job] || 0} xp) · task ${Math.round(cat.task_progress * 100)}%${C.state.workRetry[cat.id] ? ` · waiting: ${esc(C.state.workRetry[cat.id].reason)}` : ''}`],
      ['Taming (0.17)', `<span class="x">✗ ${K.OPT_LABEL[tm.fail]}</span> · <span class="d">✓✓ ${K.OPT_LABEL[tm.double]}</span> · ✓ ${K.OPT_LABEL[tm.success]}`],
    ] : [
      ['Name', `${esc(cat.name)} (hidden in the game until tamed)`],
      ['Arrived', `#${cat.slot} of the cast · ${esc(cat.category)} · talent ${esc(cat.aptitude)}`],
      ['Doing', `${esc(cat.activity)} (${esc(KA.wild.modeOf(cat.id))})${cat.met ? ' · met' : ''}`],
      ['Taming (0.17)', `<span class="x">✗ ${K.OPT_LABEL[tm.fail]}</span> · <span class="d">✓✓ ${K.OPT_LABEL[tm.double]}</span> · ✓ ${K.OPT_LABEL[tm.success]}`],
    ]);
    if (cardView === 'dev') { body = `<h3 class="cc-orders">Developer view</h3><dl class="cc-devfacts">${devHtml}</dl>`; line = ''; }
    const actHtml = acts.map(plaque).join('');
    const card = $('#catCard'), key = [cat.id, name, role, apt, level, line, body, actHtml, cardView].join('|');
    if (key !== cardShown) {
      cardShown = key;
      const f = document.activeElement && card.contains(document.activeElement) ? document.activeElement : null;
      const focused = f && (f.dataset.act ? `[data-act="${CSS.escape(f.dataset.act)}"]` : f.dataset.view ? `[data-view="${CSS.escape(f.dataset.view)}"]` : '');
      card.dataset.state = cat.rescued ? 'tamed' : 'wild';
      card.dataset.view = cardView;
      $('#ccName').textContent = name;
      $('#ccRole').textContent = role;
      $('#ccApt').textContent = apt;
      $('#ccPips').textContent = level;
      $('#ccLine').textContent = line;
      $('#ccLine').hidden = !line;
      $('#ccBody').innerHTML = body;
      $('#ccActs').innerHTML = actHtml;
      $('#ccBack').hidden = cardView === 'main';
      $('#ccDev').setAttribute('aria-pressed', String(cardView === 'dev'));
      $('#ccPortrait').setAttribute('aria-label', cat.rescued ? `${cat.name}: ${coat}` : coat);
      if (focused) { const b = [...card.querySelectorAll(focused)].find(x => !x.disabled && !x.hidden); (b || card.querySelector('#ccActs button:not(:disabled)') || $('#ccClose')).focus({ preventScroll: true }); }
    }
    // How much of the view the card covers, so the camera keeps you above it.
    cardCover = Math.max(0, window.innerHeight - card.getBoundingClientRect().top);
    drawPortrait(cat);
  }
  // Blinks every few seconds (the game's rig: 6 to 15 s); eyes stay shut asleep.
  let blinkAt = 0, blinkTimer = 0;
  function drawPortrait(cat) {
    const t = performance.now(), asleep = cat.nap.state === 'sleep', show = shut => KA.portrait.draw($('#ccPortrait'), cat, shut, mono);
    $('#ccPortrait').classList.toggle('asleep', asleep);
    if (blinkTimer && !asleep) return;
    show(asleep);
    if (asleep || reducedMotion.matches || t < blinkAt) return;
    if (blinkAt) { show(true); blinkTimer = setTimeout(() => { blinkTimer = 0; const c = C.get(state.card); if (c) drawPortrait(c); }, 170); }
    blinkAt = t + (blinkAt ? 6000 + Math.random() * 9000 : 1500 + Math.random() * 2500);
  }
  // Esc in Orders or the developer view goes back; the game's Esc Back.
  function cardBack() {
    if (!state.card || cardView === 'main') return false;
    cardView = cardView.startsWith('job:') ? 'orders' : 'main';
    fillCard();
    return true;
  }
  $('#ccJournal').addEventListener('click', () => toggleJournal());
  $('#catCard').addEventListener('click', e => {
    const b = e.target.closest('button[data-view]');
    if (!b || b.disabled || !state.card) return;
    if (b.id === 'ccBack') { cardBack(); return; }
    cardView = b.dataset.view === cardView ? 'main' : b.dataset.view;
    cardNote = '';
    fillCard();
  });
  // The card's buttons send the game's commands (cat_sanctuary.gd command).
  $('#catCard').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled || !state.card) return;
    const cat = C.get(state.card);
    if (!cat) return;
    const [action, ...rest] = b.dataset.act.split(':'), option = rest.join(':');
    if (action === 'sleep') { closeCard(); return; }
    const M = C.data.cats.overlay_messages, jobs = C.data.jobs.jobs;
    const wild = !cat.rescued, why = C.command(cat.id, action, option, here(), G.state.bag), taming = C.state.lastTaming;
    // A try the cat didn't like ends the meeting: it walks off and its card closes.
    if (wild && !why && taming && taming.result === 'fail') { closeCard(); toast(KA.taming.resultLine(taming)); state.dirty = true; return; }
    if (why) cardNote = C.reasonText(why);
    else if (wild && taming) cardNote = KA.taming.resultLine(taming);
    else if (cat.nap.has_pending_job && ['assign', 'assign-focus', 'focus'].includes(action)) cardNote = M.queued.replace('{name}', cat.name);
    else if (M.confirmations[action]) {
      const [j, f] = action === 'assign-focus' ? option.split('|') : [option, option];
      const job = jobs[action === 'focus' ? cat.job : j];
      cardNote = M.confirmations[action].replace('{name}', cat.name).replace('{job}', job ? job.label : '').replace('{focus}', ((jobs[cat.job] || {}).option_labels || {})[f] || f);
    } else cardNote = '';
    state.dirty = true;
    cardShown = '';
    fillCard();
    needsDraw = true;
  });

  // Clicking or tapping a cat opens its card (and a tap in the thumb-stick area
  // that lands on a cat does too).
  function tapCat(e) {
    if (paused || !playing || BV.isOpen()) return false;
    const id = catAt(e.clientX, e.clientY);
    if (!id) return false;
    if (state.card === id) closeCard(); else openCard(id);
    return true;
  }
  canvas.addEventListener('pointerdown', e => {
    if (BV.isOpen() && !paused) {
      if (e.button === 0 && e.isPrimary) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* dragging still works without capture */ }
        BV.tap(e.clientX, e.clientY, e.pointerType !== 'mouse');
      }
      needsDraw = true;
      e.preventDefault();
    } else if (tapCat(e)) e.preventDefault();
  });
  canvas.addEventListener('pointermove', e => {
    if (!BV.isOpen() || paused || !e.isPrimary || (e.pointerType !== 'mouse' && !BV.state.lasso)) return;
    if (e.buttons & 1) BV.drag(e.clientX, e.clientY); else BV.hover(e.clientX, e.clientY);
    needsDraw = true;
  });

  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, e => { if (BV.isOpen() && e.isPrimary) { BV.release(e.clientX, e.clientY); needsDraw = true; } });

  // ---------- simulation ----------
  // The same movement as the game's host: input turned onto the ground,
  // velocity eased toward it by 1100 per second, then the map's collision.
  function step(dt) {
    const [ix, iy] = inputVector();
    // Any step you take stops a gather (session.gd _apply_move_input).
    if ((ix || iy) && G.state.active) G.cancel();
    const [px, py] = KA.iso.toPlane(ix, iy);
    const jog = keys.has('jog') || jogToggle;
    // Crouching is a slow walk, whatever Jog says; shy cats don't back away from it.
    crouched = C.state.crouched = (keys.has('crouch') || crouchToggle) && !BV.isOpen();
    const speed = crouched ? R.walkSpeed * +C.data.taming.in_world.crouch_speed_factor : jog ? R.jogSpeed : R.walkSpeed;
    const p = state.player;
    [p.vx, p.vy] = KA.moveToward(p.vx, p.vy, px * speed, py * speed, R.accel * dt);
    if (p.vx || p.vy) {
      const [nx, ny] = W.move(p.x, p.y, p.vx * dt, p.vy * dt);
      if (nx !== p.x || ny !== p.y) state.dirty = true;
      stride += Math.hypot(nx - p.x, ny - p.y);
      p.x = nx; p.y = ny;
      takeExit();
    }
    still = !ix && !iy && Math.hypot(p.vx, p.vy) < 1 ? still + dt : 0;
    state.playSeconds += dt;
    tapped.clear();
  }

  // The cats' day runs while you play, the menu open or not (the game's host
  // doesn't stop for a menu either); the developer view can speed it up.
  function stepCats(dt) {
    // Pick-ups rest and gathers finish in real seconds, menu open or not.
    const got = G.advance(dt, state.player.x, state.player.y);
    if (got) {
      toast(`+${got.amount} ${got.label}`); state.dirty = true; if (state.bag) fillBag();
      L.emit('inventory_gathered', { item: got.kind, amount: got.amount, place: C.regionLabel(state.player.x, state.player.y) }, [], '', 1);
    }
    if (G.state.active || Object.keys(G.state.rest).length) state.dirty = true;
    C.advance(dt * state.timeScale, [state.player.x, state.player.y]);
    if (C.list.length || C.wild.length) state.dirty = true;
    // A station's panel closes when you walk out of its reach (session.gd _sweep_stations).
    if (state.station && !ST.inRange(state.station.kind, state.station.id, state.player.x, state.player.y)) closeStation();
    // A card stays open until you close it, wherever the cat goes; the cat only
    // stops for you while you stand within cats.json interaction_keep_range.
    if (state.card) {
      const cat = C.get(state.card);
      if (!cat) closeCard();
      else {
        C.attend(Math.hypot(cat.x - state.player.x, cat.y - state.player.y) <= C.data.cats.interaction_keep_range ? cat.id : '');
        if (!cat.rescued && !cat.met) meet(cat, false);
      }
    }
    // What happened to the cats: a wild cat tamed shows its name (name_reveal_message).
    for (const ev of C.state.events.splice(0)) {
      const cat = C.get(ev.id);
      if (!cat) continue;
      if (ev.type === 'rescue') { toast(C.data.taming.lines.tamed + ' ' + C.data.cats.name_reveal_message.replace('%s', cat.name)); if (state.card === cat.id) { cardNote = ''; cardShown = ''; fillCard(); } needsDraw = true; }
      if (ev.type === 'sighting') { J.noteSighting(cat); needsDraw = true; }
    }
    J.advance(state.player.x, state.player.y);
    if (BV.isOpen() && currentMap().id !== B.MAP) closeBuild();
  }

  // session.gd _handle_exit: standing in an exit carries you to its spawn on the next map.
  function takeExit() {
    const p = state.player, exit = W.exitAt(p.x, p.y);
    if (!exit) return;
    const to = W.spawn(exit.targetMap, exit.targetSpawn);
    if (!to) return;
    p.x = to[0]; p.y = to[1]; p.vx = p.vy = 0;
    cam.ready = false;
    state.dirty = true;
    toast(W.maps[exit.targetMap].name);
  }

  // Fixed 60 steps a second, so speed stays right on slow or busy screens.
  const STEP = 1 / 60;
  let last = performance.now(), behind = 0, lastCard = 0, lastBuild = 0;
  function frame(now) {
    behind = Math.min(0.25, behind + (now - last) / 1000);
    last = now;
    while (behind >= STEP) {
      if (playing && loaded) {
        if (!paused) step(STEP);
        stepCats(STEP);
      }
      behind -= STEP;
    }
    if (loaded && playing) {
      const [pc, pr] = playerCell();
      const sel = selectedSite();
      let key = pc + ',' + pr + ',' + Math.floor(stride / 10) % 8 + ',' + turnOf(walker.h) + ',' + state.labels + crouched +
        `|${sel ? sel.id : ''},${G.state.active ? gatherFrame() + ',' + Math.floor(G.progress() * 40) : ''},${Object.keys(G.state.rest).join()}`;
      for (const cat of C.all()) {
        const [x, y] = catPoint(cat), [sx, sy] = KA.iso.toScreen(x, y);
        key += `|${Math.round(sx / 4)},${Math.round(sy / 8)},${cat.nap.state},${cat.activity},${cat.taming_points},${cat.seen},${cat.follow},${catMoving(cat) ? Math.floor(C.state.elapsed * 4) % 4 : 0}`;
      }
      if (updateCamera(pc, pr - 8) || key !== lastCell) needsDraw = true;
      lastCell = key;
      // (The camera follows the middle of the traveler, 8 rows above the feet.)
      // Water and wind move about 20 times a second; cats blink and their z's drift.
      if (!reducedMotion.matches && now - lastAnim > 50) needsDraw = true;
      if (needsDraw) { draw(now); needsDraw = false; lastAnim = now; showPlace(); }
      showHint();
      if ((state.card || state.station || state.bag || J.isOpen()) && now - lastCard > 250) { if (state.card) fillCard(); if (state.station) fillStation(); if (state.bag) fillBag(); J.render(); lastCard = now; }
      if (BV.isOpen() && now - lastBuild > 150) { BV.render(); lastBuild = now; }
      if (!$('#menu').hidden && now - lastCard > 240) showClock();
    }
    requestAnimationFrame(frame);
  }

  // ---------- saves ----------
  function worldMeta() {
    const w = state.world;
    w.day = C.state.day ? C.state.day() : 1;
    w.playSeconds = Math.round(state.playSeconds);
    w.lastPlayed = Date.now();
    w.tamed = C.list.length;
    return w;
  }
  function autosave() {
    if (!playing || !state.dirty) return;
    if (KA.save.store(state, worldMeta(), C.save(), G.save(), ST.save(), J.save(), B.save())) {
      state.dirty = false;
      state.lastSaved = new Date();
      showLastSaved();
    } else {
      toast("This browser won't let the page save. Use Save to file to keep your progress.");
    }
  }
  setInterval(autosave, 5000);
  addEventListener('pagehide', autosave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { autosave(); keys.clear(); tapped.clear(); } });

  function showLastSaved() {
    $('#lastSaved').textContent = state.lastSaved
      ? `Last saved in this browser at ${state.lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
      : '';
  }

  function toArrival() {
    const [mapId, key] = R.arrival[state.profile] || R.arrival.Yasu;
    const at = W.spawn(mapId, key);
    state.player.x = at[0];
    state.player.y = at[1];
    state.player.vx = state.player.vy = 0;
  }

  // Starts playing a world: a save to pick up from, or none for a new world.
  // A saved spot you can't stand on (an older save, or a map that changed)
  // moves you to the arrival path instead.
  // A world like the test server's has no building, unless it's turned on for it.
  function allowBuilding() {
    B.state.off = !!state.world.server && !state.world.building;
    $('#btnBuild').hidden = $('#layoutBox').hidden = $('#keyBuild').hidden = B.state.off;
    $('#devBuildingRow').hidden = !state.world.server;
    $('#devBuilding').checked = !B.state.off;
  }
  $('#devBuilding').addEventListener('change', e => {
    state.world.building = e.target.checked;
    if (!e.target.checked) closeBuild();
    allowBuilding(); keyHint();
    state.dirty = true; needsDraw = true;
  });
  function play(world, save) {
    state.world = world;
    closeCard();
    closeBag();
    closeStation();
    closeBuild();
    closeJournal();
    KA.logView.toggle(false);
    // The log starts empty each time, as the game's does (it isn't saved).
    L.reset();
    let moved = false, lost = 0;
    // The stations first: which wild cats are about depends on Odori's shrine.
    if (save) {
      state.player.x = save.player.x;
      state.player.y = save.player.y;
      state.playSeconds = save.playSeconds || 0;
      G.restore(save.items);
      ST.restore(save.shrine);
      lost = B.restore(save.build); // before the cats, who may be asleep on it
      if (!W.canStand(state.player.x, state.player.y)) { toArrival(); moved = true; }
      C.restore(world, save.cats);
      J.restore(save.journal);
    } else {
      toArrival();
      state.playSeconds = 0;
      G.start();
      ST.start();
      B.start();
      C.start(world);
      J.start();
    }
    state.player.vx = state.player.vy = 0;
    state.dirty = true;
    state.lastSaved = null;
    showLastSaved();
    cam.ready = false;
    oldLayout = null; $('#layoutUndo').hidden = true;
    laid = null; // the map may have things moved
    needsDraw = true;
    playing = true;
    hideScreens();
    paused = false;
    allowBuilding();
    syncMenu();
    autosave();
    keyHint();
    if (lost) toast(`The map changed, so ${plural(lost, 'piece')} you built didn't fit any more. Materials are back in your bag, and moved things are home.`);
    return moved;
  }

  // Layouts: what you've built and moved, as a file (build.js).
  let oldLayout = null;
  function useLayout(data, undoing) {
    const before = B.layout(), done = B.openLayout(data, { you: [state.player.x, state.player.y], cats: C.all().map(c => [c.x, c.y]) });
    if (done.why) { toast(done.why); return; }
    oldLayout = undoing ? null : before;
    $('#layoutUndo').hidden = !oldLayout;
    laid = null; state.dirty = true; needsDraw = true;
    const bits = [undoing ? 'Your old layout is back.' : 'Layout opened.'];
    if (done.built < done.want) bits.push(`${done.built} of ${plural(done.want, 'new piece')} built.`);
    if (done.short.length) bits.push(`You need ${done.short.join(' and ')} for the rest.`);
    if (done.stuck) bits.push(`${done.stuck} didn't fit.`);
    toast(bits.join(' '));
  }
  $('#layoutSave').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(B.layout(), null, 1)], { type: 'application/json' }));
    a.download = 'shrine-hollow-layout.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Layout saved. Check your downloads.');
  });
  // The whole of Shrine Hollow as it is now, the painting's shape, without people, cats or signs.
  function hollowPicture() {
    const row = W.maps[B.MAP], { cols, rows } = row.cells, cw = 4, ch = 8, cv = document.createElement('canvas');
    cv.width = cols * cw; cv.height = rows * ch;
    W.makeMasks(cw, ch, `600 8px ${mono}`);
    const img = new ImageData(cv.width, cv.height), g = cv.getContext('2d');
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) W.paintCell(img.data, cv.width, row, c, r, c * cw, r * ch, cw, ch);
    W.makeMasks(view.cw, view.ch, `600 ${view.fs}px ${mono}`);
    g.putImageData(img, 0, 0);
    const list = B.state.pieces.flatMap(p => {
      const d = B.def(p.type), at = q => KA.iso.toScreen(...q), m = at(B.middle(p.type, p.gx, p.gy)), joins = p.type === 'fence' ? B.joins(p) : 0, out = [];
      if (d.mat) out.push({ art: p.type + 'Mat', at: m, y: m[1] - 1e5, p, joins });
      const s = at(standing(p));
      out.push({ art: p.type, at: s, y: s[1] - (d.flat ? 1e5 : 0), p, joins });
      return out;
    }).sort((a, b) => a.y - b.y);
    for (const { art, at, p, joins } of list) {
      const box = KA.buildArt.BOXES[art];
      g.drawImage(KA.fig.paintCanvas(KA.buildArt.look(art, joins ? 0 : p.look, joins, 1), box.w, box.h, mono), at[0] + box.x0 - row.origin[0], at[1] + box.y0 - row.origin[1]);
    }
    return cv;
  }
  $('#layoutPic').addEventListener('click', () => hollowPicture().toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'shrine-hollow-layout.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Picture saved. Check your downloads.');
  }, 'image/png'));
  $('#layoutOpen').addEventListener('click', () => $('#layoutFile').click());
  $('#layoutFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let data = null;
    try { data = JSON.parse(await file.text()); } catch (err) { /* openLayout says so */ }
    useLayout(data, false);
  });
  $('#layoutUndo').addEventListener('click', () => { if (oldLayout) useLayout(oldLayout, true); });
  $('#saveFile').addEventListener('click', () => {
    KA.save.download(state, worldMeta(), C.save(), G.save(), ST.save(), J.save(), B.save());
    toast('Saved to a file. Check your downloads.');
  });

  // ---------- title, New Game, Load ----------
  function setProfile(profile) {
    state.profile = profile;
    $('#who').textContent = profile;
    document.querySelectorAll('.whoName').forEach(e => { e.textContent = profile; });
    try { localStorage.setItem('kirisato-ascii:lastProfile', profile); } catch (e) { /* fine */ }
    showTitleStatus();
  }
  const recentWorld = () => KA.save.worlds(state.profile)[0] || null;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  function showTitleStatus() {
    const w = recentWorld();
    $('#tPlayer').textContent = `Player: ${state.profile} · Change`;
    $('#btnContinue').disabled = !w;
    $('#tStatus').textContent = `Selected player: ${state.profile}.` +
      (w ? ` Continue: ${w.name} · Day ${w.day || 1} · ${plural(w.tamed || 0, 'cat')} tamed.` : ' No worlds yet: start one from New Game.');
  }

  function hideScreens() {
    for (const id of ['#title', '#newGame', '#loadGame']) $(id).hidden = true;
  }
  function showScreen(id) {
    hideScreens();
    if (id !== '#title') $('#title').hidden = false; // the painting stays behind the panels
    $(id).hidden = false;
    paused = true;
    keys.clear(); tapped.clear();
  }
  function showTitle() {
    if (playing) { autosave(); playing = false; closeCard(); closeBag(); closeStation(); closeJournal(); KA.logView.toggle(false); KA.console.clear(); }
    showHint();
    closeMenu();
    showScreen('#title');
    showTitleStatus();
    drawTitle();
    ($('#btnContinue').disabled ? $('#btnNew') : $('#btnContinue')).focus();
  }

  // The title painting as glyphs, covering the screen, with the menu placed where
  // the game's own menu sits on the painting. On a narrow screen the painting
  // sits on top and the menu below it.
  let titleCells = null;
  function drawTitle() {
    if (!titleCells || $('#title').hidden) return;
    const el = $('#titleArt'), cells = titleCells, meta = cells.meta;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), vw = innerWidth, vh = innerHeight;
    const narrow = vw < 760 || vw / vh < 1.05;
    $('#title').classList.toggle('narrow', narrow);
    const [iw, ih] = meta.size;
    // Cover the screen (or, narrow, fill the width and keep the shrine on the right).
    const scale = narrow ? Math.max(vw / iw, (vw * 0.9) / iw) : Math.max(vw / iw, vh / ih);
    const shownW = iw * scale, shownH = ih * scale;
    // Centred, but slid right when that would push the menu's footprint off the left edge.
    const ox = narrow ? vw - shownW : Math.min(0, Math.max((vw - shownW) / 2, 16 - meta.menu[0] * scale));
    const oy = narrow ? 0 : (vh - shownH) / 2;
    const cssH = narrow ? shownH : vh;
    el.style.height = cssH + 'px';
    el.width = Math.round(vw * dpr); el.height = Math.round(cssH * dpr);
    const tctx = el.getContext('2d', { alpha: false });
    // One glyph cell covers 4×8 painting pixels; paint them at a whole-pixel size, then scale.
    const want = 4 * scale * dpr, cw = Math.max(2, Math.round(want)), ch = cw * 2, k = want / cw;
    const tl = document.createElement('canvas');
    tl.width = cells.cols * cw; tl.height = cells.rows * ch;
    const lc = tl.getContext('2d'), img = lc.createImageData(tl.width, tl.height);
    W.makeMasks(cw, ch, `600 ${Math.max(4, Math.round(cw / 0.6))}px ${mono}`);
    const row = { cells };
    for (let r = 0; r < cells.rows; r++) for (let c = 0; c < cells.cols; c++) W.paintCell(img.data, tl.width, row, c, r, c * cw, r * ch, cw, ch, 0);
    lc.putImageData(img, 0, 0);
    tctx.fillStyle = '#140f0c';
    tctx.fillRect(0, 0, el.width, el.height);
    tctx.imageSmoothingEnabled = true;
    tctx.drawImage(tl, ox * dpr, oy * dpr, tl.width * k, tl.height * k);
    // Map masks back to the map cell size (the world view built them for its own).
    W.makeMasks(view.cw, view.ch, `600 ${view.fs}px ${mono}`);
    // The menu over the painting's own menu footprint.
    const [mx0, my0, mx1, my1] = meta.menu;
    const frame = $('.t-frame'), st = $('#tStatus'), mt = $('.t-meta');
    if (!narrow) {
      const fx = ox + mx0 * scale, fy = oy + my0 * scale, fw = (mx1 - mx0) * scale, fh = (my1 - my0) * scale;
      Object.assign(frame.style, { left: fx + 'px', top: fy + 'px', width: fw + 'px', height: fh * 0.66 + 'px' });
      Object.assign(st.style, { left: fx + 'px', top: fy + fh * 0.7 + 'px', width: fw * 1.3 + 'px' });
      Object.assign(mt.style, { left: fx + 'px', top: fy + fh * 0.8 + 'px' });
    } else {
      for (const e of [frame, st, mt]) e.removeAttribute('style');
    }
  }

  $('#tPlayer').addEventListener('click', () => {
    const list = KA.save.PROFILES;
    setProfile(list[(list.indexOf(state.profile) + 1) % list.length]);
  });
  $('#btnContinue').addEventListener('click', () => {
    const w = recentWorld();
    if (w) loadWorld(w.id);
  });
  $('#btnNew').addEventListener('click', () => { showScreen('#newGame'); $('#wSeed').value = KA.save.newSeed(); showKind(); $('#wName').focus(); });
  $('#btnLoad').addEventListener('click', () => { showScreen('#loadGame'); renderWorlds(); });
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', showTitle));

  function loadWorld(id) {
    const save = KA.save.read(id);
    if (!save) { toast("That world's save is missing."); showTitleStatus(); return; }
    if (save.broken) { toast("That world's save couldn't be read. It's kept in this browser."); return; }
    const moved = play({ ...save.world }, save);
    toast(`Welcome back, ${state.profile}.` + (moved ? ' The map has changed, so you start at the arrival path.' : ''));
  }

  // New Game: the world's cast, rolled from its seed, in arrival order.
  const fromScratch = () => document.querySelector('[name="wKind"]:checked').value === 'scratch';
  function showKind() { document.querySelectorAll('#newGame .testonly').forEach(el => { el.hidden = fromScratch(); }); renderCast(); }
  document.querySelectorAll('[name="wKind"]').forEach(el => el.addEventListener('change', showKind));
  // A scratch world is the test server's: its own cats (cats.js serverCast) and no building.
  function newWorldSettings() {
    if (fromScratch()) return { seed: 'server', tamed: 0, mockBreeds: false, mugiRoll: false, server: true, building: false };
    return {
      seed: $('#wSeed').value.trim() || 'kirisato',
      tamed: +$('#ngTamed').value,
      mockBreeds: $('#ngBreeds').checked,
      mugiRoll: $('#ngMugi').checked,
    };
  }
  function miniCat(cat) {
    // A tiny face in the cat's colours, for the table.
    const T = KA.cast.coatTones(cat.coat), eye = KA.cast.EYES[cat.eyes] || '#d9a826';
    const c = cat.coat.pattern === 'colorpoint' ? T.point : cat.coat.pattern === 'calico' ? T.patch2 : T.base;
    return `<span class="mini"><span style="color:${c}">/\\_/\\</span>\n<span style="color:${c}">(</span><span style="color:${eye}">o</span><span style="color:#e8a0a0">.</span><span style="color:${eye}">o</span><span style="color:${c}">)</span></span>`;
  }
  function renderCast() {
    if (fromScratch()) return;
    const s = newWorldSettings(), K = KA.cast;
    $('#ngTamedV').textContent = s.tamed;
    const cast = C.rollCast(s);
    $('#castBody').innerHTML = cast.map((c, i) => {
      const tm = K.taming(c.traits, c.job), tamed = i < s.tamed;
      const kind = c.category === 'first' ? 'First cat' : c.category === 'named' ? 'Named' : 'Generated';
      const coat = c.painted ? `${esc(C.data.cats.coat_labels[c.coatId] || 'Painted')} · painted` : esc(K.coatLabel(c.coat));
      return `<tr class="${tamed ? 'tamed' : ''}${i === s.tamed - 1 ? ' cut' : ''}"><td class="num">${c.slot}</td>` +
        `<td>${esc(c.regionLabel)}<br><small class="hint">shrine level ${c.level}</small></td>` +
        `<td><span class="tag ${c.category}">${kind}</span>${tamed ? ' <span class="tag tamedtag">tamed</span>' : ''}</td>` +
        `<td>${miniCat(c)}<b>${esc(c.name)}</b> <small class="hint">${c.pronoun}</small></td>` +
        `<td>${coat}<br><small class="hint">${esc(K.BREEDS[c.breed].label)} · ${esc(K.EYE_LABEL[c.eyes])} eyes</small></td>` +
        `<td><span class="job${c.category !== 'generated' ? ' held' : ''}" style="background:${K.JOB_COLOR[c.job]}">${K.JOB_LABEL[c.job]}</span></td>` +
        `<td style="white-space:nowrap">${K.traitText(c.traits)}</td>` +
        `<td class="taming"><span class="x">✗ ${K.OPT_LABEL[tm.fail]}</span> · <span class="d">✓✓ ${K.OPT_LABEL[tm.double]}</span></td></tr>`;
    }).join('');
  }
  for (const id of ['#wSeed', '#ngTamed', '#ngBreeds', '#ngMugi']) $(id).addEventListener('input', renderCast);
  $('#btnReseed').addEventListener('click', () => { $('#wSeed').value = KA.save.newSeed(); renderCast(); });
  $('#btnStart').addEventListener('click', () => {
    const name = $('#wName').value.trim();
    if (!name) { $('#startStatus').textContent = 'Give the world a name first.'; $('#wName').focus(); return; }
    const s = newWorldSettings();
    const world = { id: KA.save.newId(), owner: state.profile, name, ...s, createdAt: Date.now(), lastPlayed: Date.now(), day: 1, playSeconds: 0 };
    play(world, null);
    toast(`${name}: ${s.tamed ? plural(s.tamed, 'cat') + ' already tamed' : 'no cats tamed yet'}. Welcome, ${state.profile}.`);
  });

  // Load: this player's worlds, newest first.
  function ago(t) {
    if (!t) return 'Not played yet';
    const d = Math.floor((Date.now() - t) / 864e5);
    return d <= 0 ? 'Played today' : d === 1 ? 'Played yesterday' : `Played ${d} days ago`;
  }
  function renderWorlds() {
    const list = KA.save.worlds(state.profile);
    $('#worldEmpty').hidden = list.length > 0;
    $('#worldList').innerHTML = list.map(w => `<div class="world" data-id="${esc(w.id)}">
      <div><b>${esc(w.name)}</b><div class="sum">Day ${w.day || 1} · ${w.server ? 'from scratch' : `seed “${esc(w.seed)}”`} · ${ago(w.lastPlayed)}</div></div>
      <div class="count">${w.tamed || 0}<small>${w.server ? `${w.tamed === 1 ? 'cat' : 'cats'} tamed · from scratch` : 'of 28 cats tamed'}</small></div>
      <div class="play"><button data-act="play">Play</button><button class="ghost" data-act="delete">Delete</button></div></div>`).join('');
  }
  $('#worldList').addEventListener('click', e => {
    const b = e.target.closest('button'), row = e.target.closest('.world');
    if (!b || !row) return;
    const id = row.dataset.id, w = KA.save.worlds(state.profile).find(x => x.id === id);
    if (!w) return;
    if (b.dataset.act === 'play') loadWorld(id);
    if (b.dataset.act === 'delete') {
      if (b.dataset.sure) { KA.save.remove(id); renderWorlds(); showTitleStatus(); toast(`${w.name} is off your list.`); }
      else { b.dataset.sure = '1'; b.textContent = 'Delete for good?'; b.className = 'danger'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Delete'; b.className = 'ghost'; } }, 4000); }
    }
  });
  $('#loadFile').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const result = await KA.save.fromFile(file);
    if (!result.ok) { toast(result.why); return; }
    const save = KA.save.adopt(result.save);
    if (!save) { toast("This browser won't let the page save that world."); return; }
    if (save.profile !== state.profile) setProfile(save.profile);
    const moved = play({ ...save.world }, save);
    toast(`Loaded ${save.world.name}.` + (moved ? ' That spot is off the map now, so you start at the arrival path.' : ''));
  });

  // ---------- menu ----------
  function openMenu() {
    if (!playing) return;
    syncMenu();
    closeBuild();
    KA.console.toggle(false);
    $('#menu').hidden = false;
    $('#btnMenu').setAttribute('aria-expanded', 'true');
    paused = true;
    keys.clear(); tapped.clear();
    autosave();
    $('#menuClose').focus();
  }
  function closeMenu() {
    $('#menu').hidden = true;
    $('#btnMenu').setAttribute('aria-expanded', 'false');
    if (playing && $('#title').hidden && !J.isOpen()) paused = false;
  }
  function toggleMenu() {
    if (!playing) return;
    if (J.isOpen() && $('#menu').hidden) { closeJournal(); return; }
    if (BV.isOpen() && $('#menu').hidden) { if (!BV.back()) closeBuild(); needsDraw = true; return; }
    if (state.station && $('#menu').hidden) { closeStation(); return; }
    if (state.bag && $('#menu').hidden) { closeBag(); return; }
    if (state.card && $('#menu').hidden) { if (!cardBack()) closeCard(); return; }
    $('#menu').hidden ? openMenu() : closeMenu();
  }
  $('#btnMenu').addEventListener('click', toggleMenu);
  $('#menuClose').addEventListener('click', closeMenu);
  $('#toTitle').addEventListener('click', showTitle);

  function showClock() {
    const S = C.state, day = S.day(), hour = (S.worldSeconds % C.data.world.day_length_seconds) / C.hours(1) + C.data.world.clock_offset_hours;
    const h = Math.floor(hour) % 24, m = Math.floor((hour % 1) * 60);
    const asleep = C.list.filter(c => c.nap.state === 'sleep').length;
    $('#devClock').textContent = `Day ${day}, ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} · ${plural(C.list.length, 'cat')}, ${asleep} asleep.`;
  }
  function syncMenu() {
    if (!state.world) return;
    $('#menuWorld').textContent = state.world.name;
    $('#menuWorldSub').textContent = `${state.profile}'s world · ${state.world.server ? "from scratch, the test server's cats" : `seed “${state.world.seed}”`}`;
    $('#devTamed').max = Math.max(28, C.list.length);
    $('#devTamed').value = C.list.length;
    $('#devTamedV').textContent = C.list.length;
    $('#devLabels').checked = state.labels;
    $('#devBuild').checked = B.state.anytime;
    document.querySelectorAll('#devDetail button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.detail === state.detail)));
    document.querySelectorAll('#devSpeed button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.speed === state.timeScale)));
    showClock();
  }
  $('#devTamed').addEventListener('input', e => {
    const n = +e.target.value;
    if (state.card && C.list.findIndex(c => c.id === state.card) >= n) closeCard();
    C.setTamed(state.world, n);
    $('#devTamedV').textContent = n;
    state.dirty = true; needsDraw = true;
    showClock();
  });
  $('#devSpeed').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    state.timeScale = +b.dataset.speed;
    syncMenu();
  });
  $('#devDetail').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    state.detail = +b.dataset.detail;
    try { localStorage.setItem('kirisato-ascii:detail', String(state.detail)); } catch (err) { /* fine */ }
    syncMenu(); needsDraw = true;
  });
  $('#devLabels').addEventListener('change', e => { state.labels = e.target.checked; needsDraw = true; });
  $('#devBuild').addEventListener('change', e => { B.state.anytime = e.target.checked; });
  $('#devNap').addEventListener('click', () => { C.napNow(); toast('Every awake cat heads for a nap spot.'); });
  $('#devWake').addEventListener('click', () => { C.wakeAll(); toast('Every napping cat wakes gently.'); });
  $('#devConsole').addEventListener('click', () => { closeMenu(); KA.console.toggle(true); });
  $('#devFill').addEventListener('click', () => { G.fill(10); state.dirty = true; if (state.bag) fillBag(); toast('Added 10 of each item to your bag.'); });
  $('#devRepair').addEventListener('click', () => { ST.repairAll(); state.dirty = true; needsDraw = true; if (state.station) fillStation(); toast('Every station and the shrine are at level 1.'); });
  $('#devBreak').addEventListener('click', () => { ST.breakAll(); state.dirty = true; needsDraw = true; if (state.station) fillStation(); toast('Every station and the shrine are broken again.'); });

  // ---------- the bag ----------
  // What the game's bag view shows (web/inventory.js): each item in your bag,
  // read only, with inventory.json's footer. Transfers happen at the supply-cache
  // station, which comes with the stations (step 6), so its shortcut is greyed out.
  function openBag() {
    if (!playing) return;
    if (state.card) closeCard();
    closeBuild();
    state.bag = true;
    fillBag();
    $('#bag').hidden = false;
    $('#btnBag').setAttribute('aria-expanded', 'true');
    $('#bagClose').focus({ preventScroll: true });
  }
  function closeBag() {
    if (!state.bag) return;
    state.bag = false;
    $('#bag').hidden = true;
    $('#btnBag').setAttribute('aria-expanded', 'false');
    if (document.activeElement && $('#bag').contains(document.activeElement)) document.activeElement.blur();
  }
  function toggleBag() { if (paused) return; state.bag ? closeBag() : openBag(); }
  function fillBag() {
    const I = G.data.inventory;
    $('#bagTitle').textContent = I.bag_label;
    $('#bagWhere').textContent = I.bag_location;
    $('#bagItems').innerHTML = G.ids().map(id =>
      `<div class="bag-row"><strong>${esc(G.label(id))}</strong><span>${esc(I.bag_label)} ${(G.state.bag[id] || 0).toLocaleString('en-US')}</span></div>`).join('');
    $('#bagNote').textContent = I.bag_footer;
    // The supply-cache shortcut opens the station when you stand at it (session.gd inventory_view).
    const near = ST.inRange('station', I.stockpile_facility, state.player.x, state.player.y);
    $('#bagCache').disabled = !near;
    $('#bagCache').title = near ? ST.def(I.stockpile_facility).label : I.storage_shortcut_reason;
    $('#bagCacheNote').textContent = near ? '' : I.storage_shortcut_reason;
  }
  $('#btnBag').addEventListener('click', () => { if (!paused) toggleBag(); });
  $('#bagClose').addEventListener('click', closeBag);
  $('#bagCache').addEventListener('click', () => { closeBag(); openStation('station', G.data.inventory.stockpile_facility); });

  // ---------- a station's panel ----------
  // What the game's station panel shows (web/station.js, from session.gd
  // _station_panel / _shrine_panel): the level, what the next one costs and
  // what's been put in, Contribute 1 or all from your bag or shared storage;
  // Cook at the Fireplace; moving items and collecting the trail cache at the
  // Supply cache; and, at the shrine, which stations are ready and what it unlocks.
  let source = 'bag', stationNote = '', stationShown = '';
  function openStation(kind, id) {
    if (!playing) return;
    closeBuild();
    if (state.card) closeCard();
    if (state.bag) closeBag();
    G.cancel();
    state.station = { kind, id };
    source = 'bag'; stationNote = ''; stationShown = '';
    fillStation();
    $('#station').hidden = false;
    $('#stClose').focus({ preventScroll: true });
    needsDraw = true;
  }
  function closeStation() {
    if (!state.station) return;
    state.station = null;
    $('#station').hidden = true;
    if (document.activeElement && $('#station').contains(document.activeElement)) document.activeElement.blur();
  }
  const btn = (label, act, ok, why) => `<button data-act="${esc(act)}"${ok ? '' : ` disabled title="${esc(why || label)}" aria-description="${esc(why || label)}"`} aria-label="${esc(label)}">${esc(label)}</button>`;
  function fillStation() {
    if (!state.station) return;
    const v = ST.panel(state.station.kind, state.station.id, G.state.bag, G.state.shared, C.list), ui = v.ui;
    let html = '';
    if (v.kind === 'station') {
      const dev = KA.console.stationView(v.id);
      html += `<section class="st-dev"><h3>${esc(dev.title)}</h3>${btn(dev.label, 'dev', dev.available, dev.reason)}${dev.reason ? `<p>${esc(dev.reason)}</p>` : ''}</section>`;
    }
    if (v.stations) html += `<div class="st-list">${v.stations.map(r => `<p class="${r.ready ? 'ready' : ''}">${esc(r.label)} · ${esc(ui.level_label.replace('%d', r.level))}${r.ready ? ' ✓' : ''}</p>`).join('')}</div>`;
    if (v.assigned && v.assigned.length) html += `<p class="st-assigned"><span>${esc(ui.assigned_label)}:</span> ${v.assigned.map(n => `<span class="chip">${esc(n)}</span>`).join(' ')}</p>`;
    if (v.cost.length || v.cook) {
      html += `<div class="row st-source" role="group" aria-label="${esc(ui.source_group)}">` +
        [['bag', ui.source_bag], ['cache', ui.source_cache]].map(([k, l]) => `<button data-act="source:${k}" aria-pressed="${source === k}">${esc(l)}</button>`).join('') + '</div>';
    }
    for (const c of v.cost) {
      const why = c[source + '_reason'];
      html += `<div class="st-cost"><strong>${esc(c.label)}</strong><span class="n">${c.contributed.toLocaleString('en-US')} / ${c.needed.toLocaleString('en-US')}</span>` +
        `<span class="have">${esc(ui.bag_label)} ${c.bag.toLocaleString('en-US')} · ${esc(ui.cache_label)} ${c.cache.toLocaleString('en-US')}</span>` +
        `<span class="acts">${btn(ui.contribute_1, `give:${c.item}:1`, c['can_1_' + source], why)}${btn(ui.contribute_all, `give:${c.item}:all`, c['can_all_' + source], why)}</span></div>`;
    }
    if (!v.cost.length && v.level >= 0) html += `<p class="hint">${esc(ui.complete)}</p>`;
    if (v.cook) html += `<div class="row">${btn(v.cook.label, 'cook', source === 'bag' ? v.cook.can_bag : v.cook.can_cache, source === 'bag' ? v.cook.bag_reason : v.cook.cache_reason)}<span class="hint">${esc(C.data.jobs.jobs.hearthkeeper.task)}</span></div>`;
    if (v.storage) {
      html += `<h3>${esc(ST.data.stations.strings.panel_storage)}</h3>`;
      for (const it of v.storage) {
        html += `<div class="st-store"><strong>${esc(it.label)}</strong><span class="n">${esc(ui.bag_label)} ${it.carried.toLocaleString('en-US')} · ${esc(ui.shared_label)} ${it.stored.toLocaleString('en-US')}</span><span class="acts">` +
          ['deposit', 'withdraw'].map(d => ['1', 'all'].map(q => btn(`${ui[d]} ${ui[q === 'all' ? 'all' : 'one']}`, `move:${d}:${it.id}:${q}`, it[d + '_available'], it[d + '_reason'])).join('')).join('') + '</span></div>';
      }
      html += `<div class="row">${btn(v.collect.label, 'collect', v.collect.available, v.collect.reason)}<span class="hint">${esc(ST.data.stations.strings.panel_collect_reason)}${ST.cacheTotal() ? ` (${ST.cacheTotal()} materials)` : ''}</span></div>`;
    }
    if (v.unlocks && v.unlocks.length) html += `<div class="st-unlocks">${v.unlocks.map(u => `<p>${esc(u)}</p>`).join('')}</div>`;
    const note = stationNote || v.note;
    const key = html + '|' + v.label + v.state_label + note;
    if (key === stationShown) return;
    const focused = document.activeElement && $('#station').contains(document.activeElement) ? document.activeElement.dataset.act : '';
    stationShown = key;
    $('#stTitle').textContent = v.label;
    $('#stState').textContent = v.state_label;
    $('#stNote').textContent = note;
    $('#stNote').hidden = !note;
    $('#stBody').innerHTML = html;
    $('#stHint').textContent = v.close_hint;
    if (focused) { const b = $('#stBody').querySelector(`[data-act="${CSS.escape(focused)}"]`); (b && !b.disabled ? b : $('#stClose')).focus({ preventScroll: true }); }
  }
  $('#stClose').addEventListener('click', closeStation);
  $('#stBody').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || !state.station) return;
    const [act, a, c, d] = b.dataset.act.split(':'), { kind, id } = state.station;
    const bag = G.state.bag, stock = source === 'bag' ? bag : G.state.shared;
    if (act === 'dev') { const res = KA.console.run(KA.console.stationView(id).line); stationNote = ''; toast(res.message); changed(); return; }
    let msg = '';
    const label = ST.panel(kind, id, bag, G.state.shared, C.list).label, from = source === 'bag' ? 'bag' : 'shared storage';
    const before = { bag: { ...bag }, shared: { ...G.state.shared } };
    const diff = (a0, a1, sign) => Object.fromEntries(Object.keys(a1).map(k => [k, (a1[k] - (a0[k] || 0)) * sign]).filter(([, n]) => n > 0));
    if (act === 'source') { source = a; stationNote = ''; }
    else if (act === 'give') {
      const res = ST.contribute(kind, id, a, c, stock);
      if (!res.ok) msg = ST.reasonText(kind, res.reason, res.max_level || 0, res.level || 0);
      else {
        L.emit('station_contribution', { station: label, item: a, amount: res.spent, source: from }, [], '', 1);
        if (res.levelUp) {
          const v = ST.panel(kind, id, bag, G.state.shared, C.list);
          L.emit(kind === 'shrine' ? 'shrine_level_up' : 'station_level_up', kind === 'shrine' ? { shrine: label, level: res.level } : { station: label, level: res.level });
          toast(`${v.label} · ${v.state_label}` + (kind === 'shrine' && v.unlocks.length ? `. ${v.unlocks.join(' ')}` : ''));
          needsDraw = true;
        }
      }
    } else if (act === 'cook') {
      const why = ST.cook(stock, bag);
      msg = why || G.data.inventory.cook_success;
      if (!why) {
        const spent = diff(before[source === 'bag' ? 'bag' : 'shared'], source === 'bag' ? bag : G.state.shared, -1), made = diff(before.bag, bag, 1);
        L.emit('world_facility', { facility: label, change: 'cooked by hand' }, [], '', 1);
        if (Object.keys(spent).length) L.emit('stock_spent', { items: spent, source: 'cook' }, [], '', 1);
        if (Object.keys(made).length) L.emit('stock_added', { items: made, source: 'cook' }, [], '', 1);
      }
    } else if (act === 'move') {
      const why = ST.transfer(a, c, d, bag, G.state.shared);
      msg = why || ST.data.stations.strings[a === 'deposit' ? 'deposit_ok' : 'withdraw_ok'];
      if (!why) L.emit('inventory_transfer', { direction: a === 'deposit' ? 'deposited' : 'withdrew', items: a === 'deposit' ? diff(before.bag, bag, -1) : diff(before.bag, bag, 1) }, [], '', 1);
    } else if (act === 'collect') {
      const why = ST.collect(bag);
      msg = why || G.data.inventory.collect_success;
      if (!why) L.emit('stock_added', { items: diff(before.bag, bag, 1), source: 'trail cache' }, [], '', 1);
    }
    if (msg && msg !== G.data.inventory.cook_success && msg !== G.data.inventory.collect_success && !['source', 'give', 'move'].includes(act)) L.emit('player_command_refused', { command: act, explanation: msg }, [], msg, 1);
    stationNote = msg;
    state.dirty = true;
    fillStation();
  });

  // ---------- the journal and the Action Log ----------
  // The journal (J) covers the world while it's open, so you stand still; the
  // world goes on (the game's menus don't pause it either). The log (L) sits at
  // the side and you can keep walking.
  function openJournal(tab) {
    if (!playing) return;
    closeCard(); closeBag(); closeStation(); closeBuild();
    G.cancel();
    J.open(tab);
    paused = true;
    keys.clear(); tapped.clear();
    $('#btnJournal').setAttribute('aria-expanded', 'true');
  }
  function closeJournal() {
    if (!J.isOpen()) return;
    J.close();
    $('#btnJournal').setAttribute('aria-expanded', 'false');
    if (playing && $('#title').hidden && $('#menu').hidden) paused = false;
  }
  function toggleJournal() { J.isOpen() ? closeJournal() : openJournal(); }
  $('#btnJournal').addEventListener('click', () => { if (playing && $('#menu').hidden) toggleJournal(); });
  $('#btnLog').addEventListener('click', () => { if (playing) KA.logView.toggle(); });
  J.init({
    player: () => state.player,
    toast,
    close: closeJournal,
    card: id => { closeJournal(); openCard(id); },
    restoreMasks: () => W.makeMasks(view.cw, view.ch, `600 ${view.fs}px ${mono}`),
  });
  KA.logView.init();
  $('#btnBuild').addEventListener('click', e => { if (!paused) toggleBuild(); e.currentTarget.blur(); });
  BV.init({
    you: () => [state.player.x, state.player.y],
    here: () => currentMap().id === B.MAP,
    ground: groundUnder,
    // The piece drawn under a click, the front one first.
    pieceAt: (x, y) => { const hit = pieceHits.findLast(p => x >= p.x0 - 3 && x <= p.x1 + 3 && y >= p.y0 - 3 && y <= p.y1 + 3); return hit ? hit.id : 0; },
    // Map cells and things under a click, and the screen place of a map cell.
    cell: (x, y) => cellUnder(x, y).map(Math.floor),
    cellExact: (x, y) => cellUnder(x, y),
    cellAt: (c, r) => [(c - cam.c) * view.cw * view.k, (r - cam.r) * view.ch * view.k],
    thingAt: (x, y) => {
      const c = cellUnder(x, y), cp = W.resolve(C.data.cats.cache_point), [sx, sy] = cp ? KA.iso.toScreen(...cp) : [-1e6, 0], q = W.cellOf(B.MAP, sx, sy);
      return Math.abs(c[0] - q[0]) < 5 && c[1] > q[1] - 4 && c[1] < q[1] + 2 ? 'trail-cache' : KA.things.at(...c.map(Math.floor));
    },
    remap: () => { laid = null; needsDraw = true; },
    changed: () => { state.dirty = true; needsDraw = true; },
    resized: () => { cardCover = Math.max(0, window.innerHeight - $('#buildBar').getBoundingClientRect().top); needsDraw = true; },
    close: closeBuild,
    toast,
  });

  // World zoom, as the game's HUD does it: − and + step 15%, from 70% to 175%,
  // and the mouse wheel over the world zooms too.
  function setZoom(z) {
    z = Math.round(Math.min(ZOOM.max, Math.max(ZOOM.min, z)) * 100) / 100;
    state.zoom = z;
    $('#zoomReadout').textContent = Math.round(z * 100) + '%';
    $('#zoomOut').disabled = z <= ZOOM.min;
    $('#zoomIn').disabled = z >= ZOOM.max;
    try { localStorage.setItem('kirisato-ascii:zoom2', String(z)); } catch (e) { /* fine */ }
    resize();
  }
  $('#zoomOut').addEventListener('click', () => setZoom(state.zoom - ZOOM.step));
  $('#zoomIn').addEventListener('click', () => setZoom(state.zoom + ZOOM.step));
  let wheel = 0;
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (paused) return;
    wheel += e.deltaY;
    if (Math.abs(wheel) < 60) return; // a trackpad sends many small steps
    setZoom(state.zoom + (wheel < 0 ? ZOOM.step : -ZOOM.step));
    wheel = 0;
  }, { passive: false });

  // ---------- small things ----------
  let toastTimer = null;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }

  let hintTimer = null;
  function keyHint() {
    $('#keys').style.opacity = '1';
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { $('#keys').style.opacity = '0'; }, 9000);
  }
  function hideKeyHintSoon() {
    if (hintTimer == null) return;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { $('#keys').style.opacity = '0'; }, 2500);
  }

  // ---------- start ----------
  let savedZoom = ZOOM.start;
  try { savedZoom = +localStorage.getItem('kirisato-ascii:zoom2') || ZOOM.start; } catch (e) { /* fine */ }
  try { const d = +localStorage.getItem('kirisato-ascii:detail'); if (d >= 0 && d <= 3) state.detail = Math.round(d); } catch (e) { /* fine */ }
  addEventListener('resize', queueResize);
  addEventListener('orientationchange', queueResize);
  if (window.visualViewport) {
    const zoomed = () => document.documentElement.classList.toggle('zoomed', visualViewport.scale > 1.02);
    visualViewport.addEventListener('resize', () => { zoomed(); queueResize(); });
    zoomed();
  }
  setZoom(Number.isFinite(savedZoom) ? savedZoom : ZOOM.start);
  // What the nightly check found (tools/check-game.mjs writes data/sync.json).
  async function showSync() {
    try {
      const res = await fetch('data/sync.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const s = await res.json(), behind = s.state === 'behind', ahead = s.state === 'ahead';
      const short = behind ? `Rules behind: ${s.behind.join(', ')}` : ahead ? 'Ahead of the test server' : 'Matches the test server';
      $('#tVer').textContent = `Kirisato ASCII · ${W.glyphs.source.version} · ${behind ? '' : '✓ '}${short}`;
      $('#tVer').classList.toggle('behind', behind);
      $('#syncNote').textContent = behind
        ? `${short}. The test server has moved on to ${s.server.version} ${s.server.milestone} (since ${s.since}); this game still plays by the rules from before.`
        : ahead ? `${short}: this game already has ${s.ahead.join(', ')}. The test server runs ${s.server.version} ${s.server.milestone}, without them yet.`
        : `${short}: ${s.server.version} ${s.server.milestone}.`;
      $('#syncNote').classList.toggle('behind', behind);
    } catch (e) { /* the label is only a note */ }
  }

  KA.save.migrate();
  let lastProfile = null;
  try { lastProfile = localStorage.getItem('kirisato-ascii:lastProfile'); } catch (e) { /* fine */ }
  setProfile(KA.save.PROFILES.includes(lastProfile) ? lastProfile : 'Yasu');
  showScreen('#title');
  $('#btnContinue').disabled = $('#btnNew').disabled = $('#btnLoad').disabled = true;
  Promise.all([W.load().then(g => KA.things.load().then(() => g)), C.load(), W.loadTitle(), G.load(), ST.load(), L.load(), J.load()]).then(([g, , title]) => {
    KA.portrait.load();
    loaded = true;
    titleCells = title;
    resize();
    $('#btnNew').disabled = $('#btnLoad').disabled = false;
    showTitleStatus();
    drawTitle();
    ($('#btnContinue').disabled ? $('#btnNew') : $('#btnContinue')).focus();
    const s = g.source;
    $('#mapVersion').textContent = `${s.version} build (${s.commit.slice(0, 7)})`;
    $('#tVer').textContent = `Kirisato ASCII · ${s.version}`;
    showSync();
    $('#btnLog').hidden = !L.enabled();
  }).catch(err => {
    $('#tStatus').textContent = "The game couldn't load. Check your connection and reload the page.";
    console.error(err);
  });
  addEventListener('resize', () => { clearTimeout(titleTimer); titleTimer = setTimeout(drawTitle, 200); });
  let titleTimer = null;
  requestAnimationFrame(frame);

  // A small window for testing in the browser console.
  KA.debug = { tameHere, still: () => still, state, cam, view, step, keys, hits: () => hits, draw: () => { needsDraw = true; }, redraw: () => { resize(); updateCamera(...playerCell()); draw(performance.now()); }, showTitle, play, openCard, fillCard, autosave, hollowPicture, useLayout };
})();
