import { Vector3, Euler, Quaternion, MathUtils } from 'three'
import { constrainFrame, createEnvelope, solveStoryFrame, storyEye, storyRailX, storyShot } from './storyFraming.js'
import { motionDelta, moveInAtelier, dampAlpha } from './navigation.js'
import { solveJournalFrame } from './journalFraming.js'

// Eye, look target, vertical field of view.
const shots = {
  overview: [[0, 2.12, 2.78, 0, 1.09, -0.48, 52], [0, 2.08, 1.87, 0, 1.05, -0.34, 71]],
  ritual: [[0, 2.12, 1.56, 0, 1.04, -0.14, 53], [0, 1.88, 0.74, 0, 0.94, -0.18, 90]],
  daily: [[-1.48, 1.72, -0.02, -1.93, 1.44, -1.46, 38], [-1.53, 1.73, -0.16, -1.91, 1.34, -1.38, 51]],
  yesno: [[1.43, 1.68, -0.18, 1.87, 1.34, -1.80, 36], [1.58, 1.67, -0.05, 1.99, 1.15, -1.78, 56]],
  codex: [[0, 1.63, -0.58, 0, 1.56, -2.1, 42], [0, 1.7, -0.62, 0, 1.54, -2, 62]],
}

export function createAtelierCamera(camera, pointer) {
  const goal = new Vector3(), delta = new Vector3(), angles = new Euler(0, 0, 0, 'YXZ')
  const orientation = new Quaternion(), keys = new Set()
  const start = new Vector3(), fromRotation = new Quaternion()
  let invocation = null, readingTop = 0
  const live = createEnvelope(), solution = {}, limited = {}
  let station = 'overview', yaw = 0, pitch = 0, fov = 52
  let initialized = false, dense = false, mobile = false, intro = false
  let preview = false, deck = null, width = 0, height = 0, dialogue = 0, safe = 0
  let elapsed = 0, initialFov = 0, initialOffset = 0, offset = 0

  let stationDeck, freeLook = false
  const frame = { fanTop: 0, side: 0, bottom: 0 }
  let shotTime = 0, shotIndex = -1, finale = false, pondering = false
  let fromX = 0, fromPush = 0, x = 0, push = 0
  let journal = null

  function frameJournal(mesh, mode) {
    if (!mesh || !width || !height) return
    invocation = null
    if (journal && journal.mode === mode && journal.width === width && journal.height === height &&
        journal.safe === safe && journal.dialogue === dialogue) return
    const lens = solveJournalFrame(mesh, { width, height, mode, safeTop: safe, bottomBoundary: dialogue || height })
    start.copy(camera.position)
    fromRotation.copy(camera.quaternion)
    initialFov = camera.fov
    initialOffset = camera.view?.enabled ? camera.view.offsetY : 0
    const startX = camera.view?.enabled ? camera.view.offsetX : 0
    journal = { mesh, mode, width, height, safe, dialogue, lens, startX }
    elapsed = 0
    frame.side = lens.side
    frame.bottom = lens.bottom
  }

  function journalTick(dt, reduced) {
    const { lens, startX } = journal
    if (elapsed >= 0.55) return
    elapsed = reduced ? 0.55 : Math.min(0.55, elapsed + dt)
    const t = MathUtils.smootherstep(elapsed, 0, 0.55)
    camera.position.lerpVectors(start, lens.eye, t)
    camera.quaternion.slerpQuaternions(fromRotation, lens.rotation, t)
    camera.fov = MathUtils.lerp(initialFov, lens.fov, t)
    offset = MathUtils.lerp(initialOffset, lens.offsetY, t)
    camera.setViewOffset(width, height, MathUtils.lerp(startX, lens.offsetX, t), offset, width, height)
  }

  function setStoryBeat(beat) {
    shotTime = 0
    fromX = x
    fromPush = push
    shotIndex = beat?.kind === 'card' ? Math.max(0, beat.cardIndex) : -1
    finale = beat?.kind === 'advice'
  }

  function frameStory(cards, w, h, direct = false, selecting = false) {
    if (invocation) {
      invocation = null
      elapsed = .78
    }
    if (!deck || preview !== selecting || width !== w || height !== h) {
      start.copy(camera.position)
      fromRotation.copy(camera.quaternion)
      initialFov = camera.fov
      initialOffset = offset
      elapsed = direct ? 0.78 : 0
    }
    const wasPreview = preview
    preview = selecting
    deck = cards
    width = w
    height = h
    if (preview) {
      x = 0
      if (!wasPreview) push = 0
    }
    solveStoryFrame(preview ? deck.previewBounds() : deck.storyBounds(w), w, h, dialogue, safe, solution)
    keys.clear()
  }

  function setDialogueBounds(bounds) {
    dialogue = bounds?.top || 0
    safe = bounds?.safe || 0
    readingTop = bounds?.readingTop || 0
    if (journal) frameJournal(journal.mesh, journal.mode)
    else if (invocation) solveStoryFrame(deck.storyBounds(width), width, height, readingTop, safe, solution)
    else if (deck) frameStory(deck, width, height, false, preview)
  }

  function storyTick(dt, reduced) {
    elapsed = reduced ? 0.78 : Math.min(0.78, elapsed + dt)
    const a = MathUtils.smootherstep(elapsed, 0, 0.78)
    if (!preview) {
      shotTime = reduced ? 2 : Math.min(2, shotTime + dt)
      const rail = storyRailX(deck.storyX(shotIndex), width)
      x = MathUtils.lerp(fromX, rail, MathUtils.smootherstep(shotTime, 0, finale ? 0.52 : 0.76))
      // The return takes 520ms. Wait for the felt before moving closer.
      push = finale ? MathUtils.lerp(fromPush, 1, MathUtils.smootherstep(shotTime, 0.56, 1.72))
        : fromPush * (1 - MathUtils.smootherstep(shotTime, 0, 0.46))
    } else {
      x = 0
      const targetPush = reduced || !pondering ? 0 : 0.24
      push = reduced ? 0 : MathUtils.lerp(push, targetPush, dampAlpha(pondering ? 3.2 : 5.2, dt))
    }
    storyShot(storyEye[Number(width < 500)], x, push, goal, orientation)
    camera.position.lerpVectors(start, goal, a)
    camera.quaternion.slerpQuaternions(fromRotation, orientation, a)
    const k = reduced ? 1 : dampAlpha(10, dt)
    let nextFov = a < 1 ? MathUtils.lerp(initialFov, solution.fov, a) : MathUtils.lerp(camera.fov, solution.fov, k)
    let nextOffset = a < 1 ? MathUtils.lerp(initialOffset, solution.offset, a) : MathUtils.lerp(offset, solution.offset, k)
    // Clamp the interpolated lens to the actual animated corners before rendering.
    live.begin(camera.position, camera.quaternion)
    if (preview) deck.includePreviewBounds(live)
    else deck.includeCards(live)
    constrainFrame(live.result, width, height, dialogue, safe, nextFov, nextOffset, limited)
    nextFov = limited.fov
    nextOffset = limited.offset
    if (!camera.view?.enabled || camera.view.width !== width || camera.view.height !== height ||
        Math.abs(camera.fov - nextFov) > 0.00001 || Math.abs(offset - nextOffset) > 0.00001) {
      camera.fov = nextFov
      offset = nextOffset
      camera.setViewOffset(width, height, 0, offset, width, height)
    }
  }

  function invoke(v, portrait) {
    journal = null
    pondering = false
    if (invocation !== v) {
      start.copy(camera.position)
      fromRotation.copy(camera.quaternion)
      initialFov = camera.fov
      initialOffset = offset
    }
    invocation = v
    mobile = portrait
    deck = stationDeck
    preview = false
    x = push = fromX = fromPush = 0
    solveStoryFrame(deck.storyBounds(width), width, height, readingTop, safe, solution)
  }

  function invocationTick() {
    const v = invocation
    const a = MathUtils.smootherstep(v.time, 0, v.plan.rise)
    const yaw = MathUtils.degToRad(mobile ? -2+5*v.orbit : -6+14*v.orbit) * a
    const distance = start.z - (mobile ? .04 : .07) * a
    camera.position.set(start.x+Math.sin(yaw)*distance, start.y-.034*a, distance*Math.cos(yaw))
    const down = Math.atan2(1.095-camera.position.y, distance+.22)
    orientation.setFromEuler(angles.set(down, yaw*.81, 0))
    camera.quaternion.slerpQuaternions(fromRotation,orientation,a)
    storyShot(storyEye[Number(width < 500)],0,0,goal,orientation)
    camera.position.lerp(goal,v.entry)
    camera.quaternion.slerp(orientation,v.entry)
    live.begin(camera.position,camera.quaternion)
    deck.includeCards(live)
    deck.includeInvocation(live)
    if (v.entry < 1) live.box(-.57,1,-1.53,.57,1.46,-.88)
    const top = MathUtils.lerp(dialogue || height,readingTop || height-(width<500 ? 264 : 236),v.entry)
    const lens = MathUtils.lerp(initialFov, mobile ? 60 : 46, a)
    constrainFrame(live.result,width,height,top,safe,MathUtils.lerp(lens,solution.fov,v.entry),
      MathUtils.lerp(initialOffset*(1-a),solution.offset,v.entry),limited)
    camera.fov = limited.fov
    offset = limited.offset
    camera.setViewOffset(width,height,0,offset,width,height)
    const focal = height/(2*Math.tan(MathUtils.degToRad(camera.fov/2)))
    frame.side = width/2-focal*live.result.maxX
    frame.bottom = top-(height/2-offset-focal*live.result.minY)
  }

  function establish() {
    intro = true
    if (mobile) goal.set(-0.12, 1.86, 1.18)
    else goal.set(-0.20, 1.95, 1.58)
    pitch = mobile ? -0.45 : -0.425
    yaw = mobile ? -0.075 : -0.096
    fov = mobile ? 62 : 49
  }

  function focus(next, isMobile, wideSpread = dense) {
    invocation = null
    journal = null
    pondering = false
    intro = freeLook = false
    deck = null
    x = push = 0
    setStoryBeat(null)
    if (!preview || next !== 'ritual') {
      offset = 0
      if (camera.view?.enabled) camera.clearViewOffset()
    }
    preview = false
    dense = wideSpread
    mobile = isMobile
    station = next
    const p = next === 'ritual' && !isMobile && !dense
      ? [0, 1.84, 1.28, 0, 1.07, -0.22, 55]
      : (shots[next] || shots.overview)[isMobile ? 1 : 0]
    goal.fromArray(p)
    yaw = Math.atan2(p[0] - p[3], p[2] - p[5])
    pitch = Math.atan2(p[4] - p[1], Math.hypot(p[0] - p[3], p[2] - p[5]))
    fov = p[6]
    if (!isMobile && next === 'overview') fov = Math.min(82, Math.max(46, 2 * Math.atan(0.90 / camera.aspect) * 180 / Math.PI))
    if (!isMobile && next === 'ritual') fov = Math.max(p[6], 66 / camera.aspect)
    if (isMobile && camera.aspect < 0.44) fov += Math.min(14, (0.44 - camera.aspect) * 110)
    if (!isMobile && next === 'codex') fov = Math.max(42, 49 / camera.aspect)

    keys.clear()

    if (!initialized) {
      initialized = true
      // Cinematic opening entrance dolly: start slightly further back and glide gently in
      camera.position.set(goal.x, goal.y + 0.12, goal.z + 0.46)
      camera.quaternion.setFromEuler(angles.set(pitch + 0.04, yaw, 0))
      camera.fov = fov + 4
      camera.updateProjectionMatrix()
    }
  }

  function frameStation(a) {
    // Compute a lens for the current pose, without feeding the clamped lens
    // back into the dolly. Unconstrained navigation still owns free look.
    live.begin(camera.position, camera.quaternion, false)
    const fanSlope = stationDeck.includeStationBounds(live)
    const bounds = live.result
    // During a cut from behind another station its subject may still be
    // behind the near plane. Do not open the lens to 180 degrees.
    if (bounds.maxX > 2 || bounds.maxY > 2 || bounds.minY < -2 || !Number.isFinite(bounds.minY)) return false
    const top = dialogue || height
    solveStoryFrame(bounds, width, height, top, safe, solution)
    const target = Math.max(fov, solution.fov)
    const lens = MathUtils.lerp(camera.fov, target, a)
    const centered = station === 'ritual' || station === 'overview' ? 0 : solution.offset
    constrainFrame(bounds, width, height, top, safe, lens, MathUtils.lerp(offset, centered, a), limited)
    camera.fov = limited.fov
    offset = limited.offset
    camera.setViewOffset(width, height, 0, offset, width, height)
    const f = height / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)))
    const center = height / 2 - offset
    frame.fanTop = fanSlope == null ? 0 : center - f * fanSlope
    frame.side = width / 2 - f * bounds.maxX
    frame.bottom = top - (center - f * bounds.minY)
    return true
  }

  function tick(dt, reduced) {
    if (invocation) return invocationTick()
    if (journal) return journalTick(dt, reduced)
    if (deck) return storyTick(dt, reduced)
    if (station === 'overview' && keys.size) {
      freeLook = true
      const x = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'))
      const z = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'))
      motionDelta(x, z, yaw, dt * 1.6, delta)
      moveInAtelier(goal, delta.x, delta.z, goal)
    }
    const strength = reduced || intro || station === 'codex' ? 0 : 0.014
    angles.set(pitch + pointer.y * strength, yaw - pointer.x * strength, 0)
    const speed = intro ? 8 : station === 'ritual' ? 6 : 4.4
    const a = reduced ? 1 : dampAlpha(speed, dt)
    camera.position.lerp(goal, a)
    camera.quaternion.slerp(orientation.setFromEuler(angles), a)
    if (mobile && !freeLook && stationDeck && frameStation(a)) return
    // Carry the shifted optical centre through the cut to consecration.
    if (camera.view?.enabled) {
      offset *= 1 - a
      if (Math.abs(offset) < 0.05) {
        offset = 0
        camera.clearViewOffset()
      } else camera.setViewOffset(camera.view.width, camera.view.height, 0, offset, camera.view.width, camera.view.height)
    }
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov += (fov - camera.fov) * a
      camera.updateProjectionMatrix()
    }
  }

  return {
    tick, focus, establish, frameStory, frameJournal, invoke, setStoryBeat, setDialogueBounds, keys, frame,
    setPondering(value) { pondering = Boolean(value) },
    setViewport(cards, w, h) {
      stationDeck = cards
      width = w
      height = h
    },
    framePreview(cards, w, h) { frameStory(cards, w, h, false, true) },
    drag(x, y) {
      freeLook = true
      yaw += x * 0.004
      pitch = Math.max(-1.32, Math.min(1.12, pitch + y * 0.004))
    },
  }
}
