import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { createAtelierCamera } from './atelierCamera.js'
import { createCardDeck } from './cardDeck3D.js'
import { readModel } from './modelFixture.js'
import { previewSlots, tableSlots, storyEye } from './storyFraming.js'

const { spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
const screens = [[1440, 900], [1280, 800], [768, 1024], [390, 844], [390, 700], [320, 568]]

test('preview preserves the Celtic crossing and spends extra portrait space only before dealing', () => {
  for (const spread of spreads) {
    const base = tableSlots(spread, true)
    const slots = previewSlots(spread, true, true)
    for (const [i, slot] of slots.entries()) {
      assert.equal(slot.z, base[i].z + (slots.length > 3 ? 0.10 : 0))
      assert.equal(slot.x, base[i].x * (spread.name === 'horseshoe' ? 1.08 : 1))
      assert.equal(slot.scale, base[i].scale * (spread.name === 'celtic_cross' ? 1.12 : 1))
      if (slot.overlay) {
        assert.equal(slot.rotY, -Math.PI / 2)
        assert.equal(slot.y, slots[0].y + 0.014)
      }
    }
  }
})

test('one lens holds the head, 72 static previews and 792 directed morphs clear of the actual veil', async t => {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture())
  const scene = new T.Scene()
  const deck = createCardDeck({ scene, model: await readModel('tarot-card'), audio: {}, maxAniso: 1 })
  t.after(() => deck.dispose())
  deck.setSpreads(spreads)
  const fan = scene.children.find(o => o.isInstancedMesh && Array.isArray(o.material))
  const p = new T.Vector3(), matrix = new T.Matrix4()
  let staticCount = 0, paths = 0, marginX = Infinity, marginY = Infinity
  for (const [w, h] of screens) {
    const phone = w < 500
    const portrait = w / h < 0.85
    const camera = new T.PerspectiveCamera(50, w / h, 0.035, 19)
    const rail = createAtelierCamera(camera, new T.Vector2(1, -1))
    deck.setStation('ritual', portrait, phone)
    const height = w === 320 ? 152 : 206
    const safe = phone ? 66 : 80
    const top = h - height
    rail.focus('ritual', portrait)
    rail.framePreview(deck, w, h)
    rail.setDialogueBounds({ top, height, safe })
    deck.tick(0, true)
    rail.tick(0, true)
    const lens = camera.fov, offset = camera.view.offsetY
    const eye = storyEye[Number(phone)]
    assert.deepEqual(camera.position.toArray(), [0, eye.y, eye.z])
    function project(veilTop) {
      p.project(camera)
      marginX = Math.min(marginX, (1 - Math.abs(p.x)) * w / 2)
      const y = (1 - p.y) * h / 2
      marginY = Math.min(marginY, veilTop - y)
      assert.ok(y >= safe - 0.01 && Math.abs(p.z) < 1)
    }
    function frame(dt, veilTop = top) {
      deck.tick(dt, false)
      rail.tick(dt, false)
      camera.updateMatrixWorld()
      for (let k = 0; k < 8; k++) {
        p.set(k & 1 ? 0.39 : -0.39, k & 2 ? 1.68 : 1.02, k & 4 ? -1 : -1.85)
        project(veilTop)
      }
      for (let i = 0; i < fan.count; i++) {
        fan.getMatrixAt(i, matrix)
        for (let k = 0; k < 8; k++) {
          p.set(k & 1 ? 0.0825 : -0.0825, k & 2 ? 0.0019 : -0.0019, k & 4 ? 0.1425 : -0.1425)
          p.applyMatrix4(matrix)
          project(veilTop)
        }
      }
    }
    for (const a of spreads) {
      deck.previewSpread(a)
      frame(0.52)
      assert.equal(fan.count, a.card_count)
      staticCount++
      for (const b of spreads) {
        if (a === b) continue
        deck.previewSpread(a)
        deck.tick(0, true)
        deck.previewSpread(b)
        for (let step = 0; step < 32; step++) {
          frame(1 / 60)
          assert.ok(Math.abs(camera.fov - lens) < 0.001, a.name + ' -> ' + b.name + ' at ' + w)
          assert.ok(Math.abs(camera.view.offsetY - offset) < 0.01)
        }
        assert.equal(fan.count, b.card_count)
        paths++
      }
    }
    // A keyboard or enlarged subtitle band changes the available stage mid-flight.
    deck.previewSpread(spreads[2])
    frame(0.18)
    rail.setDialogueBounds({ top: top - 112, height: height + 112, safe })
    frame(0.01, top - 112)
    frame(0.34, top - 112)
  }
  t.diagnostic('minimum clearance (px): horizontal ' + marginX.toFixed(2) + ', veil ' + marginY.toFixed(2))
  assert.equal(staticCount, 72)
  assert.equal(paths, 792)
  assert.ok(marginX >= 16 && marginY >= 20)
})
