import { Euler, Matrix4, Object3D, Quaternion, Vector3, MathUtils } from 'three'
import { computeSpreadSlots, CARD_HEIGHT, CARD_WIDTH } from './spreadLayout.js'

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const local = new Quaternion()
const { lerp, smootherstep, radToDeg, degToRad } = MathUtils
export const storyEye = [
  { y: 1.82, z: 1.34, pitch: -0.340 },
  { y: 1.90, z: 0.94, pitch: -0.460 },
]

// Use the same physical layout for dealing and preview. Only the latter can
// spend the extra space normally reserved for the player's fan.
export function tableSlots(spread, portrait) {
  const slots = computeSpreadSlots(spread, { isPortrait: portrait })
  const dense = slots.length > 3
  for (const slot of slots) {
    if (portrait) {
      slot.x *= dense ? 0.84 : 0.86
      if (!dense) slot.scale *= 1.78
      slot.z = (slot.z + 0.14) * 0.83 - (dense ? 0.36 : 0.24)
    } else {
      slot.x *= dense ? 0.94 : 0.78
      slot.z = (slot.z - 0.04) * 0.82 + (dense ? 0.005 : 0.125)
      if (!dense) slot.scale *= 1.48
    }
  }
  return slots
}

export function previewSlots(spread, portrait, phone = portrait) {
  const slots = tableSlots(spread, portrait)
  for (const slot of slots) {
    if (portrait && slots.length > 3) slot.z += 0.10
    if (phone && spread.name === 'horseshoe') slot.x *= 1.08
    if (phone && spread.name === 'celtic_cross') slot.scale *= 1.12
    if (slot.overlay) slot.y = slots[0].y + 0.014
  }
  return slots
}

export function previewEnvelope(layouts, phone) {
  const bounds = createEnvelope()
  const pose = new Object3D()
  storyShot(storyEye[Number(phone)], 0, 0, pose.position, pose.quaternion)
  bounds.begin(pose.position, pose.quaternion)
  for (const slots of layouts) for (const slot of slots) {
    pose.position.set(slot.x, slot.y, slot.z)
    pose.rotation.set(0, slot.rotY, 0)
    pose.scale.setScalar(slot.scale * 1.09)
    bounds.card(pose)
  }
  return bounds.result
}

export function storySlots(spread, phone) {
  const slots = computeSpreadSlots(spread)
  const dense = slots.length > 3
  for (const slot of slots) {
    slot.dense = dense
    slot.phone = phone
    slot.under = slot.index === 0 && !!slots[1]?.overlay
    if (dense) {
      slot.x = (phone ? 0 : -0.135) + 0.58 * slot.x
      slot.z = -0.190 + 0.78 * (slot.z - 0.04)
      slot.scale *= 0.69
    } else {
      slot.x = (slot.index - (slots.length - 1) / 2) * (phone ? 0.30 : 0.375)
      slot.z = phone ? -0.240 : -0.215
      slot.y = 0.818
      slot.scale = phone ? 1.28 : 1.42
    }
  }
  return slots
}

// u is the eased lift weight. Reversing the path also puts the undercard
// back beneath the cross before it slides into its original footprint.
export function poseStoryCard(out, slot, u, reversed, echo = 0, from = slot, entry = 1) {
  const dense = slot.dense
  const rise = dense ? smootherstep(u, slot.under ? 0.20 : 0, 0.55) : u
  const travel = dense ? smootherstep(u, 0.36, 0.90) : u
  const turn = dense ? smootherstep(u, 0.53, 1) : u
  const slide = slot.under ? 0.150 * smootherstep(u, 0, 0.20) : 0
  const baseX = lerp(from.x, slot.x, entry)
  const baseZ = lerp(from.z, slot.z, entry)
  const size = lerp(from.scale, slot.scale, entry)
  const angle = slot.rotY * (1 - turn) + (reversed ? Math.PI : 0)
  // Ensemble motion never collects multiple cards in the single hero slot.
  const lift = echo * (1 - rise)
  // Move behind the rearmost row on phones so the centred hero clears it in projection.
  const heroZ = slot.phone ? -0.69 : -0.10
  out.position.set(
    lerp(baseX, dense ? (slot.phone ? 0 : 0.47) : slot.x, travel),
    lerp(lerp(from.y, slot.y, entry), 1.060, rise) + 0.242 * lift,
    lerp(baseZ + slide, dense ? heroZ : slot.z + 0.060, travel) + 0.060 * lift,
  )
  out.scale.setScalar(lerp(size, dense ? 1.40 : slot.scale + 0.22, turn) + 0.22 * lift)
  local.setFromAxisAngle(Y, angle)
  out.quaternion.setFromAxisAngle(X, 0.90 * (turn + lift)).multiply(local)
  return out
}

// Accumulate perspective slopes, not a world AABB of the entire arc. Including
// all eight corners accounts for the physical thickness of the gold edge.
export function createEnvelope() {
  const view = new Matrix4(), point = new Vector3()
  const result = { minY: Infinity, maxY: -Infinity, maxX: 0 }
  function include() {
    point.applyMatrix4(view)
    const depth = Math.max(0.001, -point.z)
    result.maxX = Math.max(result.maxX, Math.abs(point.x) / depth)
    result.minY = Math.min(result.minY, point.y / depth)
    result.maxY = Math.max(result.maxY, point.y / depth)
  }
  function box(x0, y0, z0, x1, y1, z1) {
    for (let i = 0; i < 8; i++) {
      point.set(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0)
      include()
    }
  }
  function begin(position, quaternion, master = true) {
    view.makeRotationFromQuaternion(quaternion).setPosition(position).invert()
    result.minY = Infinity
    result.maxY = -Infinity
    result.maxX = 0
    // Hat brim, glasses, breathing and the full nod range of Master_Head.
    if (master) box(-0.39, 1.02, -1.85, 0.39, 1.68, -1.00)
  }
  function card(mesh) {
    for (let i = 0; i < 8; i++) {
      point.set((i & 1 ? 0.5 : -0.5) * CARD_WIDTH, i & 2 ? 0.0019 : -0.0019,
        (i & 4 ? 0.5 : -0.5) * CARD_HEIGHT)
      point.multiplyScalar(mesh.scale.x).applyQuaternion(mesh.quaternion).add(mesh.position)
      include()
    }
  }
  function instance(matrix) {
    for (let i = 0; i < 8; i++) {
      point.set((i & 1 ? 0.5 : -0.5) * CARD_WIDTH, i & 2 ? 0.0019 : -0.0019,
        (i & 4 ? 0.5 : -0.5) * CARD_HEIGHT)
      point.applyMatrix4(matrix)
      include()
    }
  }
  // Bound the complete tilted circle with a circumscribed 24-gon.
  function dial(matrix) {
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12
      point.set(1.009 * Math.cos(angle), 0, 1.009 * Math.sin(angle)).applyMatrix4(matrix)
      include()
    }
  }
  return { begin, box, card, instance, dial, result }
}

export function storyRailX(cardX, width) {
  const strength = width < 500 ? 0 : width < 1024 ? 0.45 : 1
  return MathUtils.clamp(cardX * 0.16, -0.06, 0.06) * strength
}

const shotAngles = new Euler(0, 0, 0, 'YXZ')
export function storyShot(eye, x, push, position, rotation) {
  position.set(x, eye.y, eye.z - 0.08 * push)
  rotation.setFromEuler(shotAngles.set(eye.pitch + 0.025 * push, -x * 0.032, 0))
}

export function prepareStoryEnvelope(slots, phone, width) {
  const eye = storyEye[Number(phone)]
  const views = []
  const sample = new Object3D()
  const position = new Vector3(), rotation = new Quaternion()
  const bounds = { minY: Infinity, maxY: -Infinity, maxX: 0 }
  const rail = slots.map(slot => storyRailX(slot.x, width))
  // The extremes bound every intermediate dolly. Include interrupted cuts
  // from the finale too, when the new card may already be rising.
  const stops = new Set([0, Math.min(...rail), Math.max(...rail)])
  for (const x of stops) for (const push of [0, 1]) {
    storyShot(eye, x, push, position, rotation)
    const view = createEnvelope()
    view.begin(position, rotation)
    views.push(view)
  }
  // Share each sampled pose across stops. During a normal ceremony charge
  // at most one slot to a frame; a journal replay can finish synchronously.
  let index = 0
  function advance() {
    const slot = slots[index++]
    for (let i = -1; i <= 32; i++) {
      poseStoryCard(sample, slot, Math.max(0, i) / 32, false, i === -1 ? 0.20 : 0)
      for (const view of views) view.card(sample)
    }
    if (index < slots.length) return null
    for (const { result } of views) {
      bounds.maxX = Math.max(bounds.maxX, result.maxX)
      bounds.minY = Math.min(bounds.minY, result.minY)
      bounds.maxY = Math.max(bounds.maxY, result.maxY)
    }
    return bounds
  }
  return advance
}

export function storyEnvelope(slots, phone, width = phone ? 390 : 1280) {
  const advance = prepareStoryEnvelope(slots, phone, width)
  let bounds
  do { bounds = advance() } while (!bounds)
  return bounds
}

export function solveStoryFrame(bounds, width, height, dialogueTop, topSafeBoundary, out = {}) {
  const phone = width < 500
  const bottom = (dialogueTop > 0 ? dialogueTop : height - (phone ? 182 : 218)) - 21
  const top = Math.min(topSafeBoundary || (phone ? 66 : 80), bottom - 1)
  const f = Math.min((width / 2 - 18) / bounds.maxX, (bottom - top) / (bounds.maxY - bounds.minY))
  const cy = (top + bottom + f * (bounds.maxY + bounds.minY)) / 2
  out.fov = radToDeg(2 * Math.atan(height / (2 * f)))
  out.offset = height / 2 - cy
  out.top = top
  out.bottom = bottom
  return out
}

// A changing viewport, dialogue or moving camera can temporarily invalidate a
// smooth interpolation. Project the proposed framing back into the safe range.
export function constrainFrame(bounds, width, height, top, topSafe, fov, offset, out) {
  solveStoryFrame(bounds, width, height, top, topSafe, out)
  out.fov = Math.max(fov, out.fov)
  const f = height / (2 * Math.tan(degToRad(out.fov / 2)))
  const cy = Math.max(out.top + f * bounds.maxY, Math.min(height / 2 - offset, out.bottom + f * bounds.minY))
  out.offset = height / 2 - cy
}
