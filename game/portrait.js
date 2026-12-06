// The portrait on a cat's card, in characters, after the game's cat overlay.
//
// Mugi has a painted portrait in the game; the sync turns it into a small grid of
// colours (data/glyphs/portrait-mugi.bin, eyes open and eyes shut) and the
// characters are picked here. The game has no portrait for other cats yet, so
// theirs is a close-up 3D head and shoulders in the same pose, coloured from the
// cat's own coat and eyes, drawn the way figure.js draws the cats in the world.
//
// Head units: the head is about 1 across from its middle; a is forward, b to the
// cat's left, c up, from the middle of the head.
window.KA = window.KA || {};

KA.portrait = (() => {
  const F = KA.fig, { clamp, mix, shade, hex } = F;
  const COLS = 60, ROWS = 55;
  const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // ---------- the camera ----------
  // Nearly level with the cat, which looks past the viewer's right shoulder.
  const YAW = 0.5, RISE = 0.06, TILT = 0.12; // TILT: chin up
  const V = norm([Math.cos(YAW), -Math.sin(YAW), RISE]);
  const R = norm([-V[1], V[0], 0]);
  const UP = [V[1] * R[2] - V[2] * R[1], V[2] * R[0] - V[0] * R[2], V[0] * R[1] - V[1] * R[0]];
  const LIGHT = norm([0, 1, 2].map(i => -0.5 * R[i] + 0.62 * UP[i] + 0.7 * V[i]));
  const VIEW = { x0: -1.5, x1: 1.42, y0: -2.3, y1: 1.6 };

  // ---------- the model ----------
  const ct = Math.cos(TILT), st = Math.sin(TILT);
  const at = (a, b, c) => [a * ct - c * st, b, a * st + c * ct];       // head → model
  const local = (x, y, z) => [x * ct + z * st, y, -x * st + z * ct];   // model → head
  const fluffy = cat => cat.breed === 'longhair';
  const geometry = {};
  function shapes(long) {
    const S = [], sh = F.shape, ball = (p, r, part, k) => S.push(sh(F.ellipsoid(p, r), part, k));
    ball(at(1.06, 0, -0.16), [0.09, 0.13, 0.08], 'nose');
    for (const s of [1, -1]) {
      ball(at(0.6, 0.41 * s, 0.1), [0.22, 0.31, 0.27], 'eye' + (s > 0 ? 'L' : 'R'));
      S.push(sh(F.capsule(at(0.14, 0.6 * s, 0.6), at(0.0, 0.86 * s, 1.16), 0.27, 0.03), 'inner'));
      S.push(sh(F.capsule(at(-0.1, 0.56 * s, 0.5), at(-0.16, 0.93 * s, 1.36), 0.43, 0.05), 'ear', 0.12));
      ball(at(0.8, 0.17 * s, -0.33), [0.26, 0.26, 0.2], 'head', 0.06);
      ball(at(-0.02, 0.82 * s, -0.36), long ? [0.5, 0.56, 0.6] : [0.46, 0.44, 0.46], 'head', 0.2);
    }
    ball(at(0.7, 0, -0.55), [0.22, 0.24, 0.15], 'head', 0.08);
    S.push(sh(F.capsule(at(0.55, 0, 0.18), at(0.86, 0, -0.1), 0.24, 0.17), 'head', 0.1));
    ball(at(-0.05, 0, 0.1), [0.88, 1.06, 0.84], 'head', 0.1);
    ball(at(0.12, 0, -0.26), [0.74, 1.1, 0.6], 'head', 0.16);
    // Neck, chest and shoulders.
    S.push(sh(F.capsule([-0.4, 0, -0.75], [-0.6, 0, -2.5], long ? 0.98 : 0.86, 1.5), 'body', 0.2));
    ball([-0.02, 0, -1.6], long ? [0.92, 1.12, 1.1] : [0.78, 0.96, 1.0], 'body', 0.3);
    return S;
  }
  // Every cell's rays, kept: the fur is the same shape for every cat, so a new
  // coat, or a blink, only repaints.
  function hitsFor(long) {
    const key = long ? 'long' : 'short';
    if (geometry[key]) return geometry[key];
    const S = shapes(long), d = (p) => F.scene(S, p[0], p[1], p[2]), cells = [];
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const rays = [];
      for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const sx = VIEW.x0 + (i + u) / COLS * (VIEW.x1 - VIEW.x0), sy = VIEW.y1 - (j + v) / ROWS * (VIEW.y1 - VIEW.y0);
        // The shoulders end in a ragged, furry edge, as on Mugi's portrait.
        if (sy < -2.2 + sx * sx * 0.16 + 0.07 * Math.abs(Math.sin(sx * 17)) ) continue;
        let t = 2.6;
        for (let n = 0; n < 48 && t > -2.6; n++) {
          const p = [0, 1, 2].map(k => R[k] * sx + UP[k] * sy + V[k] * t), s = d(p);
          if (s.d < 0.012) {
            const e = 0.02, nrm = norm([0, 1, 2].map(k => { const a = p.slice(), b = p.slice(); a[k] += e; b[k] -= e; return d(a).d - d(b).d; }));
            rays.push({ p, q: local(...p), part: s.part, diff: Math.max(0, dot(nrm, LIGHT)), face: Math.max(0, dot(nrm, V)) });
            break;
          }
          t -= Math.max(s.d * 0.85, 0.012);
        }
      }
      cells.push(rays);
    }
    return (geometry[key] = cells);
  }

  // ---------- the coat ----------
  const WHITE = [247, 238, 218], PINK = [226, 150, 142], DARK = [38, 26, 22];
  function coat(cat) {
    const K = KA.cast, C = cat.coat || { pattern: 'solid', colors: ['white'] }, T = K.coatTones(C), pat = C.pattern, seed = K.hash(cat.id) | 0;
    const base = hex(T.base || '#d8c8b0'), pale = mix(base, WHITE, F.lum(base) < 0.25 ? 0.12 : 0.5);
    // How white this spot is on a cat with white markings: muzzle, blaze, chest.
    const whites = (head, a, b, c, z) => (head
      ? c < -0.12 && Math.abs(b) < 0.62 - (c + 0.12) * 0.2 || a > 0.3 && Math.abs(b + 0.03) < 0.2 - c * 0.16
      : a > -0.35 - (z + 1) * 0.25);
    return (ray) => {
      const [a, b, c] = ray.q, [x, y, z] = ray.p, head = ray.part !== 'body', ear = ray.part === 'ear';
      const muzzle = head && !ear && a > 0.55 && c < -0.14 && Math.abs(b) < 0.5;
      switch (pat) {
        case 'tabby': {
          const stripe = hex(T.stripe);
          if (muzzle || (head && c < -0.5) || (!head && x > 0.15)) return pale;
          if (ear) return c > 1.2 ? stripe : base;
          if (head) {
            // The M on the forehead, lines back from the eyes, bands on the cheeks.
            if (c > 0.42) return Math.sin(b * 15 + Math.PI / 2) > 0.25 ? stripe : base;
            if (Math.abs(b) > 0.62) return Math.sin(c * 15 + a * 3) > 0.35 ? stripe : base;
            return base;
          }
          return Math.sin(z * 11 + x * 3 + Math.sin(y * 3)) > 0.3 ? stripe : base;
        }
        case 'tortoiseshell':
          return F.patch(seed, x, y, z, 0.42) + (F.patch(seed + 7, x, y, z, 0.17) - 0.5) * 0.6 > 0.5 ? hex(T.patch) : base;
        case 'calico': {
          if (whites(head, a, b, c, z) && !ear) return WHITE;
          // One side orange, the other black, broken up by white.
          const side = b + (F.patch(seed, x, y, z, 0.5) - 0.5) * 0.9 > 0;
          if (!ear && F.patch(seed + 31, x, y, z, 0.55) > 0.72) return WHITE;
          return (seed & 1 ? side : !side) ? hex(T.patch) : hex(T.patch2);
        }
        case 'bicolor': case 'tuxedo':
          if (ear) return base;
          if (pat === 'tuxedo' && head && c > -0.16) return base;
          return whites(head, a, b, c, z) ? WHITE : base;
        case 'colorpoint': {
          const point = hex(T.point);
          if (ear) return point;
          if (!head) return mix(base, WHITE, 0.2);
          return mix(point, base, clamp((Math.hypot(b * 1.05, c + 0.12) - 0.42) / 0.3 + (a < 0.3 ? 0.6 : 0), 0, 1));
        }
        default:
          return muzzle || (!head && x > 0.2) ? mix(base, pale, 0.5) : base;
      }
    };
  }
  // The eye, seen from the front: rim, iris, slit pupil and a glint. Shut: one line.
  function eyeColour(ray, iris, fur, shut) {
    const s = ray.part === 'eyeL' ? 1 : -1, b = (ray.q[1] - 0.44 * s) / 0.28, c = (ray.q[2] - 0.1 - 0.12 * b * s) / 0.225, r = Math.hypot(b, c);
    if (shut) return Math.abs(c + 0.35 - 0.35 * b * b) < 0.24 && Math.abs(b) < 0.95 ? DARK : fur;
    if (r > 0.86 || c > 0.62) return DARK;
    if (Math.hypot(b + 0.3, c - 0.34) < 0.2) return [255, 252, 240];
    return Math.abs(b) < 0.27 ? [22, 16, 14] : mix(iris, [255, 240, 190], clamp(0.25 - c * 0.3, 0, 0.5));
  }

  function bust(cat, shut) {
    const cells = hitsFor(fluffy(cat)), paint = coat(cat), iris = hex(KA.cast.EYES[cat.eyes] || '#d9a826'), seed = KA.cast.hash(cat.id) | 0;
    const black = F.lum(hex(KA.cast.coatTones(cat.coat || { pattern: 'solid', colors: ['white'] }).base || '#ddd')) < 0.25;
    const out = cells.map((rays, k) => {
      if (rays.length < 2) return null;
      let col = [0, 0, 0], L = 0, nose = 0, eye = 0;
      for (const ray of rays) {
        let c = ray.part === 'nose' ? PINK : ray.part === 'inner' ? mix(PINK, paint(ray), 0.25) : paint(ray), light = (0.3 + 0.7 * ray.diff) * (0.7 + 0.3 * ray.face);
        if (ray.part.startsWith('eye')) { c = eyeColour(ray, iris, c, shut); if (!shut) light = 1; eye++; }
        // The mouth: a line down from the nose, then out to each side.
        const [a, b, q] = ray.q;
        if (ray.part === 'head' && a > 0.6 && ((Math.abs(b) < 0.03 && q < -0.22 && q > -0.42) || (Math.abs(b) < 0.34 && Math.abs(q + 0.46 - 0.5 * (Math.abs(b) - 0.16) ** 2 * 6) < 0.035))) c = black ? [150, 120, 110] : mix(c, DARK, 0.8);
        if (ray.part === 'nose') nose++;
        col = col.map((v, i) => v + shade(c, 0.55 + 0.55 * light)[i]); L += light;
      }
      const n = rays.length, fg = col.map(v => Math.min(255, v / n)), r = F.rand(seed + 17, k % COLS, (k / COLS) | 0);
      L /= n;
      return { g: nose > 1 ? 'v' : eye > 1 ? (F.lum(fg) < 0.3 ? '#' : '0') : F.glyphFor(fg, clamp(L, 0.1, 1), r), L, fg };
    });
    return F.finish(out, COLS, ROWS);
  }

  // ---------- Mugi's own ----------
  let mugi = null, asked = null;
  function load() {
    if (!asked) asked = (async () => {
      const meta = KA.world.glyphs && KA.world.glyphs.portraitMugi;
      if (!meta) return;
      const res = await fetch('data/glyphs/portrait-mugi.bin', { cache: 'no-cache' });
      if (!res.ok) return;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length === meta.cols * meta.rows * 8) mugi = { ...meta, bytes };
    })().catch(() => { /* her 3D portrait stands in */ });
    return asked;
  }
  function painted(shut) {
    const { cols, rows, bytes } = mugi, from = shut ? cols * rows * 4 : 0, cells = [];
    const lumAt = (i, j) => { const o = from + (clamp(j, 0, rows - 1) * cols + clamp(i, 0, cols - 1)) * 4; return bytes[o + 3] < 110 ? null : F.lum([bytes[o], bytes[o + 1], bytes[o + 2]]); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const o = from + (j * cols + i) * 4;
      if (bytes[o + 3] < 110) { cells.push(null); continue; }
      const fg = [bytes[o], bytes[o + 1], bytes[o + 2]], y = F.lum(fg), here = v => (v === null ? y : v);
      // A clear edge in the painting becomes a stroke along it, as on the map.
      const dx = here(lumAt(i + 1, j)) - here(lumAt(i - 1, j)), dy = here(lumAt(i, j + 1)) - here(lumAt(i, j - 1));
      const g = Math.abs(dx) + Math.abs(dy) > 0.42 ? (Math.abs(dx) > Math.abs(dy) * 2.2 ? '|' : Math.abs(dy) > Math.abs(dx) * 2.2 ? '-' : dx * dy > 0 ? '/' : '\\') : F.glyphFor(fg, clamp(y * 1.1, 0.25, 1), F.rand(3, i, j));
      cells.push({ g, L: y, fg });
    }
    return F.finish(cells, cols, rows);
  }

  // The same picture with fewer characters, so each stays at least about 3.5 screen
  // pixels wide and still reads as text (as in the world). The smallest portraits
  // keep 32 across, so there's still a face.
  function fewer(art, w) {
    const h = Math.round(art.h * w / art.w), cells = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x0 = i * art.w / w, x1 = (i + 1) * art.w / w, y0 = j * art.h / h, y1 = (j + 1) * art.h / h;
      let fg = [0, 0, 0], L = 0, sum = 0, all = 0, top = 0, g = '';
      for (let y = Math.floor(y0); y < Math.min(art.h, Math.ceil(y1)); y++) for (let x = Math.floor(x0); x < Math.min(art.w, Math.ceil(x1)); x++) {
        const k = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(y + 1, y1) - Math.max(y, y0)), c = art.cells[y * art.w + x];
        all += k;
        if (!c || !c.fg) continue;
        fg = fg.map((v, n) => v + c.fg[n] * k); L += c.L * k; sum += k;
        if (k > top) { top = k; g = c.g; }
      }
      cells.push(sum < all * 0.5 ? null : { g, L: L / sum, fg: fg.map(v => v / sum) });
    }
    return F.finish(cells, w, h);
  }

  // ---------- drawing ----------
  const made = new Map();
  // The portrait as a canvas of w×h device pixels.
  function picture(cat, shut, w, h, font) {
    const own = cat.id === 'mugi' && mugi && cat.painted !== false, fit = Math.floor(w / 3.5), cols = fit > 50 ? COLS : Math.max(32, fit);
    const key = [cat.id, own, JSON.stringify(cat.coat), cat.eyes, cat.breed, shut, w, h].join('|');
    if (!made.has(key)) {
      if (made.size > 40) made.clear();
      let art = own ? painted(shut) : bust(cat, shut);
      if (cols < art.w) art = fewer(art, cols);
      made.set(key, F.paintCanvas(art, w, h, font, 0.46, 1.25));
    }
    return made.get(key);
  }
  // Draws the cat into a card's canvas at its size on screen; only when it changed.
  function draw(canvas, cat, shut, font) {
    const box = [canvas.clientWidth, canvas.clientHeight], dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(box[0] * dpr), h = Math.round(box[1] * dpr);
    if (!w || !h) return;
    const pic = picture(cat, !!shut, w, h, font);
    if (canvas.shown === pic && canvas.width === w) return;
    canvas.shown = pic;
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(pic, 0, 0);
  }
  return { load, draw, picture, COLS, ROWS };
})();
