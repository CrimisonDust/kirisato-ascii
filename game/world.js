// The world: the game's map files (data/maps), the glyph cells made from the
// paintings by tools/sync-maps.mjs (data/glyphs), the game's collision and
// exits, and drawing the cells.
window.KA = window.KA || {};

KA.world = (() => {
  const fromScreen = (x, y) => [y + x * 0.5, y - x * 0.5]; // projection.gd from_screen
  let glyphs = null; // data/glyphs.json
  const maps = {};   // id -> map row (clearing.gd _load_map)
  const order = [];
  const regions = [];
  const props = [];
  let ready = null;

  async function getJson(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return r.json();
  }
  async function getCells(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  }

  function load() {
    if (!ready) ready = (async () => {
      const [g, index] = await Promise.all([getJson('data/glyphs.json'), getJson('data/maps/index.json')]);
      glyphs = g;
      const rows = await Promise.all(index.map(id => Promise.all([getJson(`data/maps/${id}.json`), getCells(`data/glyphs/${id}.bin`)])));
      rows.forEach(([data, bytes], i) => addMap(index[i], data, bytes));
      return glyphs;
    })();
    return ready;
  }

  // scripts/world/clearing.gd _load_map: map files are in the painting's pixels;
  // every point goes through the inverse projection into the one world plane.
  function addMap(id, data, bytes) {
    const origin = data.image.origin.map(Number), scale = +data.image.scale, size = data.image.size.map(Number);
    const pt = (px, py) => fromScreen(origin[0] + px * scale, origin[1] + py * scale);
    const poly = list => list.filter(v => Array.isArray(v) && v.length >= 2).map(v => pt(+v[0], +v[1]));
    const row = {
      id, name: String(data.name || id), origin, scale, size,
      screenRect: [origin[0], origin[1], size[0] * scale, size[1] * scale],
      walkable: [], blocked: [], spawns: {}, exits: [], areas: [], gates: {},
    };
    for (const p of data.walkable || []) if (Array.isArray(p)) row.walkable.push(poly(p));
    for (const gate of data.gates || []) {
      const open = gate.open !== false, polygon = poly(gate.polygon);
      row.gates[gate.id] = { id: gate.id, open, polygon };
      if (!open) row.blocked.push(polygon);
    }
    for (const wall of data.blocked || []) row.blocked.push(poly(wall.polygon));
    for (const region of data.regions || []) {
      const polygon = poly(region.polygon);
      regions.push({ id: String(region.id), name: String(region.name), area: boundsArea(polygon), polygon, mapId: id });
    }
    for (const prop of data.props || []) {
      const radius = +((prop.collision || {}).radius ?? prop.radius ?? 0);
      props.push({ id: String(prop.id), point: pt(prop.point[0], prop.point[1]), radius, mapId: id });
    }
    for (const [key, v] of Object.entries(data.spawns || {})) row.spawns[key] = pt(v[0], v[1]);
    for (const exit of data.exits || []) {
      row.exits.push({ id: String(exit.id), polygon: poly(exit.polygon), targetMap: String(exit.target_map), targetSpawn: String(exit.target_spawn), gate: String(exit.gate || '') });
    }
    for (const area of data.discovery_areas || []) row.areas.push({ id: String(area.id), polygon: poly(area.polygon) });

    // Glyph cells.
    const meta = glyphs.maps[id];
    const n = meta.cols * meta.rows;
    if (bytes.length !== n * 6) throw new Error(`glyphs/${id}.bin has the wrong size`);
    // Colours come as three planes, each row stored as differences from the cell to its left.
    const planes = [0, 1, 2].map(p => {
      const out = new Uint8Array(n);
      for (let r = 0; r < meta.rows; r++) {
        let v = 0;
        for (let c = 0, i = r * meta.cols; c < meta.cols; c++, i++) { v = (v + bytes[p * n + i]) & 255; out[i] = v; }
      }
      return out;
    });
    row.cells = {
      cols: meta.cols, rows: meta.rows, stamps: meta.stamps,
      R: planes[0], G: planes[1], B: planes[2], chr: bytes.subarray(n * 3, n * 4),
      kind: bytes.subarray(n * 4, n * 5), stamp: bytes.subarray(n * 5, n * 6),
    };
    // Which cells move: 1 water, 2 leaves and grass (see motionOf).
    row.cells.motion = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const m = motionAt(row.cells, i);
      row.cells.motion[i] = m === 'water' ? 1 : m === 'leaf' ? 2 : 0;
    }
    maps[id] = row;
    order.push(id);
  }

  function boundsArea(polygon) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of polygon) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return (x1 - x0) * (y1 - y0);
  }
  // Geometry2D.is_point_in_polygon (even-odd).
  function inPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  // ---------- clearing.gd ----------
  function mapAt(x, y) {
    if (!isFinite(x) || !isFinite(y)) return '';
    const [sx, sy] = KA.iso.toScreen(x, y);
    for (const id of order) {
      const [rx, ry, rw, rh] = maps[id].screenRect;
      if (sx >= rx && sy >= ry && sx < rx + rw && sy < ry + rh) return id; // Rect2.has_point
    }
    return '';
  }
  function standableIn(row, x, y) {
    if (!row.walkable.some(p => inPoly(x, y, p))) return false;
    return !row.blocked.some(p => inPoly(x, y, p));
  }
  const OFFSETS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
  function canStand(x, y) {
    const id = mapAt(x, y);
    if (!id) return false;
    const row = maps[id], R = KA.rules.playerRadius;
    for (const [ox, oy] of OFFSETS) if (!standableIn(row, x + ox * R, y + oy * R)) return false;
    for (const p of props) {
      if (p.mapId !== id) continue;
      if (p.radius > 0 && Math.hypot(x - p.point[0], y - p.point[1]) < R + p.radius) return false;
    }
    return true;
  }
  // Small substeps so a big step can't tunnel; each axis tried alone so you slide along walls.
  function move(x, y, dx, dy) {
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 6));
    const sx = dx / count, sy = dy / count;
    for (let i = 0; i < count; i++) {
      if (canStand(x + sx, y + sy)) { x += sx; y += sy; }
      else {
        if (canStand(x + sx, y)) x += sx;
        if (canStand(x, y + sy)) y += sy;
      }
    }
    return [x, y];
  }
  function spawn(mapId, key) {
    const row = maps[mapId];
    return row && row.spawns[key] ? row.spawns[key].slice() : null;
  }
  function exitAt(x, y) {
    const id = mapAt(x, y);
    if (!id) return null;
    const row = maps[id];
    for (const exit of row.exits) {
      if (exit.gate && !(row.gates[exit.gate] && row.gates[exit.gate].open)) continue;
      if (inPoly(x, y, exit.polygon)) return exit;
    }
    return null;
  }
  function areaAt(x, y) {
    const id = mapAt(x, y);
    if (!id) return '';
    const hit = maps[id].areas.find(a => inPoly(x, y, a.polygon));
    return hit ? hit.id : '';
  }
  // clearing.gd live_region_name: the smallest region you're in, except that the
  // arrival, work yard and shrine terrace areas prefer the work yard or shrine.
  function regionName(x, y) {
    const candidates = regions.filter(r => inPoly(x, y, r.polygon));
    if (!candidates.length) return '';
    if (['arrival', 'work_yard', 'shrine_terrace'].includes(areaAt(x, y))) {
      for (const r of candidates) if (r.id === 'work_yard' || r.id === 'shrine') return r.name;
    }
    let best = null;
    for (const r of candidates) if (!best || r.area < best.area) best = r;
    return best.name;
  }

  // ---------- the glyph grid ----------
  // Cell of a screen point on a map's grid.
  function cellOf(mapId, sx, sy) {
    const row = maps[mapId], [cw, ch] = glyphs.cell;
    return [Math.floor((sx - row.origin[0]) / cw), Math.floor((sy - row.origin[1]) / ch)];
  }

  function hash(x, y) {
    let h = (x * 374761393 + y * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  const cache = new Map();
  function colour(r, g, b) {
    r = r < 0 ? 0 : r > 255 ? 255 : r | 0; g = g < 0 ? 0 : g > 255 ? 255 : g | 0; b = b < 0 ? 0 : b > 255 ? 255 : b | 0;
    const k = (r << 16) | (g << 8) | b;
    let s = cache.get(k);
    if (!s) { s = `rgb(${r},${g},${b})`; if (cache.size > 60000) cache.clear(); cache.set(k, s); }
    return s;
  }
  // The Autumn Trail colours: a dim "ink" fills the cell, the character is the lit colour.
  const TINT = [0.89, 0.93, 0.92];

  // Character masks for the current cell size: how much of each pixel a character covers.
  // Drawing the map as pixels from these is far faster than drawing text cell by cell.
  let masks = null, maskKey = '';
  function makeMasks(cw, ch, font) {
    const key = cw + 'x' + ch + ' ' + font;
    if (key === maskKey) return;
    maskKey = key;
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff';
    masks = [...glyphs.charset].map(chr => {
      x.clearRect(0, 0, cw, ch);
      if (chr !== ' ') x.fillText(chr, cw / 2, ch / 2);
      const d = x.getImageData(0, 0, cw, ch).data, m = new Float32Array(cw * ch);
      for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] / 255;
      return m;
    });
  }

  // Paints one cell into an RGBA pixel buffer (data, w pixels wide) at (x, y), cw×ch pixels:
  // a dim "ink" fill with the character in the lit colour, the Autumn Trail way.
  // gust (0..1) lifts and leans foliage; wave (when given) animates water.
  const BG = [11, 16, 14];
  function paintCell(data, w, row, mc, mr, x, y, cw, ch, gust, wave) {
    const cells = row.cells;
    let i = -1, k = 0;
    if (mc >= 0 && mr >= 0 && mc < cells.cols && mr < cells.rows) { i = mr * cells.cols + mc; k = cells.kind[i]; }
    if (k === 0) {
      for (let j = 0; j < ch; j++) {
        let o = ((y + j) * w + x) * 4;
        for (let q = 0; q < cw; q++, o += 4) { data[o] = BG[0]; data[o + 1] = BG[1]; data[o + 2] = BG[2]; data[o + 3] = 255; }
      }
      return;
    }
    const r = cells.R[i] * TINT[0], g = cells.G[i] * TINT[1], b = cells.B[i] * TINT[2];
    let sym = cells.chr[i];
    let lift = 1.3, inkF = 0.62;
    if (gust) {
      lift += gust * 0.25; inkF += gust * 0.08;
      if (k === 2 && gust > 0.4 && hash(mc, mr) > 0.6) sym = 12; // some leaves lean with it
    }
    let glint = 0;
    if (wave !== undefined) {
      sym = wave > 0.55 ? 15 : wave > -0.15 ? 3 : (hash(mc, mr) > 0.5 ? 0 : 1); // ~ - . ,
      glint = wave > 0.8 ? 36 : 0;
    }
    const ir = r * inkF, ig = g * inkF, ib = b * inkF;
    const dr = r * lift + 20 + glint - ir, dg = g * lift + 22 + glint - ig, db = b * lift + 19 + glint - ib;
    const m = masks[sym];
    for (let j = 0; j < ch; j++) {
      let o = ((y + j) * w + x) * 4, p = j * cw;
      for (let q = 0; q < cw; q++, o += 4, p++) {
        const a = m[p];
        data[o] = ir + dr * a; data[o + 1] = ig + dg * a; data[o + 2] = ib + db * a; data[o + 3] = 255;
      }
    }
  }

  // Draws one cell at (x, y) on ctx, w×h device pixels, as text (kept for testing).
  function drawCell(ctx, row, mc, mr, x, y, w, h, gust, wave) {
    const cells = row.cells;
    if (mc < 0 || mr < 0 || mc >= cells.cols || mr >= cells.rows) return false;
    const i = mr * cells.cols + mc, k = cells.kind[i];
    if (k === 0) return false;
    const r = cells.R[i] * TINT[0], g = cells.G[i] * TINT[1], b = cells.B[i] * TINT[2];
    let sym = cells.chr[i];
    // Brighter ink than the Autumn Trail's 0.43: our cells are bigger, so the
    // painting's colour has to carry the picture and the characters add texture.
    let lift = 1.3, inkF = 0.62;
    if (gust) {
      lift += gust * 0.25; inkF += gust * 0.08;
      if (k === 2 && gust > 0.4 && hash(mc, mr) > 0.6) sym = 12; // some leaves lean with it
    }
    let glint = 0;
    if (wave !== undefined) {
      sym = wave > 0.55 ? 15 : wave > -0.15 ? 3 : (hash(mc, mr) > 0.5 ? 0 : 1); // ~ - . ,
      glint = wave > 0.8 ? 36 : 0;
      lift = 1.3;
    }
    ctx.fillStyle = colour(r * inkF, g * inkF, b * inkF);
    ctx.fillRect(x, y, w, h);
    if (sym === 16) return true; // a blank
    ctx.fillStyle = colour(r * lift + 20 + glint, g * lift + 22 + glint, b * lift + 19 + glint);
    ctx.fillText(glyphs.charset[sym], x + w / 2, y + h / 2);
    return true;
  }

  // How animated a cell is: 'water', 'leaf' (sways in the gust) or ''.
  function motionOf(row, mc, mr) {
    const cells = row.cells;
    if (mc < 0 || mr < 0 || mc >= cells.cols || mr >= cells.rows) return '';
    return motionAt(cells, mr * cells.cols + mc);
  }
  function motionAt(cells, i) {
    const k = cells.kind[i];
    if (k === 3) return 'water';
    // Leaves and grass: greenish or autumn-coloured cells, not stone or path.
    const r = cells.R[i], g = cells.G[i], b = cells.B[i];
    const leafy = (g > b + 25 && g >= r * 0.75) || (r > g + 50 && r > b + 60);
    return (k === 2 || k === 1) && leafy ? 'leaf' : '';
  }

  // True when a standing sprite covers this cell and stands in front of a point at screen y.
  function inFront(row, mc, mr, screenY) {
    const cells = row.cells;
    if (mc < 0 || mr < 0 || mc >= cells.cols || mr >= cells.rows) return false;
    const s = cells.stamp[mr * cells.cols + mc];
    return s > 0 && cells.stamps[s - 1].baseY > screenY;
  }

  return {
    load, mapAt, canStand, move, spawn, exitAt, regionName, areaAt, cellOf, drawCell, paintCell, makeMasks, motionOf, inFront,
    get glyphs() { return glyphs; }, get maps() { return maps; },
  };
})();
