import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { createCeremony, ORBIT_START, SHUFFLE_END, SPLIT_START } from './ceremony.js'
import { createAtelierCamera } from './atelierCamera.js'
import { createCardDeck } from './cardDeck3D.js'
import { createStations, VERDICT_ANGLES } from './stations3D.js'
import { readModel } from './modelFixture.js'

const { cards, spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
const cross = spreads.find(item => item.name === 'celtic_cross')
const three = spreads.find(item => item.name === 'three_card')

async function fixture(t, spread = three) {
  const scene = new T.Scene()
  const cues = [], done = [], loads = []
  t.mock.method(T.TextureLoader.prototype, 'load', url => {
    loads.push(url)
    return new T.Texture()
  })
  globalThis.document = { createElement: () => ({ getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {},
  }) }) }
  const ceremony = createCeremony({ ceremonyCue: c => cues.push(c), ceremonyDone: c => done.push(c) })
  let refreshes = 0
  const stations = createStations(scene, () => { refreshes++ })
  const audio = { playDealCard() {}, playRevealChime() {}, playHoverTick() {} }
  const model = await readModel('tarot-card')
  const deck = createCardDeck({ scene, model, audio, maxAniso: 1, ceremony,
    cue: (k, i) => cues.push(k + i) })
  const phase = name => {
    deck.setRitualState(name, spread)
    ceremony.start(name)
    if (name === 'shuffle') deck.triggerShuffle()
  }
  deck.setStation('ritual')
  phase('question')
  function tick(dt, reduced = false) {
    ceremony.tick(dt, reduced)
    deck.tick(dt, reduced)
    stations.tick(dt, reduced, false, ceremony.fx, deck.live)
    ceremony.finishFrame(deck, stations, reduced)
  }
  function run(n) { for (let i = 0; i < n; i++) tick(0.01) }
  t.after(() => {
    ceremony.dispose()
    deck.dispose()
    stations.dispose()
    delete globalThis.document
  })
  return { scene, ceremony, deck, stations, phase, tick, run, cues, done, loads, refreshes: () => refreshes }
}

test('shuffle cues, landing hold and trace complete only after the last flight, then 920ms staggered reveals', async t => {
  const { deck, scene, phase, cues, run, done, loads } = await fixture(t)
  phase('shuffle')
  run(164)
  assert.deepEqual(cues, ['consecrate'])
  run(190)
  assert.deepEqual(cues, ['consecrate', 'split'])
  run(185)
  assert.deepEqual(cues, ['consecrate', 'split', 'orbit'])
  assert.deepEqual(done, [])
  run(2)
  assert.deepEqual(done, ['shuffle'])
  phase('pick')
  deck.placeCard(0, cards[0])
  deck.placeCard(1, cards[1])
  run(35)
  deck.placeCard(2, cards[2])
  assert.equal(loads.length, 4)
  phase('dealing')
  const thread = scene.children.find(o => o.isLineSegments)
  assert.equal(thread.geometry.drawRange.count, 4)
  run(47)
  assert.equal(deck.dealt, false)
  run(17)
  assert.equal(thread.material.uniforms.uTrace.value, 0)
  run(30)
  assert.ok(thread.visible)
  assert.ok(thread.material.uniforms.uTrace.value < 1)
  run(23)
  assert.deepEqual(done, ['shuffle'])
  run(3)
  assert.deepEqual(done, ['shuffle', 'dealing'])
  phase('reveal')
  for (let i = 0; i < 3; i++) deck.revealCard(i, cards[i], i === 1, 0.26 * i)
  run(13)
  assert.ok(!cues.includes('glint0'))
  run(34)
  assert.ok(cues.includes('glint0'))
  const dust = scene.children.find(o => o.geometry?.attributes.aBorn)
  assert.equal(dust.geometry.attributes.aBorn.count, 32)
  assert.equal(dust.visible, true)
  run(96)
  assert.ok(!done.includes('reveal'))
  run(2)
  assert.deepEqual(done, ['shuffle', 'dealing', 'reveal'])
  assert.equal(cues.filter(c => c.startsWith('readable')).length, 3)
  assert.equal(loads.length, 4)
  phase('reading')
  run(41)
  const fan = scene.children.find(o => o.isInstancedMesh && Array.isArray(o.material))
  assert.ok(fan.visible)
  run(2)
  assert.ok(!fan.visible)
})

test('undo cancels a live ripple and an in-progress constellation without stale completion', async t => {
  const { deck, scene, phase, run, done } = await fixture(t)
  phase('pick')
  for (let i = 0; i < 3; i++) deck.placeCard(i, cards[i])
  phase('dealing')
  run(72)
  const rings = scene.children.find(o => o.geometry?.attributes.aBurst)
  assert.equal(rings.geometry.parameters.width, 0.44)
  assert.equal(rings.count, 3)
  assert.ok(rings.geometry.attributes.aBurst.getX(2) > 0)
  const line = scene.children.find(o => o.isLineSegments)
  assert.ok(line.visible)
  phase('pick')
  deck.undoCard(2)
  run(1)
  assert.equal(rings.geometry.attributes.aBurst.getX(2), -1)
  assert.equal(line.visible, false)
  run(100)
  assert.deepEqual(done, [])
  assert.equal(deck.availableIndex(), 2)
})

test('reduced motion finishes on the first frame, disposal invalidates pending cues', async t => {
  const { deck, ceremony, phase, tick, done, cues } = await fixture(t)
  phase('shuffle')
  tick(0, true)
  phase('pick')
  for (let i = 0; i < 3; i++) deck.placeCard(i, cards[i])
  phase('dealing')
  tick(0, true)
  phase('reveal')
  for (let i = 0; i < 3; i++) deck.revealCard(i, cards[i], true, i * 0.26)
  tick(0, true)
  assert.deepEqual(done, ['shuffle', 'dealing', 'reveal'])
  assert.equal(cues.some(c => c.startsWith('glint')), false)
  phase('shuffle')
  const length = cues.length
  ceremony.dispose()
  deck.dispose()
  tick(3)
  assert.equal(cues.length, length)
  assert.equal(done.length, 3)
})

test('journal replay, omitted narrative, rapid retargeting, cross thread anchors, finale and restarting', async t => {
  const { ceremony, deck, scene, cues, run } = await fixture(t, cross)
  deck.replayJournalReading(cross, cards.slice(0, 10))
  ceremony.start('reading')
  ceremony.setBeat('opening', true)
  run(80)
  assert.equal(deck.pickables.length, 10)
  assert.ok(deck.pickables.every(o => o.position.y > 0.855))
  assert.ok(ceremony.fx.echo > 0)
  const line = scene.children.find(o => o.isLineSegments)
  assert.equal(line.geometry.drawRange.count, 14)
  const anchor = line.geometry.attributes.position.array.slice()
  ceremony.setBeat('card')
  for (const i of [2, 3, 4, 1, 0]) { deck.setSpotlight(i); run(8) }
  run(64)
  assert.deepEqual(cues, ['glint0'])
  assert.deepEqual(line.geometry.attributes.position.array, anchor)
  assert.equal(deck.live.mesh, deck.pickables[0])
  assert.equal(deck.live.mesh.position.y, 1.06)
  deck.setSpotlight(-1)
  ceremony.setBeat('advice')
  run(120)
  assert.ok(deck.pickables[0].position.y < deck.pickables[1].position.y)
  assert.equal(ceremony.fx.draw, 0)
  assert.equal(ceremony.fx.sync, 0)
  ceremony.setBeat('narrative')
  run(180)
  assert.equal(ceremony.fx.draw, 1)
  assert.ok(ceremony.fx.echo > 0.99)
})

test('camera clamps entry and resize against live corners, ignores parallax and clears its lens on exit', async t => {
  const { deck, phase, tick } = await fixture(t, cross)
  const camera = new T.PerspectiveCamera(55, 1.6, 0.035, 19)
  const pointer = new T.Vector2()
  const rail = createAtelierCamera(camera, pointer)
  rail.focus('ritual', false, true)
  rail.tick(1, true)
  phase('pick')
  for (let i = 0; i < 10; i++) deck.placeCard(i, cards[i])
  tick(0, true)
  phase('reveal')
  for (let i = 0; i < 10; i++) deck.revealCard(i, cards[i], i % 2 === 1)
  tick(0, true)
  phase('reading')
  const corner = new T.Vector3()
  for (const [w,h] of [[1280,800],[390,844],[320,568],[768,1024]]) {
    deck.layout(w < 800, w < 500)
    rail.frameStory(deck, w, h)
    deck.setSpotlight(1)
    let top = h - 218
    rail.setDialogueBounds({ top, height: 200 })
    for (let frame = 0; frame < 90; frame++) {
      if (frame === 24) { top -= 42; rail.setDialogueBounds({ top, height: 200 }) }
      pointer.set(Math.sin(frame), Math.cos(frame))
      tick(1/60)
      rail.tick(1/60, false)
      camera.updateMatrixWorld()
      assert.equal(deck.pickables.length, 10)
      for (const mesh of deck.pickables) for (let k = 0; k < 8; k++) {
        corner.set(k & 1 ? 0.0825 : -0.0825, k & 2 ? 0.0019 : -0.0019, k & 4 ? 0.1425 : -0.1425)
        mesh.localToWorld(corner).project(camera)
        assert.ok((1 - Math.abs(corner.x)) * w / 2 >= 16)
        assert.ok(top - (1 - corner.y) * h / 2 >= 20)
      }
    }
    assert.ok(Math.abs(camera.rotation.y) < 1e-7)
  }
  rail.focus('overview', false)
  assert.equal(camera.view.enabled, false)
})

test('station GLBs use two flame batches, one shadow caster, zenith hold, and a spring-settled verdict', async t => {
  const { ceremony, stations, scene, tick, run, done } = await fixture(t)
  for (const name of ['station-armillary', 'divination-table', 'station-lectern', 'station-cabinet', 'station-scale']) {
    const model = await readModel(name)
    scene.add(model)
    stations.attach(model)
  }
  const batches = scene.children.filter(o => o.isInstancedMesh && o.material.uniforms?.uSwell)
  assert.deepEqual(batches.map(b => b.count), [14, 7])
  const room = await readModel('atelier-room')
  scene.add(room)
  stations.attach(room)
  assert.deepEqual(batches.map(b => b.count), [14, 23])
  assert.equal(scene.children.filter(o => o.isLight && o.castShadow).length, 1)
  ceremony.start('daily')
  stations.alignArmillary()
  run(96)
  const outer = scene.getObjectByName('Armillary_RingOuter')
  const zenith = outer.quaternion.clone()
  assert.ok(Math.abs(new T.Vector3(0, 0.283840, 0.958872).applyQuaternion(zenith).y) < 1e-5)
  run(13)
  assert.deepEqual(done, [])
  run(3)
  assert.deepEqual(done, ['daily'])
  assert.ok(zenith.equals(outer.quaternion))
  run(75)
  assert.ok(!zenith.equals(outer.quaternion))
  ceremony.start('yesno')
  stations.startWeighing()
  stations.setVerdict('lean_yes')
  run(134)
  assert.equal(stations.settling, false)
  run(4)
  assert.equal(stations.settling, true)
  run(180)
  assert.deepEqual(done, ['daily', 'yesno'])
  assert.ok(Math.abs(scene.getObjectByName('Scale_Beam').rotation.z - VERDICT_ANGLES.lean_yes) < 0.001)
  ceremony.start('yesno')
  stations.startWeighing()
  run(200)
  assert.equal(stations.settled, false)
  stations.setVerdict('unclear')
  tick(0, true)
  assert.equal(stations.settled, true)
  assert.equal(scene.getObjectByName('Scale_Beam').rotation.z, 0)
})


function cardBox(geometry) {
  geometry.computeBoundingBox()
  return new OBB().fromBox3(geometry.boundingBox)
}

test('radial orbit has clear gilt gaps throughout the wheel, all 22/15 GLB boxes disjoint', async t => {
  const { deck, scene, phase, tick } = await fixture(t)
  const fan = scene.children.find(o => o.isInstancedMesh && Array.isArray(o.material))
  const local = cardBox(fan.geometry)
  const matrix = new T.Matrix4()
  for (const portrait of [false, true]) {
    deck.layout(portrait)
    phase('shuffle')
    tick(ORBIT_START + 0.42)
    let smallest = Infinity
    for (let frame = 0; frame <= 88; frame++) {
      assert.equal(fan.count, portrait ? 15 : 22)
      const boxes = []
      for (let i = 0; i < fan.count; i++) {
        fan.getMatrixAt(i, matrix)
        const box = local.clone().applyMatrix4(matrix)
        const radius = box.center.clone().sub(new T.Vector3(0, 1.10, -0.08))
        const axis = new T.Vector3().setFromMatrixColumn(matrix, 2).normalize()
        assert.ok(Math.abs(axis.dot(radius.normalize())) > 0.99999)
        for (const other of boxes) assert.equal(box.intersectsOBB(other), false)
        boxes.push(box)
      }
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i], b = boxes[(i + 1) % boxes.length]
        const axis = b.center.clone().sub(a.center).normalize()
        const reach = box => [0, 1, 2].reduce((r, k) =>
          r + box.halfSize.getComponent(k) * Math.abs(axis.dot(new T.Vector3().setFromMatrix3Column(box.rotation, k))), 0)
        smallest = Math.min(smallest, b.center.distanceTo(a.center) - reach(a) - reach(b))
      }
      tick(0.01)
    }
    t.diagnostic('minimum gap ' + (smallest * 1000).toFixed(2) + ' mm')
    assert.ok(smallest >= 0.012)
  }
})

test('Celtic crossing clears both flips at 2ms resolution including interrupted returns and Reveal All', async t => {
  const { deck, phase, tick, scene } = await fixture(t, cross)
  const meshes = scene.children.filter(o => o.isMesh && !o.isInstancedMesh && Array.isArray(o.material)).slice(1)
  const local = cardBox(meshes[0].geometry)
  const a = local.clone(), b = local.clone()
  for (const portrait of [false, true]) for (let flags = 0; flags < 4; flags++) {
    for (const mode of ['under', 'cross', 'all', 'interrupted']) {
      phase('question')
      deck.layout(portrait)
      phase('pick')
      for (let i = 0; i < 10; i++) deck.placeCard(i, cards[i])
      tick(0, true)
      phase('reveal')
      const start = meshes[1].position.clone()
      if (mode !== 'cross') deck.revealCard(0, cards[0], !!(flags & 1))
      if (mode === 'cross') deck.revealCard(1, cards[1], !!(flags & 2))
      if (mode === 'all') {
        for (let i = 1; i < 10; i++) deck.revealCard(i, cards[i], !!(flags & 2), 0.26 * i)
      }
      for (let ms = 2; ms <= (mode === 'all' ? 3300 : mode === 'interrupted' ? 2500 : 1300); ms += 2) {
        if (mode === 'interrupted' && ms === 1160) deck.revealCard(1, cards[1], !!(flags & 2))
        tick(0.002)
        a.copy(local).applyMatrix4(meshes[0].matrix)
        b.copy(local).applyMatrix4(meshes[1].matrix)
        assert.ok(!a.intersectsOBB(b), [portrait, flags, mode, ms].join(' '))
        if (ms === 160) assert.ok(meshes[1].position.distanceTo(start) > 0.24)
      }
      assert.ok(meshes[1].position.distanceTo(start) < 1e-6)
      if (mode === 'all') assert.ok(deck.unveiled)
    }
  }
})

test('one instanced penumbra batch follows real height and tilt without casting into the moon', async t => {
  const { scene, deck, tick } = await fixture(t)
  deck.replayJournalReading(three, cards.slice(0, 3))
  tick(0, true)
  const shade = scene.children.filter(obj => obj.geometry?.attributes.aShadow)
  assert.equal(shade.length, 1)
  assert.equal(shade[0].count, 3)
  assert.ok(shade[0].material.isShaderMaterial)
  assert.ok(deck.pickables.every(mesh => !mesh.castShadow))
  const attr = shade[0].geometry.attributes.aShadow
  const opacity = attr.getX(0), softness = attr.getY(0), length = attr.getW(0)
  deck.setSpotlight(0)
  tick(0, true)
  assert.ok(attr.getY(0) > softness * 3 && attr.getX(0) < opacity / 2)
  assert.ok(attr.getW(0) < length)
  assert.ok(Math.abs(attr.getW(0) - 1.64 * (0.1425 * Math.cos(0.9) + 0.0019 * Math.sin(0.9))) < 1e-6)
})

test('72 moving compositions share one lens through every lateral stop, synthesis and final push', async t => {
  const { deck, tick } = await fixture(t)
  const camera = new T.PerspectiveCamera(55, 1, 0.035, 19)
  const rail = createAtelierCamera(camera, new T.Vector2())
  const point = new T.Vector3()
  let minSide = Infinity, minBottom = Infinity
  for (const [w, h] of [[1280, 800], [1440, 900], [768, 1024], [390, 844], [390, 700], [320, 568]]) {
    const top = h - (w < 500 ? 192 : 206)
    camera.aspect = w / h
    for (const spread of spreads) {
      rail.focus('ritual', w < 800)
      deck.layout(w < 800, w < 500)
      deck.replayJournalReading(spread, cards.slice(0, spread.card_count))
      rail.setDialogueBounds({ top, height: h - top })
      rail.frameStory(deck, w, h, true)
      tick(0, true)
      rail.tick(0, true)
      const fov = camera.fov, offset = camera.view.offsetY, z = camera.position.z, pitch = camera.rotation.x
      function shot(kind, cardIndex = -1, frames = 50) {
        deck.setSpotlight(cardIndex, kind === 'narrative')
        rail.setStoryBeat({ kind, cardIndex })
        for (let f = 0; f < frames; f++) {
          tick(1 / 60)
          rail.tick(1 / 60, false)
          camera.updateMatrixWorld()
          if (kind === 'advice' && f < 32) assert.equal(camera.position.z, z)
          assert.ok(Math.abs(fov - camera.fov) < 0.0001, spread.name + ' changed lens at ' + w)
          assert.ok(Math.abs(offset - camera.view.offsetY) < 0.001)
          for (const mesh of deck.pickables) for (let k = 0; k < 8; k++) {
            point.set(k & 1 ? 0.0825 : -0.0825, k & 2 ? 0.0019 : -0.0019, k & 4 ? 0.1425 : -0.1425)
            point.applyMatrix4(mesh.matrix).project(camera)
            minSide = Math.min(minSide, (1 - Math.abs(point.x)) * w / 2)
            minBottom = Math.min(minBottom, top - (1 - point.y) * h / 2)
          }
        }
        const x = Math.max(-0.06, Math.min(0.06, deck.storyX(cardIndex) * 0.16)) * (w < 500 ? 0 : w < 1024 ? 0.45 : 1)
        assert.ok(Math.abs(camera.position.x - x) < 1e-6)
        const euler = new T.Euler().setFromQuaternion(camera.quaternion, 'YXZ')
        assert.ok(Math.abs(euler.y + x * 0.032) < 1e-6)
      }
      shot('opening')
      for (let i = 0; i < spread.card_count; i++) shot('card', i)
      shot('narrative')
      shot('advice', -1, 110)
      assert.ok(Math.abs(camera.position.z - z + 0.08) < 1e-6)
      assert.ok(Math.abs(camera.rotation.x - pitch - 0.025) < 1e-6)
      const final = camera.matrixWorld.clone()
      rail.tick(1, false)
      camera.updateMatrixWorld()
      assert.ok(camera.matrixWorld.equals(final))
    }
  }
  t.diagnostic('side ' + minSide.toFixed(2) + 'px, subtitle ' + minBottom.toFixed(2) + 'px')
  assert.ok(minSide >= 16 && minBottom >= 20)
})

test('one constellation batch brightens a causal edge and borrows vertices only for missing links', async t => {
  const { scene, deck, run } = await fixture(t)
  deck.replayJournalReading(three, cards.slice(0, 3))
  run(10)
  const lines = scene.children.filter(o => o.isLineSegments)
  assert.equal(lines.length, 1)
  const line = lines[0]
  const oldY = deck.pickables[1].position.y
  deck.setSpotlight(1, false, [0])
  run(12)
  assert.equal(deck.pickables[1].position.y, oldY)
  run(50)
  assert.equal(line.geometry.drawRange.count, 4)
  assert.equal(line.material.uniforms.uLink.value, 1)
  assert.deepEqual([...line.geometry.attributes.aCausal.array.slice(0, 4)], [1, 1, 0, 0])
  deck.setSpotlight(2, false, [0, 1])
  run(65)
  assert.equal(line.geometry.drawRange.count, 6)
  assert.deepEqual([...line.geometry.attributes.aCausal.array.slice(0, 6)], [0, 0, 1, 1, 1, 1])
  deck.setSpotlight()
  run(1)
  assert.equal(line.geometry.drawRange.count, 4)
  assert.equal(line.material.uniforms.uLink.value, 0)
})

test('the cabinet bakes one moon shadow per settled slide and no stationary refreshes', async t => {
  const { stations, refreshes, run, tick } = await fixture(t)
  stations.attach(await readModel('station-cabinet'))
  stations.setDrawer(true)
  run(30)
  assert.equal(refreshes(), 0)
  run(240)
  assert.equal(refreshes(), 1)
  stations.pulseDrawer()
  run(200)
  assert.equal(refreshes(), 2)
  stations.setDrawer(false)
  tick(0, true)
  run(180)
  assert.equal(refreshes(), 3)
})

test('skip at each beat settles once in finishFrame with no later cue or change of instance order', async t => {
  const { phase, tick, deck, ceremony, scene, done, cues } = await fixture(t)
  assert.deepEqual([SPLIT_START, ORBIT_START, SHUFFLE_END], [1.65, 3.55, 5.40])
  const fan = scene.children.find(o => o.isInstancedMesh && Array.isArray(o.material))
  for (const time of [0.2, 2.45, 4.37]) {
    phase('question')
    phase('shuffle')
    tick(time)
    assert.equal(ceremony.skipShuffle(), true)
    assert.equal(ceremony.skipShuffle(), false)
    assert.equal(done.length, 0)
    const before = [...cues]
    tick(0.016)
    const matrices = fan.instanceMatrix.array.slice()
    assert.equal(fan.count, 22)
    assert.deepEqual(Array.from(fan.userData.indices), Array.from({ length: 22 }, (_, i) => i))
    tick(6)
    assert.deepEqual(done, ['shuffle'])
    assert.deepEqual(cues, before)
    assert.equal(ceremony.skipShuffle(), false)
    phase('pick')
    tick(0.016)
    assert.deepEqual(fan.instanceMatrix.array, matrices)
    assert.equal(deck.availableIndex(), 0)
    done.length = cues.length = 0
  }
})

test('split separates two rigid packets and reunites at the precise orbit origin', async t => {
  const { phase, tick, deck, scene, ceremony } = await fixture(t)
  const fan = scene.children.find(o => o.isInstancedMesh && Array.isArray(o.material))
  for (const portrait of [true, false]) {
    phase('question')
    deck.layout(portrait)
    phase('shuffle')
    tick(SPLIT_START)
    const origin = fan.instanceMatrix.array.slice(0, fan.count * 16)
    tick(0.8)
    assert.equal(ceremony.fx.curl, 1)
    const split = Array.from({ length: fan.count }, (_, i) => fan.instanceMatrix.array[i * 16 + 12])
    assert.equal(new Set(split).size, 2)
    assert.ok(split[0] < -0.15 && split.at(-1) > 0.15)
    tick(ORBIT_START - ceremony.time)
    for (let i = 0; i < origin.length; i++) assert.ok(Math.abs(fan.instanceMatrix.array[i] - origin[i]) < 1e-6)
  }
})
