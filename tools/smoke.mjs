// Opens the game in a hidden Edge or Chrome and plays a moment of it, to check
// that it still works: it loads, a new world starts, the cats move on, the cat
// card, journal and log open, and every piece can be built, all without an error.
//
//   node tools/smoke.mjs
//
// The browser gets its own empty profile, deleted afterwards, so no real worlds
// are touched. Needs only Node and an installed browser (or KA_BROWSER=<path>).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const BROWSERS = [process.env.KA_BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'];
const wait = ms => new Promise(r => setTimeout(r, ms));

// What runs in the page. Throws, or gives back a short summary.
const PLAY = `(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms)), $ = s => document.querySelector(s);
  const until = async (what, fn) => { for (let i = 0; i < 150; i++) { if (fn()) return; await wait(200); } throw new Error('timed out: ' + what); };
  await until('loading', () => window.KA && KA.debug && !$('#btnNew').disabled);
  $('#btnNew').click(); await wait(300);
  $('#wName').value = 'Smoke test, from scratch';
  $('#btnStart').click();
  await until('a world from scratch', () => $('#title').hidden && KA.cats.state.wild.length > 0);
  const bag = Object.values(KA.gather.state.bag).concat(Object.values(KA.gather.state.shared));
  if (KA.cats.list.length || bag.some(n => n) || KA.stations.shrineLevel() || KA.cats.state.wild.map(c => c.name).join() !== 'Mugi' || !$('#btnBuild').hidden) throw new Error('a world from scratch does not start like the test server');
  // The ~ console: rations and repairs, as in the taming build.
  const key = (el, k, code) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true }));
  const say = text => { $('#conInput').value = text; $('#conForm').requestSubmit(); return $('#conLines').lastElementChild.textContent; };
  key(document.body, '~', 'Backquote');
  if ($('#console').hidden) throw new Error('~ does not open the console');
  if (say('/RATIONS 5') !== 'Added 5 Rations to your bag.' || KA.gather.state.bag.rations !== 5) throw new Error('the console does not add rations');
  if (!['rations 0', 'rations 1000', 'rations x', 'rations -1'].every(t => say(t) === 'Choose an amount from 1 to 999.') || KA.gather.state.bag.rations !== 5) throw new Error('the console takes a bad amount');
  if (say('repair wood_pile') !== 'Wood pile repaired.' || KA.stations.level('wood_pile') !== 1 || say('repair woodpile') !== 'Wood pile is already repaired.') throw new Error('the console does not repair a station');
  if (!say('repair').startsWith('Choose a station') || !say('toString').startsWith('Unknown command')) throw new Error('the console takes an unknown line');
  key($('#conInput'), 'Escape', 'Escape');
  if (!$('#console').hidden || !$('#menu').hidden) throw new Error('Escape does not just close the console');
  // Taming, as in the 0.17 taming build: fail, success and double, food, the hour's wait, the traits shown.
  const T = KA.taming, C = KA.cats, CS = C.state, you = KA.debug.state.player, bags = KA.gather.state.bag, HOUR = T.seconds(60);
  const sure = (ok, what) => { if (!ok) throw new Error('taming: ' + what); };
  sure(C.rollCast(KA.debug.state.world).every(c => Object.values(T.reactions({ traits: [c.traits.work, c.traits.sociability, c.traits.bravery], aptitude: c.job }) || {}).sort().join() === 'double,fail,success'), 'a cat without one fail, one success and one double');
  const mugi = C.get('mugi'), likes = T.reactions(mugi), cmd = r => T.commandFor(Object.keys(likes).find(o => likes[o] === r));
  const by = cat => { you.x = cat.x + 30; you.y = cat.y; you.vx = you.vy = 0; }, at = () => [you.x, you.y];
  by(mugi);
  bags.rations = 5;
  KA.debug.openCard('mugi'); await wait(200);
  sure($('#ccBody').textContent.includes('Taming ○○○') && $('#ccActs').querySelectorAll('button').length === 3, 'the card of a wild cat');
  $('#ccActs [data-act="' + cmd('fail') + '"]').click();
  sure($('#catCard').hidden && mugi.taming_points === 0 && bags.rations === 5 && KA.wild.modeOf('mugi') === 'leaving', 'a try the cat dislikes');
  const from = [mugi.x, mugi.y];
  await until('a cat walking off', () => Math.hypot(mugi.x - from[0], mugi.y - from[1]) > 60);
  by(mugi);
  sure(C.command('mugi', cmd('double'), '', at(), bags).startsWith('Give it a little time.') && mugi.taming_points === 0, 'the wait between tries');
  CS.worldSeconds += HOUR; by(mugi);
  sure(!C.command('mugi', cmd('double'), '', at(), bags) && mugi.taming_points === 2 && mugi.taming_revealed.join() === 'bravery,sociability', 'a try that counts double');
  sure(bags.rations === (cmd('double') === 'offer' ? 4 : 5), 'food spent');
  KA.debug.openCard('mugi'); await wait(100);
  sure($('#ccBody').textContent.includes('Taming ●●○') && $('#ccBody').querySelectorAll('.chips i').length === 3, 'the points on the card');
  $('#ccClose').click();
  KA.debug.autosave();
  const kept = KA.save.read(KA.debug.state.world.id);
  sure(kept.cats.wild[0].taming_points === 2 && C.validCat(kept.cats.wild[0]), 'the points in a save');
  CS.worldSeconds += HOUR; by(mugi);
  sure(!C.command('mugi', cmd('success'), '', at(), bags) && mugi.rescued && mugi.job === mugi.aptitude && C.list.length === 1, 'the third point');
  await wait(100);
  sure(['taming_attempt', 'taming_revealed', 'taming_cooldown_refused', 'cat_tamed'].every(t => KA.log.state.rows.some(r => r.type === t)), 'the Action Log');
  // Out in the world: Q after standing still, F, and crouching.
  for (const s of Object.values(KA.stations.state.shrines)) s.level = 1;
  C.syncWild();
  const next = C.wild[0];
  sure(!!next && next.name === 'Sora', 'the next wild cat');
  by(next); KA.debug.keys.add('right'); KA.debug.step(1 / 60); KA.debug.keys.delete('right'); by(next);
  sure(!C.worldTame('observe', at(), bags, KA.debug.still()).ok && next.taming_cooldown_until === 0, 'observing without standing still');
  KA.debug.keys.add('crouch'); KA.debug.step(1 / 60); sure(CS.crouched, 'crouching');
  key(document.body, 'f', 'KeyF');
  sure(next.taming_cooldown_until > 0, 'F by a wild cat');
  KA.debug.keys.delete('crouch');
  // A save from before this taming: tamed cats stay, a wild one starts over.
  const eight = JSON.parse(JSON.stringify(KA.save.read(KA.debug.state.world.id)));
  eight.version = 8;
  const strip = (c, phase) => { const o = { ...c, phase, phase_time: 1, observed: true, food_offered: true, activity: c.rescued ? c.activity : 'ENCOUNTER' }; for (const k of Object.keys(o)) if (k.startsWith('taming_')) delete o[k]; return o; };
  eight.cats.cats = [strip(C.save().cats[0], 'RESCUED')]; eight.cats.wild = [strip({ ...C.save().wild[0], traits: ['lazy', 'sociable', 'brave'], aptitude: 'miner' }, 'READY')]; eight.world.tamed = 1;
  const nine = KA.save.check(eight);
  sure(nine.ok && nine.save.version === 9 && C.validCat(nine.save.cats.cats[0]) && C.validCat(nine.save.cats.wild[0]) && nine.save.cats.wild[0].taming_points === 0 && nine.save.cats.wild[0].aptitude === 'courier', 'a save from before');
  KA.debug.autosave(); KA.debug.showTitle(); await wait(300);
  $('#btnNew').click(); await wait(300);
  $('[name="wKind"][value="test"]').click();
  $('#wName').value = 'Smoke test';
  $('#btnStart').click();
  await until('a new world', () => $('#title').hidden && KA.cats.list.length > 0);
  const t0 = KA.cats.state.worldSeconds;
  await until('the clock', () => KA.cats.state.worldSeconds > t0 + 2);
  const bad = KA.cats.all().filter(c => !Number.isFinite(c.x) || !Number.isFinite(c.y));
  if (bad.length) throw new Error('cats without a place: ' + bad.map(c => c.id));
  for (const cat of KA.cats.all().slice(0, 3)) {
    KA.debug.openCard(cat.id); await wait(300);
    if ($('#catCard').hidden || !$('#ccActs button')) throw new Error('the card of ' + cat.id + ' is empty');
  }
  $('#ccClose').click();
  $('#btnJournal').click(); await wait(500);
  if ($('#journal').hidden || !$('#journal').textContent.trim()) throw new Error('the journal is empty');
  $('#btnJournal').click(); await wait(200);
  if (!$('#btnLog').hidden) { $('#btnLog').click(); await wait(300); if ($('#actionLog').hidden) throw new Error('the log did not open'); }
  const B = KA.build, me = KA.debug.state.player, stock = () => JSON.stringify(['wood', 'stone', 'herbs'].map(B.have));
  if (!B.unlocked() || B.rooted('fireplace') || B.rooted('shrine')) throw new Error('build mode is not open from the start');
  for (const item of ['wood', 'stone', 'herbs']) KA.gather.state.bag[item] += 60;
  const before = stock();
  $('#btnBuild').click(); await wait(300);
  if ($('#buildBar').hidden) throw new Error('the build bar did not open');
  for (const type of B.ORDER) {
    const [gx, gy] = B.tileFor(type, me.x, me.y);
    let done = false;
    for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) done = done || !B.place(type, gx + i, gy + j, 0, null);
    if (!done) throw new Error('no room to build a ' + type);
  }
  await wait(300);
  if (!B.check(B.save())) throw new Error('what was built does not save');
  KA.debug.autosave();
  for (const p of [...B.state.pieces]) B.takeBack(p.id);
  if (B.state.pieces.length || stock() !== before) throw new Error('taking pieces back did not return what they cost');
  const TH = KA.things, shrub = 'decor-shrub';
  if (B.resize(shrub, -1, null)) throw new Error('a shrub would not shrink');
  TH.hold(shrub);
  if (B.setThing(shrub, 20, 10, null)) throw new Error('a shrub would not move');
  B.remove(shrub);
  const plan = JSON.parse(JSON.stringify(B.layout()));
  if (plan.moved.length !== 1 || !plan.for_the_map.moved[0].removed) throw new Error('the layout file missed a change');
  if (B.bringBack(null) || B.thingHome(shrub, null) || TH.save().length) throw new Error('a shrub would not go back');
  if (B.openLayout(plan, null).stuck || JSON.stringify(TH.save()) !== JSON.stringify(plan.moved)) throw new Error('the layout did not open as it was saved');
  B.thingHome(shrub, null);
  $('#bbClose').click();
  KA.debug.autosave();
  const now = JSON.parse(JSON.stringify(KA.save.read(KA.save.worlds(KA.debug.state.profile)[0].id) || {})), six = now.save || now;
  if (six.build) {
    six.version = 6; delete six.build.moved; delete six.build.painting;
    const old = KA.save.check(six);
    const was = TH.smallLantern([{ id: 'lantern-a', dc: 40, dr: 33, size: 35 }, { id: 'cedar-a', dc: 1, dr: 1 }]);
    if (JSON.stringify(was) !== '[{"id":"lantern-a","dc":4,"dr":2},{"id":"cedar-a","dc":1,"dr":1}]') throw new Error('an older lantern is not kept in place');
    if (!old.ok || old.save.build.moved.length) throw new Error('an older save does not open: ' + old.why);
  } else throw new Error('no save to check');
  return KA.cats.list.length + ' cats, ' + KA.world.sites.length + ' pick-ups, ' + $('#tVer').textContent;
})()`;

export async function smoke() {
  const exe = BROWSERS.find(p => p && fs.existsSync(p));
  if (!exe) throw new Error('no Edge or Chrome to test with');
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, rel.endsWith('/') ? rel + 'index.html' : rel);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kirisato-smoke-'));
  // Edge's saved note that Windows has a password. Without it, each new profile counts as one wrong password.
  try { fs.copyFileSync(path.join(os.homedir(), 'kirisato-play/guard/edge-seed.json'), path.join(profile, 'Local State')); } catch {}
  const child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await wait(200);
    await wait(200);
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no connection to the browser')); });
    const errors = [], calls = new Map();
    let id = 0;
    ws.onmessage = m => {
      const d = JSON.parse(m.data);
      if (d.id && calls.has(d.id)) { calls.get(d.id)(d); calls.delete(d.id); }
      if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
      if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.description || a.value).join(' '));
      if (d.method === 'Network.responseReceived' && d.params.response.status >= 400 && !/favicon/.test(d.params.response.url)) errors.push(`${d.params.response.status} ${d.params.response.url}`);
    };
    const call = (method, params = {}) => new Promise(ok => { calls.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
    await call('Runtime.enable'); await call('Network.enable'); await call('Page.enable');
    await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    await wait(1500);
    const run = await Promise.race([call('Runtime.evaluate', { expression: PLAY, awaitPromise: true, returnByValue: true }), wait(120000).then(() => ({ late: true }))]);
    if (run.late) throw new Error('the game did not answer');
    if (run.error || run.result.exceptionDetails) throw new Error(run.error ? run.error.message : run.result.exceptionDetails.exception?.description?.split('\n')[0] || 'failed');
    if (errors.length) throw new Error('errors in the page: ' + errors.slice(0, 3).join(' | '));
    return run.result.result.value;
  } finally {
    try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ id: 1e6, method: 'Browser.close' })); } catch (e) { /* closing anyway */ }
    server.close(); server.closeAllConnections();
    await Promise.race([new Promise(r => child.once('exit', r)), wait(3000)]);
    if (child.exitCode === null) child.kill();
    await wait(500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* the system clears its temp folder */ }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  smoke().then(s => { console.log('Works: ' + s); process.exit(0); }, e => { console.error('Broken: ' + e.message); process.exit(1); });
}
