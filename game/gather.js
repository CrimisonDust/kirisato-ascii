// Step 5: gathering and the bag, ported by hand from the :8444 test server
// (0.17.0 MapEA): scripts/server/gathering.gd, item_registry.gd,
// player_inventory.gd and new_world.gd, with the game's data copied as it is
// into data/game/ (items, gathering, inventory, new_world).
//   - Press E within gathering.json interaction_range of a pick-up that isn't
//     resting. Gathering takes duration_seconds; moving, or walking out of
//     range, cancels it (session.gd _apply_move_input, gathering.gd advance).
//   - What it gives goes into your bag (session.gd: destinations are the
//     players' bags), and the pick-up rests for respawn_seconds.
//   - A new world starts with new_world.json starting_bag and starting_shared.
// One player, so there's no companion holding a site.
window.KA = window.KA || {};

KA.gather = (() => {
  const D = {};
  let ready = null;
  const S = { bag: {}, shared: {}, rest: {}, active: null };

  function load() {
    if (!ready) ready = (async () => {
      const names = ['items', 'gathering', 'inventory', 'new_world'];
      const rows = await Promise.all(names.map(n => fetch(`data/game/${n}.json`, { cache: 'no-cache' }).then(r => {
        if (!r.ok) throw new Error(`data/game/${n}.json ${r.status}`);
        return r.json();
      })));
      names.forEach((n, i) => { D[n] = rows[i]; });
      return D;
    })();
    return ready;
  }

  // ---------- item_registry.gd ----------
  const defs = () => Object.fromEntries(D.items.items.map(i => [i.id, i]));
  const ids = () => D.items.items.map(i => i.id).sort((a, b) => defs()[a].hud_order - defs()[b].hud_order);
  const label = id => (defs()[id] ? defs()[id].label : id);
  const validAmount = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && Math.floor(v) === v;
  function add(stock, id, amount) {
    if (!defs()[id] || !validAmount(amount) || !validAmount(stock[id] || 0)) return false;
    stock[id] = (stock[id] || 0) + amount;
    return true;
  }
  // new_world.gd stock: a fresh world's bag or shared stock, for every item.
  const fresh = kind => Object.fromEntries(ids().map(id => [id, +(D.new_world[kind][id] || 0)]));

  // ---------- a world ----------
  function start() {
    S.bag = fresh('starting_bag');
    S.shared = fresh('starting_shared');
    S.rest = {};
    S.active = null;
  }
  // A world's saved bag, shared stock and resting pick-ups. Anything missing or
  // broken is turned away (check), never filled in here.
  function restore(data) {
    S.bag = { ...data.bag };
    S.shared = { ...data.shared };
    S.rest = { ...data.rest };
    S.active = null;
  }
  const save = () => ({ bag: { ...S.bag }, shared: { ...S.shared }, rest: Object.fromEntries(Object.entries(S.rest).filter(([, v]) => v > 0).map(([id, v]) => [id, Math.ceil(v * 10) / 10])) });
  function check(data) {
    if (!data || typeof data !== 'object') return false;
    for (const key of ['bag', 'shared']) {
      const stock = data[key];
      if (!stock || typeof stock !== 'object' || Object.keys(stock).length !== ids().length) return false;
      for (const id of ids()) if (!validAmount(stock[id])) return false;
    }
    if (!data.rest || typeof data.rest !== 'object') return false;
    return Object.entries(data.rest).every(([id, v]) => KA.world.sites.some(s => s.id === id) && typeof v === 'number' && v >= 0 && v <= +D.gathering.respawn_seconds);
  }

  // ---------- gathering.gd ----------
  const range = () => +D.gathering.interaction_range;
  const siteById = id => KA.world.sites.find(s => s.id === id);
  const resting = id => (S.rest[id] || 0) > 0;
  // clearing.gd nearest_site: the closest pick-up in reach that isn't resting.
  function nearest(x, y) {
    let best = null, d = range();
    for (const s of KA.world.sites) {
      const k = Math.hypot(s.point[0] - x, s.point[1] - y);
      if (k <= d && !resting(s.id)) { d = k; best = s; }
    }
    return best;
  }
  function begin(x, y, id) {
    const site = siteById(id);
    if (!site) return 'That resource is unavailable.';
    if (S.active) return 'You are already gathering.';
    if (Math.hypot(site.point[0] - x, site.point[1] - y) > range()) return 'Move closer to gather.';
    if (resting(id)) return 'This site is resting. Try another nearby.';
    S.active = { site: id, elapsed: 0 };
    return '';
  }
  function cancel() { S.active = null; }
  // Rests count down; a gather in progress finishes after duration_seconds, or
  // stops if you're out of range. Returns what was gathered, if anything.
  function advance(dt, x, y) {
    for (const id of Object.keys(S.rest)) { S.rest[id] = Math.max(0, S.rest[id] - dt); if (!S.rest[id]) delete S.rest[id]; }
    const a = S.active;
    if (!a) return null;
    const site = siteById(a.site);
    if (!site || Math.hypot(site.point[0] - x, site.point[1] - y) > range()) { cancel(); return null; }
    a.elapsed += dt;
    if (a.elapsed < +D.gathering.duration_seconds) return null;
    add(S.bag, site.kind, site.amount);
    cancel();
    S.rest[site.id] = +D.gathering.respawn_seconds;
    return { kind: site.kind, amount: site.amount, label: label(site.kind) };
  }
  const progress = () => (S.active ? Math.min(1, S.active.elapsed / +D.gathering.duration_seconds) : 0);

  // Developer view only (not in the game): ten of each item into the bag.
  function fill(n = 10) { for (const id of ids()) add(S.bag, id, n); }

  return {
    load, start, restore, save, check, ids, label, add, nearest, begin, cancel, advance, progress, resting, fill, siteById,
    get data() { return D; }, state: S,
  };
})();
