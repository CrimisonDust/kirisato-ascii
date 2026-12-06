// How the game places art it draws on top of the painted maps, copied by hand
// from its Godot scripts. If the source file changes, the sync flags "rules behind".

// scripts/world/nature.gd  TEXTURES and ANCHORS: [art, anchor x, anchor y] (fractions of the image).
// Used for the few environment_art.json decorations that land on a painted map.
export const NATURE_SOURCE = 'scripts/world/nature.gd';
export const NATURE = {
  branch: ['data/art/boundary/assets/boundaries/obstacles/boundary_fallen_giant_cedar.png', 0.5, 0.9],
  spring: ['data/art/boundary/assets/boundaries/water/boundary_small_waterfall.png', 0.5, 0.9],
  cedar: ['data/art/wave2/assets/nature/nature_cedar_01.png', 0.53, 0.94],
  pine: ['data/art/wave2/assets/nature/nature_pine_01.png', 0.66, 0.92],
  maple_green: ['data/art/wave2/assets/nature/nature_maple_green.png', 0.57, 0.94],
  maple_red: ['data/art/wave2/assets/nature/nature_maple_red.png', 0.60, 0.92],
  bamboo: ['data/art/wave2/assets/nature/nature_bamboo_01.png', 0.52, 0.93],
  fern: ['data/art/wave2/assets/nature/nature_fern_01.png', 0.52, 0.88],
  shrub: ['data/art/wave2/assets/nature/nature_shrub_01.png', 0.52, 0.9],
  rock: ['data/art/wave2/assets/nature/nature_rock_01.png', 0.52, 0.86],
  stones: ['data/art/wave2/assets/terrain/overlay_stepping_stones.png', 0.5, 0.5],
  path_edge: ['data/art/wave2/assets/terrain/overlay_path_edge.png', 0.5, 0.68],
  leaves: ['data/art/wave2/assets/terrain/overlay_leaf_litter.png', 0.5, 0.5],
  border: ['data/art/wave2/assets/terrain/overlay_mossy_border.png', 0.5, 0.84],
};

// scripts/world/scenery.gd: pick-up sites draw a shadow, then resource art from
// nature.gd: { kind: [nature art, height in screen px] }.
export const SCENERY_SOURCE = 'scripts/world/scenery.gd';
export const RESOURCE_ART = { wood: ['branch', 34], stone: ['rock', 34], herbs: ['fern', 42], spring: ['spring', 110] };
// ellipse(Vector2.ZERO, 38, Color("33483f35")) with the default ratio 0.48
export const SITE_SHADOW = { radius: 38, ratio: 0.48, rgba: [0x33, 0x48, 0x3f, 0x35 / 255] };
