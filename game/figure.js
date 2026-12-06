// Figures (cats and travelers) as small 3D models, drawn in characters the way
// Crim's Glyph Tank draws its close-up fish, in the look of Yasu's ASCII glyph
// cat sheets.
//
// A model is a handful of soft shapes (ellipsoids and tapering capsules, blended
// smoothly where they meet) in the figure's own space: x forward, y to its left,
// z up, in the game's plane units. Every character cell sends a ray from the
// game's camera (the map's 2:1 isometric view: 45° round, 30° down) into the
// model; where it lands gives the part, the surface's lighting (from the upper
// left, as the map is lit) and its spot on the body, so coat patches stay put on
// the body whichever way the figure turns.
//
// Characters follow the sheet's legend: light fur @ # % &, orange patches 0 O 8 o,
// dark patches #, shadow and detail : and ., background left clear. Eyes are set
// on top at their true spots, and a soft dark rim goes round the outline so a
// figure stands out from a ground of much its own colour.
//
// Detail: a figure keeps its size in the world; detail 2 gives it twice the
// characters across and down, 3 three times.
window.KA = window.KA || {};

KA.fig = (() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
  const norm = ([x, y, z]) => { const l = len(x, y, z) || 1; return [x / l, y / l, z / l]; };

  // ---------- the camera ----------
  // The map draws a plane point (x, y) at screen (x − y, (x + y) / 2). A height z
  // rises by KZ screen pixels per unit; the camera looks along −V.
  const KZ = Math.sqrt(1.5);
  const V = norm([KZ, KZ, 1]);
  const LEFT = norm([-1, 1, 0]), TOWARD = norm([1, 1, 0]);
  const LIGHT = norm([0.5 * LEFT[0] + 0.3 * TOWARD[0], 0.5 * LEFT[1] + 0.3 * TOWARD[1], 0.8]);
  // Screen offset (game pixels) of a point in world space round the figure's feet.
  const project = (x, y, z) => [x - y, (x + y) / 2 - KZ * z];

  // ---------- shapes (signed distances) ----------
  // An ellipsoid (Inigo Quilez's bound).
  function ellipsoid(c, r) {
    return (x, y, z) => {
      const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
      const k0 = len(px, py, pz), k1 = len(px / r[0], py / r[1], pz / r[2]) || 1e-6;
      return k0 * (k0 - 1) / k1;
    };
  }
  // A capsule from a (radius ra) to b (radius rb).
  function capsule(a, b, ra, rb) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], bb = bx * bx + by * by + bz * bz || 1e-9;
    return (x, y, z) => {
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      const t = clamp((px * bx + py * by + pz * bz) / bb, 0, 1);
      return len(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
    };
  }
  // A chain of capsules along a quadratic curve; the last `tipFrom` share is the tip part.
  function chain(p0, c, p1, r0, r1, n = 6) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1], u * u * p0[2] + 2 * u * t * c[2] + t * t * p1[2], r0 + (r1 - r0) * t]);
    }
    return pts.map((p, i) => i < n && capsule(p, pts[i + 1], p[3], pts[i + 1][3])).filter(Boolean);
  }
  // A shape of the model: { d: distance function, part, blend (smooth-join width, 0 for a hard edge) }.
  const shape = (d, part, blend = 0) => ({ d, part, blend });

  // The model's distance and the part nearest the point.
  function scene(shapes, x, y, z) {
    let d = 1e9, part = '', best = 1e9;
    for (const s of shapes) {
      const di = s.d(x, y, z);
      if (di < best) { best = di; part = s.part; }
      if (s.blend > 0 && d < 1e8) {
        const h = clamp(0.5 + 0.5 * (di - d) / s.blend, 0, 1);
        d = di + (d - di) * h - s.blend * h * (1 - h);
      } else if (di < d) d = di;
    }
    return { d, part };
  }

  // ---------- colour ----------
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const shade = (c, k) => c.map(v => clamp(v * k, 0, 255));
  const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  function rand(seed, a, b, c = 0) {
    let h = 2166136261 ^ seed;
    h = Math.imul(h ^ (a + 1013), 16777619); h = Math.imul(h ^ (b + 7919), 16777619); h = Math.imul(h ^ (c + 3571), 16777619);
    h ^= h >>> 13; h = Math.imul(h, 2246822507); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  // Smooth 3D patches about s units across.
  function patch(seed, x, y, z, s) {
    const X = x / s + 64, Y = y / s + 64, Z = z / s + 64, x0 = Math.floor(X), y0 = Math.floor(Y), z0 = Math.floor(Z);
    const f = t => t * t * (3 - 2 * t), fx = f(X - x0), fy = f(Y - y0), fz = f(Z - z0);
    const r = (i, j, k) => rand(seed, x0 + i, y0 + j, z0 + k);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(r(0, 0, 0), r(1, 0, 0), fx), l(r(0, 1, 0), r(1, 1, 0), fx), fy), l(l(r(0, 0, 1), r(1, 0, 1), fx), l(r(0, 1, 1), r(1, 1, 1), fx), fy), fz);
  }

  // ---------- characters (the sheet's legend) ----------
  function glyphFor(base, L, r) {
    // By brightness, so shading reads as bands of denser characters, with a little jitter.
    const pick = s => s[clamp(Math.floor((L * 1.1 - 0.15 + (r - 0.5) * 0.25) * s.length), 0, s.length - 1)];
    if (L < 0.2) return pick('.:');
    const y = lum(base), warm = base[0] - base[2];
    if (y > 0.68) return pick(':%#@');
    if (y < 0.28) return pick(':=#H');
    if (warm > 70 && base[0] > 150) return pick('oO08');
    return pick('=%$&8');
  }

  // ---------- drawing a model ----------
  // model = { shapes, eyes: [{ p: [x, y, z], col: [r,g,b], shut }], paint(part, x, y, z) → [r,g,b],
  //           glyph?(part) → a character for special parts, seed }
  // box = { x0, y0, w, h } in game pixels round the feet; detail = characters per map character.
  // heading turns the model on the ground (radians, plane space). Returns { w, h, cells }.
  const CELL = [4, 8]; // the map's character, in game pixels
  function render(model, box, detail, heading) {
    const cw = CELL[0] / detail, ch = CELL[1] / detail;
    const W = Math.round(box.w / cw), H = Math.round(box.h / ch);
    const cs = Math.cos(heading), sn = Math.sin(heading);
    // world → model space
    const local = (x, y, z) => [x * cs + y * sn, -x * sn + y * cs, z];
    const shapes = model.shapes, seed = model.seed | 0;
    const cells = new Array(W * H).fill(null), depth = new Float32Array(W * H).fill(-1e9);
    const T0 = 160, T1 = -60;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const sx = box.x0 + (i + 0.5) * cw, sy = box.y0 + (j + 0.5) * ch;
        // the ground point under this cell, then up the ray toward the camera
        const gx = sy + sx / 2, gy = sy - sx / 2;
        let t = T0, tEnd = T1, hit = null;
        if (model.bound) {
          // Only march where the ray passes through the figure's bounding sphere.
          const { z: bz, r: br } = model.bound, cx = -gx, cy = -gy, cz = bz;
          const tm = cx * V[0] + cy * V[1] + cz * V[2], d2 = cx * cx + cy * cy + cz * cz - tm * tm;
          if (d2 > br * br) continue;
          const half = Math.sqrt(br * br - d2);
          t = tm + half; tEnd = tm - half;
        }
        for (let n = 0; n < 64 && t > tEnd; n++) {
          const wx = gx + V[0] * t, wy = gy + V[1] * t, wz = V[2] * t;
          if (wz < -2) break;
          const [x, y, z] = local(wx, wy, wz);
          const s = scene(shapes, x, y, z);
          if (s.d < 0.25) { hit = { x, y, z, part: s.part, t }; break; }
          t -= Math.max(s.d, 0.35);
        }
        if (!hit) continue;
        // the surface's slope, from the distance field
        const e = 0.35, { x, y, z } = hit;
        const nx = scene(shapes, x + e, y, z).d - scene(shapes, x - e, y, z).d;
        const ny = scene(shapes, x, y + e, z).d - scene(shapes, x, y - e, z).d;
        const nz = scene(shapes, x, y, z + e).d - scene(shapes, x, y, z - e).d;
        const nl = len(nx, ny, nz) || 1;
        // back to world space for the light
        const wnx = (nx * cs - ny * sn) / nl, wny = (nx * sn + ny * cs) / nl, wnz = nz / nl;
        const diff = Math.max(0, wnx * LIGHT[0] + wny * LIGHT[1] + wnz * LIGHT[2]);
        const facing = Math.max(0, wnx * V[0] + wny * V[1] + wnz * V[2]);
        const r = rand(seed + 5, i, j);
        const L = clamp((0.22 + 0.78 * diff) * (0.75 + 0.25 * facing) * (0.92 + 0.16 * r), 0.05, 1.1);
        const base = model.paint(hit.part, x, y, z);
        const g = (model.glyph && model.glyph(hit.part)) || glyphFor(base, L, rand(seed + 17, i, j));
        cells[j * W + i] = { g, L, fg: mix(shade(base, 0.62 + 0.5 * L), [255, 250, 240], 0.06), bg: mix(shade(base, 0.42 + 0.3 * L), [60, 38, 22], 0.3) };
        depth[j * W + i] = hit.t;
      }
    }
    // Eyes on top, where they can be seen: the cell over each eye, if the model
    // there is the eye's own surface (not a paw or the far side of the head).
    for (const eye of model.eyes || []) {
      const c = Math.cos(-heading), s = Math.sin(-heading);
      const [ex, ey, ez] = eye.p, wx = ex * c + ey * s, wy = -ex * s + ey * c;
      const [px, py] = project(wx, wy, ez);
      const i = Math.floor((px - box.x0) / cw), j = Math.floor((py - box.y0) / ch);
      if (i < 0 || i >= W || j < 0 || j >= H || !cells[j * W + i]) continue;
      const eyeT = ez / V[2];                          // how far up its cell's ray the eye sits
      if (eyeT < depth[j * W + i] - 3) continue;       // something is in front of it
      if (eye.size) {
        // A dark eye a few characters across (the travelers' big eyes): left as
        // the figure's dark backing, so it reads as a dark eye in a light face.
        const ri = Math.max(0, Math.round(eye.size * 0.5 / cw - 0.5)), rj = Math.max(0, Math.round(eye.size * 0.7 / ch - 0.5));
        for (let dj = -rj; dj <= rj; dj++) for (let di = -ri; di <= ri; di++) {
          const k = (j + dj) * W + i + di;
          if (i + di < 0 || i + di >= W || j + dj < 0 || j + dj >= H || !cells[k]) continue;
          cells[k] = { g: '', L: 0, fg: null, bg: [0, 0, 0], a: 1.2, eye: true };
        }
        continue;
      }
      cells[j * W + i] = eye.shut
        ? { g: '-', L: 0.2, fg: [58, 36, 24], bg: cells[j * W + i].bg }
        : { g: 'o', L: 1, fg: eye.col || [40, 28, 20], bg: [24, 16, 10] };
    }
    return finish(cells, W, H);
  }

  // Outlines and the dark rim, for a finished grid of cells.
  function finish(cells, W, H) {
    // Outline characters on the silhouette, by which side is open (ASCII-art edges).
    const solid = cells.map(Boolean);
    const open = (x, y) => (x < 0 || x >= W || y < 0 || y >= H || !solid[y * W + x] ? 1 : 0);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const cell = cells[j * W + i];
      if (!cell || cell.g === 'o' || cell.g === '-') continue;
      const l = open(i - 1, j), r = open(i + 1, j), u = open(i, j - 1), d = open(i, j + 1);
      if (!(l || r || u || d)) continue;
      let e = null;
      if (u && !d && (l || r)) e = l ? '/' : '\\';
      else if (d && !u && (l || r)) e = l ? '\\' : '/';
      else if (u && !d) e = '-';
      else if (d && !u) e = '_';
      else if (l || r) e = '|';
      if (e) cell.edge = e;
    }
    // The soft dark rim.
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (solid[j * W + i]) continue;
      let near = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const x = i + dx, y = j + dy;
        if (x >= 0 && x < W && y >= 0 && y < H && solid[y * W + x]) near += dx && dy ? 1 : 2;
      }
      if (near) cells[j * W + i] = { g: '', L: 0, fg: null, bg: [16, 10, 5], a: near >= 2 ? 0.5 : 0.26 };
    }
    return { w: W, h: H, cells };
  }

  // Paints rendered cells into a canvas of pxW × pxH pixels, as text: a dark
  // backing behind the figure (a terminal's black, so it reads over the map),
  // then each cell's character in its colour. Dark fur is lifted enough to show.
  const INK = [14, 11, 9];
  function paintCanvas(art, pxW, pxH, font, back = 0.34, tall = 0.95) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(pxW)); cv.height = Math.max(1, Math.round(pxH));
    const g = cv.getContext('2d'), cw = cv.width / art.w, ch = cv.height / art.h;
    const fs = Math.min(ch * tall, cw / 0.56);
    g.font = `800 ${Math.max(3, Math.round(fs))}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const css = ([r, gg, b], a) => (a == null ? `rgb(${r | 0},${gg | 0},${b | 0})` : `rgba(${r | 0},${gg | 0},${b | 0},${a})`);
    const lift = c => { const y = lum(c); return y >= 0.42 ? c : mix(c, [176, 168, 160], (0.42 - y) / 0.42 * 0.75); };
    for (let j = 0; j < art.h; j++) for (let i = 0; i < art.w; i++) {
      const cell = art.cells[j * art.w + i];
      if (!cell) continue;
      const x = Math.floor(i * cw), y = Math.floor(j * ch), w = Math.floor((i + 1) * cw) - x, h = Math.floor((j + 1) * ch) - y;
      g.fillStyle = cell.fg ? css(mix(INK, cell.fg, back), 0.9) : css(INK, cell.a * 0.7);
      g.fillRect(x, y, w, h);
      if (!cell.fg) continue;
      g.fillStyle = css(cell.edge ? mix(lift(cell.fg), [255, 244, 220], 0.15) : lift(cell.fg));
      g.fillText(cell.edge || cell.g, x + w / 2, y + h * 0.56);
    }
    return cv;
  }

  return { clamp, KZ, project, ellipsoid, capsule, chain, shape, hex, mix, shade, lum, rand, patch, scene, glyphFor, finish, render, paintCanvas };
})();
