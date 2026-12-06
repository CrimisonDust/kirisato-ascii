// The cats as small 3D models (figure.js draws them), after Yasu's ASCII glyph
// cat sprite sheets: four isometric directions and any between, an idle that
// breathes, an 8-step walk, sitting down, lying down into the game's three nap
// poses, grooming, a stretch and a meow. Nothing from the sheets is copied; the
// cat is built from the shapes below and coloured from its coat (the tones of
// Crim's Cat Maker mock).
//
// A pose is a set of numbers (where the rump, chest, head, paws and tail are);
// the key poses are blended into each other for the sit and lie-down
// transitions, and the walk, breathing, grooming and meow move them a little.
// Units here are "cat units" (about a cat's shoulder height); U turns them into
// the game's plane units.
window.KA = window.KA || {};

KA.catArt = (() => {
  const F = KA.fig, U = 13;

  // ---------- key poses ----------
  // rump/chest/ruff: [x, y, z, rx, ry, rz]; head: [x, y, z]; legs: hip [x,y,z] then paw [x,y,z];
  // tail: base, bend, tip. tilt looks down (radians), turn looks to the side.
  const P = {
    stand: {
      rump: [-0.55, 0, 0.9, 0.56, 0.5, 0.5], chest: [0.38, 0, 0.95, 0.5, 0.46, 0.5], ruff: [0.7, 0, 0.88, 0.3, 0.38, 0.42],
      head: [0.95, 0, 1.58], tilt: 0, turn: 0,
      FL: [0.5, 0.22, 0.75, 0.56, 0.2, 0.08], FR: [0.5, -0.22, 0.75, 0.56, -0.2, 0.08],
      HL: [-0.6, 0.26, 0.75, -0.62, 0.23, 0.08], HR: [-0.6, -0.26, 0.75, -0.62, -0.23, 0.08],
      tail: [-1.02, 0, 1.05, -1.65, 0, 1.6, -1.2, 0, 2.38],
    },
    sit: {
      rump: [-0.38, 0, 0.52, 0.56, 0.56, 0.5], chest: [0.08, 0, 1.08, 0.42, 0.44, 0.55], ruff: [0.34, 0, 1.08, 0.28, 0.36, 0.46],
      head: [0.34, 0, 1.95], tilt: 0, turn: 0,
      FL: [0.26, 0.18, 0.9, 0.46, 0.18, 0.08], FR: [0.26, -0.18, 0.9, 0.46, -0.18, 0.08],
      HL: [-0.32, 0.36, 0.45, 0.08, 0.36, 0.08], HR: [-0.32, -0.36, 0.45, 0.08, -0.36, 0.08],
      tail: [-0.86, 0, 0.24, -0.62, 0.72, 0.06, 0.34, 0.56, 0.1],
    },
    loaf: {
      rump: [-0.45, 0, 0.5, 0.6, 0.55, 0.48], chest: [0.3, 0, 0.5, 0.55, 0.5, 0.45], ruff: [0.6, 0, 0.46, 0.3, 0.38, 0.36],
      head: [0.85, 0, 0.88], tilt: 0.15, turn: 0,
      FL: [0.5, 0.2, 0.36, 0.74, 0.2, 0.08], FR: [0.5, -0.2, 0.36, 0.74, -0.2, 0.08],
      HL: [-0.5, 0.3, 0.34, -0.3, 0.32, 0.08], HR: [-0.5, -0.3, 0.34, -0.3, -0.32, 0.08],
      tail: [-1.0, 0, 0.34, -0.72, 0.78, 0.1, 0.44, 0.64, 0.12],
    },
    curl: {
      rump: [-0.25, 0.1, 0.45, 0.56, 0.6, 0.45], chest: [0.32, -0.25, 0.45, 0.5, 0.5, 0.42], ruff: [0.5, -0.04, 0.4, 0.28, 0.3, 0.32],
      head: [0.24, 0.46, 0.55], tilt: 0.5, turn: 1.3,
      FL: [0.4, -0.2, 0.32, 0.55, 0.1, 0.08], FR: [0.38, -0.3, 0.3, 0.6, 0.0, 0.08],
      HL: [-0.4, 0.3, 0.3, -0.1, 0.55, 0.08], HR: [-0.42, 0.2, 0.28, -0.12, 0.45, 0.08],
      tail: [-0.72, 0.3, 0.3, -0.62, 1.02, 0.1, 0.3, 0.86, 0.15],
    },
    sprawl: {
      rump: [-0.5, 0, 0.38, 0.56, 0.48, 0.38], chest: [0.35, 0, 0.38, 0.5, 0.46, 0.36], ruff: [0.65, 0.1, 0.35, 0.28, 0.34, 0.3],
      head: [1.05, 0.06, 0.44], tilt: 0, turn: 0.4,
      FL: [0.45, 0.25, 0.35, 0.72, 0.92, 0.15], FR: [0.4, 0.22, 0.3, 0.88, 0.75, 0.12],
      HL: [-0.55, 0.25, 0.35, -0.45, 1.02, 0.15], HR: [-0.6, 0.2, 0.3, -0.82, 0.86, 0.12],
      tail: [-1.02, 0, 0.3, -1.5, 0.2, 0.2, -1.86, 0.5, 0.18],
    },
    stretch: {
      rump: [-0.55, 0, 1.06, 0.55, 0.5, 0.5], chest: [0.35, 0, 0.56, 0.5, 0.46, 0.42], ruff: [0.66, 0, 0.46, 0.3, 0.36, 0.36],
      head: [1.02, 0, 0.86], tilt: -0.2, turn: 0,
      FL: [0.46, 0.2, 0.45, 1.18, 0.2, 0.08], FR: [0.46, -0.2, 0.45, 1.14, -0.2, 0.08],
      HL: [-0.6, 0.25, 0.85, -0.66, 0.23, 0.08], HR: [-0.6, -0.25, 0.85, -0.66, -0.23, 0.08],
      tail: [-1.06, 0, 1.2, -1.5, 0, 1.92, -1.02, 0, 2.52],
    },
  };
  const SLEEP = ['loaf', 'curl', 'sprawl'];
  function blend(a, b, k) {
    const out = {};
    for (const key of Object.keys(a)) out[key] = Array.isArray(a[key]) ? a[key].map((v, i) => v + (b[key][i] - v) * k) : a[key] + (b[key] - a[key]) * k;
    return out;
  }
  const copy = p => JSON.parse(JSON.stringify(p));
  const ease = t => t * t * (3 - 2 * t);

  // ---------- animations ----------
  // Each kind has a number of frames, as on the sheet; a pose is { kind, frame, nap }.
  const FRAMES = { idle: 8, walk: 8, sit: 6, sitIdle: 8, groom: 8, lie: 6, sleep: 8, stretch: 4, meow: 4 };
  function poseOf(p) {
    const f = p.frame | 0, n = FRAMES[p.kind] || 1, ph = (f / n) * Math.PI * 2;
    let q, shut = 0, mouth = 0;
    switch (p.kind) {
      case 'walk': {
        q = copy(P.stand);
        // Diagonal pairs step together; a lifted paw swings forward.
        const legs = { FL: 0, HR: 0, FR: Math.PI, HL: Math.PI };
        for (const [k, o] of Object.entries(legs)) {
          const s = Math.sin(ph + o), lift = Math.max(0, Math.cos(ph + o));
          q[k][3] += 0.24 * s; q[k][5] += 0.14 * lift * (s > -0.2 ? 1 : 0);
        }
        const bob = 0.04 * Math.cos(ph * 2);
        for (const k of ['rump', 'chest', 'ruff']) q[k][2] += bob;
        q.head[2] += bob * 1.2;
        q.tail[4] += 0.22 * Math.sin(ph); q.tail[7] += 0.3 * Math.sin(ph - 0.6);
        break;
      }
      case 'sit': q = blend(P.stand, P.sit, ease(f / (n - 1))); break;
      case 'lie': q = blend(P.stand, P[SLEEP[p.nap % 3]], ease(f / (n - 1))); shut = f >= n - 2 ? 1 : 0; break;
      case 'stretch': q = blend(P.stand, P.stretch, [0.4, 1, 0.8, 0.3][f] ?? 0); break;
      case 'groom': {
        q = copy(P.sit);
        // A front paw comes up to the muzzle and down again; the head dips to meet it.
        const up = 0.5 - 0.5 * Math.cos(ph), lick = Math.sin(ph * 2) * 0.05;
        q.FL[3] = 0.46 + (0.52 - 0.46) * up; q.FL[4] = 0.18 - 0.1 * up; q.FL[5] = 0.08 + (1.62 - 0.08) * up;
        q.FL[0] += 0.08 * up; q.FL[2] += 0.2 * up;
        q.tilt = 0.25 * up + lick; q.turn = 0.25 * up; shut = up > 0.75 ? 1 : 0;
        q.tail[7] += 0.08 * Math.sin(ph);
        break;
      }
      case 'meow': q = copy(P.stand); mouth = [0.4, 1, 1, 0.3][f] ?? 0; q.tilt = -0.25 * mouth; break;
      case 'sleep': case 'sitIdle': case 'idle': default: {
        q = copy(p.kind === 'sleep' ? P[SLEEP[p.nap % 3]] : p.kind === 'sitIdle' ? P.sit : P.stand);
        const br = Math.sin(ph) * (p.kind === 'sleep' ? 0.035 : 0.025);
        for (const k of ['rump', 'chest']) { q[k][4] *= 1 + br; q[k][5] *= 1 + br; }
        if (p.kind === 'sleep') shut = 1;
        else { q.tail[7] += 0.06 * Math.sin(ph); q.turn = p.kind === 'sitIdle' ? 0.35 * Math.sin(ph / 2) : 0; }
        break;
      }
    }
    return { q, shut: shut || p.blink ? 1 : 0, mouth };
  }

  // ---------- the model ----------
  const LIGHTS = new Set(['u', 'r', 'm', 'p']);
  const WHITE = [246, 234, 208], CREAM = [238, 220, 186];
  function painter(cat, seed) {
    const coat = cat.coat || { pattern: 'solid', colors: ['white'] };
    const T = KA.cast.coatTones(coat), PAT = coat.pattern, base = F.hex(T.base || '#d8c8b0');
    const whiteBits = PAT === 'calico' || PAT === 'bicolor' || PAT === 'tuxedo';
    return (part, X, Y, Z) => {
      const x = X / U, y = Y / U, z = Z / U;
      if (part === 'n') return [226, 140, 140];
      if (part === 'i') return [230, 156, 150];
      if (part === 'k') return [224, 168, 58];
      if (part === 'o') return [70, 30, 30];
      if (LIGHTS.has(part)) {
        if (whiteBits) return WHITE;
        if (PAT === 'colorpoint' && (part === 'p' || part === 'm')) return F.hex(T.point);
        return F.mix(base, CREAM, part === 'u' ? 0.25 : 0.45);
      }
      if (part === 'T' && (PAT === 'calico' || PAT === 'bicolor')) return WHITE;
      switch (PAT) {
        case 'tabby': {
          const s = Math.sin((part === 't' || part === 'T' ? len3(x, y, z) * 3 : x * 1.2 + z * 0.4) * 9 + (seed & 7));
          return s > 0.3 ? F.hex(T.stripe) : base;
        }
        case 'tortoiseshell':
          return F.patch(seed, x, y, z, 0.3) + (F.patch(seed + 7, x, y, z, 0.12) - 0.5) * 0.5 > 0.5 ? F.hex(T.patch) : base;
        case 'calico': {
          // Big orange and black patches over the back, head and tail; cream underneath and on the legs.
          const cream = part === 'l' ? 0.3 : z < 0.62 ? 0.42 : 0.8;
          if (F.patch(seed, x, y, z, 0.42) > cream) return WHITE;
          return F.patch(seed + 99, x, y, z, 0.38) > 0.5 ? F.hex(T.patch) : F.hex(T.patch2);
        }
        case 'colorpoint':
          return part === 'e' || part === 't' || part === 'T' || part === 'l' ? F.hex(T.point) : base;
        default:
          return base;
      }
    };
  }
  const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
  const u = a => a.map(v => v * U);

  function model(cat, pose, mugi) {
    const { q, shut, mouth } = poseOf(pose);
    const seed = KA.cast.hash(cat.id) | 0;
    const S = [], sh = F.shape;
    // The head and its features, turned and tilted.
    const H = q.head, cy = Math.cos(q.turn), sy = Math.sin(q.turn), ct = Math.cos(q.tilt), st = Math.sin(q.tilt);
    const fwd = [cy * ct, sy * ct, -st], left = [-sy, cy, 0], up = [cy * st, sy * st, ct];
    const at = (a, b, c) => [H[0] + fwd[0] * a + left[0] * b + up[0] * c, H[1] + fwd[1] * a + left[1] * b + up[1] * c, H[2] + fwd[2] * a + left[2] * b + up[2] * c];
    S.push(sh(F.ellipsoid(u(at(0.44, 0, -0.03)), u([0.06, 0.07, 0.05])), 'n'));
    if (mouth > 0.1) S.push(sh(F.ellipsoid(u(at(0.38, 0, -0.2)), u([0.07, 0.1, 0.03 + 0.06 * mouth])), 'o'));
    S.push(sh(F.ellipsoid(u(at(0.3, 0, -0.13)), u([0.16, 0.2, 0.13])), 'm'));
    for (const side of [1, -1]) {
      const base = at(-0.02, 0.22 * side, 0.28), tip = at(-0.06, 0.29 * side, 0.64);
      S.push(sh(F.capsule(u(at(0.04, 0.22 * side, 0.3)), u(at(0.0, 0.27 * side, 0.56)), 0.08 * U, 0.01 * U), 'i'));
      S.push(sh(F.capsule(u(base), u(tip), 0.15 * U, 0.02 * U), 'e', 0.04 * U));
    }
    S.push(sh(F.ellipsoid(u(H), u([0.38, 0.44, 0.38])), 'h', 0.06 * U));
    S.push(sh(F.ellipsoid(u(at(0.05, 0, -0.13)), u([0.32, 0.5, 0.27])), 'h', 0.1 * U));
    if (mugi) {
      const n = [(H[0] + q.chest[0]) / 2, (H[1] + q.chest[1]) / 2, (H[2] + q.chest[2]) / 2 + 0.05];
      S.push(sh(F.ellipsoid(u(n), u([0.3, 0.42, 0.12])), 'k'));
    }
    // Legs and paws.
    for (const k of ['FL', 'FR', 'HL', 'HR']) {
      const L = q[k], hip = [L[0], L[1], L[2]], paw = [L[3], L[4], L[5]];
      S.push(sh(F.ellipsoid(u([paw[0] + 0.05, paw[1], paw[2]]), u([0.15, 0.12, 0.08])), 'p', 0.05 * U));
      S.push(sh(F.capsule(u(hip), u(paw), 0.15 * U, 0.11 * U), 'l', 0.12 * U));
    }
    // The body: ruff, chest, belly and rump, blended into one soft shape.
    S.push(sh(F.ellipsoid(u(q.ruff.slice(0, 3)), u(q.ruff.slice(3))), 'r', 0.15 * U));
    S.push(sh(F.ellipsoid(u(q.chest.slice(0, 3)), u(q.chest.slice(3))), 'b', 0.25 * U));
    const belly = (a, b) => [a[0], a[1], a[2] - 0.16];
    S.push(sh(F.capsule(u(belly(q.rump)), u(belly(q.chest)), 0.36 * U, 0.34 * U), 'u', 0.2 * U));
    S.push(sh(F.ellipsoid(u(q.rump.slice(0, 3)), u(q.rump.slice(3))), 'b', 0.25 * U));
    // The tail: a fluffy plume, thicker toward its pale tuft.
    const t = q.tail, caps = F.chain(u(t.slice(0, 3)), u(t.slice(3, 6)), u(t.slice(6, 9)), 0.13 * U, 0.21 * U, 6);
    caps.forEach((c, i) => S.push(sh(c, i >= 4 ? 'T' : 't', i ? 0.05 * U : 0.12 * U)));

    const eyeCol = F.hex(KA.cast.EYES[cat.eyes] || '#d9a826');
    const eyes = [1, -1].map(s => ({ p: u(at(0.31, 0.17 * s, 0.06)), col: eyeCol, shut: !!shut }));
    return {
      shapes: S, eyes, seed, paint: painter(cat, seed), bound: { z: 1.1 * U, r: 2.4 * U },
      glyph: part => (part === 'n' ? 'v' : part === 'k' ? '=' : part === 'i' ? '*' : part === 'o' ? 'O' : null),
    };
  }

  // The box a cat is drawn in, in game pixels round its feet (fits every pose and direction).
  const BOX = { x0: -40, y0: -64, w: 80, h: 80 };
  function look(cat, pose, heading, detail, mugi) {
    return F.render(model(cat, pose, mugi), BOX, detail, heading);
  }

  return { FRAMES, BOX, look, poseOf };
})();
