// Kirisato ASCII, step 2: the map, matched to the :8444 test server (0.17.0 MapEA).
// Walking the game's painted maps, turned into glyphs, with the game's own
// speeds, collision and exits; phone and keyboard controls; a Yasu/Crim pick,
// autosave and save/load as a file.
(() => {
  const $ = s => document.querySelector(s);
  const R = KA.rules;
  const W = KA.world;

  // ---------- state ----------
  const state = {
    profile: null,
    player: { x: 0, y: 0, vx: 0, vy: 0 },
    jog: false,
    playSeconds: 0,
    zoom: 1,
    dirty: false,
    lastSaved: null,
  };
  let paused = true; // true while the pick screen or the menu is open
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
  function updateCamera(pc, pr) {
    const row = currentMap(), cells = row.cells, [gw, gh] = W.glyphs.cell;
    const before = cam.c + ',' + cam.r + ',' + cam.map;
    if (!cam.ready || cam.map !== row.id) {
      cam.c = pc - Math.floor(view.cols / 2);
      cam.r = pr - Math.floor(view.rows / 2);
      cam.map = row.id;
      cam.ready = true;
    } else {
      const mx = Math.floor(view.cols * 0.3), my = Math.floor(view.rows * 0.3);
      const lc = pc - cam.c, lr = pr - cam.r;
      if (lc < mx) cam.c = pc - mx;
      if (lc > view.cols - 1 - mx) cam.c = pc - (view.cols - 1 - mx);
      if (lr < my) cam.r = pr - my;
      if (lr > view.rows - 1 - my) cam.r = pr - (view.rows - 1 - my);
    }
    const clamp = (v, size, span, m) => size + 2 * m <= span ? Math.floor((size - span) / 2) : Math.max(-m, Math.min(size - span + m, v));
    cam.c = clamp(cam.c, cells.cols, view.cols, Math.round(80 / gw));
    cam.r = clamp(cam.r, cells.rows, view.rows, Math.round(80 / gh));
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
    if (laid && laid.map === row.id && laid.cw === view.cw && anim.length === cols * rows) {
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
        laid = { map: row.id, c: cam.c, r: cam.r, cw: view.cw };
        return;
      }
    }
    paintCells(0, cols, 0, rows);
    anim = new Uint8Array(cols * rows);
    laid = { map: row.id, c: cam.c, r: cam.r, cw: view.cw };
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

    // The player: a traveler 7 characters wide and 8 tall, drawn with characters
    // twice the map's size so it stands as tall as the game's own traveler.
    // Feet on the cell you stand in, a name tag above, like the clip. Behind a
    // tree or a lantern it shows through faintly, as the game hides you behind them.
    const [pc, pr] = playerCell();
    const [, sy] = KA.iso.toScreen(state.player.x, state.player.y);
    const hidden = W.inFront(row, pc, pr, sy);
    const traveler = TRAVELERS[state.profile] || TRAVELERS.Yasu;
    const fig = figure(traveler), wide = fig[0].length, tall = fig.length;
    const fw = cw * 2, fh = ch * 2;
    const left = (pc - cam.c + 0.5) * cw - (wide / 2) * fw, top = (pr - cam.r + 1) * ch - tall * fh;
    ctx.font = `800 ${view.fs * 2}px ${mono}`;
    ctx.globalAlpha = hidden ? 0.4 : 1;
    for (let j = 0; j < tall; j++) {
      // Back the whole row of the figure, gaps included, so the map doesn't show through it.
      const a = fig[j].search(/\S/), b = fig[j].length - 1 - [...fig[j]].reverse().join('').search(/\S/);
      if (a < 0) continue;
      ctx.fillStyle = 'rgba(10,9,8,0.74)';
      ctx.fillRect(left + a * fw, top + j * fh, (b - a + 1) * fw, fh);
      ctx.fillStyle = traveler.colours[traveler.paint[j]];
      for (let i = a; i <= b; i++) if (fig[j][i] !== ' ') ctx.fillText(fig[j][i], left + (i + 0.5) * fw, top + (j + 0.5) * fh);
    }
    ctx.globalAlpha = 1;
    // The name tag keeps one size at every zoom.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const tx = (left + (wide / 2) * fw) * view.k, ty = top * view.k - 9 * view.dpr;
    ctx.font = `600 ${Math.round(12 * view.dpr)}px system-ui, sans-serif`;
    ctx.lineWidth = 3 * view.dpr;
    ctx.strokeStyle = 'rgba(8,10,8,0.85)';
    ctx.strokeText(state.profile || '', tx, ty);
    ctx.fillStyle = '#f4ecdc';
    ctx.fillText(state.profile || '', tx, ty);
    ctx.font = `600 ${view.fs}px ${mono}`;
  }

  // The travelers, 7 characters wide and 8 tall at 8×16 game pixels a character:
  // the size of the game's traveler sprite (avatar.gd, 2.2 times a cat's height).
  // Yasu wears a straw kasa, Crim a kimono with her hair up (D-040: Yasu male,
  // Crim female). stand is the whole figure; each walking step replaces the rows
  // from `from` down. paint gives each row a colour from colours.
  const TRAVELERS = {
    Yasu: {
      colours: ['#e8c27a', '#ffd9a8', '#8fc4ff', '#5d86c9'],
      paint: [0, 0, 1, 2, 2, 2, 3, 3],
      stand: ['  ___  ', ' /___\\ ', '  (o)  ', ' /|=|\\ ', '/ |=| \\', '  |=|  ', '  | |  ', ' _| |_ '],
      from: 3,
      walk: [
        [' -|=|\\ ', '  |=| \\', '  |=|  ', '  / |  ', ' /  |_ '],
        [' /|=|\\ ', '/ |=| \\', '  |=|  ', '  | |  ', ' _| |_ '],
        [' /|=|- ', '/ |=|  ', '  |=|  ', '  | \\  ', ' _|  \\ '],
        [' /|=|\\ ', '/ |=| \\', '  |=|  ', '  | |  ', ' _| |_ '],
      ],
    },
    Crim: {
      colours: ['#b07a52', '#ffd9a8', '#ff9e8a', '#c9645a'],
      paint: [0, 1, 2, 2, 2, 2, 3, 3],
      stand: ['   @   ', '  (o)  ', ' ./|\\. ', '/ |*| \\', '  |*|  ', ' /|*|\\ ', '/_____\\', '  " "  '],
      from: 2,
      walk: [
        [' -/|\\. ', '  |*| \\', '  |*|  ', ' /|*|\\ ', '/_____\\', ' "   " '],
        [' ./|\\. ', '/ |*| \\', '  |*|  ', ' /|*|\\ ', '/_____\\', '  " "  '],
        [' ./|\\- ', '/ |*|  ', '  |*|  ', ' /|*|\\ ', '/_____\\', ' "   " '],
        [' ./|\\. ', '/ |*| \\', '  |*|  ', ' /|*|\\ ', '/_____\\', '  " "  '],
      ],
    },
  };
  let stride = 0; // game units walked; a step every 20
  let facingLeft = false;
  const figureKey = () => (Math.hypot(state.player.vx, state.player.vy) > 5 ? Math.floor(stride / 20) % 4 : -1);
  const MIRROR = { '/': '\\', '\\': '/', '(': ')', ')': '(' };
  const mirror = row => [...row].reverse().map(c => MIRROR[c] || c).join('');
  function figure(t) {
    const k = figureKey();
    if (Math.abs(state.player.vx - state.player.vy) > 5) facingLeft = state.player.vx - state.player.vy < 0; // screen x
    const rows = k < 0 ? t.stand : [...t.stand.slice(0, t.from), ...t.walk[k]];
    return facingLeft ? rows.map(mirror) : rows;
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
  let jogToggle = false; // the phone's Jog button

  addEventListener('keydown', e => {
    if (e.code === 'Escape') { e.preventDefault(); toggleMenu(); return; }
    if (!$('#pick').hidden) {
      if (e.key === '1') choose('Yasu');
      if (e.key === '2') choose('Crim');
      return;
    }
    if (paused) return;
    if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); tapped.add(KEYMAP[e.code]); e.preventDefault(); }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.add('jog');
    // preventDefault keeps Firefox's quick find from opening on E.
    if (e.code === 'KeyE') { e.preventDefault(); if (!e.repeat) use(); }
    hideKeyHintSoon();
  });
  addEventListener('keyup', e => {
    if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.delete('jog');
  });
  addEventListener('blur', () => { keys.clear(); tapped.clear(); });

  // Floating thumb stick: put your thumb down anywhere in the lower left.
  const zone = $('#joyzone'), joy = $('#joy'), knob = $('#knob'), RADIUS = 56;
  let jid = null, ox = 0, oy = 0, jx = 0, jy = 0;
  zone.addEventListener('pointerdown', e => {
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
  const endStick = e => { if (e.pointerId !== jid) return; jid = null; jx = jy = 0; joy.hidden = true; };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  $('#btnE').addEventListener('pointerdown', e => { e.preventDefault(); if (!paused) use(); });
  $('#btnJog').addEventListener('pointerdown', e => {
    e.preventDefault();
    jogToggle = !jogToggle;
    e.currentTarget.setAttribute('aria-pressed', String(jogToggle));
  });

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

  function use() {
    toast('Nothing to use here yet. Cats and pick-ups come in later steps.');
  }

  // ---------- simulation ----------
  // The same movement as the game's host: input turned onto the ground,
  // velocity eased toward it by 1100 per second, then the map's collision.
  function step(dt) {
    const [ix, iy] = inputVector();
    const [px, py] = KA.iso.toPlane(ix, iy);
    const jog = keys.has('jog') || jogToggle;
    const speed = jog ? R.jogSpeed : R.walkSpeed;
    const p = state.player;
    [p.vx, p.vy] = KA.moveToward(p.vx, p.vy, px * speed, py * speed, R.accel * dt);
    if (p.vx || p.vy) {
      const [nx, ny] = W.move(p.x, p.y, p.vx * dt, p.vy * dt);
      if (nx !== p.x || ny !== p.y) state.dirty = true;
      stride += Math.hypot(nx - p.x, ny - p.y);
      p.x = nx; p.y = ny;
      takeExit();
    }
    state.playSeconds += dt;
    tapped.clear();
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
  let last = performance.now(), behind = 0;
  function frame(now) {
    behind = Math.min(0.25, behind + (now - last) / 1000);
    last = now;
    while (behind >= STEP) {
      if (!paused && state.profile && loaded) step(STEP);
      behind -= STEP;
    }
    if (loaded && state.profile) {
      const [pc, pr] = playerCell();
      const key = pc + ',' + pr + ',' + figureKey() + ',' + facingLeft;
      if (updateCamera(pc, pr - 8) || key !== lastCell) needsDraw = true;
      lastCell = key;
      // (The camera follows the middle of the traveler, 8 rows above the feet.)
      // Water and wind move about 20 times a second.
      if (!reducedMotion.matches && now - lastAnim > 50) needsDraw = true;
      if (needsDraw) { draw(now); needsDraw = false; lastAnim = now; showPlace(); }
    }
    requestAnimationFrame(frame);
  }

  // ---------- saves ----------
  function autosave() {
    if (!state.profile || !state.dirty) return;
    if (KA.save.store(state)) {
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

  // A saved spot you can't stand on (an older save, or a map that changed)
  // moves you to the arrival path instead. Returns true when it did.
  function applySave(save) {
    state.player.x = save.player.x;
    state.player.y = save.player.y;
    state.player.vx = state.player.vy = 0;
    state.playSeconds = save.playSeconds || 0;
    cam.ready = false;
    needsDraw = true;
    if (W.canStand(state.player.x, state.player.y)) return false;
    toArrival();
    state.dirty = true;
    return true;
  }

  function startFresh() {
    toArrival();
    state.playSeconds = 0;
    state.dirty = true;
    cam.ready = false;
    needsDraw = true;
  }

  $('#saveFile').addEventListener('click', () => {
    KA.save.download(state);
    toast('Saved to a file. Check your downloads.');
  });
  $('#loadFile').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const result = await KA.save.fromFile(file);
    if (!result.ok) { toast(result.why); return; }
    const save = result.save;
    if (save.profile !== state.profile) { autosave(); setProfile(save.profile); }
    const moved = applySave(save);
    state.dirty = true;
    autosave();
    const when = new Date(save.savedAt);
    toast(`Loaded ${save.profile}'s save${isNaN(when) ? '' : ' from ' + when.toLocaleDateString()}.` +
      (moved ? ' That spot is off the map now, so you start at the arrival path.' : ''));
    closeMenu();
  });

  // ---------- who's playing ----------
  function describeSlot(profile) {
    const save = KA.save.read(profile);
    if (!save) return 'New game';
    if (save.broken) return "Save couldn't be read";
    const mins = Math.floor((save.playSeconds || 0) / 60);
    return mins < 1 ? 'Continue' : `Continue · ${mins} min played`;
  }

  function showPick() {
    autosave();
    for (const p of KA.save.PROFILES) $('#pick' + p).textContent = describeSlot(p);
    $('#pick').hidden = false;
    paused = true;
    keys.clear(); tapped.clear();
    $('#pick button[data-profile]').focus();
  }

  function setProfile(profile) {
    state.profile = profile;
    $('#who').textContent = profile;
    $('#menuWho').textContent = profile;
    try { localStorage.setItem('kirisato-ascii:lastProfile', profile); } catch (e) { /* fine */ }
  }

  async function choose(profile) {
    if (!loaded) {
      $('#pickNote').textContent = 'Loading the map…';
      try { await W.load(); } catch (err) { return; }
    }
    setProfile(profile);
    const save = KA.save.read(profile);
    if (save && !save.broken) {
      const moved = applySave(save);
      toast(moved ? `Welcome back, ${profile}. The map has changed, so you start at the arrival path.` : `Welcome back, ${profile}.`);
    } else {
      startFresh();
      if (save && save.broken) toast("Your last save couldn't be read, so this is a fresh start. The old one is kept in this browser.");
    }
    state.lastSaved = null;
    showLastSaved();
    $('#pick').hidden = true;
    paused = false;
    keyHint();
  }
  document.querySelectorAll('#pick [data-profile]').forEach(b => b.addEventListener('click', () => choose(b.dataset.profile)));

  // ---------- menu ----------
  function openMenu() {
    if (!$('#pick').hidden) return;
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
    if ($('#pick').hidden) paused = false;
  }
  function toggleMenu() { $('#menu').hidden ? openMenu() : closeMenu(); }
  $('#btnMenu').addEventListener('click', toggleMenu);
  $('#menuClose').addEventListener('click', closeMenu);
  $('#switchWho').addEventListener('click', () => { closeMenu(); showPick(); });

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
  $('#previewVersion').textContent = `${R.source.version} (protocol ${R.source.protocol})`;
  let savedZoom = ZOOM.start;
  try { savedZoom = +localStorage.getItem('kirisato-ascii:zoom2') || ZOOM.start; } catch (e) { /* fine */ }
  addEventListener('resize', queueResize);
  addEventListener('orientationchange', queueResize);
  if (window.visualViewport) visualViewport.addEventListener('resize', queueResize);
  setZoom(Number.isFinite(savedZoom) ? savedZoom : ZOOM.start);
  showPick();
  try {
    const lastProfile = localStorage.getItem('kirisato-ascii:lastProfile');
    const b = lastProfile && document.querySelector(`#pick [data-profile="${lastProfile}"]`);
    if (b) b.focus();
  } catch (e) { /* fine */ }
  W.load().then(g => {
    loaded = true;
    resize();
    $('#pickNote').textContent = '';
    const s = g.source;
    $('#mapVersion').textContent = `${s.version} MapEA, maps from ${s.commit.slice(0, 7)}`;
  }).catch(err => {
    $('#pickNote').textContent = "The map couldn't load. Check your connection and reload the page.";
    console.error(err);
  });
  requestAnimationFrame(frame);

  // A small window for testing in the browser console.
  KA.debug = { state, cam, view, step, keys, draw: () => { needsDraw = true; }, redraw: () => { resize(); updateCamera(...playerCell()); draw(performance.now()); } };
})();
