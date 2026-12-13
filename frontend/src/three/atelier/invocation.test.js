import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { OBB } from 'three/addons/math/OBB.js'
import { readModel } from './modelFixture.js'
import { createCardDeck } from './cardDeck3D.js'
import { createAtelierCamera } from './atelierCamera.js'
import { QualityGovernor } from './qualityGovernor.js'
import {
  invocationPlan,
  createInvocation,
  advanceInvocation,
  skipInvocation,
  progressLabel,
} from './invocationScript.js'

const { cards, spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
const triple = [cards[18], cards[23], { ...cards[17], reversed: true }]
const standard = invocationPlan('three_card', triple)
const cross = invocationPlan('celtic_cross', cards.slice(22, 32))

test('B uses three lengths, C requires Celtic Cross or at least three majors', () => {
  assert.equal(invocationPlan('single_card', cards.slice(0, 1)).duration, 3.2)
  assert.equal(invocationPlan('pair', cards.slice(0, 2)).grand, false)
  assert.equal(standard.duration, 5.5)
  assert.equal(standard.rise, 1.25)
  assert.equal(standard.bless, 4.1)
  assert.ok(Math.abs(standard.glint - 3.74) < 1e-8)
  assert.equal(invocationPlan('three_card', cards.slice(0, 3)).duration, 7.5)
  assert.equal(invocationPlan('relationship', cards.slice(19, 25)).duration, 7)
  assert.equal(invocationPlan('non_celtic', cards.slice(19, 29)).grand, false)
  assert.equal(cross.duration, 8.5)
  assert.ok(Math.abs(cross.heights[1] - cross.heights[0] - 0.095) < 1e-8)
  for (const h of invocationPlan('cross', cards.slice(0, 5)).heights) assert.ok(h >= 0.34 && h <= 0.38)
})

test('short draws infer a visual majority only, reverse auras retain the real card directions', () => {
  assert.equal(standard.element, 'Water')
  assert.equal(invocationPlan('single_card', [cards[0]]).element, 'Air')
  assert.equal(invocationPlan('three_card', [cards[18], cards[17], cards[14]]).element, 'balanced')
  assert.equal(invocationPlan('cross', cards.slice(22, 27)).element, 'balanced')
  assert.equal(
    invocationPlan('cross', cards.slice(22, 27), { diagnostics: { dominant: 'Earth' } }).element,
    'Earth',
  )
  assert.deepEqual(standard.directions, [1, 1, -1])
  assert.ok(
    invocationPlan(
      'three_card',
      triple.map((c) => ({ ...c, reversed: true })),
    ).reverseInner,
  )
})

test('validated stream links, ordered bridges and old replay motif echoes', () => {
  const links = [{ kind: 'bridge', card_indices: [2, 0, 1] }]
  const malformed = [
    { kind: 'echo', card_indices: [2, 2] },
    { kind: 'echo', card_indices: [0, 3] },
  ]
  assert.deepEqual(
    invocationPlan('three_card', triple, { diagnostics: { invocation: { links: links.concat(malformed) } } })
      .links,
    links,
  )
  assert.deepEqual(invocationPlan('three_card', triple, { cinema: { connections: links } }, true).links, links)
  const motifs = [cards[18], cards[17], cards[14]]
  assert.deepEqual(invocationPlan('three_card', motifs).links, [])
  assert.ok(invocationPlan('three_card', motifs, {}, true).links.some((l) => l.card_indices.join() === '1,2'))
})

test('checkpoint holds the last pose, breathes without drift and releases exactly once in 360ms', () => {
  for (const plan of [standard, cross, invocationPlan('single_card', [cards[0]])]) {
    const v = createInvocation(plan, false, 1, false)
    assert.equal(skipInvocation(v), false)
    advanceInvocation(v, v.duration)
    assert.equal(v.time, v.duration - 0.36)
    assert.ok(v.holding && !v.done)
    for (let i = 0; i < 240; i++) {
      advanceInvocation(v, 1 / 60)
      assert.equal(v.lift, 1)
      assert.equal(v.entry, 1)
      assert.ok(Math.abs(v.breath) <= 0.004)
    }
    v.ready = true
    advanceInvocation(v, 0.359)
    assert.equal(v.done, false)
    advanceInvocation(v, 0.001)
    assert.ok(v.done)
    assert.equal(v.ring, 0)
    assert.equal(v.lift, 0)
    advanceInvocation(v, 2)
    assert.ok(v.done)
  }
})

test('160ms skip preserves the current pose and does not replay the score', () => {
  const v = createInvocation(standard, false, 2, true)
  advanceInvocation(v, 2.8)
  assert.ok(skipInvocation(v))
  assert.equal(skipInvocation(v), false)
  advanceInvocation(v, 0.08)
  assert.ok(Math.abs(v.lift - 0.5) < 0.001)
  advanceInvocation(v, 0.08)
  assert.ok(v.done)
  assert.equal(v.entry, 1)
  assert.equal(v.lift, 0)
  assert.equal(v.time, 2.8)
})

test('independent reduced dissolve stays flat for 1.2s and can skip before data arrives', () => {
  const v = createInvocation(cross, true, 1, true)
  advanceInvocation(v, 1.19)
  assert.ok(!v.done && !v.lift && !v.ring && !v.orbit && !v.weave)
  advanceInvocation(v, 0.01)
  assert.ok(v.done)
  const late = createInvocation(standard, true, 2, false)
  assert.ok(skipInvocation(late))
  advanceInvocation(late, 0.01)
  assert.ok(!late.done && late.holding)
  late.ready = true
  advanceInvocation(late, 0.01)
  assert.ok(late.done)
})

test('streaming label never depends on the current queue length', () => {
  const beat = { kind: 'card', badge: '过去 · 月亮' }
  for (let n = 2; n < 16; n++) assert.equal(progressLabel(beat, 1, n, true), '过去')
  assert.equal(progressLabel({ kind: 'opening' }, 0, 1, true), '序言')
  assert.equal(progressLabel(beat, 1, 7, false), '2 / 7')
})

test('draw sampling makes a single tier decision before invocation', () => {
  for (const [ms, level] of [
    [16, 'high'],
    [22, 'medium'],
    [34, 'low'],
  ]) {
    const q = new QualityGovernor()
    q.startDraw()
    for (let i = 0; i < 25; i++) q.measureDraw(ms)
    q.lockTier()
    assert.equal(q.level, level)
    assert.equal(q.lockTier(), false)
  }
})

test('real GLB corners, lifted cross clearance, no OBB overlaps or second entry across all four sizes', async (t) => {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture())
  const model = await readModel('tarot-card')
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(50, 1, 0.035, 19)
  const deck = createCardDeck({ scene, model, audio: {}, maxAniso: 1 })
  const rail = createAtelierCamera(camera, new T.Vector2())
  const pool = scene.children
    .filter((o) => o.isMesh && !o.isInstancedMesh && Array.isArray(o.material))
    .slice(1, 11)
  pool[0].geometry.computeBoundingBox()
  const box = new OBB().fromBox3(pool[0].geometry.boundingBox)
  const boxes = pool.map(() => new OBB())
  const effects = scene.children.filter((o) => o.name.startsWith('Invocation'))
  assert.equal(effects.length, 3)
  assert.ok(effects.every((o) => o.material.forceSinglePass && !o.castShadow))
  for (const [w, h] of [
    [1280, 800],
    [768, 1024],
    [390, 844],
    [320, 568],
  ]) {
    const mobile = w < 1024
    camera.aspect = w / h
    rail.setViewport(deck, w, h)
    const top = h - (mobile ? Math.min(264, 0.42 * h) : 236)
    for (const spread of spreads)
      for (const offset of [0, 19, 22]) {
        const draw = cards
          .slice(offset, offset + spread.card_count)
          .map((c, i) => ({ ...c, reversed: i % 2 === 1 }))
        deck.setStation('ritual', mobile, w < 500)
        deck.replayJournalReading(spread, draw)
        deck.tick(0, true)
        rail.focus('ritual', mobile, draw.length > 3)
        rail.setDialogueBounds({ top: h - 110, readingTop: top, safe: 70 })
        rail.tick(0, true)
        const v = createInvocation(invocationPlan(spread.name, draw), false, 1, true)
        deck.invoke(v, 'high')
        rail.invoke(v, mobile)
        while (!v.done) {
          advanceInvocation(v, 1 / 60)
          deck.tick(1 / 60, false)
          rail.tick(1 / 60, false)
          assert.ok(rail.frame.side > 17.999 && rail.frame.bottom > 20.999)
          for (let i = 0; i < draw.length; i++) {
            boxes[i].copy(box).applyMatrix4(pool[i].matrix)
            for (let j = 0; j < i; j++) {
              if (boxes[i].intersectsOBB(boxes[j]))
                assert.fail([w, spread.name, offset, v.time, i, j].join(' '))
            }
          }
        }
        const last = camera.position.clone(),
          lens = camera.fov
        const landing = pool.map((o) => o.position.clone())
        deck.setRitualState('reading', spread)
        rail.frameStory(deck, w, h, true)
        rail.setDialogueBounds({ top, safe: 70 })
        deck.tick(1 / 60, false)
        rail.tick(1 / 60, false)
        assert.ok(last.distanceTo(camera.position) < 1e-6 && Math.abs(lens - camera.fov) < 1e-5)
        for (let i = 0; i < draw.length; i++) assert.ok(landing[i].distanceTo(pool[i].position) < 1e-6)
      }
  }
  deck.dispose()
})

test('clarifier waits face down at 2.04s and cannot occupy a main slot or land before confirmation', async (t) => {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture())
  const model = await readModel('tarot-card')
  const scene = new T.Scene()
  const audio = { playDealCard() {}, playRevealChime() {} }
  const deck = createCardDeck({ scene, model, audio, maxAniso: 1 })
  deck.setStation('ritual')
  deck.replayJournalReading(
    spreads.find((s) => s.name === 'celtic_cross'),
    cards.slice(0, 10),
  )
  deck.startClarifier(cards[11], [2])
  for (let i = 0; i < 245; i++) deck.tick(1 / 60, false)
  const extra = scene.getObjectByName('Clarifier')
  assert.ok(extra.position.y > 1)
  assert.ok(new T.Vector3(0, 1, 0).applyQuaternion(extra.quaternion).y < -0.99)
  assert.ok(!deck.clarifierLanded && !deck.positionAt(10))
  deck.confirmClarifier({ card: cards[11], card_indices: [2] })
  for (let i = 0; i < 58; i++) deck.tick(1 / 60, false)
  assert.ok(deck.clarifierLanded)
  assert.ok(new T.Vector3(0, 1, 0).applyQuaternion(extra.quaternion).y > 0.99)
  deck.dispose()
})

test('clarifier failure restores reading and retries exactly the same card, target and action', async () => {
  const { useOracleClarifier } = await import('../../composables/useOracleClarifier.js')
  const s = {
    result: { id: 'test' },
    cards,
    drawn: [],
    targetIndex: '1',
    storyBeats: [],
    storyIndex: 2,
    jumpStory(i) {
      this.storyIndex = i
    },
  }
  const calls = []
  const conversation = {
    async extend(kind, request) {
      calls.push(request)
    },
  }
  const engine = {
    startClarifier() {},
    confirmClarifier(result) {
      assert.equal(result, null)
    },
  }
  useOracleClarifier(
    s,
    conversation,
    () => engine,
    () => cards,
    () => {},
  )
  await s.drawClarifier(2)
  assert.ok(s.fullScroll && !s.clarifying)
  assert.equal(s.storyIndex, 2)
  s.targetIndex = '2'
  await s.drawClarifier(5)
  assert.equal(calls[0], calls[1])
  assert.equal(calls[1].target_card_index, 1)
  assert.equal(calls[1].card.name, cards[2].name)
})

test('daily conjunction stays lit through a slow response, releases once and resets', async () => {
  const { createArmillary } = await import('./armillary.js')
  const root = await readModel('station-armillary')
  const armillary = createArmillary()
  armillary.attach(root)
  armillary.conjoin()
  for (let i = 0; i < 480; i++) armillary.tick(1 / 60, false)
  assert.ok(!armillary.conjoined)
  const core = root.getObjectByName('Armillary_Core_2').material
  assert.ok(core.emissiveIntensity > 0)
  armillary.release()
  for (let i = 0; i < 37; i++) armillary.tick(1 / 60, false)
  assert.ok(armillary.conjoined)
  assert.equal(core.emissiveIntensity, 0)
  armillary.reset()
  assert.ok(!armillary.conjoined)
})
