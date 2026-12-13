import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createAtelierCamera } from './atelierCamera.js'
import { createCardDeck } from './cardDeck3D.js'
import { readModel } from './modelFixture.js'

const { cards, spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
const timeSpread = spreads.find(s => s.name === 'three_card')

async function fixture(t) {
  const scene = new T.Scene()
  const textures = []
  t.mock.method(T.TextureLoader.prototype, 'load', url => {
    textures.push(url)
    return new T.Texture()
  })
  globalThis.document = { createElement: () => ({ getContext: () => ({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {},
  }) }) }
  t.after(() => { delete globalThis.document })
  const camera = new T.PerspectiveCamera(50, 1, 0.035, 19)
  const rail = createAtelierCamera(camera, new T.Vector2())
  const model = await readModel('tarot-card')
  let landings = 0
  const audio = { playDealCard() {}, playShuffleBurst() {}, playRevealChime() {}, playHoverTick() {} }
  const deck = createCardDeck({ scene, model, audio, maxAniso: 8, land() { landings++ } })
  t.after(() => deck.dispose())
  function render(frames = 1) {
    for (let i = 0; i < frames; i++) deck.tick(1 / 60, false)
    scene.updateMatrixWorld()
  }
  function view(id, w, h, dense = false) {
    const portrait = w < 768 || w / h < 0.85
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    rail.focus(id, portrait, dense)
    rail.tick(1, true)
    camera.updateMatrixWorld()
    deck.setStation(id)
    deck.layout(portrait)
  }
  function visible() {
    return scene.children.filter(obj => obj.visible && !obj.isInstancedMesh && Array.isArray(obj.material))
  }
  return { scene, deck, textures, render, view, visible, camera, rail, landings: () => landings }
}

test('GLB fan raycast, deal, undo and flip preserve UV orientation, lazy loading and shared materials', async t => {
  const { deck, textures, render, view, visible, camera, landings } = await fixture(t)
  view('ritual', 1440, 900)
  deck.setRitualState('question', timeSpread)
  deck.setRitualState('shuffle', timeSpread)
  deck.triggerShuffle()
  render(90)
  deck.setRitualState('pick', timeSpread)
  render()
  const fan = deck.pickables[0]
  assert.equal(fan.count, 22)
  const ray = new T.Raycaster()
  const matrix = new T.Matrix4()
  fan.getMatrixAt(10, matrix)
  ray.setFromCamera(new T.Vector3().setFromMatrixPosition(matrix).project(camera), camera)
  const intersection = ray.intersectObjects(deck.pickables, false)[0]
  const hit = deck.hit(intersection)
  assert.equal(hit.kind, 'fan')
  assert.ok(deck.placeCard(hit.index))
  render(40)
  assert.equal(fan.count, 21)
  assert.equal(visible()[0].geometry, fan.geometry)
  assert.equal(visible()[0].material[1], fan.material[1])
  assert.equal(visible()[0].material[2], fan.material[2])
  deck.undoCard(0)
  render(40)
  assert.equal(fan.count, 22)
  assert.equal(visible().length, 0)
  for (let i = 0; i < 3; i++) deck.placeCard(i)
  render(40)
  assert.equal(textures.length, 1)
  deck.setRitualState('reveal', timeSpread)
  for (let i = 0; i < 3; i++) deck.revealCard(i, cards[i], i === 1)
  render(40)
  assert.equal(textures.length, 4)
  assert.equal(landings(), 0)
  visible().forEach((mesh, i) => {
    assert.ok(new T.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion).y > 0.99)
    assert.ok(new T.Vector3(0, 0, -1).applyQuaternion(mesh.quaternion).z * (i === 1 ? 1 : -1) > 0.99)
  })
  render(60)
  deck.replayJournalReading(timeSpread, cards.slice(0, 3))
  render(10)
  assert.equal(landings(), 0)
})

test('all 12 journal layouts stay inside the ritual camera across six supported viewports', async t => {
  const { deck, view, render, visible, camera } = await fixture(t)
  for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [768, 768], [1280, 720], [1440, 900]]) {
    for (const spread of spreads) {
      view('ritual', w, h, spread.card_count > 3)
      deck.replayJournalReading(spread, cards.slice(0, spread.card_count))
      render()
      assert.equal(visible().length, spread.card_count)
      for (const mesh of visible()) {
        for (const x of [-0.0825, 0.0825]) for (const z of [-0.1425, 0.1425]) {
          const p = mesh.localToWorld(new T.Vector3(x, 0, z)).project(camera)
          assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1, spread.name + ' at ' + w)
        }
      }
    }
  }
})

test('portrait fan, floating reversals and Codex rotation show the intended side', async t => {
  const { deck, view, render, visible } = await fixture(t)
  view('ritual', 390, 844)
  deck.setRitualState('pick', timeSpread)
  render()
  assert.equal(deck.pickables[0].count, 15)
  for (const id of ['daily', 'yesno', 'codex']) {
    view(id, 390, 844)
    if (id === 'daily') deck.setDailyCard(cards[0], true)
    if (id === 'yesno') deck.setYesNoCard(cards[0], false)
    if (id === 'codex') deck.setCodexCard(cards[0])
    render(60)
    const mesh = visible()[0]
    const normal = () => new T.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion)
    assert.ok(normal().z > 0.9)
    assert.equal(new T.Vector3(0, 0, -1).applyQuaternion(mesh.quaternion).y < 0, id === 'daily')
    if (id === 'codex') {
      deck.rotate(Math.PI / 0.014, 0)
      render(60)
      assert.ok(normal().z < -0.99)
    }
  }
})

test('Codex card draws horizontally from inside the open cabinet drawer before rising upright', async t => {
  const { deck, view, render, visible } = await fixture(t)
  view('codex', 1280, 800)
  deck.setCodexCard(cards[0])
  render(1)
  const mesh = visible()[0]
  assert.ok(mesh.position.z < -2.75, 'card should start inside the open cabinet drawer')
  const startNormal = new T.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion)
  assert.ok(startNormal.y > 0.9, 'card should begin resting flat inside the drawer')
  render(55)
  const endNormal = new T.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion)
  assert.ok(endNormal.z > 0.95, 'card should stand upright facing the viewer after drawing')
})

function matrices(fan) {
  return Array.from({ length: fan.count }, (_, i) => {
    const matrix = new T.Matrix4()
    fan.getMatrixAt(i, matrix)
    assert.ok(matrix.elements.every(Number.isFinite))
    return matrix
  })
}

test('one fan carries the resting deck and all twelve selectable layouts, with real GLB position hits', async t => {
  const { scene, deck, view, visible, render, camera } = await fixture(t)
  const fan = scene.children.find(o => o.isInstancedMesh && Array.isArray(o.material))
  view('ritual', 1280, 800)
  deck.setSpreads(spreads)
  render(40)
  assert.equal(fan.count, 22)
  assert.equal(deck.pickables.length, 0)
  assert.equal(visible().length, 0)
  for (const matrix of matrices(fan)) {
    assert.equal(matrix.elements[12], 0)
    assert.equal(matrix.elements[14], 0)
  }
  const normal = fan.material[1].emissive.r
  const ray = new T.Raycaster()
  for (const spread of spreads) {
    deck.setRitualState('select', spread)
    render(32)
    assert.equal(fan.count, spread.card_count)
    const version = fan.instanceMatrix.version
    render(4)
    assert.equal(fan.instanceMatrix.version, version, 'a settled preview leaves GPU buffers alone')
    assert.equal(visible().length, 0)
    assert.equal(deck.pickables[0], fan)
    assert.ok(fan.material[1].emissive.r < normal)
    // This fixture omits the one station sigil.
    const draws = scene.children.filter(o => o.visible).reduce((n, o) => n + (o.geometry.groups.length || 1), 0)
    assert.equal(draws + 1, spread.card_count === 1 ? 6 : 7)
    for (const [i, matrix] of matrices(fan).entries()) {
      const point = new T.Vector3(0, 0, i === 0 && spread.name === 'celtic_cross' ? 0.124 : 0)
      ray.setFromCamera(point.applyMatrix4(matrix).project(camera), camera)
      const intersection = ray.intersectObjects(deck.pickables, false)[0]
      assert.ok(intersection, spread.name + ' ' + i)
      assert.deepEqual(deck.hit(intersection), { kind: 'preview', index: i })
    }
  }
})

test('closest live cards survive 3 → 10 and an interrupted flurry without jumps or queued moves', async t => {
  const { scene, deck, render, view } = await fixture(t)
  const fan = scene.children.find(o => o.isInstancedMesh && Array.isArray(o.material))
  const cross = spreads.find(s => s.name === 'celtic_cross')
  view('ritual', 1280, 800)
  deck.previewSpread(timeSpread)
  render(32)
  const old = matrices(fan)
  deck.previewSpread(cross)
  deck.tick(0.04, false)
  const start = matrices(fan)
  assert.equal(start.length, 3)
  const destination = i => fan.userData.indices[start.findIndex(m => m.equals(old[i]))]
  // Nearest unoccupied positions are the base, right arm and second staff card.
  assert.deepEqual([0, 1, 2].map(destination), [0, 5, 7])
  deck.tick(0.16, false)
  assert.ok(matrices(fan).every(m => m.elements[13] > 0.82))
  for (const spread of [...spreads, cross]) {
    const before = matrices(fan)
    deck.previewSpread(spread)
    deck.tick(0, false)
    const retargeted = matrices(fan)
    assert.equal(retargeted.length, before.length)
    assert.ok(before.every(m => retargeted.some(next => next.equals(m))))
    deck.tick(0.115, false)
  }
  deck.tick(0.41, false)
  const settled = matrices(fan)
  assert.equal(fan.count, 10)
  assert.ok(Math.abs(settled[1].elements[13] - settled[0].elements[13] - 0.014) < 1e-6)
  assert.ok(Math.abs(settled[1].elements[0]) < 1e-6)
  deck.setRitualState('shuffle', cross)
  deck.triggerShuffle()
  deck.tick(0, false)
  assert.ok(matrices(fan).every(m => settled.some(old => old.equals(m))))
  render(56)
  assert.equal(fan.count, 22)
  assert.ok(matrices(fan).every(m => Math.abs(m.elements[12]) < 0.001))
})

test('threads fade and retrace the two three-card narratives, brass follows pure rotation', async t => {
  const { scene, deck, view } = await fixture(t)
  const threads = scene.children.find(o => o.isLineSegments)
  const rings = scene.children.find(o => o.geometry?.attributes.aBurst)
  const { position, aProgress } = threads.geometry.attributes
  view('ritual', 1280, 800)
  deck.previewSpread(timeSpread)
  deck.tick(0, true)
  assert.ok(threads.visible)
  assert.ok(position.getX(0) < 0)
  assert.equal(aProgress.getX(1), 0.5)
  deck.previewSpread(spreads.find(s => s.name === 'situation_action_outcome'))
  deck.tick(0.04, false)
  assert.ok(threads.visible && threads.material.uniforms.uOpacity.value < 0.5)
  deck.tick(0.12, false)
  assert.ok(!threads.visible)
  deck.tick(0.20, false)
  assert.ok(threads.visible)
  assert.equal(position.getX(0), 0)
  assert.equal(position.getX(2), 0)
  assert.ok(position.getX(1) < 0 && position.getX(3) > 0)
  assert.deepEqual(Array.from(aProgress.array.slice(0, 4)), [0, 1, 0, 1])
  deck.tick(0.16, false)
  assert.equal(threads.material.uniforms.uTrace.value, 1)
  const rotated = { ...timeSpread, layout: timeSpread.layout.map(p => ({ ...p, rotate: 90 })) }
  deck.previewSpread(rotated)
  deck.tick(0.16, false)
  const m = new T.Matrix4()
  rings.getMatrixAt(0, m)
  assert.equal(m.elements[0], 1)
  deck.tick(0.13, false)
  rings.getMatrixAt(0, m)
  assert.ok(Math.abs(m.elements[0] - Math.SQRT1_2) < 1e-6)
  deck.tick(0.13, false)
  rings.getMatrixAt(0, m)
  assert.ok(Math.abs(m.elements[0]) < 1e-6)
})

test('phone preview touch misses resolve within 22 CSS pixels, never outside selection', async t => {
  const { deck, view, render, camera } = await fixture(t)
  view('ritual', 320, 568)
  deck.previewSpread(spreads.find(item => item.name === 'celtic_cross'))
  render(32)
  const matrix = new T.Matrix4()
  deck.pickables[0].getMatrixAt(9, matrix)
  const point = new T.Vector3().setFromMatrixPosition(matrix).project(camera)
  const near = () => deck.nearbyPreview(point, camera, 320, 568)
  point.x += 21.5 * 2 / 320
  assert.deepEqual(near(), { kind: 'preview', index: 9 })
  point.x += 2 * 2 / 320
  assert.equal(near(), undefined)
  point.x -= 2 * 2 / 320
  deck.setRitualState('question')
  assert.equal(near(), undefined)
})

test('portrait overview resting fan and station GLB corners clear measured bottom panels and both edges', async t => {
  const { scene, deck, view, camera, rail, visible } = await fixture(t)
  const fan = scene.children.find(obj => obj.isInstancedMesh && Array.isArray(obj.material))
  const point = new T.Vector3()
  let minSide = Infinity, minBottom = Infinity
  for (const [w, h] of [[390, 844], [390, 700], [320, 568], [768, 1024]]) {
    // The journal has no card-deck envelope. journalBook3D.test projects its GLB pages instead.
    for (const id of ['overview', 'ritual', 'daily', 'yesno', 'codex']) {
      const sheet = Math.min(420, Math.max(300, h * 0.52))
      const top = h - ({ overview: 182, ritual: 130, daily: 228, yesno: 221, codex: sheet + 16 })[id]
      view(id, w, h)
      rail.setViewport(deck, w, h)
      rail.setDialogueBounds({ top, height: h - top, safe: 66 })
      if (id === 'ritual') deck.setRitualState('pick', timeSpread)
      if (id === 'codex') deck.setCodexCard(cards[0])
      if (id === 'daily') deck.setDailyCard(cards[0], true)
      if (id === 'yesno') deck.setYesNoCard(cards[1])
      for (let frame = 0; frame < 65; frame++) {
        if (frame === 48 && id === 'codex') deck.rotate(Math.PI / 0.014, 0)
        deck.tick(1 / 60, false)
        rail.tick(1 / 60, frame === 0)
        camera.updateMatrixWorld()
        assert.ok(rail.frame.side >= 16 && rail.frame.bottom >= 20, id)
        const transforms = fan.visible ? matrices(fan) : visible().map(mesh => {
          mesh.updateMatrix()
          return mesh.matrix
        })
        if (id === 'overview') assert.equal(transforms.length, 15)
        for (const matrix of transforms) for (let k = 0; k < 8; k++) {
          point.set(k & 1 ? 0.0825 : -0.0825, k & 2 ? 0.0019 : -0.0019, k & 4 ? 0.1425 : -0.1425)
          point.applyMatrix4(matrix).project(camera)
          minSide = Math.min(minSide, (1 - Math.abs(point.x)) * w / 2)
          minBottom = Math.min(minBottom, top - (1 - point.y) * h / 2)
          assert.ok(minSide >= 16 && minBottom >= 20, id + ' ' + w + 'x' + h)
        }
      }
    }
  }
  t.diagnostic('station edges ' + minSide.toFixed(2) + 'px, bottom ' + minBottom.toFixed(2) + 'px')
})

test('codex binds visible parchment to both maps until the requested face arrives', async t => {
  const { deck, view, visible, render } = await fixture(t)
  view('codex', 1280, 800)
  deck.setCodexCard(cards[0])
  render(60)
  const [face, back] = visible()[0].material
  assert.equal(face.map, face.emissiveMap)
  assert.notEqual(face.map, back.map)
  assert.ok(face.map.image.width > 0 && face.map.image.height > 0)
  assert.equal(face.map.image, back.map.image)
  assert.ok(face.map.version > 0)
})

test('ten Celtic slots survive a separate gliding clarifier and forward connection', async t => {
  const { deck, scene, view, render, visible } = await fixture(t)
  const spread = spreads.find(s => s.name === 'celtic_cross')
  for (const width of [320,390,768,1280]) {
    view('ritual', width, 844, true)
    deck.replayJournalReading(spread, cards.slice(0,10))
    deck.setSpotlight(1,false,[3,9],[1,3,9])
    render(60)
    assert.equal(visible().length,10)
    const targets = [1,3,9].map(i => deck.positionAt(i).y)
    assert.ok(targets.every(y => y > deck.positionAt(4).y))
    deck.setSpotlight()
    deck.showClarifier({card:{...cards[11],reversed:true},card_indices:[0,9]},true)
    render(5)
    assert.equal(visible().length,11)
    const extra=scene.getObjectByName('Clarifier')
    const from=extra.position.clone()
    assert.equal(scene.getObjectByName('RemainingDeck').visible,true)
    render(110)
    assert.ok(extra.position.distanceTo(from)>.2)
    assert.equal(deck.positionAt(10),undefined)
    assert.ok(new T.Vector3(0,0,-1).applyQuaternion(extra.quaternion).z>.99)
    assert.ok(scene.children.some(m=>m.visible&&m.geometry?.type==='RingGeometry'))
    assert.equal(scene.getObjectByName('RemainingDeck').visible,false)
    assert.equal(deck.pickables.length,10)
    deck.setStation('overview')
    assert.equal(extra.visible,false)
  }
})
