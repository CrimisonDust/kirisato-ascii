// Step 6: the shrine stations and Odori's shrine, ported by hand from the :8444
// test server (0.17.0 MapEA): scripts/server/shrine/stations.gd and shrine.gd,
// the station commands in scripts/network/session.gd (open, contribute, cook,
// deposit/withdraw, collect) and player_inventory.gd transfer, with the game's
// data copied as it is into data/game/ (stations, odori, jobs).
//   - Five stations stand in Shrine Hollow, all broken in a new world. Put
//     materials in from your bag or shared storage to raise one a level.
//   - A station can't go more than one level above the shrine, nor past the
//     shrine's max_level_enabled (1 for now).
//   - The shrine rises only once every station is at its next level. Level 1
//     unlocks wild cats (cats.js brings them, step 7).
//   - The Fireplace cooks herbs into rations; the Supply cache moves items
//     between your bag and shared storage, and collects the trail cache, where
//     working cats leave what they find.
// One player, so the panel always belongs to you and there's no companion.
window.KA = window.KA || {};

KA.stations = (() => {
  const D = {};
  let ready = null;
  // The world's restoration: each station's level and what's been put toward
  // the next, the shrine's, and the trail cache (cat_sanctuary.gd cache).
  const S = { stations: {}, shrines: {}, cache: {} };

  function load() {
    if (!ready) ready = (async () => {
      const names = ['stations', 'odori', 'jobs'];
      const rows = await Promise.all(names.map(n => fetch(`data/game/${n}.json`, { cache: 'no-cache' }).then(r => {
        if (!r.ok) throw new Error(`data/game/${n}.json ${r.status}`);
        return r.json();
      })));
      names.forEach((n, i) => { D[n] = rows[i]; });
      return D;
    })();
    return ready;
  }

  const G = () => KA.gather;
  const validAmount = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && Math.floor(v) === v;
  const fmt = (pattern, n) => String(pattern).replace('%d', n).replace('%s', n);

  // ---------- stations.gd ----------
  const def = type => D.stations.stations[type] || null;
  const order = () => D.stations.order;
  const isRequired = type => !!def(type) && !!def(type).required && !!def(type).enabled;
  const requiredTypes = () => order().filter(isRequired);
  const typeForJob = job => order().find(t => def(t) && def(t).enabled && def(t).job === job) || '';
  // Where each station stands: positions[region][type] (from the map files).
  function positions() {
    const out = {};
    for (const st of KA.world.stations) { (out[st.region] = out[st.region] || {})[st.type] = st.point; }
    return out;
  }
  const regionForType = type => Object.keys(positions()).find(r => positions()[r][type]) || '';
  const position = (region, type) => (positions()[region] || {})[type] || null;
  function blankStations() {
    const out = {};
    for (const region of Object.keys(positions())) {
      out[region] = {};
      for (const type of order()) if (isRequired(type) && position(region, type)) out[region][type] = { level: 0, progress: {} };
    }
    return out;
  }
  const station = (region, type) => ((S.stations[region] || {})[type]) || null;
  const level = type => { const r = station(regionForType(type), type); return r ? r.level : -1; };
  const working = type => level(type) >= 1;

  // ---------- shrine.gd ----------
  const SHRINE = 'odori';
  const shrineDef = () => D.odori.shrines[SHRINE];
  const blankShrines = () => Object.fromEntries(Object.keys(D.odori.shrines).map(id => [id, { level: 0, progress: {} }]));
  const shrineLevel = () => (S.shrines[SHRINE] ? S.shrines[SHRINE].level : -1);
  const maxEnabled = () => Math.max(0, +shrineDef().max_level_enabled || 0);
  function shrinePoint() {
    const prop = KA.world.props.find(p => p.id === shrineDef().prop_id);
    return prop ? prop.point : null;
  }
  const unlockActive = v => (typeof v === 'boolean' ? v : Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.length > 0 : typeof v === 'number' ? v > 0 : false);
  function unlocked(kind) {
    const levels = shrineDef().levels;
    for (let n = 1; n <= shrineLevel(); n++) if (unlockActive(((levels[n] || {}).unlocks || {})[kind])) return true;
    return false;
  }
  const wildCatsUnlocked = () => unlocked('wild_cats');
  // shrines.gd unlock_level: the first shrine level that unlocks something (0 if none).
  function unlockLevel(kind) {
    const levels = shrineDef().levels;
    for (const n of Object.keys(levels).map(Number).sort((a, b) => a - b)) if (unlockActive(((levels[n] || {}).unlocks || {})[kind])) return n;
    return 0;
  }

  // What the next level costs, and what's still owed.
  function cost(kind, id) {
    if (kind === 'shrine') {
      const next = shrineLevel() + 1;
      return next < 1 || next > 5 ? {} : { ...(((shrineDef().levels[next] || {}).cost) || {}) };
    }
    const row = station(regionForType(id), id);
    const next = (row ? row.level : 0) + 1;
    return next < 1 || next > 5 ? {} : { ...((def(id).costs || {})[next] || {}) };
  }
  const rowOf = (kind, id) => (kind === 'shrine' ? S.shrines[SHRINE] : station(regionForType(id), id));
  function remaining(kind, id) {
    const owed = cost(kind, id), progress = (rowOf(kind, id) || {}).progress || {};
    return Object.fromEntries(Object.entries(owed).map(([item, n]) => [item, Math.max(0, n - (progress[item] || 0))]));
  }

  // stations.gd can_raise / shrine.gd can_pay
  function gate(kind, id) {
    if (kind === 'shrine') {
      const current = shrineLevel();
      if (current < 0) return { ok: false, reason: 'station_missing' };
      if (current >= 5 || current + 1 > maxEnabled()) return { ok: false, reason: 'max_level', max_level: maxEnabled() };
      const target = current + 1;
      for (const type of requiredTypes()) if (level(type) < target) return { ok: false, reason: 'raise_first', level: target };
      return { ok: true, reason: '' };
    }
    if (!def(id) || !isRequired(id)) return { ok: false, reason: 'unknown_station' };
    const row = station(regionForType(id), id);
    if (!row) return { ok: false, reason: 'station_missing' };
    if (row.level >= 5 || row.level >= shrineLevel() + 1) return { ok: false, reason: 'at_cap' };
    if (row.level + 1 > maxEnabled()) return { ok: false, reason: 'max_level', max_level: maxEnabled() };
    return { ok: true, reason: '' };
  }

  // stations.gd / shrine.gd contribute: from a stock (your bag or shared storage).
  function contribute(kind, id, item, quantity, stock) {
    const g = gate(kind, id);
    if (!g.ok) return g;
    const left = remaining(kind, id)[item] || 0;
    const amount = quantity === '1' ? 1 : Math.max(0, Math.min(left, stock[item] || 0));
    if (!validAmount(amount) || amount <= 0 || !G().ids().includes(item)) return { ok: false, reason: left > 0 ? 'no_items' : 'unknown_item' };
    if (left <= 0 || amount > left) return { ok: false, reason: 'not_needed' };
    if ((stock[item] || 0) < amount) return { ok: false, reason: 'no_items' };
    stock[item] -= amount;
    const row = rowOf(kind, id);
    row.progress[item] = (row.progress[item] || 0) + amount;
    const owed = cost(kind, id);
    const complete = Object.entries(owed).every(([k, n]) => (row.progress[k] || 0) >= n);
    if (complete) { row.level += 1; row.progress = {}; }
    return { ok: true, reason: '', spent: amount, levelUp: complete, level: row.level };
  }

  // session.gd _reason_text: the game's words for why something can't be done.
  function strings(kind) { return kind === 'shrine' ? shrineDef().strings : D.stations.strings; }
  function reasonText(kind, code, maxLevel = 0, targetLevel = 0) {
    const t = strings(kind);
    switch (code) {
      case 'max_level': return fmt(kind === 'shrine' ? t.panel_max : t.max_level, Math.max(1, maxLevel));
      case 'raise_first': return fmt(t.panel_raise, Math.max(1, targetLevel));
      case 'at_cap': return t.at_cap;
      case 'no_items': return t.panel_no_items;
      case 'not_needed': return t.panel_complete;
      case 'unknown_item': return t.panel_unknown_item;
      case 'station_broken': return t.broken_reason;
      case 'station_missing': case 'unknown_station': case 'unknown_shrine': return t.unknown;
    }
    return code;
  }

  // ---------- what's in reach (session.gd _interaction_target) ----------
  function target(x, y) {
    let best = null, bestD = Infinity;
    for (const type of requiredTypes()) {
      const region = regionForType(type), p = region && position(region, type);
      if (!p) continue;
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d <= +def(type).interaction_radius && d < bestD) { best = { kind: 'station', id: type, label: def(type).label, point: p }; bestD = d; }
    }
    const sp = shrinePoint();
    if (sp) {
      const d = Math.hypot(sp[0] - x, sp[1] - y);
      if (d <= +shrineDef().interaction_radius && d < bestD) { best = { kind: 'shrine', id: SHRINE, label: shrineDef().label, point: sp }; bestD = d; }
    }
    if (!best) return null;
    best.distance = bestD;
    best.hint = best.kind === 'station' ? fmt(D.stations.strings.panel_hint, best.label) : shrineDef().strings.panel_hint;
    return best;
  }
  function inRange(kind, id, x, y) {
    const p = kind === 'shrine' ? shrinePoint() : position(regionForType(id), id);
    const radius = kind === 'shrine' ? +shrineDef().interaction_radius : +def(id).interaction_radius;
    return !!p && Math.hypot(p[0] - x, p[1] - y) <= radius;
  }

  // ---------- the panel (session.gd _station_panel / _shrine_panel) ----------
  function costRows(kind, id, bag, shared) {
    const g = gate(kind, id), progress = (rowOf(kind, id) || {}).progress || {};
    const gateReason = g.ok ? '' : reasonText(kind, g.reason, g.max_level || 0, g.level || 0);
    const t = strings(kind);
    return Object.entries(cost(kind, id)).map(([item, needed]) => {
      const contributed = progress[item] || 0, left = Math.max(0, needed - contributed);
      const row = { item, label: G().label(item), needed, contributed, bag: bag[item] || 0, cache: shared[item] || 0 };
      for (const [src, stock] of [['bag', bag[item] || 0], ['cache', shared[item] || 0]]) {
        row['can_1_' + src] = g.ok && left > 0 && stock >= 1;
        row['can_all_' + src] = g.ok && Math.min(left, stock) > 0;
        row[src + '_reason'] = g.ok ? (left > 0 && stock > 0 ? '' : left <= 0 ? t.panel_complete : t.panel_no_items) : gateReason;
      }
      return row;
    });
  }
  const hearthJob = () => D.jobs.jobs.hearthkeeper;
  function panel(kind, id, bag, shared, cats) {
    const ST = D.stations;
    if (kind === 'shrine') {
      const def0 = shrineDef(), lv = shrineLevel(), next = lv + 1, g = gate('shrine', id);
      const ui = { ...ST.ui, ...def0.ui };
      const unlocks = [];
      for (let n = 1; n <= lv; n++) for (const [key, v] of Object.entries((def0.levels[n] || {}).unlocks || {})) if (unlockActive(v) && def0.strings['unlock_' + key]) unlocks.push(def0.strings['unlock_' + key]);
      return {
        kind, id, label: def0.label, level: lv,
        state_label: lv > 0 ? fmt(def0.strings.panel_level, lv) : ST.strings.broken,
        note: g.ok ? '' : g.reason === 'raise_first' ? reasonText('shrine', 'raise_first', 0, next) : reasonText('shrine', g.reason, maxEnabled()),
        stations: requiredTypes().map(type => ({ id: type, label: def(type).label, level: level(type), ready: level(type) >= next })),
        cost: costRows('shrine', id, bag, shared), unlocks, ui, close_hint: ui.close_hint,
      };
    }
    const lv = level(id), g = gate('station', id);
    const view = {
      kind, id, label: def(id).label, level: lv,
      state_label: lv > 0 ? fmt(ST.strings.level, lv) : ST.strings.broken,
      note: g.ok ? '' : reasonText('station', g.reason, maxEnabled(), g.level || lv + 1),
      cost: costRows('station', id, bag, shared),
      assigned: cats.filter(c => typeForJob(c.job) === id).map(c => c.name),
      ui: ST.ui, close_hint: ST.ui.close_hint,
    };
    if (id === 'fireplace') {
      const job = hearthJob(), afford = stock => Object.entries(job.cost).every(([k, n]) => (stock[k] || 0) >= n);
      const why = lv >= 1 ? ST.strings.panel_no_herbs : ST.strings.broken_reason;
      view.cook = { label: ST.ui.cook, can_bag: lv >= 1 && afford(bag), can_cache: lv >= 1 && afford(shared) };
      view.cook.bag_reason = view.cook.can_bag ? '' : why;
      view.cook.cache_reason = view.cook.can_cache ? '' : why;
    }
    if (id === 'supply_cache') {
      view.storage = G().ids().map(item => {
        const row = { id: item, label: G().label(item), carried: bag[item] || 0, stored: shared[item] || 0 };
        row.deposit_available = row.carried > 0; row.withdraw_available = row.stored > 0;
        row.deposit_reason = row.deposit_available ? '' : 'Nothing to transfer.';
        row.withdraw_reason = row.withdraw_available ? '' : 'Nothing to transfer.';
        return row;
      });
      const total = cacheTotal();
      view.collect = { label: ST.ui.collect, available: total > 0, reason: total > 0 ? '' : ST.strings.panel_empty_cache };
    }
    return view;
  }

  // The Fireplace: the hearthkeeper's recipe, by hand (session.gd station_command "cook").
  function cook(source, bag) {
    const ST = D.stations.strings;
    if (level('fireplace') < 1) return reasonText('station', 'station_broken');
    const job = hearthJob();
    if (!Object.entries(job.cost).every(([k, n]) => (source[k] || 0) >= n)) return ST.panel_no_herbs;
    for (const [k, n] of Object.entries(job.cost)) source[k] -= n;
    G().add(bag, job.output, +job.amount);
    S.litUntil = performance.now() + +D.stations.human_hearth_ms;
    return '';
  }
  // player_inventory.gd transfer, at the Supply cache.
  function transfer(direction, item, quantity, bag, shared) {
    if (!G().ids().includes(item) || !['deposit', 'withdraw'].includes(direction) || !['1', 'all'].includes(quantity)) return 'That transfer is unavailable.';
    const from = direction === 'deposit' ? bag : shared, to = direction === 'deposit' ? shared : bag;
    const amount = quantity === '1' ? 1 : from[item] || 0;
    if (amount <= 0 || (from[item] || 0) < amount) return `There are no ${G().label(item)} available to ${direction}.`;
    from[item] -= amount; to[item] = (to[item] || 0) + amount;
    return '';
  }
  const cacheTotal = () => Object.values(S.cache).reduce((a, b) => a + b, 0);
  // Everything in the trail cache into your bag.
  function collect(bag) {
    if (!cacheTotal()) return D.stations.strings.panel_empty_cache;
    for (const [k, n] of Object.entries(S.cache)) if (n > 0) { bag[k] = (bag[k] || 0) + n; S.cache[k] = 0; }
    return '';
  }

  // What the map shows at each station (stations.gd markers).
  function markers() {
    const out = [];
    for (const type of requiredTypes()) {
      const region = regionForType(type), p = region && position(region, type);
      if (!p) continue;
      const lv = level(type);
      if (lv < 0) continue;
      out.push({ id: type, label: def(type).label, state_label: lv > 0 ? fmt(D.stations.strings.level, lv) : D.stations.strings.broken, point: p, level: lv, broken: lv < 1 });
    }
    return out;
  }

  // stations.gd job_station_ready: a cat works only at its job's station, once repaired.
  function jobStationReady(cat) {
    const type = typeForJob(cat.job);
    if (!type) return { ok: false, reason: 'station_missing', type: '' };
    const region = regionForType(type);
    if (!region || !station(region, type)) return { ok: false, reason: 'station_missing', type };
    if (!working(type)) return { ok: false, reason: 'station_broken', type };
    return { ok: true, reason: '', type, region, point: position(region, type) };
  }
  // The fire burns while you cook, or while a hearthkeeper works there with herbs in storage.
  function hearthLit(cats, shared) {
    if (performance.now() < (S.litUntil || 0)) return true;
    const p = position(regionForType('fireplace'), 'fireplace');
    if (!p || !(shared.herbs > 0) || level('fireplace') < 1) return false;
    return cats.some(c => c.job === D.stations.stations.fireplace.job && c.activity === 'WORK' && Math.hypot(c.x - p[0], c.y - p[1]) <= +KA.cats.data.cats.work.arrival_distance);
  }

  // ---------- a world ----------
  function start() { S.stations = blankStations(); S.shrines = blankShrines(); S.cache = Object.fromEntries(G().ids().map(id => [id, 0])); S.litUntil = 0; }
  function restore(data) {
    S.stations = JSON.parse(JSON.stringify(data.stations));
    S.shrines = JSON.parse(JSON.stringify(data.shrines));
    S.cache = { ...data.cache };
    S.litUntil = 0;
  }
  const save = () => ({ stations: JSON.parse(JSON.stringify(S.stations)), shrines: JSON.parse(JSON.stringify(S.shrines)), cache: { ...S.cache } });
  // stations.gd valid / shrine.gd valid: every station and the shrine present,
  // levels 0–5 within the caps, progress only toward the next level's cost and
  // never complete. Anything else is turned away, not patched.
  function validRow(row, owed) {
    if (!row || typeof row !== 'object' || !validAmount(row.level) || row.level > 5) return false;
    if (!row.progress || typeof row.progress !== 'object') return false;
    if (row.level >= 5) return Object.keys(row.progress).length === 0;
    for (const [item, n] of Object.entries(row.progress)) if (!(item in owed) || !validAmount(n) || n > owed[item]) return false;
    return !(Object.keys(owed).length && Object.entries(owed).every(([k, n]) => (row.progress[k] || 0) >= n));
  }
  function check(data) {
    if (!data || typeof data !== 'object' || !data.stations || !data.shrines || !data.cache) return false;
    const shrineIds = Object.keys(D.odori.shrines);
    if (Object.keys(data.shrines).length !== shrineIds.length) return false;
    for (const id of shrineIds) {
      const row = data.shrines[id];
      if (!validRow(row, row && validAmount(row.level) ? ((D.odori.shrines[id].levels[row.level + 1] || {}).cost || {}) : {})) return false;
    }
    const pos = positions(), shrine = data.shrines[SHRINE].level;
    if (Object.keys(data.stations).length !== Object.keys(pos).length) return false;
    for (const region of Object.keys(pos)) {
      const rows = data.stations[region];
      if (!rows || typeof rows !== 'object') return false;
      const want = order().filter(t => isRequired(t) && pos[region][t]);
      if (Object.keys(rows).length !== want.length) return false;
      for (const type of want) {
        const row = rows[type];
        if (!validRow(row, row && validAmount(row.level) ? ((def(type).costs || {})[row.level + 1] || {}) : {})) return false;
        if (row.level > shrine + 1) return false;
      }
    }
    // The shrine's level needs every station at that level.
    for (const type of requiredTypes()) if ((data.stations[regionForType(type)] || {})[type].level < shrine) return false;
    const ids = G().ids();
    return Object.keys(data.cache).length === ids.length && ids.every(id => validAmount(data.cache[id]));
  }

  // stations.gd repair, from the 0.17 taming build: the ~ console fixes a broken station for free.
  function repair(type) {
    if (working(type)) return { ok: false, reason: 'working' };
    const g = gate('station', type);
    if (!g.ok) return g;
    Object.assign(station(regionForType(type), type), { level: 1, progress: {} });
    return { ok: true, reason: '', level: 1 };
  }

  // Developer view only: every station and the shrine as far as they go now, or back to broken.
  function repairAll() {
    const top = maxEnabled();
    for (const type of requiredTypes()) Object.assign(station(regionForType(type), type), { level: top, progress: {} });
    Object.assign(S.shrines[SHRINE], { level: top, progress: {} });
  }
  function breakAll() { S.stations = blankStations(); S.shrines = blankShrines(); }

  return {
    load, start, restore, save, check, panel, target, inRange, contribute, cook, transfer, collect, markers,
    jobStationReady, typeForJob, level, shrineLevel, wildCatsUnlocked, unlockLevel, hearthLit, cacheTotal, repair, requiredTypes, repairAll, breakAll, reasonText,
    position: type => position(regionForType(type), type), def,
    get data() { return D; }, state: S,
  };
})();
