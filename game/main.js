// Kirisato ASCII, step 2: the map.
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
  // 8×16 game pixels; on screen it is cw×ch device pixels, always 1:2, so the
  // map keeps the painting's proportions.
  const canvas = $('#view');
  const ctx = canvas.getContext('2d', { alpha: false });
  const layer = document.createElement('canvas'); // the still map, redrawn only when the camera moves
  const lctx = layer.getContext('2d', { alpha: false });
  const view = { dpr: 1, cw: 8, ch: 16, cols: 0, rows: 0, fs: 13 };
  const cam = { c: 0, r: 0, map: '', ready: false };
  let laid = null;      // what the layer holds: { map, c, r, cw }
  let moving = [];      // animated cells in view: col, row, kind (0 water, 1 leaf), flattened
  let needsDraw = true;
  let lastCell = '';
  let lastAnim = 0;

  // Character width at Normal zoom, in CSS pixels. On a computer, Normal shows
  // the map at the game's own scale (8 CSS px for 8 game px).
  const baseCell = () => (window.innerWidth < 600 ? 6 : 8);
  const mono = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';

  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * view.dpr);
    canvas.height = Math.round(window.innerHeight * view.dpr);
    view.cw = Math.max(3, Math.round(baseCell() * state.zoom * view.dpr));
    view.ch = view.cw * 2;
    view.fs = Math.round(view.cw / 0.6);
    view.cols = Math.ceil(canvas.width / view.cw);
    view.rows = Math.ceil(canvas.height / view.ch);
    layer.width = view.cols * view.cw;
    layer.height = view.rows * view.ch;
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
  // Like the game's camera, it stops at the map's edge.
  function updateCamera(pc, pr) {
    const row = currentMap(), cells = row.cells;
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
    const clamp = (v, size, span) => size <= span ? Math.floor((size - span) / 2) : Math.max(0, Math.min(size - span, v));
    cam.c = clamp(cam.c, cells.cols, view.cols);
    cam.r = clamp(cam.r, cells.rows, view.rows);
    return before !== cam.c + ',' + cam.r + ',' + cam.map;
  }

  // Paints view cells [c0, c1) × [r0, r1) onto the layer.
  function paintCells(c0, c1, r0, r1) {
    const row = currentMap(), cw = view.cw, ch = view.ch;
    lctx.fillStyle = '#0b100e';
    lctx.fillRect(c0 * cw, r0 * ch, (c1 - c0) * cw, (r1 - r0) * ch);
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) W.drawCell(lctx, row, cam.c + c, cam.r + r, c * cw, r * ch, cw, ch);
    }
  }

  // Brings the layer up to date with the camera. When the camera moved a little,
  // the old picture slides over and only the new edge is painted.
  function paintLayer() {
    const row = currentMap();
    if (laid && laid.map === row.id && laid.cw === view.cw) {
      const dc = cam.c - laid.c, dr = cam.r - laid.r;
      if (!dc && !dr) return false;
      if (Math.abs(dc) < view.cols / 2 && Math.abs(dr) < view.rows / 2) {
        lctx.drawImage(layer, -dc * view.cw, -dr * view.ch);
        if (dc > 0) paintCells(view.cols - dc, view.cols, 0, view.rows);
        if (dc < 0) paintCells(0, -dc, 0, view.rows);
        if (dr > 0) paintCells(0, view.cols, view.rows - dr, view.rows);
        if (dr < 0) paintCells(0, view.cols, 0, -dr);
      } else paintCells(0, view.cols, 0, view.rows);
    } else paintCells(0, view.cols, 0, view.rows);
    laid = { map: row.id, c: cam.c, r: cam.r, cw: view.cw };
    // The cells that move: water ripples, and leaves and grass the gust passes over.
    moving = [];
    for (let r = 0; r < view.rows; r++) {
      for (let c = 0; c < view.cols; c++) {
        const m = W.motionOf(row, cam.c + c, cam.r + r);
        if (m) moving.push(c, r, m === 'water' ? 0 : 1);
      }
    }
    return true;
  }

  function draw(t) {
    const row = currentMap(), cw = view.cw, ch = view.ch;
    paintLayer();
    ctx.drawImage(layer, 0, 0);

    if (!reducedMotion.matches) {
      // Water: ripples drift along, with a glint on the crest. Leaves and grass:
      // a slow gust rolls across, leaning and lighting what it passes.
      const s = t / 1000;
      for (let i = 0; i < moving.length; i += 3) {
        const c = moving[i], r = moving[i + 1], mc = cam.c + c, mr = cam.r + r;
        if (moving[i + 2] === 0) {
          W.drawCell(ctx, row, mc, mr, c * cw, r * ch, cw, ch, 0,
            Math.sin(mc * 0.55 + mr * 0.8 - s * 2.6) * 0.8 + Math.sin(mc * 0.17 - mr * 0.3 - s * 1.1) * 0.35);
        } else {
          const g = Math.sin(mc * 0.07 + mr * 0.05 - s * 1.7) * Math.sin(mc * 0.019 - mr * 0.011 - s * 0.45);
          if (g > 0.5) W.drawCell(ctx, row, mc, mr, c * cw, r * ch, cw, ch, (g - 0.5) * 2);
        }
      }
    }

    // The player: a little figure three characters wide, feet on the cell you
    // stand in, with a name tag floating above, like the clip. Behind a tree or
    // a lantern it shows through faintly, as the game hides you behind them.
    const [pc, pr] = playerCell();
    const [, sy] = KA.iso.toScreen(state.player.x, state.player.y);
    const hidden = W.inFront(row, pc, pr, sy);
    const traveler = TRAVELERS[state.profile] || TRAVELERS.Yasu;
    const fig = figure(traveler), half = Math.floor(fig[0].length / 2);
    ctx.font = `800 ${view.fs}px ${mono}`;
    ctx.globalAlpha = hidden ? 0.4 : 1;
    for (let j = 0; j < fig.length; j++) {
      // Back the whole row of the figure, gaps included, so the map doesn't show through it.
      const a = fig[j].search(/\S/), b = fig[j].length - 1 - [...fig[j]].reverse().join('').search(/\S/);
      if (a < 0) continue;
      for (let i = a; i <= b; i++) {
        const g = fig[j][i];
        if (g === ' ') {
          ctx.fillStyle = 'rgba(10,9,8,0.74)';
          ctx.fillRect((pc - half + i - cam.c) * cw, (pr - fig.length + 1 + j - cam.r) * ch, cw, ch);
          continue;
        }
        const x = (pc - half + i - cam.c) * cw, y = (pr - fig.length + 1 + j - cam.r) * ch;
        ctx.fillStyle = 'rgba(10,9,8,0.74)';
        ctx.fillRect(x, y, cw, ch);
        ctx.fillStyle = traveler.colours[traveler.paint[j]];
        ctx.fillText(g, x + cw / 2, y + ch / 2);
      }
    }
    ctx.globalAlpha = 1;
    const tx = (pc - cam.c) * cw + cw / 2, ty = (pr - fig.length + 1 - cam.r) * ch - ch * 0.55;
    ctx.font = `600 ${Math.round(Math.max(11 * view.dpr, view.fs * 0.85))}px system-ui, sans-serif`;
    ctx.lineWidth = 3 * view.dpr;
    ctx.strokeStyle = 'rgba(8,10,8,0.85)';
    ctx.strokeText(state.profile || '', tx, ty);
    ctx.fillStyle = '#f4ecdc';
    ctx.fillText(state.profile || '', tx, ty);
    ctx.font = `600 ${view.fs}px ${mono}`;
  }

  // The travelers, 7 characters wide and 8 tall: about the game's own traveler
  // sprite at this scale (avatar.gd, 2.2 times a cat's height). Yasu wears a
  // straw kasa, Crim a kimono with her hair up (D-040: Yasu male, Crim female).
  // stand is the whole figure; each walking step replaces the rows from `from` down.
  // paint gives each row a colour from colours.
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
      if (updateCamera(pc, pr - 3) || key !== lastCell) needsDraw = true;
      lastCell = key;
      // (The camera follows the middle of the traveler, 3 rows above the feet.)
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

  function setZoom(z) {
    state.zoom = z;
    document.querySelectorAll('[data-zoom]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.zoom === z)));
    try { localStorage.setItem('kirisato-ascii:zoom', String(z)); } catch (e) { /* fine */ }
    resize();
  }
  document.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => setZoom(+b.dataset.zoom)));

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
  let savedZoom = 1;
  try { savedZoom = +localStorage.getItem('kirisato-ascii:zoom') || 1; } catch (e) { /* fine */ }
  addEventListener('resize', resize);
  setZoom([0.75, 1, 1.5].includes(savedZoom) ? savedZoom : 1);
  showPick();
  try {
    const lastProfile = localStorage.getItem('kirisato-ascii:lastProfile');
    const b = lastProfile && document.querySelector(`#pick [data-profile="${lastProfile}"]`);
    if (b) b.focus();
  } catch (e) { /* fine */ }
  W.load().then(g => {
    loaded = true;
    $('#pickNote').textContent = '';
    const s = g.source;
    $('#mapVersion').textContent = `${s.version} work in progress (${s.commit.slice(0, 7)})`;
  }).catch(err => {
    $('#pickNote').textContent = "The map couldn't load. Check your connection and reload the page.";
    console.error(err);
  });
  requestAnimationFrame(frame);

  // A small window for testing in the browser console.
  KA.debug = { state, cam, view, step, keys, draw: () => { needsDraw = true; } };
})();
