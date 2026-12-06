// The two travelers as small 3D models, drawn by figure.js like the cats, after
// the traveler sheets Crim shared (D-040: Yasu male, Crim female). Nothing from
// the sheets is copied; each traveler is built from the shapes below.
//   Crim: a cream headscarf printed with flowers, tied with a big bow at the
//     back; dark hair framing her face; a brown jacket with wide hanging
//     sleeves over a pale collar, a sash with a bow, the jacket's skirt flaring
//     over puffy pale trousers; striped leg wraps, straw sandals; a tall woven
//     basket on her back, hands up on its straps; a flowered pouch at her hip.
//   Yasu: wild dark hair with a big topknot; a huge fan of straw on his back,
//     spreading out past his shoulder; a dark jacket with small four-dot
//     prints and wide sleeves, arms down; a rope sash with a tassel; a canvas
//     bag at his hip on a strap across his chest; dark puffy trousers, leg
//     wraps, sandals.
// Both are about four and a half heads tall, with big faces and big dark eyes,
// as on the sheets. They stand as tall as the game's traveler sprite (avatar.gd:
// 2.2 times a cat's height) and face whichever way they walk. Units are the
// game's plane units, feet on the ground at z = 0, x forward, y to the left.
window.KA = window.KA || {};

KA.travelerArt = (() => {
  const F = KA.fig, sh = F.shape;
  const COLOURS = {
    Crim: { skin: '#f2d6b0', hair: '#4a362a', scarf: '#f4e6c8', print: '#8a6248', jacket: '#a8764e', inner: '#f2e6d0', sash: '#d6bc92',
      pants: '#e2cfae', wrap: '#eadcbc', stripe: '#7a5a44', straw: '#e4cfa0', basket: '#c9a874', weave: '#7a5a3c', load: '#5a463a',
      pouch: '#f0e2c4', strap: '#9a7652' },
    Yasu: { skin: '#f2d6b0', hair: '#3e3028', jacket: '#6a5a50', print: '#ecdcc0', inner: '#e4d6bc', rope: '#dcc49a', pants: '#5c4e46',
      wrap: '#eadcbc', stripe: '#7a5a44', straw: '#e4cfa0', bundle: '#dcc28c', bundleDark: '#9a7e52', bag: '#ecdcbc', strap: '#d8c4a0' },
  };
  const FRAMES = { idle: 8, walk: 8, gather: 2 };

  // How the body moves in a pose. Gathering (traveler_animation.gd's gather
  // pose, two frames): crouch with the knees forward and reach down to the
  // pick-up (frame 0), then lower and hold (frame 1).
  function gait(pose) {
    if (pose.kind === 'gather') {
      const f = Math.min(1, pose.frame | 0);
      return { step: 0, lift: [0, 0], bob: 8 + 2 * f, breath: 0, crouch: 8 + 2 * f, reach: f };
    }
    const n = FRAMES[pose.kind] || 1, ph = ((pose.frame | 0) / n) * Math.PI * 2;
    if (pose.kind === 'walk') return { step: Math.sin(ph), lift: [Math.max(0, Math.cos(ph)), Math.max(0, -Math.cos(ph))], bob: 1.2 * Math.abs(Math.cos(ph)), breath: 0 };
    return { step: 0, lift: [0, 0], bob: 0, breath: Math.sin(ph) * 0.5 };
  }

  // Sandals, thin striped leg wraps and puffy trousers gathered at the knee, for both.
  function legs(S, g, z) {
    for (const [side, k] of [[1, 0], [-1, 1]]) {
      const swing = 8 * g.step * side, lift = 4.5 * g.lift[k], crouch = g.crouch || 0;
      const ankle = [swing, 5 * side, 4 + lift], knee = [swing * 0.5 + 1 + crouch * 0.9, (5.5 + crouch * 0.15) * side, z(30) + lift * 0.5];
      S.push(sh(F.ellipsoid([swing + 2.5, 5 * side, 1.6 + lift], [5.5, 3.2, 1.6]), 'straw'));
      S.push(sh(F.capsule(ankle, knee, 2.8, 3.4), 'wrap', 1));
      S.push(sh(F.ellipsoid([knee[0] * 0.8, 6 * side, z(38)], [6.5, 6, 9]), 'pants', 2.5));
      S.push(sh(F.capsule([knee[0] * 0.6, 5 * side, z(42)], [0, 3.5 * side, z(50)], 5.6, 5.4), 'pants', 2.5));
    }
  }

  // Where the hands and elbows go when reaching down to gather (absolute
  // heights, so they reach the ground's level whatever the crouch).
  const reachArm = (g, side, z) => ({ elbow: [7, 11.5 * side, z(60)], hand: [12 + g.reach, 6 * side, 42 - 6 * g.reach] });

  // The head both share: a big face, dark hair round it, big dark eyes.
  function head(S, z, eyes) {
    S.push(sh(F.ellipsoid([1.5, 0, z(91)], [8.6, 9.4, 10.5]), 'skin', 1));          // the face
    S.push(sh(F.ellipsoid([-2, 0, z(93)], [9.2, 10.2, 10.8]), 'hair', 1));          // the back of the head
    for (const side of [1, -1]) {
      S.push(sh(F.capsule([3, 8.8 * side, z(97)], [4, 9.4 * side, z(83)], 2.4, 1.2), 'hair', 0.5)); // locks beside the face
      S.push(sh(F.capsule([-2, 9.6 * side, z(97)], [-3, 10 * side, z(82)], 2.6, 1.6), 'hair', 0.5));
    }
    S.push(sh(F.capsule([0, 0, z(76)], [0.5, 0, z(83)], 3, 3), 'skin', 1.5));         // the neck
    eyes.push(...[1, -1].map(s => ({ p: [9.6, 3.6 * s, z(90)], size: 2.6 })));
  }

  // The jacket both wear: wide hanging sleeves, a narrow waist, a skirt over the trousers.
  function jacket(S, g, z, belt) {
    S.push(sh(F.ellipsoid([0, 0, z(69)], [7.5 + g.breath * 0.3, 10.5 + g.breath * 0.3, 10]), 'jacket', 2.5));   // chest and shoulders
    S.push(sh(F.ellipsoid([0, 0, z(58)], [6.5, 8.5, 4]), belt, 0.5));                                           // the sash
    S.push(sh(F.ellipsoid([0.6 * g.step, 0, z(49)], [9.6, 12, 9.5]), 'jacket', 2));                             // the skirt
  }

  function crim(pose) {
    const g = gait(pose), S = [], eyes = [], z = v => v - g.bob;
    // The headscarf over the top and back of the head, and its big bow at the back.
    S.push(sh(F.ellipsoid([-1.5, 0, z(97.5)], [10.4, 10.8, 7.5]), 'scarf', 0.5));
    S.push(sh(F.ellipsoid([6.4, 0, z(97)], [3, 8, 2.2]), 'hair', 0.5));                 // the fringe under it
    S.push(sh(F.ellipsoid([-10, 5, z(98)], [2.4, 4.2, 3.6]), 'scarf'));                 // the bow's loops
    S.push(sh(F.ellipsoid([-10, 5, z(90.5)], [2.2, 3.8, 3.2]), 'scarf'));
    S.push(sh(F.ellipsoid([-9.5, 4, z(94)], [2.4, 2.4, 2.4]), 'scarf'));
    S.push(sh(F.capsule([-10, 4, z(93)], [-11, 7, z(85)], 1.6, 0.8), 'scarf'));
    head(S, z, eyes);
    // Hands up at her chest on the basket's straps; wide sleeves hang from the elbows.
    for (const side of [1, -1]) {
      // Gathering, she lets go of the straps and reaches down.
      const shoulder = [0, 9.5 * side, z(75)];
      const { elbow, hand } = g.reach !== undefined ? reachArm(g, side, z) : { elbow: [3, 12 * side, z(63)], hand: [8, 6.5 * side, z(70)] };
      S.push(sh(F.ellipsoid(hand, [2.6, 2.4, 3]), 'skin'));
      S.push(sh(F.capsule([2, 7 * side, z(80)], [8.5, 6.5 * side, z(66)], 1.2, 1.2), 'strap'));
      S.push(sh(F.capsule(elbow, hand, 3.4, 3), 'jacket', 1));
      S.push(sh(F.capsule(shoulder, elbow, 4, 4), 'jacket', 1.5));
      S.push(sh(F.ellipsoid([elbow[0], 13 * side, elbow[2] - 3], [4.5, 2.6, 7.5]), 'jacket', 1.5)); // the hanging sleeve
    }
    // The sash's bow at the front, and the pouch hanging at her hip.
    S.push(sh(F.ellipsoid([7, -1.5, z(58)], [2, 3.2, 2.2]), 'sash'));
    S.push(sh(F.capsule([7.5, -2, z(57)], [8.5, -3, z(51)], 1, 0.7), 'sash'));
    S.push(sh(F.ellipsoid([8, 4.5, z(48)], [3.8, 3.6, 4.6]), 'pouch'));
    S.push(sh(F.capsule([7.5, 4, z(52)], [7, 3, z(57)], 0.9, 0.9), 'strap'));
    // The tall basket on her back, its top up by her ears, a dark load in it.
    S.push(sh(F.ellipsoid([-14.5, 0, z(87)], [8.5, 9.5, 3.5]), 'load', 1));
    S.push(sh(F.capsule([-14, 0, z(62)], [-15, 0, z(84)], 9, 11), 'basket', 0.5));
    jacket(S, g, z, 'sash');
    legs(S, g, z);
    return { shapes: S, eyes };
  }

  function yasu(pose) {
    const g = gait(pose), S = [], eyes = [], z = v => v - g.bob;
    // The topknot, tied high, its ends sticking up and back; wild hair round the face.
    S.push(sh(F.ellipsoid([-4, 0, z(104)], [4.5, 4.5, 4.5]), 'hair', 1));
    for (const [tx, ty, tz] of [[-6, 5, 118], [-1, -4, 117], [-11, -1, 114], [-9, 6, 115], [-3, 1, 120]]) S.push(sh(F.capsule([-4, 0, z(106)], [tx, ty, z(tz)], 2.2, 0.5), 'hair', 0.8));
    S.push(sh(F.ellipsoid([-1, 0, z(96)], [10, 11, 8.5]), 'hair', 1));                  // the crown
    for (const [fy, fz] of [[-5, 94], [0, 93], [5, 94]]) S.push(sh(F.capsule([6, fy * 0.6, z(100)], [9.6, fy, z(fz)], 1.6, 0.6), 'hair', 0.5)); // the fringe
    for (const side of [1, -1]) S.push(sh(F.capsule([-6, 10 * side, z(98)], [-9, 13 * side, z(90)], 2, 0.6), 'hair', 0.5));
    head(S, z, eyes);
    // Arms down at his sides, swinging a little as he walks; wide sleeves.
    for (const side of [1, -1]) {
      const swing = -4 * g.step * side;
      const shoulder = [0, 10 * side, z(75)];
      const { elbow, hand } = g.reach !== undefined ? reachArm(g, side, z) : { elbow: [swing * 0.5 + 1, 12.5 * side, z(62)], hand: [swing + 3, 12 * side, z(50)] };
      S.push(sh(F.ellipsoid(hand, [2.6, 2.4, 3.2]), 'skin'));
      S.push(sh(F.capsule(elbow, hand, 3.2, 2.6), 'skin', 0.5));
      S.push(sh(F.capsule(shoulder, elbow, 4.2, 4.2), 'jacket', 1.5));
      S.push(sh(F.ellipsoid([elbow[0], 13.5 * side, elbow[2] + 1], [5, 3, 7]), 'jacket', 1.5)); // the wide sleeve
    }
    // The bag at his right hip, on a strap from his left shoulder.
    S.push(sh(F.ellipsoid([5, -10.5, z(52)], [5, 3.2, 5]), 'bag'));
    // The rope sash and its tassel.
    S.push(sh(F.capsule([7.2, 1, z(57)], [7.8, 1.5, z(46)], 1.2, 0.9), 'rope'));
    // The straw on his back: a big fan spreading out past his left shoulder and up by his head.
    for (let k = 0; k < 14; k++) {
      const a = -0.5 + k * 0.2, r = 22 + (k % 3) * 3;
      S.push(sh(F.capsule([-13, 4, z(76)], [-15 - (k % 2) * 2, 4 + Math.cos(a) * r, z(76 + Math.sin(a) * r * 1.1)], 3, 1), 'bundle', 1.5));
    }
    S.push(sh(F.ellipsoid([-13, 5, z(76)], [7, 14, 16]), 'bundle', 2));
    jacket(S, g, z, 'rope');
    legs(S, g, z);
    return { shapes: S, eyes };
  }

  function painter(who) {
    const C = Object.fromEntries(Object.entries(COLOURS[who]).map(([k, v]) => [k, F.hex(v)]));
    const ang = (x, y) => Math.atan2(y, x);
    return (part, x, y, z) => {
      const a = ang(x, y);
      // the crossed collar of the undergarment at the front
      if (part === 'jacket' && x > 4 && z > 62 && z < 79 && Math.abs(y) < (79 - z) * 0.32 + 1) return C.inner;
      if (part === 'jacket' && who === 'Yasu') {
        // his bag strap across the chest, and small prints
        if (x > 0 && Math.abs(z - (64 + 1.15 * y)) < 1.6) return C.strap;
        const u = a * 3 + 40, v = z / 7, cu = Math.floor(u), cv = Math.floor(v), fu = u - cu - 0.5, fv = v - cv - 0.5;
        if ((cu + cv) % 2 === 0 && Math.abs(fu) < 0.17 && Math.abs(fv) < 0.17) return C.print;
        return C.jacket;
      }
      if (part === 'scarf') return Math.sin(a * 5) * Math.sin(z * 0.8) > 0.6 ? C.print : C.scarf;  // flowers
      if (part === 'pouch') return Math.sin(a * 4 + 1) * Math.sin(z * 1.2) > 0.55 ? C.print : C.pouch;
      if (part === 'wrap') return Math.sin(z * 1.6) > 0.3 ? C.stripe : C.wrap;
      if (part === 'basket') return Math.sin(z * 1.4) * Math.sin(a * 14) > 0 ? C.weave : C.basket;
      if (part === 'bundle') return Math.sin(Math.atan2(z - 76, y - 4) * 40) > 0.3 ? C.bundleDark : C.bundle;
      return C[part] || C.skin;
    };
  }

  // The box a traveler is drawn in, in game pixels round the feet (room for the straw and topknot).
  const BOX = { x0: -52, y0: -164, w: 96, h: 172 };
  function look(who, pose, heading, detail) {
    const name = who === 'Crim' ? 'Crim' : 'Yasu';
    const m = name === 'Crim' ? crim(pose) : yasu(pose);
    m.paint = painter(name);
    m.seed = name === 'Crim' ? 7 : 3;
    m.bound = { z: 64, r: 74 };
    return F.render(m, BOX, detail, heading);
  }
  return { FRAMES, BOX, look };
})();
