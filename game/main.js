// Kirisato ASCII, step 1: the shell.
// Walking on a blank grid with the game's own speeds, phone and keyboard controls,
// a Yasu/Crim pick, autosave and save/load as a file.
(() => {
  const $ = s => document.querySelector(s);
  const R = KA.rules;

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

  // ---------- drawing ----------
  const canvas = $('#view');
  const ctx = canvas.getContext('2d');
  const view = { w: 0, h: 0, dpr: 1, fs: 15, cw: 9, ch: 18, cols: 0, rows: 0 };
  const cam = { c: 0, r: 0, ready: false };
  let needsDraw = true;
  let lastCell = '';

  // Game pixels covered by one character column at Normal zoom.
  const GAME_PX_PER_COL = 12;

  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth;
    view.h = window.innerHeight;
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    view.fs = view.w < 600 ? 14 : 16;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.font = font();
    view.cw = ctx.measureText('M').width;
    view.ch = Math.round(view.fs * 1.2);
    view.cols = Math.ceil(view.w / view.cw);
    view.rows = Math.ceil(view.h / view.ch);
    cam.ready = false;
    needsDraw = true;
  }
  const font = (weight = 400) => `${weight} ${view.fs}px ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace`;

  // Where the player stands, in whole character cells.
  function playerCell() {
    const [sx, sy] = KA.iso.toScreen(state.player.x, state.player.y);
    const gx = GAME_PX_PER_COL / state.zoom;
    const gy = gx * (view.ch / view.cw);
    return [Math.floor(sx / gx), Math.floor(sy / gy)];
  }

  // Glyph Tank camera: hold still while the player is near the middle, and move
  // a whole character at a time only when the player heads for the edge.
  function updateCamera(pc, pr) {
    if (!cam.ready) {
      cam.c = pc - Math.floor(view.cols / 2);
      cam.r = pr - Math.floor(view.rows / 2);
      cam.ready = true;
      return true;
    }
    const mx = Math.floor(view.cols * 0.3), my = Math.floor(view.rows * 0.3);
    let moved = false;
    const lc = pc - cam.c, lr = pr - cam.r;
    if (lc < mx) { cam.c = pc - mx; moved = true; }
    if (lc > view.cols - 1 - mx) { cam.c = pc - (view.cols - 1 - mx); moved = true; }
    if (lr < my) { cam.r = pr - my; moved = true; }
    if (lr > view.rows - 1 - my) { cam.r = pr - (view.rows - 1 - my); moved = true; }
    return moved;
  }

  // Repeatable noise, so the same ground cell always shows the same mark.
  function hash(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function draw() {
    ctx.fillStyle = '#0b100e';
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.font = font();
    ctx.textBaseline = 'top';

    // The blank grid: sparse marks fixed to the ground, so walking shows.
    for (let r = 0; r < view.rows; r++) {
      const wr = cam.r + r;
      for (let c = 0; c < view.cols; c++) {
        const wc = cam.c + c;
        const h = hash(wc, wr);
        let ch = null;
        if (h < 0.045) ch = '.';
        else if (h < 0.06) ch = ',';
        else if (h < 0.066) ch = "'";
        else if ((wc % 12 === 0) && (wr % 6 === 0)) ch = '+';
        if (!ch) continue;
        ctx.fillStyle = ch === '+' ? '#2c4434' : (h < 0.02 ? '#4f8559' : '#36593f');
        ctx.fillText(ch, c * view.cw, r * view.ch);
      }
    }

    // The player, with a name tag floating above, like the clip.
    const [pc, pr] = playerCell();
    const x = (pc - cam.c) * view.cw, y = (pr - cam.r) * view.ch;
    ctx.font = font(700);
    ctx.fillStyle = '#ffd56a';
    ctx.fillText('@', x, y);
    ctx.font = `600 ${Math.round(view.fs * 0.75)}px ${'system-ui, sans-serif'}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4ecdc';
    ctx.fillText(state.profile || '', x + view.cw / 2, y - view.ch * 0.9);
    ctx.textAlign = 'left';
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
    if (e.code === 'KeyE' && !e.repeat) use();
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
  // velocity eased toward it by 1100 per second.
  function step(dt) {
    const [ix, iy] = inputVector();
    const [px, py] = KA.iso.toPlane(ix, iy);
    const jog = keys.has('jog') || jogToggle;
    const speed = jog ? R.jogSpeed : R.walkSpeed;
    const p = state.player;
    [p.vx, p.vy] = KA.moveToward(p.vx, p.vy, px * speed, py * speed, R.accel * dt);
    if (p.vx || p.vy) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      state.dirty = true;
    }
    state.playSeconds += dt;
    tapped.clear();
  }

  // Fixed 60 steps a second, so speed stays right on slow or busy screens.
  const STEP = 1 / 60;
  let last = performance.now(), behind = 0;
  function frame(now) {
    behind = Math.min(0.25, behind + (now - last) / 1000);
    last = now;
    while (behind >= STEP) {
      if (!paused && state.profile) step(STEP);
      behind -= STEP;
    }
    {
      const [pc, pr] = playerCell();
      const key = pc + ',' + pr;
      if (updateCamera(pc, pr) || key !== lastCell) needsDraw = true;
      lastCell = key;
    }
    if (needsDraw) { draw(); needsDraw = false; }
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

  function applySave(save) {
    state.player.x = save.player.x;
    state.player.y = save.player.y;
    state.player.vx = state.player.vy = 0;
    state.playSeconds = save.playSeconds || 0;
    cam.ready = false;
    needsDraw = true;
  }

  function startFresh() {
    const spawn = R.spawns[state.profile === 'Crim' ? 1 : 0];
    state.player.x = spawn[0];
    state.player.y = spawn[1];
    state.player.vx = state.player.vy = 0;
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
    applySave(save);
    state.dirty = true;
    autosave();
    const when = new Date(save.savedAt);
    toast(`Loaded ${save.profile}'s save${isNaN(when) ? '' : ' from ' + when.toLocaleDateString()}.`);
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

  function choose(profile) {
    setProfile(profile);
    const save = KA.save.read(profile);
    if (save && !save.broken) {
      applySave(save);
      toast(`Welcome back, ${profile}.`);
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
    cam.ready = false;
    needsDraw = true;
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
  setZoom([0.75, 1, 1.5].includes(savedZoom) ? savedZoom : 1);
  addEventListener('resize', resize);
  resize();
  showPick();
  try {
    const lastProfile = localStorage.getItem('kirisato-ascii:lastProfile');
    const b = lastProfile && document.querySelector(`#pick [data-profile="${lastProfile}"]`);
    if (b) b.focus();
  } catch (e) { /* fine */ }
  requestAnimationFrame(frame);

  // A small window for testing in the browser console.
  KA.debug = { state, cam, view, step, keys };
})();
