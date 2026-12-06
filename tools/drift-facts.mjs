// Drift facts for Ema: how far this ASCII game is behind a branch of the real game.
// Read-only on both repos (the game repo gets a `git fetch`, nothing else).
//
//   node tools/drift-facts.mjs [--repo ../catsofkirisato] [--branch feature-taming-map-ea]
//                              [--out ~/ema-bot/pipeline/drift-facts.md]
//
// Without --out it prints to the console. The nightly task runs it after check-game.mjs.
// It compares the commit this page was last synced from (data/glyphs.json source.commit)
// with the branch tip:
//   - rule files ported by hand (source.ruleFiles) that differ on the branch
//   - data files copied as they are (glyphs.data) that differ on the branch
//   - every other game file changed between the two, grouped by folder (systems
//     the page doesn't cover at all yet)
// It doesn't judge ASCII-only features; Ema reads those from CHANGELOG.md and plan/.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), arg = (n, d) => (argv.includes('--' + n) ? argv[argv.indexOf('--' + n) + 1] : d);
const REPO = path.resolve(ROOT, arg('repo', '../catsofkirisato'));
const BRANCH = arg('branch', 'feature-taming-map-ea'), OUT = arg('out', null);
const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const blob = (commit, f) => { try { return git('rev-parse', `${commit}:${f}`).trim(); } catch { return null; } };
const readJson = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

const glyphs = readJson('data/glyphs.json'), src = glyphs.source;
let sync = null; try { sync = readJson('data/sync.json'); } catch {}
try { git('fetch', '-q', 'origin', BRANCH); } catch { /* offline: use what's there */ }
const tip = (() => { try { return git('rev-parse', `origin/${BRANCH}`).trim(); } catch { return null; } })();

const lines = [];
const say = s => lines.push(s);
const now = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
say('# Drift facts');
say('');
say(`Written by the nightly task (tools/drift-facts.mjs in kirisato-ascii). Don't edit by hand. ${now}.`);
say('');
if (!tip) {
  say(`Branch \`${BRANCH}\` wasn't found in the game repo, so nothing was compared.`);
} else {
  const text = f => { try { return git('show', `${tip}:${f}`).replace(/^\uFEFF/, ''); } catch { return ''; } };
  const version = (text('project.godot').match(/config\/version="([^"]+)"/) || [])[1] || '?';
  const protocol = (text('scripts/network/session.gd').match(/const PROTOCOL(?:_VERSION)?\s*:?=\s*(\d+)/) || [])[1] || '?';
  say('## Baselines');
  say('');
  say(`- **ASCII page synced from:** ${src.version}, protocol ${src.protocol}, \`${src.ref}\` @ ${src.commit.slice(0, 10)}`);
  say(`- **Compared with:** \`${BRANCH}\` @ ${tip.slice(0, 10)}, version ${version}, protocol ${protocol}`);
  if (sync) say(`- **:8444 check:** ${sync.state}${sync.behind?.length ? ` (behind: ${sync.behind.join(', ')})` : ''}, server ${sync.server?.version} ${sync.server?.milestone || ''} protocol ${sync.server?.protocol}`);
  say('');

  const rules = Object.entries(src.ruleFiles).filter(([f, b]) => blob(tip, f) !== b).map(([f]) => [f, blob(tip, f) ? 'changed' : 'gone']);
  const data = Object.values(glyphs.data).filter(f => blob(src.commit, f) !== blob(tip, f)).map(f => [f, blob(tip, f) ? 'changed' : 'gone']);
  say(`## Rules ported by hand that differ on the branch (${rules.length})`);
  say('');
  say(rules.length ? rules.map(([f, s]) => `- \`${f}\` (${s})`).join('\n') : '- None.');
  say('');
  say(`## Game data that differs on the branch (${data.length})`);
  say('');
  say(data.length ? data.map(([f, s]) => `- \`${f}\` (${s})`).join('\n') : '- None.');
  say('');

  const covered = new Set([...Object.keys(src.ruleFiles), ...Object.values(glyphs.data)]);
  const rows = git('diff', '--name-status', '--no-renames', src.commit, tip, '--', 'scripts', 'data', 'web', 'scenes')
    .trim().split('\n').filter(Boolean).map(r => r.split('\t')).filter(([, f]) => !covered.has(f) && !f.startsWith('data/maps/'));
  const groups = new Map();
  for (const [st, f] of rows) {
    const dir = path.posix.dirname(f), g = groups.get(dir) || { A: 0, M: 0, D: 0 };
    g[st[0]] = (g[st[0]] || 0) + 1; groups.set(dir, g);
  }
  say(`## Other game files changed since the sync, not covered by the page (${rows.length})`);
  say('');
  say('Added / changed / deleted, by folder. New folders or many added files usually mean a new system.');
  say('');
  say(groups.size ? [...groups].sort().map(([d, g]) => `- \`${d}/\`: +${g.A || 0} ~${g.M || 0} -${g.D || 0}`).join('\n') : '- None.');
  say('');
  const log = git('log', '--no-merges', '--format=- %ad %s', '--date=short', '-n', '25', `${src.commit}..${tip}`).trim();
  say('## Branch commits since the sync (newest 25)');
  say('');
  say(log || '- None.');
  say('');
}
const out = lines.join('\n');
if (OUT) { fs.writeFileSync(OUT, out); console.log(`drift-facts: wrote ${OUT}`); } else console.log(out);
