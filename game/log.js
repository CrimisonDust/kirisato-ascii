// Step 7: the Action Log, ported by hand from the :8444 test server (0.17.0
// MapEA): scripts/server/action_log.gd and web/action_log.js, with the game's
// event list (data/log_events.json) and settings (data/debug.json action_log)
// copied as they are into data/game/.
//   - Events go into a ring of buffer_size rows. A "detail" event for the same
//     cats is kept at most every detail_min_gap_hours of game time.
//   - A wild cat is shown by its descriptor ("Ginger tabby · Work Yard"), and
//     fields the game keeps back for wild cats (wild_fields) are left out, as
//     cat_knowledge.gd action_log_event does. Unseen cats are never named.
//   - Like the game, the log is never saved: it starts empty each time you play.
window.KA = window.KA || {};

KA.log = (() => {
  const D = {};
  let ready = null;
  const S = { rows: [], seq: 0, gaps: new Map(), listeners: new Set() };

  function load() {
    if (!ready) ready = (async () => {
      const names = ['log_events', 'debug'];
      const rows = await Promise.all(names.map(n => fetch(`data/game/${n}.json`, { cache: 'no-cache' }).then(r => {
        if (!r.ok) throw new Error(`data/game/${n}.json ${r.status}`);
        return r.json();
      })));
      // The console's events come from a newer build than the copied list.
      D.catalog = { ...rows[0], types: { ...KA.console.LOG_TYPES, ...rows[0].types } };
      D.config = rows[1].action_log;
      return D;
    })();
    return ready;
  }
  const enabled = () => !!(D.config && D.config.enabled);

  // world_config.gd: the day and the time of day (hours, with the clock's offset).
  function clock() {
    const C = KA.cats, w = C.data.world, len = +w.day_length_seconds, s = C.state.worldSeconds;
    const daySeconds = ((s % len) + len) % len;
    return { day: C.state.day(), clock: (daySeconds / len * 24 + +w.clock_offset_hours) % 24, hours: s / len * 24 };
  }

  // action_log.gd emit_event: checks the event against the list, then keeps it.
  function emit(type, fields = {}, cats = [], reason = '', player = null) {
    if (!enabled()) return false;
    const def = D.catalog.types[type];
    if (!def) return false;
    if (reason && !D.catalog.reasons[reason]) reason = reasonCode(reason);
    for (const key of def.fields) if (!(key in fields)) return false;
    const time = clock();
    if (def.level === 'detail') {
      const guard = type + ':' + JSON.stringify(cats);
      if (time.hours - (S.gaps.has(guard) ? S.gaps.get(guard) : -Infinity) < +D.config.detail_min_gap_hours) return false;
      S.gaps.set(guard, time.hours);
      if (S.gaps.size > +D.config.buffer_size) S.gaps.delete(S.gaps.keys().next().value);
    }
    const row = { seq: ++S.seq, day: time.day, clock: time.clock, type, category: def.category, level: def.level, cats: cats.slice(), player, fields: JSON.parse(JSON.stringify(fields)), reason };
    S.rows.push(row);
    if (S.rows.length > +D.config.buffer_size) S.rows.shift();
    for (const fn of S.listeners) fn(row);
    return true;
  }
  // The game turns a refusal's words into a reason code (action_log.gd reason_code).
  function reasonCode(message) {
    if (!message) return '';
    const C = D.catalog;
    if (C.reasons[message]) return message;
    if (C.messages[message]) return String(C.messages[message]);
    for (const p of C.patterns) { try { if (new RegExp(p.regex).test(message)) return String(p.code); } catch (e) { /* skip */ } }
    return 'host_refused';
  }

  // cat_knowledge.gd action_log_event: what you may see of one event, now.
  function project(row) {
    const C = KA.cats, def = D.catalog.types[row.type];
    if (!def) return null;
    const labels = [];
    let wild = false;
    for (const id of row.cats) {
      const cat = C.get(id);
      if (!cat || C.knowledge(cat) === 'unseen') return null;
      labels.push(C.displayLabel(cat));
      wild = wild || C.knowledge(cat) !== 'tamed';
    }
    const fields = {};
    for (const key of def.fields) {
      if (!(key in row.fields) || (wild && !(def.wild_fields || []).includes(key))) continue;
      if (key === 'who') fields.who = (row.fields.who || []).map(id => C.get(id)).filter(c => c && C.knowledge(c) === 'tamed').map(c => c.name);
      else fields[key] = row.fields[key];
    }
    return { ...row, labels, fields };
  }

  // web/action_log.js sentence: the event in words, with its time.
  const labelFor = key => {
    const G = KA.gather, C = KA.cats;
    if (G.data.items && G.ids().includes(key)) return G.label(key);
    if (C.data.jobs && C.data.jobs.jobs[key]) return C.data.jobs.jobs[key].label;
    return null;
  };
  function valueText(value) {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.join(' · ');
    if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(2);
    if (typeof value === 'object') return Object.entries(value).map(([k, n]) => `${valueText(n)} ${labelFor(k) || k}`).join(' · ');
    return labelFor(String(value)) || String(value);
  }
  function sentence(ev) {
    const def = D.catalog.types[ev.type];
    const fields = { ...ev.fields, player: ev.player ?? '' };
    ev.labels.forEach((name, i) => { fields['cat' + i] = name; });
    const replace = text => String(text || '').replace(/\{(\w+)\}/g, (_, key) => (def.values && def.values[key] && def.values[key][String(fields[key])] !== undefined ? def.values[key][String(fields[key])] : valueText(fields[key])));
    const text = replace((def.variants && def.variants[fields.what]) || def.text);
    const reason = ev.reason ? replace(D.catalog.reasons[ev.reason]) : '';
    const minutes = Math.floor(ev.clock * 60) % 1440;
    const time = `D${ev.day} ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    return { text, reason, time, line: `${time} ${text}${reason ? ' ' + reason : ''}` };
  }

  function reset() { S.rows = []; S.seq = 0; S.gaps.clear(); for (const fn of S.listeners) fn(null); }
  const onEvent = fn => { S.listeners.add(fn); return () => S.listeners.delete(fn); };

  return { load, emit, reasonCode, project, sentence, reset, onEvent, enabled, get data() { return D; }, state: S };
})();
