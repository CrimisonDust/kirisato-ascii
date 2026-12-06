// The ~ console, ported by hand from the game's 0.17 taming build
// (feature-taming-map-ea: scripts/server/dev_console.gd, session.gd _console and
// _console_repair, web/console.js), with its settings and words from
// data/debug.json console, copied as they are into data/game/.
//   - ` (or ~) opens and closes it; Enter sends a line, Escape closes it.
//   - "rations 20" puts rations in your bag. "repair fireplace" fixes a broken
//     station for free. One leading "/" is ignored.
window.KA = window.KA || {};

KA.console = (() => {
  let CONFIG = null; // log.js hands it over once the data has loaded
  const G = () => KA.gather, ST = () => KA.stations, L = () => KA.log;
  const line = (key, values = {}) => CONFIG.lines[key].replace(/\{(\w+)\}/g, (all, k) => (k in values ? values[k] : all));

  // ---------- dev_console.gd ----------
  function parse(text) {
    const refuse = message => ({ ok: false, message });
    if (text.length > CONFIG.max_length) return refuse(line('unknown'));
    const words = text.trim().replace(/^\//, '').toLowerCase().split(' ').filter(Boolean);
    if (!words.length || words[0] === 'help') return { ok: false, help: true, message: line('help') };
    if (!Object.hasOwn(CONFIG.commands, words[0])) return refuse(line('unknown'));
    const row = CONFIG.commands[words[0]];
    if (row.action) return { ok: true, command: words[0], action: row.action, target: words.slice(1).join(' ') };
    if (words.length > 2) return refuse(line('unknown'));
    let amount = row.default;
    if (words.length === 2) {
      if (!/^[+-]?\d+$/.test(words[1]) || words[1].length > 9) return refuse(line('amount', row));
      amount = parseInt(words[1], 10);
    }
    if (amount < row.minimum || amount > row.maximum) return refuse(line('amount', row));
    return { ok: true, command: words[0], item: row.item, amount };
  }
  // "wood pile", "wood_pile" and "woodpile" all work.
  const matchStation = target => ST().requiredTypes().find(t => t.replace(/_/g, '') === target.replace(/[ _]/g, '')) || '';
  const stationNames = () => ST().requiredTypes().map(t => ST().def(t).label.toLowerCase());
  const options = () => Object.entries(CONFIG.commands).flatMap(([name, row]) => (row.action ? stationNames().map(s => `${name} ${s}`) : [`${name} ${row.default}`]).map(text => ({ text, hint: row.hint })));
  // "Dev controls" in a station's panel.
  function stationView(type) {
    const label = ST().def(type).label, working = ST().level(type) >= 1;
    return { title: line('station_title'), label: line('station_repair'), line: `repair ${label.toLowerCase()}`, available: !working, reason: working ? line('repair_working', { station: label }) : '' };
  }

  // ---------- session.gd _console: what a line does, and the reply ----------
  function run(text) {
    const p = parse(text);
    if (p.help) return { ok: false, message: p.message };
    const refuse = message => { L().emit('player_command_refused', { command: 'console', explanation: message }, [], message, 1); return { ok: false, message }; };
    if (!p.ok) return refuse(p.message);
    if (p.action === 'repair') {
      const type = matchStation(p.target);
      if (!type) return refuse(line('repair_choose', { stations: stationNames().join(', ') }));
      const station = ST().def(type).label, res = ST().repair(type);
      if (!res.ok) return refuse(res.reason === 'working' ? line('repair_working', { station }) : ST().reasonText('station', res.reason, res.max_level || 0));
      L().emit('console_repair', { station }, [], '', 1);
      L().emit('station_level_up', { station, level: 1 });
      return { ok: true, message: line('repaired', { station }) };
    }
    const bag = G().state.bag;
    if ((bag[p.item] || 0) + p.amount > +G().data.inventory.maximum_exact_count) return refuse(line('bag_full'));
    if (!G().add(bag, p.item, p.amount)) return refuse(line('unknown'));
    L().emit('console_grant', { command: p.command, item: p.item, amount: p.amount }, [], '', 1);
    return { ok: true, message: line('granted', { amount: p.amount, item: G().label(p.item) }) };
  }

  // ---------- web/console.js ----------
  const $ = s => document.querySelector(s);
  let host = null; // main.js: canOpen(), opening(), changed()
  const isOpen = () => !$('#console').hidden;
  function list(open) { $('#conOptions').hidden = !open; $('#conMore').setAttribute('aria-expanded', String(open)); }
  function note(text, mine) {
    const row = document.createElement('p');
    row.className = mine ? 'sent' : 'reply';
    row.textContent = mine ? '> ' + text : text;
    $('#conLines').append(row);
    while ($('#conLines').children.length > 6) $('#conLines').firstElementChild.remove();
    $('#conLines').scrollTop = $('#conLines').scrollHeight;
  }
  function toggle(open = !isOpen()) {
    if (open === isOpen() || (open && !host.canOpen())) return;
    if (open) {
      host.opening();
      if (!$('#conOptions').children.length) {
        $('#conOptions').append(...options().map(o => {
          const b = document.createElement('button'), text = document.createElement('b'), hint = document.createElement('span');
          b.type = 'button'; text.textContent = o.text; hint.textContent = o.hint;
          b.append(text, hint);
          b.addEventListener('click', () => { $('#conInput').value = o.text; list(false); $('#conInput').focus({ preventScroll: true }); });
          return b;
        }));
      }
    }
    $('#console').hidden = !open;
    list(false);
    if (open) $('#conInput').focus({ preventScroll: true });
    else { $('#conInput').value = ''; if (document.activeElement) document.activeElement.blur(); }
  }
  function clear() { toggle(false); $('#conLines').replaceChildren(); }
  function send() {
    const text = $('#conInput').value.trim();
    $('#conInput').value = '';
    if (!text) return;
    note(text, true);
    const res = run(text);
    note(res.message);
    if (res.ok) host.changed();
  }
  function words() {
    $('#conTitle').textContent = line('title');
    $('#conInput').placeholder = line('placeholder');
    $('#conInput').maxLength = CONFIG.max_length;
    $('#conMore').textContent = line('options') + ' ▾';
  }
  function init(h) {
    host = h;
    $('#conMore').addEventListener('click', () => list($('#conOptions').hidden));
    $('#conClose').addEventListener('click', () => toggle(false));
    $('#conForm').addEventListener('submit', e => { e.preventDefault(); send(); });
    addEventListener('keydown', e => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const inside = isOpen() && $('#console').contains(e.target), tick = e.code === CONFIG.toggle_code || e.key === '`' || e.key === '~';
      if (inside) {
        e.stopImmediatePropagation();
        if (e.key === 'Escape' || tick) { e.preventDefault(); if (!e.repeat) toggle(false); }
        else if (e.target !== $('#conInput') && e.key.length === 1 && e.key !== ' ') e.preventDefault();
        return;
      }
      if (!tick || !host.canOpen() || (e.target.closest && e.target.closest(h.typing))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) toggle();
    }, true);
  }

  return { init, toggle, clear, run, parse, isOpen, stationView, use: config => { CONFIG = config; words(); } };
})();
