// Rules copied by hand from the game. Each number names where it came from,
// so a later sync can tell when the game has changed underneath us.
window.KA = window.KA || {};

KA.rules = {
  // The build these rules were copied from: 0.17's taming and maps together
  // (branch feature-taming-map-ea), ahead of the :8444 test server. The maps come
  // from the same commit.
  source: { version: '0.17.0', protocol: 18, commit: '9fe8b8a' },

  walkSpeed: 130,   // scripts/network/session.gd  WALK_SPEED
  jogSpeed: 190,    // scripts/network/session.gd  JOG_SPEED
  accel: 1100,      // scripts/network/session.gd  velocity.move_toward(input * speed, 1100.0 * delta)
  playerRadius: 12, // scripts/world/clearing.gd  PLAYER_RADIUS
  // Where each player arrives: scripts/network/session.gd _joined, slot 0 and 1.
  arrival: { Yasu: ['shrine_hollow', 'arrival_p1'], Crim: ['shrine_hollow', 'arrival_p2'] },
};

// The game's isometric projection (scripts/world/projection.gd).
KA.iso = {
  toScreen(x, y) { return [x - y, (x + y) * 0.5]; },
  // Turns a screen-space input direction into a ground direction, normalized as Godot does.
  toPlane(dx, dy) {
    const px = dx * 0.5 + dy, py = dy - dx * 0.5, m = Math.hypot(px, py);
    return m > 0 ? [px / m, py / m] : [0, 0];
  },
};

// Godot's Vector2.move_toward.
KA.moveToward = (vx, vy, tx, ty, step) => {
  const dx = tx - vx, dy = ty - vy, d = Math.hypot(dx, dy);
  if (d <= step || d === 0) return [tx, ty];
  return [vx + dx / d * step, vy + dy / d * step];
};
