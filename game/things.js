// Moving what's already on the map (ASCII only, part of build mode): the
// stations, Odori's shrine, trees, gates, lanterns, rocks, pick-ups and, with
// the lasso, any other bit of the painting.
//   - Sprites standing on the painting (cedars, the maple, pick-ups…) come on
//     their own from the sync (data/glyphs/shrine_hollow-things.bin), with the
//     painting behind them.
//   - Painted things are cut out along an outline. The outline shrinks in to the
//     thing itself, and the gap is woven from the ground round it.
//   - What the game ties to a thing goes with it: where you stand, what blocks
//     the way, where cats work.
// Nothing here changes the synced map files. With nothing moved, the map is
// the test server's, cell for cell. If Yasu changes the painting, the outlines
// no longer fit, so painted things go home until they're drawn again here.
window.KA = window.KA || {};

KA.things = (() => {
  const W = KA.world, MAP = 'shrine_hollow', MAX = 200;
  // The painting these outlines were drawn on (its git blob). Outlines and feet are in its pixels.
  const PAINTING = 'db71bccc24f67d17efaeb518d815377dbc6cad1ee980e36668186de220adb252';
  const p = s => s.split(' ').map(q => q.split(',').map(Number));
  const PAINTED = [
    // The stations: you walk through them, as in the game, so nobody fades behind them.
    { id: 'fireplace', name: 'Fireplace', station: 'fireplace', foot: [835, 595], flat: true, poly: p('736,505 800,460 935,486 924,506 922,582 906,592 906,606 850,612 800,608 790,600 752,590 754,574 760,570 758,522') },
    { id: 'wood_pile', name: 'Wood pile', station: 'wood_pile', foot: [500, 530], flat: true, poly: p('434,486 452,478 536,458 556,470 572,498 566,526 540,532 522,562 462,560 468,544 434,522') },
    { id: 'mining_pile', name: 'Mining pile', station: 'mining_pile', foot: [1210, 500], flat: true, poly: p('1098,488 1130,456 1150,426 1200,424 1250,414 1282,440 1330,492 1290,516 1216,534 1136,516') },
    { id: 'supply_cache', name: 'Supply cache', station: 'supply_cache', foot: [920, 440], flat: true, poly: p('834,366 940,316 1022,346 1008,362 1004,396 1018,404 1016,428 990,436 900,450 852,446 848,388') },
    { id: 'map_stand', name: 'Map stand', station: 'map_stand', foot: [1030, 595], flat: true, poly: p('972,508 1094,496 1098,514 1088,522 1092,604 1070,606 1062,586 1010,588 1006,612 982,612 984,526') },
    { id: 'shrine', name: "Odori's shrine", shrine: true, foot: [410, 232], behind: { y: 186, from: [360, 628] }, props: ['shrine'], walls: ['building_shrine'], poly: p('310,136 350,118 366,92 432,72 470,122 506,144 496,160 494,226 440,240 396,240 334,222 340,156') },
    { id: 'stump', name: 'Chopping stump', foot: [592, 562], props: ['chopping-stump'], poly: p('558,552 566,512 590,512 624,490 640,498 614,526 624,556 594,568') },
    { id: 'shrine-lantern-left', name: 'Shrine lantern', foot: [385, 280], poly: p('360,224 384,204 410,226 400,250 406,280 366,284 370,250') },
    { id: 'shrine-lantern-right', name: 'Shrine lantern', foot: [531, 246], poly: p('506,198 530,178 556,200 546,222 552,246 510,250 516,222') },
    // Gates.
    { id: 'torii-red', name: 'Red torii', foot: [676, 466], props: ['torii-2'], poly: p('600,354 744,320 748,340 726,354 728,446 700,452 702,398 654,408 658,468 628,472 632,376 606,370') },
    { id: 'torii-east', name: 'Old torii', foot: [1575, 486], poly: p('1510,378 1624,354 1630,372 1616,386 1622,466 1594,470 1594,404 1558,412 1560,488 1530,490 1534,398 1514,394') },
    { id: 'torii-path', name: 'Old torii', foot: [1228, 696], props: ['torii-1', 'torii-1-left', 'torii-1-right'], poly: p('1152,590 1292,554 1298,574 1284,588 1280,682 1250,686 1252,620 1204,632 1208,698 1178,702 1182,614 1156,608') },
    { id: 'torii-south', name: 'Old torii', foot: [548, 898], poly: p('464,778 626,774 630,792 608,802 616,892 580,898 578,832 514,832 516,900 486,902 490,806 466,798') },
    { id: 'torii-lake', name: 'Sunken torii', foot: [98, 556], poly: p('36,496 156,448 162,468 152,480 158,526 136,530 136,500 82,516 86,558 64,562 64,520 38,516') },
    // Stone.
    { id: 'waystone', name: 'Waystone', foot: [1478, 858], poly: p('1456,776 1480,764 1502,778 1516,852 1484,864 1438,856 1446,832 1454,826') },
    { id: 'terrace-rock', name: 'Mossy rock', foot: [785, 184], poly: p('738,178 770,144 802,142 832,178 786,190') },
    { id: 'yard-rock', name: 'Mossy rock', foot: [752, 718], poly: p('714,704 742,678 774,680 788,708 752,724') },
    { id: 'lake-lantern-north', name: 'Lake lantern', foot: [100, 178], poly: p('72,122 100,96 128,122 118,146 122,178 80,180 84,146') },
    { id: 'lake-lantern-middle', name: 'Lake lantern', foot: [66, 412], poly: p('36,354 66,328 94,354 84,378 88,414 44,416 48,378') },
    { id: 'lake-lantern-south', name: 'Lake lantern', foot: [156, 658], poly: p('128,630 156,604 184,630 176,656 138,658') },
    { id: 'lake-pillar', name: 'Stone pillar', foot: [254, 788], poly: p('230,736 254,726 278,738 276,788 234,790') },
    // Trees.
    { id: 'terrace-pine', name: 'Big pine', foot: [654, 172], poly: p('554,102 580,78 576,40 610,14 694,6 728,32 784,60 806,102 770,116 722,108 690,124 700,150 712,164 692,176 620,176 644,148 640,122 572,124') },
    { id: 'shore-pine', name: 'Shore pine', foot: [306, 532], poly: p('182,480 206,448 246,414 250,398 304,384 342,394 388,422 402,458 396,474 344,480 332,502 338,530 280,536 300,498 290,486 214,492') },
    { id: 'maple-shore', name: 'Red maple', foot: [394, 906], poly: p('292,838 328,812 330,784 372,764 424,776 448,806 482,832 464,854 412,870 416,908 372,910 380,874 322,852') },
    { id: 'maple-east', name: 'Red maple', foot: [1468, 758], poly: p('1384,642 1404,598 1446,570 1500,582 1536,612 1564,654 1546,684 1494,692 1484,722 1486,760 1450,762 1464,722 1452,692 1398,682') },
    { id: 'maple-far', name: 'Red maple', foot: [1622, 644], poly: p('1508,548 1532,512 1570,476 1620,466 1671,478 1671,586 1646,596 1640,612 1644,646 1604,648 1612,604 1590,582 1522,572') },
    { id: 'maple-yard', name: 'Red maple', foot: [812, 832], poly: p('738,764 752,722 802,706 852,724 878,752 872,788 830,800 826,834 796,836 800,802 748,796') },
    { id: 'maple-orange', name: 'Orange maple', foot: [1136, 856], poly: p('1062,796 1086,764 1130,748 1176,764 1206,802 1190,822 1148,828 1150,858 1122,860 1126,828 1074,818') },
    { id: 'maple-north', name: 'Orange maple', foot: [1340, 388], poly: p('1268,322 1296,290 1336,262 1380,288 1408,320 1392,342 1352,350 1354,388 1324,390 1328,350 1280,340') },
    { id: 'cedar-yard', name: 'Cedar', foot: [904, 826], poly: p('904,656 924,700 936,738 946,776 922,800 914,828 894,828 886,800 862,778 874,738 884,700') },
    { id: 'cedar-south', name: 'Cedar', foot: [744, 914], poly: p('742,764 762,808 786,850 796,894 756,904 750,918 734,918 730,904 692,892 702,850 722,808') },
    { id: 'pine-south', name: 'Low pine', foot: [962, 880], poly: p('870,842 900,810 924,786 988,782 1022,802 1070,826 1060,848 1000,856 984,882 944,884 940,856 884,856') },
    { id: 'bamboo', name: 'Bamboo', foot: [446, 806], poly: p('362,686 386,656 398,628 452,644 496,636 534,678 524,704 506,720 500,798 448,810 404,790 408,720 372,716') },
  ];
  const SPRITES = {
    'cedar-a': 'Tall cedar', 'cedar-b': 'Tall cedar', 'cedar-c': 'Tall cedar', 'birch-a': 'Big maple', 'lantern-a': 'Stone lantern', 'decor-shrub': 'Shrub',
    wood: 'Wood pick-up', stone: 'Stone pick-up', herbs: 'Herb pick-up',
  };

  // moved, in the order they were lifted: { id, dc, dr } in map cells, plus size
  // (percent) and gone (taken away) when set, and poly and flat for a lasso's cut. version goes up with every change to the map.
  const S = { moved: [], held: '', version: 0 };
  let row = null, orig = null, bare = null, things = [], byId = new Map(), home = null, painted = false;

  const PLANES = ['R', 'G', 'B', 'chr', 'kind'];
  const copy = a => Object.fromEntries(PLANES.map(k => [k, a[k].slice()]));
  const cell = () => W.glyphs.cell;
  // How far a step of cells is on the ground.
  const step = (dc, dr) => { const [gw, gh] = cell(), sx = dc * gw, sy = dr * gh; return [sy + sx / 2, sy - sx / 2]; };
  const spot = id => S.moved.find(m => m.id === id) || null;
  const get = id => byId.get(id) || null;

  async function load() {
    const meta = W.glyphs.maps[MAP].things;
    row = W.maps[MAP];
    if (!meta) return;
    const bytes = await W.getCells(`data/glyphs/${MAP}-things.bin`), c = row.cells;
    orig = { ...Object.fromEntries(PLANES.map(k => [k, c[k]])), stamp: c.stamp, stamps: c.stamps, motion: c.motion };
    bare = copy(orig);
    painted = meta.painting === PAINTING;
    things = []; byId = new Map();
    const seen = {};
    let at = 0;
    meta.boxes.forEach(([c0, r0, w, h], k) => {
      const n = w * h, plane = q => bytes.subarray(at + q * n, at + (q + 1) * n), st = orig.stamps[k];
      for (let j = 0; j < n; j++) {
        const i = (r0 + ((j / w) | 0)) * c.cols + c0 + j % w;
        PLANES.forEach((key, q) => { bare[key][i] = bytes[at + q * n + j]; });
      }
      const site = row.sites.find(s => s.id === st.id), num = (seen[st.id] = (seen[st.id] || 0) + 1);
      const name = SPRITES[site ? site.kind : st.id];
      const t = { id: st.id + (num > 1 ? '-' + num : ''), name: name || '', sort: 'sprite', site: site ? site.id : '', props: W.props.some(q => q.id === st.id) ? [st.id] : [], walls: [], baseY: st.baseY, box: [c0, r0, w, h], mask: plane(10) };
      PLANES.forEach((key, q) => { t[key] = plane(5 + q); });
      things.push(t);
      at += n * 11;
    });
    for (const t of painted ? PAINTED : []) {
      things.push({ props: [], walls: [], ...t, sort: 'painted', baseY: t.foot[1] * row.scale + row.origin[1], poly: t.poly.map(([x, y]) => [x * row.scale / cell()[0], y * row.scale / cell()[1]]) });
    }
    things.push({ id: 'trail-cache', name: 'Trail cache', sort: 'cache', props: [], walls: [] });
    for (const t of things) byId.set(t.id, t);
  }
  // Where the game puts what goes with each thing, noted before anything moves.
  function homes() {
    if (home) return home;
    const D = KA.cats.data.cats;
    home = { props: {}, walls: {}, stations: {}, sites: {}, cache: W.resolve(D.cache_point), cacheRaw: D.cache_point };
    for (const q of W.props) if (q.mapId === MAP) home.props[q.id] = { point: q.point.slice(), radius: q.radius };
    for (const q of row.blocked) if (q.id) home.walls[q.id] = q.map(v => v.slice());
    for (const s of W.stations) if (s.mapId === MAP) home.stations[s.type] = s.point.slice();
    for (const s of row.sites) home.sites[s.id] = s.point.slice();
    return home;
  }

  // ---------- cutting out ----------
  const inPoly = (x, y, poly) => W.inPoly(x, y, poly);
  // Fills a hole from what's round it: colours flow in smoothly from the edges,
  // and each cell takes its character and grain from a nearby cell like it.
  function weave(mask, [c0, r0, w, h], taken) {
    const { cols, rows } = row.cells, P = 12, W2 = w + P * 2, H2 = h + P * 2, n = W2 * H2;
    const col = new Float32Array(n * 3), state = new Uint8Array(n), donors = []; // 1 known, 2 hole
    for (let r = 0; r < H2; r++) for (let c = 0; c < W2; c++) {
      const k = r * W2 + c, mc = c0 - P + c, mr = r0 - P + r, i = mr * cols + mc;
      if (c >= P && r >= P && c < P + w && r < P + h && mask[(r - P) * w + c - P]) { state[k] = 2; continue; }
      if (mc < 0 || mr < 0 || mc >= cols || mr >= rows || !bare.kind[i] || (taken && taken[i])) continue;
      state[k] = 1;
      col[k * 3] = bare.R[i]; col[k * 3 + 1] = bare.G[i]; col[k * 3 + 2] = bare.B[i];
      donors.push(i);
    }
    // In from the edges, ring by ring.
    const ready = state.map(v => (v === 1 ? 1 : 0)), hole = [];
    for (let k = 0; k < n; k++) if (state[k] === 2) hole.push(k);
    for (let left = hole, guard = 0; left.length && guard < 400; guard++) {
      const now = [];
      left = left.filter(k => {
        let m = 0, R = 0, G = 0, B = 0;
        for (const j of [k - 1, k + 1, k - W2, k + W2]) if (ready[j]) { R += col[j * 3]; G += col[j * 3 + 1]; B += col[j * 3 + 2]; m++; }
        if (!m) return true;
        col[k * 3] = R / m; col[k * 3 + 1] = G / m; col[k * 3 + 2] = B / m; now.push(k);
        return false;
      });
      if (!now.length) break;
      for (const k of now) ready[k] = 1;
    }
    for (let pass = 0; pass < 60; pass++) for (const k of hole) for (let q = 0; q < 3; q++) {
      let sum = 0, m = 0;
      for (const j of [k - 1, k + 1, k - W2, k + W2]) if (ready[j]) { sum += col[j * 3 + q]; m++; }
      if (m) col[k * 3 + q] = sum / m;
    }
    const out = Object.fromEntries(PLANES.map(key => [key, new Uint8Array(w * h)]));
    // How mixed the colours round it are.
    const mean = ['R', 'G', 'B'].map(q => donors.reduce((a, i) => a + bare[q][i], 0) / (donors.length || 1));
    out.busy = Math.sqrt(donors.reduce((a, i) => a + (bare.R[i] - mean[0]) ** 2 + (bare.G[i] - mean[1]) ** 2 + (bare.B[i] - mean[2]) ** 2, 0) / (donors.length || 1) / 3);
    for (const k of hole) {
      const c = k % W2 - P, r = ((k / W2) | 0) - P, j = r * w + c, R = col[k * 3], G = col[k * 3 + 1], B = col[k * 3 + 2];
      let best = donors[0], far = Infinity;
      for (let q = 0; q < 12 && donors.length; q++) {
        const i = donors[Math.floor(noise(c * 13 + q, r * 7 + q * 31) * donors.length)], d = Math.abs(bare.R[i] - R) + Math.abs(bare.G[i] - G) + Math.abs(bare.B[i] - B);
        if (d < far) { far = d; best = i; }
      }
      const m = 0.55;
      out.R[j] = R * m + bare.R[best] * (1 - m); out.G[j] = G * m + bare.G[best] * (1 - m); out.B[j] = B * m + bare.B[best] * (1 - m);
      out.chr[j] = bare.chr[best]; out.kind[j] = bare.kind[best];
    }
    return out;
  }
  function noise(x, y) {
    let v = (x * 374761393 + y * 668265263) | 0;
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  }
  // Cuts a thing out of the painting along its outline: trims ground off the
  // outline's edge, keeps the rest, and weaves the ground behind it.
  function cut(t, deep, taken) {
    const { cols, rows } = row.cells, xs = t.poly.map(q => q[0]), ys = t.poly.map(q => q[1]);
    const c0 = Math.max(0, Math.floor(Math.min(...xs))), r0 = Math.max(0, Math.floor(Math.min(...ys)));
    const c1 = Math.min(cols, Math.ceil(Math.max(...xs)) + 1), r1 = Math.min(rows, Math.ceil(Math.max(...ys)) + 1), w = c1 - c0, h = r1 - r0;
    if (w < 1 || h < 1) return null;
    const all = new Uint8Array(w * h), box = [c0, r0, w, h];
    let total = 0;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const i = (r0 + r) * cols + c0 + c;
      if (bare.kind[i] && !(taken && taken[i]) && inPoly(c0 + c + 0.5, r0 + r + 0.5, t.poly)) { all[r * w + c] = 1; total++; }
    }
    if (!total) return null;
    const under = weave(all, box, taken);
    // A loop drawn in busy leaves has no plain ground to trim, so it's taken as drawn.
    if (t.sort === 'cut' && under.busy > 30) deep = -1;
    const mask = all.slice(), depth = new Int16Array(w * h).fill(-1);
    const like = j => { const i = (r0 + ((j / w) | 0)) * cols + c0 + j % w; return Math.hypot(bare.R[i] - under.R[j], bare.G[i] - under.G[j], bare.B[i] - under.B[j]) < 40; };
    const near = j => { const c = j % w; return [c ? j - 1 : -1, c < w - 1 ? j + 1 : -1, j - w, j + w < w * h ? j + w : -1]; };
    let edge = [];
    if (deep >= 0) for (let j = 0; j < w * h; j++) if (all[j] && near(j).some(q => q < 0 || !all[q]) && like(j)) { depth[j] = 0; edge.push(j); }
    while (edge.length) {
      const next = [];
      for (const j of edge) {
        mask[j] = 0;
        if (depth[j] < deep) for (const q of near(j)) if (q >= 0 && all[q] && depth[q] < 0 && like(q)) { depth[q] = depth[j] + 1; next.push(q); }
      }
      edge = next;
    }
    // Smooth the edge: specks go, pinholes close.
    for (let pass = 0; pass < 2 && deep > 10; pass++) {
      const was = mask.slice();
      for (let j = 0; j < w * h; j++) if (all[j]) {
        const c = j % w;
        let n = 0;
        for (const q of [j - 1, j + 1, j - 2, j + 2, j - w, j + w, j - w - 1, j - w + 1, j + w - 1, j + w + 1]) if (q >= 0 && q < w * h && Math.abs(q % w - c) < 3 && was[q]) n++;
        mask[j] = n > 5 ? 1 : n < 4 ? 0 : was[j];
      }
    }
    let kept = mask.reduce((a, b) => a + b, 0);
    if (kept < total * 0.12) { mask.set(all); kept = total; } // nothing stood out: take it all
    // The gap is a little wider than the thing, so no outline is left behind.
    const gap = new Uint8Array(w * h);
    for (let j = 0; j < w * h; j++) if (mask[j]) {
      const c = j % w;
      for (const q of [j, j - 2, j - 1, j + 1, j + 2, j - w, j + w]) if (q >= 0 && q < w * h && all[q] && Math.abs(q % w - c) < 3) gap[q] = 1;
    }
    const out = { box, mask, gap, under, kept };
    for (const key of PLANES) {
      out[key] = new Uint8Array(w * h);
      for (let j = 0; j < w * h; j++) if (mask[j]) out[key][j] = bare[key][(r0 + ((j / w) | 0)) * cols + c0 + j % w];
    }
    return out;
  }
  // A prepared thing is cut once; its outline is close already, so little is trimmed.
  function whole(t) {
    if (t.sort !== 'painted' || t.box) return t;
    Object.assign(t, cut(t, 7, null));
    if (t.behind) backdrop(t);
    return t;
  }
  // Behind something tall, two kinds of ground meet: trees above the line y, taken
  // from elsewhere in the painting (from: how far off), and the floor below it.
  function backdrop(t) {
    const { cols, rows } = row.cells, [c0, r0, w, h] = t.box, kx = row.scale / cell()[0], ky = row.scale / cell()[1], line = t.behind.y * ky;
    const dc = Math.round(t.behind.from[0] * kx), dr = Math.round(t.behind.from[1] * ky), hem = c => line + (noise(c >> 2, 5) - 0.5) * 5 + (noise(c, 9) - 0.5) * 2;
    const above = new Uint8Array(cols * rows).fill(1, 0, Math.ceil(line + 4) * cols), low = new Uint8Array(w * h);
    for (let j = 0; j < w * h; j++) if (t.gap[j] && r0 + ((j / w) | 0) >= hem(c0 + j % w)) low[j] = 1;
    const floor = weave(low, t.box, above);
    for (let j = 0; j < w * h; j++) if (t.gap[j]) {
      const i = (r0 + ((j / w) | 0) + dr) * cols + c0 + j % w + dc;
      for (const key of PLANES) t.under[key][j] = low[j] ? floor[key][j] : bare[key][i];
    }
  }

  const SIZES = [20, 25, 35, 50, 70, 85, 100, 120, 150, 200];
  const sizeOf = id => { const m = spot(id); return (m && m.size) || 100; };
  // A thing at its size, its foot staying where it is.
  function shape(id) {
    const t = whole(get(id)), s = sizeOf(id) / 100;
    if (s === 1 || !t.box) return t;
    if (t.scaled && t.scaled.s === s) return t.scaled;
    const [c0, r0, w, h] = t.box, fc = c0 + w / 2, fr = (t.baseY - row.origin[1]) / cell()[1];
    const nc = Math.round(fc - w * s / 2), nr = Math.round(fr - (fr - r0) * s), nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s));
    const out = { s, box: [nc, nr, nw, nh], mask: new Uint8Array(nw * nh) };
    for (const key of PLANES) out[key] = new Uint8Array(nw * nh);
    for (let r = 0; r < nh; r++) for (let c = 0; c < nw; c++) {
      // The old cells under this one: their mean colour, and the middle one's character.
      const x0 = Math.floor(c / s), x1 = Math.max(x0 + 1, Math.min(w, Math.ceil((c + 1) / s))), y0 = Math.floor(r / s), y1 = Math.max(y0 + 1, Math.min(h, Math.ceil((r + 1) / s))), k = r * nw + c;
      let n = 0, all = 0, R = 0, G = 0, B = 0, mid = -1, far = Infinity;
      for (let y = y0; y < y1 && y < h; y++) for (let x = x0; x < x1 && x < w; x++) {
        const j = y * w + x;
        all++;
        if (!t.mask[j]) continue;
        n++; R += t.R[j]; G += t.G[j]; B += t.B[j];
        const d = Math.abs(x + 0.5 - (c + 0.5) / s) + Math.abs(y + 0.5 - (r + 0.5) / s);
        if (d < far) { far = d; mid = j; }
      }
      if (!n || n < all * 0.45) continue;
      out.mask[k] = 1; out.R[k] = R / n; out.G[k] = G / n; out.B[k] = B / n; out.chr[k] = t.chr[mid]; out.kind[k] = t.kind[mid];
    }
    t.scaled = out;
    return out;
  }

  // ---------- putting the map together ----------
  function order() {
    const list = [];
    for (const t of things) {
      const m = spot(t.id);
      if (t.sort === 'cache' || t.id === S.held || (m && m.gone)) continue;
      whole(t);
      list.push({ t, v: shape(t.id), dc: m ? m.dc : 0, dr: m ? m.dr : 0, m, y: t.baseY + (m ? m.dr * cell()[1] : 0) - (m && m.flat ? 1e5 : 0) });
    }
    return list.sort((a, b) => a.y - b.y);
  }
  let shown = [];
  function compose() {
    const c = row.cells, { cols, rows } = c;
    S.version++;
    if (!S.moved.length && !S.held) {
      Object.assign(c, orig);
      shown = things.filter(t => t.sort !== 'cache').map(t => ({ t, v: t, dc: 0, dr: 0, y: t.baseY })).sort((a, b) => a.y - b.y);
    } else {
      const out = copy(bare), stamp = new Uint8Array(cols * rows), stamps = [], taken = new Uint8Array(cols * rows);
      const lift = t => {
        const [c0, r0, w, h] = t.box;
        for (let j = 0; j < w * h; j++) if (t.gap[j]) {
          const i = (r0 + ((j / w) | 0)) * cols + c0 + j % w;
          if (taken[i]) continue;
          taken[i] = 1;
          for (const key of PLANES) out[key][i] = t.under[key][j];
        }
      };
      for (const m of S.moved) { const t = get(m.id); if (t && t.poly) lift(whole(t)); }
      const held = get(S.held);
      if (held && held.poly && !spot(S.held)) lift(whole(held));
      shown = order();
      for (const { t, v, dc, dr, m, y } of shown) {
        const [c0, r0, w, h] = v.box, fixed = !!t.poly && !m; // still where it was painted
        let s = 0;
        if (!fixed && !(m && m.flat) && !t.flat) { stamps.push({ id: t.site || t.id, baseY: y }); s = stamps.length; }
        for (let j = 0; j < w * h; j++) {
          if (!v.mask[j]) continue;
          const mc = c0 + dc + j % w, mr = r0 + dr + ((j / w) | 0), i = mr * cols + mc;
          if (mc < 0 || mr < 0 || mc >= cols || mr >= rows || (fixed && taken[i])) continue;
          for (const key of PLANES) out[key][i] = v[key][j];
          stamp[i] = s;
        }
      }
      const motion = new Uint8Array(cols * rows);
      Object.assign(c, out, { stamp, stamps });
      for (let i = 0; i < motion.length; i++) { const v = W.motionAt(c, i); motion[i] = v === 'water' ? 1 : v === 'leaf' ? 2 : 0; }
      c.motion = motion;
    }
    for (const s of row.sites) { s.stamp = c.stamps.findIndex(q => q.id === s.id) + 1; s.cells = []; }
    const by = new Map(row.sites.filter(s => s.stamp).map(s => [s.stamp, s]));
    for (let i = 0; i < c.stamp.length; i++) if (c.stamp[i]) { const s = by.get(c.stamp[i]); if (s) s.cells.push(i); }
  }
  // A building's wall. At home it's the game's own, as tall as its picture; once
  // moved it's only the ground the building stands on, so you can go behind it.
  function floor(id, moved) {
    const wall = homes().walls[id], up = wall.map(v => (v[0] + v[1]) / 2), top = Math.min(...up), mid = (top + Math.max(...up)) / 2;
    return moved ? wall.map((v, k) => { const d = Math.max(0, mid - up[k]); return [v[0] + d, v[1] + d]; }) : wall;
  }
  // Puts the game's points and walls where their things are now. What's in your hand blocks nothing.
  function settle() {
    const H = homes(), D = KA.cats.data.cats;
    for (const t of things) {
      const m = spot(t.id), d = m ? step(m.dc, m.dr) : [0, 0], at = q => [q[0] + d[0], q[1] + d[1]], lifted = S.held === t.id;
      for (const id of t.props) for (const q of W.props) if (q.id === id && q.mapId === MAP) { q.point = at(H.props[id].point); q.radius = lifted || (m && m.gone) ? 0 : H.props[id].radius * sizeOf(t.id) / 100; }
      for (const id of t.walls) { const q = row.blocked.find(v => v.id === id); if (q) floor(id, !!m).forEach((v, k) => { q[k] = lifted ? [1e7, 1e7] : at(v); }); }
      if (t.station) for (const s of W.stations) if (s.type === t.station && s.mapId === MAP) s.point = at(H.stations[t.station]);
      if (t.site) for (const s of row.sites) if (s.id === t.site) s.point = at(H.sites[t.site]);
      if (t.sort === 'cache') D.cache_point = m ? at(H.cache) : H.cacheRaw;
    }
    W.resetNav(MAP);
  }
  function refresh() { if (orig) { settle(); compose(); } }
  // While it's in your hand, a station's or the trail cache's sign comes along.
  function carry(dc, dr) {
    const t = get(S.held), H = homes(), d = step(dc, dr), at = q => [q[0] + d[0], q[1] + d[1]];
    if (!t) return;
    if (t.station) for (const s of W.stations) if (s.type === t.station && s.mapId === MAP) s.point = at(H.stations[t.station]);
    if (t.sort === 'cache') KA.cats.data.cats.cache_point = at(H.cache);
  }

  // ---------- lifting and setting down ----------
  function hold(id) { if (S.held === id) return; S.held = id; refresh(); }
  function put(id, dc, dr, more = {}) {
    let m = spot(id);
    if (!m) { m = { id, dc, dr }; S.moved.push(m); }
    Object.assign(m, { dc, dr }, more);
    if (m.size === 100) delete m.size;
    if (!m.gone) delete m.gone;
    if (!dc && !dr && !m.size && !m.gone && get(id).sort !== 'cut') S.moved = S.moved.filter(q => q !== m);
    S.held = '';
    refresh();
  }
  // Back where the game has it. A lasso's cut goes back into the painting.
  function goHome(id) {
    const t = get(id);
    S.moved = S.moved.filter(m => m.id !== id);
    if (S.held === id) S.held = '';
    if (t && t.sort === 'cut') drop(t);
    refresh();
  }
  function drop(t) { things = things.filter(q => q !== t); byId.delete(t.id); }
  // The lasso: an outline in map cells. Gives back the new cut's id, or why not.
  function lasso(poly) {
    if (!painted) return { why: 'The painting has changed, so the lasso is resting.' };
    if (S.moved.length >= MAX) return { why: `That's all ${MAX} moved things. Put one back first.` };
    let n = 1;
    while (get('cut-' + n)) n++;
    const t = addCut('cut-' + n, poly);
    if (!t) return { why: 'Draw right round something.' };
    S.moved.push({ id: t.id, dc: 0, dr: 0, poly: t.outline, flat: false });
    return { id: t.id };
  }
  function addCut(id, poly) {
    const { cols, rows } = row.cells, taken = new Uint8Array(cols * rows);
    for (const m of S.moved) {
      const q = get(m.id);
      if (!q || !q.poly) continue;
      const [c0, r0, w] = whole(q).box;
      q.gap.forEach((on, j) => { if (on) taken[(r0 + ((j / w) | 0)) * cols + c0 + j % w] = 1; });
    }
    const t = { id, name: 'Cut-out', sort: 'cut', props: [], walls: [], poly, outline: poly }, made = cut(t, 60, taken);
    if (!made || made.kept < 12) return null;
    Object.assign(t, made);
    let low = 0;
    t.mask.forEach((on, j) => { if (on) low = Math.max(low, (j / t.box[2]) | 0); });
    t.baseY = row.origin[1] + (t.box[1] + low + 1) * cell()[1];
    things.push(t); byId.set(id, t);
    return t;
  }
  function flip(id) { const m = spot(id); if (m && m.poly) { m.flat = !m.flat; refresh(); } }

  // ---------- finding and drawing ----------
  // The front thing at a map cell. Pick-ups and cut-outs win over what they're on.
  function at(mc, mr) {
    for (let k = shown.length - 1; k >= 0; k--) {
      const { t, dc, dr } = shown[k];
      if (!t.name) continue;
      const v = shape(t.id), [c0, r0, w, h] = v.box, c = mc - c0 - dc, r = mr - r0 - dr;
      if (c >= 0 && r >= 0 && c < w && r < h && v.mask[r * w + c]) return t.id;
    }
    return '';
  }
  // A thing as a picture, w × h cells of cw × ch pixels; edge: just a gold line round it.
  const pictures = new Map();
  function picture(id, cw, ch, edge) {
    const key = `${id}|${cw}|${edge ? 1 : 0}`, t = shape(id);
    let cv = pictures.get(key);
    if (cv && cv.of === t) return cv;
    if (pictures.size > 60) pictures.clear();
    const [, , w, h] = t.box;
    cv = document.createElement('canvas');
    cv.width = w * cw; cv.height = h * ch; cv.of = t;
    const g = cv.getContext('2d');
    if (edge) {
      g.fillStyle = 'rgba(255,213,106,0.85)';
      for (let j = 0; j < w * h; j++) {
        const c = j % w, r = (j / w) | 0;
        if (t.mask[j] && (!c || c === w - 1 || !r || r === h - 1 || !t.mask[j - 1] || !t.mask[j + 1] || !t.mask[j - w] || !t.mask[j + w])) g.fillRect(c * cw, r * ch, cw, ch);
      }
    } else {
      const img = new ImageData(cv.width, cv.height), fake = { cells: { cols: w, rows: h, ...Object.fromEntries(PLANES.map(q => [q, t[q]])) } };
      for (let j = 0; j < w * h; j++) if (t.mask[j]) W.paintCell(img.data, cv.width, fake, j % w, (j / w) | 0, (j % w) * cw, ((j / w) | 0) * ch, cw, ch);
      g.putImageData(img, 0, 0);
    }
    pictures.set(key, cv);
    return cv;
  }

  // ---------- a world ----------
  function start() { clear(); refresh(); }
  function clear() { for (const t of things.filter(q => q.sort === 'cut')) drop(t); S.moved = []; S.held = ''; }
  // Brings moved things back. Gives back how many had to stay home.
  function restore(list, painting) {
    clear();
    let lost = 0;
    const same = painted && painting === PAINTING;
    for (const m of list) {
      if (!orig || (m.poly ? !same || !addCut(m.id, m.poly) : !get(m.id) || (get(m.id).sort === 'painted' && !same))) { lost++; continue; }
      S.moved.push({ ...m });
    }
    refresh();
    return lost;
  }
  const save = () => S.moved.map(m => ({ ...m }));
  // Saves up to version 7 and layouts of version 1 are from when the stone lantern
  // was giant and stood on the cliff, 36 cells left and 31 up from where it is now.
  // One that was only resized is simply right now; one that was moved stays where
  // it was put, at the nearest size.
  function smallLantern(list) {
    if (!Array.isArray(list)) return list;
    return list.flatMap(m => {
      if (!m || m.id !== 'lantern-a') return [m];
      if (!m.dc && !m.dr) return m.gone ? [{ id: m.id, dc: 0, dr: 0, gone: true }] : [];
      const want = (m.size || 100) / 0.35, size = SIZES.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)), out = { ...m, dc: m.dc - 36, dr: m.dr - 31, size };
      if (size === 100) delete out.size;
      return [out];
    });
  }
  function check(list) {
    if (!Array.isArray(list) || list.length > MAX) return false;
    const ids = new Set();
    return list.every(m => {
      if (!m || typeof m !== 'object' || typeof m.id !== 'string' || ids.has(m.id) || !Number.isInteger(m.dc) || !Number.isInteger(m.dr) || Math.abs(m.dc) > 1200 || Math.abs(m.dr) > 400) return false;
      ids.add(m.id);
      if ((m.size !== undefined && !SIZES.includes(m.size)) || (m.gone !== undefined && m.gone !== true)) return false;
      if (!/^cut-\d+$/.test(m.id)) return m.poly === undefined;
      return typeof m.flat === 'boolean' && Array.isArray(m.poly) && m.poly.length >= 3 && m.poly.length <= 400 && m.poly.every(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isFinite(v) && v >= -10 && v < 2000));
    });
  }

  // Every move in the game map's own terms: pixels of the painting, the same as
  // in data/maps/shrine_hollow.json, for changing the real map to match.
  function describe() {
    const [gw, gh] = cell(), px = (c, r) => [c * gw / row.scale, r * gh / row.scale].map(v => Math.round(v)), H = homes();
    return S.moved.map(m => {
      const t = get(m.id), by = px(m.dc, m.dr), g = { props: t.props, blocked: t.walls, stations: t.station ? [t.station] : [], sites: t.site ? [t.site] : [] };
      const [hx, hy] = t.box ? [(t.box[0] + t.box[2] / 2) * gw, t.baseY - row.origin[1]] : KA.iso.toScreen(...H.cache).map((v, i) => v - row.origin[i]);
      const foot = t.foot || [hx / row.scale, hy / row.scale].map(v => Math.round(v));
      const out = { id: m.id, name: t.name, what: t.sort === 'sprite' ? 'a sprite standing on the painting' : t.sort === 'cache' ? 'the trail cache (cache_point in data/cats/cats.json)' : 'part of the painting', from: foot, to: [foot[0] + by[0], foot[1] + by[1]], move_by: by };
      const ids = Object.fromEntries(Object.entries(g).filter(([, v]) => v.length));
      if (Object.keys(ids).length) out.moves_with_it = ids;
      if (t.poly) out.outline = t.poly.map(q => px(...q));
      if (m.poly) out.lies_flat = !!m.flat;
      if (m.size) { out.size_percent = m.size; if (t.sort === 'sprite' && !t.site) out.note = 'For the size, multiply its draw_scale in the map file.'; }
      if (m.gone) out.removed = true;
      if (t.walls.length) out.note = 'Here its blocked area is only the lower half of the one in the map file, the ground it stands on.';
      return out;
    });
  }

  return { describe, smallLantern, floor, shape, SIZES, sizeOf, MAP, PAINTING, state: S, load, get, spot, at, picture, step, homes, carry, hold, put, goHome, lasso, flip, start, restore, save, check, list: () => things, ready: () => !!orig };
})();
