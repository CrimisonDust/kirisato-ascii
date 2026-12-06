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
// pathfinder scouts (there are no wild cats to find until step 7).
// Not yet: changing jobs (it needs trust hearts), following, bonding, taming
// wild cats (step 7).
window.KA = window.KA || {};

KA.cats = (() => {
  const W = KA.world;
  const D = {}; // the game's data: world, cats (config), rhythm, activities, social, traits, authored, nap_spots, jobs
  let ready = null;

  function load() {
    if (!ready) ready = (async () => {
      const names = ['world', 'cats', 'rhythm', 'activities', 'social', 'traits', 'authored', 'nap_spots', 'jobs'];
      const rows = await Promise.all(names.map(n => fetch(`data/game/${n}.json`, { cache: 'no-cache' }).then(r => {
        if (!r.ok) throw new Error(`data/game/${n}.json ${r.status}`);
        return r.json();
      })));
      names.forEach((n, i) => { D[n] = rows[i]; });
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
  const napState = () => ({ state: '', remaining: 0, duration: 0, spot: '', slot: 0, pose: -1, count: 0, awake: 0, grace: 0, waking: 0, travel: 0 });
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
  const allSpots = () => [...D.nap_spots.spots, ...D.nap_spots.fallbacks];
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
    for (const row of NS.spots) {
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
    for (const cat of S.list) if (['travel', 'sleep'].includes(cat.nap.state)) { spots.claims[cat.id] = cat.nap.spot; spots.slots[cat.id] = cat.nap.slot; }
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
  const S = {
    list: [], byId: {}, elapsed: 0, worldSeconds: 0, cursor: 0, workRetry: {}, routes: {}, attended: '', tasks: [],
    day() { return +D.world.first_day + Math.floor(this.worldSeconds / dayLength()); },
  };

  // Where the cast's roll meets the game's record (cat_record.gd make): a tamed
  // cat with its job, its home from cats.json, full energy and a little time
  // already awake.
  function makeCat(c, index) {
    const traits = [c.traits.work, c.traits.sociability, c.traits.bravery]; // traits.json axes order
    const id = c.id === 'mugi' ? 'mugi' : 'cat-' + String(index).padStart(6, '0');
    const homes = D.cats.homes;
    const home = W.resolve(homes[index % homes.length]);
    const cat = {
      id, number: index, slot: c.slot, name: c.name, pronoun: c.pronoun, breed: c.breed, coat: c.coat, eyes: c.eyes, category: c.category,
      painted: !!c.painted, coatId: c.coatId || '', traits, aptitude: c.job, job: c.job,
      x: home[0], y: home[1], home, target: home.slice(),
      energy: +D.cats.energy.maximum, mood: D.cats.moods.tamed, activity: 'ROAM', rest_requested: false,
      brain: brainState(), nap: napState(), last_update: S.elapsed, next_update: S.elapsed,
      // cat_record.gd: experience in each job, tasks done, the current task's progress, the forager's focus.
      xp: Object.fromEntries(Object.keys(D.jobs.jobs).map(j => [j, 0])), task_count: 0, task_progress: 0, focus: String(D.cats.default_focus),
    };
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
  function rollCast(world) {
    const { cast } = KA.cast.buildCast(world.seed, [], { mockBreeds: world.mockBreeds !== false, mugiRandom: !!world.mugiRoll });
    const a = D.authored && D.authored.cats.mugi;
    if (a) {
      const m = cast[0], t = a.traits;
      m.name = a.name; m.job = a.aptitude;
      m.traits = { work: t[0], sociability: t[1], bravery: t[2] };
      // Her painted coat is :8444's ginger (authored "coat"), drawn as an orange tabby.
      if (m.painted) { m.coat = { pattern: 'tabby', colors: ['orange'] }; m.coatId = a.coat; }
    }
    return cast;
  }

  // Sets how many of the cast are tamed: adds the next ones in arrival order,
  // or lets the last ones go (the dev control).
  function setTamed(world, n) {
    const cast = rollCast(world);
    n = Math.max(0, Math.min(cast.length, n));
    while (S.list.length > n) { const c = S.list.pop(); delete S.byId[c.id]; release(c.id); delete S.routes[c.id]; delete S.workRetry[c.id]; }
    for (let i = S.list.length; i < n; i++) {
      const cat = makeCat(cast[i], i);
      S.list.push(cat); S.byId[cat.id] = cat;
    }
    world.tamed = n;
  }

  function start(world) {
    S.list = []; S.byId = {}; S.elapsed = 0; S.worldSeconds = 0; S.cursor = 0; S.workRetry = {}; S.routes = {}; S.attended = ''; S.tasks = [];
    spots.claims = {}; spots.slots = {}; social.cells.clear(); social.next = 0;
    setTamed(world, world.tamed || 0);
  }

  // cat_sanctuary.gd advance: the bounded rotating scheduler. Cats near you
  // update every half second, the rest every five, at most five seconds at once.
  function advance(delta, player) {
    S.worldSeconds += delta;
    if (!S.list.length) return;
    S.elapsed += Math.max(0, delta);
    const att = S.attended && S.byId[S.attended];
    if (att && !['sleep', 'waking'].includes(att.nap.state)) att.last_update = S.elapsed;
    refreshSocial();
    const C = D.cats.scheduler, count = Math.min(+C.max_visits, S.list.length);
    for (let v = 0; v < count; v++) {
      S.cursor %= S.list.length;
      const cat = S.list[S.cursor++];
      if (S.elapsed < cat.next_update) continue;
      const near = player && (player[0] - cat.x) ** 2 + (player[1] - cat.y) ** 2 < (+C.near_radius) ** 2;
      const step = Math.min(+C.max_step, Math.max(0, S.elapsed - cat.last_update));
      cat.last_update = S.elapsed;
      cat.next_update = S.elapsed + (near ? +C.near_interval : +C.far_interval);
      cat.px = cat.x; cat.py = cat.y; cat.moveStart = S.elapsed; cat.moveTime = Math.max(0.001, cat.next_update - S.elapsed);
      if (S.attended !== cat.id || ['sleep', 'waking'].includes(cat.nap.state)) tickTamed(cat, step, player);
    }
  }

  function tickTamed(cat, delta, player) {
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
    if (job.cost) { if (!afford(stock, job.cost)) return; for (const [k, n] of Object.entries(job.cost)) stock[k] -= n; }
    cat.xp[cat.job] = (cat.xp[cat.job] || 0) + +D.jobs.xp_per_task;
    cat.task_count += 1;
    const bonus = skillBonus(cat);
    if (job.effect === 'cook') add(stock, job.output, +job.amount);
    else if (job.effect === 'gather') add(cache, forageItem(cat), +job.amount + bonus);
    else if (job.effect === 'mine') {
      add(cache, job.output, +job.amount + bonus);
      if (cat.task_count % overrideValue(cat, 'gem_interval', +job.gem_interval) === 0) add(cache, job.rare_output, +job.rare_amount);
    } else if (job.effect === 'deliver') {
      let capacity = +job.capacity + bonus;
      for (const k of Object.keys(cache)) { const n = Math.min(capacity, cache[k]); cache[k] -= n; add(stock, k, n); capacity -= n; }
    }
    S.tasks.push({ id: cat.id, job: cat.job, at: S.elapsed });
    if (S.tasks.length > 20) S.tasks.shift();
  }
  function tickWork(cat, delta) {
    const job = D.jobs.jobs[cat.job], ready = ST().jobStationReady(cat);
    if (!ready.ok) {
      cat.activity = 'WAITING_STATION';
      S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: ready.reason };
      cat.brain.remaining = 0;
      return;
    }
    cat.activity = job.effect === 'deliver' ? 'DELIVER' : 'WORK';
    cat.mood = job.mood || D.cats.moods.working;
    moveCat(cat, ready.point, delta, +D.cats.routine.speeds.working);
    if (Math.hypot(cat.x - ready.point[0], cat.y - ready.point[1]) > +D.cats.work.arrival_distance) return;
    if (job.cost && !afford(shared(), job.cost)) { cat.activity = 'WAITING_HERBS'; S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: 'no_input' }; return; }
    if (job.effect === 'deliver' && !cacheTotal()) { cat.activity = 'WAITING_CACHE'; S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: 'no_cache' }; return; }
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
    if (!canWork && cat.job) S.workRetry[cat.id] = { until: S.elapsed + hours(RETRY_HOURS()), reason: check.reason };
    if (forced && forced !== 'work' && S.workRetry[cat.id]) S.workRetry[cat.id].deferred = true;
    else if (canWork && (forced === 'work' || (!forced && S.workRetry[cat.id]))) {
      const was = S.workRetry[cat.id] ? S.workRetry[cat.id].reason : '';
      if (forced === 'work') delete S.workRetry[cat.id];
      else if (was === 'station_broken') { forced = 'work'; delete S.workRetry[cat.id]; }
    }
    choose(cat, partnerOf(cat), canWork, forced);
    if (canWork && S.workRetry[cat.id] && (S.workRetry[cat.id].reason !== 'station_broken' || cat.brain.activity === 'work')) delete S.workRetry[cat.id];
    cat.target = roamPoint(cat);
  }

  // Roaming goes to one of the home region's roaming points. (A brave cat may also
  // roam explored regions next door; nothing past the shrine is explored yet.)
  function roamPoint(cat) {
    const A = D.activities, allowed = [A.home_region];
    const pick = pickSeed(cat, 'roam', cat.brain.choices);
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
      if (Math.hypot(cat.x - p[0], cat.y - p[1]) <= +R.arrival_distance) { cat.nap.state = 'sleep'; cat.activity = 'SLEEP'; }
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
    for (const c of S.list) { const k = Math.hypot(c.x - x, c.y - y); if (k <= d) { d = k; best = c; } }
    return best;
  }
  const labelOf = (a, cat) => (a === 'WORK' && cat && D.jobs.jobs[cat.job] ? D.jobs.jobs[cat.job].activity_label : D.activities.labels[a] || D.rhythm.activity_labels[a] || D.cats.activity_labels[a] || a);
  const markOf = a => D.activities.marks[a] || '';
  function energyLabel(cat) {
    const labels = D.cats.energy.labels;
    return cat.energy >= +labels[0].minimum ? labels[0].label : cat.energy <= tiredLine(cat) ? labels[labels.length - 1].label : labels[1].label;
  }

  // ---------- dev controls ----------
  function napNow() { for (const c of S.list) if (!c.nap.state) c.rest_requested = true; }
  function wakeAll() { for (const c of S.list) if (c.nap.state === 'sleep' || c.nap.state === 'travel') { release(c.id); wakeUp(c, true); c.next_update = S.elapsed; } }

  // ---------- saves ----------
  const KEEP = ['id', 'number', 'slot', 'name', 'pronoun', 'breed', 'coat', 'coatId', 'eyes', 'category', 'painted', 'traits', 'aptitude', 'job', 'x', 'y', 'home', 'target', 'energy', 'mood', 'activity', 'rest_requested', 'brain', 'nap', 'last_update', 'next_update', 'facing', 'xp', 'task_count', 'task_progress', 'focus'];
  function save() {
    return {
      elapsed: S.elapsed, worldSeconds: S.worldSeconds,
      cats: S.list.map(c => Object.fromEntries(KEEP.map(k => [k, c[k]]))),
      workRetry: S.workRetry,
    };
  }
  // A cat that fails its check is dropped and re-rolled from the cast instead,
  // so a broken save never brings in odd numbers.
  function validCat(c) {
    return c && typeof c.id === 'string' && Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.energy) &&
      Array.isArray(c.traits) && c.traits.length === 3 && c.nap && c.brain && Array.isArray(c.home) && Array.isArray(c.target) &&
      c.xp && typeof c.xp === 'object' && Number.isInteger(c.task_count) && Number.isFinite(c.task_progress) && typeof c.focus === 'string';
  }
  function restore(world, data) {
    start({ ...world, tamed: 0 });
    if (!data || !Array.isArray(data.cats)) { setTamed(world, world.tamed || 0); return; }
    S.elapsed = +data.elapsed || 0; S.worldSeconds = +data.worldSeconds || 0;
    const cast = rollCast(world);
    data.cats.forEach((c, i) => {
      const cat = validCat(c) ? { ...c, nap: { ...napState(), ...c.nap }, brain: { ...brainState(), ...c.brain } } : makeCat(cast[i], i);
      if (!W.canStand(cat.x, cat.y)) { const p = W.nearestOpen(cat.x, cat.y); if (p) { cat.x = p[0]; cat.y = p[1]; } }
      cat.px = cat.x; cat.py = cat.y;
      S.list.push(cat); S.byId[cat.id] = cat;
    });
    S.workRetry = data.workRetry && typeof data.workRetry === 'object' ? data.workRetry : {};
    restoreSpots();
    world.tamed = S.list.length;
  }

  return {
    load, start, restore, save, advance, setTamed, rollCast, attend, nearest, napNow, wakeAll,
    labelOf, markOf, energyLabel, hours, tiredLine, workReady, jobLevel,
    get list() { return S.list; }, get state() { return S; }, get data() { return D; },
  };
})();
