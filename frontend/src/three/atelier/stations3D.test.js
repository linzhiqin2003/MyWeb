import test from 'node:test'
import assert from 'node:assert/strict'
import { stepScale, VERDICT_ANGLES } from './stations3D.js'
import { QualityGovernor } from './qualityGovernor.js'

test('scale spring converges for every verdict across frame rates and pans cancel beam rotation', () => {
  assert.deepEqual(VERDICT_ANGLES, { yes: 0.26, lean_yes: 0.13, unclear: 0, lean_no: -0.13, no: -0.26 })
  for (const hz of [15, 30, 60, 120]) {
    let state = { angle: 0, velocity: 0 }
    for (const angle of Object.values(VERDICT_ANGLES)) {
      for (let i = 0; i < hz * 6; i++) {
        state = stepScale(state, angle, 1 / hz)
        assert.equal(state.angle + state.pan, 0)
      }
      assert.ok(Math.abs(state.angle - angle) < 1e-6)
      assert.ok(Math.abs(state.pendulum) < 1e-5)
    }
  }
})

test('pendulum lags the beam, then damps back toward vertical', () => {
  const state = { angle: 0, velocity: 0 }
  stepScale(state, 0.26, 0.02, state)
  assert.ok(state.angle > state.pendulum && state.pendulum > 0)
  stepScale(state, 0.26, 0.25, state)
  assert.ok(state.pendulum > 0.02)
})

test('governor ignores a single long frame, demotes after sustained load and recovers gradually', () => {
  const q = new QualityGovernor()
  function run(n, ms) { for (let i = 0; i < n; i++) q.sample(ms) }
  run(60, 16)
  run(1, 90)
  run(65, 28)
  assert.equal(q.level, 'high')
  run(60, 28)
  assert.equal(q.level, 'medium')
  run(110, 38)
  assert.equal(q.level, 'low')
  run(450, 16)
  assert.equal(q.level, 'medium')
  run(400, 16)
  assert.equal(q.level, 'high')
})

test('sustained 21ms frames reduce quality while a single multi-second stall does not', () => {
  const q = new QualityGovernor()
  for (let i = 0; i < 60; i++) q.sample(16.67)
  q.sample(3000)
  for (let i = 0; i < 65; i++) q.sample(16.67)
  assert.equal(q.level, 'high')
  for (let i = 0; i < 165; i++) q.sample(21)
  assert.equal(q.level, 'medium')
})
