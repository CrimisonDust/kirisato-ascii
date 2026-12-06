// Build mode (B): the bar along the bottom, choosing and placing pieces, and
// what's drawn on the ground while you build: the grid round the piece in your
// hand, its outline (green where it fits, red where it doesn't, with the reason
// in the bar) and a see-through copy of it. main.js draws the pieces themselves
// with everything else.
// Mouse: move, then click. Touch: tap to move it, tap it again (or Place) to set
// it down. Keys: 1 to 6 choose, R turns or recolors, M moves, X takes back,
// Enter places, Esc goes back.
window.KA = window.KA || {};

KA.buildView = (() => {
  const $ = s => document.querySelector(s), B = KA.build, A = KA.buildArt;
  const mono = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
  // type: the piece in your hand; sel: a placed piece you've picked; moving: that one is in your hand.
  const V = { open: false, type: '', sel: 0, moving: false, looks: {}, tile: null, mouse: null, note: '' };
  let host = null, shown = '';

  const inHand = () => (V.moving ? (B.get(V.sel) || {}).type || '' : V.type);
  const lookOf = type => (V.moving ? B.get(V.sel).look : V.looks[type] || 0);
  const who = () => ({ you: host.you(), cats: KA.cats.all().map(c => [c.x, c.y]) });

  function open() {
    if (!B.unlocked()) { host.toast("Building opens once Odori's shrine reaches level 1."); return false; }
    if (!host.here()) { host.toast('You can build in Shrine Hollow.'); return false; }
    Object.assign(V, { open: true, type: '', sel: 0, moving: false, tile: null, note: '' });
    shown = '';
    $('#buildBar').hidden = false;
    document.body.classList.add('building');
    render();
    return true;
  }
  function close() {
    if (!V.open) return;
    V.open = false;
    $('#buildBar').hidden = true;
    document.body.classList.remove('building');
  }
  // Esc: put down what's in your hand first. False when there's nothing to put down.
  function back() {
    if (V.moving) V.moving = false;
    else if (V.type || V.sel) { V.type = ''; V.sel = 0; }
    else return false;
    V.note = '';
    render();
    return true;
  }
  function choose(type) {
    const same = V.type === type;
    Object.assign(V, { type: same ? '' : type, sel: 0, moving: false, note: '', tile: null });
    // With no mouse about, the piece starts where it fits nearest to the ground just below you on the screen.
    if (!same && !V.mouse) {
      const [x, y] = host.you(), [gx, gy] = B.tileFor(type, x + 40, y + 40), near = [];
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) near.push([gx + i, gy + j, Math.hypot(i, j)]);
      const w = who(), free = near.sort((a, b) => a[2] - b[2]).find(t => !B.fit(type, t[0], t[1], 0, w));
      V.tile = free ? free.slice(0, 2) : [gx, gy];
    }
    render();
  }
  function pick(id) { Object.assign(V, { type: '', sel: id, moving: false, note: '' }); render(); }

  // Why the piece in your hand can't go where it is, or ''. Checked again only
  // when it, the pieces, you or the cats have moved.
  let fitKey = '', fitWhy = '';
  function why() {
    const type = inHand();
    if (!type || !V.tile) return '';
    const w = who(), key = [type, V.tile, V.sel, V.moving, B.state.version, ...[w.you, ...w.cats].map(p => `${Math.round(p[0] / 4)},${Math.round(p[1] / 4)}`)].join('|');
    if (key !== fitKey) { fitKey = key; fitWhy = B.fit(type, ...V.tile, V.moving ? V.sel : 0, w); }
    if (fitWhy || V.moving) return fitWhy;
    const need = B.missing(type);
    return need.length ? `You need ${need.join(' and ')}.` : '';
  }
  // Puts down what's in your hand.
  function set(quiet) {
    const type = inHand();
    if (!type || !V.tile) return;
    const moving = V.moving, bad = moving ? B.move(V.sel, ...V.tile, who()) : B.place(type, ...V.tile, lookOf(type), who());
    if (bad) { if (!quiet) V.note = bad; render(); return; }
    V.note = moving ? 'Moved.' : `${B.def(type).name} placed.`;
    V.moving = false;
    host.changed();
    render();
  }
  function turn() {
    if (V.sel) { B.turn(V.sel); host.changed(); }
    else if (V.type) V.looks[V.type] = ((V.looks[V.type] || 0) + 1) % B.def(V.type).looks;
    render();
  }
  function moveIt() {
    const p = B.get(V.sel);
    if (!p) return;
    V.note = B.busy(p);
    if (!V.note) { V.moving = !V.moving; V.tile = [p.gx, p.gy]; }
    render();
  }
  function takeBack() {
    const p = B.get(V.sel);
    if (!p) return;
    const bad = B.takeBack(V.sel);
    V.note = bad || `Back in your bag: ${B.costText(p.type)}.`;
    if (!bad) { V.sel = 0; V.moving = false; host.changed(); }
    render();
  }

  // ---------- pointer: (x, y) in CSS pixels; host.ground gives the ground there ----------
  function follow() {
    const type = inHand();
    if (!V.mouse || !type) return;
    const tile = B.tileFor(type, ...host.ground(...V.mouse));
    if (String(tile) !== String(V.tile)) V.note = '';
    V.tile = tile;
  }
  function hover(x, y) { V.mouse = [x, y]; follow(); }
  let lastPaint = '', carryOn = '';
  function tap(x, y, touch) {
    const type = inHand(), under = B.tileFor('', ...host.ground(x, y)), on = B.pieceOn(...under);
    lastPaint = ''; carryOn = '';
    V.mouse = touch ? null : [x, y];
    if (!type) { const id = host.pieceAt(x, y) || (on ? on.id : 0); pick(id === V.sel ? 0 : id); return; }
    if (touch) {
      if (V.tile && B.tiles(type, ...V.tile).some(t => String(t) === String(under))) { set(); return; }
      if (on && !V.moving) { pick(on.id); return; }
      V.tile = B.tileFor(type, ...host.ground(x, y));
      V.note = '';
      render();
      return;
    }
    follow();
    if (on && !V.moving) {
      // Drag from the end of a line to carry it on; a plain click picks that piece.
      if (on.type === type && B.def(type).paint) { carryOn = type; lastPaint = String(V.tile); }
      pick(on.id);
      return;
    }
    set();
    lastPaint = String(V.tile);
  }
  // Fences and stepping stones: keep the mouse button down to draw a line of them.
  function drag(x, y) {
    if (carryOn && String(B.tileFor(carryOn, ...host.ground(x, y))) !== lastPaint) { Object.assign(V, { type: carryOn, sel: 0, note: '' }); carryOn = ''; }
    hover(x, y);
    if (V.moving || !V.type || !B.def(V.type).paint || !lastPaint || String(V.tile) === lastPaint) return;
    // A quick drag skips tiles, so walk there side by side: fences join along sides, not corners.
    const end = V.tile;
    let [gx, gy] = lastPaint.split(',').map(Number);
    if (Math.abs(end[0] - gx) + Math.abs(end[1] - gy) > 40) { lastPaint = String(end); return; }
    while (gx !== end[0] || gy !== end[1]) {
      const dx = end[0] - gx, dy = end[1] - gy;
      if (Math.abs(dx) >= Math.abs(dy)) gx += Math.sign(dx); else gy += Math.sign(dy);
      V.tile = [gx, gy];
      if (!why()) set(true);
    }
    lastPaint = String(end);
  }

  function key(e) {
    const n = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
    if (n) { if (!e.repeat) choose(B.ORDER[n[1] - 1]); return true; }
    if (e.code === 'KeyR') { if (!e.repeat) turn(); return true; }
    if (e.code === 'KeyM' && V.sel) { if (!e.repeat) moveIt(); return true; }
    if (['KeyX', 'Delete', 'Backspace'].includes(e.code) && V.sel) { if (!e.repeat) takeBack(); return true; }
    if (e.code === 'Enter' && inHand() && !(e.target.closest && e.target.closest('button'))) { if (!e.repeat) set(); return true; }
    return false;
  }

  // ---------- the bar ----------
  function render() {
    if (!V.open) return;
    if (V.sel && !B.get(V.sel)) { V.sel = 0; V.moving = false; }
    const G = KA.gather, sel = B.get(V.sel), type = inHand(), bad = why(), touch = document.body.classList.contains('touch');
    const stock = ['wood', 'stone', 'herbs'].map(i => `${G.label(i)} ${B.have(i)}`).join(' · ');
    let say = V.note;
    if (!say) {
      if (type && bad) say = bad;
      else if (type) say = (V.moving ? 'Fits here.' : `${B.def(type).does}.`) + (touch ? ' Tap the ground to move it, then Place.' : B.def(type).paint && !V.moving ? ' Click, or drag a line.' : ' Click to place.');
      else if (sel) say = `${B.def(sel.type).name}. Taking it back returns ${B.costText(sel.type)}.`;
      else say = `Choose a piece, or ${touch ? 'tap' : 'click'} one you've placed.`;
    }
    const now = JSON.stringify([stock, say, V.type, V.sel, V.moving, V.looks, bad, touch, window.innerWidth, window.innerHeight]);
    if (now === shown) return;
    shown = now;
    $('#bbStock').textContent = stock;
    $('#bbSay').textContent = say;
    $('#bbSay').classList.toggle('bad', !!type && say === bad);
    const list = $('#bbPieces');
    if (!list.children.length) {
      list.innerHTML = B.ORDER.map((t, i) => `<button data-piece="${t}" title="${B.def(t).does}"><span class="bb-art"></span><b><kbd>${i + 1}</kbd> ${B.def(t).name}</b><small>${B.costText(t)}</small></button>`).join('');
    }
    for (const b of list.children) {
      const t = b.dataset.piece, n = String(V.looks[t] || 0), art = b.querySelector('.bb-art');
      b.setAttribute('aria-pressed', String(V.type === t));
      b.classList.toggle('short', B.missing(t).length > 0);
      if (art.dataset.look === n) continue;
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2)), cv = A.icon(t, +n, 100 * dpr, 54 * dpr, mono);
      cv.style.width = cv.width / dpr + 'px';
      art.replaceChildren(cv);
      art.dataset.look = n;
    }
    const act = (id, on, text) => { $(id).hidden = !on; if (text) $(id).lastChild.textContent = ' ' + text; };
    act('#bbPlace', !!type);
    $('#bbPlace').disabled = !!bad;
    act('#bbTurn', type || sel, B.def(type || (sel ? sel.type : 'fence')).look);
    act('#bbMove', !!sel, V.moving ? 'Leave it' : 'Move');
    act('#bbBack', !!sel && !V.moving);
    host.resized();
  }

  // ---------- on the ground ----------
  // at(x, y) gives a ground point in screen pixels; ctx draws in screen pixels.
  function outline(ctx, at, dpr, type, gx, gy, colour) {
    const T = B.TILE, x0 = (gx - 0.5) * T, y0 = (gy - 0.5) * T, n = B.def(type).size * T;
    const size = Math.max(10 * dpr, Math.min(16 * dpr, Math.abs(at(T, 0)[0] - at(0, 0)[0]) / 2));
    ctx.font = `800 ${Math.round(size)}px ${mono}`;
    ctx.lineWidth = size / 4; ctx.strokeStyle = 'rgba(12,10,6,0.85)'; ctx.fillStyle = colour;
    const corners = [[x0, y0], [x0 + n, y0], [x0 + n, y0 + n], [x0, y0 + n]];
    corners.forEach((a, i) => {
      const [ax, ay] = at(...a), [bx, by] = at(...corners[(i + 1) % 4]), k = Math.max(2, Math.round(Math.abs(bx - ax) / (size * 0.95)));
      for (let j = 0; j < k; j++) {
        const f = (j + 0.5) / k, x = ax + (bx - ax) * f, y = ay + (by - ay) * f, c = i % 2 ? '/' : '\\';
        ctx.strokeText(c, x, y); ctx.fillText(c, x, y);
      }
    });
  }
  function drawGround(ctx, at, dpr) {
    follow();
    const type = inHand(), sel = B.get(V.sel);
    if (type && V.tile) {
      // The grid: a + in the middle of each free tile, fading out round the piece.
      const [cx, cy] = V.tile;
      ctx.font = `800 ${Math.round(16 * dpr)}px ${mono}`;
      ctx.lineWidth = 3.5 * dpr; ctx.strokeStyle = 'rgba(12,10,6,0.8)';
      for (let y = cy - 8; y <= cy + 8; y++) for (let x = cx - 8; x <= cx + 8; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > 8.5 || B.ground('fence', x, y) || B.pieceOn(x, y)) continue;
        const [px, py] = at(x * B.TILE, y * B.TILE);
        ctx.globalAlpha = Math.max(0.15, 0.9 - d / 10);
        ctx.strokeText('+', px, py);
        ctx.fillStyle = '#fff3c8'; ctx.fillText('+', px, py);
      }
      ctx.globalAlpha = 1;
      outline(ctx, at, dpr, type, ...V.tile, why() ? '#ff9d7a' : '#b6f09a');
    }
    if (sel && !V.moving) outline(ctx, at, dpr, sel.type, sel.gx, sel.gy, '#ffd56a');
  }
  // The see-through copy of what's in your hand.
  function ghost() {
    const type = V.open && inHand();
    return type && V.tile ? { id: -1, type, gx: V.tile[0], gy: V.tile[1], look: lookOf(type), ghost: true, bad: !!why() } : null;
  }

  function init(h) {
    host = h;
    $('#bbPieces').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { choose(b.dataset.piece); b.blur(); } });
    for (const [id, fn] of [['#bbPlace', () => set()], ['#bbTurn', turn], ['#bbMove', moveIt], ['#bbBack', takeBack], ['#bbClose', () => host.close()]]) {
      $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
    }
    // Off the world (over the bar, say), the piece waits where it was.
    document.querySelector('#view').addEventListener('pointerleave', () => { V.mouse = null; });
  }
  return { init, open, close, back, key, tap, drag, hover, render, drawGround, ghost, isOpen: () => V.open, hidden: id => V.open && V.moving && V.sel === id, state: V };
})();
