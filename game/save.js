// Saves: one slot per player name in this browser, plus save/load as a .json file.
window.KA = window.KA || {};

KA.save = (() => {
  const FORMAT = 'kirisato-ascii-save';
  const VERSION = 1;
  const PROFILES = ['Yasu', 'Crim'];
  const key = profile => `kirisato-ascii:save:${profile}`;

  // Builds the save object from the live state.
  function pack(state) {
    return {
      format: FORMAT,
      version: VERSION,
      preview: KA.rules.source.version,
      profile: state.profile,
      savedAt: new Date().toISOString(),
      playSeconds: Math.round(state.playSeconds),
      player: { x: round(state.player.x), y: round(state.player.y) },
    };
  }
  const round = n => Math.round(n * 10) / 10;

  // Checks a save strictly. Returns { ok, save } or { ok: false, why }.
  function check(data) {
    if (!data || typeof data !== 'object') return { ok: false, why: "That file isn't a Kirisato ASCII save." };
    if (data.format !== FORMAT) return { ok: false, why: "That file isn't a Kirisato ASCII save." };
    if (!Number.isInteger(data.version) || data.version < 1) return { ok: false, why: 'That save has no version number.' };
    if (data.version > VERSION) return { ok: false, why: 'That save is from a newer version of this page. Reload the page and try again.' };
    if (!PROFILES.includes(data.profile)) return { ok: false, why: 'That save has no player name.' };
    const p = data.player;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return { ok: false, why: 'That save has no position.' };
    if (data.playSeconds != null && !(Number.isFinite(data.playSeconds) && data.playSeconds >= 0)) return { ok: false, why: 'That save has a broken play time.' };
    return { ok: true, save: data };
  }

  function store(state) {
    try {
      localStorage.setItem(key(state.profile), JSON.stringify(pack(state)));
      return true;
    } catch (e) {
      return false;
    }
  }

  // Reads this browser's slot. Returns null when there is none.
  // A slot that fails the check is kept aside (never deleted) and reported.
  function read(profile) {
    let raw;
    try { raw = localStorage.getItem(key(profile)); } catch (e) { return null; }
    if (raw == null) return null;
    let data;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    const result = check(data);
    if (!result.ok) {
      try { localStorage.setItem(key(profile) + ':unreadable:' + Date.now(), raw); } catch (e) { /* full: leave it */ }
      return { broken: true };
    }
    return result.save;
  }

  function download(state) {
    const save = pack(state);
    const blob = new Blob([JSON.stringify(save, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kirisato-ascii-${state.profile.toLowerCase()}-${save.savedAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Reads a chosen file. Resolves to { ok, save } or { ok: false, why }.
  function fromFile(file) {
    return file.text().then(text => {
      let data;
      try { data = JSON.parse(text); } catch (e) { return { ok: false, why: "That file isn't a Kirisato ASCII save." }; }
      return check(data);
    }, () => ({ ok: false, why: "That file couldn't be opened." }));
  }

  return { PROFILES, store, read, download, fromFile, check };
})();
