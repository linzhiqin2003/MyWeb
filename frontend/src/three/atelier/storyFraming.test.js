import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Object3D, PerspectiveCamera, Vector3 } from 'three'
import { storySlots, storyEye, storyEnvelope, poseStoryCard, solveStoryFrame } from './storyFraming.js'

const { spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
const screens = [[1280, 800], [1440, 900], [768, 1024], [390, 844], [390, 700], [320, 568]]
const corner = new Vector3()
const mesh = new Object3D()

test('72 story compositions keep opening, ensemble and all 241 lift samples inside the safe stage', () => {
  assert.equal(spreads.length, 12)
  for (const [w, h] of screens) {
    const phone = w < 500, eye = storyEye[Number(phone)]
    const camera = new PerspectiveCamera(50, w / h, 0.035, 19)
    camera.position.set(0, eye.y, eye.z)
    camera.rotation.x = eye.pitch
    camera.updateMatrixWorld()
    for (const spread of spreads) {
      const slots = storySlots(spread, phone)
      const envelope = storyEnvelope(slots, phone)
      for (const d of [0, h - (phone ? 262 : 229)]) {
        const top = d || h - (phone ? 182 : 218)
        const frame = solveStoryFrame(envelope, w, h, d)
        camera.fov = frame.fov
        camera.setViewOffset(w, h, 0, frame.offset, w, h)
        const description = spread.name + ' at ' + w + 'x' + h
        function check() {
          corner.project(camera)
          assert.ok((1 - Math.abs(corner.x)) * w / 2 >= 16, description)
          const py = (1 - corner.y) * h / 2
          assert.ok(py >= frame.top - 0.01 && top - py >= 20, description)
          assert.ok(Math.abs(corner.z) < 1, description)
        }
        for (let i = 0; i < 8; i++) {
          corner.set(i & 1 ? 0.39 : -0.39, i & 2 ? 1.68 : 1.02, i & 4 ? -1 : -1.85)
          check()
        }
        for (const slot of slots) {
          // Unselected cards remain at sample zero for every spotlight.
          for (let step = -1; step <= 240; step++) {
            poseStoryCard(mesh, slot, Math.max(step, 0) / 240, !!(step % 2), step < 0 ? 0.20 : 0)
            mesh.updateMatrix()
            for (let i = 0; i < 8; i++) {
              corner.set(i & 1 ? 0.0825 : -0.0825, i & 2 ? 0.0019 : -0.0019, i & 4 ? 0.1425 : -0.1425)
              corner.applyMatrix4(mesh.matrix)
              check()
            }
          }
        }
      }
    }
  }
})

test('spotlight front normal stays camera-facing for upright, reversed and crossed cards', () => {
  const normal = new Vector3()
  for (const phone of [false, true]) for (const spread of spreads) {
    for (const slot of storySlots(spread, phone)) for (const reversed of [false, true]) {
      poseStoryCard(mesh, slot, 1, reversed)
      normal.set(0, 1, 0).applyQuaternion(mesh.quaternion)
      assert.ok(normal.z > 0.5)
      assert.ok(Math.abs(normal.z - Math.sin(0.90)) < 1e-8)
      assert.ok(Math.abs(mesh.quaternion.length() - 1) < 1e-8)
    }
  }
})

test('Celtic undercard slides clear before rising and returns beneath the rotated overlay', () => {
  for (const phone of [false, true]) {
    const [base, crossing] = storySlots(spreads.find(s => s.name === 'celtic_cross'), phone)
    poseStoryCard(mesh, base, 0.2, true)
    assert.ok(Math.abs(mesh.position.z - base.z - 0.15) < 1e-8)
    assert.equal(mesh.position.y, base.y)
    poseStoryCard(mesh, base, 1, true)
    assert.equal(mesh.position.x, phone ? 0 : 0.47)
    poseStoryCard(mesh, base, 0, true)
    assert.equal(mesh.position.z, crossing.z)
    assert.ok(mesh.position.y < crossing.y)
  }
})
