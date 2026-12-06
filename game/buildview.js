// Build mode (B): the bar along the bottom, choosing and placing pieces, and
// what's drawn on the ground while you build: the grid round the piece in your
// hand, its outline (green where it fits, red where it doesn't, with the reason
// in the bar) and a see-through copy of it. main.js draws the pieces themselves
// with everything else.
// Mouse: move, then click. Touch: tap to move it, tap it again (or Place) to set
// it down. Keys: 1 to 6 choose, R turns or recolors, M moves, X takes back,
// Enter places, Esc goes back. What's on the map already (things.js) is picked up
// the same way, or just dragged; L is the lasso: draw round any bit of the painting.
window.KA = window.KA || {};

KA.buildView = (() => {
  const $ = s => document.querySelector(s), B = KA.build, A = KA.buildArt, TH = KA.things;
  const mono = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
  // type: the piece in your hand; sel: a placed piece you've picked; moving: that one is in your hand.
  // thing: something on the map you've picked, with carry (dc, dr) while it's in your hand;
  // lasso: the lasso is out, and line is what you've drawn so far.
  const V = { thing: '', carry: null, grab: null, over: '', lasso: false, line: null, open: false, type: '', sel: 0, moving: false, looks: {}, tile: null, mouse: null, note: '' };
  let host = null, shown = '';

  const inHand = () => (V.moving ? (B.get(V.sel) || {}).type || '' : V.type);
  const lookOf = type => (V.moving ? B.get(V.sel).look : V.looks[type] || 0);
  const who = () => ({ you: host.you(), cats: KA.cats.all().map(c => [c.x, c.y]) });

  function open() {
    if (B.state.off) { host.toast('This world plays like the test server, which has no building. You can turn it on under Developer view in the menu.'); return false; }
    if (!B.unlocked()) { host.toast("Building opens once Odori's shrine reaches level 1."); return false; }
    if (!host.here()) { host.toast('You can build in Shrine Hollow.'); return false; }
    Object.assign(V, { open: true, type: '', sel: 0, moving: false, tile: null, note: '', thing: '', carry: null, over: '', lasso: false, line: null });
    shown = '';
    $('#buildBar').hidden = false;
    document.body.classList.add('building');
    render();
    return true;
  }
  function close() {
    if (!V.open) return;
    letGo();
    V.open = false; V.lasso = false; V.line = null; V.over = ''; V.thing = '';
    document.body.classList.remove('lassoing');
    $('#buildBar').hidden = true;
    document.body.classList.remove('building');
  }
  // Esc: put down what's in your hand first. False when there's nothing to put down.
  function back() {
    if (V.line) V.line = null;
    else if (V.lasso) setLasso(false);
    else if (V.carry) letGo();
    else if (V.thing) V.thing = '';
    else if (V.moving) V.moving = false;
    else if (V.type || V.sel) { V.type = ''; V.sel = 0; }
    else return false;
    V.note = '';
    render();
    return true;
  }
  function choose(type) {
    const same = V.type === type;
    letGo(); setLasso(false);
    Object.assign(V, { type: same ? '' : type, sel: 0, moving: false, note: '', tile: null, thing: '' });
    // With no mouse about, the piece starts where it fits nearest to the ground just below you on the screen.
    if (!same && !V.mouse) {
      const [x, y] = host.you(), [gx, gy] = B.tileFor(type, x + 40, y + 40), near = [];
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) near.push([gx + i, gy + j, Math.hypot(i, j)]);
      const w = who(), free = near.sort((a, b) => a[2] - b[2]).find(t => !B.fit(type, t[0], t[1], 0, w));
      V.tile = free ? free.slice(0, 2) : [gx, gy];
    }
    render();
  }
  function pick(id) { letGo(); Object.assign(V, { type: '', sel: id, moving: false, note: '', thing: '' }); render(); }

  // ---------- things on the map ----------
  function pickThing(id) { letGo(); Object.assign(V, { type: '', sel: 0, moving: false, note: '', thing: id }); render(); }
  // Lifts the picked thing. from: where you took hold of it, in map cells.
  function lift(from) {
    const bad = B.rooted(V.thing);
    if (bad) { V.note = bad; render(); return false; }
    const m = TH.spot(V.thing);
    V.carry = m ? [m.dc, m.dr] : [0, 0];
    V.grab = from ? [from[0] - V.carry[0], from[1] - V.carry[1]] : null;
    V.note = '';
    TH.hold(V.thing); TH.carry(...V.carry);
    host.remap(); render();
    return true;
  }
  // Puts it back where you lifted it. A lasso's cut that never went anywhere goes back into the painting.
  function letGo() {
    if (!V.carry) return;
    const id = V.thing, m = TH.spot(id);
    V.carry = null; V.grab = null;
    if (m && m.poly && !m.dc && !m.dr) { TH.goHome(id); V.thing = ''; } else TH.hold('');
    host.remap();
  }
  let thingKey = '', thingWhyNot = '';
  function thingWhy() {
    if (!V.carry) return '';
    const w = who(), key = [V.thing, V.carry, B.state.version, TH.state.version, ...[w.you, ...w.cats].map(p => `${Math.round(p[0] / 4)},${Math.round(p[1] / 4)}`)].join('|');
    if (key !== thingKey) { thingKey = key; thingWhyNot = B.fitThing(V.thing, ...V.carry, w); }
    return thingWhyNot;
  }
  function setDown() {
    const id = V.thing, bad = B.setThing(id, ...V.carry, who());
    if (bad) { V.note = bad; render(); return; }
    V.carry = null; V.grab = null;
    V.note = `${TH.get(id).name} moved.`;
    host.remap(); host.changed(); render();
  }
  function thingBack() {
    const id = V.thing, name = TH.get(id).name;
    letGo();
    if (!V.thing) { V.note = 'Back in the painting.'; render(); return; }
    const bad = B.thingHome(id, who());
    V.note = bad || (name === 'Cut-out' ? 'Back in the painting.' : `${name} is back where it was.`);
    if (!bad) V.thing = '';
    host.remap(); host.changed(); render();
  }
  function resize(by) {
    const id = V.thing;
    letGo();
    if (!V.thing || !B.sizable(id)) { render(); return; }
    const bad = B.rooted(id) || B.resize(id, by, who());
    V.note = bad || `${TH.get(id).name}: ${TH.sizeOf(id)}%.`;
    host.remap(); host.changed(); render();
  }
  function remove() {
    const id = V.thing, t = TH.get(id);
    letGo();
    if (V.thing && B.spare(id)) { B.remove(id); V.note = `${t.name} removed.`; V.thing = ''; V.over = ''; host.changed(); }
    host.remap(); render();
  }
  function bringBack() {
    const last = B.removed().at(-1), bad = B.bringBack(who());
    V.note = bad || `${TH.get(last.id).name} is back.`;
    if (!bad) V.thing = last.id;
    host.remap(); host.changed(); render();
  }
  // Carries it to where the pointer is.
  function carryTo(x, y) {
    const c = host.cell(x, y);
    if (!V.grab) {
      // Held by its foot.
      const t = TH.get(V.thing), [gw, gh] = KA.world.glyphs.cell, o = KA.world.maps[B.MAP].origin;
      const foot = t.box ? [t.box[0] + t.box[2] / 2, (t.baseY - o[1]) / gh] : KA.iso.toScreen(...TH.homes().cache).map((v, i) => (v - o[i]) / [gw, gh][i]);
      V.grab = foot.map(Math.floor);
    }
    const to = [c[0] - V.grab[0], c[1] - V.grab[1]];
    if (String(to) === String(V.carry)) return;
    V.carry = to; V.note = '';
    TH.carry(...to);
  }

  // ---------- the lasso ----------
  function setLasso(on) {
    if (V.lasso === on) return;
    if (on) pick(0);
    V.lasso = on; V.line = null; V.note = '';
    document.body.classList.toggle('lassoing', on);
  }
  function endLasso() {
    const line = V.line;
    V.line = null;
    // A point every few cells is plenty.
    let poly = line.filter((q, i) => !i || Math.hypot(q[0] - line[i - 1][0], (q[1] - line[i - 1][1]) * 2) > 0.4);
    while (poly.length > 300) poly = poly.filter((q, i) => i % 2 === 0);
    poly = poly.map(q => q.map(v => Math.round(v * 10) / 10));
    const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (poly.length < 3 || w < 5 || h < 3) { V.note = 'Draw right round something.'; render(); return; }
    if (w > 420 || h > 210) { V.note = "That's a lot at once. Draw a smaller loop."; render(); return; }
    const made = TH.lasso(poly);
    if (made.why) { V.note = made.why; render(); return; }
    setLasso(false);
    V.thing = made.id; V.type = ''; V.sel = 0;
    lift([xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length].map(Math.floor));
  }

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
    if (V.carry) { setDown(); return; }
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
    if (V.thing) { const m = TH.spot(V.thing); if (m && m.poly) { TH.flip(V.thing); V.note = m.flat ? 'Lies flat: you walk over it.' : 'Stands up: you walk behind it.'; host.remap(); host.changed(); if (V.carry) TH.carry(...V.carry); render(); } return; }
    if (V.sel) { B.turn(V.sel); host.changed(); }
    else if (V.type) V.looks[V.type] = ((V.looks[V.type] || 0) + 1) % B.def(V.type).looks;
    render();
  }
  function moveIt() {
    if (V.thing) { if (V.carry) { letGo(); render(); } else lift(null); return; }
    const p = B.get(V.sel);
    if (!p) return;
    V.note = B.busy(p);
    if (!V.note) { V.moving = !V.moving; V.tile = [p.gx, p.gy]; }
    render();
  }
  function takeBack() {
    if (V.thing) { thingBack(); return; }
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
  function hover(x, y) {
    V.mouse = [x, y];
    if (V.carry) { carryTo(x, y); return; }
    follow();
    V.over = !inHand() && !V.lasso && !host.pieceAt(x, y) ? host.thingAt(x, y) : '';
  }
  let lastPaint = '', carryOn = '', pressed = null;
  // The mouse button or finger comes up: the lasso closes, or a dragged thing is set down.
  function release(x, y) {
    if (V.line) endLasso();
    else if (pressed && pressed.dragging) { if (V.carry) setDown(); else if (V.moving) set(); }
    pressed = null;
  }
  function tap(x, y, touch) {
    if (V.lasso) { V.line = [host.cellExact(x, y)]; V.note = ''; return; }
    if (V.carry) {
      const c = host.cell(x, y), t = TH.get(V.thing), b = (t.box && TH.shape(V.thing).box) || [V.grab ? V.grab[0] - 3 : 0, V.grab ? V.grab[1] - 2 : 0, 8, 4];
      const on = c[0] >= b[0] + V.carry[0] && c[1] >= b[1] + V.carry[1] && c[0] < b[0] + b[2] + V.carry[0] && c[1] < b[1] + b[3] + V.carry[1];
      if (!touch) carryTo(x, y);
      if (!touch || on) setDown(); else { V.grab = null; carryTo(x, y); render(); }
      return;
    }
    pressed = { x, y, dragging: false };
    const type = inHand(), under = B.tileFor('', ...host.ground(x, y)), on = B.pieceOn(...under);
    lastPaint = ''; carryOn = '';
    V.mouse = touch ? null : [x, y];
    if (!type) {
      const id = host.pieceAt(x, y) || (on ? on.id : 0), thing = id ? '' : host.thingAt(x, y);
      if (thing) { pickThing(thing === V.thing && touch ? '' : thing); V.over = ''; } else pick(id === V.sel && touch ? 0 : id);
      return;
    }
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
    if (V.line) { V.line.push(host.cellExact(x, y)); return; }
    // Press on something and pull, and it comes along.
    if (pressed && !pressed.dragging && Math.hypot(x - pressed.x, y - pressed.y) > 7 && !V.type) {
      if (V.thing && !V.carry) { pressed.dragging = lift(host.cell(pressed.x, pressed.y)); if (!pressed.dragging) pressed = null; }
      else if (V.sel && !V.moving) { moveIt(); pressed.dragging = V.moving; if (!V.moving) pressed = null; }
    }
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
    const n = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
    if (n) { if (!e.repeat) choose(B.ORDER[(+n[1] + 9) % 10]); return true; }
    if (e.code === 'KeyL') { if (!e.repeat) { setLasso(!V.lasso); render(); } return true; }
    if (V.thing && ['Minus', 'NumpadSubtract', 'Equal', 'NumpadAdd'].includes(e.code)) { resize(/Minus|Sub/.test(e.code) ? -1 : 1); return true; }
    if (V.thing && e.code === 'Delete') { if (!e.repeat) remove(); return true; }
    if (e.code === 'KeyR') { if (!e.repeat) turn(); return true; }
    if (e.code === 'KeyM' && (V.sel || V.thing)) { if (!e.repeat) moveIt(); return true; }
    if (['KeyX', 'Delete', 'Backspace'].includes(e.code) && (V.sel || V.thing)) { if (!e.repeat) takeBack(); return true; }
    if (e.code === 'Enter' && (inHand() || V.carry) && !(e.target.closest && e.target.closest('button'))) { if (!e.repeat) set(); return true; }
    return false;
  }

  // ---------- the bar ----------
  function render() {
    if (!V.open) return;
    if (V.sel && !B.get(V.sel)) { V.sel = 0; V.moving = false; }
    const G = KA.gather, sel = B.get(V.sel), type = inHand(), bad = why() || thingWhy(), touch = document.body.classList.contains('touch');
    const stock = ['wood', 'stone', 'herbs'].map(i => `${G.label(i)} ${B.have(i)}`).join(' · ');
    let say = V.note;
    const thing = TH.get(V.thing), moved = thing && TH.spot(thing.id), kept = thing ? B.rooted(thing.id) : '';
    if (!say) {
      if (V.lasso) say = `Draw a loop round anything in the painting${touch ? ' with your finger' : ''}.`;
      else if (V.carry) say = bad || (touch ? 'Tap where it goes, then Place.' : 'Click to set it down.');
      else if (thing) say = kept ? `${thing.name}. ${kept}` : `${thing.name}. ${touch ? 'Tap Move to pick it up.' : 'Drag it, or press Move.'}`;
      else if (type && bad) say = bad;
      else if (type) say = (V.moving ? 'Fits here.' : `${B.def(type).does}.`) + (touch ? ' Tap the ground to move it, then Place.' : B.def(type).paint && !V.moving ? ' Click, or drag a line.' : ' Click to place.');
      else if (sel) say = `${B.def(sel.type).name}. Taking it back returns ${B.costText(sel.type)}.`;
      else say = `Choose a piece, or ${touch ? 'tap' : 'click'} anything on the map to move it.`;
    }
    const now = JSON.stringify([stock, say, V.type, V.sel, V.moving, V.thing, !!V.carry, !!moved, kept, TH.sizeOf(V.thing), B.removed().length, V.lasso, V.looks, bad, touch, window.innerWidth, window.innerHeight]);
    if (now === shown) return;
    shown = now;
    $('#bbStock').textContent = stock;
    $('#bbSay').textContent = say;
    $('#bbSay').classList.toggle('bad', !!(type || V.carry) && say === bad);
    const list = $('#bbPieces');
    if (!list.children.length) {
      list.innerHTML = B.ORDER.map((t, i) => `<button data-piece="${t}" title="${B.def(t).does}"><span class="bb-art"></span><b><kbd>${(i + 1) % 10}</kbd> ${B.def(t).name}</b><small>${B.costText(t)}</small></button>`).join('');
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
    $('#bbLasso').setAttribute('aria-pressed', String(V.lasso));
    act('#bbPlace', !!type || !!V.carry);
    $('#bbPlace').disabled = !!bad;
    act('#bbTurn', type || sel || (moved && moved.poly), moved && moved.poly ? (moved.flat ? 'Stand up' : 'Lay flat') : B.def(type || (sel ? sel.type : 'fence')).look);
    for (const id of ['#bbSmaller', '#bbBigger']) act(id, !!thing && !kept && B.sizable(thing.id));
    act('#bbRemove', !!thing && !V.carry && B.spare(thing.id));
    act('#bbBring', !thing && !type && !sel && !V.lasso && B.removed().length > 0, `Bring back (${B.removed().length})`);
    act('#bbMove', !!sel || (!!thing && !kept), V.moving || V.carry ? 'Leave it' : 'Move');
    act('#bbBack', (!!sel && !V.moving) || !!moved, thing ? 'Put back' : 'Take back');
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
    if (V.line && V.line.length > 1) {
      ctx.font = `800 ${Math.round(15 * dpr)}px ${mono}`;
      ctx.lineWidth = 4 * dpr; ctx.strokeStyle = 'rgba(12,10,6,0.85)'; ctx.fillStyle = '#ffd56a';
      const line = [...V.line, V.line[0]].map(q => host.cellAt(...q));
      let gap = 0;
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1], [bx, by] = line[i], n = Math.hypot(bx - ax, by - ay);
        for (; gap < n; gap += 9 * dpr) { const x = ax + (bx - ax) * gap / n, y = ay + (by - ay) * gap / n, c = i === line.length - 1 ? '.' : '*'; ctx.strokeText(c, x, y); ctx.fillText(c, x, y); }
        gap -= n;
      }
    }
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
    for (const [id, fn] of [['#bbPlace', () => set()], ['#bbTurn', turn], ['#bbSmaller', () => resize(-1)], ['#bbBigger', () => resize(1)], ['#bbRemove', remove], ['#bbBring', bringBack], ['#bbMove', moveIt], ['#bbBack', takeBack], ['#bbLasso', () => { setLasso(!V.lasso); render(); }], ['#bbClose', () => host.close()]]) {
      $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
    }
    // Off the world (over the bar, say), the piece waits where it was.
    document.querySelector('#view').addEventListener('pointerleave', () => { V.mouse = null; V.over = ''; });
  }
  return { init, open, close, back, key, tap, drag, hover, release, render, thingWhy, drawGround, ghost, isOpen: () => V.open, hidden: id => V.open && V.moving && V.sel === id, state: V };
})();
