// Compares this game with what the :8444 test server really runs, and keeps it
// in step (step 8).
//
//   node tools/check-game.mjs             look and report; changes nothing here
//   node tools/check-game.mjs --publish   also update, commit and push (the nightly)
//
// How it knows: the server's index.pck holds the game's data files as they are,
// and its web scripts are served next to it. The commit on the game's GitHub whose
// files are all byte-for-byte the same (line endings aside) is the one it runs.
//
//   - Same as here: nothing to do.
//   - Only maps, art, lines or numbers changed: run sync-maps.mjs, play a moment
//     of the result in a hidden browser (smoke.mjs), then publish. If it doesn't
//     work, the game goes back as it was and data/sync.json says it's behind.
//   - Code changed that's ported by hand (sync-maps.mjs RULE_FILES): the data stays
//     as it is, and data/sync.json says which rules are behind. The page shows it.
//   - The server runs an older build than the one copied here (or one without data
//     files this game has): nothing is copied back. data/sync.json says the game is ahead.
//   - No answer, or no commit that fits: nothing changes.
//
// The game repo is only read (git fetch, log, ls-tree, show). Publishing needs a
// clean checkout on main, and only ever commits files under data/.
// For testing: --pretend <commit> acts as if the server ran that commit;
// --dry goes through an update but leaves the files uncommitted.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), flag = n => argv.includes('--' + n), arg = (n, d) => (flag(n) ? argv[argv.indexOf('--' + n) + 1] : d);
const REPO = path.resolve(ROOT, arg('repo', '../catsofkirisato')), SERVER = 'https://kirisato-game.tail8148d9.ts.net:8444/';
const MEMORY = path.join(ROOT, 'tools/.check-game.json'), STATUS = path.join(ROOT, 'data/sync.json');
const run = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
const game = (...a) => run(REPO, ...a), here = (...a) => run(ROOT, ...a).toString().trim();
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const done = (result, text) => { console.log(`${result}: ${text}`); process.exit(0); };
class Stop extends Error {}

const glyphs = readJson(path.join(ROOT, 'data/glyphs.json')), source = glyphs.source;
const DATA = ['data/release.json', ...Object.values(glyphs.data)];
const WEB = Object.keys(source.ruleFiles).filter(f => f.startsWith('web/'));

// path → blob, for the files that tell one build from another (and all of data/maps).
function files(commit) {
  const rows = game('ls-tree', '-r', commit, '--', ...DATA, ...WEB, 'data/maps').toString().trim().split('\n').filter(Boolean);
  return new Map(rows.map(r => { const [meta, f] = r.split('\t'); return [f, meta.split(' ')[2]]; }));
}
const lf = buf => Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');

// ---------- what the server runs ----------
async function serverCommit() {
  const get = (url, o = {}) => fetch(url, { signal: AbortSignal.timeout(300000), ...o });
  let stamp;
  try {
    const head = await get(SERVER + 'index.pck', { method: 'HEAD', signal: AbortSignal.timeout(20000) });
    if (!head.ok) throw new Error('HTTP ' + head.status);
    stamp = ['etag', 'last-modified', 'content-length'].map(h => head.headers.get(h)).join('|');
  } catch (e) { throw new Stop(`the test server didn't answer (${e.cause?.code || e.message})`); }
  const memory = readJson(MEMORY);
  if (memory && memory.stamp === stamp) return memory.commit;

  let pack; const web = new Map();
  try {
    const res = await get(SERVER + 'index.pck');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    pack = lf(Buffer.from(await res.arrayBuffer()));
    for (const f of WEB) { const r = await get(SERVER + f.slice(4)); if (r.ok) web.set(f, lf(Buffer.from(await r.arrayBuffer()))); }
  } catch (e) { throw new Stop(`the test server's files couldn't be read (${e.message})`); }
  const known = new Map();
  const same = (f, blob) => {
    const key = f + blob;
    if (!known.has(key)) {
      const body = lf(game('cat-file', 'blob', blob));
      known.set(key, f.startsWith('web/') ? !!web.get(f) && body.equals(web.get(f)) : pack.includes(body));
    }
    return known.get(key);
  };
  const fits = commit => { const t = files(commit); return t.has('data/release.json') && t.size > 10 && [...t].every(([f, blob]) => same(f, blob)); };
  // The first time, the commit copied here; after the server changes, the newest that fits.
  const list = game('log', '--remotes=origin', '--since=120 days ago', '--format=%H').toString().trim().split('\n');
  const tried = new Map();
  const commit = (memory ? list : [source.commit, ...list]).find(c => {
    const key = [...files(c).values()].join();
    if (!tried.has(key)) tried.set(key, fits(c));
    return tried.get(key);
  });
  if (!commit) throw new Stop('the test server runs a build that isn\'t on GitHub yet');
  fs.writeFileSync(MEMORY, JSON.stringify({ stamp, commit, checked: new Date().toISOString() }, null, 1) + '\n');
  return commit;
}

// ---------- which rules changed ----------
// A changed file, in the player's words. Shared files ('') only count when nothing else says more.
const AREAS = [[/taming|encounter/, 'taming'], [/cat_wild/, 'wild cats'], [/dev_console|web\/console/, 'the ~ console'], [/bonding/, 'bonding'], [/orders/, 'orders'], [/cat_jobs/, 'jobs'],
  [/cat_(needs|brain|spots|social|rules)/, 'the cats\' routine'], [/stations?\b|cat_station|station_visual|shrine|hearth/, 'stations and the shrine'], [/gathering|inventory|item_registry/, 'gathering and the bag'],
  [/journal|exploration|roster/, 'the journal'], [/action_log/, 'the Action Log'], [/dialogue/, 'what cats say'], [/clearing|projection|nature|scenery/, 'the world'], [/traveler/, 'the travelers'], [/new_world/, 'new worlds']];
function rulesBehind(commit) {
  const blob = f => { try { return game('rev-parse', '--verify', '-q', `${commit}:${f}`).toString().trim(); } catch (e) { return ''; } };
  const changed = Object.entries(source.ruleFiles).filter(([f, b]) => blob(f) !== b).map(([f]) => f);
  const missing = Object.values(glyphs.data).filter(f => !blob(f));
  if (!changed.length && !missing.length) return null;
  const added = game('diff', '--name-only', '--diff-filter=A', source.commit, commit, '--', 'scripts/server', 'web').toString().trim().split('\n').filter(f => /\.(gd|js)$/.test(f));
  // New scripts and removed ones say what's new; after them, the files that changed.
  const name = list => [...new Set(list.map(f => (AREAS.find(([re]) => re.test(f)) || [])[1]).filter(Boolean))];
  const areas = name([...added, ...changed.filter(f => !blob(f))]);
  const rest = name(changed).filter(a => !areas.includes(a));
  return { areas: areas.length ? areas : rest.length ? rest : ['the game\'s shared code'], also: areas.length ? rest : [], files: [...changed, ...missing] };
}

// What this game has that the server's build doesn't yet, or null.
function aheadOf(commit, changed) {
  let older = true;
  try { game('merge-base', '--is-ancestor', commit, source.commit); } catch (e) { older = false; }
  const at = new Set(game('ls-tree', '-r', '--name-only', commit).toString().split('\n'));
  const lacks = [...Object.keys(source.ruleFiles), ...Object.values(glyphs.data)].filter(f => !at.has(f));
  if (!(older && changed) && !Object.values(glyphs.data).some(f => !at.has(f))) return null;
  const areas = [...new Set(lacks.map(f => (AREAS.find(([re]) => re.test(f)) || [])[1]).filter(Boolean))];
  return { areas: areas.length ? areas : ['newer rules'], older };
}

// ---------- publishing ----------
function checkClean() {
  if (here('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') throw new Stop('this checkout isn\'t on main');
  if (here('status', '--porcelain')) throw new Stop('someone is working in this checkout (unsaved changes)');
  try { here('pull', '-q', '--ff-only'); } catch (e) { throw new Stop('this checkout couldn\'t be brought up to date with GitHub'); }
  if (here('rev-parse', 'HEAD') !== here('rev-parse', 'origin/main')) throw new Stop("this checkout has commits that aren't on GitHub yet");
}
function undo() { here('checkout', '-q', '--', 'data'); here('clean', '-fdq', '--', 'data'); }
function push(message) {
  here('add', '--', 'data');
  const staged = here('diff', '--cached', '--name-only').split('\n').filter(Boolean);
  if (!staged.length) return false;
  if (staged.some(f => !f.startsWith('data/'))) { here('reset', '-q'); throw new Stop('something outside data/ was about to be published'); }
  here('-c', 'user.name=Crim', '-c', 'user.email=CrimisonDust@users.noreply.github.com', 'commit', '-q', '-m', message, '-m', 'Automatic: tools/check-game.mjs', '-m', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>');
  try { here('push', '-q', 'origin', 'main'); }
  catch (e) { here('reset', '-q', 'HEAD~1'); undo(); throw new Stop('GitHub didn\'t take the push'); }
  return true;
}
function writeStatus(state, commit, behind, ahead) {
  const release = JSON.parse(game('show', `${commit}:data/release.json`).toString());
  const next = { state, server: { version: release.version, milestone: release.milestone, protocol: release.protocol, commit }, behind: behind ? behind.areas : [], ...(ahead ? { ahead: ahead.areas } : {}) };
  const old = readJson(STATUS);
  if (old && JSON.stringify({ ...old, since: undefined }) === JSON.stringify(next)) return false;
  fs.writeFileSync(STATUS, JSON.stringify({ ...next, since: new Date().toLocaleDateString('sv') }, null, 1) + '\n');
  return true;
}

// ---------- the check ----------
try {
  try { game('fetch', '-q', 'origin'); } catch (e) { throw new Stop('the game\'s GitHub didn\'t answer'); }
  const commit = flag('pretend') ? game('rev-parse', '--verify', arg('pretend') + '^{commit}').toString().trim() : await serverCommit();
  const release = JSON.parse(game('show', `${commit}:data/release.json`).toString()), runs = `${release.version} ${release.milestone}, ${commit.slice(0, 7)}`;
  const behind = commit === source.commit ? null : rulesBehind(commit), write = flag('publish') || flag('dry');
  if (flag('publish') && flag('pretend')) throw new Stop('--pretend never publishes; use --dry');
  if (flag('publish')) checkClean();

  // Only what sync-maps.mjs reads counts as a change.
  const changed = commit === source.commit ? [] : game('diff', '--name-only', source.commit, commit, '--', ...DATA, 'data/maps', 'data/portrait_rigs.json', 'assets/maps', 'assets/environment', 'data/art', 'web/title-art', 'web/portraits', 'data/environment_art.json', 'data/boundary_art.json', 'data/regions').toString().trim().split('\n').filter(Boolean);
  const ahead = commit === source.commit ? null : aheadOf(commit, !!behind || !!changed.length);
  if (ahead) {
    const news = write && writeStatus('ahead', commit, null, ahead);
    if (news && flag('publish')) push(`Ahead of the test server: ${ahead.areas.join(', ')}`);
    done('AHEAD', `the test server runs ${runs}, ${ahead.older ? 'an older build than' : 'without everything in'} the one here (${source.commit.slice(0, 7)}). This game already has: ${ahead.areas.join(', ')}` +
      (ahead.older ? '' : `. That build also has changes of its own: ${game('log', '--no-merges', '--format=%s', `${source.commit}..${commit}`).toString().trim().split('\n').slice(0, 8).join('; ')}`) + (news ? '. The game now says so' : ''));
  }
  if (behind) {
    const text = `the test server runs ${runs}. Behind: ${behind.areas.join(', ')}${behind.also.length ? ` (also touched: ${behind.also.join(', ')})` : ''}. Files: ${behind.files.join(', ')}`;
    const news = write && writeStatus('behind', commit, behind);
    if (news && flag('publish')) push(`Rules behind the test server: ${behind.areas.join(', ')}`);
    done('RULES BEHIND', text + (news ? '. The game now says so' : ''));
  }
  if (!changed.length) {
    const news = write && writeStatus('match', commit, null);
    if (news && flag('publish')) push('Matches the test server again');
    done('MATCHES', `the test server runs ${runs}, the same game as here`);
  }
  if (!write) done('UPDATE READY', `the test server runs ${runs}. Changed: ${changed.join(', ')}`);
  let played;
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools/sync-maps.mjs'), '--repo', REPO, '--commit', commit], { stdio: ['ignore', 'ignore', 'pipe'] });
    writeStatus('match', commit, null);
    played = await (await import('./smoke.mjs')).smoke();
  } catch (e) {
    undo();
    // The game stays as it was, and says it's behind. The next run tries again.
    if (writeStatus('behind', commit, { areas: ['the newest numbers'] }) && flag('publish')) push('An update from the test server needs a look');
    done('NEEDS A LOOK', `the update from ${runs} didn't work, so it was put back (${e.message.split('\n')[0]}). Changed there: ${changed.join(', ')}`);
  }
  if (flag('publish')) push(`Update from the test server: ${runs}`);
  done('UPDATED', `now ${runs} (${played}). Changed: ${changed.join(', ')}`);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  done('NOT CHECKED', e.message + '. Nothing changed');
}
