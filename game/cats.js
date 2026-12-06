// The sanctuary's cats: the routine of tamed cats, ported by hand from the
// :8444 build (scripts/server/cat_sanctuary.gd and scripts/server/cats/*.gd),
// using the game's own data files (copied into data/game/ by tools/sync-maps.mjs).
//
// What is here: the bounded scheduler, energy and naps at the nap spots
// (cat_needs.gd, cat_spots.gd), choosing what to do (cat_brain.gd), company and
// crowding (cat_social.gd), walking with the game's grid routes, wake-up
// reactions (a sociable cat comes to say hello), and holding still while you
// look at its card (attendance).
// Work (step 6): a cat with a job works at its job's station once that's
// repaired (stations.js), as cat_sanctuary.gd _tick_work and cat_jobs.gd do:
// the hearthkeeper cooks shared herbs into rations, the forager and miner fill
// the trail cache, the courier carries it into shared storage, and the
// pathfinder scouts the trail for the next wild cat.
// Wild cats and bonding (step 7): Mugi waits wild at the shrine steps; once the
// shrine reaches level 1, wild cats turn up one at a time at the game's
// sighting spots (spawn_mugi, ensure_sighting). Each is logged when you come
// near. Taming is 0.17's: Observe, Approach or Offer Food, 3 points to tame
// (taming.js), from its card or out in the world (world_tame), and wild cats
// wander by themselves (wild.js). Tamed cats bond: Pet and
// Offer food, the first each day earning points toward trust hearts
// (cat_bonding.gd); two hearts let a cat follow you or change job
// (cat_orders.gd). Until it's tamed a cat is known only by its coat and where
// it was first seen (cat_knowledge.gd). Its lines come from cat_dialogue.gd.
// Everything that happens goes to the Action Log (log.js), as the game's
// _diagnostic_before/_diagnostic_after and command logging do.
window.KA = window.KA || {};

KA.cats = (() => {
  const W = KA.world, T = KA.taming, WILD = KA.wild;
  const D = {}; // the game's data: world, cats (config), rhythm, activities, social, traits, authored, nap_spots, jobs
  let ready = null;

  function load() {
    if (!ready) ready = (async () => {
      const names = ['world', 'cats', 'rhythm', 'activities', 'social', 'traits', 'authored', 'nap_spots', 'jobs', 'dialogue', 'dialogue_rules', 'taming', 'wild_behavior'];
      const rows = await Promise.all(names.map(n => fetch(`data/game/${n}.json`, { cache: 'no-cache' }).then(r => {
        if (!r.ok) throw new Error(`data/game/${n}.json ${r.status}`);
        return r.json();
      })));
      names.forEach((n, i) => { D[n] = rows[i]; });
      T.use(D); WILD.use(D, pickSeed);
      return D;
    })();
    return ready;
  }

  // ---------- cat_needs.gd ----------
  const dayLength = () => +D.world.day_length_seconds;
  const hours = v => v * dayLength() / 24;
  const lerp = (a, b, t) => a + (b - a) * t;
  // The first 7 hex digits of SHA-256("id|purpose|ordinal|day").
  const pickSeed = (cat, purpose, ordinal, day = 0) => parseInt(KA.sha256(`${cat.id}|${purpose}|${ordinal}|${day}`).slice(0, 7), 16);
  const napState = () => ({ state: '', remaining: 0, duration: 0, spot: '', slot: 0, pose: -1, count: 0, awake: 0, grace: 0, waking: 0, travel: 0, pending_job: '', pending_focus: '', has_pending_job: false });
  const brainState = () => ({ activity: '', remaining: 0, choices: 0, partner: '', space: 0, crowd: 0, patience: 0, reaction: '' });
  const profileOf = cat => D.rhythm.traits[cat.traits.includes('lazy') ? 'lazy' : 'hardworking'];
  function line(cat) {
    let v = +profileOf(cat).threshold;
    for (const id of cat.traits) v += +(D.rhythm.threshold_offsets[id] || 0);
    return v;
  }
  const tiredLine = cat => line(cat) + +D.rhythm.tired_margin;
  function due(cat) {
    const nap = cat.nap;
    return cat.rest_requested || nap.awake >= hours(+D.rhythm.max_awake_hours) ||
      (cat.energy <= line(cat) && (nap.grace <= 0 || cat.energy < +D.rhythm.wake_safety));
  }
  function beginNap(cat, spot) {
    const nap = cat.nap, bounds = profileOf(cat).nap_hours, ordinal = nap.count;
    const fraction = (pickSeed(cat, 'nap', ordinal, S.day()) % 10001) / 10000;
    let duration = lerp(+bounds[0], +bounds[1], fraction);
    for (const id of cat.traits) duration += +(D.rhythm.nap_offsets[id] || 0);
    nap.duration = hours(duration); nap.remaining = nap.duration;
    const count = +D.rhythm.pose_count, pick = pickSeed(cat, 'pose', ordinal, S.day());
    nap.pose = nap.pose < 0 ? pick % count : (nap.pose + 1 + pick % (count - 1)) % count;
    nap.count = ordinal + 1; nap.spot = spot; nap.state = 'travel'; nap.travel = 0;
    cat.rest_requested = false;
  }
  function wakeUp(cat, gentle = false) {
    cat.nap.state = gentle ? 'waking' : '';
    cat.nap.waking = gentle ? +D.rhythm.wake_seconds : 0;
    cat.nap.remaining = 0; cat.nap.awake = 0;
    cat.nap.grace = hours(+D.rhythm.wake_grace_hours);
    cat.nap.spot = ''; cat.nap.slot = 0; cat.nap.travel = 0;
    cat.activity = gentle ? 'WAKING' : 'ROAM';
  }
  function recover(cat, delta, comfort) {
    const step = Math.min(delta, cat.nap.remaining);
    cat.energy = Math.min(+D.cats.energy.maximum, cat.energy + step / hours(1) * +D.rhythm.recovery_per_hour * +profileOf(cat).recovery * comfort);
    cat.nap.remaining = Math.max(0, cat.nap.remaining - step);
    return cat.nap.remaining <= 0;
  }
  function drain(cat, delta, activity) {
    cat.nap.awake += delta;
    cat.nap.grace = Math.max(0, cat.nap.grace - delta);
    let rate = +(D.rhythm.drain_per_hour[activity] ?? D.rhythm.drain_per_hour.observe);
    const p = profileOf(cat);
    rate *= activity === 'work' ? +p.work_drain : +p.other_drain;
    cat.energy = Math.max(0, cat.energy - rate * delta / hours(1));
  }

  // ---------- cat_brain.gd ----------
  function weights(cat, partner, canWork) {
    const A = D.activities, result = { ...A.weights };
    for (const id of cat.traits) for (const [act, f] of Object.entries(A.multipliers[id] || {})) result[act] *= +f;
    for (const adj of A.weight_conditions) {
      if ((!adj.jobs || adj.jobs.includes(cat.job)) && adj.traits.every(t => cat.traits.includes(t))) result[adj.activity] *= +adj.factor;
    }
    if (!cat.job || !canWork) result.work = 0;
    if (!partner) result.hang = 0;
    return result;
  }
  function choose(cat, partner, canWork, forced = '') {
    const brain = cat.brain, ordinal = brain.choices;
    const value = (pickSeed(cat, 'activity', ordinal) % 1000000) / 1000000;
    const options = weights(cat, partner, canWork);
    let total = 0;
    for (const w of Object.values(options)) total += w;
    let pick = value * total, chosen = forced;
    if (!chosen) for (const [act, w] of Object.entries(options)) { pick -= w; if (pick < 0) { chosen = act; break; } }
    if (!chosen) chosen = 'observe';
    let bounds = D.activities.durations[chosen];
    if (chosen === 'work') bounds = D.activities.work_sessions[cat.traits.includes('lazy') ? 'lazy' : 'hardworking'];
    brain.activity = chosen;
    brain.remaining = hours(lerp(+bounds[0], +bounds[1], (pickSeed(cat, 'duration', ordinal) % 10001) / 10000));
    brain.choices = ordinal + 1; brain.partner = chosen === 'hang' ? partner : '';
  }
  function wakeReaction(cat) {
    const options = [];
    let total = 0;
    for (const id of cat.traits) {
      if (id === 'hardworking' && !cat.job) continue;
      options.push(id); total += +D.activities.wake_reactions[id].weight;
    }
    let pick = pickSeed(cat, 'wake', cat.nap.count) % Math.max(1, total);
    for (const id of options) { pick -= +D.activities.wake_reactions[id].weight; if (pick < 0) { cat.brain.reaction = id; break; } }
    cat.brain.remaining = 0;
  }

  // ---------- cat_spots.gd ----------
  const spots = { claims: {}, slots: {} };
  // The game's nap spots, and the cushions and beds you've built (build.js, ASCII only).
  const comfySpots = () => (KA.build ? [...D.nap_spots.spots, ...KA.build.napSpots()] : D.nap_spots.spots);
  const allSpots = () => [...comfySpots(), ...D.nap_spots.fallbacks];
  const getSpot = id => allSpots().find(r => r.id === id) || null;
  function spotPoint(id, slot = 0) {
    const row = getSpot(id), off = row.slot_offsets ? row.slot_offsets[slot % row.slot_offsets.length] : [0, 0];
    const p = W.resolve(row.position);
    return [p[0] + +off[0], p[1] + +off[1]];
  }
  function release(id) { delete spots.claims[id]; delete spots.slots[id]; }
  const claimCount = id => Object.values(spots.claims).filter(v => v === id).length;
  const sameMap = (catMap, p) => !catMap || W.mapAt(p[0], p[1]) === catMap;
  function freeSlot(row) {
    const used = Object.keys(spots.claims).filter(id => spots.claims[id] === row.id).map(id => spots.slots[id]);
    const limit = +row.capacity > 0 ? +row.capacity : used.length + 1;
    for (let i = 0; i < limit; i++) {
      if (used.includes(i)) continue;
      const p = spotPoint(row.id, i);
      if (W.navSafe(p[0], p[1])) return i;
    }
    return -1;
  }
  function chooseSpot(cat, avoid = '') {
    release(cat.id);
    const NS = D.nap_spots, catMap = W.mapAt(cat.x, cat.y);
    let best = '', bestSlot = 0, score = -Infinity;
    for (const row of comfySpots()) {
      const p = W.resolve(row.position);
      if (!sameMap(catMap, p) || !W.navSafe(p[0], p[1])) continue;
      if (row.id === avoid || claimCount(row.id) >= +row.capacity) continue;
      if (cat.traits.includes('reclusive') && (+row.quiet < +NS.quiet_minimum || claimCount(row.id) > 0)) continue;
      const slot = freeSlot(row);
      if (slot < 0) continue;
      let value = +row.comfort * +NS.comfort_weight - Math.hypot(cat.x - p[0], cat.y - p[1]);
      if (cat.traits.includes('sociable')) value += claimCount(row.id) * +NS.company_weight;
      if (value > score) { score = value; best = row.id; bestSlot = slot; }
    }
    if (!best) {
      let nearest = Infinity;
      for (const row of NS.fallbacks) {
        if (row.id === avoid) continue;
        const p = W.resolve(row.position);
        if (!sameMap(catMap, p) || !W.navSafe(p[0], p[1])) continue;
        const cost = (cat.x - p[0]) ** 2 + (cat.y - p[1]) ** 2 + claimCount(row.id) * +NS.fallback_spacing_cost;
        if (cost < nearest) { nearest = cost; best = row.id; bestSlot = freeSlot(row); }
      }
    }
    if (!best) {
      for (const row of NS.spots) {
        const p = W.resolve(row.position);
        if (!sameMap(catMap, p) || !W.navSafe(p[0], p[1])) continue;
        best = row.id; bestSlot = 0; break;
      }
    }
    if (!best) best = NS.spots[0].id;
    spots.claims[cat.id] = best; spots.slots[cat.id] = bestSlot; cat.nap.slot = bestSlot;
    return best;
  }
  function restoreSpots() {
    spots.claims = {}; spots.slots = {};
    for (const cat of S.list) if (['travel', 'sleep'].includes(cat.nap.state) && getSpot(cat.nap.spot)) { spots.claims[cat.id] = cat.nap.spot; spots.slots[cat.id] = cat.nap.slot; }
    // Heading for a built bed that no longer fits (the map changed): somewhere else, then.
    for (const cat of S.list) if (cat.nap.state === 'travel' && !getSpot(cat.nap.spot)) { cat.nap.spot = chooseSpot(cat); cat.nap.travel = 0; }
  }
  // build.js: who sleeps on a built bed, and sending cats elsewhere when it's moved or taken back.
  const asleepAt = id => S.list.filter(c => c.nap.state === 'sleep' && c.nap.spot === id).map(c => c.name);
  function leaveSpot(id) {
    for (const cat of S.list) if (cat.nap.state === 'travel' && cat.nap.spot === id) { cat.nap.spot = chooseSpot(cat); cat.nap.travel = 0; }
  }

  // ---------- cat_social.gd ----------
  const social = { cells: new Map(), next: 0 };
  function refreshSocial() {
    if (S.elapsed < social.next && social.cells.size) return;
    social.next = S.elapsed + +D.social.refresh_seconds; social.cells.clear();
    const r = +D.social.radius;
    for (const cat of S.list) {
      const key = Math.trunc(cat.x / r) + ',' + Math.trunc(cat.y / r);
      if (!social.cells.has(key)) social.cells.set(key, []);
      social.cells.get(key).push(cat.id);
    }
  }
  function nearby(cat) {
    const r = +D.social.radius, cx = Math.trunc(cat.x / r), cy = Math.trunc(cat.y / r), out = [];
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
      for (const id of social.cells.get(x + ',' + y) || []) {
        const o = S.byId[id];
        if (id !== cat.id && o && (cat.x - o.x) ** 2 + (cat.y - o.y) ** 2 <= r * r) out.push(id);
      }
    }
    return out.sort();
  }
  function partnerOf(cat) {
    for (const id of nearby(cat)) {
      const o = S.byId[id];
      if (o.brain.space <= 0 && D.social.partner_activities.includes(o.activity)) return id;
    }
    return '';
  }
  function crowded(cat, delta) {
    if (!cat.traits.includes('reclusive')) return false;
    let count = 0, playing = false;
    for (const id of nearby(cat)) {
      const o = S.byId[id];
      if (D.social.work_activities.includes(cat.activity) && D.social.work_activities.includes(o.activity)) continue;
      count++; playing = playing || o.activity === 'PLAY';
    }
    const C = D.social;
    cat.brain.crowd = count >= +C.crowd_count ? Math.min(+C.crowd_seconds, cat.brain.crowd + delta) : 0;
    cat.brain.patience = count === 1 && playing ? Math.min(hours(+C.play_patience_hours), cat.brain.patience + delta) : 0;
    return cat.brain.space <= 0 && (cat.brain.crowd >= +C.crowd_seconds || cat.brain.patience >= hours(+C.play_patience_hours));
  }

  // ---------- cat_sanctuary.gd ----------
  // The live sanctuary. list keeps arrival order (the game's `order`).
  // wild: the wild cats (Mugi until she's tamed, and the current sighting);
  // trust: hearts per tamed cat (world_state.gd trust); recent: each cat's
  // latest event line (record_event); events: what the page should announce;
  // crouched: you're crouching; lastTaming: how the last try went.
  const S = {
    list: [], byId: {}, elapsed: 0, worldSeconds: 0, cursor: 0, workRetry: {}, routes: {}, attended: '', tasks: [],
    wild: [], trust: {}, recent: {}, eventSeq: 0, gestureAt: -Infinity, clue: '', events: [], world: null, crouched: false, lastTaming: null, reach: 0,
    day() { return +D.world.first_day + Math.floor(this.worldSeconds / dayLength()); },
  };
  const LOG = (...a) => (KA.log ? KA.log.emit(...a) : false);

  // Where the cast's roll meets the game's record (cat_record.gd make): a tamed
  // cat with its job, its home from cats.json, full energy and a little time
  // already awake.
  function makeCat(c, index, rescued = true) {
    const traits = [c.traits.work, c.traits.sociability, c.traits.bravery]; // traits.json axes order
    const id = c.id === 'mugi' ? 'mugi' : 'cat-' + String(index).padStart(6, '0');
    const homes = D.cats.homes;
    const home = W.resolve(homes[index % homes.length]);
    const cat = {
      id, number: index, slot: c.slot, name: c.name, pronoun: c.pronoun, breed: c.breed, coat: c.coat, eyes: c.eyes, category: c.category,
      painted: !!c.painted, coatId: c.coatId || '', traits, aptitude: c.job, job: c.job,
      x: home[0], y: home[1], home, target: home.slice(), rescued,
      energy: +D.cats.energy.maximum, mood: rescued ? D.cats.moods.tamed : D.cats.moods.wild, activity: rescued ? 'ROAM' : 'WILD_WARY', rest_requested: false,
      brain: brainState(), nap: napState(), last_update: S.elapsed, next_update: S.elapsed,
      // cat_record.gd: experience in each job, tasks done, the current task's progress, the forager's focus.
      xp: Object.fromEntries(Object.keys(D.jobs.jobs).map(j => [j, 0])), task_count: 0, task_progress: 0, focus: String(D.cats.default_focus),
      // cat_record.gd: what's known of it, its bond, and following.
      seen: rescued, first_seen_region: '', first_seen_day: 0, last_seen_day: 0, last_seen: [0, 0], descriptor_number: 0, spotted_by: '',
      bond_points: 0, last_bond_day: 0, last_bond_action: '', pets_total: 0, last_pet_day: 0, pets_on_last_pet_day: 0, favorite: false,
      follow: false, follow_distance: 0,
      // Taming: points so far, the traits shown, and the game minute it's ready again.
      phase: rescued ? 'RESCUED' : 'WARY', taming_points: rescued ? T.toTame() : 0, taming_revealed: rescued ? T.config.reveal_order.slice() : [], taming_cooldown_until: 0, met: false,
    };
    if (!rescued) cat.job = '';
    cat.nap.awake = hours(+D.rhythm.initial_awake_hours) * (pickSeed(cat, 'initial-awake', 0) % 10001) / 10000;
    // The game's homes are from its older map; a cat whose home isn't open
    // ground on the 0.17 map starts on the nearest open ground instead.
    if (!W.navSafe(cat.x, cat.y)) {
      const p = W.nearestOpen(cat.x, cat.y);
      if (p) { cat.x = p[0]; cat.y = p[1]; }
    }
    cat.px = cat.x; cat.py = cat.y; cat.moved = 0;
    return cat;
  }

  // Mugi keeps her :8444 self (data/cats/authored.json): name, traits and job.
  let castKey = '', castRows = null, serverRows = null;
  // The test server's own cats, for a world that starts from scratch. It doesn't
  // roll them: cat_record.gd make() gives each number its name, coat, traits and
  // job, so every new world has the same cats in the same order. How they look is
  // art_catalog.gd for_cat and cat_art.json: these are its ten painted cats.
  const ART = {
    'CAT-001': ['dsh', 'bicolor', ['orange', 'white'], 'gold'], 'CAT-002': ['longhair', 'calico', ['black', 'orange', 'white'], 'hazel'],
    'CAT-003': ['dsh', 'tuxedo', ['black', 'white'], 'green'], 'CAT-005': ['dsh', 'tabby', ['orange'], 'gold'],
    'CAT-006': ['dsh', 'solid', ['black'], 'gold'], 'CAT-009': ['longhair', 'solid', ['silver'], 'gold'],
    'CAT-010': ['longhair', 'solid', ['silver'], 'blue'], 'CAT-028': ['dsh', 'tabby', ['silver'], 'green'],
    'CAT-051': ['longhair', 'solid', ['black'], 'copper'], 'CAT-052': ['dsh', 'solid', ['black'], 'green'],
  };
  const ART_FIRST = ['CAT-002', 'CAT-003', 'CAT-005', 'CAT-001', 'CAT-010', 'CAT-009', 'CAT-006', 'CAT-028', 'CAT-051', 'CAT-052'];
  const ART_NAMED = { Kohaku: 'CAT-001', Suzu: 'CAT-003', Kumo: 'CAT-009', Hana: 'CAT-010' };
  const ART_REST = ['CAT-001', 'CAT-002', 'CAT-003', 'CAT-005', 'CAT-006', 'CAT-009', 'CAT-010', 'CAT-028', 'CAT-051', 'CAT-052'];
  const SERVER_CATS = 120;
  function serverCast() {
    if (serverRows) return serverRows;
    const { names, coats } = D.cats, axes = D.traits.axes, jobs = Object.keys(D.jobs.jobs);
    serverRows = Array.from({ length: SERVER_CATS }, (_, n) => {
      const a = n ? null : D.authored.cats.mugi, first = a ? a.name : names[(n - 1) % names.length];
      const t = a ? a.traits : axes.map((pair, axis) => pair[(n >> axis) % 2]);
      const [breed, pattern, colors, eyes] = ART[ART_FIRST[n] || ART_NAMED[first] || ART_REST[n % ART_REST.length]];
      return {
        id: a ? 'mugi' : 'c' + n, category: a ? 'first' : 'generated', name: n > names.length ? `${first} ${1 + Math.floor((n - 1) / names.length)}` : first,
        pronoun: a ? 'she' : 'they', breed, coat: { pattern, colors }, eyes, painted: true, coatId: a ? a.coat : coats[n % coats.length],
        traits: { work: t[0], sociability: t[1], bravery: t[2] }, job: a ? a.aptitude : T.collisionFreeJob(t, jobs[n % jobs.length]),
        slot: n + 1, regionLabel: 'Shrine Hollow', level: a ? 0 : 1,
      };
    });
    return serverRows;
  }
  function rollCast(world) {
    if (world.server) return serverCast().map(c => ({ ...c }));
    const key = `${world.seed}|${world.mockBreeds !== false}|${!!world.mugiRoll}`;
    if (key === castKey) return castRows.map(c => ({ ...c }));
    const { cast } = KA.cast.buildCast(world.seed, [], { mockBreeds: world.mockBreeds !== false, mugiRandom: !!world.mugiRoll });
    const a = D.authored && D.authored.cats.mugi;
    if (a) {
      const m = cast[0], t = a.traits;
      m.name = a.name; m.job = a.aptitude;
      m.traits = { work: t[0], sociability: t[1], bravery: t[2] };
      // Her painted coat is :8444's ginger (authored "coat"), drawn as an orange tabby.
      if (m.painted) { m.coat = { pattern: 'tabby', colors: ['orange'] }; m.coatId = a.coat; }
    }
    castKey = key; castRows = cast;
    return cast.map(c => ({ ...c }));
  }

  // Sets how many of the cast are tamed: adds the next ones in arrival order,
  // or lets the last ones go (the dev control).
  // The dev control: tames the next cats of the cast that aren't tamed yet (a
  // wild one where it stands), or lets the last ones go.
  function setTamed(world, n) {
    const cast = rollCast(world);
    n = Math.max(0, Math.min(cast.length, n));
    while (S.list.length > n) {
      const c = S.list.pop();
      delete S.byId[c.id]; release(c.id); delete S.routes[c.id]; delete S.workRetry[c.id]; delete S.trust[c.id]; delete S.recent[c.id];
    }
    for (let i = 0; S.list.length < n && i < cast.length; i++) {
      if (S.list.some(c => c.number === i)) continue;
      const wild = S.wild.find(w => w.number === i);
      const cat = makeCat(cast[i], i);
      if (wild) { cat.x = wild.x; cat.y = wild.y; cat.px = cat.x; cat.py = cat.y; S.wild = S.wild.filter(w => w !== wild); WILD.forget(wild.id); delete S.routes[wild.id]; }
      S.list.push(cat); S.byId[cat.id] = cat;
      S.trust[cat.id] = Math.max(S.trust[cat.id] || 0, +D.cats.trust.initial);
      ensureKnown(cat);
    }
    world.tamed = n;
    syncWild();
  }

  function start(world) {
    S.list = []; S.byId = {}; S.elapsed = 0; S.worldSeconds = 0; S.cursor = 0; S.workRetry = {}; S.routes = {}; S.attended = ''; S.tasks = [];
    S.wild = []; S.trust = {}; S.recent = {}; S.eventSeq = 0; S.gestureAt = -Infinity; S.clue = ''; S.events = []; S.world = world; S.crouched = false; S.lastTaming = null;
    WILD.reset();
    spots.claims = {}; spots.slots = {}; social.cells.clear(); social.next = 0;
    setTamed(world, world.tamed || 0);
  }

  // cat_sanctuary.gd advance: the bounded rotating scheduler. Cats near you
  // update every half second, the rest every five, at most five seconds at once.
  function advance(delta, player) {
    const dayBefore = S.day();
    S.worldSeconds += delta;
    if (S.day() !== dayBefore) LOG('world_day', { day: S.day() });
    S.elapsed += Math.max(0, delta);
    tickWild(player);
    if (!S.list.length) return;
    const att = S.attended && S.byId[S.attended];
    if (att && !['sleep', 'waking'].includes(att.nap.state)) att.last_update = S.elapsed;
    refreshSocial();
    const C = D.cats.scheduler, count = Math.min(+C.max_visits, S.list.length);
    for (let v = 0; v < count; v++) {
      S.cursor %= S.list.length;
      const cat = S.list[S.cursor++];
      if (S.elapsed < cat.next_update) continue;
      const near = cat.follow || (player && (player[0] - cat.x) ** 2 + (player[1] - cat.y) ** 2 < (+C.near_radius) ** 2);
      const step = Math.min(+C.max_step, Math.max(0, S.elapsed - cat.last_update));
      cat.last_update = S.elapsed;
      cat.next_update = S.elapsed + (near ? +C.near_interval : +C.far_interval);
      cat.px = cat.x; cat.py = cat.y; cat.moveStart = S.elapsed; cat.moveTime = Math.max(0.001, cat.next_update - S.elapsed);
      if (S.attended !== cat.id || ['sleep', 'waking'].includes(cat.nap.state)) {
        const before = snapshot(cat);
        tickTamed(cat, step, player);
        logChanges(cat, before);
      }
    }
  }

  function tickTamed(cat, delta, player) {
    // _tick_rescued: a companion follows you (its energy holds while it does)
    // and earns pathfinder experience every so far it walks.
    if (cat.follow && !player) cat.follow = false;
    if (cat.follow && D.cats.energy.following_paused) {
      cat.activity = 'FOLLOW';
      cat.mood = D.cats.moods.following;
      const F = D.cats.following, sx = cat.x, sy = cat.y;
      moveCat(cat, [player[0] + +F.offset[0], player[1] + +F.offset[1]], delta, +D.cats.routine.speeds.following);
      cat.follow_distance += Math.hypot(cat.x - sx, cat.y - sy);
      if (cat.follow_distance >= +F.xp_distance) { cat.follow_distance -= +F.xp_distance; cat.xp[F.xp_job] += +F.xp_amount; }
      return;
    }
    if (cat.nap.state) { tickNap(cat, delta); return; }
    if (S.attended === cat.id) return;
    if (due(cat)) {
      beginNap(cat, chooseSpot(cat));
      cat.activity = 'NAP_TRAVEL';
      return;
    }
    tickAwake(cat, delta, player);
  }

  // ---------- work (cat_sanctuary.gd _work_ready, _tick_work; cat_jobs.gd; cat_rules.gd) ----------
  // A cat can work once its job's station is repaired, there's what the job
  // uses in shared storage, and (for the courier) something in the trail cache.
  // When it can't, it tries again after half an in-game hour.
  const ST = () => KA.stations;
  const shared = () => KA.gather.state.shared;
  const trail = () => ST().state.cache;
  const RETRY_HOURS = () => +ST().data.stations.retry_in_game_hours;
  const afford = (stock, cost) => Object.entries(cost || {}).every(([k, n]) => (stock[k] || 0) >= n);
  const cacheTotal = () => Object.values(trail()).reduce((a, b) => a + b, 0);
  function workReady(cat) {
    const job = D.jobs.jobs[cat.job];
    if (!job) return { ok: false, reason: 'no_job' };
    const ready = ST().jobStationReady(cat);
    if (!ready.ok) return ready;
    if (job.cost && !afford(shared(), job.cost)) return { ok: false, reason: 'no_input' };
    if (job.effect === 'deliver' && !cacheTotal()) return { ok: false, reason: 'no_cache' };
    return { ok: true, reason: '', point: ready.point, type: ready.type };
  }
  function factor(cat, channel) {
    let out = 1;
    for (const id of cat.traits) {
      let v = (D.traits.traits[id].effects || {})[channel];
      if (v && typeof v === 'object') v = v[cat.job];
      out *= v === undefined ? 1 : +v;
    }
    return out;
  }
  function overrideValue(cat, channel, fallback) {
    for (const id of cat.traits) { const e = D.traits.traits[id].effects || {}; if (channel in e) return +e[channel]; }
    return fallback;
  }
  const workingAlone = cat => !nearby(cat).some(id => D.social.work_activities.includes(S.byId[id].activity));
  function workSpeed(cat) {
    const A = D.activities;
    let v = +D.cats.work.base_speed * factor(cat, 'work_speed');
    if (cat.aptitude === cat.job) v *= +D.cats.work.aptitude_factor;
    if (cat.traits.includes('reclusive') && A.solo_jobs.includes(cat.job) && workingAlone(cat)) v *= +A.solo_work_speed;
    if (cat.traits.includes('lazy') && cat.energy > +A.well_rested_threshold) v *= +A.well_rested_speed;
    return v * +A.work_rate_multiplier * +((A.job_rate_multipliers || {})[cat.job] || 1);
  }
  const jobLevel = xp => D.jobs.levels.reduce((lv, need, i) => (xp >= need ? i : lv), 0);
  const skillBonus = cat => (jobLevel(cat.xp[cat.job] || 0) >= +D.jobs.skill_bonus.minimum_level ? +D.jobs.skill_bonus.amount : 0);
  // cat_defs.gd build_forage_cycle: a smooth weighted rotation of what a forager brings.
  let cycle = null;
  function forageCycle() {
    if (cycle) return cycle;
    const w = D.jobs.jobs[D.cats.foraging_job].output_weights, ids = Object.keys(w), total = ids.reduce((a, k) => a + +w[k], 0), credit = {};
    ids.forEach(k => { credit[k] = 0; });
    cycle = [];
    for (let i = 0; i < total; i++) {
      let best = '';
      for (const k of ids) { credit[k] += +w[k]; if (!best || credit[k] > credit[best]) best = k; }
      cycle.push(best); credit[best] -= total;
    }
    return cycle;
  }
  function forageItem(cat) {
    const job = D.jobs.jobs[D.cats.foraging_job];
    if (cat.focus !== job.mixed_focus) return cat.focus;
    const c = forageCycle(), offset = parseInt(KA.sha256(cat.id).slice(0, 7), 16) % c.length;
    return c[(Math.max(0, cat.task_count - 1) + offset) % c.length];
  }
  // cat_jobs.gd complete: one task done. (Mugi's "Generous Portions" needs four
  // trust hearts; trust comes with taming, so it's not active yet.)
  function completeJob(cat) {
    const job = D.jobs.jobs[cat.job], stock = shared(), cache = trail(), add = KA.gather.add;
    if (job.effect === 'gather' && !job.focus.includes(cat.focus)) return;
    const beforeStock = { ...stock }, beforeCache = { ...cache };
    let clue = '';
    if (job.cost) { if (!afford(stock, job.cost)) return; for (const [k, n] of Object.entries(job.cost)) stock[k] -= n; }
    cat.xp[cat.job] = (cat.xp[cat.job] || 0) + +D.jobs.xp_per_task;
    cat.task_count += 1;
    const bonus = skillBonus(cat);
    if (job.effect === 'cook') add(stock, job.output, +job.amount + (signatureActive(cat) ? +signatureOf(cat).amount : 0));
    else if (job.effect === 'gather') add(cache, forageItem(cat), +job.amount + bonus);
    else if (job.effect === 'mine') {
      add(cache, job.output, +job.amount + bonus);
      if (cat.task_count % overrideValue(cat, 'gem_interval', +job.gem_interval) === 0) add(cache, job.rare_output, +job.rare_amount);
    } else if (job.effect === 'deliver') {
      let capacity = +job.capacity + bonus;
      for (const k of Object.keys(cache)) { const n = Math.min(capacity, cache[k]); cache[k] -= n; add(stock, k, n); capacity -= n; }
    } else if (job.effect === 'scout') {
      // The first cat still wild leaves fresh pawprints where it is.
      const wild = S.wild[0];
      if (wild) { clue = 'Fresh pawprints · ' + (W.regionName(wild.x, wild.y) || ''); S.clue = clue; S.clueCat = wild.id; }
    }
    S.tasks.push({ id: cat.id, job: cat.job, at: S.elapsed });
    if (S.tasks.length > 20) S.tasks.shift();
    // _complete_job's log lines.
    const added = {}, spent = {};
    for (const k of Object.keys(stock)) {
      if (stock[k] > beforeStock[k]) added[k] = stock[k] - beforeStock[k];
      if (stock[k] < beforeStock[k]) spent[k] = beforeStock[k] - stock[k];
    }
    if (job.effect === 'cook') {
      LOG('cat_cooked', { used: spent, made: added }, [cat.id]);
      if ((added[job.output] || 0) > +job.amount) LOG('cat_signature', { signature: signatureText(cat), what: 'extra', amount: added[job.output] - +job.amount, item: job.output }, [cat.id]);
    } else if (job.effect === 'gather' || job.effect === 'mine') {
      for (const k of Object.keys(cache)) {
        const n = cache[k] - (beforeCache[k] || 0);
        if (n <= 0) continue;
        if (k === job.rare_output) LOG('cat_found_gem', { amount: n, nth: cat.task_count }, [cat.id]);
        else LOG('cat_gathered', { item: k, amount: n, place: W.regionName(cat.x, cat.y) || '' }, [cat.id]);
      }
    } else if (job.effect === 'deliver') LOG('cat_delivered', { items: added, to: 'shared' }, [cat.id]);
    else if (job.effect === 'scout') LOG('cat_found_clue', { clue, what: clue ? 'found' : 'none' }, [cat.id], clue ? '' : 'no_clue');
  }
  function tickWork(cat, delta) {
    const job = D.jobs.jobs[cat.job], ready = ST().jobStationReady(cat);
    if (!ready.ok) {
      cat.activity = 'WAITING_STATION';
      S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: ready.reason };
      LOG('cat_task_blocked', { job: cat.job, explanation: '' }, [cat.id], ready.reason);
      cat.brain.remaining = 0;
      return;
    }
    cat.activity = job.effect === 'deliver' ? 'DELIVER' : 'WORK';
    cat.mood = job.mood || D.cats.moods.working;
    moveCat(cat, ready.point, delta, +D.cats.routine.speeds.working);
    if (Math.hypot(cat.x - ready.point[0], cat.y - ready.point[1]) > +D.cats.work.arrival_distance) return;
    if (job.cost && !afford(shared(), job.cost)) { cat.activity = 'WAITING_HERBS'; S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: 'no_input' }; LOG('cat_task_blocked', { job: cat.job, explanation: '' }, [cat.id], 'no_input'); return; }
    if (job.effect === 'deliver' && !cacheTotal()) { cat.activity = 'WAITING_CACHE'; S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: 'no_cache' }; LOG('cat_task_blocked', { job: cat.job, explanation: '' }, [cat.id], 'no_cache'); return; }
    cat.task_progress += delta * workSpeed(cat) / +job.seconds;
    while (cat.task_progress >= 1) {
      if (job.effect === 'deliver' && !cacheTotal()) { cat.task_progress = Math.min(1, cat.task_progress); cat.activity = 'WAITING_CACHE'; break; }
      if (job.cost && !afford(shared(), job.cost)) { cat.task_progress = Math.min(1, cat.task_progress); cat.activity = 'WAITING_HERBS'; break; }
      cat.task_progress -= 1;
      completeJob(cat);
    }
  }

  function tickAwake(cat, delta, player) {
    cat.brain.space = Math.max(0, cat.brain.space - delta);
    const retry = S.workRetry[cat.id];
    if (retry) {
      const check = workReady(cat);
      const preserve = retry.deferred && cat.brain.activity && cat.brain.activity !== 'work';
      if (check.ok && !preserve) cat.brain.remaining = 0;
      else if (!check.ok && S.elapsed >= retry.until) cat.brain.remaining = 0;
    }
    if (crowded(cat, delta)) {
      const who = nearby(cat);
      LOG('cat_crowded', { count: who.length, who, minutes: Math.max(cat.brain.crowd, cat.brain.patience) * 24 * 60 / dayLength() }, [cat.id]);
      cat.brain.space = hours(+D.social.wants_space_hours);
      startActivity(cat, 'wander');
      cat.brain.remaining = hours(+D.social.escape_hours);
      cat.target = quietPoint(cat);
    }
    if (cat.brain.remaining <= 0) {
      if (cat.brain.reaction) {
        const reaction = cat.brain.reaction;
        startActivity(cat, D.activities.wake_reactions[reaction].activity);
        cat.brain.remaining = Math.min(cat.brain.remaining, hours(+D.activities.reaction_hours));
        // A sociable cat wakes up and comes over to whoever is closest: you.
        if (reaction === 'sociable') {
          cat.brain.partner = '';
          if (player) { const off = D.social.hang_offset; cat.target = [player[0] + +off[0], player[1] + +off[1]]; cat.cameToSay = S.elapsed; }
        }
        if (reaction === 'lazy' || reaction === 'cautious') cat.target = [cat.x, cat.y];
        if (reaction === 'reclusive') cat.target = quietPoint(cat);
        cat.brain.reaction = '';
      } else {
        // A cat that can work starts a work session first; later choices are weighted.
        const forced = cat.job && !cat.brain.activity && workReady(cat).ok ? 'work' : '';
        startActivity(cat, forced);
      }
    }
    const step = Math.min(delta, cat.brain.remaining);
    cat.brain.remaining = Math.max(0, cat.brain.remaining - step);
    const act = cat.brain.activity;
    drain(cat, step, act);
    if (act === 'work' && cat.job) {
      tickWork(cat, step);
      if (['WAITING_HERBS', 'WAITING_CACHE', 'WAITING_STATION'].includes(cat.activity)) cat.brain.remaining = 0;
      return;
    }
    cat.activity = act.toUpperCase();
    cat.mood = cat.brain.space > 0 ? 'wary' : act === 'wander' ? 'curious' : ['play', 'hang'].includes(act) ? 'content' : 'calm';
    if (act === 'hang' && cat.brain.partner) {
      const p = S.byId[cat.brain.partner];
      if (!p || !D.social.partner_activities.includes(p.activity) || p.brain.space > 0) { cat.brain.remaining = 0; return; }
      const off = D.social.hang_offset;
      cat.target = [p.x + +off[0], p.y + +off[1]];
    }
    moveCat(cat, cat.target, step, +D.cats.routine.speeds.idle);
  }

  function startActivity(cat, forced) {
    const check = cat.job ? workReady(cat) : { ok: false, reason: 'no_job' };
    const canWork = !!cat.job && check.ok;
    if (forced === 'work' && !canWork) forced = '';
    if (!canWork && cat.job) { S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: check.reason }; LOG('cat_task_blocked', { job: cat.job, explanation: '' }, [cat.id], check.reason); }
    if (forced && forced !== 'work' && S.workRetry[cat.id]) S.workRetry[cat.id].deferred = true;
    else if (canWork && (forced === 'work' || (!forced && S.workRetry[cat.id]))) {
      const was = S.workRetry[cat.id] ? S.workRetry[cat.id].reason : '';
      if (forced === 'work') delete S.workRetry[cat.id];
      else if (was === 'station_broken') { forced = 'work'; delete S.workRetry[cat.id]; }
    }
    choose(cat, partnerOf(cat), canWork, forced);
    if (canWork && S.workRetry[cat.id] && (S.workRetry[cat.id].reason !== 'station_broken' || cat.brain.activity === 'work')) delete S.workRetry[cat.id];
    LOG('cat_activity', { activity: cat.brain.activity, weights: weights(cat, partnerOf(cat), canWork) }, [cat.id]);
    cat.target = roamPoint(cat);
  }

  // Roaming goes to one of the home region's roaming points. (A brave cat may also
  // roam explored regions next door; nothing past the shrine is explored yet.)
  function roamPoint(cat) {
    const A = D.activities, allowed = [A.home_region];
    const pick = pickSeed(cat, 'roam', cat.brain.choices);
    // A cat in the mood to play heads for a toy you've put down (build.js, ASCII only).
    if (cat.brain.activity === 'play' && KA.build) {
      const toys = KA.build.toys().filter(p => W.navSafe(p[0], p[1]) && W.mapAt(p[0], p[1]) === W.mapAt(cat.x, cat.y));
      if (toys.length) { const p = toys[pick % toys.length], a = (pick % 8) / 8 * Math.PI * 2; return [p[0] + Math.cos(a) * 14, p[1] + Math.sin(a) * 14]; }
    }
    const region = allowed[pick % allowed.length], points = A.roaming_points[region];
    return W.resolve(points[Math.floor(pick / allowed.length) % points.length]);
  }

  function quietPoint(cat) {
    let best = W.resolve(D.activities.home_point), score = Infinity;
    const NS = D.nap_spots, catMap = W.mapAt(cat.x, cat.y);
    for (const spot of NS.spots) {
      if (+spot.quiet < +NS.quiet_minimum) continue;
      const p = W.resolve(spot.position);
      if (!W.navSafe(p[0], p[1])) continue;
      if (catMap && W.mapAt(p[0], p[1]) !== catMap) continue;
      let cost = Math.hypot(cat.x - p[0], cat.y - p[1]);
      for (const o of S.list) if (o.id !== cat.id && Math.hypot(o.x - p[0], o.y - p[1]) < +D.social.radius) cost += +NS.comfort_weight;
      if (cost < score) { score = cost; best = p; }
    }
    return best;
  }

  function tickNap(cat, delta) {
    cat.brain.space = Math.max(0, cat.brain.space - delta);
    const R = D.rhythm;
    if (cat.nap.state === 'travel') {
      if (S.attended === cat.id) return;
      cat.activity = 'NAP_TRAVEL'; cat.mood = 'sleepy';
      cat.nap.travel += delta;
      const p = spotPoint(cat.nap.spot, cat.nap.slot);
      moveCat(cat, p, delta, +D.cats.routine.speeds.resting);
      if (Math.hypot(cat.x - p[0], cat.y - p[1]) <= +R.arrival_distance) {
        cat.nap.state = 'sleep'; cat.activity = 'SLEEP';
        if (cat.nap.spot.startsWith('built-')) { cat.x = p[0]; cat.y = p[1]; } // settle into the middle of a built bed
      }
      else if (cat.nap.travel >= +R.travel_timeout_seconds) {
        const previous = cat.nap.spot;
        release(cat.id); cat.nap.spot = chooseSpot(cat, previous); cat.nap.travel = 0;
      }
    } else if (cat.nap.state === 'sleep') {
      cat.activity = 'SLEEP'; cat.mood = 'sleepy';
      const spot = getSpot(cat.nap.spot);
      if (recover(cat, delta, spot ? +spot.comfort : 1)) { release(cat.id); wakeUp(cat); finishWake(cat); }
    } else if (cat.nap.state === 'waking') {
      cat.nap.waking = Math.max(0, cat.nap.waking - delta);
      if (cat.nap.waking <= 0) { cat.nap.state = ''; cat.activity = 'ROAM'; finishWake(cat); }
    }
  }
  function finishWake(cat) {
    if (cat.energy < +D.rhythm.wake_safety) cat.rest_requested = true;
    const nap = cat.nap;
    if (nap.has_pending_job) {
      if (cat.job !== nap.pending_job) { cat.task_progress = 0; delete S.workRetry[cat.id]; }
      cat.job = nap.pending_job;
      if (nap.pending_focus) cat.focus = nap.pending_focus;
      nap.pending_job = ''; nap.pending_focus = ''; nap.has_pending_job = false;
    }
    wakeReaction(cat);
    cat.brain.crowd = 0; cat.brain.patience = 0;
    cat.next_update = S.elapsed;
  }

  // cat_sanctuary.gd _move: follow a grid route to the destination, sidestep when stuck.
  function moveCat(cat, dest, delta, speed) {
    if (!dest || !isFinite(dest[0]) || !isFinite(dest[1])) return;
    const startMap = W.mapAt(cat.x, cat.y);
    if (!startMap || W.mapAt(dest[0], dest[1]) !== startMap) return;
    const M = D.cats.movement;
    if (Math.hypot(cat.x - dest[0], cat.y - dest[1]) < +M.stop_distance) return;
    let route = S.routes[cat.id];
    if (!route || Math.hypot(route.dest[0] - dest[0], route.dest[1] - dest[1]) > +M.repath_distance) {
      route = { dest: dest.slice(), points: W.route(cat.x, cat.y, dest[0], dest[1]), index: 0 };
      S.routes[cat.id] = route;
    }
    if (!route.points.length) return;
    while (route.index < route.points.length && Math.hypot(cat.x - route.points[route.index][0], cat.y - route.points[route.index][1]) < +M.stop_distance) route.index++;
    const way = route.index < route.points.length ? route.points[route.index] : dest;
    let dx = way[0] - cat.x, dy = way[1] - cat.y;
    const len = Math.hypot(dx, dy), max = speed * delta;
    const sx = cat.x, sy = cat.y;
    const k = len > max ? max / len : 1;
    [cat.x, cat.y] = W.move(sx, sy, dx * k, dy * k);
    if (Math.hypot(cat.x - sx, cat.y - sy) < +M.stuck_distance && len > +M.stuck_target_distance) {
      const side = Math.min(+M.sideways_max, max);
      [cat.x, cat.y] = W.move(sx, sy, -dy / len * side, dx / len * side); // Vector2.orthogonal
      if (Math.hypot(cat.x - sx, cat.y - sy) < +M.stuck_distance) delete S.routes[cat.id];
    }
    if (cat.x !== sx || cat.y !== sy) cat.facing = KA.iso.toScreen(cat.x - sx, cat.y - sy)[0] < 0 ? -1 : 1;
  }

  // ---------- looking at a cat ----------
  function attend(id) { S.attended = id || ''; }
  // The nearest cat within the game's select range (cats.json interaction_select_range).
  function nearest(x, y) {
    let best = null, d = +D.cats.interaction_select_range;
    for (const c of all()) { const k = Math.hypot(c.x - x, c.y - y); if (k <= d) { d = k; best = c; } }
    return best;
  }
  const all = () => S.list.concat(S.wild);
  const get = id => S.byId[id] || S.wild.find(w => w.id === id) || null;
  const labelOf = (a, cat) => (a === 'WORK' && cat && D.jobs.jobs[cat.job] ? D.jobs.jobs[cat.job].activity_label : D.activities.labels[a] || D.rhythm.activity_labels[a] || D.cats.activity_labels[a] || a);
  const markOf = a => D.activities.marks[a] || '';
  function energyLabel(cat) {
    const labels = D.cats.energy.labels;
    return cat.energy >= +labels[0].minimum ? labels[0].label : cat.energy <= tiredLine(cat) ? labels[labels.length - 1].label : labels[1].label;
  }

  // ---------- what's known of a cat (cat_knowledge.gd) ----------
  // Unseen, logged (seen, not tamed) or tamed. Until a cat is tamed you know its
  // coat and where it was first and last seen, nothing more (D-004).
  const knowledge = cat => (cat.rescued ? 'tamed' : cat.seen ? 'logged' : 'unseen');
  // The coat in a few words, as the game's coat_labels do for its own coats.
  function coatWords(cat) {
    if (cat.painted && D.cats.coat_labels[cat.coatId]) return D.cats.coat_labels[cat.coatId];
    const K = KA.cast, coat = cat.coat, P = K.PATTERNS[coat.pattern];
    const colors = coat.colors.filter(c => c !== 'white' || coat.pattern === 'solid').map(c => K.COLOR_LABEL[c] || c);
    if (coat.pattern === 'solid') return `${colors.join(' & ')} cat`;
    if (coat.pattern === 'tabby') return `${colors.join(' & ')} tabby`;
    return `${colors.join(' & ')} ${P.label.toLowerCase()}`;
  }
  const coatKey = cat => (cat.painted ? 'painted:' + cat.coatId : JSON.stringify(cat.coat));
  const shortLabel = cat => coatWords(cat) + (cat.descriptor_number > 1 ? ` (${cat.descriptor_number})` : '');
  function displayLabel(cat) {
    if (knowledge(cat) === 'tamed') return cat.name;
    return `${coatWords(cat)} · ${cat.first_seen_region}` + (cat.descriptor_number > 1 ? ` (${cat.descriptor_number})` : '');
  }
  const regionLabel = (x, y) => W.regionName(x, y) || (W.maps[W.mapAt(x, y)] || {}).name || '';
  // _ensure_known: where it was first seen, and a number when another cat with
  // the same coat was first seen in the same place.
  function ensureKnown(cat) {
    if (!cat.rescued && !cat.seen) return;
    if (!cat.first_seen_region) {
      const p = cat.rescued ? [cat.x, cat.y] : cat.last_seen;
      cat.first_seen_region = regionLabel(p[0], p[1]);
      cat.first_seen_day = S.day(); cat.last_seen_day = S.day();
    }
    if (!cat.descriptor_number) {
      let n = 1;
      for (const o of all()) if (o.id !== cat.id && coatKey(o) === coatKey(cat) && o.first_seen_region === cat.first_seen_region) n = Math.max(n, o.descriptor_number + 1);
      cat.descriptor_number = n;
    }
  }

  // ---------- wild cats (spawn_mugi, ensure_sighting, _tick_wild) ----------
  // Mugi waits wild at her authored spot; once the shrine unlocks wild cats, the
  // next cat of the cast turns up at the game's next sighting spot, one at a time.
  function makeWild(c, index) {
    const cat = makeCat(c, index, false);
    const a = D.authored.cats[cat.id];
    let p = a && a.position ? W.resolve(a.position) : W.resolve(D.cats.sightings[(index - 1) % D.cats.sightings.length]);
    if (!W.navSafe(p[0], p[1])) p = W.nearestOpen(p[0], p[1]) || p;
    cat.x = p[0]; cat.y = p[1]; cat.px = cat.x; cat.py = cat.y; cat.target = p.slice();
    return cat;
  }
  function syncWild() {
    if (!S.world) return;
    const cast = rollCast(S.world), tamed = new Set(S.list.map(c => c.number));
    S.wild = S.wild.filter(w => !tamed.has(w.number));
    if (cast[0] && cast[0].id === 'mugi' && !tamed.has(0) && !S.wild.some(w => w.number === 0)) S.wild.push(makeWild(cast[0], 0));
    if (KA.stations && KA.stations.wildCatsUnlocked() && !S.wild.some(w => w.number > 0)) {
      for (let i = 1; i < cast.length; i++) if (!tamed.has(i)) { S.wild.push(makeWild(cast[i], i)); break; }
    }
  }
  // _record_sighting: logged the first time you're near, and its last-seen spot kept.
  function recordSighting(cat) {
    if (!cat.seen) {
      cat.first_seen_region = regionLabel(cat.x, cat.y);
      cat.first_seen_day = S.day();
      cat.seen = true;
      ensureKnown(cat);
      LOG('wild_logged', { region: cat.first_seen_region }, [cat.id]);
      S.events.push({ type: 'sighting', id: cat.id });
    }
    cat.seen = true;
    cat.last_seen_day = S.day();
    cat.last_seen = [cat.x, cat.y];
  }
  const nearCat = (cat, player) => !!player && Math.hypot(player[0] - cat.x, player[1] - cat.y) <= (S.reach || +D.cats.interaction_keep_range);
  function tickWild(player) {
    syncWild();
    const sight = +D.cats.sight_radius, C = D.cats.scheduler;
    for (const cat of S.wild) {
      const far = player ? Math.hypot(player[0] - cat.x, player[1] - cat.y) : Infinity;
      if (far <= sight) recordSighting(cat);
      if (S.elapsed < cat.next_update) continue;
      if (cat.met && !nearCat(cat, player)) cat.met = false;
      const step = Math.min(+C.max_step, Math.max(0, S.elapsed - cat.last_update));
      cat.last_update = S.elapsed;
      cat.next_update = S.elapsed + (far < +C.near_radius ? +C.near_interval : +C.far_interval);
      cat.px = cat.x; cat.py = cat.y; cat.moveStart = S.elapsed; cat.moveTime = Math.max(0.001, cat.next_update - S.elapsed);
      if (WILD.step(cat, S.elapsed, player, all(), cat.met || S.attended === cat.id, S.crouched)) moveCat(cat, cat.target, step, +D.cats.routine.speeds.idle);
    }
  }

  // ---------- taming (cat_sanctuary.gd tame, _tame, world_tame, world_actions) ----------
  const gameMinute = () => T.minuteAt(S.worldSeconds);
  function tame(cat, option, player, bag) {
    const o = S.lastTaming = { ...T.attempt(cat, option, gameMinute(), nearCat(cat, player), bag), id: cat.id, option };
    if (!o.ok) {
      if (o.reason === 'cooldown') LOG('taming_cooldown_refused', { option, minutes: o.minutes }, [cat.id], 'cooldown', 1);
      return o;
    }
    recordSighting(cat);
    LOG('taming_attempt', { option, result: o.result, points: o.points, total: cat.taming_points }, [cat.id], '', 1);
    if (o.revealed.length) LOG('taming_revealed', { count: o.revealed.length, total: cat.taming_revealed.length }, [cat.id], '', 1);
    if (o.tamed) rescue(cat);
    // A try it didn't like: the cat ends the meeting and walks off.
    else if (o.result === 'fail') { cat.met = false; if (S.attended === cat.id) S.attended = ''; WILD.walkAway(cat, player, S.elapsed); }
    cat.last_update = S.elapsed; cat.next_update = S.elapsed;
    return o;
  }
  function wildAction(cat, action, player, bag) {
    const option = T.optionFor(action);
    if (!option) return cat.met ? 'That wild-cat action is unavailable.' : 'Meet the wild cat before choosing an action.';
    const o = tame(cat, option, player, bag);
    return o.ok ? '' : T.reasonText(o.reason, o.minutes);
  }
  // world_state.gd register_rescue: tamed, with the first trust heart, at work
  // in its talent job; its name is revealed.
  function rescue(cat) {
    S.wild = S.wild.filter(w => w !== cat);
    Object.assign(cat, { rescued: true, seen: true, activity: 'ROAM', job: cat.aptitude, task_progress: 0, met: false, phase: 'RESCUED', taming_revealed: T.config.reveal_order.slice() });
    cat.mood = D.cats.moods.rescued;
    Object.assign(cat.nap, { pending_job: '', pending_focus: '', has_pending_job: false });
    cat.target = [cat.x, cat.y];
    WILD.forget(cat.id); delete S.routes[cat.id];
    S.list.push(cat); S.byId[cat.id] = cat;
    S.trust[cat.id] = Math.max(S.trust[cat.id] || 0, +D.cats.trust.initial);
    ensureKnown(cat);
    if (S.world) S.world.tamed = S.list.length;
    recordEvent(cat.id, 'named', { name: cat.name });
    LOG('cat_tamed', { job: cat.job }, [cat.id], '', 1);
    S.events.push({ type: 'rescue', id: cat.id });
    syncWild();
  }
  const tamingView = (cat, bag, player) => T.view(cat, bag, gameMinute(), nearCat(cat, player));
  // Observe and Offer Food out in the world: the nearest wild cat in reach.
  function worldTarget(player) {
    let best = null, d = Infinity;
    for (const cat of S.wild) { const k = Math.hypot(player[0] - cat.x, player[1] - cat.y); if (k <= +T.config.in_world.radius && k < d) { best = cat; d = k; } }
    return best;
  }
  function worldTame(action, player, bag, still) {
    const I = T.config.in_world, option = T.optionFor(action), cat = I.options.includes(option) ? worldTarget(player) : null;
    const reason = !I.options.includes(option) ? 'unknown_option' : !cat ? 'no_cat_in_reach' : option === 'observe' && still < +I.observe_still_seconds ? 'stand_still' : '';
    S.lastTaming = null;
    if (reason) {
      const message = T.reasonText(reason);
      LOG('player_command_refused', { command: action, explanation: message }, cat ? [cat.id] : [], message, 1);
      return { ok: false, cat, message };
    }
    S.reach = +I.radius;
    const message = command(cat.id, action, '', player, bag);
    S.reach = 0;
    return { ok: !message, cat, message: message || T.resultLine(S.lastTaming) };
  }
  // What Q and F would do now, for the hint line and the phone buttons.
  function worldActions(player, bag, still) {
    const I = T.config.in_world, cat = worldTarget(player), v = cat && T.view(cat, bag, gameMinute(), true), out = { cat };
    for (const option of I.options) {
      const action = T.commandFor(option);
      let reason = !cat ? 'no_cat_in_reach' : v.acts[action].reason;
      if (!reason && option === 'observe' && still < +I.observe_still_seconds) reason = 'stand_still';
      out[action] = { ok: !reason, reason, label: reason === 'stand_still' ? I.prompts.observe_wait : I.prompts[option].replace('{food}', T.foodLabel(bag)) };
    }
    return out;
  }

  // ---------- bonding (cat_bonding.gd) ----------
  // The first Pet or Offer food each day earns bond points (Pet 1, food 2);
  // enough points raise trust hearts. Petting is unlimited after that.
  const trustOf = cat => S.trust[cat.id] || 0;
  const bondedToday = cat => cat.last_bond_day === S.day();
  function foodChoice(bag) {
    const G = KA.gather.data.items;
    for (const id of G.food_priority) { const def = G.items.find(i => i.id === id); if (def && (def.tags || []).includes('cat_food') && (bag[id] || 0) >= 1) return id; }
    return '';
  }
  function grantBond(cat, points) {
    cat.bond_points += points;
    for (let heart = +D.cats.trust.initial + 1; heart <= +D.cats.trust.maximum; heart++) {
      if (cat.bond_points >= +D.cats.heart_points[heart]) S.trust[cat.id] = Math.max(trustOf(cat), Math.min(heart, +D.cats.trust.maximum));
    }
  }
  function accepted(cat, action) {
    S.gestureAt = performance.now() / 1000;
    let points = 0;
    if (!bondedToday(cat)) {
      points = +D.cats.bond_points[action];
      grantBond(cat, points);
      cat.last_bond_day = S.day(); cat.last_bond_action = action;
    }
    return { ok: true, points };
  }
  const gestureAllowed = () => performance.now() / 1000 >= S.gestureAt + +D.cats.gesture_cooldown_seconds;
  function tryPet(cat) {
    if (!gestureAllowed()) return { ok: false, reason: 'gesture_cooldown' };
    if (cat.pets_total >= +D.cats.pet_count_maximum) return { ok: false, reason: 'counter_limit' };
    if (cat.last_pet_day !== S.day()) cat.pets_on_last_pet_day = 0;
    cat.last_pet_day = S.day(); cat.pets_total += 1; cat.pets_on_last_pet_day += 1;
    return accepted(cat, 'pet');
  }
  function tryFeed(cat, bag) {
    if (bondedToday(cat)) return { ok: false, reason: 'bonded_today' };
    const food = foodChoice(bag);
    if (!food) return { ok: false, reason: 'no_food' };
    if (!gestureAllowed()) return { ok: false, reason: 'gesture_cooldown' };
    bag[food] -= 1;
    return accepted(cat, 'feed');
  }
  // cat_knowledge.gd bonding_display: what the card's Pet, Offer food and Wake may do now.
  function bondView(cat, bag, player) {
    const inRange = nearCat(cat, player), napping = !!cat.nap.state, food = foodChoice(bag);
    return {
      bondedToday: bondedToday(cat), food, foodLabel: KA.gather.label(food || KA.gather.data.items.food_priority[0]),
      pet: inRange && !napping, feed: !bondedToday(cat) && !!food && inRange && !napping,
      wake: inRange && cat.nap.state === 'sleep', napping, sleeping: cat.nap.state === 'sleep', inRange,
      petsToday: cat.last_pet_day === S.day() ? cat.pets_on_last_pet_day : 0,
    };
  }
  // A heart's share of progress toward the next (bond_progress).
  function bondProgress(cat) {
    const t = trustOf(cat), H = D.cats.heart_points;
    if (t >= +D.cats.trust.maximum) return 0;
    const lo = +H[t], hi = +H[t + 1];
    return hi > lo ? Math.max(0, Math.min(1, (cat.bond_points - lo) / (hi - lo))) : 0;
  }
  // Mugi's gift (authored.json signature): hinted at three hearts, working at four.
  const signatureOf = cat => ((D.authored.cats[cat.id] || {}).signature || null);
  const signatureActive = cat => { const s = signatureOf(cat); return !!s && trustOf(cat) >= +s.active_hearts; };
  function signatureState(cat) {
    const s = signatureOf(cat);
    if (!s) return 'unrecorded';
    if (trustOf(cat) >= +s.active_hearts) return 'unlocked';
    return trustOf(cat) === +s.hint_hearts ? 'hint' : 'hidden';
  }
  function signatureText(cat) {
    const s = signatureOf(cat), st = signatureState(cat);
    return st === 'hint' ? s.hint : st === 'unlocked' ? `${s.name} · ${s.description}` : '';
  }

  // ---------- orders (cat_orders.gd) ----------
  function orderReason(cat, action, option) {
    const R = D.rhythm.orders;
    if (action === 'wake') return cat.rescued && cat.nap.state === 'sleep' ? '' : 'This cat is already awake or waking.';
    if (action === 'relax' && (cat.nap.state || cat.nap.grace > 0)) return R.grace_reason;
    if (action === 'follow' && cat.nap.state) return R.sleeping_reason;
    if (action === 'assign-focus') {
      const [job, focus] = String(option).split('|'), def = D.jobs.jobs[job];
      if (!def || !def.focus || !def.focus.includes(focus)) return 'That job option is unavailable.';
      return orderReason(cat, 'assign', job);
    }
    if (['assign', 'relax', 'resume'].includes(action)) {
      if (!cat.rescued) return 'Rescue this cat first.';
      if (cat.follow) return 'Release the companion before changing its routine.';
      if (action === 'assign' && option !== cat.job && !(trustOf(cat) >= +D.cats.trust.job_hearts && D.jobs.jobs[option])) return 'Two trust hearts unlock all five jobs.';
    } else if (action === 'focus') {
      const job = D.jobs.jobs[D.cats.foraging_job];
      if (!cat.rescued || cat.job !== D.cats.foraging_job || !job.focus.includes(option)) return 'Choose an available forage option.';
    } else if (action === 'release') {
      if (!cat.follow) return "Only the companion's traveler can release it.";
    } else if (action === 'follow') {
      if (trustOf(cat) < +D.cats.trust.follow_hearts) return 'Two trust hearts unlock companionship.';
      if (cat.follow) return 'This cat already accompanies a traveler.';
      if (S.list.some(o => o.follow)) return 'Release your current companion first.';
    }
    return '';
  }
  // The card's order list: each job, the forager's focus, follow or release, and rest.
  function orders(cat) {
    const rows = [];
    if (!cat.rescued) return rows;
    const push = (action, option, label, kind, job) => {
      const why = orderReason(cat, action, option);
      const selected = action === 'assign' ? cat.job === option : action === 'focus' ? cat.job === job && cat.focus === option : false;
      rows.push({ action, option, label, kind, job, ok: !why, why, selected });
    };
    for (const [id, job] of Object.entries(D.jobs.jobs)) {
      push('assign', id, job.label, 'job', id);
      if (job.focus) for (const f of job.focus) {
        const action = cat.job === id ? 'focus' : 'assign-focus';
        push(action, action === 'focus' ? f : `${id}|${f}`, job.option_labels[f], 'option', id);
      }
    }
    const fr = cat.follow ? 'release' : 'follow';
    push(fr, '', D.cats.orders[fr], 'command', '');
    push('relax', '', D.rhythm.orders.relax, 'command', '');
    return rows;
  }
  const queueJob = (cat, job, focus) => Object.assign(cat.nap, { pending_job: job, pending_focus: focus, has_pending_job: true });

  // ---------- the cat's line (cat_dialogue.gd) ----------
  function chooseLine(cat, group) {
    const L = D.dialogue;
    if (!L[group] || !L[group].length) group = 'idle';
    const digest = KA.sha256(`${cat.id}|${S.day()}|${group}`);
    return L[group][parseInt(digest.slice(0, 7), 16) % L[group].length].id;
  }
  function period() {
    const len = dayLength(), sec = ((S.worldSeconds % len) + len) % len;
    const hour = (sec / len * 24 + +D.world.clock_offset_hours) % 24, P = D.cats.dialogue_periods;
    return hour >= +P.night || hour < +P.morning ? 'night' : hour < +P.morning_end ? 'morning' : hour >= +P.evening ? 'evening' : 'idle';
  }
  function pickLine(cat) {
    if (!cat.rescued) return chooseLine(cat, 'wild_' + cat.phase.toLowerCase());
    const working = ['WORK', 'DELIVER', 'WAITING_HERBS', 'WAITING_CACHE'].includes(cat.activity);
    for (const condition of D.dialogue_rules.conditions) {
      let group = '';
      if (condition === 'resting' && ['REST', 'NAP_TRAVEL', 'SLEEP', 'WAKING'].includes(cat.activity)) group = 'resting';
      else if (condition === 'tired' && working && energyLabel(cat) === D.cats.energy.labels[D.cats.energy.labels.length - 1].label) group = 'tired';
      else if (condition === 'not_petted_today' && cat.last_pet_day !== S.day()) group = 'not_petted_today';
      else if (condition === 'bonded_today' && cat.last_bond_day === S.day()) group = 'bonded_today';
      else if (condition === 'following' && cat.follow) group = 'following';
      else if (condition === 'working' && working) group = 'working_' + cat.job;
      else if (condition === 'period') group = period();
      if (group) return chooseLine(cat, group);
    }
    return chooseLine(cat, 'idle');
  }
  function renderLine(id, args = {}) {
    for (const group of Object.values(D.dialogue)) for (const row of group) {
      if (row.id === id) return String(row.text).replace('{name}', args.name ?? '').replace('{count}', args.count ?? '').slice(0, 60);
    }
    return '';
  }
  // record_event: a moment (named, petted, a milestone) shows as the cat's line for a few seconds.
  function recordEvent(id, kind, args = {}) {
    const cat = get(id), pri = D.dialogue_rules.event_priority[kind];
    if (!cat || !cat.rescued || pri === undefined) return;
    const prev = S.recent[id];
    if (prev && prev.expires > S.elapsed && prev.priority > pri) return;
    S.recent[id] = { sequence: ++S.eventSeq, priority: +pri, expires: S.elapsed + +D.cats.event_line_seconds, line: chooseLine(cat, 'event_' + kind), args: { ...args } };
  }
  function lineOf(cat) {
    const ev = S.recent[cat.id];
    if (cat.rescued && !cat.nap.state && ev && ev.expires > S.elapsed) return renderLine(ev.line, ev.args);
    return renderLine(pickLine(cat));
  }

  // ---------- commands (cat_sanctuary.gd command / _command) ----------
  // What a player asks of a cat from its card. Returns '' or why not; every
  // command goes to the Action Log as the game's command() logs it.
  function snapshot(cat) {
    return { rescued: cat.rescued, mood: cat.mood, job: cat.job, focus: cat.focus, follow: cat.follow, nap: cat.nap.state, energy: cat.energy, trust: trustOf(cat), xp: { ...cat.xp }, pending: cat.nap.pending_job, hasPending: cat.nap.has_pending_job };
  }
  function logChanges(cat, before, byPlayer = false) {
    const ids = [cat.id];
    if (!cat.rescued) return;
    if (before.mood !== cat.mood) LOG('cat_mood', { from: before.mood, to: cat.mood, cause: cat.activity }, ids);
    if ((before.job !== cat.job || before.focus !== cat.focus || before.pending !== cat.nap.pending_job || before.hasPending !== cat.nap.has_pending_job)) {
      const q = cat.nap.has_pending_job;
      LOG('cat_job_changed', { from: before.job, to: q ? cat.nap.pending_job : cat.job, focus: q ? cat.nap.pending_focus : cat.focus, queued: q, by: before.rescued ? '' : 'tamed' }, ids, '', byPlayer ? 1 : null);
    }
    if (before.follow !== cat.follow) LOG('cat_follow', { started: cat.follow }, ids, '', 1);
    if (!before.nap && cat.nap.state) LOG('cat_rest_start', { energy: cat.energy, spot: cat.nap.spot, comfort: +((getSpot(cat.nap.spot) || {}).comfort || 0) }, ids);
    if (['travel', 'sleep'].includes(before.nap) && ['', 'waking'].includes(cat.nap.state)) LOG('cat_rest_end', { energy: cat.energy, woken_by: byPlayer ? 'player' : 'time' }, ids, '', byPlayer ? 1 : null);
    const hearts = trustOf(cat);
    if (hearts > before.trust) {
      LOG('bond_heart', { hearts }, ids);
      if (signatureState(cat) === 'hint') LOG('cat_signature', { signature: signatureText(cat), what: 'revealed', amount: 0, item: '' }, ids);
    }
    for (const job of Object.keys(cat.xp)) if (jobLevel(cat.xp[job]) > jobLevel(before.xp[job] || 0)) LOG('cat_job_level', { job, level: jobLevel(cat.xp[job]) }, ids);
  }
  function command(id, action, option, player, bag) {
    const cat = get(id);
    const before = cat ? snapshot(cat) : null, bagBefore = { ...bag };
    let bond = null;
    S.lastTaming = null;
    const result = (() => {
      if (!cat) return 'That cat is unavailable.';
      if (action === 'favorite') {
        if (!cat.rescued || !['yes', 'no'].includes(option)) return 'Only rescued cats can be favorites.';
        cat.favorite = option === 'yes'; return '';
      }
      if (action === 'leave') { cat.met = false; return ''; }
      if (cat.rescued && action === 'assign' && option === cat.job) return '';
      if (['assign', 'assign-focus', 'relax', 'resume', 'focus', 'release'].includes(action)) { const why = orderReason(cat, action, option); if (why) return why; }
      if (action === 'wake') {
        const why = orderReason(cat, action, option);
        if (why || !nearCat(cat, player)) return why || 'Walk closer to wake this cat.';
        release(cat.id); wakeUp(cat, true); cat.next_update = S.elapsed;
        return '';
      }
      if (cat.rescued && cat.nap.state) {
        if (['pet', 'feed', 'follow'].includes(action)) return D.rhythm.orders.sleeping_reason;
        if (['assign', 'assign-focus', 'focus'].includes(action)) {
          if (action === 'assign-focus') { const [j, f] = option.split('|'); queueJob(cat, j, f); }
          else if (action === 'focus') queueJob(cat, cat.nap.has_pending_job ? cat.nap.pending_job : cat.job, option);
          else queueJob(cat, option, String(D.cats.default_focus));
          return '';
        }
      }
      if (action === 'assign-focus') {
        const [j, f] = option.split('|');
        cat.job = j; cat.focus = f; delete S.workRetry[cat.id];
        cat.task_progress = 0; cat.brain.activity = ''; cat.brain.remaining = 0; cat.rest_requested = false; cat.next_update = S.elapsed;
        return '';
      }
      if (['assign', 'relax', 'resume'].includes(action)) {
        if (action === 'assign') { cat.job = option; cat.focus = String(D.cats.default_focus); cat.task_progress = 0; cat.rest_requested = false; delete S.workRetry[cat.id]; cat.brain.activity = ''; cat.brain.remaining = 0; }
        else if (action === 'relax') cat.rest_requested = true;
        else cat.rest_requested = false;
        cat.next_update = S.elapsed;
        return '';
      }
      if (action === 'focus') { cat.focus = option; return ''; }
      if (action === 'release') { cat.follow = false; cat.activity = 'ROAM'; return ''; }
      if (!nearCat(cat, player)) return 'Find this cat in person and walk closer.';
      if (action === 'begin') { if (!cat.rescued) { recordSighting(cat); cat.met = true; cat.next_update = S.elapsed; } return ''; }
      if (!cat.rescued) return wildAction(cat, action, player, bag);
      if (action === 'follow') {
        const why = orderReason(cat, action, option);
        if (why) return why;
        cat.follow = true; cat.rest_requested = false; cat.activity = 'FOLLOW';
        return '';
      }
      if (!['pet', 'feed'].includes(action)) return 'That cat action is unavailable.';
      bond = action === 'pet' ? tryPet(cat) : tryFeed(cat, bag);
      if (!bond.ok) return bond.reason; // a code: the card shows its words (reasonText)
      if (action === 'pet' && D.cats.pet_milestones.some(v => +v === cat.pets_total)) recordEvent(cat.id, 'pet_milestone', { count: String(cat.pets_total) });
      else recordEvent(cat.id, action === 'pet' ? 'pet' : 'offer');
      if (trustOf(cat) > before.trust && signatureState(cat) === 'hint') recordEvent(cat.id, 'signature_hint');
      cat.mood = D.cats.moods.bonded;
      cat.routine_time = +D.cats.routine.content_delay;
      return '';
    })();
    // command(): what goes to the Action Log.
    const known = cat ? [cat.id] : [];
    if (['pet', 'feed'].includes(action) && cat && cat.rescued) {
      const points = bond && bond.ok ? bond.points : 0;
      LOG('bond_action', { action, points, explanation: result }, known, result ? (bond && !bond.ok ? bond.reason : result) : points === 0 ? 'bonded_today' : '', 1);
    } else if (result && S.lastTaming && S.lastTaming.reason === 'cooldown') { /* logged as taming_cooldown_refused */ }
    else if (result) LOG('player_command_refused', { command: action, explanation: result }, known, result, 1);
    else if (cat && !cat.rescued && !T.optionFor(action)) LOG('wild_step', { step: action, explanation: '' }, known, '', 1);
    // (The game also logs world_command for a taming try. For a wild cat that comes out as
    // an empty "World action: .", so it's left out here: taming_attempt says it already.)
    else if (!['begin', 'leave'].includes(action) && !S.lastTaming) LOG('world_command', { command: action }, known, '', 1);
    if (cat) logChanges(cat, before, true);
    for (const k of Object.keys(bagBefore)) {
      if (bag[k] < bagBefore[k]) LOG('stock_spent', { items: { [k]: bagBefore[k] - bag[k] }, source: action }, known, '', 1);
      else if (bag[k] > bagBefore[k]) LOG('stock_added', { items: { [k]: bag[k] - bagBefore[k] }, source: action }, known, '', 1);
    }
    return result;
  }

  // ---------- dev controls ----------
  function napNow() { for (const c of S.list) if (!c.nap.state) c.rest_requested = true; }
  function wakeAll() { for (const c of S.list) if (c.nap.state === 'sleep' || c.nap.state === 'travel') { release(c.id); wakeUp(c, true); c.next_update = S.elapsed; } }

  // ---------- saves ----------
  const KEEP = ['id', 'number', 'slot', 'name', 'pronoun', 'breed', 'coat', 'coatId', 'eyes', 'category', 'painted', 'traits', 'aptitude', 'job', 'x', 'y', 'home', 'target', 'energy', 'mood', 'activity', 'rest_requested', 'brain', 'nap', 'last_update', 'next_update', 'facing', 'xp', 'task_count', 'task_progress', 'focus',
    // step 7: what's known, the bond, following, and how far its taming has got
    'rescued', 'seen', 'first_seen_region', 'first_seen_day', 'last_seen_day', 'last_seen', 'descriptor_number', 'spotted_by',
    'bond_points', 'last_bond_day', 'last_bond_action', 'pets_total', 'last_pet_day', 'pets_on_last_pet_day', 'favorite', 'follow', 'follow_distance',
    'phase', 'taming_points', 'taming_revealed', 'taming_cooldown_until'];
  const pack = c => Object.fromEntries(KEEP.map(k => [k, c[k]]));
  function save() {
    return {
      elapsed: S.elapsed, worldSeconds: S.worldSeconds,
      cats: S.list.map(pack), wild: S.wild.map(pack), trust: { ...S.trust },
      workRetry: S.workRetry,
    };
  }
  // A cat that fails its check is dropped and re-rolled from the cast instead,
  // so a broken save never brings in odd numbers.
  const int0 = v => Number.isInteger(v) && v >= 0;
  // cat_record.gd validate_current_row: a tamed cat has all its points and traits
  // shown; a wild one has shown as many traits as it has points.
  function validTaming(c) {
    const order = T.config.reveal_order, shown = c.taming_revealed, points = c.taming_points;
    if (!int0(points) || !int0(c.taming_cooldown_until) || !Array.isArray(shown)) return false;
    const want = c.rescued ? order : order.slice(0, points);
    if (shown.length !== want.length || shown.some((k, i) => k !== want[i])) return false;
    return c.rescued ? points === T.toTame() : points < T.toTame() && c.phase === 'WARY' && T.validPair(c.traits, c.aptitude);
  }
  function validCat(c) {
    return c && typeof c.id === 'string' && Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.energy) &&
      Array.isArray(c.traits) && c.traits.length === 3 && c.nap && c.brain && Array.isArray(c.home) && Array.isArray(c.target) &&
      c.xp && typeof c.xp === 'object' && Number.isInteger(c.task_count) && Number.isFinite(c.task_progress) && typeof c.focus === 'string' &&
      int0(c.number) && typeof c.rescued === 'boolean' && typeof c.seen === 'boolean' && typeof c.first_seen_region === 'string' &&
      Array.isArray(c.last_seen) && c.last_seen.length === 2 && int0(c.descriptor_number) && Number.isFinite(c.bond_points) && c.bond_points >= 0 &&
      int0(c.last_bond_day) && int0(c.pets_total) && int0(c.last_pet_day) && int0(c.pets_on_last_pet_day) && typeof c.favorite === 'boolean' &&
      typeof c.follow === 'boolean' && validTaming(c) && (c.rescued ? !!D.jobs.jobs[c.job] : c.job === '');
  }
  // A world's saved cats. A cat that fails its check is rolled again from the
  // cast in its place, so a broken save never brings in odd numbers.
  function restore(world, data) {
    start({ ...world, tamed: 0 });
    S.world = world; S.wild = [];
    if (!data || !Array.isArray(data.cats)) { setTamed(world, world.tamed || 0); return; }
    S.elapsed = +data.elapsed || 0; S.worldSeconds = +data.worldSeconds || 0;
    const cast = rollCast(world);
    const bring = (c, i, rescued) => {
      const number = c && int0(c.number) && c.number < cast.length ? c.number : i;
      const cat = validCat(c) && c.rescued === rescued ? { ...c, nap: { ...napState(), ...c.nap }, brain: { ...brainState(), ...c.brain } } : (rescued ? makeCat(cast[number], number) : makeWild(cast[number], number));
      if (!W.canStand(cat.x, cat.y)) { const p = W.nearestOpen(cat.x, cat.y); if (p) { cat.x = p[0]; cat.y = p[1]; } }
      cat.px = cat.x; cat.py = cat.y; cat.met = false;
      return cat;
    };
    data.cats.forEach((c, i) => { const cat = bring(c, i, true); if (S.byId[cat.id]) return; S.list.push(cat); S.byId[cat.id] = cat; });
    (Array.isArray(data.wild) ? data.wild : []).forEach((c, i) => { const cat = bring(c, i, false); if (!S.byId[cat.id] && !S.wild.some(w => w.id === cat.id)) S.wild.push(cat); });
    const trust = data.trust && typeof data.trust === 'object' ? data.trust : {};
    for (const cat of all()) ensureKnown(cat);
    for (const cat of S.list) S.trust[cat.id] = int0(trust[cat.id]) ? Math.min(+D.cats.trust.maximum, Math.max(+D.cats.trust.initial, trust[cat.id])) : +D.cats.trust.initial;
    S.workRetry = data.workRetry && typeof data.workRetry === 'object' ? data.workRetry : {};
    restoreSpots();
    world.tamed = S.list.length;
    syncWild();
  }

  return {
    load, start, restore, save, advance, setTamed, rollCast, attend, nearest, napNow, wakeAll, asleepAt, leaveSpot,
    labelOf, markOf, energyLabel, hours, tiredLine, workReady, jobLevel, validCat,
    // step 7
    all, get, knowledge, displayLabel, shortLabel, coatWords, command, tamingView, worldTame, worldActions, wildMark: cat => WILD.mark(cat), bondView, bondProgress, trustOf, orders,
    signatureState, signatureText, lineOf, syncWild, regionLabel,
    reasonText: code => (KA.log && KA.log.data.catalog && KA.log.data.catalog.reasons[code] && !KA.log.data.catalog.reasons[code].includes('{') ? KA.log.data.catalog.reasons[code] : code),
    get list() { return S.list; }, get wild() { return S.wild; }, get state() { return S; }, get data() { return D; },
  };
})();
