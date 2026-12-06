// Building (ASCII only): the one part of this game that isn't copied from the
// :8444 test server. Crim asked to try base building here first (2026-12-06);
// the roadmap's M10 "Comfort you build" is the idea behind it: beds and cushions
// you place yourself, so you choose where the cats nap. Players build, cats
// don't, and it's a home for the cats, not a village.
//   - Open from the start while it's being tested (S.anytime). With that off
//     (Dev in the menu), it opens once Odori's shrine reaches level 1. Pieces go on a grid of tiles
//     (32 plane units, the same grid cats find their way on) in Shrine Hollow.
//   - A piece costs wood, stone or herbs: your bag first, then shared storage.
//     Taking it back puts everything it cost in your bag. Moving is free.
//   - Cushions and beds are nap spots, a little comfier than the ground ones
//     (nap_spots.json: 1.2 to 1.4), so cats pick them (cats.js chooseSpot).
//   - Cats come to play at toys. A cat tower has two perches and a mat, and a
//     shelter keeps three cats under its roof.
//   - What's already on the map moves too (things.js), for free: a station or
//     the shrine once it's repaired, anything else right away.
//   - A layout file holds what you've built and moved, without the materials.
//   - Lanterns, pots and fences are solid. One that would cut anything off (a
//     station, a pick-up, a way out, a nap spot, a cat, you) can't go there.
// The numbers here are this game's own, so they live here and not in data/,
// which the nightly check owns.
window.KA = window.KA || {};

KA.build = (() => {
  const W = KA.world, TH = KA.things, T = 32, MAP = 'shrine_hollow', MAX = 200;
  const PIECES = {
    cushion: { name: 'Straw cushion', does: 'A nap spot for one cat', cost: { wood: 1, herbs: 3 }, size: 1, looks: 4, look: 'Color', flat: true, nap: { comfort: 1.6, quiet: 0.9, slots: [[0, 0]] } },
    bed: { name: 'Big cat bed', does: 'A nap spot for three cats', cost: { wood: 8, herbs: 6 }, size: 2, looks: 4, look: 'Color', flat: true, nap: { comfort: 1.6, quiet: 0.4, slots: [[-11, -11], [13, -5], [-5, 13]] } },
    lantern: { name: 'Stone lantern', does: 'Glows', cost: { stone: 6 }, size: 1, looks: 2, look: 'Turn', solid: 12 },
    fence: { name: 'Fence', does: 'Blocks the way; joins up', cost: { wood: 1 }, size: 1, looks: 2, look: 'Turn', solid: 12, paint: true },
    stones: { name: 'Stepping stones', does: 'Walk right over them', cost: { stone: 1 }, size: 1, looks: 4, look: 'Turn', flat: true, paint: true },
    pot: { name: 'Flower pot', does: 'Pretty', cost: { stone: 1, herbs: 2 }, size: 1, looks: 4, look: 'Color', solid: 9 },
    yarn: { name: 'Yarn ball', does: 'Cats come and play', cost: { herbs: 3 }, size: 1, looks: 4, look: 'Color', flat: true, toy: true },
    feather: { name: 'Feather toy', does: 'Cats come and play', cost: { wood: 1, herbs: 2 }, size: 1, looks: 4, look: 'Color', toy: true },
    // posts: the tiles of a big piece that block the way. perch: how high up its post a nap slot is.
    tower: { name: 'Cat tower', does: 'Two perches and a mat', cost: { wood: 10, herbs: 4 }, size: 2, looks: 4, look: 'Color', mat: true, solid: 10, posts: [[0, 0]], nap: { comfort: 1.7, quiet: 0.7, slots: [[16, 16], [16, -16], [-16, 16]], perch: [null, [0, 0, 50], [-11, 11, 25]] } },
    shelter: { name: 'Shelter', does: 'A roof over three cats', cost: { wood: 20, stone: 6 }, size: 3, looks: 4, look: 'Color', mat: true, solid: 8, posts: [[0, 0], [2, 0], [0, 2]], nap: { comfort: 1.7, quiet: 1.3, slots: [[32, 2], [2, 32], [0, 0]] } },
  };
  const ORDER = Object.keys(PIECES);
  // version goes up with every change, so drawings know when to look again.
  const S = { pieces: [], next: 1, version: 0, anytime: true, off: false };

  const G = () => KA.gather, C = () => KA.cats, ST = () => KA.stations;
  const def = type => PIECES[type];
  const get = id => S.pieces.find(p => p.id === id) || null;
  const unlocked = () => S.anytime || ST().shrineLevel() >= 1;

  // ---------- tiles ----------
  // A tile's middle is (gx·32, gy·32). A big piece starts at (gx, gy) and
  // covers the tiles after it.
  function tiles(type, gx, gy) {
    const n = def(type).size, out = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out.push([gx + x, gy + y]);
    return out;
  }
  const posts = (type, gx, gy) => (!def(type).solid ? [] : def(type).posts ? def(type).posts.map(([x, y]) => [gx + x, gy + y]) : tiles(type, gx, gy));
  const middle = (type, gx, gy) => { const o = (def(type).size - 1) / 2; return [(gx + o) * T, (gy + o) * T]; };
  const tileFor = (type, x, y) => { const o = type ? (def(type).size - 1) / 2 : 0; return [Math.round(x / T - o), Math.round(y / T - o)]; };
  const pieceOn = (gx, gy) => S.pieces.find(p => tiles(p.type, p.gx, p.gy).some(([x, y]) => x === gx && y === gy)) || null;
  const slots = (type, gx, gy) => { const [x, y] = middle(type, gx, gy); return (def(type).nap ? def(type).nap.slots : []).map(([a, b]) => [x + a, y + b]); };

  // ---------- where a piece fits ----------
  // What to keep clear of. The maps can change with a sync, so it's read from
  // them once per page, not written down here.
  // Moving something on the map starts them again.
  let around = null, mapVersion = -1;
  function places() {
    if (mapVersion !== TH.state.version) { mapVersion = TH.state.version; around = null; openBase = null; grounds.clear(); }
    if (around) return around;
    const D = C().data, row = W.maps[MAP], here = p => !!p && W.mapAt(p[0], p[1]) === MAP;
    const naps = [];
    for (const s of [...D.nap_spots.spots, ...D.nap_spots.fallbacks]) {
      const p = W.resolve(s.position);
      for (const [a, b] of s.slot_offsets || [[0, 0]]) if (here(p)) naps.push([p[0] + +a, p[1] + +b]);
    }
    const mid = poly => [poly.reduce((t, p) => t + p[0], 0) / poly.length, poly.reduce((t, p) => t + p[1], 0) / poly.length];
    around = {
      stations: W.stations.filter(s => s.mapId === MAP).map(s => ({ type: s.type, point: s.point, name: ST().def(s.type) ? ST().def(s.type).label : 'station' })),
      cache: [W.resolve(D.cats.cache_point)].filter(here),
      sites: W.sites.filter(s => s.mapId === MAP).map(s => s.point), siteIds: W.sites.filter(s => s.mapId === MAP).map(s => s.id),
      spawns: Object.values(row.spawns),
      exits: row.exits.map(e => ({ polygon: e.polygon, point: mid(e.polygon) })),
      naps,
      roam: [D.activities.home_point, ...Object.values(D.activities.roaming_points).flat(), ...D.cats.sightings, ...D.cats.homes].map(p => W.resolve(p)).filter(here),
      shrine: W.props.filter(p => p.mapId === MAP && p.id === ST().data.odori.shrines.odori.prop_id).map(p => p.point),
    };
    return around;
  }
  const far = (a, x, y, d) => Math.hypot(a[0] - x, a[1] - y) >= d;

  // The ground itself, the same until something on the map moves.
  const grounds = new Map();
  function ground(type, gx, gy) {
    places();
    const key = `${type}|${gx}|${gy}`;
    let why = grounds.get(key);
    if (why === undefined) { why = groundCheck(type, gx, gy); grounds.set(key, why); }
    return why;
  }
  function groundCheck(type, gx, gy) {
    const d = def(type), P = places(), paving = type === 'stones';
    for (const [tx, ty] of tiles(type, gx, gy)) {
      const x = tx * T, y = ty * T;
      if (W.mapAt(x, y) !== MAP || !(d.nap ? W.baseNav(x, y) : W.baseStand(x, y))) return 'No room there.';
      const st = P.stations.find(s => !far(s.point, x, y, 44));
      if (st) return `Too close to the ${st.name.toLowerCase()}.`;
      if (P.cache.some(p => !far(p, x, y, 36))) return 'Too close to the trail cache.';
      if (P.sites.some(p => !far(p, x, y, 32))) return 'A pick-up grows there.';
      if (paving) continue;
      if (P.exits.some(e => [[0, 0], [48, 0], [-48, 0], [0, 48], [0, -48]].some(([a, b]) => W.inPoly(x + a, y + b, e.polygon)))) return "That's the way out.";
      if (P.spawns.some(p => !far(p, x, y, 40))) return 'Travelers arrive there.';
      if (P.naps.some(p => !far(p, x, y, 26))) return 'Cats like to nap there.';
    }
    if (slots(type, gx, gy).some(([x, y]) => !W.baseNav(x, y)) || (d.nap && !W.baseNav(...middle(type, gx, gy)))) return 'No room there.';
    return '';
  }

  // The cells of the cats' grid you can get to from the arrival path, with
  // these tiles closed. A diagonal step needs both its sides open, so four
  // directions are enough.
  function reach(closed) {
    const nav = W.navGrid(MAP), { w, h, base } = nav, seen = new Uint8Array(w * h), from = W.routeCell(nav, ...places().spawns[0], base);
    if (!from) return { nav, seen };
    const shut = new Set(closed.map(([x, y]) => (y - nav.y0) * w + x - nav.x0)), list = [from[1] * w + from[0]];
    seen[list[0]] = 1;
    while (list.length) {
      const i = list.pop(), x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= w * h || seen[j] || !base[j] || shut.has(j)) continue;
        seen[j] = 1; list.push(j);
      }
    }
    return { nav, seen };
  }
  const solids = (list, skip) => list.filter(p => p.id !== skip).flatMap(p => posts(p.type, p.gx, p.gy));
  // Can you still use the shrine from somewhere you can get to?
  // shut: what else is in the way, for a shrine that's being moved.
  const shrineOpen = ({ nav, seen }, p, shut = () => false) => {
    const d = +ST().data.odori.shrines.odori.interaction_radius - 6;
    for (let k = 0; k < 24; k++) {
      const x = p[0] + Math.cos(k * Math.PI / 12) * d, y = p[1] + Math.sin(k * Math.PI / 12) * d;
      if (!W.baseStand(x, y) || shut(x, y)) continue;
      const cx = Math.round(x / T) - nav.x0, cy = Math.round(y / T) - nav.y0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if (cx + a >= 0 && cx + a < nav.w && seen[(cy + b) * nav.w + cx + a] && !far([x, y], (cx + a + nav.x0) * T, (cy + b + nav.y0) * T, 36)) return true;
      }
    }
    return false;
  };
  let openBase = null;
  // Does everything that can be reached on the bare map stay reachable?
  function cutsOff(closed, extra, shrineToo = true) {
    const P = places(), now = reach(closed), nav = now.nav;
    if (!openBase) openBase = reach([]).seen;
    if (shrineToo && P.shrine.some(p => shrineOpen({ nav, seen: openBase }, p) && !shrineOpen(now, p))) return true;
    for (const p of [...P.stations.map(s => s.point), ...P.cache, ...P.sites, ...P.spawns, ...P.exits.map(e => e.point), ...P.naps, ...P.roam, ...extra]) {
      const c = W.routeCell(nav, p[0], p[1], nav.base);
      if (!c) continue;
      const i = c[1] * nav.w + c[0];
      if (openBase[i] && !now.seen[i]) return true;
    }
    return false;
  }

  // Why a piece can't go here, or ''. skip: the piece being moved. who: you and
  // the cats, as points (left out while a save is being opened).
  function fit(type, gx, gy, skip = 0, who = null) {
    const d = def(type), bad = ground(type, gx, gy);
    if (bad) return bad;
    const mine = tiles(type, gx, gy);
    if (S.pieces.some(p => p.id !== skip && tiles(p.type, p.gx, p.gy).some(([x, y]) => mine.some(m => m[0] === x && m[1] === y)))) return 'Something is already there.';
    const firm = posts(type, gx, gy);
    if (d.solid) {
      if (who && firm.some(([x, y]) => !far(who.you, x * T, y * T, 28))) return "You're standing there.";
      if (who && who.cats.some(c => firm.some(([x, y]) => !far(c, x * T, y * T, 30)))) return 'A cat is in the way.';
      const naps = S.pieces.filter(p => p.id !== skip && def(p.type).nap).flatMap(p => slots(p.type, p.gx, p.gy));
      if (cutsOff([...solids(S.pieces, skip), ...firm], [...naps, ...(who ? [who.you, ...who.cats] : [])])) return 'That would block the way.';
    }
    if (d.nap) {
      const { nav, seen } = reach([...solids(S.pieces, skip), ...firm]);
      if (mine.some(([x, y]) => !firm.some(q => q[0] === x && q[1] === y) && !seen[(y - nav.y0) * nav.w + x - nav.x0])) return "Cats couldn't get there.";
    }
    return '';
  }

  // ---------- moving what's on the map ----------
  // Why a thing has to stay where it is, or ''.
  function rooted(id) {
    const t = TH.get(id);
    if (!t) return "It's gone.";
    if (S.anytime) return '';
    if (t.station && ST().level(t.station) < 1) return `Repair the ${t.name.toLowerCase()} first.`;
    if (t.shrine && ST().shrineLevel() < 1) return "Raise Odori's shrine to level 1 first.";
    return '';
  }
  // Why the thing in your hand can't go (dc, dr) map cells from home, or ''.
  // Anything that only has looks can go anywhere on the map.
  function fitThing(id, dc, dr, who, size = TH.sizeOf(id)) {
    const t = TH.get(id), H = TH.homes(), d = TH.step(dc, dr), at = q => [q[0] + d[0], q[1] + d[1]], R = KA.rules.playerRadius, P = places();
    const row = W.maps[MAP], [gw, gh] = W.glyphs.cell;
    if (t.box) {
      const c = (t.box[0] + dc + t.box[2] / 2) * gw, y = t.baseY - row.origin[1] + dr * gh;
      if (c < 0 || c >= row.screenRect[2] || y < 0 || y > row.screenRect[3]) return "That's off the map.";
    }
    const spot = t.station ? H.stations[t.station] : t.site ? H.sites[t.site] : t.sort === 'cache' ? H.cache : null, point = spot && at(spot);
    const round = t.props.map(q => ({ at: at(H.props[q].point), r: H.props[q].radius * size / 100 })).filter(q => q.r > 0), walls = t.walls.map(q => TH.floor(q, !!(dc || dr)).map(at));
    if (!point && !round.length && !walls.length) return '';
    // The tiles it closes to the cats' paths.
    const closed = [], all = [...round.flatMap(q => [[q.at[0] - q.r - 60, q.at[1] - q.r - 60], [q.at[0] + q.r + 60, q.at[1] + q.r + 60]]), ...walls.flat()];
    const shuts = (x, y, near) => round.some(q => Math.hypot(x - q.at[0], y - q.at[1]) < R + q.r + near) || walls.some(w => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => W.inPoly(x + a * Math.max(R, near), y + b * Math.max(R, near), w)));
    if (all.length) {
      const xs = all.map(q => q[0]), ys = all.map(q => q[1]);
      for (let x = Math.floor(Math.min(...xs) / T) - 1; x <= Math.ceil(Math.max(...xs) / T) + 1; x++) for (let y = Math.floor(Math.min(...ys) / T) - 1; y <= Math.ceil(Math.max(...ys) / T) + 1; y++) if (shuts(x * T, y * T, 16)) closed.push([x, y]);
    }
    const others = [...P.stations.filter(s => s.type !== t.station), ...(t.sort === 'cache' ? [] : P.cache.map(q => ({ point: q, name: 'trail cache' }))), ...P.sites.filter((q, i) => P.siteIds[i] !== t.site).map(q => ({ point: q, name: 'pick-up' }))];
    const homeward = !dc && !dr; // the game's own places may sit as close as they like
    if (!homeward) {
      const hit = others.find(s => shuts(...s.point, 8) || (point && !far(s.point, ...point, 64)));
      if (hit) return `Too close to the ${hit.name.toLowerCase()}.`;
      if (P.exits.some(e => shuts(...e.point, 60) || (point && W.inPoly(...point, e.polygon)))) return "That's the way out.";
      if (P.spawns.some(q => shuts(...q, 24) || (point && !far(q, ...point, 40)))) return 'Travelers arrive there.';
    }
    if (point && !homeward && (W.mapAt(...point) !== MAP || !W.baseNav(...point))) return 'No room there.';
    for (const p of S.pieces) for (const [x, y] of tiles(p.type, p.gx, p.gy)) if (closed.some(q => q[0] === x && q[1] === y) || (point && !far(point, x * T, y * T, t.station ? 44 : 34))) return `Something you built is there.`;
    if (who && shuts(...who.you, 3)) return "You're standing there.";
    if (who && who.cats.some(q => W.mapAt(...q) === MAP && shuts(...q, 3))) return 'A cat is in the way.';
    const block = [...solids(S.pieces), ...closed];
    if (closed.length && cutsOff(block, [...S.pieces.filter(p => def(p.type).nap).flatMap(p => slots(p.type, p.gx, p.gy)), ...(who ? [who.you, ...who.cats] : [])], !t.shrine)) return 'That would block the way.';
    if (homeward) return '';
    const now = reach(block);
    if (t.shrine && !shrineOpen(now, at(H.props[t.props[0]].point), (x, y) => shuts(x, y, 0))) return "You couldn't get to it there.";
    if (point) { const c = W.routeCell(now.nav, ...point, now.nav.base); if (!c || !now.seen[c[1] * now.nav.w + c[0]]) return "You couldn't get to it there."; }
    return '';
  }
  function setThing(id, dc, dr, who) {
    const why = rooted(id) || fitThing(id, dc, dr, who);
    if (why) return why;
    TH.put(id, dc, dr);
    changed();
    return '';
  }
  // Bigger or smaller. The shrine, pick-ups and the trail cache keep their size.
  const sizable = id => { const t = TH.get(id); return !!t && !t.shrine && !t.site && t.sort !== 'cache'; };
  function resize(id, by, who) {
    const to = TH.SIZES[TH.SIZES.indexOf(TH.sizeOf(id)) + by], m = TH.spot(id) || { dc: 0, dr: 0 };
    if (!to) return by > 0 ? "That's as big as it goes." : "That's as small as it goes.";
    TH.hold(id);
    const why = fitThing(id, m.dc, m.dr, who, to);
    if (why) { TH.hold(''); return why; }
    TH.put(id, m.dc, m.dr, { size: to });
    changed();
    return '';
  }
  // Takes something off the map. What the game needs stays.
  const spare = id => sizable(id) && !TH.get(id).station;
  function remove(id) { const m = TH.spot(id) || { dc: 0, dr: 0 }; TH.put(id, m.dc, m.dr, { gone: true }); changed(); }
  const removed = () => TH.state.moved.filter(m => m.gone);
  // Brings the last thing taken away back where it stood.
  function bringBack(who) {
    const m = removed().at(-1);
    if (!m) return 'Nothing to bring back.';
    TH.hold(m.id);
    const why = fitThing(m.id, m.dc, m.dr, who);
    if (why) { TH.hold(''); return why; }
    TH.put(m.id, m.dc, m.dr, { gone: false });
    changed();
    return '';
  }
  // Puts a thing back where the game has it, at its own size.
  function thingHome(id, who) {
    const t = TH.get(id);
    if (!t) return "It's gone.";
    if (t.sort !== 'cut') {
      TH.hold(id);
      const why = fitThing(id, 0, 0, who, 100);
      if (why) { TH.hold(''); return why; }
    }
    TH.goHome(id);
    changed();
    return '';
  }

  // ---------- layouts ----------
  const LAYOUT = 'kirisato-ascii-layout';
  // For a person or Claude reading the file: the same layout in the game map's
  // own pixels. Opening a layout doesn't use this part.
  function forTheMap() {
    const row = W.maps[MAP], px = (x, y) => KA.iso.toScreen(x, y).map((v, i) => Math.round((v - row.origin[i]) / row.scale));
    const src = W.glyphs.source;
    return {
      about: "Changes to Shrine Hollow made in Kirisato ASCII's build mode. To change the game's map to match: shift each moved thing by move_by (from and to are where its foot stands), make it size_percent of its size now if that's given, take it out if it says removed, all along with the rows named in moves_with_it, and fill in what it leaves behind. Things that are part of the painting need repainting there; outline is the area to lift. Built pieces are new: they aren't in the game yet.",
      units: 'pixels of the painting, the same as the points in the map file; x goes right, y goes down',
      map_file: `data/maps/${MAP}.json`, painting_file: `assets/maps/placeholder/backgrounds/${MAP}.png`, painting_size: row.size, game_version: src.version, game_commit: src.commit,
      ...(W.glyphs.maps[MAP].fixes ? { already_fixed_here: W.glyphs.maps[MAP].fixes, about_the_fixes: "Kirisato ASCII already draws these props with these values instead of the map file's. The moves below start from them." } : {}),
      moved: TH.describe(),
      built: S.pieces.map(p => ({ piece: def(p.type).name, at: px(...middle(p.type, p.gx, p.gy)), tiles: `${def(p.type).size}x${def(p.type).size}`, look: p.look, does: def(p.type).does })),
    };
  }
  const layout = () => ({ format: LAYOUT, version: 2, for_the_map: forTheMap(), painting: TH.PAINTING, pieces: S.pieces.map(({ type, gx, gy, look }) => ({ type, gx, gy, look })), moved: TH.save() });
  function checkLayout(d) {
    if (!d || typeof d !== 'object' || d.format !== LAYOUT) return "That file isn't a Kirisato ASCII layout.";
    if (d.version !== 1 && d.version !== 2) return 'That layout is from a newer version of this page. Reload the page and try again.';
    return Array.isArray(d.pieces) && check({ next: d.pieces.length + 1, pieces: d.pieces.map((p, i) => ({ ...p, id: i + 1 })), moved: d.moved, painting: d.painting }) ? '' : "That layout can't be read.";
  }
  // Changes the hollow into a layout, as far as your materials go. What's the
  // same stays put (cats and all); the rest comes back to your bag first.
  function openLayout(d, who) {
    const bad = checkLayout(d);
    if (bad) return { why: bad };
    if (d.version === 1) d = { ...d, moved: TH.smallLantern(d.moved) };
    if (!unlocked()) return { why: "Building opens once Odori's shrine reaches level 1." };
    const same = (a, b) => a.type === b.type && a.gx === b.gx && a.gy === b.gy, want = d.pieces.filter(p => !S.pieces.some(q => same(p, q)));
    for (const p of [...S.pieces]) if (!d.pieces.some(q => same(p, q))) takeBack(p.id);
    for (const p of S.pieces) { const q = d.pieces.find(v => same(p, v)); if (q) p.look = q.look; }
    const asIs = (a, b) => a.id === b.id && a.dc === b.dc && a.dr === b.dr && JSON.stringify(a.poly) === JSON.stringify(b.poly) && !!a.flat === !!b.flat && a.size === b.size && !!a.gone === !!b.gone;
    for (const m of TH.save()) if (!d.moved.some(q => asIs(m, q))) thingHome(m.id, who);
    let stuck = 0, done = 0;
    for (const m of d.moved) {
      if (TH.save().some(q => asIs(m, q))) continue;
      if (m.poly) {
        const made = d.painting === TH.PAINTING ? TH.lasso(m.poly) : {};
        if (!made.id) { stuck++; continue; }
        TH.hold(made.id); TH.put(made.id, m.dc, m.dr, { size: m.size || 100, gone: m.gone });
        if (m.flat) TH.flip(made.id);
        continue;
      }
      const t = TH.get(m.id);
      if (!t || (t.sort === 'painted' && d.painting !== TH.PAINTING)) { stuck++; continue; }
      TH.hold(m.id);
      if ((m.gone && !spare(m.id)) || (m.size && !sizable(m.id)) || rooted(m.id) || (!m.gone && fitThing(m.id, m.dc, m.dr, who, m.size || 100))) { TH.hold(''); stuck++; continue; }
      TH.put(m.id, m.dc, m.dr, { size: m.size || 100, gone: m.gone });
    }
    const need = {};
    for (const p of want) {
      if (!place(p.type, p.gx, p.gy, p.look, who)) { done++; continue; }
      if (fit(p.type, p.gx, p.gy, 0, who)) { stuck++; continue; }
      for (const [item, n] of Object.entries(def(p.type).cost)) need[item] = (need[item] || 0) + n;
    }
    changed();
    const short = Object.entries(need).filter(([item, n]) => n > have(item)).map(([item, n]) => `${n - have(item)} more ${G().label(item).toLowerCase()}`);
    return { built: done, want: want.length, short, stuck };
  }

  // ---------- materials ----------
  const have = item => (G().state.bag[item] || 0) + (G().state.shared[item] || 0);
  const missing = type => Object.entries(def(type).cost).filter(([item, n]) => have(item) < n).map(([item, n]) => `${n - have(item)} more ${G().label(item).toLowerCase()}`);
  const costText = type => Object.entries(def(type).cost).map(([item, n]) => `${n} ${G().label(item).toLowerCase()}`).join(', ');
  function pay(type) {
    const { bag, shared } = G().state;
    for (const [item, n] of Object.entries(def(type).cost)) {
      const own = Math.min(n, bag[item] || 0);
      bag[item] -= own;
      shared[item] -= n - own;
    }
  }
  const refund = type => { for (const [item, n] of Object.entries(def(type).cost)) G().add(G().state.bag, item, n); };

  // ---------- building ----------
  function changed() {
    S.version++;
    W.setBuilt(S.pieces.flatMap(p => posts(p.type, p.gx, p.gy).map(([gx, gy]) => [gx, gy, def(p.type).solid])));
    if (C().state) C().state.routes = {}; // cats look for their way again
  }
  // Each of these gives back why not, or ''.
  function place(type, gx, gy, look, who) {
    if (!unlocked()) return "Building opens once Odori's shrine reaches level 1.";
    const why = fit(type, gx, gy, 0, who);
    if (why) return why;
    if (S.pieces.length >= MAX) return `That's all ${MAX} pieces. Take one back first.`;
    const need = missing(type);
    if (need.length) return `You need ${need.join(' and ')}.`;
    pay(type);
    S.pieces.push({ id: S.next++, type, gx, gy, look: look % def(type).looks });
    changed();
    return '';
  }
  const asleepOn = p => C().asleepAt(spotId(p.id));
  function busy(p) {
    const names = asleepOn(p);
    return names.length ? `${names.length > 2 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} asleep on it.` : '';
  }
  function move(id, gx, gy, who) {
    const p = get(id), why = !p ? "It's gone." : busy(p) || fit(p.type, gx, gy, id, who);
    if (why) return why;
    p.gx = gx; p.gy = gy;
    changed();
    if (def(p.type).nap) C().leaveSpot(spotId(id));
    return '';
  }
  function turn(id) { const p = get(id); if (!p) return; p.look = (p.look + 1) % def(p.type).looks; S.version++; }
  function takeBack(id) {
    const p = get(id), why = !p ? "It's gone." : busy(p);
    if (why) return why;
    S.pieces = S.pieces.filter(q => q !== p);
    refund(p.type);
    changed();
    if (def(p.type).nap) C().leaveSpot(spotId(id));
    return '';
  }
  // Which sides of a fence have another fence: 1 +x, 2 −x, 4 +y, 8 −y. On its
  // own it runs the way it's turned.
  function joins(p) {
    const at = (x, y) => S.pieces.some(q => q.type === 'fence' && q.id !== p.id && q.gx === x && q.gy === y);
    const m = (at(p.gx + 1, p.gy) ? 1 : 0) | (at(p.gx - 1, p.gy) ? 2 : 0) | (at(p.gx, p.gy + 1) ? 4 : 0) | (at(p.gx, p.gy - 1) ? 8 : 0);
    return m || (p.look % 2 ? 12 : 3);
  }

  // ---------- nap spots for the cats (the shape of nap_spots.json's rows) ----------
  const spotId = id => `built-${id}`;
  let napRows = [], napVersion = -1;
  function napSpots() {
    if (napVersion !== S.version) {
      napVersion = S.version;
      napRows = S.pieces.filter(p => def(p.type).nap).map(p => {
        const n = def(p.type).nap;
        return { id: spotId(p.id), region: 'shrine', position: middle(p.type, p.gx, p.gy), comfort: n.comfort, quiet: n.quiet, capacity: n.slots.length, slot_offsets: n.slots };
      });
    }
    return napRows;
  }

  // A cat asleep on a tower's perch: the post's foot and how high up it lies.
  function perch(spot, slot) {
    const p = get(+String(spot).slice(6)), up = p && def(p.type).nap && def(p.type).nap.perch;
    return up && up[slot] ? { x: p.gx * T + up[slot][0], y: p.gy * T + up[slot][1], z: up[slot][2], foot: [p.gx * T, p.gy * T] } : null;
  }
  // Where cats play: beside each toy.
  const toys = () => S.pieces.filter(p => def(p.type).toy).map(p => [p.gx * T, p.gy * T]);

  // ---------- a world ----------
  function start() { TH.start(); S.pieces = []; S.next = 1; changed(); }
  // Brings a save's pieces back. If a map has changed and one doesn't fit any
  // more, what it cost goes back in your bag. Gives back how many that was.
  function restore(data) {
    S.pieces = []; S.next = data.next;
    changed();
    let lost = TH.restore(data.moved, data.painting);
    for (const p of data.pieces) {
      if (fit(p.type, p.gx, p.gy)) { refund(p.type); lost++; } else S.pieces.push({ ...p });
    }
    changed();
    return lost;
  }
  const save = () => ({ next: S.next, pieces: S.pieces.map(p => ({ ...p })), painting: TH.PAINTING, moved: TH.save() });
  // Every piece known, whole, with its own number and its own ground. Anything
  // else is turned away, not patched.
  function check(data) {
    if (!data || typeof data !== 'object' || !Number.isInteger(data.next) || data.next < 1 || !Array.isArray(data.pieces) || data.pieces.length > MAX) return false;
    if (typeof data.painting !== 'string' || !TH.check(data.moved)) return false;
    const ids = new Set(), used = new Set();
    for (const p of data.pieces) {
      if (!p || typeof p !== 'object' || !Object.hasOwn(PIECES, p.type) || !Number.isInteger(p.id) || p.id < 1 || p.id >= data.next || ids.has(p.id)) return false;
      if (![p.gx, p.gy].every(v => Number.isInteger(v) && Math.abs(v) < 10000) || !Number.isInteger(p.look) || p.look < 0 || p.look >= def(p.type).looks) return false;
      ids.add(p.id);
      for (const t of tiles(p.type, p.gx, p.gy)) { if (used.has(t.join())) return false; used.add(t.join()); }
    }
    return true;
  }

  return {
    PIECES, ORDER, TILE: T, MAP, state: S, def, get, unlocked, tiles, middle, tileFor, pieceOn, ground, fit, have, missing, costText,
    place, move, turn, takeBack, busy, joins, napSpots, spotId, perch, toys, rooted, fitThing, setThing, thingHome, resize, sizable, remove, removed, spare, bringBack, layout, openLayout, start, restore, save, check,
  };
})();
