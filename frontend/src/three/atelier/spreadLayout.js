/**
 * Pure 3D coordinate & geometry layout engine for the Candlelit Atelier table.
 * Tabletop velvet radius = 1.04 m, playable inner radius = 0.88 m, surface y = 0.812 m.
 * Card physical size: width = 0.165 m, height = 0.285 m, thickness = 0.0038 m.
 */

export const TABLE_SURFACE_Y = 0.812;
export const CARD_REST_Y = 0.816;
export const CARD_WIDTH = 0.165;
export const CARD_HEIGHT = 0.285;
export const PLAYABLE_RADIUS = 0.88;

/**
 * Compute collision-free 3D slot transforms on the circular divination table
 * for any of the 12 backend spread definitions.
 *
 * Returns array of:
 *   { index, x, y, z, rotY, scale, overlay, position, positionCn }
 */
export function computeSpreadSlots(spread, { isPortrait = false } = {}) {
  const count = Math.max(1, spread?.card_count || spread?.layout?.length || 1);
  const rawLayout = Array.isArray(spread?.layout) && spread.layout.length
    ? spread.layout
    : [{ x: 50, y: 50 }];

  // Scale cards slightly down for dense spreads (7-card horseshoe, 10-card Celtic Cross)
  let scale = 1.0;
  if (count >= 10) scale = isPortrait ? 0.62 : 0.68;
  else if (count >= 7) scale = isPortrait ? 0.68 : 0.74;
  else if (count >= 5) scale = isPortrait ? 0.74 : 0.82;
  else if (count === 4) scale = isPortrait ? 0.78 : 0.88;
  else if (count === 3) scale = isPortrait ? 0.86 : 0.96;
  else scale = isPortrait ? 1.04 : 1.08;

  // Map normalized [0..100] spread layout onto velvet table XZ extents.
  // Portrait shifts slots slightly toward -Z to leave room for the foreground thumb fan.
  const spanX = count >= 10 ? (isPortrait ? 0.96 : 1.18)
    : count >= 7 ? (isPortrait ? 0.94 : 1.16)
    : count >= 5 ? (isPortrait ? 0.86 : 1.04)
    : (isPortrait ? 0.78 : 0.96);

  const spanZ = count >= 10 ? (isPortrait ? 0.92 : 1.02)
    : count >= 5 ? (isPortrait ? 0.76 : 0.86)
    : (isPortrait ? 0.56 : 0.64);

  const offsetZ = isPortrait ? -0.14 : 0.04;

  // Center raw layout bounding box so every spread stays optically centered on the velvet.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pt of rawLayout) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const rangeX = Math.max(40, maxX - minX);
  const rangeY = Math.max(40, maxY - minY);

  return rawLayout.slice(0, count).map((pt, index) => {
    const nx = (pt.x - midX) / rangeX; // approx [-0.5, 0.5]
    const ny = (pt.y - midY) / rangeY; // approx [-0.5, 0.5], larger y = closer to player (+Z)

    let x = nx * spanX;
    let z = ny * spanZ + offsetZ;

    // Clamp cleanly inside circular velvet playable zone accounting for half card diagonal
    const margin = Math.hypot(CARD_WIDTH * scale * 0.5, CARD_HEIGHT * scale * 0.5);
    const maxR = Math.max(0.18, PLAYABLE_RADIUS - margin * 0.62);
    const dist = Math.hypot(x, z);
    if (dist > maxR) {
      const k = maxR / dist;
      x *= k;
      z *= k;
    }

    const overlay = Boolean(pt.overlay);
    const rotDeg = Number(pt.rotate || 0);
    // Elevate overlay card cleanly above base card to prevent z-fighting & allow click selection
    const y = CARD_REST_Y + (overlay ? 0.014 : 0) + index * 0.00025;

    return {
      index,
      x,
      y,
      z,
      rotY: -(rotDeg * Math.PI) / 180,
      scale,
      overlay,
      position: spread?.positions?.[index] || `Position ${index + 1}`,
      positionCn: spread?.positions_cn?.[index] || spread?.positions?.[index] || `第 ${index + 1} 位`,
    };
  });
}

/**
 * Compute curved 3D card fan transforms for picking cards.
 * - Desktop (landscape): grand curved arc sweeping along the upper/outer table rim (matching dir-a-desktop.png).
 * - Mobile (portrait): ergonomic curved thumb fan in the lower foreground (matching dir-a-mobile.png).
 */
export function computeFanCards(count, { isPortrait = false } = {}) {
  const n = Math.max(1, count);
  const out = [];

  if (isPortrait) {
    // Lower foreground curved fan facing upward & slightly tilted toward camera
    const radius = 0.66;
    const centerZ = 1.02;
    const totalArc = Math.min(1.06, 0.105 * (n - 1));
    for (let i = 0; i < n; i += 1) {
      const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; // [-1, 1]
      const angle = t * (totalArc / 2);
      const x = Math.sin(angle) * radius;
      const z = centerZ - Math.cos(angle) * radius;
      const y = CARD_REST_Y + 0.018 + i * 0.0014;
      out.push({
        index: i,
        x,
        y,
        z,
        rotX: 0.14,
        rotY: -angle,
        rotZ: 0,
        scale: 0.84,
      });
    }
    return out;
  }

  // Desktop: majestic semicircle along the far rim (-Z) of the emerald velvet table
  const radius = 0.80;
  const totalArc = Math.min(2.26, 0.125 * (n - 1));
  for (let i = 0; i < n; i += 1) {
    const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; // [-1, 1]
    const angle = t * (totalArc / 2);
    const x = Math.sin(angle) * radius;
    const z = -Math.cos(angle) * radius + 0.08;
    const y = CARD_REST_Y + 0.006 + i * 0.0009;
    out.push({
      index: i,
      x,
      y,
      z,
      rotX: 0.06,
      rotY: -angle,
      rotZ: 0,
      scale: 0.82,
    });
  }
  return out;
}
