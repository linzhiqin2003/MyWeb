import * as T from 'three'
import { createArmillary } from './armillary.js'
import { createJournalBook, isJournalPage } from './journalBook3D.js'
import { createHaloMaterial, createSacredSigilMaterial, createIncenseMaterial, createCandleFlameMaterial, createMoonbeamMaterial, createSoftRadialTexture } from './shaders.js'
import { dampAlpha } from './navigation.js'

export const VERDICT_ANGLES = { yes: 0.26, lean_yes: 0.13, unclear: 0, lean_no: -0.13, no: -0.26 }

// The pan pivots are children of the beam. The pendulum has its own world-aligned pivot.
export function stepScale(state, target, dt, out = {}) {
  let { angle, velocity, pendulum = 0, swing = 0 } = state
  for (let left = Math.min(dt, 0.25); left > 0; left -= 1 / 120) {
    const h = Math.min(1 / 120, left)
    velocity += ((target - angle) * 50 - 9 * velocity) * h
    angle += velocity * h
    swing += ((velocity * 0.24 - pendulum) * 38 - swing * 4) * h
    pendulum += swing * h
  }
  out.angle = angle
  out.velocity = velocity
  out.pan = -angle
  out.pendulum = pendulum
  out.swing = swing
  return out
}

const tones = {
  serene: 0x5c7aa6,
  hopeful: 0xd9a968,
  cautionary: 0xa65848,
  transformative: 0x589186,
  conflicted: 0x5c6e91,
}

const DRAMA_LEVELS = {
  normal: { sky: 0.20, moon: 1.22, warmL: 2.35, warmR: 2.75, pool: 2.15, beam: 0.16 },
  ritual: { sky: 0.16, moon: 1.05, warmL: 2.15, warmR: 2.45, pool: 2.45, beam: 0.18 },
  divine: { sky: 0.11, moon: 0.88, warmL: 1.70, warmR: 1.85, pool: 2.80, beam: 0.22 },
  story: { sky: 0.13, moon: 0.94, warmL: 1.95, warmR: 2.10, pool: 2.55, beam: 0.20 },
}

export function createStations(scene, refreshShadows, bookOptions) {
  // Subtle midnight atmospheric depth so far stone corners recede into chiaroscuro mystery
  scene.fog = new T.FogExp2(0x070b0e, 0.072)

  // Strictly ONE shadow-casting light: cool indigo NW moonlight
  const moon = new T.DirectionalLight(0x88b5ee, DRAMA_LEVELS.normal.moon)
  moon.position.set(-3, 4.6, -2.6)
  moon.castShadow = true
  Object.assign(moon.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 0.1, far: 12 })
  moon.shadow.camera.updateProjectionMatrix()
  moon.shadow.bias = -0.0004
  moon.shadow.normalBias = 0.012

  // Warm candle pools + Rembrandt overhead table pool (zero extra shadow passes)
  const warmL = new T.PointLight(0xffa94d, DRAMA_LEVELS.normal.warmL, 4.6, 1.8)
  warmL.position.set(-1.02, 1.44, 0.24)
  const warmR = new T.PointLight(0xffa047, DRAMA_LEVELS.normal.warmR, 4.8, 1.8)
  warmR.position.set(1.06, 1.50, -0.78)
  const tablePool = new T.PointLight(0xffbe6b, DRAMA_LEVELS.normal.pool, 3.6, 1.75)
  tablePool.position.set(0, 1.86, 0.10)

  // Dynamic moving oracle spotlight gliding over the currently narrated 3D card
  const cardSpot = new T.PointLight(0xffda8c, 0, 1.65, 1.8)
  cardSpot.position.set(0, 1.24, 0)
  const normal = new T.Vector3()

  // The iron corona shares one warm pool over the two instruments and the
  // reader. Leave the moon as the only shadow caster.
  const lantern = new T.PointLight(0xffb66b, 1.65, 4.1, 1.85)
  lantern.position.set(0, 2.94, -1.33)
  const sky = new T.HemisphereLight(tones.serene, 0x1b120b, DRAMA_LEVELS.normal.sky)
  const tint = new T.Color(tones.serene)
  scene.add(moon, warmL, warmR, tablePool, cardSpot, lantern, sky)

  const beamMat = createMoonbeamMaterial()
  beamMat.uniforms.uOpacity.value = DRAMA_LEVELS.normal.beam
  const beam = new T.Mesh(new T.CylinderGeometry(0.42, 0.92, 4.8, 24, 1, true), beamMat)
  beam.position.set(-1.38, 1.88, -1.42)
  beam.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(-1, 0.92, -0.9).normalize())
  scene.add(beam)

  const radial = createSoftRadialTexture('#fff', 'rgba(255,255,255,0)')
  const positions = new Float32Array(140 * 3)
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = Math.random() * 4.4 - 2.2
    positions[i + 1] = 0.85 + Math.random() * 1.95
    positions[i + 2] = Math.random() * 3.0 - 2.2
  }
  const dust = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({
    size: 0.015, color: 0xffdc8f, map: radial, transparent: true, opacity: 0.72, depthWrite: false,
  }))
  dust.geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  scene.add(dust)

  const flame = createCandleFlameMaterial()
  flame.forceSinglePass = true
  const shape = new T.PlaneGeometry(0.055, 0.075, 1, 4).translate(0, 0.036, 0)
  const seeds = new T.InstancedBufferAttribute(new Float32Array(14), 1)
  shape.setAttribute('aSeed', seeds)
  const wicks = new T.InstancedMesh(shape, flame, 14)
  const halos = new T.InstancedMesh(new T.PlaneGeometry(), createHaloMaterial(flame), 7 + 16)
  const cross = new T.Matrix4().makeRotationY(Math.PI / 2)
  const wickMatrix = new T.Matrix4()
  wicks.count = halos.count = 0
  wicks.frustumCulled = halos.frustumCulled = false
  const sigil = new T.Mesh(new T.PlaneGeometry(1.48, 1.48), createSacredSigilMaterial())
  sigil.rotation.x = -Math.PI / 2
  sigil.position.y = 0.81245
  sigil.visible = false
  const incense = new T.Mesh(new T.PlaneGeometry(0.16, 0.46).translate(0, 0.23, 0), createIncenseMaterial())
  incense.position.y = 0.189
  scene.add(wicks, halos, sigil)

  const pans = []
  let hovering = false, gleam = 0
  const armillary = createArmillary()
  let journal
  let drawer, drawerBase, scale, quartz, target = 0, open = false, time = 0, dustTime = 0
  let dramaKey = 'normal', weighing = -1, verdict = null, settled = false, settling = false, flash = 0
  const spring = { angle: 0, velocity: 0, pendulum: 0, swing: 0 }

  function attach(root) {
    const find = id => root.getObjectByName(id)
    const pages = find('Journal_Book')?.children.find(isJournalPage)
    if (pages) journal = createJournalBook(pages, bookOptions)
    if (find('Armillary_Core')) armillary.attach(root)
    find('Prop_Censer')?.add(incense)
    if (find('Cabinet_DrawerActive')) {
      drawer = find('Cabinet_DrawerActive')
      drawerBase = drawer.position.z
    }
    if (find('Scale_Beam')) {
      scale = ['Beam', 'PanLeft', 'PanRight', 'Pendulum'].map(name => find('Scale_' + name))
      for (const name of ['Scale_PanLeft_2','Scale_PanRight_2']) {
        const rim = find(name)
        rim.material = rim.material.clone()
        rim.material.emissive.set(0xffcb72)
        rim.material.emissiveIntensity = 0
        pans.push(rim.material)
      }
      quartz = find('Scale_Pendulum_3').material
      quartz.emissive.set(0xffda8c)
      quartz.emissiveIntensity = 0
    }
    root.updateMatrixWorld(true)
    root.traverse(anchor => {
      const lamps = anchor.userData.lampCenters
      if (lamps) {
        const matrix = new T.Matrix4()
        for (let i = 0; i < lamps.length; i += 3) {
          matrix.makeScale(2.25, 2.25, 2.25).setPosition(lamps[i], lamps[i + 1], lamps[i + 2])
          halos.setMatrixAt(halos.count++, matrix.premultiply(anchor.matrixWorld))
        }
        halos.instanceMatrix.needsUpdate = true
      }
      if (!anchor.name.startsWith('Anchor_Flame_')) return
      const n = wicks.count / 2
      halos.setMatrixAt(halos.count++, anchor.matrixWorld)
      seeds.setX(wicks.count, n * 0.618).setX(wicks.count + 1, n * 0.618)
      wicks.setMatrixAt(wicks.count++, anchor.matrixWorld)
      wicks.setMatrixAt(wicks.count++, wickMatrix.multiplyMatrices(anchor.matrixWorld, cross))
      wicks.instanceMatrix.needsUpdate = halos.instanceMatrix.needsUpdate = seeds.needsUpdate = true
    })
  }

  function quality(mobile, level) {
    journal?.quality(mobile, level)
    const size = mobile ? 512 : 1024
    if (moon.shadow.mapSize.width !== size) {
      moon.shadow.mapSize.set(size, size)
    }
    const count = mobile ? 60 : 140
    dust.geometry.setDrawRange(0, level === 'high' ? count : level === 'medium' ? count / 2 : 0)
    dust.visible = level !== 'low'
  }

  function tickScale(dt, reduced) {
    if (weighing >= 0) {
      weighing += dt
      if (verdict !== null && (reduced || weighing >= 1.35)) {
        settling = true
        target = VERDICT_ANGLES[verdict] ?? 0
      } else target = reduced ? 0 : (.148+.024*Math.sin(weighing*1.2)) * Math.sin(2 * Math.PI * .77 * weighing)
    }
    const old = spring.angle
    stepScale(spring, target, dt, spring)
    if (reduced) {
      spring.angle = target
      spring.pan = -target
      spring.velocity = spring.pendulum = spring.swing = 0
    }
    flash = Math.max(0, flash - dt * 1.35)
    if (weighing >= 0 && !settling && old * spring.angle < 0) flash = 0.38
    if (settling && Math.abs(target - spring.angle) < 0.004 && Math.abs(spring.velocity) < 0.026) {
      weighing = -1
      settled = true
      settling = false
      flash = reduced ? 0 : .88
    }
    if (scale) {
      scale[0].rotation.z = spring.angle
      scale[1].rotation.z = scale[2].rotation.z = spring.pan
      scale[3].rotation.z = spring.pendulum
      const glimmer = weighing >= 0 && !settling && !reduced ? .28+.2*Math.sin(weighing*6.2) : 0
      quartz.emissiveIntensity = flash+glimmer
      for (let i=0; i<2; i++) {
        const chosen = !target || (i === 0 ? target > 0 : target < 0)
        pans[i].emissiveIntensity = glimmer + (chosen || !settled ? flash : 0)
      }
    }
  }

  function tick(dt, reduced, low, fx, live) {
    if (!reduced) {
      time += dt
      dustTime += dt * (1 - 0.76 * fx.sync)
    }
    const a = reduced ? 1 : dampAlpha(4.0, dt)
    const preset = DRAMA_LEVELS[dramaKey] || DRAMA_LEVELS.normal

    sky.color.lerp(tint, a)
    sky.intensity += (preset.sky - sky.intensity) * a
    moon.intensity += (preset.moon - moon.intensity) * a
    tablePool.intensity += (preset.pool + 0.38 * fx.draw * fx.intensity - tablePool.intensity) * a
    beamMat.uniforms.uOpacity.value += (preset.beam - beamMat.uniforms.uOpacity.value) * a

    if (live.mesh && live.weight > 0) {
      normal.set(0, 1, 0).applyQuaternion(live.mesh.quaternion)
      cardSpot.position.copy(live.mesh.position).addScaledVector(normal, 0.42)
      cardSpot.position.y += 0.06
    }
    cardSpot.intensity += (0.79 * live.weight - cardSpot.intensity) * (reduced ? 1 : dampAlpha(12, dt))

    // Bake once when the drawer reaches its stop, never on every smoothing step.
    if (drawer) {
      const end = drawerBase + (open ? 0.26 : 0)
      const gap = end - drawer.position.z
      if (gap && (reduced || Math.abs(gap) < 0.001)) {
        drawer.position.z = end
        refreshShadows?.()
      } else drawer.position.z += gap * a
    }
    armillary.tick(dt, reduced)
    tickScale(dt, reduced)
    const glyph = sigil.material.uniforms
    gleam += (Number(hovering) - gleam) * (reduced ? 1 : dampAlpha(9, dt))
    const accent = Math.max(gleam * 0.24, live.shimmer || 0)
    sigil.visible = fx.draw > 0 || accent > 0.002
    glyph.uTime.value = time
    glyph.uDraw.value = accent > 0.002 ? 1 : fx.draw
    glyph.uIntensity.value = fx.draw > 0 ? fx.intensity : accent
    glyph.uRipple.value = fx.ripple ?? -1
    glyph.uDouble.value = Number(!!fx.double)
    glyph.uEcho.value = fx.echo
    glyph.uRotation.value = fx.rotation
    if (live.hover) glyph.uHover.value.set(live.hover.x, -live.hover.z)
    else glyph.uHover.value.set(2, 2)
    const smoke = incense.material.uniforms
    smoke.uTime.value = time
    smoke.uCurl.value = fx.curl
    smoke.uStrength.value = 0.10 + fx.curl * 0.085
    const dustLift = dramaKey === 'divine' ? 0.12 : dramaKey === 'story' ? 0.06 : 0
    dust.rotation.y = Math.sin(dustTime * 0.14) * 0.16
    dust.position.y += (Math.sin(dustTime * 0.36) * 0.056 + dustLift - dust.position.y) * a
    dust.material.opacity = live.mesh && !live.weight && dramaKey === 'ritual' ? 0.40 : 0.72

    flame.uniforms.uTime.value = time
    flame.uniforms.uSync.value = fx.sync
    flame.uniforms.uSwell.value = fx.swell
    const surge = 1 + 0.18 * (fx.swell - 1) / 0.38
    const flicker = reduced || low ? 0 : 1 - fx.sync
    const l = 0.11 * Math.sin(time * 7.1) + 0.06 * Math.cos(time * 13.7)
    const r = 0.12 * Math.cos(time * 5.6) + 0.05 * Math.sin(time * 11.3)
    const fade = reduced ? 1 : dampAlpha(14, dt)
    warmL.intensity += (preset.warmL * surge + l * flicker - warmL.intensity) * fade
    warmR.intensity += (preset.warmR * surge + r * flicker - warmR.intensity) * fade
  }

  return {
    attach, tick, quality,
    get journal() { return journal },
    leaveJournal() { journal?.hide() },
    hoverRitual(value) { hovering = value },
    get aligned() { return armillary.aligned },
    get settled() { return settled },
    get settling() { return settling },
    alignArmillary: armillary.align,
    startConjunction: armillary.conjoin,
    finishConjunction: armillary.release,
    get conjoined() { return armillary.conjoined },
    startWeighing() { weighing = 0; verdict = null; settled = settling = false },
    setDrama(mode) { dramaKey = DRAMA_LEVELS[mode] ? mode : 'normal' },
    setVerdict(value) {
      if (weighing >= 0) verdict = value === 'conditional' ? 'unclear' : value || 'unclear'
      else target = VERDICT_ANGLES[value] ?? 0
    },
    reset() {
      hovering = false
      armillary.reset()
      weighing = -1
      target = flash = 0
      settled = settling = false
    },
    setTone(value) { tint.set(tones[value] ?? tones.serene) },
    setDrawer(value) { open = value },
    pulseDrawer() {
      open = true
      if (drawer) drawer.position.z = Math.min(drawer.position.z, drawerBase + 0.14)
    },
    releaseShadow() {
      moon.shadow.dispose()
      moon.shadow.map = null
      moon.shadow.mapPass = null
    },
    dispose() {
      journal?.dispose()
      moon.shadow.dispose()
      if (!incense.parent) { incense.geometry.dispose(); incense.material.dispose() }
    },
  }
}
