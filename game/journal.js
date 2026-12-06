// Step 7: the journal (J), ported by hand from the :8444 test server (0.17.0
// MapEA): web/journal.js and the parts of the host it shows —
// scripts/server/exploration.gd (areas and landmarks you've found),
// roster_query.gd (search, filters and sorts), cat_knowledge.gd journal_row and
// map_row (what you may know of each cat), and scripts/world/journal_map.gd (where a
// world point falls on the atlas page). The page itself is the game's
// journal_map_ea.png, baked into glyphs by tools/sync-maps.mjs.
//   - Cats: the roster, 20 a page, with a profile. A wild cat shows its coat and
//     where it was seen; the rest is ??? until it's tamed (D-004).
//   - Map: the atlas page with markers for tamed cats, wild cats where they were
//     last seen, and you. Mist covers the areas you haven't walked into yet.
//   - Field Notes: landmarks you've found, the help line, the restoration history,
//     and the rest garden's ledger row.
// Like the game, the journal doesn't stop the world.
window.KA = window.KA || {};

KA.journal = (() => {
  const $ = s => document.querySelector(s);
  const D = {};
  let ready = null;
  const S = { discovered: new Set(['arrival']), discoveries: new Set(), open: false, tab: 'cats', page: 0, selected: '', query: {}, mark: '' };
  const PAGE_SIZE = 20;
  const C = () => KA.cats, W = () => KA.world;
  let host = null; // what main.js lends: the player, toast, and the card

  function load() {
    if (!ready) ready = (async () => {
      const names = ['exploration', 'journal-map'];
      const rows = await Promise.all(names.map(n => fetch(`data/game/${n}.json`, { cache: 'no-cache' }).then(r => {
        if (!r.ok) throw new Error(`data/game/${n}.json ${r.status}`);
        return r.json();
      })));
      D.exploration = rows[0];
      D.atlas = rows[1];
      D.page = D.atlas.pages.map_ea;
      D.picture = await W().loadPicture('journalMap', 'journal-map');
      return D;
    })();
    return ready;
  }

  // ---------- exploration.gd ----------
  function start() {
    S.discovered = new Set(D.page.starts_discovered || ['arrival']);
    S.discoveries = new Set();
    S.selected = ''; S.page = 0; S.mark = '';
  }
  const save = () => ({ discovered: [...S.discovered], discoveries: [...S.discoveries] });
  // Strict, like the rest of the save: lists of known names only.
  function check(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.discovered) || !Array.isArray(data.discoveries)) return false;
    const areas = Object.keys(D.page ? D.page.areas : {}), marks = (D.exploration ? D.exploration.landmarks : []).map(l => l.id);
    if (D.page && !data.discovered.every(a => typeof a === 'string' && areas.includes(a))) return false;
    if (D.exploration && !data.discoveries.every(a => typeof a === 'string' && marks.includes(a))) return false;
    return true;
  }
  function restore(data) {
    start();
    if (!check(data)) return;
    for (const a of data.discovered) S.discovered.add(a);
    for (const a of data.discoveries) S.discoveries.add(a);
  }
  // session.gd: each step, the area you stand in is discovered, and a landmark
  // within 110 of you is noted (and goes to the Action Log).
  let lastArea = '';
  function advance(x, y) {
    if (!D.page) return;
    const area = W().areaAt(x, y);
    if (area && area !== lastArea) {
      lastArea = area;
      if (D.page.areas[area] && !S.discovered.has(area)) {
        S.discovered.add(area);
        if (S.open && S.tab === 'map') drawMap();
      }
    }
    for (const lm of D.exploration.landmarks) {
      if (lm.archived || S.discoveries.has(lm.id)) continue;
      const p = W().resolve(lm.point);
      if (p && Math.hypot(p[0] - x, p[1] - y) <= 110) {
        S.discoveries.add(lm.id);
        KA.log.emit('world_discovered', { place: lm.name });
        if (host) host.toast(`Field note: ${lm.name}`);
        if (S.open) render();
      }
    }
  }
  const noteSighting = () => { if (S.open) render(); };

  // ---------- journal_map.gd: world plane → page pixel ----------
  const fits = {};
  function affine(entry) {
    const a = entry.anchors;
    const w0 = [a[0][0], a[0][1]], w1 = [a[1][0], a[1][1]], w2 = [a[2][0], a[2][1]];
    const j0 = [a[0][2], a[0][3]], j1 = [a[1][2], a[1][3]], j2 = [a[2][2], a[2][3]];
    const du = [w1[0] - w0[0], w1[1] - w0[1]], dv = [w2[0] - w0[0], w2[1] - w0[1]];
    const det = du[0] * dv[1] - dv[0] * du[1];
    if (Math.abs(det) < 1e-9) return null;
    const ej = [j1[0] - j0[0], j1[1] - j0[1]], fj = [j2[0] - j0[0], j2[1] - j0[1]];
    return [w0, j0, (ej[0] * dv[1] - fj[0] * du[1]) / det, (fj[0] * du[0] - ej[0] * dv[0]) / det, (ej[1] * dv[1] - fj[1] * du[1]) / det, (fj[1] * du[0] - ej[1] * dv[0]) / det];
  }
  function pagePixel(x, y) {
    const map = W().mapAt(x, y), entry = map && D.page.maps[map];
    if (!entry) return null;
    if (!(map in fits)) fits[map] = affine(entry);
    const f = fits[map];
    if (!f) return null;
    const lx = x - f[0][0], ly = y - f[0][1];
    const px = f[1][0] + f[2] * lx + f[3] * ly, py = f[1][1] + f[4] * lx + f[5] * ly;
    if (px < 0 || py < 0 || px > D.page.size[0] || py > D.page.size[1]) return null;
    return [px, py];
  }
  const inRect = (p, r) => p[0] >= r[0] && p[1] >= r[1] && p[0] <= r[0] + r[2] && p[1] <= r[1] + r[3];
  // exploration.gd _marker_visible: hidden while its area (on the map, or on the page) is undiscovered.
  function hidden(x, y) {
    const area = W().areaAt(x, y);
    if (area && D.page.areas[area] && !S.discovered.has(area)) return true;
    const px = pagePixel(x, y);
    if (!px) return false;
    for (const [id, a] of Object.entries(D.page.areas)) if (inRect(px, a.rect) && !S.discovered.has(id)) return true;
    return false;
  }

  // ---------- cat_knowledge.gd journal_row ----------
  function row(cat) {
    const K = C();
    const state = K.knowledge(cat);
    if (state === 'unseen') return null;
    const point = state === 'tamed' ? [cat.x, cat.y] : cat.last_seen;
    const hide = hidden(point[0], point[1]);
    return { cat, state, label: K.displayLabel(cat), region: hide ? '' : K.regionLabel(point[0], point[1]), point: hide ? null : point, trust: K.trustOf(cat) };
  }
  // roster_query.gd matches, and the sorts.
  function matches(r, q) {
    const cat = r.cat, tamed = r.state === 'tamed';
    if (q.wild === 'yes' && tamed) return false;
    if (q.wild === 'no' && !tamed) return false;
    if (q.search && !r.label.toLowerCase().includes(q.search.trim().toLowerCase())) return false;
    if (q.job && (!tamed || cat.job !== q.job)) return false;
    if (q.trait && (!tamed || !cat.traits.includes(q.trait))) return false;
    if (q.region && r.region !== q.region) return false;
    if (q.favorite === 'yes' && !cat.favorite) return false;
    if (q.trust && (!tamed || r.trust < +q.trust)) return false;
    if (q.activity) {
      if (!tamed) return false;
      if (q.activity === 'following' && !cat.follow) return false;
      if (q.activity === 'resting' && !cat.nap.state) return false;
      if (q.activity === 'working' && (!cat.job || cat.nap.state || cat.follow)) return false;
      if (q.activity === 'available' && (cat.job || cat.follow)) return false;
    }
    return true;
  }
  function rows() {
    const K = C(), q = S.query, all = [];
    K.list.forEach((cat, i) => { const r = row(cat); if (r) { r.order = i; all.push(r); } });
    K.wild.forEach(cat => { const r = row(cat); if (r) { r.order = 1000 + cat.number; all.push(r); } });
    const list = all.filter(r => matches(r, q));
    const sort = q.sort || 'rescue', job = q.job || 'pathfinder';
    const busy = r => (r.state !== 'tamed' ? 3 : r.cat.follow ? 2 : r.cat.nap.state ? 1 : 0);
    list.sort((a, b) =>
      sort === 'name' ? a.label.localeCompare(b.label) || a.order - b.order
        : sort === 'proficiency' ? ((b.state === 'tamed' ? b.cat.xp[job] || 0 : -1) - (a.state === 'tamed' ? a.cat.xp[job] || 0 : -1)) || a.order - b.order
          : sort === 'availability' ? busy(a) - busy(b) || a.order - b.order
            : a.order - b.order);
    return { list, total: all.length };
  }

  // ---------- the panel ----------
  const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
  function build() {
    const K = C(), jobs = K.data.jobs.jobs, traits = K.data.traits.traits;
    $('#journal').innerHTML = `
  <div class="j-book">
    <header class="j-head">
      <h2 id="jTitle">Field Journal</h2>
      <div class="j-tabs" role="tablist" aria-label="Journal pages">
        <button role="tab" id="jTabCats" data-tab="cats" aria-controls="jCats">Cats</button><button role="tab" id="jTabMap" data-tab="map" aria-controls="jMap">Map</button><button role="tab" id="jTabNotes" data-tab="notes" aria-controls="jNotes">Field Notes</button>
      </div>
      <button id="jClose" class="j-close" aria-label="Close the journal (J)">Close ✕</button>
    </header>
    <div id="jCats" class="j-pane" role="tabpanel" aria-labelledby="jTabCats">
      <div class="j-filters">
        <label class="j-search">Search<input type="search" id="jfSearch" placeholder="Name or coat" autocomplete="off"></label>
        <label>Cats<select id="jfWild">${opt('', 'All known cats')}${opt('yes', 'Wild')}${opt('no', 'Tamed')}</select></label>
        <label>Activity<select id="jfActivity">${opt('', 'All activities')}${opt('available', 'Available')}${opt('working', 'Working')}${opt('resting', 'Resting')}${opt('following', 'Following')}</select></label>
        <label>Job<select id="jfJob">${opt('', 'All jobs')}${Object.entries(jobs).map(([id, j]) => opt(id, j.label)).join('')}</select></label>
        <label>Trait<select id="jfTrait">${opt('', 'All traits')}${Object.entries(traits).map(([id, t]) => opt(id, t.label || id)).join('')}</select></label>
        <label>Trust<select id="jfTrust">${opt('', 'All hearts')}${[1, 2, 3, 4, 5].map(n => opt(n, `${n}+ hearts`)).join('')}</select></label>
        <label>Region<select id="jfRegion"></select></label>
        <label>Favorite<select id="jfFavorite">${opt('', 'All cats')}${opt('yes', 'Favorites')}</select></label>
        <label>Sort<select id="jfSort">${opt('rescue', 'Rescue order')}${opt('name', 'Name')}${opt('proficiency', 'Job proficiency')}${opt('availability', 'Availability')}</select></label>
      </div>
      <p class="j-count" id="jCount" role="status"></p>
      <div class="j-split">
        <div class="j-rostercol"><ol class="j-roster" id="jRoster" aria-label="Cats"></ol>
          <div class="j-pager"><button id="jPrev" aria-label="Previous page">‹</button><span id="jPageN"></span><button id="jNext" aria-label="Next page">›</button></div></div>
        <div class="j-profile" id="jProfile" aria-live="polite"></div>
      </div>
    </div>
    <div id="jMap" class="j-pane" role="tabpanel" aria-labelledby="jTabMap" hidden>
      <div class="j-mapbar"><button id="jmOut" aria-label="Zoom map out">−</button><button id="jmIn" aria-label="Zoom map in">+</button><button id="jmMe">Find me</button><span id="jmWay" class="hint"></span></div>
      <div class="j-mapwrap" id="jMapWrap"><canvas id="jMapCanvas" aria-label="${esc(D.page.map_label)}"></canvas></div>
      <p class="hint" id="jmKey">${esc(D.page.key_text)}</p>
      <p class="hint" id="jmOff"></p>
    </div>
    <div id="jNotes" class="j-pane" role="tabpanel" aria-labelledby="jTabNotes" hidden></div>
  </div>`;
    const Q = { jfSearch: 'search', jfWild: 'wild', jfActivity: 'activity', jfJob: 'job', jfTrait: 'trait', jfTrust: 'trust', jfRegion: 'region', jfFavorite: 'favorite', jfSort: 'sort' };
    for (const [id, key] of Object.entries(Q)) $('#' + id).addEventListener(id === 'jfSearch' ? 'input' : 'change', e => { S.query[key] = e.target.value; S.page = 0; render(); });
    $('#journal .j-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) switchTab(b.dataset.tab); });
    $('#journal .j-tabs').addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const tabs = ['cats', 'map', 'notes'], i = (tabs.indexOf(S.tab) + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
      switchTab(tabs[i]); $(`#journal [data-tab="${tabs[i]}"]`).focus();
    });
    $('#jClose').addEventListener('click', () => host && host.close());
    $('#jPrev').addEventListener('click', () => { S.page = Math.max(0, S.page - 1); render(); });
    $('#jNext').addEventListener('click', () => { S.page += 1; render(); });
    $('#jRoster').addEventListener('click', e => { const li = e.target.closest('[data-id]'); if (li) { S.selected = li.dataset.id; render(); } });
    $('#jProfile').addEventListener('click', e => {
      const b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      const cat = C().get(S.selected);
      if (!cat) return;
      if (b.dataset.act === 'mark') { S.mark = cat.id; mapView.zoom = 1.8; centreOn(markPoint(cat)); switchTab('map'); }
      if (b.dataset.act.startsWith('favorite:')) { C().command(cat.id, 'favorite', b.dataset.act.split(':')[1], null, KA.gather.state.bag); render(); }
      if (b.dataset.act === 'card') host && host.card(cat.id);
    });
    mapEvents();
  }
  function switchTab(tab) {
    S.tab = tab;
    for (const t of ['cats', 'map', 'notes']) {
      $(`#journal [data-tab="${t}"]`).setAttribute('aria-selected', String(t === tab));
      $(`#journal [data-tab="${t}"]`).tabIndex = t === tab ? 0 : -1;
      $('#j' + t[0].toUpperCase() + t.slice(1)).hidden = t !== tab;
    }
    render();
  }

  let built = false, shown = '';
  function open(tab) {
    if (!built) { build(); built = true; }
    S.open = true;
    $('#journal').hidden = false;
    switchTab(tab || S.tab);
    $(`#journal [data-tab="${S.tab}"]`).focus({ preventScroll: true });
  }
  function close() {
    S.open = false;
    $('#journal').hidden = true;
    if (document.activeElement && $('#journal').contains(document.activeElement)) document.activeElement.blur();
  }
  // Redrawn a few times a second while open (main.js), only when something changed.
  function render() {
    if (!S.open) return;
    if (S.tab === 'cats') renderCats();
    else if (S.tab === 'map') drawMap();
    else renderNotes();
  }

  function renderCats() {
    const K = C(), { list, total } = rows();
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    S.page = Math.min(S.page, pages - 1);
    const pageRows = list.slice(S.page * PAGE_SIZE, (S.page + 1) * PAGE_SIZE);
    if (!S.selected || !list.some(r => r.cat.id === S.selected)) S.selected = pageRows[0] ? pageRows[0].cat.id : '';
    // The regions the known cats are in, for the Region filter.
    const regions = [...new Set(list.concat(rows().list).map(r => r.region).filter(Boolean))].sort();
    const regionKey = regions.join('|');
    if ($('#jfRegion').dataset.key !== regionKey) {
      const v = S.query.region || '';
      $('#jfRegion').innerHTML = opt('', 'Every region') + regions.map(r => opt(r, r)).join('') + (v && !regions.includes(v) ? opt(v, v) : '');
      $('#jfRegion').value = v; $('#jfRegion').dataset.key = regionKey;
    }
    const roster = pageRows.map(r => {
      const cat = r.cat, tamed = r.state === 'tamed';
      const sub = tamed ? `${K.data.jobs.jobs[cat.job].label} · ${'♥'.repeat(r.trust)}${'♡'.repeat(Math.max(0, +K.data.cats.trust.maximum - r.trust))}` : `Wild · last seen ${r.region || '???'}`;
      return `<li data-id="${esc(cat.id)}" class="${tamed ? 'tamed' : 'wild'}${cat.id === S.selected ? ' sel' : ''}" tabindex="0" role="button" aria-pressed="${cat.id === S.selected}">` +
        `<span class="dot" style="background:${dotColour(cat)}"></span><span class="nm">${esc(r.label)}${cat.favorite ? ' ★' : ''}</span><small>${esc(sub)}</small></li>`;
    }).join('') || `<li class="empty">${total ? 'No cats match these filters.' : 'No cats known yet. Walk near a wild cat to log it.'}</li>`;
    const count = `${list.length} of ${total} known cats · ${K.list.length} tamed`;
    const key = roster + count + S.page + pages + profileHtml();
    if (key === shown) return;
    shown = key;
    $('#jCount').textContent = count;
    $('#jRoster').innerHTML = roster;
    $('#jPageN').textContent = `Page ${S.page + 1} of ${pages}`;
    $('#jPrev').disabled = S.page === 0; $('#jNext').disabled = S.page >= pages - 1;
    $('#jProfile').innerHTML = profileHtml();
  }
  $('#journal') && $('#journal').addEventListener('keydown', e => {
    const li = e.target.closest && e.target.closest('#jRoster [data-id]');
    if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); S.selected = li.dataset.id; render(); $(`#jRoster [data-id="${CSS.escape(li.dataset.id)}"]`)?.focus(); }
  });
  function dotColour(cat) {
    const K = KA.cast, coat = cat.coat;
    if (!coat) return '#c9a356';
    const T = K.coatTones(coat);
    return coat.pattern === 'colorpoint' ? T.point : T.base;
  }

  // web/journal.js profile: everything for a tamed cat; ??? for a wild one.
  function profileHtml() {
    const K = C(), cat = S.selected && K.get(S.selected);
    if (!cat) return '<p class="hint">Select a cat to read its page.</p>';
    const r = row(cat);
    if (!r) return '';
    const jobs = K.data.jobs.jobs, max = K.data.jobs.levels.length - 1;
    if (r.state !== 'tamed') {
      // The traits it has shown so far, and its taming points (D-004 as amended).
      const shown = KA.taming.revealedTraits(cat).map(id => K.data.traits.traits[id].label);
      return `<h3>${esc(r.label)}</h3><p class="role">Wild · last seen</p><p class="hearts-line">Not yet befriended</p>` +
        `<p>Wild · first seen ${esc(cat.first_seen_region)} (Day ${cat.first_seen_day}) · last seen ${esc(r.region || '???')} (Day ${cat.last_seen_day})</p>` +
        `<p>Mood: ??? · Rest: ???</p><p>Traits: ${esc([0, 1, 2].map(i => shown[i] || '?').join(' · '))} · Taming ${KA.taming.pips(cat.taming_points)}</p>` +
        '<p>Gift: ???</p><p class="hint">??? — befriend this cat to learn its proficiencies.</p>' +
        `<div class="row"><button data-act="mark"${r.point ? '' : ' disabled title="Its spot is in an area you haven\'t found yet."'}>Mark on Map</button></div>`;
    }
    const trust = r.trust, tmax = +K.data.cats.trust.maximum;
    const sig = K.signatureState(cat), sigText = sig === 'unlocked' || sig === 'hint' ? K.signatureText(cat) : sig === 'hidden' ? 'Hidden gift · grow your bond' : 'No gift recorded yet';
    const activity = K.labelOf(cat.activity, cat);
    const skills = Object.entries(jobs).map(([id, j]) => {
      const lv = K.jobLevel(cat.xp[id] || 0);
      return `<div class="skill" title="${esc(j.label)}: level ${lv}, ${cat.xp[id] || 0} XP"><span>${esc(j.label)}${cat.job === id ? ' ●' : ''}${cat.aptitude === id ? ' ★' : ''}</span><span class="pips">${'■'.repeat(lv)}${'□'.repeat(max - lv)}</span><span class="n">${lv}/${max}</span></div>`;
    }).join('');
    return `<h3>${esc(cat.name)}${cat.favorite ? ' ★' : ''}</h3>` +
      `<p class="role" title="Innate preference: ${esc((jobs[cat.aptitude] || {}).label || '')}. Preference speeds that job; it does not change the assignment.">${esc(jobs[cat.job].label)}</p>` +
      `<p class="hearts-line" aria-label="${trust} of ${tmax} trust hearts">Shared trust · ${trust}/${tmax} <span class="hearts-txt">${'♥'.repeat(trust)}${'♡'.repeat(tmax - trust)}</span></p>` +
      `<p>${esc(activity)} · ${esc(r.region || '???')}</p>` +
      `<p>Mood: ${esc(cat.mood)} · Rest: ${esc(K.energyLabel(cat))}</p>` +
      `<p>Traits: ${cat.traits.map(t => `<span class="pill">${esc((K.data.traits.traits[t] || {}).label || t)}</span>`).join(' ')}</p>` +
      `<p>Gift: ${esc(sigText)}</p>` +
      `<p class="small">First seen ${esc(cat.first_seen_region)} (Day ${cat.first_seen_day}) · ${cat.pets_total} pets</p>` +
      `<div class="skills">${skills}</div>` +
      `<div class="row"><button data-act="mark"${r.point ? '' : ' disabled'}>Mark on Map</button><button data-act="favorite:${cat.favorite ? 'no' : 'yes'}" aria-pressed="${cat.favorite}">${cat.favorite ? '★ Favorite' : '☆ Favorite'}</button><button data-act="card">Open card</button></div>`;
  }

  // ---------- the map page ----------
  const mapView = { zoom: 1, pan: [0, 0], cw: 0, layer: null, drag: null, hits: [] };
  const markPoint = cat => (cat.rescued ? [cat.x, cat.y] : cat.last_seen);
  function centreOn(point) {
    const px = point && pagePixel(point[0], point[1]);
    if (!px) return;
    mapView.pan = [px[0] - D.page.size[0] / 2, px[1] - D.page.size[1] / 2];
  }
  function clampPan(wrapW, wrapH, s) {
    const [pw, ph] = D.page.size;
    const maxX = Math.max(0, (pw * s - wrapW) / s / 2), maxY = Math.max(0, (ph * s - wrapH) / s / 2);
    mapView.pan[0] = Math.max(-maxX, Math.min(maxX, mapView.pan[0]));
    mapView.pan[1] = Math.max(-maxY, Math.min(maxY, mapView.pan[1]));
  }
  // The page in glyphs at whole-pixel cells, cached by cell size.
  function pageLayer(cw) {
    if (mapView.layer && mapView.cw === cw) return mapView.layer;
    const cells = D.picture, ch = cw * 2, mono = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
    const tl = document.createElement('canvas');
    tl.width = cells.cols * cw; tl.height = cells.rows * ch;
    const lc = tl.getContext('2d'), img = lc.createImageData(tl.width, tl.height);
    W().makeMasks(cw, ch, `600 ${Math.max(4, Math.round(cw / 0.6))}px ${mono}`);
    const rowObj = { cells };
    for (let r = 0; r < cells.rows; r++) for (let c = 0; c < cells.cols; c++) W().paintCell(img.data, tl.width, rowObj, c, r, c * cw, r * ch, cw, ch, 0);
    lc.putImageData(img, 0, 0);
    host && host.restoreMasks();
    mapView.layer = tl; mapView.cw = cw;
    return tl;
  }
  let mapShown = '';
  function drawMap(force) {
    const wrap = $('#jMapWrap'), canvas = $('#jMapCanvas');
    if (!wrap || wrap.offsetParent === null) return;
    const K = C(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ww = wrap.clientWidth, wh = wrap.clientHeight;
    const [pw, ph] = D.page.size;
    const fit = Math.min(ww / pw, wh / ph), s = fit * mapView.zoom; // CSS px per page px
    clampPan(ww, wh, s);
    // Markers: tamed cats where they are (grouped by 128 world units), wild ones where last seen.
    const marks = [], groups = new Map();
    let off = 0;
    for (const cat of K.all()) {
      const k = K.knowledge(cat);
      if (k === 'unseen') continue;
      const p = markPoint(cat);
      if (hidden(p[0], p[1])) continue;
      const px = pagePixel(p[0], p[1]);
      if (!px) { off++; continue; }
      if (k !== 'tamed') { marks.push({ px, ids: [cat.id], label: K.displayLabel(cat), wild: true }); continue; }
      const cell = `${Math.floor(p[0] / 128)}:${Math.floor(p[1] / 128)}`;
      if (groups.has(cell)) { const g = groups.get(cell); g.ids.push(cat.id); }
      else { const g = { px, ids: [cat.id], label: cat.name, wild: false }; groups.set(cell, g); marks.push(g); }
    }
    const me = host ? host.player() : null, mePx = me && pagePixel(me.x, me.y);
    const key = [ww, wh, dpr, mapView.zoom, mapView.pan.join(), [...S.discovered].join(), S.mark, JSON.stringify(marks.map(m => [Math.round(m.px[0]), Math.round(m.px[1]), m.ids])), mePx ? mePx.map(Math.round).join() : ''].join('|');
    if (key === mapShown && !force) return;
    mapShown = key;
    canvas.width = Math.round(ww * dpr); canvas.height = Math.round(wh * dpr);
    canvas.style.width = ww + 'px'; canvas.style.height = wh + 'px';
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e9dec6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Page pixel → canvas pixel.
    const ox = ww / 2 - (pw / 2 + mapView.pan[0]) * s, oy = wh / 2 - (ph / 2 + mapView.pan[1]) * s;
    const to = (x, y) => [(ox + x * s) * dpr, (oy + y * s) * dpr];
    const cellPagePx = 4 / D.picture.meta.scale; // a cell is 4×8 baked pixels = 8×16 page pixels
    const want = cellPagePx * s * dpr, cw = Math.max(2, Math.round(want));
    const layer = pageLayer(cw), k = want / cw;
    ctx.imageSmoothingEnabled = k !== 1;
    const [lx, ly] = to(0, 0);
    ctx.drawImage(layer, lx, ly, layer.width * k, layer.height * k);
    // Mist over areas not yet found: soft paper with drifting ~ marks.
    for (const [id, area] of Object.entries(D.page.areas)) {
      if (S.discovered.has(id)) continue;
      for (const m of (D.page.mist[id] || [{ rect: area.rect }])) {
        // A soft oval cloud over each of the page's mist pieces.
        const [x0, y0] = to(m.rect[0], m.rect[1]), w = m.rect[2] * s * dpr, h = m.rect[3] * s * dpr;
        ctx.save();
        ctx.translate(x0 + w / 2, y0 + h / 2);
        ctx.scale(w / 2, h / 2);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.25);
        g.addColorStop(0, 'rgba(236,230,214,0.97)'); g.addColorStop(0.65, 'rgba(236,230,214,0.92)'); g.addColorStop(1, 'rgba(236,230,214,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, 1.25, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      const [ax, ay] = to(area.rect[0], area.rect[1]), aw = area.rect[2] * s * dpr, ah = area.rect[3] * s * dpr;
      ctx.fillStyle = 'rgba(150,140,120,0.45)';
      ctx.font = `600 ${Math.round(12 * dpr)}px ui-monospace, Consolas, monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let yy = ay + 14 * dpr; yy < ay + ah - 6 * dpr; yy += 22 * dpr) for (let xx = ax + 16 * dpr + ((yy / (22 * dpr)) % 2) * 14 * dpr; xx < ax + aw - 8 * dpr; xx += 34 * dpr) ctx.fillText('~', xx, yy);
    }
    // Plaques of the areas you've found.
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of Object.values(D.page.plaques)) {
      if (!S.discovered.has(p.area)) continue;
      const [x0, y0] = to(p.rect[0], p.rect[1]), w = p.rect[2] * s * dpr, h = p.rect[3] * s * dpr;
      ctx.fillStyle = 'rgba(244,236,218,0.92)'; ctx.strokeStyle = '#8f7238'; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y0, w, h, 5 * dpr) : ctx.rect(x0, y0, w, h); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#21343a'; ctx.font = `700 ${Math.max(9, Math.round(Math.min(h * 0.5, 15 * dpr)))}px Georgia, serif`;
      ctx.fillText(p.text, x0 + w / 2, y0 + h / 2, w - 6 * dpr);
    }
    // Markers, and you.
    mapView.hits = [];
    const R = Math.max(9, 11 * Math.sqrt(mapView.zoom)) * dpr;
    for (const m of marks) {
      const [x, y] = to(m.px[0], m.px[1]);
      const marked = m.ids.includes(S.mark), sel = m.ids.includes(S.selected);
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fillStyle = m.wild ? 'rgba(120,96,160,0.9)' : 'rgba(63,107,85,0.95)';
      ctx.fill(); ctx.lineWidth = (marked || sel ? 3 : 1.5) * dpr; ctx.strokeStyle = marked ? '#ffd56a' : '#f4ecda'; ctx.stroke();
      ctx.fillStyle = '#f4ecda'; ctx.font = `700 ${Math.round(R * 1.05)}px ui-monospace, Consolas, monospace`;
      ctx.fillText(m.ids.length > 1 ? String(m.ids.length) : m.wild ? '?' : 'ᵔ', x, y + (m.wild || m.ids.length > 1 ? 0 : R * 0.15));
      if (marked || mapView.zoom >= 1.6 || m.wild) {
        ctx.font = `600 ${Math.round(11 * dpr)}px system-ui, sans-serif`;
        ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(244,236,218,0.95)';
        const text = m.ids.length > 1 ? `${m.label} +${m.ids.length - 1}` : m.label;
        ctx.strokeText(text, x, y - R - 8 * dpr); ctx.fillStyle = '#21343a'; ctx.fillText(text, x, y - R - 8 * dpr);
      }
      mapView.hits.push({ x: x / dpr, y: y / dpr, r: Math.max(22, R / dpr + 4), ids: m.ids });
    }
    if (mePx) {
      const [x, y] = to(mePx[0], mePx[1]);
      ctx.beginPath(); ctx.moveTo(x, y - R * 1.1); ctx.lineTo(x + R * 0.9, y + R * 0.7); ctx.lineTo(x - R * 0.9, y + R * 0.7); ctx.closePath();
      ctx.fillStyle = '#2b3f8c'; ctx.fill(); ctx.lineWidth = 2 * dpr; ctx.strokeStyle = '#f4ecda'; ctx.stroke();
      ctx.font = `700 ${Math.round(11 * dpr)}px system-ui, sans-serif`; ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(244,236,218,0.95)';
      ctx.strokeText('You', x, y + R * 0.7 + 10 * dpr); ctx.fillStyle = '#2b3f8c'; ctx.fillText('You', x, y + R * 0.7 + 10 * dpr);
    }
    // The legend, in the page's legend box.
    const lb = D.page.legend_box, [bx, by] = to(lb[0], lb[1]);
    ctx.textAlign = 'left';
    ctx.font = `600 ${Math.round(Math.max(10, 12 * Math.min(1.4, s * 1.6)) * dpr)}px system-ui, sans-serif`;
    D.page.legend.forEach((t, i) => { ctx.fillStyle = 'rgba(244,236,218,0.85)'; const tw = ctx.measureText(t).width; ctx.fillRect(bx + 8 * dpr, by + (10 + i * 22) * dpr - 2, tw + 8 * dpr, 18 * dpr); ctx.fillStyle = '#21343a'; ctx.fillText(t, bx + 12 * dpr, by + (19 + i * 22) * dpr); });
    $('#jmOff').textContent = off ? D.page.off_page_text.replace('N', off) : '';
    const markCat = S.mark && K.get(S.mark);
    $('#jmWay').textContent = markCat ? `Marked: ${K.displayLabel(markCat)}${markCat.rescued ? '' : ' (last seen; it may have moved)'}.` : 'Select a cat, then Mark on Map.';
    $('#jmIn').disabled = mapView.zoom >= 3; $('#jmOut').disabled = mapView.zoom <= 1;
  }
  function mapEvents() {
    const wrap = $('#jMapWrap');
    const zoomBy = f => { mapView.zoom = Math.max(1, Math.min(3, mapView.zoom * f)); drawMap(true); };
    $('#jmIn').addEventListener('click', () => zoomBy(1.25));
    $('#jmOut').addEventListener('click', () => zoomBy(0.8));
    $('#jmMe').addEventListener('click', () => { const p = host.player(); if (mapView.zoom < 1.6) mapView.zoom = 1.6; centreOn([p.x, p.y]); drawMap(true); });
    wrap.addEventListener('wheel', e => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.12 : 0.89); }, { passive: false });
    wrap.addEventListener('pointerdown', e => {
      const r = wrap.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      mapView.drag = { x: e.clientX, y: e.clientY, pan: mapView.pan.slice(), moved: false, at: [x, y] };
      try { wrap.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    });
    wrap.addEventListener('pointermove', e => {
      const d = mapView.drag;
      if (!d) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
      if (!d.moved) return;
      const [pw, ph] = D.page.size, s = Math.min(wrap.clientWidth / pw, wrap.clientHeight / ph) * mapView.zoom;
      mapView.pan = [d.pan[0] - (e.clientX - d.x) / s, d.pan[1] - (e.clientY - d.y) / s];
      drawMap(true);
    });
    const up = () => {
      const d = mapView.drag;
      mapView.drag = null;
      if (!d || d.moved) return;
      // A tap on a marker: that cat's page (a group steps through its cats).
      let best = null;
      for (const h of mapView.hits) { const k = Math.hypot(h.x - d.at[0], h.y - d.at[1]); if (k <= h.r && (!best || k < best.k)) best = { ...h, k }; }
      if (!best) return;
      const i = best.ids.indexOf(S.selected);
      S.selected = best.ids[(i + 1) % best.ids.length];
      S.mark = S.selected;
      drawMap(true);
      const cat = C().get(S.selected);
      if (cat) $('#jmWay').textContent = `${C().displayLabel(cat)} · ${cat.rescued ? C().labelOf(cat.activity, cat) : 'wild, last seen here'}. Open the Cats page for more.`;
    };
    wrap.addEventListener('pointerup', up);
    wrap.addEventListener('pointercancel', () => { mapView.drag = null; });
    addEventListener('resize', () => { if (S.open && S.tab === 'map') drawMap(true); });
  }

  // ---------- Field Notes ----------
  const HELP = 'Observe, approach or offer food. Every cat dislikes one of the three, and likes one twice as much. Three points tame it; after each try, give it an in-game hour. Away from its card, stand still and press Q to observe, F to offer food, and hold C to crouch so shy cats stay. Bond gently for two hearts. Jobs are shared; companionship is invited in person. Your companion may join the same encounter, and neither menu pauses the world.';
  let notesShown = '';
  function renderNotes() {
    const E = D.exploration, K = KA.stations;
    const found = E.landmarks.filter(l => S.discoveries.has(l.id));
    let html = '<h3>Discoveries</h3>';
    html += found.length ? found.map(l => `<p><b>${esc(l.name)}</b> — ${esc(l.note)}</p>`).join('') : '<p>Walk to landmarks to add field notes. Unvisited places keep their secrets.</p>';
    html += `<p class="help">${esc(HELP)}</p>`;
    html += `<p class="history">${esc(K.data.stations.strings[K.wildCatsUnlocked() ? 'history_lit' : 'history_unlit'])}</p>`;
    html += '<h3>Restoration ledger</h3>';
    for (const f of E.facilities) {
      if (f.converted) continue;
      const required = K.unlockLevel ? K.unlockLevel(f.unlock_key) : 0;
      const unlocked = required <= 0 || K.shrineLevel() >= required;
      const reason = unlocked ? 'Walk to the facility to interact.' : String(f.gate_reason || 'Shrine level %d reveals this blueprint.').replace('%d', Math.max(1, required));
      html += `<div class="ledger"><p><b>${esc(f.name)}</b><br>${esc(`${f.wood} wood · ${f.stone} stone`)} — ${esc(f.benefit)}</p>` +
        `<button disabled title="${esc(reason)}" aria-description="${esc(reason)}">Restore in person</button><small>${esc(reason)}</small></div>`;
    }
    if (html === notesShown) return;
    notesShown = html;
    $('#jNotes').innerHTML = html;
  }

  function init(h) { host = h; }
  const isOpen = () => S.open;

  return { load, start, save, check, restore, advance, noteSighting, open, close, render, isOpen, init, pagePixel, hidden, get data() { return D; }, state: S };
})();
