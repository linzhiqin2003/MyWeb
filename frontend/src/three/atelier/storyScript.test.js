import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReadingStory } from './storyScript.js'

const sampleSpread = {
  name: 'three_card',
  name_cn: '三牌阵 · 时间之河',
  card_count: 3,
  positions: ['The Past', 'The Present', 'The Future'],
  positions_cn: ['过去', '现在', '未来'],
}

const sampleDrawn = [
  {
    card: { name: 'The Magician', name_cn: '魔术师', keywords: ['意志', '显化'], meanings_light: ['你已具备工具'], meanings_shadow: ['空谈'] },
    reversed: false,
    revealed: true,
  },
  {
    card: { name: 'Eight of Cups', name_cn: '圣杯八', keywords: ['离开', '追寻'], meanings_light: ['该起身了'], meanings_shadow: ['害怕改变'] },
    reversed: true,
    revealed: true,
  },
]

test('buildReadingStory builds opening, per-card spotlights, narrative and finale beats', () => {
  const result = {
    spreadNameCn: '三牌阵 · 时间之河',
    question: '最近运势怎么样？',
    summary: '正处在转折点。',
    interpretation: 'A clear shift is unfolding across the cards.',
    advice: '先做一件小事验证方向。',
    tone: 'transformative',
    cards: [
      { position_cn: '过去', name_cn: '魔术师', reversed: false },
      { position_cn: '现在', name_cn: '圣杯八', reversed: true },
    ],
  }

  const beats = buildReadingStory({ result, drawn: sampleDrawn, spread: sampleSpread, station: 'ritual' })
  assert.equal(beats.length, 5)
  assert.equal(beats[0].kind, 'opening')
  assert.equal(beats[0].cardIndex, -1)

  assert.equal(beats[1].kind, 'card')
  assert.equal(beats[1].cardIndex, 0)
  assert.equal(beats[1].pose, 'guide')
  assert.equal(beats[1].reversed, false)

  assert.equal(beats[2].kind, 'card')
  assert.equal(beats[2].cardIndex, 1)
  assert.equal(beats[2].pose, 'think')
  assert.equal(beats[2].reversed, true)
  assert.ok(beats[2].text.includes('害怕改变'))

  assert.equal(beats[3].kind, 'narrative')
  assert.equal(beats[3].pose, 'divine')

  assert.equal(beats[4].kind, 'advice')
  assert.equal(beats[4].pose, 'celebrate')
})

test('buildReadingStory adapts yesno verdict into opening beat without table spotlight index', () => {
  const result = {
    spreadNameCn: '是非一问',
    question: '今天适合发布吗？',
    summary: '天平朝「是」沉了下去。',
    interpretation: 'The cards lean yes.',
    advice: '趁灯还亮着往前走。',
    tone: 'hopeful',
    verdict: 'yes',
    cards: [{ position_cn: '答案', name_cn: '魔术师', reversed: false }],
  }
  const beats = buildReadingStory({ result, drawn: [sampleDrawn[0]], spread: null, station: 'yesno' })
  assert.ok(beats[0].text.includes('是'))
  assert.equal(beats[0].pose, 'celebrate')
  assert.equal(beats[1].cardIndex, -1)
  assert.equal(beats[beats.length - 1].badge, '烛下寄语')
  for (const beat of beats) {
    assert.ok(!/最小可验证|局势反馈|底层逻辑|核心线索指向/.test(beat.text), 'tarot voice must never sound like PM/AI jargon')
  }
})

test('schema 2 plays exactly the authored text, links and intentions, never the legacy prose', () => {
  const result = {
    schema: 2, source: 'ai', opening: '你问的，是上周一起摆摊的那个人吧。',
    beats: [
      { cardIndex: 0, text: '桌上工具一应俱全，面包烤好了吗？', emotion: 'reassure', weight: 0, linksTo: [] },
      { cardIndex: 1, text: '杯子还在，他却转过身了。你想叫住他吗？', emotion: 'question', weight: 0.86, linksTo: [0] },
    ],
    synthesis: '你舍不得的是一起收摊的那段路。', advice: '明早，带两份早餐去见他吧。',
    summary: '核心线索指向', interpretation: 'Card 1',
  }
  const beats = buildReadingStory({ result, drawn: sampleDrawn })
  assert.deepEqual(beats.map(b => b.text), [result.opening, ...result.beats.map(b => b.text), result.synthesis, result.advice])
  assert.deepEqual(beats.map(b => b.pose), ['guide', 'guide', 'think', 'divine', 'bless'])
  assert.equal(beats[1].weight, 0)
  assert.equal(beats[2].weight, 0.86)
  assert.deepEqual(beats[2].linksTo, [0])
  assert.ok(beats.every(b => b.emotion && b.linksTo && !/复盘|局势反馈|核心线索指向|Card 1/.test(b.text)))
  assert.equal(buildReadingStory({ result, drawn: sampleDrawn.slice(0, 1) }).length, 3)
  result.synthesis = ''
  assert.equal(buildReadingStory({ result, drawn: sampleDrawn }).length, 4)
})
