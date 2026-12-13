import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import tableUrl from '../../assets/tarot-atelier/divination-table.glb?url'
import cardUrl from '../../assets/tarot-atelier/tarot-card.glb?url'
import masterUrl from '../../assets/tarot-atelier/tarot-master.glb?url'
import roomUrl from '../../assets/tarot-atelier/atelier-room.glb?url'
import armillaryUrl from '../../assets/tarot-atelier/station-armillary.glb?url'
import cabinetUrl from '../../assets/tarot-atelier/station-cabinet.glb?url'
import scaleUrl from '../../assets/tarot-atelier/station-scale.glb?url'
import lecternUrl from '../../assets/tarot-atelier/station-lectern.glb?url'
import { createTarotMaster } from './tarotMaster3D.js'
import { createStations } from './stations3D.js'
import { isJournalPage } from './journalBook3D.js'
import { createCardDeck } from './cardDeck3D.js'
import { createAtelierCamera } from './atelierCamera.js'
import { createCeremony, ORBIT_START, orbitPhase } from './ceremony.js'
import { createInvocation, advanceInvocation, skipInvocation as requestSkip } from './invocationScript.js'
import { QualityGovernor } from './qualityGovernor.js'

const backgrounds = {
  daily: [armillaryUrl, -2.05, 0.98, -1.85, 0],
  codex: [cabinetUrl, 0, 0, -3.15, 0],
  yesno: [scaleUrl, 2.05, 0.98, -1.95, 0],
  journal: [lecternUrl, 2.18, 0, 0.25, -1.36],
}

// A deep link needs its backdrop and instrument before the curtain lifts.
// Keep secondary failures independent and never load the same prop twice.
export async function loadAtelier(station, { load, attach, prepare, start, stream }) {
  const pending = Object.entries(backgrounds).filter(([key]) => key !== station)
  async function place([url, x, y, z, yaw], streaming) {
    const object = await load(url)
    if (!object) return
    object.position.set(x, y, z)
    object.rotation.y = yaw
    attach(object)
    if (streaming) await stream(object)
  }
  const core = Promise.all([
    load(tableUrl), load(cardUrl), load(masterUrl), place([roomUrl, 0, 0, 0, 0]),
    Object.hasOwn(backgrounds, station) ? place(backgrounds[station]) : null,
  ])
  prepare()
  const [table, model, character] = await core
  if (!table || !(await start(table, model, character))) return
  const results = await Promise.allSettled(pending.map(([, entry]) => place(entry, true)))
  return results.every(result => result.status === 'fulfilled')
}

const targets = [
  ['ritual', 0, 0.77, 0, 1.95, 0.14, 1.81], ['daily', -2.05, 1.5, -1.85, 0.9, 1.1, 0.68],
  ['codex', 0, 1.72, -3.15, 2.23, 1.94, 0.55], ['yesno', 2.05, 1.4, -1.95, 0.84, 0.98, 0.5],
  ['journal', 2.18, 0.85, 0.25, 0.7, 0.86, 1.09], ['master', 0, 1.25, -1.46, 0.76, 0.98, 0.61],
]

// Bake static submeshes before placing the GLB root. Keep every authored
// node addressable and leave the active drawer and its material slots live.
export function batchStatic(root) {
  root.updateMatrixWorld(true)
  const groups = new Map()
  const drawer = root.getObjectByName('Cabinet_DrawerActive')
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.material.transparent || mesh === drawer || mesh.parent === drawer || isJournalPage(mesh)) return
    if (!groups.has(mesh.material)) groups.set(mesh.material, [])
    groups.get(mesh.material).push(mesh)
  })
  for (const [material, meshes] of groups) {
    if (meshes.length < 2) continue
    const parts = meshes.map(mesh => mesh.geometry.clone().applyMatrix4(mesh.matrixWorld))
    const geometry = mergeGeometries(parts)
    if (!geometry) continue
    const batch = new T.Mesh(geometry, material)
    batch.castShadow = meshes[0].castShadow
    batch.receiveShadow = meshes[0].receiveShadow
    root.add(batch)
    for (const mesh of meshes) {
      mesh.visible = false
      mesh.userData.batched = true
    }
  }
}

function release(roots, extra = []) {
  const resources = new Set(extra)
  for (const root of roots) root.traverse(obj => {
    if (obj.isInstancedMesh) resources.add(obj)
    if (obj.geometry) resources.add(obj.geometry)
    if (!obj.material) return
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      if (resources.has(mat)) continue
      resources.add(mat)
      for (const value of Object.values(mat)) {
        if (value?.isTexture && !value.isRenderTargetTexture) resources.add(value)
      }
    }
  })
  for (const resource of resources) {
    resource.dispose()
    if (resource.isTexture) resource.image?.close?.()
  }
}

export function createAtelierEngine(root, canvas, events, initialStation, audio) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.96
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  scene.background = new T.Color(0x0c1210)
  const camera = new T.PerspectiveCamera(50, 1, 0.035, 19)
  const pointer = new T.Vector2(), ray = new T.Raycaster(), hits = []
  const rail = createAtelierCamera(camera, pointer)
  const governor = new QualityGovernor()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const stations = createStations(scene, refreshShadows, {
    audio, reduced, maxAniso: renderer.capabilities.getMaxAnisotropy(),
  })
  let journalState
  function frameBook() {
    if (station !== 'journal' || !stations.journal || !journalState) return
    rail.frameJournal(stations.journal.mesh, width < 640 ? journalState.focus : 'spread')
  }
  function setJournal(state) {
    if (station !== 'journal') return
    journalState = state
    stations.journal?.show(state)
    frameBook()
  }
  const loader = new GLTFLoader()
  const listeners = new AbortController()
  const loaded = new Set()
  const boxes = targets.map(([id, x, y, z, w, h, d]) => {
    const box = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial())
    box.name = id
    box.position.set(x, y, z)
    box.visible = false
    box.updateMatrixWorld()
    return box
  })
  let ready = false
  let environment, master, deck, station = initialStation, mobile = false, disposed = false
  let width = 0, height = 0, raf = 0, previous = 0, lost = false, greeting = 0
  let glance = 0, nodDelay = 0, reading = false, beatKind = '', daily = null, answer = null
  const ceremony = createCeremony({
    ceremonyDone(kind) {
      if (kind === 'daily' && daily) {
        deck.setDailyCard(daily.card, daily.reversed)
        audio.playZenithChime()
      } else if (kind === 'yesno') audio.playVerdictBell()
      events.ceremonyDone(kind, companionId)
    },
    ceremonyCue(kind) {
      events.ceremonyCue(kind)
      if (kind === 'split') {
        master.setPose('split')
        master.triggerGlassesGlint()
        audio.playDealCard()
      }
      if (kind !== 'orbit') return
      rail.focus('ritual', mobile)
      master.setPose('conduct')
      if (!reduced.matches) {
        audio.playShuffleResonance()
        audio.playShuffleBurst()
      }
    },
  })
  let companionId = 0
  let invocation = null, invoked = false, attention = -1, waiting = -1, clarification = null
  let pondering = -1, ponderGlint = false, ponderTone = false
  let afterglow = -1, doubleRing = false, minSide = Infinity, minBottom = Infinity
  let lastFanTop = 0, shuffleFrame = 0
  let linkedCard = -1, spreads = [], hoverStation = '', lastBrass = -Infinity
  let scroll = 0, lastWheel = -Infinity, wheeled = false
  const listening = () => station === 'ritual' && (ceremony.phase === 'question' || ceremony.phase === 'select')
  const velvet = new T.Vector3(0, 0.82, 0)
  let pressed = false, moved = false, startX, startY, lastX, lastY, spinning = false
  const stats = root.dataset
  // Cards use their own instanced contact shadows. Only static casters dirty the moon map.
  function refreshShadows() { renderer.shadowMap.needsUpdate = true }

  function quality() {
    const level = governor.level
    const cap = level === 'high' ? (mobile ? 1.25 : 1.5) : level === 'medium' ? 1 : 0.85
    renderer.setDrawingBufferSize(width, height, Math.min(devicePixelRatio, cap))
    stations.quality(mobile, level)
    stats.quality = level
  }
  function resize() {
    if (!root.clientWidth || !root.clientHeight) return
    width = root.clientWidth
    height = root.clientHeight
    camera.aspect = width / height
    mobile = width < 768 || camera.aspect <= 0.85
    camera.updateProjectionMatrix()
    quality()
    deck?.layout(mobile, width < 500)
    rail.setViewport(deck, width, height)
    if (invocation) rail.invoke(invocation, mobile)
    else if (station === 'journal' && journalState) frameBook()
    else if (listening()) rail.framePreview(deck, width, height)
    else if (reading) rail.frameStory(deck, width, height)
    else if (ceremony.phase === 'shuffle' && ceremony.time < ORBIT_START && !reduced.matches) {
      rail.focus(station, mobile)
      rail.establish()
    } else rail.focus(station, mobile)
  }
  function cardCue(kind, index, reversed) {
    if (kind === 'land') nodDelay = 0.09
    if (kind === 'anticipate') {
      greeting = 0
      master.setPose('witness')
    }
    if (kind === 'glint') master.triggerGlassesGlint()
    if (kind === 'readable') events.revealed(index)
    if (kind === 'settle') {
      master.setPose(reversed ? 'think' : 'guide')
      master.triggerNod()
    }
  }

  function beginInvocation(plan, id, ready, spread) {
    if (governor.lockTier()) quality()
    stats.invocationTier = governor.level === 'high' ? (mobile ? 'high-mobile' : 'high-desktop') : governor.level
    stats.invocationMode = plan.grand ? 'C' : 'B'
    minSide = minBottom = Infinity
    greeting = glance = nodDelay = 0
    invoked = true
    reading = false
    const v = invocation = createInvocation(plan, reduced.matches, id, ready)
    deck.setRitualState('invoke',spread)
    deck.invoke(v,governor.level)
    rail.invoke(v,mobile)
    ceremony.start('invoke')
    stations.setDrama('divine')
    return v.reduced
  }

  function score(v, dt) {
    const last = v.time, act = v.act
    const { plan } = v
    advanceInvocation(v,dt)
    if (act !== v.act && (v.skipTime < 0 || v.holding)) {
      stats.invocationAct = v.act === 3 ? 'hold' : String(v.act + 1)
      events.invocationCue(v.id,v.act)
      master.setPose(v.act === 3 ? 'witness' : v.reduced || v.act === 0 ? 'meditate' : v.act === 1 ? 'conduct' : 'bless')
    }
    const fx = ceremony.fx
    fx.draw = 1
    fx.intensity = .18+.58*v.light
    fx.sync = v.reduced ? 1 : 1-v.orbit*.42
    fx.swell = 1 + (v.reduced ? 0 : v.light*((plan.element === 'Fire' ? .66 : .49)-.36*v.orbit))
    fx.curl = v.reduced ? 0 : .86*v.light
    fx.rotation = v.reduced ? 0 : -.32-.43*v.orbit
    if (v.reduced || v.skipTime >= 0) return
    master.setOrbit(v.orbit*(plan.grand ? 1.45 : 1.12))
    const t = v.time
    if (last < .22 && t >= .22) audio.invocationCue('bowl',plan.element)
    if (last < .65 && t >= .65) audio.invocationCue('halo',plan.element)
    if (last < plan.rise && t >= plan.rise) audio.invocationCue('open',plan.element)
    if (last < plan.rise+.6 && t >= plan.rise+.6) audio.invocationCue('rise',plan.element)
    for (let i=0; i<plan.links.length; i++) {
      const cue = plan.rise+1.22+.41*i
      if (last < cue && t >= cue) audio.invocationCue('link',plan.element)
    }
    if (last < plan.glint && t >= plan.glint) {
      master.triggerGlassesGlint()
      audio.invocationCue('glint',plan.element)
    }
    if (last < plan.bless && t >= plan.bless) audio.invocationCue('lock',plan.element)
    if (v.done) {
      afterglow = 0
      doubleRing = plan.grand
      audio.invocationCue('land',plan.element)
    }
  }

  function tick(now) {
    const elapsed = previous ? now - previous : 16.67
    previous = now
    const dt = Math.min(0.08, elapsed / 1000)
    const still = reduced.matches
    if (ceremony.phase === 'dealing' || ceremony.phase === 'reveal') governor.measureDraw(elapsed)
    if (!invocation && governor.sample(elapsed)) quality()
    const before = ceremony.time
    // Sample the scripted poses on the visible clock. Capping a long frame
    // here would stretch the score, whereas spring integration needs the cap.
    const shuffling = ceremony.phase === 'shuffle'
    const scoreDelta = shuffling && shuffleFrame ? Math.max(0, now - shuffleFrame) / 1000 : dt
    if (shuffling) shuffleFrame = Math.max(shuffleFrame, now)
    ceremony.tick(scoreDelta, still)
    if (invocation) score(invocation, elapsed/1000)
    const fx = ceremony.fx
    fx.ripple = -1
    if (afterglow >= 0) {
      afterglow += dt
      fx.ripple = afterglow/.68
      fx.double = doubleRing
      fx.swell += .52*Math.sin(Math.PI*Math.min(1,afterglow/.43))
      if (afterglow > .68) afterglow = -1
    }
    if (attention >= 0) {
      attention += dt
      fx.swell += .06*Math.min(1,attention/.21)*Math.exp(-Math.max(0,attention-.5))
    }
    if (pondering >= 0) {
      const prev = pondering
      pondering += dt
      const env = still ? 1 : Math.min(1, pondering / 0.45)
      fx.draw = Math.max(fx.draw, env)
      fx.intensity = Math.max(fx.intensity, env * (still ? 0.36 : 0.44 + 0.16 * Math.sin(pondering * 2.4)))
      fx.sync = Math.max(fx.sync, still ? 0.6 : env * 0.72)
      fx.swell += env * (still ? 0.08 : 0.22 + 0.06 * Math.sin(pondering * 2.1))
      fx.curl = Math.max(fx.curl, still ? 0 : env * 0.74)
      fx.rotation = still ? 0 : -pondering * 0.32
      if (fx.ripple < 0 && !still && pondering < 0.78) {
        fx.ripple = pondering / 0.78
        fx.double = false
      }
      if (!still && !ponderTone && prev < 0.16 && pondering >= 0.16) {
        ponderTone = true
        audio.playUndertone()
      }
      if (!still && !ponderGlint && prev < 0.85 && pondering >= 0.85) {
        ponderGlint = true
        master?.triggerGlassesGlint()
        master?.setPose('think')
      }
    }
    if (waiting >= 0) {
      const last = waiting
      waiting += dt
      if (last < .8 && waiting >= .8) {
        master.triggerNod()
        deck.waitForBeat(true)
      }
    }
    if (ceremony.phase === 'shuffle') {
      if (ceremony.time >= 0.32) deck.storyBounds(width, true)
      if (before < 0.16 && ceremony.time >= 0.16 && !still) {
        master.setPose('meditate')
        audio.playConsecrationBowl()
      }
      master.setOrbit(orbitPhase(ceremony.time - ORBIT_START, mobile))
    }
    if (greeting > 0) {
      greeting -= dt
      if (greeting <= 0) master.setPose(station === 'overview' ? 'rest' : 'guide')
    }
    if (nodDelay > 0 && (nodDelay -= dt) <= 0) master.triggerNod()
    deck.tick(dt, still)
    if (station === 'codex' && stats.codexPose !== deck.codexPose) stats.codexPose = deck.codexPose
    // Keep the close-up until the chart has fully replaced private writing,
    // unless a replay or invocation already cut directly to the ritual table.
    stations.journal?.tick(elapsed / 1000, still)
    if (invocation || reading || !stations.journal?.leaving) {
      rail.tick(station === 'journal' ? elapsed / 1000 : dt, still)
    }
    if (invocation) {
      minSide = Math.min(minSide, rail.frame.side)
      minBottom = Math.min(minBottom, rail.frame.bottom)
    }
    if (mobile && ceremony.phase === 'pick') {
      const top = Math.floor(rail.frame.fanTop)
      if (lastFanTop !== top) root.style.setProperty('--fan-top', (lastFanTop = top) + 'px')
    }
    glance = Math.max(0, glance - dt)
    const live = deck.live
    if (invocation) {
      const lookUp = invocation.act === 2 || (invocation.act === 1 && invocation.orbit > .65)
      master.setLookTarget(lookUp ? camera.position : velvet)
    }
    else if (waiting >= .8 || attention >= .24 || clarification) master.setLookTarget(live.mesh?.position || velvet)
    else if (reading) master.directGaze(dt, live.mesh?.position, deck.positionAt(linkedCard), camera.position, still)
    else if (listening()) {
      const lookingDown = pondering >= 0 ? pondering < 1.35 : ceremony.phase === 'select' && nodDelay <= 0 && ceremony.time < 1.48
      master.setLookTarget(lookingDown ? velvet : camera.position)
    }
    else if (hoverStation === 'master') master.setLookTarget(camera.position)
    else if (ceremony.phase === 'reveal' || glance > 0) master.setLookTarget(live.mesh?.position)
    else if (ceremony.phase !== 'shuffle') master.setLookTarget(live.hover)
    const directed = reading || invocation || still || ceremony.phase === 'shuffle' || pondering >= 0
    master.tick(dt, directed ? 0 : pointer.x, directed ? 0 : pointer.y, still)
    stations.tick(dt, still, governor.level === 'low', ceremony.fx, live)
    if (ceremony.phase === 'yesno' && answer && (stations.settling || stations.settled) && !answer.shown) {
      answer.shown = true
      deck.setYesNoCard(answer.card, answer.reversed, !still)
    }
    if (invocation?.done) {
      const id = invocation.id
      invocation = null
      stats.invokeSide = minSide.toFixed(2)
      stats.invokeBottom = minBottom.toFixed(2)
      delete stats.invocationAct
      events.ceremonyDone('invoke',id)
    }
    if (clarification && deck.clarifierLanded) {
      const finish = clarification
      clarification = null
      deck.finishClarifier()
      finish()
    }
    if (ceremony.phase === 'conjunction' && stations.conjoined) {
      audio.playZenithChime()
      ceremony.start('')
      events.ceremonyDone('conjunction',companionId)
    }
    ceremony.finishFrame(deck, stations, still)
    renderer.render(scene, camera)
    raf = requestAnimationFrame(tick)
  }
  function visibility() {
    cancelAnimationFrame(raf)
    rail.keys.clear()
    previous = shuffleFrame = 0
    events.contextLost(lost)
    if (!disposed && !lost && !document.hidden && ready) raf = requestAnimationFrame(tick)
  }

  function brassTick() {
    const now = performance.now()
    if (now - lastBrass < 140) return
    lastBrass = now
    audio.playBrassTick()
  }

  function focusStation(next = station) {
    if (invocation) return
    if (next === 'journal') return frameBook()
    if (listening()) rail.framePreview(deck, width, height)
    else if (!reading && ceremony.phase !== 'shuffle') rail.focus(next, mobile)
  }
  function resetCeremony() {
    reading = false
    beatKind = ''
    daily = answer = null
    glance = nodDelay = 0
    if (invoked) audio.stopInvocation()
    else audio.stop()
    invoked = false
    invocation = clarification = null
    pondering = -1
    ponderGlint = ponderTone = false
    delete stats.intakeContemplating
    deck?.setPondering(false)
    rail.setPondering(false)
    afterglow = attention = waiting = -1
    delete stats.invocationAct
    delete stats.invocationMode
    ceremony.start('')
    stations.reset()
    master?.setSpeaking(false)
    master?.setLookTarget(null)
    pressed = spinning = false
  }
  function setStation(next) {
    if (next !== 'journal' && journalState) {
      stations.leaveJournal()
      journalState = null
      canvas.style.cursor = 'default'
    }
    resetCeremony()
    station = next
    hoverStation = ''
    stats.station = next
    delete stats.codexPose
    pointer.set(0, 0)
    rail.focus(station, mobile, false)
    deck?.setStation(next, mobile, width < 500)
    master?.stepAside(next === 'codex')
    greeting = next === 'overview' ? 1.9 : 0
    master?.setPose(greeting ? 'greet' : 'guide')
    stations.setDrawer(next === 'codex')
    stations.setTone('serene')
    stations.setDrama(next === 'overview' ? 'normal' : 'ritual')
    events.hover('')
  }

  // Only fresh pointer input casts a ray. The lectern targets just its paper.
  function hit(event) {
    if (!deck || !width) return
    const bounds = canvas.getBoundingClientRect()
    pointer.set((event.clientX - bounds.left) / width * 2 - 1, 1 - (event.clientY - bounds.top) / height * 2)
    ray.setFromCamera(pointer, camera)
    hits.length = 0
    if (station === 'journal') return stations.journal?.hit(ray, hits)
    ray.intersectObjects(station === 'overview' ? boxes : deck.pickables, false, hits)
    if (!hits.length) {
      if (event.pointerType === 'touch' && ceremony.phase === 'select') {
        return deck.nearbyPreview(pointer, camera, width, height)
      }
      return
    }
    return station === 'overview' ? { kind: hits[0].object.name } : deck.hit(hits[0])
  }
  function hover(id) {
    if (id === hoverStation) return
    if (station === 'overview') {
      if (id === 'master' || hoverStation === 'master') {
        greeting = 0
        master?.setPose(id === 'master' ? 'welcome' : 'rest')
      }
      stations.hoverRitual(id === 'ritual')
    }
    hoverStation = id
    events.hover(id)
  }
  function clearHover() {
    if (station === 'journal') stations.journal?.hover()
    deck?.hover(-1)
    hover('')
    canvas.style.cursor = station === 'overview' ? 'grab' : 'default'
  }
  function down(e) {
    if (!e.isPrimary || e.button !== 0 || e.target !== canvas) return
    pressed = true
    moved = false
    startX = lastX = e.clientX
    startY = lastY = e.clientY
    spinning = station === 'codex' && hit(e)?.kind === 'codex'
    canvas.setPointerCapture(e.pointerId)
  }
  function move(e) {
    if (!deck || !e.isPrimary) return
    if (pressed) {
      moved ||= Math.hypot(e.clientX - startX, e.clientY - startY) > 5
      if (moved) {
        if (spinning) deck.rotate(e.clientX - lastX, e.clientY - lastY)
        if (station === 'overview') rail.drag(e.clientX - lastX, e.clientY - lastY)
        lastX = e.clientX
        lastY = e.clientY
        clearHover()
      }
      return
    }
    const item = hit(e)
    if (station === 'journal') stations.journal?.hover(item?.rect)
    deck.hover(item?.kind === 'fan' ? item.index : -1)
    hover(station === 'overview' ? item?.kind || '' : '')
    canvas.style.cursor = item ? (item.kind === 'codex' ? 'grab' : 'pointer') : station === 'overview' ? 'grab' : 'default'
  }
  function up(e) {
    if (!pressed || !e.isPrimary) return
    pressed = false
    const dx = e.clientX - startX, dy = e.clientY - startY
    if (station === 'journal' && Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      events.select(width < 640 ? 'focus' : 'page', dx < 0 ? 1 : -1)
      clearHover()
      return
    }
    if (ceremony.phase === 'select' && e.pointerType === 'touch' &&
        Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      events.cycleSpread(dx < 0 ? 1 : -1)
      return
    }
    if (moved || Math.hypot(dx, dy) > 5) return
    const item = hit(e)
    if (item) events.select(item.kind, item.index)
    clearHover()
  }
  function wheel(e) {
    if (ceremony.phase !== 'select' || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    // A trackpad flick is a burst followed by momentum. Require quiet
    // before rearming, rather than stepping again during the long tail.
    if (e.timeStamp - lastWheel > 160 || delta * scroll < 0) {
      scroll = 0
      wheeled = false
    }
    lastWheel = e.timeStamp
    if (wheeled) return
    scroll += delta * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1)
    if (Math.abs(scroll) >= 64) {
      wheeled = true
      events.cycleSpread(Math.sign(scroll))
    }
  }
  function key(e) {
    if (e.isComposing || e.keyCode === 229 || e.target.matches?.('input, textarea, [contenteditable]')) return
    if (station === 'overview' && /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault()
      rail.keys.add(e.code)
    }
  }
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: listeners.signal })
  on(canvas, 'pointerdown', down)
  on(canvas, 'wheel', wheel)
  on(canvas, 'pointermove', move)
  on(canvas, 'pointerup', up)
  on(canvas, 'pointercancel', () => { pressed = false; clearHover() })
  on(canvas, 'pointerleave', clearHover)
  on(window, 'keydown', key)
  on(window, 'keyup', e => rail.keys.delete(e.code))
  on(window, 'blur', () => { rail.keys.clear(); pressed = false })
  on(document, 'visibilitychange', visibility)
  on(canvas, 'webglcontextlost', e => {
    e.preventDefault()
    lost = true
    visibility()
    // Release render targets on the old context, before Three replaces its handles.
    environment?.dispose()
    stations.releaseShadow()
  })
  on(canvas, 'webglcontextrestored', () => {
    lost = false
    makeEnvironment()
    for (const object of loaded) lightMaterials(object)
    deck?.restoreEnvironment(environment.texture)
    renderer.shadowMap.autoUpdate = false
    refreshShadows()
    visibility()
  })
  const observer = new ResizeObserver(resize)
  observer.observe(root)
  resize()
  const diagnostic = setInterval(() => {
    stats.drawCalls = renderer.info.render.calls
    stats.triangles = renderer.info.render.triangles
    stats.fps = governor.fps
    if (mobile && !reading && !listening()) {
      stats.sideClearance = rail.frame.side.toFixed(1)
      stats.bottomClearance = rail.frame.bottom.toFixed(1)
    }
  }, 600)

  function makeEnvironment() {
    const pmrem = new T.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    try { environment = pmrem.fromScene(room, 0.04, 0.1, 100, { size: 128 }) }
    finally { room.dispose(); pmrem.dispose() }
  }
  function lightMaterials(object) {
    object.traverse(mesh => {
      if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial) return
      mesh.material.envMap = environment.texture
      mesh.material.envMapIntensity = object.userData.intensity
      mesh.castShadow = object.userData.castShadow && !mesh.material.transparent
      mesh.receiveShadow = true
    })
  }
  async function load(url) {
    const { scene: object } = await loader.loadAsync(url)
    if (disposed) { release([object]); return }
    if (url === tableUrl || url === cabinetUrl || url === lecternUrl) batchStatic(object)
    loaded.add(object)
    stats.loadedAssets = loaded.size
    object.userData.intensity = url === masterUrl ? 0.18 : url === roomUrl ? 0.09 : 0.28
    object.userData.castShadow = url !== roomUrl
    lightMaterials(object)
    return object
  }
  function add(object) {
    scene.add(object)
    stations.attach(object)
    if (object.getObjectByName('Journal_Book') && stations.journal) {
      stations.journal.quality(mobile, governor.level)
      if (journalState) setJournal(journalState)
    }
  }
  async function start(table, model, character) {
    if (disposed) return
    add(table)
    add(character)
    master = createTarotMaster(character)
    if (station === 'codex') {
      master.stepAside(true)
      master.tick(0, 0, 0, true)
    }
    deck = createCardDeck({
      scene, model, audio, ceremony, cue: cardCue, maxAniso: renderer.capabilities.getMaxAnisotropy(),
      upload: texture => { if (!disposed && !lost) renderer.initTexture(texture) },
    })
    deck.setSpreads(spreads)
    rail.setViewport(deck, width, height)
    await renderer.compileAsync(scene, camera)
    if (disposed) return
    // Force first-use pipeline and buffer creation before any visible ceremony.
    // ANGLE can defer this work until the first draw, even after compileAsync.
    const hidden = []
    scene.traverse(obj => {
      if (!obj.visible && !obj.userData.batched && (obj.isMesh || obj.isLine || obj.isPoints)) {
        hidden.push(obj)
        obj.visible = true
      }
    })
    refreshShadows()
    renderer.setScissor(0, 0, 1, 1)
    renderer.setScissorTest(true)
    renderer.render(scene, camera)
    renderer.setScissorTest(false)
    for (const obj of hidden) obj.visible = false
    ready = true
    events.ready()
    // enter() synchronously selects the first card. Paint the full frame
    // in this task so Vue never exposes just the scissored warm-up pixel.
    if (!disposed && !lost) {
      deck.tick(0, reduced.matches)
      renderer.render(scene, camera)
    }
    if (!disposed) visibility()
    return !disposed
  }
  async function stream(object) {
    refreshShadows()
    if (lost) return
    object.traverse(mesh => {
      const mat = mesh.material
      if (mat?.map) renderer.initTexture(mat.map)
      if (mat?.normalMap) renderer.initTexture(mat.normalMap)
    })
    await renderer.compileAsync(object, camera, scene)
  }
  async function init() {
    const ok = await loadAtelier(initialStation, { load, attach: add, prepare: makeEnvironment, start, stream })
    if (!disposed) {
      events.streamed(ok)
      if (!stations.journal) events.bookMissing()
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(raf)
    clearInterval(diagnostic)
    listeners.abort()
    observer.disconnect()
    ceremony.dispose()
    stations.dispose()
    deck?.dispose()
    release([scene, ...loaded, ...boxes])
    environment?.dispose()
    renderer.dispose()
  }
  init().catch(error => {
    if (!disposed) { dispose(); events.error(error) }
  })
  return {
    dispose, setStation, focusStation, setJournal, setDialogueBounds: rail.setDialogueBounds,
    setSpreads(catalog) {
      spreads = catalog
      deck?.setSpreads(catalog)
      if (listening()) rail.framePreview(deck, width, height)
    },
    beginInvocation,
    notifyOpeningReady(id) { if (invocation?.id === id) invocation.ready = true },
    updateInvocation(id, plan) {
      if (invocation?.id !== id) return
      invocation.plan = plan
      deck.invoke(invocation,governor.level)
    },
    skipInvocation() {
      if (requestSkip(invocation)) {
        audio.stopInvocation()
        master.endShuffle()
      }
    },
    waitForBeat(active) {
      waiting = active ? 0 : -1
      if (!active) deck?.waitForBeat(false)
    },
    attend(active) {
      attention = active ? 0 : -1
      if (active) master.triggerNod()
      master.setPose(active ? 'think' : 'guide')
    },
    setPondering(active, arrived = '') {
      if (active) {
        if (!listening()) return
        pondering = 0
        ponderGlint = ponderTone = false
        stats.intakeContemplating = '1'
        deck?.setPondering(true)
        rail.setPondering(true)
        stations.setDrama('divine')
        master?.triggerNod()
        master?.setPose('meditate')
        return
      }
      if (pondering < 0) return
      pondering = -1
      ponderGlint = ponderTone = false
      delete stats.intakeContemplating
      deck?.setPondering(false)
      rail.setPondering(false)
      if (!listening()) return
      stations.setDrama('ritual')
      master?.setPose('guide')
      if (arrived === 'frame') {
        master?.triggerNod()
        if (!reduced.matches) master?.triggerGlassesGlint()
        audio.playHoverTick()
      }
    },
    startConjunction(id) {
      companionId = id
      ceremony.start('conjunction')
      stations.startConjunction()
    },
    finishConjunction: stations.finishConjunction,
    startClarifier(card, targets) {
      deck.setSpotlight()
      deck.startClarifier(card, targets)
      master.setPose('witness')
    },
    confirmClarifier(data, done) {
      clarification = data ? done : null
      deck.confirmClarifier(data)
    },
    setRitualState(phase, spread) {
      if (phase === 'dealing') governor.startDraw()
      greeting = 0
      if (phase === 'select' || phase === 'question') {
        if (!listening() && ceremony.phase) resetCeremony()
        deck.setRitualState(phase, spread)
        ceremony.start(phase)
        rail.framePreview(deck, width, height)
        stations.setDrama('ritual')
        nodDelay = phase === 'select' ? 0.25 : 0
        if (phase === 'question') master.setPose('guide')
        else brassTick()
        return
      }
      deck?.setRitualState(phase, spread)
      ceremony.start(phase)
      reading = phase === 'reading'
      if (reading) {
        rail.frameStory(deck, width, height, invoked)
        stations.setDrama('story')
        master.setPose('guide')
      } else if (phase === 'shuffle') {
        shuffleFrame = performance.now()
        nodDelay = 0
        rail.focus('ritual', mobile, spread.card_count > 3)
        if (!reduced.matches) rail.establish()
        master.setPose('think')
        master.setLookTarget(null)
        stations.setDrama('divine')
        deck.triggerShuffle()
      } else {
        rail.focus('ritual', mobile, spread?.card_count > 3)
        stations.setDrama('ritual')
        master.setPose('guide')
      }
    },
    availableIndex() { return deck?.availableIndex() },
    placeCard(i, card) {
      if (!deck?.placeCard(i, card)) return false
      glance = 0.95
      return true
    },
    undoCard(i) {
      nodDelay = glance = 0
      deck?.undoCard(i)
      master?.setPose('surprise')
      greeting = 0.75
    },
    revealCard(index, card, reversed, delay) {
      deck?.revealCard(index, card, reversed, delay)
    },
    showClarifier(data, animated = true) {
      deck?.showClarifier(data, animated)
    },
    setStoryBeat(beat, omitNarrative = false) {
      greeting = 0
      const closing = !beat && beatKind === 'advice'
      beatKind = beat?.kind || ''
      rail.setStoryBeat(beat)
      linkedCard = beat?.linksTo?.[0] ?? -1
      if (!closing) ceremony.setBeat(beatKind, omitNarrative && !invoked && !reduced.matches)
      if (!beat) {
        deck?.setSpotlight()
        master?.setLookTarget(null)
        master?.setSpeaking(false)
        master?.setPose('guide')
        if (reading && station !== 'ritual') {
          const item = station === 'daily' ? daily : answer
          reading = false
          ceremony.start('')
          deck.setStation(station, mobile, width < 500)
          if (item) deck.setDailyCard(item.card, item.reversed, false)
          rail.focus(station, mobile)
        }
        stations.setDrama(station === 'overview' ? 'normal' : 'ritual')
        return
      }
      const connection = beatKind === 'connection'
      const card = connection || beatKind === 'card'
      const echo = beatKind === 'narrative'
      deck.setSpotlight(card ? Math.max(0, beat.cardIndex) : -1, echo, beat.linksTo, connection ? beat.card_indices : [])
      master.perform(beat)
      stations.setDrama(echo ? 'divine' : 'story')
      if (beatKind === 'advice') audio.playFinaleResolution(beat.quiet || reduced.matches)
      else audio.playHoverTick()
    },
    setSpeaking(active) { master?.setSpeaking(active) },
    triggerSpeakPulse(last) { master?.triggerSpeakPulse(last) },
    setDrama(mode) {
      stations.setDrama(mode)
      if (mode === 'divine') master?.setPose('meditate')
    },
    alignArmillary(item) {
      daily = item
      deck.preload(item.card)
      ceremony.start('daily')
      stations.alignArmillary()
    },
    startWeighing(item, id) {
      companionId = id
      answer = { ...item, shown: false }
      deck.preload(item.card)
      ceremony.start('yesno')
      stations.startWeighing()
    },
    setDailyCard: (...args) => deck?.setDailyCard(...args),
    setYesNoCard: (...args) => deck?.setYesNoCard(...args),
    setYesNoVerdict: stations.setVerdict,
    setCodexCard(...args) {
      if (args[0]) stations.pulseDrawer()
      deck?.setCodexCard(...args)
    },
    rotateCard: (x, y) => deck?.rotate(x, y),
    replayJournalReading(spread, cards, invoke = false) {
      if (reading && station !== 'ritual') return
      reading = true
      ceremony.start('reading')
      deck.replayJournalReading(spread, cards)
      if (invoke) {
        rail.focus('ritual', mobile, spread.card_count > 3)
        deck.tick(0,true)
        rail.tick(0,true)
      } else rail.frameStory(deck, width, height, true)
    },
    setTone: stations.setTone,
    skipShuffle() {
      if (!ceremony.skipShuffle()) return
      audio.stop()
      pressed = spinning = false
      nodDelay = glance = greeting = 0
      master.endShuffle()
      clearHover()
    },
  }
}
