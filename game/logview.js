// Step 7: the Action Log's panel (L), ported by hand from the :8444 test
// server's web/action_log.js: chips for each category with counts, Problems,
// Normal / Detail, a cat filter (click a name in a line), search, pause, copy
// what's shown, and download everything as JSON lines. Opening it while a cat's
// card is open filters to that cat, as the game does. It stays open while you
// walk, and never stops the world.
window.KA = window.KA || {};

KA.logView = (() => {
  const $ = s => document.querySelector(s);
  const L = () => KA.log;
  const V = { open: false, category: '', cat: '', cardCat: '', problems: false, detail: false, query: '', paused: false, frozen: [], waiting: 0, built: false };
  let list, status, catButton, pauseButton, controls;
  const ui = key => (L().data.catalog && L().data.catalog.ui[key]) || '';

  // Events as you may see them now (cat_knowledge.gd: wild cats by their coat).
  const rows = () => (V.paused ? V.frozen : L().state.rows).map(r => L().project(r)).filter(Boolean);
  function visible() {
    return rows().filter(ev => (!V.category || ev.category === V.category) && (!V.cat || ev.cats.includes(V.cat)) && (!V.problems || ev.reason) &&
      (V.detail || ev.level !== 'detail') && L().sentence(ev).line.toLowerCase().includes(V.query.toLowerCase())).reverse();
  }
  function button(label, fn, cls) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; if (cls) b.className = cls;
    b.addEventListener('click', fn);
    return b;
  }
  function build() {
    const panel = $('#actionLog'), cat = L().data.catalog;
    panel.replaceChildren();
    const head = document.createElement('header');
    const h = document.createElement('h2'); h.id = 'alTitle'; h.textContent = ui('title');
    head.append(h, button(ui('close'), () => toggle(false), 'al-close'));
    controls = document.createElement('div'); controls.className = 'al-controls';
    const chips = document.createElement('div'); chips.className = 'al-chips';
    for (const id of ['', ...Object.keys(cat.categories)]) { const c = button('', () => { V.category = id; draw(); }); c.dataset.category = id; chips.append(c); }
    const tools1 = document.createElement('div'); tools1.className = 'al-tools';
    const pb = button(ui('problems'), () => { V.problems = !V.problems; draw(); }); pb.dataset.filter = 'problems';
    const lb = button(`${ui('normal')} / ${ui('detail')}`, () => { V.detail = !V.detail; draw(); }); lb.dataset.filter = 'detail';
    catButton = button(ui('clear_cat'), () => { V.cat = ''; draw(); });
    tools1.append(pb, lb, catButton);
    const search = document.createElement('input');
    search.type = 'search'; search.placeholder = ui('search'); search.setAttribute('aria-label', ui('search')); search.className = 'al-search';
    search.addEventListener('input', () => { V.query = search.value; draw(); });
    const tools2 = document.createElement('div'); tools2.className = 'al-tools';
    pauseButton = button(ui('pause'), () => { V.paused = !V.paused; V.frozen = V.paused ? L().state.rows.slice() : []; V.waiting = 0; draw(); });
    const copy = button(ui('copy'), async () => {
      try { await navigator.clipboard.writeText(visible().map(ev => L().sentence(ev).line).join('\n')); status.textContent = ui('copied'); }
      catch (e) { status.textContent = ui('copy_failed'); }
    });
    // Everything, as the game's download: one event a line. Wild cats keep their cover.
    const download = button(ui('download'), () => {
      const text = L().state.rows.map(r => L().project(r)).filter(Boolean).map(ev => JSON.stringify(ev)).join('\n') + '\n';
      const url = URL.createObjectURL(new Blob([text], { type: 'application/x-ndjson' })), a = document.createElement('a');
      a.href = url; a.download = `kirisato-ascii-action-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jsonl`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    tools2.append(pauseButton, copy, download);
    status = document.createElement('p'); status.className = 'al-status'; status.setAttribute('role', 'status');
    controls.append(chips, tools1, search, tools2, status);
    list = document.createElement('div'); list.className = 'al-events'; list.setAttribute('aria-label', ui('title')); list.tabIndex = 0;
    panel.append(head, controls, list);
    V.detail = (L().data.config || {}).default_level === 'detail';
    V.built = true;
  }
  let shown = '';
  function draw() {
    if (!V.open || !V.built) return;
    const evs = visible(), all = rows();
    const key = [evs.length && evs[0].seq, evs.length, all.length, V.category, V.cat, V.problems, V.detail, V.query, V.paused, V.waiting].join('|');
    if (key === shown) return;
    shown = key;
    const cat = L().data.catalog;
    list.replaceChildren();
    for (const ev of evs.slice(0, 400)) {
      const words = L().sentence(ev), row = document.createElement('div');
      row.className = 'al-row' + (ev.reason ? ' problem' : '') + (ev.level === 'detail' ? ' detail' : '');
      row.title = JSON.stringify({ type: ev.type, fields: ev.fields, reason: ev.reason, cats: ev.cats });
      const time = document.createElement('time'); time.textContent = words.time; row.append(time, ' ');
      // Names are buttons in the sentence: they filter to that cat.
      const names = ev.labels.map((label, i) => ({ label, id: ev.cats[i] })).filter(n => n.label);
      let text = words.text;
      while (text) {
        let found = null;
        for (const n of names) { const at = text.indexOf(n.label); if (at >= 0 && (!found || at < found.at)) found = { ...n, at }; }
        if (!found) { row.append(text); break; }
        row.append(text.slice(0, found.at));
        row.append(button(found.label, () => { V.cat = found.id; draw(); }, 'al-cat'));
        text = text.slice(found.at + found.label.length);
      }
      if (words.reason) { const r = document.createElement('span'); r.className = 'al-reason'; r.textContent = ' ' + words.reason; row.append(r); }
      list.append(row);
    }
    if (!evs.length) { const p = document.createElement('p'); p.className = 'al-empty'; p.textContent = ui('empty'); list.append(p); }
    for (const chip of controls.querySelectorAll('[data-category]')) {
      const id = chip.dataset.category;
      chip.textContent = `${id ? cat.categories[id].label : ui('all')} ${all.filter(r => !id || r.category === id).length}`;
      chip.setAttribute('aria-pressed', String(V.category === id));
    }
    for (const b of controls.querySelectorAll('[data-filter]')) b.setAttribute('aria-pressed', String(b.dataset.filter === 'problems' ? V.problems : V.detail));
    const c = V.cat && KA.cats.get(V.cat);
    catButton.textContent = c && KA.cats.knowledge(c) !== 'unseen' ? `${KA.cats.displayLabel(c)} ✕` : ui('clear_cat');
    catButton.setAttribute('aria-pressed', String(!!V.cat));
    pauseButton.textContent = V.paused ? ui('resume') : ui('pause');
    status.textContent = V.paused ? `${ui('paused')} · ${V.waiting} ${ui('waiting')}` : status.textContent === ui('copied') || status.textContent === ui('copy_failed') ? status.textContent : '';
  }
  function toggle(value = !V.open) {
    if (value && !L().enabled()) return;
    if (value && !V.built) build();
    V.open = value;
    $('#actionLog').hidden = !value;
    $('#btnLog').setAttribute('aria-expanded', String(value));
    if (value) { V.paused = false; V.waiting = 0; V.cat = V.cardCat || V.cat; shown = ''; draw(); }
    else if (document.activeElement && $('#actionLog').contains(document.activeElement)) document.activeElement.blur();
  }
  // A card opened: the log follows that cat (the game's overlayCat).
  function focusCat(id) { V.cardCat = id || ''; if (V.open && id) { V.cat = id; draw(); } }
  function init() {
    L().onEvent(row => {
      if (!row) { V.frozen = []; V.waiting = 0; V.cat = ''; shown = ''; draw(); return; }
      if (V.paused) V.waiting += 1;
      draw();
    });
  }
  return { toggle, draw, focusCat, init, isOpen: () => V.open, state: V };
})();
