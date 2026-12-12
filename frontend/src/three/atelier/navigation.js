/**
 * Pure room collision & camera navigation math for the octagonal Candlelit Atelier.
 * Octagonal inscribed radius = 3.85 m; walkable inner radius = 3.22 m.
 * Central divination table outer radius = 1.18 m; exclusion radius = 1.56 m.
 */

export const ROOM_WALK_RADIUS = 3.22;
export const TABLE_EXCLUSION_RADIUS = 1.58;

// Solid station footprints (XZ circle obstacles)
export const STATION_OBSTACLES = [
  { x: 0, z: 0, r: TABLE_EXCLUSION_RADIUS },       // Center divination table
  { x: 0, z: -1.46, r: 0.56 },                     // Tarot master chair behind table
  { x: -2.05, z: -1.85, r: 0.68 },                 // NW Armillary pedestal
  { x: 2.05, z: -1.95, r: 0.66 },                  // NE Balance scale pedestal
  { x: 0, z: -3.15, r: 0.92 },                     // Back walnut cabinet
  { x: 2.18, z: 0.25, r: 0.62 },                   // Lectern journal
];

/**
 * Resolve horizontal free-roam movement with sub-stepping so high dt never tunnels.
 */
export function moveInAtelier(pos, dx, dz, out = {}) {
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-6) { out.x = pos.x; out.z = pos.z; return out; }

  const steps = Math.max(1, Math.ceil(dist / 0.12));
  let x = pos.x;
  let z = pos.z;
  const sx = dx / steps;
  const sz = dz / steps;

  for (let i = 0; i < steps; i += 1) {
    x += sx;
    z += sz;

    // Push outside circular station obstacles
    for (let j = 0; j < STATION_OBSTACLES.length; j++) {
      const obs = STATION_OBSTACLES[j];
      const ox = x - obs.x;
      const oz = z - obs.z;
      const d = Math.hypot(ox, oz);
      if (d < obs.r) {
        if (d < 1e-5) {
          z = obs.z + obs.r;
        } else {
          const push = obs.r / d;
          x = obs.x + ox * push;
          z = obs.z + oz * push;
        }
      }
    }

    // Clamp inside octagonal boundary (approximated safely by inscribed walk radius)
    const r = Math.hypot(x, z);
    if (r > ROOM_WALK_RADIUS) {
      const k = ROOM_WALK_RADIUS / r;
      x *= k;
      z *= k;
    }
  }

  out.x = x;
  out.z = z;
  return out;
}

/**
 * Convert local strafe/forward inputs + camera yaw into world XZ displacement.
 */
export function motionDelta(strafe, forward, yaw, distance, out = {}) {
  const len = Math.hypot(strafe, forward);
  if (len < 1e-6 || distance <= 0) { out.x = out.z = 0; return out; }
  const nx = strafe / len;
  const nz = forward / len;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  out.x = (nx * cos - nz * sin) * distance;
  out.z = (-nx * sin - nz * cos) * distance;
  return out;
}

/**
 * Frame-rate independent exponential smoothing factor.
 */
export function dampAlpha(lambda, dt) {
  return 1 - Math.exp(-lambda * Math.max(0, dt));
}
