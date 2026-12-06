// What wild cats do by themselves, ported by hand from the game's 0.17 taming
// build (scripts/server/cats/cat_wild.gd), with its numbers from
// data/cats/wild_behavior.json, copied as they are into data/game/.
//   - Cautious cats keep a gentle distance (not from someone crouching), then
//     settle and watch. Brave, sociable cats sometimes come and sit near you.
//   - In between, each does something like its talent job: sniff at herbs, watch, trot.
//   - After a try it didn't like, a cat walks off to another part of its region.
// It only picks where a cat heads and what it's doing; cats.js walks it there.
// None of this is saved: a loaded world's wild cats start from where they stand.
window.KA = window.KA || {};

KA.wild = (() => {
  const W = KA.world, T = KA.taming;
  const MOVING = ['leaving', 'shy', 'visit', 'wander', 'near_cats', 'sniff', 'trot'];
  let D = null, seed = null, state = {};
  const C = () => D.wild_behavior;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const at = cat => [cat.x, cat.y];

  function stateOf(cat, now) {
    if (!state[cat.id]) state[cat.id] = { mode: 'idle', until: now, decisions: 0, shy_ready: now, check_at: now, legs: 0, anchor: at(cat), sign: 1 };
    return state[cat.id];
  }
  const unit = (cat, purpose, n) => (seed(cat, 'wild-' + purpose, n) % 10001) / 10000;
  const between = (cat, purpose, n, pair) => +pair[0] + (+pair[1] - +pair[0]) * unit(cat, purpose, n);

  const regionOf = p => W.regions.find(r => p[0] >= r.rect[0] && p[1] >= r.rect[1] && p[0] < r.rect[2] && p[1] < r.rect[3]) || null;
  function reachable(from, to) {
    const region = regionOf(from);
    return !!region && regionOf(to) === region && W.canStand(to[0], to[1]) && W.route(from[0], from[1], to[0], to[1]).length > 0;
  }
  // Somewhere in the cat's region at one of these distances, away from a point if one is given.
  function pointAway(cat, away, distances, purpose, tries) {
    const from = at(cat), counter = stateOf(cat, 0).decisions * 64;
    let base = Math.PI * 2 * unit(cat, purpose + '-angle', counter);
    if (away && dist(from, away) > 0.01) base = Math.atan2(from[1] - away[1], from[0] - away[0]);
    for (let i = 0; i < tries; i++) {
      const widen = Math.min(1, (i + 1) / Math.max(1, tries * 0.5));
      const angle = base + (unit(cat, purpose + '-spread', counter + i) - 0.5) * Math.PI * widen;
      const far = between(cat, purpose + '-distance', counter + i, distances);
      const to = [from[0] + Math.cos(angle) * far, from[1] + Math.sin(angle) * far];
      if (reachable(from, to)) return to;
    }
    return null;
  }
  function walkAway(cat, player, now) {
    const s = stateOf(cat, now), far = T.config.walk_away_distance, tries = +T.config.walk_away_attempts;
    s.decisions++;
    const to = pointAway(cat, player, far, 'leave', tries) || pointAway(cat, player, [+far[0] * 0.5, +far[0]], 'leave-near', tries);
    if (!to) { s.mode = 'idle'; s.until = now + T.seconds(between(cat, 'idle', s.decisions, C().idle_minutes)); return false; }
    cat.target = to; s.mode = 'leaving'; cat.activity = C().activities.leaving;
    return true;
  }
  const personality = cat => (cat.traits.includes('cautious') ? 'cautious' : 'brave') + (cat.traits.includes('sociable') ? '_sociable' : '_reclusive');
  function nearest(from, points) {
    let best = null, d = Infinity;
    for (const p of points) { const k = dist(from, p); if (k < d) { d = k; best = p; } }
    return best;
  }
  function hold(cat, s, now, kind, minutes) {
    // In the game's build a cat that reaches its herbs holds 'sniff', one of the walking
    // modes, so it starts over every step and never stops sniffing. Here it moves on.
    s.mode = kind === 'sniff' ? 'sniffing' : kind; s.until = now + T.seconds(between(cat, kind, s.decisions, minutes));
    cat.target = at(cat); cat.activity = C().activities[kind] || C().activities.idle;
  }
  function head(cat, s, kind, to) {
    if (!to || !reachable(at(cat), to)) return false;
    cat.target = to.slice(); s.mode = kind; cat.activity = C().activities[kind] || C().activities.idle;
    return true;
  }
  function jobFlavor(cat, s, now) {
    const B = C(), kind = B.jobs[cat.aptitude] || 'watch';
    if (kind === 'sniff') {
      const spot = nearest(at(cat), W.sites.filter(p => p.kind === B.sniff_item).map(p => [p.point[0] + 18, p.point[1] + 10]));
      if (spot && dist(at(cat), spot) > 30 && head(cat, s, 'sniff', spot)) return;
      hold(cat, s, now, 'sniff', B.idle_minutes);
    } else if (kind === 'trot') {
      s.anchor = at(cat); s.legs = +B.trot_legs; s.sign = 1;
      if (!head(cat, s, 'trot', pointAway(cat, null, B.trot_distance, 'trot', 8))) hold(cat, s, now, 'idle', B.idle_minutes);
    } else hold(cat, s, now, 'watch', B.watch_minutes);
  }
  // Its personality and its job take turns.
  function decide(cat, s, now, cats) {
    const B = C(), kind = personality(cat);
    s.decisions++;
    if (s.decisions % 2 === 0) { jobFlavor(cat, s, now); return; }
    if (kind === 'cautious_reclusive') { hold(cat, s, now, 'watch', B.watch_minutes); return; }
    if (kind !== 'brave_reclusive') {
      const me = at(cat), friend = nearest(me, cats.filter(o => o.id !== cat.id).map(at).filter(p => dist(me, p) <= +B.near_cats_radius));
      const d = friend ? dist(me, friend) : 0, off = +B.near_cats_offset;
      if (friend && d > off * 1.5 && head(cat, s, 'near_cats', [friend[0] + (me[0] - friend[0]) / d * off, friend[1] + (me[1] - friend[1]) / d * off])) return;
      if (kind === 'cautious_sociable') { hold(cat, s, now, 'watch', B.watch_minutes); return; }
    }
    if (!head(cat, s, 'wander', pointAway(cat, null, B.roam_distance, 'roam', 8))) hold(cat, s, now, 'idle', B.idle_minutes);
  }
  // One step of a wild cat's mind. True while it should walk toward cat.target.
  function step(cat, now, player, cats, attended, crouched) {
    const B = C(), s = stateOf(cat, now);
    if (attended) { cat.activity = B.activities.attended; return false; }
    const me = at(cat), kind = personality(cat), shy = kind.startsWith('cautious');
    if (shy && !['leaving', 'shy'].includes(s.mode) && now >= s.shy_ready && player && !crouched && dist(me, player) <= +B.cautious.keep_distance_radius) {
      s.decisions++;
      s.shy_ready = now + T.seconds(+B.cautious.shy_rest_minutes);
      if (head(cat, s, 'shy', pointAway(cat, player, B.cautious.shy_step, 'shy', 10))) return true;
    }
    if (kind === 'brave_sociable' && !['leaving', 'visit', 'sit'].includes(s.mode) && now >= s.check_at) {
      const minutes = +B.brave_sociable.check_minutes, chance = 1 - (1 - +B.brave_sociable.approach_chance_per_hour) ** (minutes / 60);
      s.check_at = now + T.seconds(minutes);
      s.decisions++;
      if (player && dist(me, player) <= +B.player_notice_radius && unit(cat, 'visit', s.decisions) < chance) {
        const d = dist(me, player), far = +B.brave_sociable.sit_distance, way = d > 0.01 ? [(me[0] - player[0]) / d, (me[1] - player[1]) / d] : [1, 0];
        if (head(cat, s, 'visit', [player[0] + way[0] * far, player[1] + way[1] * far])) return true;
      }
    }
    if (MOVING.includes(s.mode)) {
      if (dist(me, cat.target) > +D.cats.movement.stop_distance) return true;
      if (s.mode === 'visit') hold(cat, s, now, 'sit', [B.brave_sociable.sit_minutes, B.brave_sociable.sit_minutes]);
      else if (s.mode === 'shy') hold(cat, s, now, 'watch', B.watch_minutes);
      else if (s.mode === 'trot') {
        s.legs--; s.sign = -s.sign;
        if (s.legs > 0 && head(cat, s, 'trot', s.sign < 0 ? s.anchor : pointAway(cat, null, B.trot_distance, 'trot', 8))) return true;
        hold(cat, s, now, 'idle', B.idle_minutes);
      } else if (s.mode === 'sniff') hold(cat, s, now, 'sniff', B.idle_minutes);
      else hold(cat, s, now, shy ? 'watch' : 'idle', B.idle_minutes);
      return false;
    }
    if (now >= s.until) decide(cat, s, now, cats);
    return MOVING.includes(s.mode);
  }
  // The small mark by a wild cat's name.
  const mark = cat => C().marks[cat.activity] || (personality(cat) === 'brave_sociable' && cat.activity === C().activities.idle ? C().restless_mark : '');

  return { use: (data, pickSeed) => { D = data; seed = pickSeed; }, reset: () => { state = {}; }, forget: id => { delete state[id]; }, modeOf: id => (state[id] || { mode: 'idle' }).mode, walkAway, step, mark };
})();
