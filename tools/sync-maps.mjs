// Turns the game's painted maps into glyph maps, the way Yasu's Autumn Trail
// glyph demo turns art into characters: each cell takes the painting's colour,
// a character from a brightness ramp, and a stroke where the painting has an edge.
//
//   node tools/sync-maps.mjs [--repo ../catsofkirisato] [--commit origin/codex/map-ea-wip]
//
// It only reads the game repo (with `git show`), never writes to it.
// Output:
//   data/maps/*.json      the game's own map files, copied as they are
//   data/glyphs.json      the glyph grid for each map, and where it came from
//   data/glyphs/<id>.bin  the cells (deflated): colour, character, kind, standing sprite
//   data/glyphs/<id>-things.bin  each standing sprite on its own, and the painting behind it, so build mode can move it
//   data/glyphs/title.bin the title painting, as glyphs
//   data/glyphs/portrait-mugi.bin  Mugi's portrait, as colours (needs ffmpeg)
//   data/game/*.json      the game's cat, item and gathering data (cats, rhythm, nap spots, items, bag…), copied as it is
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { decodePng, usedRect, encodePngRgb } from './png.mjs';
import { NATURE, NATURE_SOURCE, RESOURCE_ART, SITE_SHADOW, SCENERY_SOURCE } from './art-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
const repo = path.resolve(ROOT, args.repo || '../catsofkirisato');
const commit = args.commit || 'origin/feature-taming-map-ea';

const show = p => execFileSync('git', ['-C', repo, 'show', `${commit}:${p.replace(/^res:\/\//, '')}`], { maxBuffer: 1 << 30 });
const text = p => show(p).toString('utf8').replace(/^﻿/, '');
const json = p => JSON.parse(text(p));
const fullCommit = execFileSync('git', ['-C', repo, 'rev-parse', commit]).toString().trim();
const version = (text('project.godot').match(/config\/version="([^"]+)"/) || [])[1] || '?';
const protocol = +((text('scripts/network/session.gd').match(/const PROTOCOL(?:_VERSION)?\s*:?=\s*(\d+)/) || [])[1] || 0);

// Files whose rules the page copies by hand. If one changes, the sync says "rules behind".
const RULE_FILES = ['scripts/world/clearing.gd', 'scripts/world/projection.gd', 'scripts/world/nature.gd', 'scripts/world/scenery.gd', 'scripts/bootstrap.gd', 'scripts/network/session.gd',
  // Step 4: the cats' routine, ported by hand to game/cats.js.
  'scripts/server/cat_sanctuary.gd', 'scripts/server/cats/cat_needs.gd', 'scripts/server/cats/cat_brain.gd', 'scripts/server/cats/cat_spots.gd',
  'scripts/server/cats/cat_social.gd', 'scripts/server/cats/cat_record.gd', 'scripts/server/cats/cat_rules.gd',
  // Step 5: gathering and the bag, ported by hand to game/gather.js.
  'scripts/server/gathering.gd', 'scripts/server/item_registry.gd', 'scripts/server/player_inventory.gd', 'scripts/server/new_world.gd',
  'scripts/player/traveler_animation.gd', 'web/inventory.js',
  // Step 6: stations, the shrine and cats at work, ported by hand to game/stations.js and game/cats.js.
  'scripts/server/shrine/stations.gd', 'scripts/server/shrine/shrine.gd', 'scripts/server/cats/cat_jobs.gd',
  'scripts/server/hearth_activity.gd', 'scripts/world/station_visual.gd', 'scripts/world/cat_station.gd', 'web/station.js',
  // Step 7: wild cats, taming, bonding, orders, the journal and the Action Log, ported by hand
  // to game/cats.js, game/journal.js and game/log.js.
  'scripts/server/cats/cat_bonding.gd', 'scripts/server/cats/cat_orders.gd',
  'scripts/server/cats/cat_knowledge.gd', 'scripts/server/cats/cat_dialogue.gd', 'scripts/server/world_state.gd',
  'scripts/server/exploration.gd', 'scripts/world/journal_map.gd', 'scripts/server/roster_query.gd', 'scripts/server/action_log.gd',
  'web/journal.js', 'web/overlay.js', 'web/action_log.js',
  // The 0.17 taming, wild cats' own ways and the ~ console, ported by hand to game/taming.js, game/wild.js and game/console.js.
  'scripts/server/cats/cat_taming.gd', 'scripts/server/cats/cat_wild.gd', 'scripts/server/dev_console.gd', 'web/console.js'];
// Step 4: the game's own data for the cats, copied as it is into data/game/.
const DATA_FILES = ['data/world.json', 'data/cats/cats.json', 'data/cats/rhythm.json', 'data/cats/activities.json', 'data/cats/social.json',
  'data/cats/traits.json', 'data/cats/authored.json', 'data/regions/nap_spots.json',
  // Step 5: items, gathering, the bag and a new world's starting stock.
  'data/items.json', 'data/gathering.json', 'data/inventory.json', 'data/new_world.json',
  // Step 6: the stations, Odori's shrine and the cats' jobs.
  'data/stations.json', 'data/shrines/odori.json', 'data/cats/jobs.json',
  // Step 7: the cats' lines, the journal's map page and landmarks, and the Action Log's events.
  'data/cats/dialogue.json', 'data/cats/dialogue_rules.json', 'data/journal-map.json', 'data/exploration.json',
  'data/log_events.json', 'data/debug.json',
  // The 0.17 taming, and what wild cats do.
  'data/cats/taming.json', 'data/cats/wild_behavior.json'];
const ruleHashes = Object.fromEntries(RULE_FILES.map(f => [f, execFileSync('git', ['-C', repo, 'rev-parse', `${commit}:${f}`]).toString().trim()]));

// One character cell, in game screen pixels. A monospace cell is about twice as tall as wide.
// 4×8 keeps the paintings' detail at the game's own view (1280×720 game pixels).
const CW = 4, CH = 8;
const CHARSET = '.,:-=+*oxO#@/\\|~ ';
const RAMP = 12; // the first 12 are the brightness ramp
const SYM = { slash: 12, back: 13, bar: 14, dash: 3, blank: 16 }; // 16: the blank after the charset
const KINDS = { void: 0, ground: 1, foliage: 2, water: 3 };

const iso = (x, y) => [x - y, (x + y) / 2];
const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// The glyph rules, for one picture: col is its colour (RGB floats), W×H its size
// in pixels, scale how many game pixels one picture pixel covers. standable says
// whether a point (in picture pixels) is open ground; stampAt marks standing sprites.
function bakeCells(col, W, H, scale, standable, stampAt) {
  const cols = Math.ceil((W * scale) / CW), rows = Math.ceil((H * scale) / CH), n = cols * rows;
  const rgb = new Uint8Array(n * 3), chr = new Uint8Array(n), kind = new Uint8Array(n), stamp = new Uint8Array(n);
  const counts = [0, 0, 0, 0];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      // This cell's area in map pixels.
      const ax = (c * CW) / scale, ay = (r * CH) / scale, bw = CW / scale, bh = CH / scale;
      if (ax >= W || ay >= H) continue;
      const SX = 4, SY = 6;
      let R = 0, G = 0, B = 0, cnt = 0, L = 0, Rt = 0, Tp = 0, Bt = 0, sum2 = 0;
      const votes = new Map();
      for (let j = 0; j < SY; j++) {
        for (let k = 0; k < SX; k++) {
          const px = Math.min(W - 1, Math.floor(ax + ((k + 0.5) / SX) * bw)), py = Math.min(H - 1, Math.floor(ay + ((j + 0.5) / SY) * bh));
          const o = (py * W + px) * 3, l = lum(col[o], col[o + 1], col[o + 2]);
          R += col[o]; G += col[o + 1]; B += col[o + 2]; cnt++; sum2 += l * l;
          if (k < SX / 2) L += l; else Rt += l;
          if (j < SY / 2) Tp += l; else Bt += l;
          const s = stampAt[py * W + px];
          if (s) votes.set(s, (votes.get(s) || 0) + 1);
        }
      }
      R /= cnt; G /= cnt; B /= cnt;
      const half = cnt / 2;
      const dx = (Rt - L) / half, dy = (Bt - Tp) / half;
      const value = lum(R, G, B), grain = hash(c, r);
      const detail = Math.sqrt(Math.max(0, sum2 / cnt - ((L + Rt) / cnt) ** 2)); // how busy the painting is here
      const cx = ax + bw / 2, cy = ay + bh / 2;
      const water = G > R + 45 && B > R + 45 && G + B > 250 && !standable(cx, cy);
      const k = water ? KINDS.water : standable(cx, cy) ? KINDS.ground : KINDS.foliage;
      // The Autumn Trail rule: brightness picks from the ramp, with a little grain;
      // an edge in the painting becomes a stroke along it. Open ground stays calm,
      // like the clip's paths: plain ground gets dots, textured ground light marks.
      let sym = Math.floor(Math.min(RAMP - 1, Math.max(0, value * 12.6 + (grain - 0.45) * 2.6)));
      if (k === KINDS.ground) {
        sym = detail < 0.045 ? [0, 1, 2, SYM.blank, SYM.blank][Math.floor(grain * 5)]
          : Math.floor(Math.min(6, Math.max(0, detail * 40 + (grain - 0.5) * 2.5)));
      }
      if (Math.abs(dx) + Math.abs(dy) > 0.22) {
        sym = Math.abs(dx) > Math.abs(dy) * 2.2 ? SYM.bar : Math.abs(dy) > Math.abs(dx) * 2.2 ? SYM.dash : dx * dy > 0 ? SYM.slash : SYM.back;
      } else if (k === KINDS.foliage && grain > 0.62 && value > 0.21 && G >= R * 0.8) {
        sym = grain > 0.84 ? SYM.bar : grain > 0.69 ? SYM.slash : SYM.back; // grass and leaves
      }
      rgb[i * 3] = Math.round(R); rgb[i * 3 + 1] = Math.round(G); rgb[i * 3 + 2] = Math.round(B);
      chr[i] = sym; kind[i] = k; counts[k]++;
      let best = 0, most = cnt / 3;
      for (const [s, v] of votes) if (v > most) { best = s; most = v; }
      stamp[i] = best;
    }
  }
  // Packed small: colours rounded to steps of 4 (too fine to see), stored as three
  // planes, each row as differences from the cell to its left. Then the characters,
  // kinds and standing sprites. game/world.js undoes this.
  const planes = new Uint8Array(n * 3);
  for (let p = 0; p < 3; p++) {
    for (let r = 0; r < rows; r++) {
      let prev = 0;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, v = Math.min(252, Math.round(rgb[i * 3 + p] / 4) * 4);
        planes[p * n + i] = (v - prev) & 255;
        prev = v;
      }
    }
  }
  const body = zlib.deflateSync(Buffer.concat([planes, chr, kind, stamp]), { level: 9 });
  return { cols, rows, body, rgb, counts, chr, kind, stamp };
}

// Crim's fixes to the map that the test server doesn't have yet. Each is used only
// while the game's file still has the old numbers, so it steps aside once the
// server has its own. The copied map file stays as the game has it.
//   lantern-a: about three times too big, with its foot on the cliff (fixed in
//   the game's 0.17 taming + maps branch, commit fa0ec1a).
const FIXES = {
  shrine_hollow: [{ id: 'lantern-a', was: { point: [700, 350], draw_scale: 1 }, now: { point: [758, 450], draw_scale: 0.35 } }],
};

const index = json('data/maps/index.json');
const manifest = json('assets/maps/placeholder/props/props_manifest.json');
const env = json('data/environment_art.json');
const images = new Map();
const img = p => { if (!images.has(p)) images.set(p, decodePng(show(p))); return images.get(p); };

fs.mkdirSync(path.join(ROOT, 'data/maps'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'data/glyphs'), { recursive: true });
// The step-2 draft (old art) is replaced by this.
for (const old of ['data/map.json', 'data/map.bin']) fs.rmSync(path.join(ROOT, old), { force: true });

console.log(`Game ${version} (protocol ${protocol}) at ${fullCommit.slice(0, 7)}`);
const out = {
  source: { version, protocol, commit: fullCommit, ref: commit, ruleFiles: ruleHashes, artRulesFrom: [NATURE_SOURCE, SCENERY_SOURCE] },
  cell: [CW, CH], charset: CHARSET, kinds: KINDS, maps: {},
};
fs.writeFileSync(path.join(ROOT, 'data/maps/index.json'), text('data/maps/index.json'));

for (const id of index) {
  const raw = text(`data/maps/${id}.json`);
  fs.writeFileSync(path.join(ROOT, `data/maps/${id}.json`), raw);
  const map = JSON.parse(raw), fixed = [];
  for (const f of FIXES[id] || []) {
    const p = (map.props || []).find(q => q.id === f.id);
    if (!p || JSON.stringify(p.point) !== JSON.stringify(f.was.point) || +(p.draw_scale ?? 1) !== f.was.draw_scale) continue;
    Object.assign(p, f.now);
    fixed.push({ id: f.id, ...f.now });
  }
  const bg = img(map.image.path);
  const W = bg.width, H = bg.height, scale = +map.image.scale, [ox, oy] = map.image.origin.map(Number);

  // The picture the game shows: the painting, then sprites standing on it.
  const col = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) { col[i * 3] = bg.data[i * 4]; col[i * 3 + 1] = bg.data[i * 4 + 1]; col[i * 3 + 2] = bg.data[i * 4 + 2]; }
  const stampAt = new Uint8Array(W * H);
  const stamps = [];

  // Paint a sprite: t is the image, rect the part used, (x, y) its top-left in map pixels, s its scale.
  function paint(t, rect, x, y, s, opacity, stamp) {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.ceil(x + rect.w * s)), y1 = Math.min(H, Math.ceil(y + rect.h * s));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        // Average the source pixels that fall in this map pixel.
        const sx0 = (px - x) / s, sy0 = (py - y) / s, step = Math.max(1, Math.round(1 / s));
        let r = 0, g = 0, b = 0, a = 0, n = 0;
        for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) {
          const u = Math.floor(rect.x + sx0 + i * (1 / s) / step), v = Math.floor(rect.y + sy0 + j * (1 / s) / step);
          n++;
          if (u < rect.x || v < rect.y || u >= rect.x + rect.w || v >= rect.y + rect.h) continue;
          const o = (v * t.width + u) * 4, al = t.data[o + 3] / 255;
          r += t.data[o] * al; g += t.data[o + 1] * al; b += t.data[o + 2] * al; a += al;
        }
        if (a <= 0) continue;
        const k = py * W + px, cov = (a / n) * opacity;
        col[k * 3] = col[k * 3] * (1 - cov) + (r / a) * cov;
        col[k * 3 + 1] = col[k * 3 + 1] * (1 - cov) + (g / a) * cov;
        col[k * 3 + 2] = col[k * 3 + 2] * (1 - cov) + (b / a) * cov;
        if (stamp && cov > 0.5) stampAt[k] = stamp;
      }
    }
  }

  // bootstrap.gd: props the painting doesn't include are sprites from props_manifest.json,
  // anchored at base_point and scaled by draw_scale (in this map's pixels).
  const standing = [];
  for (const p of map.props || []) {
    if (p.painted !== false || !manifest[p.sprite]) continue;
    standing.push({ y: p.point[1], id: p.id, draw() {
      const def = manifest[p.sprite], t = img(`assets/maps/placeholder/${def.file}`);
      const s = +(p.draw_scale ?? 1);
      stamps.push({ id: p.id, baseY: oy + p.point[1] * scale });
      paint(t, { x: 0, y: 0, w: t.width, h: t.height }, p.point[0] - def.base_point[0] * s, p.point[1] - def.base_point[1] * s, s, 1, stamps.length);
    } });
  }
  // environment_art.json decorations that land on this map (nature.gd: cropped, scaled to height, anchored at the foot).
  const ground = [];
  for (const d of env.decorations || []) {
    const [sx, sy] = iso(d.point[0], d.point[1]);
    const mx = (sx - ox) / scale, my = (sy - oy) / scale;
    if (mx < 0 || my < 0 || mx >= W || my >= H) continue;
    const draw = stamp => {
      const [file, ax, ay] = NATURE[d.art];
      const t = img(file);
      if (!t.used) t.used = usedRect(t);
      const s = d.height / t.used.h / scale;
      if (stamp) stamps.push({ id: `decor-${d.art}`, baseY: sy });
      paint(t, t.used, mx + (t.used.x - ax * t.width) * s, my + (t.used.y - ay * t.height) * s, s, d.opacity ?? 1, stamp ? stamps.length : 0);
    };
    if (d.ground) ground.push({ y: my, draw: () => draw(false) });
    else standing.push({ y: my, draw: () => draw(true) });
  }
  // scenery.gd: each pick-up site is a soft shadow with its resource art standing on it.
  for (const site of map.sites || []) {
    const art = RESOURCE_ART[site.kind];
    if (!art) continue;
    const [mx, my] = site.point;
    standing.push({ y: my, draw() {
      const rx = SITE_SHADOW.radius / scale, ry = rx * SITE_SHADOW.ratio, [sr, sg, sb, sa] = SITE_SHADOW.rgba;
      for (let py = Math.floor(my - ry); py <= Math.ceil(my + ry); py++) for (let px = Math.floor(mx - rx); px <= Math.ceil(mx + rx); px++) {
        if (px < 0 || py < 0 || px >= W || py >= H || ((px - mx) / rx) ** 2 + ((py - my) / ry) ** 2 > 1) continue;
        const k = (py * W + px) * 3;
        col[k] = col[k] * (1 - sa) + sr * sa; col[k + 1] = col[k + 1] * (1 - sa) + sg * sa; col[k + 2] = col[k + 2] * (1 - sa) + sb * sa;
      }
      const [file, ax, ay] = NATURE[art[0]];
      const t = img(file);
      if (!t.used) t.used = usedRect(t);
      const s = art[1] / t.used.h / scale;
      stamps.push({ id: site.id, baseY: oy + my * scale });
      paint(t, t.used, mx + (t.used.x - ax * t.width) * s, my + (t.used.y - ay * t.height) * s, s, 1, stamps.length);
    } });
  }
  for (const g of ground.sort((a, b) => a.y - b.y)) g.draw();
  const bare = col.slice();
  for (const s of standing.sort((a, b) => a.y - b.y)) s.draw();
  if (stamps.length > 255) throw new Error(`${id}: too many standing sprites`);

  // Where you can stand (for choosing ground or foliage strokes).
  const walk = map.walkable || [];
  const walls = [...(map.blocked || []).map(b => b.polygon), ...(map.gates || []).filter(g => g.open === false).map(g => g.polygon)];
  const standable = (x, y) => walk.some(p => inPoly(x, y, p)) && !walls.some(p => inPoly(x, y, p));

  // ---------- glyph cells ----------
  const { cols, rows, body, rgb, counts } = bakeCells(col, W, H, scale, standable, stampAt);

  fs.writeFileSync(path.join(ROOT, `data/glyphs/${id}.bin`), body);
  out.maps[id] = { cols, rows, stamps: stamps.slice() };
  if (fixed.length) out.maps[id].fixes = fixed;

  // Build mode (ASCII only) moves things about on the map with the stations. For
  // each standing sprite: the box of cells it changes, the bare painting there
  // (R, G, B, character, kind), then the sprite alone on it (the same, and 1 where it stands).
  if ((map.stations || []).length) {
    const plain = bakeCells(bare, W, H, scale, standable, new Uint8Array(W * H)), parts = [], boxes = [];
    standing.forEach(s => {
      col.set(bare); stampAt.fill(0); stamps.length = 0;
      s.draw();
      const one = bakeCells(col, W, H, scale, standable, stampAt), n = cols * rows;
      let c0 = cols, r0 = rows, c1 = 0, r1 = 0;
      for (let i = 0; i < n; i++) {
        if (one.rgb[i * 3] === plain.rgb[i * 3] && one.rgb[i * 3 + 1] === plain.rgb[i * 3 + 1] && one.rgb[i * 3 + 2] === plain.rgb[i * 3 + 2] && !one.stamp[i]) continue;
        const c = i % cols, r = (i / cols) | 0;
        c0 = Math.min(c0, c); c1 = Math.max(c1, c + 1); r0 = Math.min(r0, r); r1 = Math.max(r1, r + 1);
      }
      const w = Math.max(0, c1 - c0), h = Math.max(0, r1 - r0), box = Buffer.alloc(w * h * 11);
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
        const i = (r + r0) * cols + c + c0, k = r * w + c;
        [plain, one].forEach((b, q) => {
          for (let p = 0; p < 3; p++) box[(q * 5 + p) * w * h + k] = Math.min(252, Math.round(b.rgb[i * 3 + p] / 4) * 4);
          box[(q * 5 + 3) * w * h + k] = b.chr[i]; box[(q * 5 + 4) * w * h + k] = b.kind[i];
        });
        box[10 * w * h + k] = one.stamp[i] ? 1 : 0;
      }
      boxes.push([c0, r0, w, h]); parts.push(box);
    });
    const things = zlib.deflateSync(Buffer.concat(parts), { level: 9 });
    fs.writeFileSync(path.join(ROOT, `data/glyphs/${id}-things.bin`), things);
    out.maps[id].things = { painting: execFileSync('git', ['-C', repo, 'rev-parse', `${commit}:${map.image.path.replace(/^res:\/\//, '')}`]).toString().trim(), boxes };
    console.log(`  ${id}: ${parts.length} movable sprites, ${(things.length / 1024).toFixed(0)} KB`);
  }
  console.log(`  ${id}: ${cols}×${rows} cells, ${stamps.length} standing sprites, ${(body.length / 1024).toFixed(0)} KB` +
    ` (ground ${counts[1]}, foliage ${counts[2]}, water ${counts[3]})`);
  if (args.preview) {
    fs.mkdirSync(path.resolve(args.preview), { recursive: true });
    fs.writeFileSync(path.resolve(args.preview, `${id}.png`), encodePngRgb(cols, rows, rgb));
  }
}
// ---------- the title painting ----------
// The game's title screen (web/title-art): the original painting, with the
// interface cleanup plate only inside the menu's footprint, as the game does, so
// the painted menu is gone and the logo stays. The page draws its own menu there.
{
  const prov = json('web/title-art/provenance.json');
  const orig = decodePng(show('web/title-art/' + prov.source_file));
  const clean = decodePng(show('web/title-art/' + prov.cleanup_file));
  const W = orig.width, H = orig.height;
  const menu = prov.masks.menu;
  const mx0 = Math.min(...menu.map(p => p[0])), mx1 = Math.max(...menu.map(p => p[0]));
  const my0 = Math.min(...menu.map(p => p[1])), my1 = Math.max(...menu.map(p => p[1]));
  const col = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inMenu = x >= mx0 && x < mx1 && y >= my0 && y < my1 && x < clean.width;
      const src = inMenu ? clean : orig, o = (y * src.width + x) * 4, i = (y * W + x) * 3;
      col[i] = src.data[o]; col[i + 1] = src.data[o + 1]; col[i + 2] = src.data[o + 2];
    }
  }
  const { cols, rows, body, rgb } = bakeCells(col, W, H, 1, () => false, new Uint8Array(W * H));
  fs.writeFileSync(path.join(ROOT, 'data/glyphs/title.bin'), body);
  out.title = { cols, rows, size: [W, H], menu: [mx0, my0, mx1, my1] };
  console.log(`  title: ${cols}×${rows} cells, ${(body.length / 1024).toFixed(0)} KB`);
  if (args.preview) fs.writeFileSync(path.resolve(args.preview, 'title.png'), encodePngRgb(cols, rows, rgb));
}

// ---------- the journal's map page ----------
// The test server's early-access journal map (data/journal-map.json pages.map_ea,
// assets/maps/placeholder/journal/journal_map_ea.png), as glyphs, for the
// journal's Map tab. Its own pixel size is kept so the page's anchors still fit.
{
  const page = json('data/journal-map.json').pages.map_ea;
  const img = decodePng(show('assets/maps/placeholder/journal/' + path.basename(page.image)));
  const W = img.width, H = img.height;
  const col = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) { col[i * 3] = img.data[i * 4]; col[i * 3 + 1] = img.data[i * 4 + 1]; col[i * 3 + 2] = img.data[i * 4 + 2]; }
  // The page is drawn smaller than its pixels: one character covers 8×16 page pixels.
  const { cols, rows, body, rgb } = bakeCells(col, W, H, 0.5, () => false, new Uint8Array(W * H));
  fs.writeFileSync(path.join(ROOT, 'data/glyphs/journal-map.bin'), body);
  out.journalMap = { cols, rows, size: [W, H], scale: 0.5 };
  console.log(`  journal map: ${cols}×${rows} cells, ${(body.length / 1024).toFixed(0)} KB`);
  if (args.preview) fs.writeFileSync(path.resolve(args.preview, 'journal-map.png'), encodePngRgb(cols, rows, rgb));
}

// ---------- Mugi's portrait ----------
// The portrait on the game's cat overlay (data/portrait_rigs.json), eyes open and
// shut, as a small grid of colours; game/portrait.js picks the characters. It's a
// webp, which Node can't read, so ffmpeg does; without ffmpeg the last one is kept.
{
  const rig = json('data/portrait_rigs.json').rigs.p001, W = rig.width, H = rig.height, COLS = 60, ROWS = Math.round(COLS * H / W / 1.45);
  const file = path.join(ROOT, 'data/glyphs/portrait-mugi.bin');
  let open = null;
  try { open = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], { input: show('web/' + rig.sources.idle), maxBuffer: 1 << 30 }); }
  catch (e) { console.log('  portrait: kept as it was (ffmpeg is needed to read it)'); }
  if (open && open.length !== W * H * 4) throw new Error('portrait: unexpected size');
  if (open) {
    const shut = Buffer.from(open);
    for (const fix of rig.closed_eye_repairs) {
      const lid = decodePng(show('web/' + fix.file)), [x0, y0, w, h] = fix.region;
      for (let y = 0; y < Math.min(h, lid.height); y++) for (let x = 0; x < Math.min(w, lid.width); x++) {
        const a = (y * lid.width + x) * 4, b = ((y0 + y) * W + x0 + x) * 4, k = lid.data[a + 3] / 255;
        for (let i = 0; i < 3; i++) shut[b + i] = lid.data[a + i] * k + shut[b + i] * (1 - k);
      }
    }
    const body = Buffer.alloc(COLS * ROWS * 4 * 2);
    [open, shut].forEach((src, f) => {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        let R = 0, G = 0, B = 0, A = 0, cover = 0, n = 0;
        for (let y = Math.floor(r * H / ROWS); y < Math.floor((r + 1) * H / ROWS); y++) for (let x = Math.floor(c * W / COLS); x < Math.floor((c + 1) * W / COLS); x++) {
          // Round the eyes the dark lines count for more, so lids and pupils survive the shrinking.
          const o = (y * W + x) * 4, eye = rig.eye_regions.some(([x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1);
          const a = src[o + 3] * (eye ? 1 + 8 * (1 - lum(src[o], src[o + 1], src[o + 2])) ** 3 : 1);
          R += src[o] * a; G += src[o + 1] * a; B += src[o + 2] * a; A += a; cover += src[o + 3]; n++;
        }
        const o = (f * ROWS * COLS + r * COLS + c) * 4;
        if (A) { body[o] = R / A; body[o + 1] = G / A; body[o + 2] = B / A; }
        body[o + 3] = cover / n;
      }
    });
    fs.writeFileSync(file, body);
    console.log(`  portrait: ${COLS}×${ROWS} cells, ${(body.length / 1024).toFixed(0)} KB`);
  }
  if (fs.existsSync(file)) out.portraitMugi = { cols: COLS, rows: ROWS };
}

// ---------- the cats' data ----------
fs.mkdirSync(path.join(ROOT, 'data/game'), { recursive: true });
out.data = {};
for (const f of DATA_FILES) {
  const name = path.basename(f);
  fs.writeFileSync(path.join(ROOT, 'data/game', name), text(f));
  out.data[name] = f;
}
console.log(`  data: ${DATA_FILES.length} files copied to data/game/`);

fs.writeFileSync(path.join(ROOT, 'data/glyphs.json'), JSON.stringify(out, null, 1) + '\n');
console.log('Wrote data/maps/, data/glyphs.json, data/glyphs/ and data/game/.');
