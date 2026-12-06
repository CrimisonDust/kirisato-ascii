// Saves: worlds in this browser, each owned by one player (Yasu or Crim), plus
// save/load as a .json file. Version 2 (step 4) keeps several worlds per player,
// each with its seed, its cats and where you stood. A version 1 save (steps 1–3,
// one slot per player) becomes that player's first world; the old slot is kept.
// Version 3 (step 5) adds the items: your bag, the shared stock and which
// pick-ups are resting. A version 2 world gets an empty bag (as a new world on
// the test server starts) and no resting pick-ups.
// Version 4 (step 6) adds the shrine: each station's level and what's been put
// toward the next, Odori's shrine, and the trail cache; and each cat's work
// (experience per job, tasks done, the task under way, the forager's focus).
// A version 3 world gets every station and the shrine broken, an empty trail
// cache, and cats that haven't worked yet.
// Version 5 (step 7) adds taming and the journal: wild cats and how far each
// meeting has got, every cat's trust hearts and bond, favorites and following,
// and the journal's discovered areas and landmarks. A version 4 world's cats
// are already tamed: they get one trust heart (the game's first heart on
// taming), no bond yet, and the journal starts with only the arrival path found.
// Version 6 (building, ASCII only) adds the pieces you've built. A version 5
// world opens with nothing built.
// Version 9 (the 0.17 taming) counts taming points, as the game's own save change
// does: tamed cats stay tamed, with all their traits known. A wild cat partway
// through the old meeting starts over at no points.
window.KA = window.KA || {};

KA.save = (() => {
  const FORMAT = 'kirisato-ascii-save';
  const VERSION = 9;
  const PROFILES = ['Yasu', 'Crim'];
  const INDEX = 'kirisato-ascii:worlds';
  const worldKey = id => `kirisato-ascii:world:${id}`;
  const oldKey = profile => `kirisato-ascii:save:${profile}`;
  const round = n => Math.round(n * 10) / 10;

  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };

  // ---------- the list of worlds ----------
  function index() {
    let list;
    try { list = JSON.parse(get(INDEX) || '[]'); } catch (e) { list = []; }
    return Array.isArray(list) ? list.filter(w => w && typeof w.id === 'string' && PROFILES.includes(w.owner)) : [];
  }
  function writeIndex(list) { return put(INDEX, JSON.stringify(list)); }
  const META = ['id', 'owner', 'name', 'seed', 'tamed', 'mockBreeds', 'mugiRoll', 'server', 'building', 'createdAt', 'lastPlayed', 'day', 'playSeconds'];
  const metaOf = w => Object.fromEntries(META.map(k => [k, w[k]]));
  function worlds(profile) {
    return index().filter(w => w.owner === profile).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
  }
  const newId = () => 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const newSeed = () => Math.random().toString(36).slice(2, 8);

  // ---------- one world ----------
  function pack(state, world, cats, items, shrine, journal, build) {
    return {
      format: FORMAT,
      version: VERSION,
      preview: KA.rules.source.version,
      profile: world.owner,
      savedAt: new Date().toISOString(),
      world: metaOf(world),
      playSeconds: Math.round(state.playSeconds),
      player: { x: round(state.player.x), y: round(state.player.y) },
      cats,
      items,
      shrine,
      journal,
      build,
    };
  }

  // Checks a save strictly. Returns { ok, save } or { ok: false, why }.
  // Older saves come back as today's version: a version 1 save as its player's world.
  function check(data) {
    const bad = { ok: false, why: "That file isn't a Kirisato ASCII save." };
    if (!data || typeof data !== 'object' || data.format !== FORMAT) return bad;
    if (!Number.isInteger(data.version) || data.version < 1) return { ok: false, why: 'That save has no version number.' };
    if (data.version > VERSION) return { ok: false, why: 'That save is from a newer version of this page. Reload the page and try again.' };
    if (!PROFILES.includes(data.profile)) return { ok: false, why: 'That save has no player name.' };
    const p = data.player;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return { ok: false, why: 'That save has no position.' };
    if (data.playSeconds != null && !(Number.isFinite(data.playSeconds) && data.playSeconds >= 0)) return { ok: false, why: 'That save has a broken play time.' };
    if (data.version === 1) return { ok: true, save: upgrade8(upgrade7(upgrade6(upgrade5(upgrade4(upgrade3(upgrade2(upgrade(data)))))))) };
    const w = data.world;
    if (!w || typeof w.id !== 'string' || typeof w.name !== 'string' || typeof w.seed !== 'string' || !w.seed) return { ok: false, why: 'That save has no world.' };
    if (!Number.isInteger(w.tamed) || w.tamed < 0 || w.tamed > (w.server ? 120 : 28)) return { ok: false, why: 'That save has a broken cat count.' };
    if (data.cats != null && (typeof data.cats !== 'object' || !Array.isArray(data.cats.cats))) return { ok: false, why: "That save's cats can't be read." };
    let save = data;
    for (const [from, step] of [[2, upgrade2], [3, upgrade3], [4, upgrade4], [5, upgrade5], [6, upgrade6], [7, upgrade7], [8, upgrade8]]) if (data.version <= from) save = step(save);
    if (!checkItems(save.items)) return { ok: false, why: "That save's bag can't be read." };
    if (!checkShrine(save.shrine)) return { ok: false, why: "That save's stations can't be read." };
    if (!checkJournal(save.journal)) return { ok: false, why: "That save's journal can't be read." };
    if (!(KA.build ? KA.build.check(save.build) : save.build && Array.isArray(save.build.pieces))) return { ok: false, why: "That save's buildings can't be read." };
    if (save.cats && save.cats.wild != null && !Array.isArray(save.cats.wild)) return { ok: false, why: "That save's cats can't be read." };
    if (save.cats && save.cats.trust != null && (typeof save.cats.trust !== 'object' || Array.isArray(save.cats.trust))) return { ok: false, why: "That save's cats can't be read." };
    return { ok: true, save };
  }

  // Version 1 → 2: the one slot becomes a world with a new seed and the first
  // five cats of its cast tamed (Shrine Hollow's first group).
  function upgrade(v1) {
    const when = Date.parse(v1.savedAt) || Date.now();
    return {
      ...v1, version: VERSION,
      world: { id: newId(), owner: v1.profile, name: `${v1.profile}'s first world`, seed: newSeed(), tamed: 5, mockBreeds: true, mugiRoll: false, createdAt: when, lastPlayed: when, day: 1, playSeconds: v1.playSeconds || 0 },
      cats: null,
    };
  }

  // Version 2 → 3: the bag and shared stock as a new world on the test server
  // starts them (data/new_world.json at 0.17.0: nothing), and nothing resting.
  // These are the items as they were at step 5, written out, not read from today's data.
  function upgrade2(v2) {
    const none = () => ({ wood: 0, stone: 0, herbs: 0, rations: 0, gems: 0 });
    return { ...v2, version: VERSION, items: { bag: none(), shared: none(), rest: {} } };
  }
  // Version 3 → 4: the stations and the shrine as a new world on the test server
  // has them (all broken), an empty trail cache, and cats that haven't worked
  // yet. Written out as they were at step 6, not read from today's data.
  function upgrade3(v3) {
    const broken = () => ({ level: 0, progress: {} });
    const none = () => ({ wood: 0, stone: 0, herbs: 0, rations: 0, gems: 0 });
    const shrine = {
      stations: { shrine: { fireplace: broken(), wood_pile: broken(), mining_pile: broken(), supply_cache: broken(), map_stand: broken() } },
      shrines: { odori: broken() },
      cache: none(),
    };
    const work = { xp: { hearthkeeper: 0, forager: 0, miner: 0, courier: 0, pathfinder: 0 }, task_count: 0, task_progress: 0, focus: 'everything' };
    const cats = v3.cats && Array.isArray(v3.cats.cats)
      ? { ...v3.cats, cats: v3.cats.cats.map(c => (c && typeof c === 'object' ? { ...c, xp: { ...work.xp }, task_count: 0, task_progress: 0, focus: work.focus } : c)) }
      : v3.cats;
    return { ...v3, version: VERSION, cats, shrine };
  }
  // Version 4 → 5: what step 7 adds to each cat, written out as it was at step 7
  // (not read from today's data): every cat in a version 4 world is tamed, with
  // one trust heart, no bond points, nothing petted, not following, not a
  // favorite, and no meeting under way. No wild cats yet (the game brings them in
  // as you play), and a journal with only the arrival path found.
  function upgrade4(v4) {
    const known = { rescued: true, seen: true, first_seen_region: '', first_seen_day: 0, last_seen_day: 0, last_seen: [0, 0], descriptor_number: 0, spotted_by: '' };
    const bond = { bond_points: 0, last_bond_day: 0, last_bond_action: '', pets_total: 0, last_pet_day: 0, pets_on_last_pet_day: 0, favorite: false, follow: false, follow_distance: 0 };
    const meeting = { phase: 'RESCUED', phase_time: 0, observed: false, food_offered: false };
    const nap = { pending_job: '', pending_focus: '', has_pending_job: false };
    let cats = v4.cats;
    if (cats && Array.isArray(cats.cats)) {
      const list = cats.cats.map(c => (c && typeof c === 'object' ? { ...c, ...known, last_seen: [c.x, c.y], ...bond, ...meeting, nap: c.nap && typeof c.nap === 'object' ? { ...c.nap, ...nap } : c.nap } : c));
      const trust = {};
      for (const c of list) if (c && typeof c.id === 'string') trust[c.id] = 1;
      cats = { ...cats, cats: list, wild: [], trust };
    }
    return { ...v4, version: VERSION, cats, journal: { discovered: ['arrival'], discoveries: [] } };
  }
  // Version 5 → 6: nothing built yet.
  const upgrade5 = v5 => ({ ...v5, version: VERSION, build: { next: 1, pieces: [] } });
  // Version 6 → 7: nothing on the map moved yet.
  const upgrade6 = v6 => ({ ...v6, version: VERSION, build: { ...v6.build, painting: '', moved: [] } });
  // Version 7 → 8: the giant lantern is its right size, and stands beside the torii (things.js).
  const upgrade7 = v7 => ({ ...v7, version: VERSION, build: v7.build && { ...v7.build, moved: KA.things ? KA.things.smallLantern(v7.build.moved) : v7.build.moved } });
  // Version 8 → 9: taming points. Written out as the game's 0.17 taming had them,
  // not read from today's data. A wild cat whose job would double the very choice
  // it dislikes takes the next job that doesn't (never Mugi, who is written by hand).
  function upgrade8(v8) {
    if (!v8.cats) return { ...v8, version: VERSION };
    const JOBS = ['hearthkeeper', 'forager', 'miner', 'pathfinder', 'courier'];
    const DOUBLE = { hearthkeeper: 'offer_food', forager: 'offer_food', miner: 'observe', pathfinder: 'observe', courier: 'approach' };
    const fresh = (c, rescued) => {
      if (!c || typeof c !== 'object') return c;
      const { phase_time, observed, food_offered, ...cat } = c;
      if (rescued) return { ...cat, phase: 'RESCUED', taming_points: 3, taming_revealed: ['bravery', 'sociability', 'work_ethic'], taming_cooldown_until: 0 };
      const traits = Array.isArray(c.traits) ? c.traits : [];
      const fail = traits.includes('cautious') ? 'approach' : traits.includes('sociable') ? 'observe' : 'offer_food';
      let aptitude = c.aptitude;
      if (c.id !== 'mugi') for (let i = 0; i < JOBS.length && DOUBLE[aptitude] === fail; i++) aptitude = JOBS[(JOBS.indexOf(aptitude) + 1) % JOBS.length];
      return { ...cat, aptitude, phase: 'WARY', activity: 'WILD_WARY', taming_points: 0, taming_revealed: [], taming_cooldown_until: 0 };
    };
    const list = (rows, rescued) => (Array.isArray(rows) ? rows.map(c => fresh(c, rescued)) : rows);
    return { ...v8, version: VERSION, cats: { ...v8.cats, cats: list(v8.cats.cats, true), wild: list(v8.cats.wild, false) } };
  }
  // The journal must be whole and sound (journal.js check).
  function checkJournal(journal) {
    if (KA.journal && KA.journal.data.page) return KA.journal.check(journal);
    return !!journal && Array.isArray(journal.discovered) && Array.isArray(journal.discoveries);
  }
  // The stations and shrine must be whole and sound (stations.js check), like the bag.
  function checkShrine(shrine) {
    if (KA.stations && KA.stations.data.stations && KA.world.stations.length) return KA.stations.check(shrine);
    return !!shrine && typeof shrine === 'object' && !!shrine.stations && !!shrine.shrines && !!shrine.cache;
  }

  // The items must be whole and sound: every item the game has, counts that are
  // whole numbers of zero or more, and rests only on pick-ups that exist.
  function checkItems(items) {
    if (KA.gather && KA.gather.data.items) return KA.gather.check(items);
    const stock = v => v && typeof v === 'object' && Object.values(v).every(n => Number.isInteger(n) && n >= 0);
    return !!items && stock(items.bag) && stock(items.shared) && !!items.rest && typeof items.rest === 'object';
  }

  function store(state, world, ...parts) {
    const save = pack(state, world, ...parts);
    if (!put(worldKey(world.id), JSON.stringify(save))) return false;
    const list = index().filter(w => w.id !== world.id);
    list.push(metaOf(world));
    return writeIndex(list);
  }

  // Reads a world. Returns null when there is none, { broken: true } when it
  // fails the check (it is kept aside, never deleted).
  function read(id) {
    const raw = get(worldKey(id));
    if (raw == null) return null;
    let data;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    const result = check(data);
    if (!result.ok) {
      put(worldKey(id) + ':unreadable:' + Date.now(), raw);
      return { broken: true };
    }
    return result.save;
  }

  // Puts a save (from a file, or an upgraded slot) in as a world of its own.
  function adopt(save) {
    const world = { ...save.world, id: index().some(w => w.id === save.world.id) ? newId() : save.world.id, lastPlayed: Date.now() };
    const copy = { ...save, world };
    if (!put(worldKey(world.id), JSON.stringify(copy))) return null;
    const list = index();
    list.push(metaOf(world));
    writeIndex(list);
    return copy;
  }

  // Deleting a world takes it off the list; its save stays in the browser under
  // another name, so a slip can still be undone by hand.
  function remove(id) {
    const raw = get(worldKey(id));
    if (raw != null) {
      put(`kirisato-ascii:deleted:${id}:${Date.now()}`, raw);
      try { localStorage.removeItem(worldKey(id)); } catch (e) { /* fine */ }
    }
    writeIndex(index().filter(w => w.id !== id));
  }

  // Steps 1–3 kept one slot per player. Each becomes that player's first world,
  // once; the old slot stays where it was.
  function migrate() {
    for (const profile of PROFILES) {
      if (get(`kirisato-ascii:migrated:${profile}`)) continue;
      const raw = get(oldKey(profile));
      if (raw != null) {
        let data;
        try { data = JSON.parse(raw); } catch (e) { data = null; }
        const result = check(data);
        if (result.ok) adopt(result.save);
      }
      put(`kirisato-ascii:migrated:${profile}`, '1');
    }
  }

  function download(state, world, ...parts) {
    const save = pack(state, world, ...parts);
    const blob = new Blob([JSON.stringify(save, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const slug = world.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'world';
    a.download = `kirisato-ascii-${world.owner.toLowerCase()}-${slug}-${save.savedAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function fromFile(file) {
    return file.text().then(text => {
      let data;
      try { data = JSON.parse(text); } catch (e) { return { ok: false, why: "That file isn't a Kirisato ASCII save." }; }
      return check(data);
    }, () => ({ ok: false, why: "That file couldn't be opened." }));
  }

  return { PROFILES, worlds, read, store, adopt, remove, migrate, download, fromFile, check, newId, newSeed };
})();
