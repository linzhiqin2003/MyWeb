import { MathUtils } from 'three'
import { CARD_REST_Y } from './spreadLayout.js'

const { lerp, smootherstep } = MathUtils
const center = { x: 0, y: CARD_REST_Y, z: 0, rotX: 0, rotY: 0, scale: 0 }
const stack = Array.from({ length: 22 }, (_, i) => ({ ...center, y: CARD_REST_Y + i * 0.004, scale: 1 }))

const consecrated = stack.map((p, i) => ({ ...p, y: 0.825 + i * 0.004, z: 0.07, scale: 0.78 }))

// Globally nearest remaining pair, with a stable tie-breaker. Store the result
// in *target* order so the instance id is also the Chinese position index.
function matchOrigins(current, targets) {
  const remaining = current.filter(p => p.scale > 0.0001)
  const origins = Array(targets.length).fill(null)
  for (let n = 0; n < targets.length && remaining.length; n++) {
    let distance = Infinity, source = 0, dest = 0
    for (let i = 0; i < remaining.length; i++) {
      const p = remaining[i]
      for (let j = 0; j < targets.length; j++) {
        if (origins[j]) continue
        const d = (p.x - targets[j].x) ** 2 + (p.z - targets[j].z) ** 2
        if (d < distance) { distance = d; source = i; dest = j }
      }
    }
    origins[dest] = remaining.splice(source, 1)[0]
  }
  return origins.map(p => p || center).concat(remaining)
}

function interpolate(out, a, b, t) {
  out.x = lerp(a.x, b.x, t)
  out.y = lerp(a.y, b.y, t)
  out.z = lerp(a.z, b.z, t)
  out.rotX = lerp(a.rotX || 0, b.rotX || 0, t)
  out.rotY = lerp(a.rotY, b.rotY, t)
  out.scale = lerp(a.scale, b.scale, t)
  return out
}

export function createPreviewMorph(fx) {
  let cards = [], origins = [], targets = stack
  let outlines = [], slots = [], definition, elapsed = 0, layoutPending = false
  let gathering = false
  let ringProgress = 0, opacity = 0, oldOpacity = 0, visible = false

  function begin(spread, layout, initial = cards, gatherCount = 0) {
    definition = spread
    gathering = gatherCount > 0
    targets = gathering ? consecrated.slice(0, gatherCount) : layout || stack
    origins = matchOrigins(initial, targets)
    cards = origins.map(p => ({ ...p }))
    // Rings follow a later clock than cards. Freeze their last rendered
    // transforms too, even when interrupted before the new threads appear.
    const current = outlines.map((p, i) => interpolate({}, p, slots[i] || center, ringProgress))
    slots = layout || []
    outlines = matchOrigins(current, slots)
    ringProgress = elapsed = 0
    oldOpacity = opacity
    layoutPending = true
  }

  function tick(dt, reduced) {
    const end = gathering ? 0.83 : 0.52
    elapsed = reduced ? end : Math.min(end, elapsed + dt)
    const glide = smootherstep(elapsed, 0.04, 0.36)
    for (let i = 0; i < cards.length; i++) {
      const t = gathering ? smootherstep(elapsed, 0.16 + i * 0.009, 0.83) : glide
      const a = origins[i], b = targets[i] || center
      const p = interpolate(cards[i], a, b, t)
      const distance = Math.hypot(a.x - b.x, a.z - b.z)
      if (distance > 0.001) p.y += (0.01 + Math.min(0.03, distance * 0.04)) * Math.sin(Math.PI * t)
      if (!a.scale) p.scale = b.scale * smootherstep(t, 0, 0.32)
      if (!b.scale) p.scale = a.scale * (1 - smootherstep(t, 0.66, 1))
    }
    if (elapsed >= (gathering ? 0.83 : 0.36)) cards.length = targets.length

    if (elapsed < 0.08) {
      opacity = oldOpacity * (1 - smootherstep(elapsed, 0, 0.08))
      return
    }
    if (layoutPending) {
      layoutPending = false
      fx.layout(definition, slots)
    }
    ringProgress = smootherstep(elapsed, 0.16, 0.42)
    if (ringProgress === 1) outlines.length = slots.length
    fx.ringCount(outlines.length)
    for (let i = 0; i < outlines.length; i++) {
      fx.slot(i, outlines[i], slots[i] || center, ringProgress, 0.58, false, 0, 0, dt, reduced)
    }
    visible = outlines.length > 0
    fx.trace(smootherstep(elapsed, 0.28, 0.52))
    opacity = 0.87
  }
  return {
    begin, tick,
    get settled() { return !gathering && elapsed === 0.52 },
    get cards() { return cards },
    get visible() { return visible },
    get opacity() { return opacity },
    get shimmer() { return slots.length ? 0.14 + 0.19 * (1 - smootherstep(elapsed, 0, 0.08)) : 0 },
    clear() {
      cards = outlines = slots = []
      opacity = 0
      visible = false
    },
  }
}
