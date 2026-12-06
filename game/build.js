// Building (ASCII only): the one part of this game that isn't copied from the
// :8444 test server. Crim asked to try base building here first (2026-12-06);
// the roadmap's M10 "Comfort you build" is the idea behind it: beds and cushions
// you place yourself, so you choose where the cats nap. Players build, cats
// don't, and it's a home for the cats, not a village.
//   - Opens once Odori's shrine reaches level 1. Pieces go on a grid of tiles
//     (32 plane units, the same grid cats find their way on) in Shrine Hollow.
//   - A piece costs wood, stone or herbs: your bag first, then shared storage.
//     Taking it back puts everything it cost in your bag. Moving is free.
//   - Cushions and beds are nap spots, a little comfier than the ground ones
//     (nap_spots.json: 1.2 to 1.4), so cats pick them (cats.js chooseSpot).
//   - Lanterns, pots and fences are solid. One that would cut anything off (a
//     station, a pick-up, a way out, a nap spot, a cat, you) can't go there.
// The numbers here are this game's own, so they live here and not in data/,
// which the nightly check owns.
window.KA = window.KA || {};

KA.build = (() => {
  const W = KA.world, T = 32, MAP = 'shrine_hollow', MAX = 200;
  const PIECES = {
    cushion: { name: 'Straw cushion', does: 'A nap spot for one cat', cost: { wood: 1, herbs: 3 }, size: 1, looks: 4, look: 'Color', flat: true, nap: { comfort: 1.6, quiet: 0.9, slots: [[0, 0]] } },
    bed: { name: 'Big cat bed', does: 'A nap spot for three cats', cost: { wood: 8, herbs: 6 }, size: 2, looks: 4, look: 'Color', flat: true, nap: { comfort: 1.6, quiet: 0.4, slots: [[-11, -11], [13, -5], [-5, 13]] } },
    lantern: { name: 'Stone lantern', does: 'Glows', cost: { stone: 6 }, size: 1, looks: 2, look: 'Turn', solid: 12 },
    fence: { name: 'Fence', does: 'Blocks the way; joins up', cost: { wood: 1 }, size: 1, looks: 2, look: 'Turn', solid: 12, paint: true },
    stones: { name: 'Stepping stones', does: 'Walk right over them', cost: { stone: 1 }, size: 1, looks: 4, look: 'Turn', flat: true, paint: true },
    pot: { name: 'Flower pot', does: 'Pretty', cost: { stone: 1, herbs: 2 }, size: 1, looks: 4, look: 'Color', solid: 9 },
  };
  const ORDER = Object.keys(PIECES);
  // version goes up with every change, so drawings know when to look again.
  const S = { pieces: [], next: 1, version: 0, anytime: false };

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
  const middle = (type, gx, gy) => { const o = (def(type).size - 1) / 2; return [(gx + o) * T, (gy + o) * T]; };
  const tileFor = (type, x, y) => { const o = type ? (def(type).size - 1) / 2 : 0; return [Math.round(x / T - o), Math.round(y / T - o)]; };
  const pieceOn = (gx, gy) => S.pieces.find(p => tiles(p.type, p.gx, p.gy).some(([x, y]) => x === gx && y === gy)) || null;
  const slots = (type, gx, gy) => { const [x, y] = middle(type, gx, gy); return (def(type).nap ? def(type).nap.slots : []).map(([a, b]) => [x + a, y + b]); };

  // ---------- where a piece fits ----------
  // What to keep clear of. The maps can change with a sync, so it's read from
  // them once per page, not written down here.
  let around = null;
  function places() {
    if (around) return around;
    const D = C().data, row = W.maps[MAP], here = p => !!p && W.mapAt(p[0], p[1]) === MAP;
    const naps = [];
    for (const s of [...D.nap_spots.spots, ...D.nap_spots.fallbacks]) {
      const p = W.resolve(s.position);
      for (const [a, b] of s.slot_offsets || [[0, 0]]) if (here(p)) naps.push([p[0] + +a, p[1] + +b]);
    }
    const mid = poly => [poly.reduce((t, p) => t + p[0], 0) / poly.length, poly.reduce((t, p) => t + p[1], 0) / poly.length];
    around = {
      stations: W.stations.filter(s => s.mapId === MAP).map(s => ({ point: s.point, name: ST().def(s.type) ? ST().def(s.type).label : 'station' })),
      cache: [W.resolve(D.cats.cache_point)].filter(here),
      sites: W.sites.filter(s => s.mapId === MAP).map(s => s.point),
      spawns: Object.values(row.spawns),
      exits: row.exits.map(e => ({ polygon: e.polygon, point: mid(e.polygon) })),
      naps,
      roam: [D.activities.home_point, ...Object.values(D.activities.roaming_points).flat(), ...D.cats.sightings, ...D.cats.homes].map(p => W.resolve(p)).filter(here),
      shrine: W.props.filter(p => p.mapId === MAP && p.id === ST().data.odori.shrines.odori.prop_id).map(p => p.point),
    };
    return around;
  }
  const far = (a, x, y, d) => Math.hypot(a[0] - x, a[1] - y) >= d;

  // The ground itself, the same for as long as the page is open.
  const grounds = new Map();
  function ground(type, gx, gy) {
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
      if (st) return `Too close to the ${st.name}.`;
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
  const solids = (list, skip) => list.filter(p => p.id !== skip && def(p.type).solid).flatMap(p => tiles(p.type, p.gx, p.gy));
  let openBase = null;
  // Does everything that can be reached on the bare map stay reachable?
  function cutsOff(closed, extra) {
    const now = reach(closed), nav = now.nav, P = places();
    if (!openBase) openBase = reach([]).seen;
    for (const p of [...P.stations.map(s => s.point), ...P.cache, ...P.sites, ...P.spawns, ...P.exits.map(e => e.point), ...P.naps, ...P.roam, ...P.shrine, ...extra]) {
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
    if (d.solid) {
      if (who && mine.some(([x, y]) => !far(who.you, x * T, y * T, 28))) return "You're standing there.";
      if (who && who.cats.some(c => mine.some(([x, y]) => !far(c, x * T, y * T, 30)))) return 'A cat is in the way.';
      const naps = S.pieces.filter(p => p.id !== skip && def(p.type).nap).flatMap(p => slots(p.type, p.gx, p.gy));
      if (cutsOff([...solids(S.pieces, skip), ...mine], [...naps, ...(who ? [who.you, ...who.cats] : [])])) return 'That would block the way.';
    }
    if (d.nap) {
      const { nav, seen } = reach(solids(S.pieces, skip));
      if (mine.some(([x, y]) => !seen[(y - nav.y0) * nav.w + x - nav.x0])) return "Cats couldn't get there.";
    }
    return '';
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
    W.setBuilt(S.pieces.filter(p => def(p.type).solid).flatMap(p => tiles(p.type, p.gx, p.gy).map(([gx, gy]) => [gx, gy, def(p.type).solid])));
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

  // ---------- a world ----------
  function start() { S.pieces = []; S.next = 1; changed(); }
  // Brings a save's pieces back. If a map has changed and one doesn't fit any
  // more, what it cost goes back in your bag. Gives back how many that was.
  function restore(data) {
    S.pieces = []; S.next = data.next;
    let lost = 0;
    for (const p of data.pieces) {
      if (fit(p.type, p.gx, p.gy)) { refund(p.type); lost++; } else S.pieces.push({ ...p });
    }
    changed();
    return lost;
  }
  const save = () => ({ next: S.next, pieces: S.pieces.map(p => ({ ...p })) });
  // Every piece known, whole, with its own number and its own ground. Anything
  // else is turned away, not patched.
  function check(data) {
    if (!data || typeof data !== 'object' || !Number.isInteger(data.next) || data.next < 1 || !Array.isArray(data.pieces) || data.pieces.length > MAX) return false;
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
    place, move, turn, takeBack, busy, joins, napSpots, spotId, start, restore, save, check,
  };
})();
