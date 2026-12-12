import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { shuffleLine } from './shuffleScript.js'

const { spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
test('all twelve spreads have three distinct, short captions independent of the question', () => {
  const lines = new Set()
  for (const spread of spreads) for (const beat of ['consecrate', 'split', 'orbit']) {
    const line = shuffleLine({ ...spread, question: '私人问题' }, beat)
    assert.equal(line, shuffleLine(spread, beat))
    assert.ok(line.length >= 4 && line.length <= 14)
    assert.doesNotMatch(line, /私人问题|赋能|闭环|能量场|宇宙|维度|底层逻辑/)
    lines.add(line)
  }
  assert.equal(lines.size, 36)
  assert.equal(shuffleLine({ name: '__proto__' }, 'split'), '旧渡口，新船灯。')
  assert.equal(shuffleLine(null, 'pick'), '')
})
