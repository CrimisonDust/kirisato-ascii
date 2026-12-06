// Taming, ported by hand from the game's 0.17 taming build
// (scripts/server/cats/cat_taming.gd), with its numbers and words from
// data/cats/taming.json, copied as they are into data/game/.
//   - Observe, Approach and Offer Food. Each cat fails one by its personality and
//     gets a double from one by its talent job: 0, 1 or 2 points. 3 points tame it.
//   - After any try, the cat needs an in-game hour before the next.
//   - Each point shows one more trait: bravery, sociability, work ethic.
//   - Food is only eaten when the offer works. Every cat can be tamed without it.
window.KA = window.KA || {};

KA.taming = (() => {
  let D = null; // cats.js data: taming, traits, world
  const T = () => D.taming;
  const optionFor = command => T().commands[command] || '';
  const commandFor = option => Object.keys(T().commands).find(c => T().commands[c] === option) || '';
  const toTame = () => +T().points_to_tame;

  function failOption(traits) {
    const key = Object.keys(T().fail_by_personality).find(k => k.split('_').every(id => traits.includes(id)));
    return key ? T().fail_by_personality[key] : '';
  }
  const doubleOption = job => T().double_by_job[job] || '';
  const validPair = (traits, job) => { const f = failOption(traits), d = doubleOption(job); return !!f && !!d && f !== d; };
  function reactions(cat) {
    if (!validPair(cat.traits, cat.aptitude)) return null;
    const f = failOption(cat.traits), d = doubleOption(cat.aptitude);
    return Object.fromEntries(T().options.map(o => [o, o === f ? 'fail' : o === d ? 'double' : 'success']));
  }
  // A new cat whose double would land on its fail takes the next job that doesn't.
  function collisionFreeJob(traits, job) {
    if (validPair(traits, job)) return job;
    const order = T().generator_job_order, at = order.indexOf(job);
    for (let i = 1; i <= order.length; i++) { const next = order[(at + i + order.length) % order.length]; if (validPair(traits, next)) return next; }
    return job;
  }
  // The traits a cat has shown so far, in the order it shows them.
  function revealedTraits(cat) {
    return cat.taming_revealed.map(name => cat.traits[D.traits.axes.findIndex(axis => axis.includes(T().reveal_axes[name]))]).filter(Boolean);
  }
  const seconds = minutes => minutes * +D.world.day_length_seconds / 1440;
  const minuteAt = worldSeconds => Math.floor(worldSeconds * 1440 / +D.world.day_length_seconds);
  const cooldownLeft = (cat, now) => Math.max(0, cat.taming_cooldown_until - now);

  const hasTag = i => (i.tags || []).includes(T().food_tag);
  function foods() {
    const G = KA.gather.data.items, first = G.food_priority.map(id => G.items.find(i => i.id === id)).filter(Boolean);
    return [...new Set([...first, ...G.items])].filter(hasTag).map(i => i.id);
  }
  const foodChoice = bag => foods().find(id => (bag[id] || 0) >= 1) || '';
  const foodLabel = bag => { const id = foodChoice(bag) || foods()[0]; return id ? KA.gather.label(id) : 'food'; };

  const refused = (reason, extra) => ({ ok: false, result: '', points: 0, revealed: [], tamed: false, reason, spent: '', ...extra });
  // One try. Anything that can't happen is turned away before anything changes.
  function attempt(cat, option, now, inRange, bag) {
    if (!T().options.includes(option)) return refused('unknown_option');
    if (cat.rescued) return refused('already_tamed');
    if (!inRange) return refused('out_of_range');
    if (now < cat.taming_cooldown_until) return refused('cooldown', { minutes: cooldownLeft(cat, now) });
    const food = option === 'offer_food' ? foodChoice(bag) : '';
    if (option === 'offer_food' && !food) return refused('no_food');
    const table = reactions(cat);
    if (!table) return refused('unknown_option');
    const result = table[option], spent = food && result !== 'fail' ? food : '';
    if (spent) bag[spent] -= 1;
    const before = cat.taming_points, after = Math.min(before + +T().points[result], toTame()), order = T().reveal_order;
    cat.taming_points = after;
    const revealed = order.slice(cat.taming_revealed.length, Math.min(after, order.length));
    cat.taming_revealed.push(...revealed);
    cat.taming_cooldown_until = now + +T().cooldown_game_minutes;
    return { ok: true, result, points: after - before, revealed, tamed: after >= toTame(), reason: '', spent, option };
  }
  const resultLine = o => (o.tamed ? T().lines.tamed : T().lines[o.result === 'fail' ? 'fail.' + o.option : o.result] || '');
  const reasonText = (reason, minutes = 0) => (reason === 'cooldown' ? `${T().lines.cooldown} ${T().lines.cooldown_minutes.replace('{minutes}', Math.max(1, minutes))}` : T().lines[reason] || reason);

  // What each choice may do now, its words, and why not.
  function view(cat, bag, now, inRange) {
    const food = foodLabel(bag), left = cooldownLeft(cat, now), out = { points: cat.taming_points, max: toTame(), revealed: revealedTraits(cat), left, acts: {} };
    for (const option of T().options) {
      const reason = cat.rescued ? 'already_tamed' : !inRange ? 'out_of_range' : left > 0 ? 'cooldown' : option === 'offer_food' && !foodChoice(bag) ? 'no_food' : '';
      out.acts[commandFor(option)] = { ok: !reason, reason, help: reason ? reasonText(reason, left) : T().help[option].replace('{food}', food), label: T().labels[option].replace('{food}', food) };
    }
    return out;
  }
  const pips = (points, max = toTame()) => '●'.repeat(Math.min(max, points)) + '○'.repeat(Math.max(0, max - points));

  return { use: data => { D = data; }, optionFor, commandFor, toTame, failOption, reactions, validPair, collisionFreeJob, revealedTraits, seconds, minuteAt, foodLabel, attempt, resultLine, reasonText, view, pips, get config() { return T(); } };
})();
