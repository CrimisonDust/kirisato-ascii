// The pieces you can build (build.js), as small 3D models printed in characters
// by figure.js, the same way as the cats and travelers. Units are the game's
// plane units: a tile is 32 across.
window.KA = window.KA || {};

KA.buildArt = (() => {
  const F = KA.fig, sh = F.shape, h = F.hex;
  // A box with soft edges: middle c, half sizes r, roundness k.
  const box = (c, r, k = 0.6) => (x, y, z) => {
    const a = Math.abs(x - c[0]) - r[0] + k, b = Math.abs(y - c[1]) - r[1] + k, d = Math.abs(z - c[2]) - r[2] + k;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - k;
  };
  // A four-sided roof: half width r at height z0, coming to a point at z1.
  const roof = (r, z0, z1) => {
    const n = Math.hypot(r, z1 - z0), s = (z1 - z0) / n, c = r / n;
    return (x, y, z) => Math.max((Math.max(Math.abs(x), Math.abs(y)) - r) * s + (z - z0) * c, z0 - z);
  };
  const ring = (R, r, z0) => (x, y, z) => Math.hypot(Math.hypot(x, y) - R, (z - z0) * 0.85) - r;
  const disc = (R, z0, z1) => (x, y, z) => Math.max(Math.hypot(x, y) - R, z - z1, z0 - z);

  const CLOTH = ['#c8553d', '#4f6fa8', '#d9a441', '#8a5a9e'].map(h), STRAW = h('#d8b878'), STRAW2 = h('#b8935a');
  const PETAL = ['#f09ab8', '#f4efe4', '#f2c23e', '#9a86e0'].map(h), LEAF = h('#5f9a4c'), CLAY = h('#b8684a');
  const STONE = h('#c4c5b6'), MOSS = h('#7f9468'), WOOD = h('#dda764'), WOOD2 = h('#b98046'), LIT = h('#ffd878');

  const MODELS = {
    cushion(look) {
      return {
        shapes: [sh(F.ellipsoid([0, 0, 1.6], [9.5, 9.5, 4]), 'c'), sh(F.ellipsoid([0, 0, 1], [15, 15, 3.2]), 's')],
        bound: { z: 2, r: 18 },
        // Woven straw in rings round a coloured middle.
        paint: (part, x, y) => (part === 'c' ? CLOTH[look] : Math.floor(Math.hypot(x, y) / 1.9) % 2 ? STRAW : STRAW2),
      };
    },
    bed(look) {
      return {
        shapes: [sh(ring(25, 4.4, 3.4), 'r'), sh(disc(25, -1, 1.6), 'c')],
        bound: { z: 3, r: 33 },
        // A straw rim round a checked blanket.
        paint: (part, x, y) => {
          if (part === 'r') return Math.floor((Math.atan2(y, x) / Math.PI + 1) * 14) % 2 ? STRAW : STRAW2;
          return (Math.floor((x + 64) / 8) + Math.floor((y + 64) / 8)) % 2 ? CLOTH[look] : F.mix(CLOTH[look], [255, 246, 226], 0.45);
        },
      };
    },
    lantern() {
      return {
        shapes: [
          sh(box([0, 0, 1.5], [9, 9, 2]), 's'), sh(F.capsule([0, 0, 3], [0, 0, 20], 4.4, 3.6), 's'), sh(box([0, 0, 21.5], [8, 8, 1.8]), 's'),
          sh(box([0, 0, 32], [6.5, 6.5, 9.5]), 'w'), sh(roof(11.5, 41, 48), 'm'), sh(F.ellipsoid([0, 0, 49], [2.4, 2.4, 3]), 's'),
        ],
        bound: { z: 25, r: 31 },
        paint: (part, x, y, z) => {
          if (part === 'w') return Math.abs(z - 32) < 8.8 && Math.min(Math.abs(x), Math.abs(y)) < 5.4 ? LIT : STONE;
          return part === 'm' && F.patch(7, x, y, z, 6) > 0.6 ? MOSS : STONE;
        },
      };
    },
    fence(look, joins) {
      const shapes = [sh(F.capsule([0, 0, 0], [0, 0, 24], 3.6, 3.2), 'p')];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b], i) => {
        if (joins & (1 << i)) shapes.push(sh(F.capsule([0, 0, 16], [a * 16, b * 16, 16], 2.6, 2.6), 'r'));
      });
      return { shapes, bound: { z: 12, r: 24 }, paint: part => (part === 'p' ? WOOD2 : WOOD) };
    },
    stones(look) {
      const at = [[-8, -7, 6.5, 5.5], [6, -8, 5, 4.6], [-5, 6, 5, 5.6], [8, 6, 6.8, 5.6]];
      return {
        shapes: at.map(([x, y, a, b]) => sh(F.ellipsoid([x, y, 0], [a, b, 1.7]), 's')), bound: { z: 0, r: 18 },
        paint: (part, x, y) => (F.patch(3 + look, x, y, 0, 5) > 0.66 ? MOSS : STONE),
      };
    },
    pot(look) {
      const shapes = [sh(F.capsule([0, 0, 4], [0, 0, 8], 5.2, 7), 'p'), sh(ring(6.6, 1.4, 12), 'p')];
      [[0, 0, 23], [5, 2, 20], [-5, -1, 20], [1, -6, 19], [-1, 6, 19], [5, -4, 16.5], [-5, 5, 16.5]].forEach(([x, y, z]) => {
        shapes.push(sh(F.ellipsoid([x, y, z], [2.9, 2.9, 2.5]), 'f'));
      });
      shapes.push(sh(F.ellipsoid([0, 0, 16], [6.5, 6.5, 4.5]), 'g'));
      return { shapes, bound: { z: 13, r: 17 }, paint: part => (part === 'p' ? CLAY : part === 'g' ? LEAF : PETAL[look]) };
    },
    yarn(look) {
      return {
        shapes: [sh(F.ellipsoid([0, 0, 6], [7, 7, 6.4]), 'y'), sh(F.capsule([6, 4, 0.8], [14, 1, 0.6], 1.2, 1), 'y'), sh(F.capsule([14, 1, 0.6], [15, 8, 0.6], 1, 1), 'y')],
        bound: { z: 5, r: 18 },
        paint: (part, x, y, z) => F.mix(CLOTH[look], [255, 246, 226], Math.floor((x + y * 0.6 + z * 1.2 + 60) / 2.4) % 2 ? 0.4 : 0.1),
      };
    },
    feather(look) {
      return {
        shapes: [sh(disc(6, -1, 2.4), 'b'), sh(F.capsule([0, 0, 2], [3, -3, 25], 1.5, 1.3), 'b'), sh(F.capsule([3, -3, 25], [8, -1, 19], 0.9, 0.9), 'b'),
          sh(F.ellipsoid([9, 0, 14], [3, 2.4, 6]), 'f'), sh(F.ellipsoid([13, 1, 15], [2.4, 2, 4.6]), 'g')],
        bound: { z: 14, r: 21 },
        paint: part => (part === 'b' ? WOOD : part === 'f' ? CLOTH[look] : PETAL[look]),
      };
    },
    // A rope-wrapped post with a low perch at the side and one on top.
    tower(look) {
      return {
        shapes: [sh(F.capsule([0, 0, 0], [0, 0, 46], 4.4, 4), 'p'), sh(F.capsule([-11, 11, 0], [-11, 11, 20], 3, 3), 'p'),
          sh((x, y, z) => disc(14, 21, 24.5)(x + 11, y - 11, z), 'c'), sh(disc(14.5, 46, 49.5), 'c')],
        bound: { z: 25, r: 36 },
        paint: (part, x, y, z) => (part === 'p' ? (Math.floor(z / 3) % 2 ? STRAW : STRAW2) : z > 48.5 || (z > 23.5 && z < 30) ? CLOTH[look] : WOOD),
      };
    },
    towerMat(look) { return rug(look, 27); },
    // Three posts and a shingled roof, open at the front.
    shelter(look) {
      const shapes = [[-32, -32], [32, -32], [-32, 32]].map(([x, y]) => sh(F.capsule([x, y, 0], [x, y, 50], 3.6, 3.2), 'p'));
      shapes.push(sh(roof(54, 50, 74), 'r'));
      return {
        shapes, bound: { z: 38, r: 88 },
        paint: (part, x, y, z) => (part === 'p' ? WOOD2 : z < 52 ? CLOTH[look] : F.patch(5, x, y, z, 11) > 0.68 ? MOSS : Math.floor(z / 3.2) % 2 ? WOOD : WOOD2),
      };
    },
    shelterMat(look) { return rug(look, 40); },
  };
  // A woven mat with a coloured edge, r across each way.
  function rug(look, r) {
    return {
      shapes: [sh(box([0, 0, 0], [r, r, 1.4]), 'm')], bound: { z: 0, r: r * 1.5 },
      paint: (part, x, y) => (Math.max(Math.abs(x), Math.abs(y)) > r - 5 ? CLOTH[look] : (Math.floor((x + 90) / 5) + Math.floor((y + 90) / 5)) % 2 ? STRAW : STRAW2),
    };
  }
  // Drawn round the piece's middle (a tower round its post), in game pixels.
  const BOXES = {
    cushion: { x0: -28, y0: -24, w: 56, h: 40 }, bed: { x0: -52, y0: -40, w: 104, h: 72 }, lantern: { x0: -28, y0: -64, w: 56, h: 80 },
    fence: { x0: -28, y0: -40, w: 56, h: 56 }, stones: { x0: -28, y0: -16, w: 56, h: 32 }, pot: { x0: -20, y0: -40, w: 40, h: 56 },
    yarn: { x0: -20, y0: -16, w: 40, h: 32 }, feather: { x0: -20, y0: -40, w: 44, h: 48 }, tower: { x0: -40, y0: -80, w: 64, h: 96 }, towerMat: { x0: -60, y0: -32, w: 120, h: 64 },
    shelter: { x0: -116, y0: -152, w: 232, h: 208 }, shelterMat: { x0: -84, y0: -48, w: 168, h: 96 },
  };
  const TURN = { lantern: Math.PI / 4, stones: Math.PI / 2 };
  function look(type, n, joins, detail) {
    return F.render({ seed: 11, ...MODELS[type](n, joins) }, BOXES[type], detail, n * (TURN[type] || 0));
  }
  // A small picture for the build bar, at most w × high pixels, in finer characters than the world.
  const ICON = { bed: 1.5, lantern: 3, pot: 3, feather: 3, tower: 2.5, shelter: 1 };
  function icon(type, n, w, high, font) {
    const b = BOXES[type], k = Math.min(w / b.w, high / b.h), joins = type === 'fence' && n % 2 ? 12 : 3;
    return F.paintCanvas(look(type, n, joins, ICON[type] || 2.5), b.w * k, b.h * k, font);
  }
  return { BOXES, look, icon };
})();
