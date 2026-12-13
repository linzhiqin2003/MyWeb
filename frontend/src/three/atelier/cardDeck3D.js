import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { CardTextureCache } from './cardTextures.js'
import { computeFanCards, TABLE_SURFACE_Y, CARD_WIDTH, CARD_HEIGHT } from './spreadLayout.js'
import { createCardShadowMaterial } from './shaders.js'
import { dampAlpha } from './navigation.js'
import { tableSlots, previewSlots, previewEnvelope, prepareStoryEnvelope, storySlots, poseStoryCard } from './storyFraming.js'
import { createInvocationEffects } from './invocationEffects.js'
import { createPreviewMorph } from './previewMorph.js'
import { createDeckEffects, createReadingThreads } from './deckEffects.js'
import { CROSS_SLIDE, FLIP_TIME, orbitPhase, SPLIT_START, ORBIT_START } from './ceremony.js'

const { smootherstep } = T.MathUtils
const PI = Math.PI
const ease = t => t * t * (3 - 2 * t)
const clamp = x => Math.max(0, Math.min(1, x))
const mix = (a, b, t) => a + (b - a) * t
const preview = { card_count: 3, layout: [{ x: 20, y: 50 }, { x: 50, y: 50 }, { x: 80, y: 50 }] }

// GLTFLoader splits Blender's three material slots into separate primitives.
// Preserve the authored UVs and merge once in material order for the entire pool.
function sharedCard(model, cache) {
  const parts = {}
  model.traverse(obj => { if (obj.isMesh) parts[obj.material.name] = obj })
  const { CardFront, CardBack, CardGoldEdge } = parts
  const geometry = mergeGeometries([CardFront.geometry, CardBack.geometry, CardGoldEdge.geometry], true)
  const back = CardBack.material
  back.map = cache.getBack()
  back.emissiveMap = back.map
  back.emissive.setScalar(0.28)
  const front = CardFront.material
  front.emissive.setScalar(0.54)
  front.roughness = 0.83
  const edge = CardGoldEdge.material
  return { geometry, back, front, edge }
}

export function createCardDeck({ scene, model, audio, maxAniso, upload, ceremony, cue }) {
  const cache = new CardTextureCache({ maxAniso, upload })
  const { geometry, front, back, edge } = sharedCard(model, cache)
  front.map = front.emissiveMap = back.map
  // A revealed card never rolls past edge-on during the invocation. Cull
  // the back material group on the CPU before submitting the lifted spread.
  const hiddenBack = new T.MeshBasicMaterial({ visible: false })
  const fan = new T.InstancedMesh(geometry, [front, back, edge], 22)
  fan.frustumCulled = false
  fan.boundingSphere = new T.Sphere(new T.Vector3(0, 0.94, 0), 1.25)
  fan.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const shadowPlane = new T.PlaneGeometry(1, 1).rotateX(-PI / 2)
  const shadowData = new T.InstancedBufferAttribute(new Float32Array(34 * 4), 4).setUsage(T.DynamicDrawUsage)
  shadowPlane.setAttribute('aShadow', shadowData)
  const shade = new T.InstancedMesh(shadowPlane, createCardShadowMaterial(), 34)
  const shadowMatrix = new T.Matrix4()
  shade.frustumCulled = false
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const tmp = new T.Object3D()
  const fx = createDeckEffects(scene)
  const sky = createInvocationEffects(scene)
  let invocation = null, tier = 'high', waiting = false, surge = null
  const morph = createPreviewMorph(fx)
  const instance = new T.Matrix4()
  const projected = new T.Vector3()
  const previews = new Map()
  let catalog = [], union = null, gathering = false
  const pool = [], pickables = []
  const flat = new T.Quaternion(), radial = new T.Quaternion(), orbitTilt = new T.Quaternion()
  const xAxis = new T.Vector3(1, 0, 0), yAxis = new T.Vector3(0, 1, 0)
  const zAxis = new T.Vector3(0, 0, 1)
  const reverse = new T.Quaternion().setFromAxisAngle(zAxis, PI)
  orbitTilt.setFromAxisAngle(xAxis, 0.175)
  const live = { shimmer: 0, mesh: null, weight: 0, hover: null }
  const lifts = new Float32Array(22)
  const sources = new Int8Array(22)
  const selection = { kind: '', index: 0 }
  scene.add(fan, shade)

  function makeCard() {
    const face = front.clone()
    const glint = edge.clone()
    const sweep = { value: -1 }, rim = new T.Vector2()
    glint.onBeforeCompile = shader => {
      shader.uniforms.uSweep = sweep
      shader.uniforms.uRim = { value: rim }
      shader.vertexShader = 'varying float vEdge; varying vec2 vRim;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vEdge = position.z / 0.285 + 0.5; vRim=position.xz;')
      shader.fragmentShader = 'uniform float uSweep; varying float vEdge; uniform vec2 uRim; varying vec2 vRim;\n' + shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight += vec3(1.,.63,.18)*uRim.y*(.7+4.*pow(max(0.,cos(atan(vRim.y,vRim.x)-uRim.x)),5.)); outgoingLight += vec3(1.0,0.63,0.18) * 2.0 * (1.0-smoothstep(0.0,0.16,abs(vEdge-uSweep)));\n#include <opaque_fragment>')
    }
    // At grazing angles the physical gold leaf is only a fraction of a
    // pixel. Carry the same rotating highlight 2mm onto the printed face.
    face.onBeforeCompile = shader => {
      shader.uniforms.uRim = { value: rim }
      shader.vertexShader = 'varying vec2 vRim;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n vRim=position.xz;')
      shader.fragmentShader = 'uniform vec2 uRim; varying vec2 vRim;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
        float border=min(.0825-abs(vRim.x),.1425-abs(vRim.y));
        float wave=pow(max(0.,cos(atan(vRim.y,vRim.x)-uRim.x)),5.);
        outgoingLight+=vec3(1.,.54,.14)*uRim.y*(.48+3.*wave)*(1.-smoothstep(.0006,.003,border));
        #include <opaque_fragment>`)
    }
    const mesh = new T.Mesh(geometry, [face, back, glint])
    mesh.visible = false
    scene.add(mesh)
    return { mesh, face, glint, sweep, rim, source: -1, start: new T.Vector3(), scale: 1, yaw: 0,
      action: '', t: 0, duration: 1, reversed: false, shown: false }
  }
  const single = makeCard()
  for (let i = 0; i < 10; i++) pool.push(makeCard())
  const clarifier = makeCard()
  clarifier.mesh.name = 'Clarifier'
  const shoe = new T.InstancedMesh(geometry,[front,back,edge],6)
  shoe.name = 'RemainingDeck'
  shoe.frustumCulled = shoe.visible = false
  scene.add(shoe)
  const threads = createReadingThreads(scene)
  const all = [...pool, single, clarifier]
  let group = [], groupTargets = [], extraTargets = [], extraTime = 0
  function showClarifier({card, card_indices}, animated) {
    faceUp(clarifier,card,card.reversed,false)
    extraTime = animated ? 0 : 1
    extraTargets = card_indices.slice(0,2)
    if (animated) audio.playDealCard()
  }
  function startClarifier(card, target) {
    faceUp(clarifier, card, false, false)
    extraTargets = target
    extraTime = 0
    surge = { time: 0, confirmed: false }
  }
  function confirmClarifier(result) {
    if (!surge) return
    if (!result) {
      surge = null
      shoe.visible = clarifier.mesh.visible = clarifier.shown = false
      threads.hide()
      return
    }
    faceUp(clarifier, result.card, result.card.reversed, false)
    extraTargets = result.card_indices
    surge.confirmed = true
  }
  function tickClarifier(dt, reduced) {
    const before = extraTime
    if (surge) {
      const last = surge.time
      surge.time = reduced ? (surge.confirmed ? 3 : 2.04) : Math.min(surge.confirmed ? 3 : 2.04, last+dt)
      if (last<1.35 && surge.time>=1.35 && !reduced) audio.playDealCard()
      if (last<2.18 && surge.time>=2.18 && !reduced) cue?.('glint')
      if (last<2.92 && surge.time>=2.92 && !reduced) audio.playLanding?.()
      extraTime = clamp((surge.time-1.35)/1.65)
    } else extraTime = reduced ? 1 : Math.min(1,extraTime+dt/1.65)
    const t=extraTime, travel=smootherstep(t,0,.88), flip=smootherstep(t,.42,.92)
    const card = clarifier.mesh
    const startX = phone ? -.26 : -.57
    const endX = phone ? 0 : .37
    const endZ = story.length > 3 ? .445 : .225
    const fanOut = surge ? smootherstep(surge.time,.35,.85) : 1
    shoe.visible = t<.76 && fanOut>0
    if (shoe.visible) for (let i=0;i<6;i++) {
      const offset = i-2.5
      tmp.position.set(startX+offset*.042*fanOut,.819+.004*i,endZ-.04+.004*offset*offset)
      tmp.rotation.set(0,-offset*.18*fanOut,PI)
      tmp.scale.setScalar(.82*fanOut*(1-smootherstep(t,.38,.76)))
      tmp.updateMatrix()
      shoe.setMatrixAt(i,tmp.matrix)
    }
    shoe.instanceMatrix.needsUpdate=shoe.visible
    const arc = Math.sin(PI*t)
    card.visible = !surge || surge.time>=.85
    card.position.set(mix(startX+.02,endX,travel),mix(.846,.822,travel)+.245*arc,endZ-.04*(1-travel)-.092*arc)
    card.scale.setScalar(mix(.82,phone ? .92 : 1.02,travel))
    card.quaternion.setFromAxisAngle(yAxis,mix(-.07,clarifier.reversed?PI:0,flip))
      .multiply(flat.setFromAxisAngle(zAxis,PI*(1-flip)))
    card.updateMatrix()
    if (card.visible) shadow(card)
    if (before<.73 && t>=.73 && !reduced) {
      fx.emit(card, clock)
      audio.playRevealChime(clarifier.reversed)
    }
    threads.tick(card.visible && (surge || t>.69) ? card : null,extraTargets,pool,clock,true)
  }
  let station = 'overview', phase = '', mobile = false, spread = preview
  let crossing = -1, under = -1, slideTime = 0
  let slots = [], arc = [], count = 0, hover = -1, returning = null
  let shuffle = -1, clock = 0, pitch = 0, yaw = 0, yawGoal = 0, pitchGoal = 0
  let singleTarget = null, spotlight = -1, ensembleLift = false, phone = false
  let story = [], envelope, envelopeWidth, advanceBounds, entryTime = 0, lead = 0, echo = 0, lastChime = -10
  let lastUndertone = -10, motion = 0
  let dealt = false, unveiled = false, disposed = false, focusIndex = -1
  let pondering = false, ponderWeight = 0, ponderPhase = 0
  const starts = new Float32Array(10)
  const hoverPoint = new T.Vector3()
  const spotWeights = new Float32Array(10)

  function setSpreads(spreads) {
    catalog = spreads
    previews.clear()
    for (const item of spreads) previews.set(item, previewSlots(item, mobile, phone))
    union = null
  }

  function previewSpread(definition) {
    spread = definition
    phase = 'select'
    if (!previews.has(spread)) {
      previews.set(spread, previewSlots(spread, mobile, phone))
      union = null
    }
    morph.begin(spread, previews.get(spread))
  }

  function layout(portrait, narrow = portrait) {
    const changed = mobile !== portrait || phone !== narrow
    phone = narrow
    mobile = portrait
    arc = computeFanCards(mobile ? 15 : 22, { isPortrait: mobile })
    for (const f of arc) {
      if (mobile) {
        f.z += 0.087
        f.scale = 1.16
        f.y += 0.014
      } else {
        f.y += 0.006
        f.x *= 1.08
        f.scale = 0.92
      }
    }
    slots = tableSlots(spread, mobile)
    crossing = slots.findIndex(slot => slot.overlay)
    under = crossing < 0 ? -1 : slots.findIndex(slot =>
      !slot.overlay && slot.x === slots[crossing].x && slot.z === slots[crossing].z)
    story = storySlots(spread, phone)
    envelope = advanceBounds = null
    if (changed) setSpreads(catalog)
    if (invocation) sky.configure(invocation.plan, mobile, tier)
    if (phase === 'select') {
      if (changed) previewSpread(spread)
    } else if (gathering) {
      if (changed) morph.begin(spread, null, undefined, arc.length)
    } else if (phase !== 'question') fx.layout(spread, slots)
    // Remap occupied fan indices when rotating from desktop to a narrower fan.
    sources.fill(0)
    for (let i = 0; i < count; i++) {
      let index = pool[i].source % arc.length
      if (index < 0) continue
      while (sources[index]) index = (index + 1) % arc.length
      sources[index] = 1
      pool[i].source = index
    }
    if (returning) {
      returning.source %= arc.length
      while (sources[returning.source]) returning.source = (returning.source + 1) % arc.length
      sources[returning.source] = 1
    }
    if (station === 'daily') singleTarget = [-1.91, 1.52, -1.38, 0.29, mobile ? 1.22 : 1.38]
    if (station === 'yesno') singleTarget = mobile ? [1.86, 1.13, -1.55, -0.22, 1.06] : [1.56, 1.37, -1.67, -0.21, 1.34]
    if (station === 'codex') singleTarget = mobile ? [0, 1.82, -2.01, 0, 1.75] : [0, 1.57, -1.96, 0, 2.02]
  }

  function faceUp(item, card, reversed, animated) {
    item.face.map = item.face.emissiveMap = cache.getFace(card.img)
    item.reversed = reversed
    item.shown = true
    if (animated) {
      item.action = 'flip'
      item.duration = item === single ? 0.70 : FLIP_TIME
      item.t = 0
      item.delay = 0
    }
  }

  function reset() {
    sky.hide()
    invocation = surge = null
    waiting = false
    morph.clear()
    gathering = false
    back.emissive.setScalar(0.28)
    live.shimmer = 0
    count = slideTime = 0
    hover = shuffle = spotlight = -1
    ensembleLift = false
    lastUndertone = lastChime = -10
    spotWeights.fill(0)
    starts.fill(0)
    returning = null
    lifts.fill(0)
    live.mesh = live.hover = null
    live.weight = entryTime = echo = 0
    focusIndex = -1
    dealt = unveiled = false
    pondering = false
    ponderWeight = ponderPhase = 0
    group = groupTargets = extraTargets = []
    shoe.visible = false
    threads.hide()
    fx.cancel()
    for (const item of all) {
      item.mesh.material[1] = back
      item.rim.set(0,0)
      item.sweep.value = -1
      item.shown = item.reversed = false
      item.source = -1
      item.delay = 0
      item.mesh.visible = false
      item.action = ''
      item.face.map = item.face.emissiveMap = back.map
      item.face.emissive.setScalar(0.54)
      item.mesh.material[2] = edge
    }
  }

  function setStation(next, portrait = mobile, narrow = portrait) {
    const entering = station === 'overview' && next === 'ritual'
    reset()
    station = next
    phase = next === 'ritual' ? 'question' : ''
    spread = preview
    singleTarget = null
    layout(portrait, narrow)
    if (phase === 'question') morph.begin(spread, null, entering ? arc : undefined)
  }

  function setRitualState(next, definition) {
    const previewing = phase === 'select' || phase === 'question'
    if (next === 'question' || next === 'select') {
      // A new reading releases the dealt pool once. Edits and browsing
      // never destroy the live origins of an interrupted morph.
      if (!previewing) reset()
      if (next === 'select') previewSpread(definition || preview)
      else if (phase !== 'question') {
        phase = next
        morph.begin(spread, null)
      }
      return
    }
    if (phase === 'shuffle' && next !== 'shuffle') shuffle = -1
    if (next === 'reading') {
      entryTime = invocation ? .78 : 0
      if (invocation) {
        invocation = null
        sky.hide()
      }
    }
    if (next === 'reveal' || next === 'reading') focusIndex = -1
    phase = next
    if (previewing || gathering || (definition && definition !== spread)) {
      spread = definition || spread
      gathering = next === 'shuffle' && previewing
      layout(mobile, phone)
      if (gathering) morph.begin(spread, null, undefined, arc.length)
      else fx.trace(0)
    }
    hover = -1
  }

  function flight(item, action, duration) {
    item.action = action
    item.duration = duration
    item.t = 0
    item.start.copy(item.mesh.position)
    item.yaw = item.mesh.rotation.y
    item.scale = item.mesh.scale.x
  }
  function placeCard(index, card) {
    if (count >= slots.length || !arc[index] || sources[index] || shuffle >= 0) return false
    if (returning) { sources[returning.source] = 0; returning = null }
    const item = pool[count++]
    const f = arc[index]
    if (card?.img) cache.getFace(card.img)
    item.source = index
    item.mesh.material[2] = item.glint
    focusIndex = count - 1
    sources[index] = 1
    hover = -1
    item.mesh.position.set(f.x, f.y + lifts[index] * 0.045, f.z)
    item.mesh.rotation.set(0, f.rotY, PI, 'YXZ')
    item.mesh.scale.setScalar(f.scale)
    flight(item, 'deal', 0.48)
    audio.playDealCard()
    return true
  }
  function undoCard(index) {
    if (index < 0 || index >= count) return
    if (returning) sources[returning.source] = 0
    group = groupTargets = extraTargets = []
    shoe.visible = false
    threads.hide()
    fx.cancel()
    focusIndex = -1
    returning = pool.splice(index, 1)[0]
    pool.splice(--count, 0, returning)
    flight(returning, 'undo', 0.42)
    for (let i = index; i < count; i++) flight(pool[i], 'deal', 0.35)
    audio.playDealCard()
  }
  function replayJournalReading(definition, cards) {
    reset()
    phase = 'reading'
    spread = definition
    layout(mobile, phone)
    entryTime = 0.78
    fx.trace(1)
    count = Math.min(cards.length, slots.length)
    for (let i = 0; i < count; i++) faceUp(pool[i], cards[i], cards[i].reversed, false)
  }
  function setSingle(card, reversed = false, animate = true) {
    single.mesh.visible = true
    if (!card) {
      single.action = ''
      single.shown = single.reversed = false
      return
    }
    const inspect = station === 'codex'
    faceUp(single, card, reversed, animate && !inspect)
    if (inspect) {
      yaw = pitch = yawGoal = pitchGoal = 0
      single.action = 'inspect'
      single.duration = 0.76
      single.t = 0
      if (animate) audio.playDealCard()
    }
  }
  function advance(item, dt, reduced) {
    if (!item.action) return 1
    if (!reduced && item.delay > 0) {
      item.delay -= dt
      if (item.delay > 0) return 0
      dt = -item.delay
    }
    item.t = reduced ? 1 : clamp(item.t + dt / item.duration)
    if (item.t === 1) {
      if (item.action === 'undo') {
        sources[item.source] = 0
        returning = null
      }
      item.mesh.material[2] = edge
      item.action = ''
    }
    return ease(item.t)
  }
  function shadow(card, spot = 0) {
    // Support along a unit axis equals the sum of absolute projected half-edges:
    // exactly the extrema of all eight transformed corners, without allocations.
    const m = card.matrix.elements
    const scale = card.scale.x
    if (scale < 0.001) return
    const w = CARD_WIDTH / 2, l = CARD_HEIGHT / 2, d = 0.0019
    const height = Math.max(0, m[13] - TABLE_SURFACE_Y)
    const vertical = Math.abs(m[1]) * w + Math.abs(m[5]) * d + Math.abs(m[9]) * l
    const near = Math.max(0, height - vertical)
    const tilt = 1 - Math.min(1, Math.abs(m[5]) / scale)
    const softness = 0.007 + Math.min(0.085, 0.28 * near + 0.09 * height + 0.022 * tilt)
    const opacity = 0.58 / (1 + 7 * near + 2 * height + 1.4 * tilt)
    // Orient the footprint along the projected long edge. It remains defined
    // throughout the Z-axis flip, even when the short edge is exactly vertical.
    const len = Math.sqrt(m[8] * m[8] + m[10] * m[10])
    const sin = len > 1e-6 ? m[8] / len : 0
    const cos = len > 1e-6 ? m[10] / len : 1
    const halfX = Math.abs(m[0] * cos - m[2] * sin) * w + Math.abs(m[4] * cos - m[6] * sin) * d
    const halfZ = len * l + Math.abs(m[0] * sin + m[2] * cos) * w + Math.abs(m[4] * sin + m[6] * cos) * d
    const sx = 2 * (halfX + softness), sz = 2 * (halfZ + softness)
    // Broad pool at (0,1.86,.10); keep the moving face light under 34mm.
    const poolCast = Math.min(0.105, 0.34 * height / Math.max(0.4, 1.86 - m[13]))
    const rim = Math.min(0.034, height * 0.15) * spot / scale
    const x = m[12] * (1 + poolCast) - m[4] * rim
    const z = m[14] + (m[14] - 0.10) * poolCast - m[6] * rim
    shadowMatrix.set(cos * sx, 0, sin * sz, x,
      0, 1, 0, TABLE_SURFACE_Y + 0.001,
      -sin * sx, 0, cos * sz, z,
      0, 0, 0, 1)
    shadowData.setXYZW(shade.count, opacity, softness, halfX, halfZ)
    shade.setMatrixAt(shade.count++, shadowMatrix)
  }
  function tickPreview(dt, reduced) {
    morph.tick(dt, reduced)
    live.shimmer = morph.shimmer
    const activePonder = pondering && phase === 'question'
    ponderWeight = reduced ? 0
      : mix(ponderWeight, activePonder ? 1 : 0, dampAlpha(activePonder ? 5.5 : 8.5, dt))
    if (ponderWeight < 0.001 && !activePonder) ponderWeight = 0
    if (ponderWeight > 0) ponderPhase += dt * 2.6
    const breath = ponderWeight > 0 ? 0.5 - 0.5 * Math.cos(ponderPhase) : 0
    const intensity = phase === 'select' ? 0.105 : 0.28 + 0.16 * ponderWeight * breath
    back.emissive.setScalar(mix(back.emissive.r, intensity, reduced || (morph.settled && !ponderWeight) ? 1 : dampAlpha(13, dt)))
    const cards = morph.cards
    let n = 0
    const baseLift = ponderWeight * (0.006 + 0.011 * breath)
    const stackExpand = ponderWeight * 0.00055 * breath
    const pitchLift = ponderWeight * 0.024 * breath
    for (let i = 0; i < cards.length; i++) {
      const p = cards[i]
      if (p.scale < 0.001) continue
      const lift = baseLift + i * stackExpand
      tmp.position.set(p.x, p.y + lift, p.z)
      tmp.rotation.set((p.rotX || 0) + pitchLift, p.rotY, PI, 'YXZ')
      tmp.scale.setScalar(p.scale)
      tmp.updateMatrix()
      fan.userData.indices[n] = i < spread.card_count ? i : -1
      fan.setMatrixAt(n++, tmp.matrix)
      // A resting pile casts one contact shade, not 22 superimposed ones.
      if (cards.length <= 10 || i === 0 || Math.abs(p.x) + Math.abs(p.z) > 0.001) shadow(tmp)
    }
    fan.count = n
    fan.instanceMatrix.needsUpdate = true
  }

  function tickFan(dt, reduced) {
    let n = 0
    const orbit = shuffle >= 0
    const time = (ceremony ? ceremony.time : shuffle) - ORBIT_START
    const radius = mobile ? 0.325 : 0.49
    const phaseAngle = orbitPhase(time, mobile)
    const cutTime = time + ORBIT_START
    const split = smootherstep(cutTime, SPLIT_START, 2.36) * (1 - smootherstep(cutTime, 2.68, ORBIT_START))
    const packet = Math.ceil(arc.length / 2)
    if (orbit && !ceremony) shuffle += dt
    if (orbit && !reduced && dt > 0) {
      // Angular speed through the orbit and the representative outer edge
      // travelling back to the fan. One brush per group, never per instance.
      const sweep = radius * (phaseAngle - orbitPhase(time - dt, mobile))
      const unwind = smootherstep(time, 1.36, 1.75) - smootherstep(time - dt, 1.36, 1.75)
      motion = (0.31 * sweep + 0.15 * unwind) / dt
    }
    live.hover = null
    for (let i = 0; i < arc.length; i++) {
      if (sources[i]) continue
      const f = arc[i]
      lifts[i] += ((hover === i ? 1 : 0) - lifts[i]) * (reduced ? 1 : dampAlpha(16, dt))
      const lift = lifts[i]
      let x = f.x, y = f.y + lift * 0.045, z = f.z, angle = f.rotY, scale = f.scale
      if (i === hover) live.hover = hoverPoint.set(x, y, z)
      tmp.rotation.set(f.rotX + lift * 0.19, angle, PI, 'YXZ')
      if (orbit && !reduced && time < 0) {
        // Preserve each packet's thickness and the original instance order.
        const sign = i < packet ? -1 : 1
        x = sign * split * (mobile ? 0.166 : 0.22)
        y = 0.825 + i * 0.004 + split * (0.094 + sign * 0.026)
        z = 0.07 + sign * split * 0.046
        scale = 0.78
        tmp.rotation.set(0, -sign * 0.17 * split, PI, 'YXZ')
      } else if (orbit && !reduced) {
        const theta = 2 * PI * i / arc.length + phaseAngle
        const wave = smootherstep(time, i * 0.012, 0.42)
        const settle = smootherstep(time, 1.3 + 0.14 * i / arc.length, 1.75)
        const side = Math.sin(theta) * radius
        x = mix(mix(0, radius * Math.cos(theta), wave), x, settle)
        y = mix(mix(0.825 + i * 0.004, 1.10 - side * Math.sin(0.175), wave), y, settle)
        z = mix(mix(0.07, -0.08 + side * Math.cos(0.175), wave), z, settle)
        scale = mix(mix(0.78, mobile ? 0.50 : 0.62, wave), scale, settle)
        flat.copy(tmp.quaternion)
        radial.setFromAxisAngle(yAxis, PI / 2 - theta).premultiply(orbitTilt).multiply(reverse)
        tmp.quaternion.copy(reverse).slerp(radial, wave).slerp(flat, settle)
      } else if (phase === 'reading' || invocation) {
        const retreat = invocation ? invocation.retreat : smootherstep(entryTime, 0.13 * i / arc.length, 0.42)
        scale *= 1 - retreat
        x *= 1 - retreat * 0.35
        z += retreat * (mobile && !invocation ? .22 : -.20)
        y += Math.sin(retreat * PI) * 0.055
      }
      tmp.position.set(x, y, z)
      tmp.scale.setScalar(scale)
      tmp.updateMatrix()
      fan.userData.indices[n] = i
      fan.setMatrixAt(n++, tmp.matrix)
      shadow(tmp)
    }
    fan.count = n
    fan.instanceMatrix.needsUpdate = true
  }
  fan.userData.indices = new Int8Array(22)

  function tickSlot(item, slot, dt, reduced, index, entry) {
    const { mesh, action } = item
    const previous = item.t * FLIP_TIME
    const t = advance(item, dt, reduced)
    const arcHeight = Math.sin(PI * t)
    let x = slot.x, y = slot.y, z = slot.z, angle = slot.rotY, size = slot.scale
    if (index === crossing && slideTime > 0) {
      // The empty diagonal between the right and lower arms of the cross.
      const slide = smootherstep(slideTime, 0, CROSS_SLIDE) * size
      x += 0.28 * slide
      z += 0.33 * slide
    }
    let flip = item.shown ? 0 : PI
    if (action === 'deal' || action === 'undo') {
      x = mix(item.start.x, x, t)
      y = mix(item.start.y, y, t) + arcHeight * 0.19
      z = mix(item.start.z, z, t)
      angle = mix(item.yaw, angle, t) + arcHeight * 0.23
      size = mix(item.scale, size, t)
      item.sweep.value = 1.32 * t - 0.16
      if (action === 'deal' && !item.action) {
        if (!reduced) fx.burst(index)
        audio.playLanding?.()
        cue?.('land', index)
      }
    } else if (action === 'flip') {
      const seconds = item.t * FLIP_TIME
      if (!previous && seconds > 0) {
        focusIndex = index
        cue?.('anticipate', index)
      }
      // Accelerate to edge-on at 455ms, then ease into the final quarter turn.
      const p = clamp((seconds - 0.14) / 0.63)
      const rotation = p < 0.5 ? 4 * p ** 3 : 1 - 4 * (1 - p) ** 3
      flip = PI * (1 - rotation)
      if (item.reversed) angle += PI * rotation
      y += 0.028 * smootherstep(seconds, 0, 0.14) * (1 - smootherstep(seconds, 0.77, FLIP_TIME))
        + (0.08 * size + 0.03) * Math.sin(PI * rotation)
      if (!reduced && previous < 0.14 && seconds >= 0.14 && clock - lastUndertone > 0.2) {
        audio.playUndertone?.()
        lastUndertone = clock
      }
      if (previous < 0.52 && seconds >= 0.52) {
        if (clock - lastChime > 0.23) {
          lastChime = clock
          audio.playRevealChime(item.reversed)
        }
        cue?.('readable', index)
      }
      if (!item.action && focusIndex === index) cue?.('settle', index, item.reversed)
    } else if (invocation && index >= 0) {
      const v = invocation
      const tilt = (count <= 3 ? .314 : .13)*v.lift
      poseStoryCard(mesh, story[index], 0, item.reversed, 0, slot, entry)
      mesh.position.y += v.plan.heights[index] * v.lift + v.breath
      mesh.quaternion.premultiply(flat.setFromAxisAngle(xAxis, tilt))
      item.mesh.material[2] = item.glint
      item.sweep.value = -1
      item.rim.set(v.plan.directions[index]*(v.time*4+v.holdTime-index*.16), v.reduced ? 0 : v.light)
      item.face.emissive.setScalar(.54+.13*v.lift)
      mesh.updateMatrix()
      shadow(mesh)
      return
    } else if (item.shown && index >= 0 && phase === 'reading') {
      const active = group.length ? group.includes(index) : spotlight === index
      const weight = mix(starts[index], Number(active), smootherstep(lead, active ? 0.12 : 0, active ? 0.60 : 0.52))
      spotWeights[index] = weight
      // A connection keeps all participants in their own slots, including the crossing pair.
      if (group.length) {
        poseStoryCard(mesh, story[index], 0, item.reversed, weight*.24, slot, entry)
        if (index===under && active) mesh.position.z += .118*weight
      } else poseStoryCard(mesh, story[index], weight, item.reversed, echo, slot, entry)
      const shimmer = !reduced && waiting && (spotlight < 0 || spotlight === index)
      if (shimmer) {
        item.mesh.material[2] = item.glint
        item.sweep.value = -1
      }
      item.rim.set(clock * (item.reversed ? -2 : 2), shimmer ? .58 : 0)
      if (surge && extraTargets.includes(index) && !reduced) mesh.position.y += .015*smootherstep(surge.time,.85,1.35)
      item.face.emissive.setScalar(0.54 + weight * (group.length ? .28 : .04))
      mesh.updateMatrix()
      shadow(mesh, weight)
      return
    } else if (item.reversed) angle += PI
    if (!reduced && dt > 0 && (action === 'deal' || action === 'undo' || (index === crossing && phase === 'reveal'))) {
      const pos = mesh.position
      const speed = Math.hypot(x - pos.x, y - pos.y, z - pos.z) / dt
      motion = Math.max(motion, speed * (action === 'deal' || action === 'undo' ? 0.32 : 0.15))
    }
    mesh.position.set(x, y, z)
    mesh.quaternion.setFromAxisAngle(yAxis, angle).multiply(flat.setFromAxisAngle(zAxis, flip))
    mesh.scale.setScalar(size)
    if (action === 'flip' && !reduced && previous < 0.455 && item.t * FLIP_TIME >= 0.455) {
      fx.emit(mesh, clock)
      cue?.('glint', index)
    }
    mesh.updateMatrix()
    shadow(mesh, action === 'flip' ? smootherstep(item.t, 0.50, 0.82) : 0)
  }

  function tickSingle(dt, reduced) {
    const { mesh, action } = single
    const t = advance(single, dt, reduced)
    const p = singleTarget
    const a = reduced ? 1 : dampAlpha(18, dt)
    yaw += (yawGoal - yaw) * a
    pitch += (pitchGoal - pitch) * a
    const spin = station === 'codex'
    if (spin) {
      const progress = action === 'inspect' ? single.t : 1
      const draw = action === 'inspect' ? smootherstep(progress, 0, 0.44) : 1
      const present = action === 'inspect' ? smootherstep(progress, 0.34, 1) : 1
      const liftArc = action === 'inspect' ? Math.sin(present * PI) * 0.055 : 0
      const idleFloat = reduced ? 0 : Math.sin(clock * 1.5) * 0.009 * present
      mesh.position.set(
        mix(0, p[0], present),
        mix(mix(1.60, 1.68, draw), p[1], present) + liftArc + idleFloat,
        mix(mix(-2.90, -2.52, draw), p[2], present),
      )
      mesh.rotation.set(
        mix(0.06, PI / 2 - 0.04, present) + pitch,
        p[3] + yaw + (1 - present) * draw * 0.16,
        0,
        'YXZ',
      )
      mesh.scale.setScalar(mix(0.92, p[4], present))
      return
    }
    mesh.position.set(p[0], p[1] + (reduced ? 0 : Math.sin(clock * 1.5) * 0.009),
      p[2] + (action === 'flip' ? 0.07 * Math.sin(t * PI) : 0))
    const flip = single.shown ? PI * (1 - t) : PI
    mesh.rotation.set(PI / 2 - 0.12, p[3], 0, 'YXZ')
    mesh.rotateY(single.reversed ? PI * t : 0)
    mesh.rotateZ(flip)
    mesh.scale.setScalar(p[4])
  }

  function tick(dt, reduced) {
    if (disposed) return
    if (!reduced) clock += dt
    // Once the velvet is still, keep the instance buffers and hit map intact.
    // Only the brass pulse needs the clock until the next retarget or resize.
    if ((phase === 'question' || phase === 'select') && morph.settled && (!pondering || reduced) && !ponderWeight) {
      fx.pulseRings(clock)
      return
    }
    motion = 0
    live.shimmer = 0
    let picks = 0
    shade.count = 0
    const reading = phase === 'reading'
    const table = station === 'overview' || station === 'ritual' || reading
    const idle = !phase || phase === 'select' || phase === 'question'
    if (gathering && (reduced || (ceremony ? ceremony.time : shuffle) >= SPLIT_START)) {
      gathering = false
      fx.trace(0)
      fx.layout(spread, slots)
      back.emissive.setScalar(0.28)
    }
    const showSlots = phase !== 'shuffle' || (ceremony ? ceremony.time : shuffle) >= ORBIT_START
    const previewing = station === 'ritual' && (idle || gathering)
    if (reading) {
      entryTime = reduced ? 0.78 : Math.min(0.78, entryTime + dt)
      const before = lead
      lead = reduced ? 1 : lead + dt
      if (!reduced && spotlight >= 0 && before < 0.31 && lead >= 0.31) cue?.('glint', spotlight)
      const target = 0.20 * (ceremony ? ceremony.fx.ensemble : Number(ensembleLift))
      echo += (target - echo) * (reduced ? 1 : dampAlpha(8, dt))
    }
    const entry = invocation ? invocation.entry : reading ? smootherstep(entryTime, 0, 0.78) : 0
    const resonance = ceremony?.fx.echo || 0
    fan.visible = invocation ? invocation.retreat < 1 && pool[0].source >= 0
      : table && (!reading || (entryTime < 0.42 && pool[0].source >= 0))
    if (fan.visible) {
      if (previewing) {
        tickPreview(dt, reduced)
        if (gathering && !ceremony) shuffle += dt
        if (phase === 'select') pickables[picks++] = fan
      } else tickFan(dt, reduced)
      if (phase === 'pick' && shuffle < 0) pickables[picks++] = fan
    }
    dealt = unveiled = count > 0 && count === slots.length
    if (phase === 'reveal' && under >= 0) {
      const moving = pool[under].action === 'flip' || pool[crossing].action === 'flip'
      slideTime = reduced ? 0 : T.MathUtils.clamp(slideTime + (moving ? dt : -dt), 0, CROSS_SLIDE)
      if (slideTime > 0) unveiled = false
    }
    for (let i = 0; i < pool.length; i++) {
      const item = pool[i]
      const undo = returning === item
      item.mesh.visible = table && !idle && (undo || i < count)
      if (item.mesh.visible) {
        tickSlot(item, undo ? arc[item.source] : slots[i], dt, reduced, undo ? -1 : i, entry)
        if (item.action) dealt = false
        if (!item.shown || item.action) unveiled = false
        if (!idle && !undo && !item.action && ((!item.shown && (phase === 'pick' || phase === 'reveal')) ||
            (item.shown && reading))) {
          item.mesh.userData.index = i
          pickables[picks++] = item.mesh
        }
      }
      if (!idle && !gathering && showSlots && i < slots.length) {
        fx.slot(i, slots[i], story[i], entry, reading ? spotlight === i : count === i,
          i < count, spotWeights[i], resonance, dt, reduced)
      }
    }
    if (invocation) sky.tick(invocation, pool)
    live.mesh = pool[reading ? spotlight : focusIndex]?.mesh || null
    if (reading && clarifier.shown) tickClarifier(dt,reduced)
    if (reading && group.length && !surge) threads.tick(live.mesh, groupTargets, pool, clock, false)
    else if (!clarifier.shown) threads.hide()
    if (previewing) fx.tick(clock, morph.visible, 0, morph.opacity, null)
    else fx.tick(clock, table && !idle && showSlots, resonance, reading ? (ceremony?.fx.draw ?? 1) * 0.52 : 0.76, live.mesh)
    live.weight = reading ? spotWeights[spotlight] || 0 : phase === 'reveal' && live.mesh
      ? smootherstep(pool[focusIndex].t, 0.50, 0.82) : 0
    shade.visible = shade.count > 0
    shade.instanceMatrix.needsUpdate = shadowData.needsUpdate = true
    if (single.mesh.visible && singleTarget) {
      tickSingle(dt, reduced)
      if ((station === 'daily' && !single.shown) || station === 'codex') pickables[picks++] = single.mesh
    }
    if (motion > 0.06) audio.playCardMotion?.(clamp(motion))
    pickables.length = picks
  }

  function hit(intersection) {
    const obj = intersection.object
    selection.kind = obj === fan ? (phase === 'select' ? 'preview' : 'fan') : obj === single.mesh ? station : 'slot'
    selection.index = obj === fan ? fan.userData.indices[intersection.instanceId] : obj.userData.index
    return selection
  }

  // Use the exact GLB first (especially the overlapping Celtic pair). On
  // touch-only misses, give small projected cards a 44 CSS pixel target.
  function nearbyPreview(pointer, camera, width, height) {
    if (phase !== 'select') return
    let best = Infinity, index = -1
    for (let i = 0; i < fan.count; i++) {
      if (fan.userData.indices[i] < 0) continue
      fan.getMatrixAt(i, instance)
      projected.setFromMatrixPosition(instance).project(camera)
      const dx = (projected.x - pointer.x) * width / 2
      const dy = (projected.y - pointer.y) * height / 2
      const d = dx * dx + dy * dy
      if (Math.abs(dx) <= 22 && Math.abs(dy) <= 22 && d < best) {
        best = d
        index = fan.userData.indices[i]
      }
    }
    if (index >= 0) return { kind: 'preview', index }
  }
  return {
    layout, tick, pickables, hit, setStation, setRitualState, placeCard, undoCard, replayJournalReading,
    live, setSpreads, previewSpread, nearbyPreview,
    previewBounds() {
      if (!previews.size) previews.set(preview, previewSlots(preview, mobile, phone))
      return union ??= previewEnvelope(previews.values(), phone)
    },
    includeStationBounds(bounds) {
      let fanTop = null
      if (fan.visible) {
        this.includePreviewBounds(bounds)
        fanTop = bounds.result.maxY
      }
      if (station === 'overview' || station === 'ritual') {
        bounds.box(-0.39, 1.02, -1.85, 0.39, 1.68, -1)
        this.includeCards(bounds)
        if (returning) bounds.card(returning.mesh)
      }
      if (single.mesh.visible) bounds.card(single.mesh)
      // Physical extents of the instrument, active drawer, or open book.
      if (station === 'daily') bounds.box(-2.52, 0.98, -2.21, -1.58, 2.03, -1.49)
      if (station === 'yesno') bounds.box(1.66, 0.98, -2.16, 2.44, 1.76, -1.82)
      if (station === 'codex') bounds.box(-0.23, 1.49, -3.32, 0.23, 1.83, -2.62)
      if (station === 'journal') bounds.box(1.82, 0.69, -0.16, 2.46, 1.11, 0.66)
      return fanTop
    },
    includePreviewBounds(bounds) {
      for (let i = 0; i < fan.count; i++) {
        fan.getMatrixAt(i, instance)
        bounds.instance(instance)
      }
    },
    storyX(index) { return story[index]?.x ?? 0 },
    storyBounds(width, warm = false) {
      if (width !== envelopeWidth) {
        envelopeWidth = width
        envelope = advanceBounds = null
      }
      if (!envelope) {
        advanceBounds ??= prepareStoryEnvelope(story, phone, width)
        do { envelope = advanceBounds() } while (!warm && !envelope)
        if (envelope) advanceBounds = null
      }
      return envelope
    },
    get codexPose() {
      if (single.action === 'inspect') return single.mesh.position.z < -2.52 ? 'drawer' : 'lifting'
      return Math.cos(yaw) * Math.cos(pitch) >= 0 ? 'front' : 'back'
    },
    get dealt() { return dealt },
    get unveiled() { return unveiled },
    showClarifier, startClarifier, confirmClarifier,
    get clarifierLanded() { return surge?.time === 3 },
    finishClarifier() { surge = null },
    get singleFlipComplete() { return !single.action },
    waitForBeat(value) { waiting = value },
    setPondering(value) {
      pondering = Boolean(value)
      if (pondering && !ponderWeight) ponderPhase = 0
    },
    invoke(v, level) {
      phase = 'invoke'
      focusIndex = hover = -1
      invocation = v
      for (let i=0; i<count; i++) pool[i].mesh.material[1] = hiddenBack
      tier = level
      sky.configure(v.plan, mobile, tier)
    },
    includeInvocation(bounds) {
      sky.include(bounds)
      if (fan.visible) this.includePreviewBounds(bounds)
    },
    includeCards(bounds) {
      if (clarifier.mesh.visible) bounds.card(clarifier.mesh)
      if (shoe.visible) for (let i=0; i<6; i++) {
        shoe.getMatrixAt(i,instance)
        bounds.instance(instance)
      }
      for (let i = 0; i < count; i++) bounds.card(pool[i].mesh)
    },
    setTrace: fx.trace,
    positionAt(index) { return pool[index]?.mesh.position },
    setSpotlight(index = -1, ensemble = false, linksTo = [], indices = []) {
      group = indices
      groupTargets = indices.slice(1)
      fx.connect(index, linksTo)
      starts.set(spotWeights)
      lead = 0
      spotlight = index
      ensembleLift = ensemble
    },
    setDailyCard: setSingle, setYesNoCard: setSingle, setCodexCard: setSingle,
    preload(card) { if (card?.img) cache.getFace(card.img) },
    triggerShuffle() { shuffle = 0 },
    settleShuffle() {
      shuffle = hover = -1
      gathering = false
      morph.clear()
      lifts.fill(0)
      back.emissive.setScalar(0.28)
      fx.layout(spread, slots)
      fx.trace(0)
      tick(0, true)
    },
    availableIndex() {
      for (let i = 0; i < arc.length; i++) if (!sources[i]) return i
      return -1
    },
    revealCard(index, card, reversed, delay = 0) {
      if (pool[index].shown) return
      faceUp(pool[index], card, reversed, true)
      // Reversing the returning slide is safe even for two rapid manual picks.
      if (under >= 0 && (index === under || index === crossing)) delay += CROSS_SLIDE - slideTime
      pool[index].delay = delay
    },
    hover(index) {
      if (index !== hover && index >= 0) audio.playHoverTick()
      hover = index
    },
    rotate(dx, dy) { yawGoal += dx * 0.014; pitchGoal += dy * 0.014 },
    restoreEnvironment(texture) {
      front.envMap = back.envMap = edge.envMap = texture
      for (const item of all) item.face.envMap = item.glint.envMap = texture
    },
    dispose() {
      if (disposed) return
      disposed = true
      reset()
      for (const item of all) {
        item.face.map = item.face.emissiveMap = null
        item.glint.dispose()
      }
      back.map = back.emissiveMap = front.map = front.emissiveMap = null
      hiddenBack.dispose()
      cache.dispose()
    },
  }
}
