import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readOracleStream } from './oracleStream.js'
import { boundary, computeFallbackVerdict, dailyDraw, offlineScreenplay, knowledge } from './oracleRules.js'
import { buildReadingStory, subtitlePages } from './storyScript.js'
import { readingLines } from '../../composables/readingExport.js'

const { cards, spreads } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
test('dates and orientation match Django even for a shuffled offline catalogue', () => {
  for (const [date, name, rev] of [
    ['2026-08-12', 'The Devil', false],
    ['2024-02-29', 'Four of Wands', true],
    ['2027-01-01', 'Six of Swords', false],
  ]) {
    const result = dailyDraw(date, [...cards].reverse())
    assert.equal(result.card.name, name)
    assert.equal(result.reversed, rev)
  }
})
test('all five verdicts, action polarity, boundaries and every flip cue', () => {
  assert.equal(boundary('他在照顾生病的家人'), '')
  assert.ok(boundary('我不 想 活了'))
  const verdicts = new Set()
  for (const card of cards) {
    assert.ok(knowledge(card.name).flip_cue.endsWith('。'))
    for (const reversed of [true, false]) verdicts.add(computeFallbackVerdict([{ ...card, reversed }]))
  }
  assert.deepEqual(verdicts, new Set(['yes', 'no', 'lean_yes', 'lean_no', 'conditional']))
  assert.equal(computeFallbackVerdict([cards[19]], '先不主动联系吗'), 'no')
  assert.equal(computeFallbackVerdict([cards[19]], '他有没有背叛我'), 'conditional')
  assert.equal(computeFallbackVerdict([cards[19]], '我要不要停药'), 'conditional')
})
test('offline positions, distinct notes and connections survive replay and export', () => {
  for (const spread of spreads) {
    const draw = cards.slice(0, spread.card_count)
    const result = {
      ...offlineScreenplay({ question: '觉得困惑', cards: draw, spreadType: spread.name }),
      cards: draw,
    }
    assert.deepEqual(
      result.beats.map((b) => b.position_cn),
      spread.positions_cn,
    )
    assert.ok(result.folio.card_notes.every((note, i) => note.text !== result.beats[i].text))
    if (draw.length > 1)
      assert.ok(result.folio.connection_notes.every((note, i) => note.text !== result.connections[i].text))
    result.followups = [{ question: '再问一个问题？', text: '新的回答。' }]
    result.clarifier = { card: knowledge(cards[20].name), text: '补充的话。', card_indices: [0] }
    const story = buildReadingStory({ result, spread })
    assert.equal(story.at(-1).kind, 'clarifier')
    if (draw.length > 1) assert.ok(story.some((b) => b.kind === 'connection' && b.linksTo.length))
    const exportText = readingLines(result).join('')
    for (const expected of ['新的回答。', '补充的话。', result.folio.overview || result.folio.card_notes[0].text])
      assert.ok(exportText.includes(expected))
  }
})
test('NDJSON handles split Chinese bytes, fails on gaps and missing completion', async () => {
  const packet = [
    ['opening', '看这张牌。'],
    ['beats', { text: '山上的灯。' }],
    ['done', { schema_version: 3 }],
  ]
  const bytes = new TextEncoder().encode(
    packet.map(([event, data], seq) => JSON.stringify({ seq, event, data })).join('\n'),
  )
  const stream = (buf) =>
    new ReadableStream({
      start(c) {
        for (const b of buf) c.enqueue(Uint8Array.of(b))
        c.close()
      },
    })
  const events = []
  assert.equal((await readOracleStream(stream(bytes), (...args) => events.push(args))).schema_version, 3)
  assert.deepEqual(events, packet.slice(0, 2))
  await assert.rejects(readOracleStream(stream(bytes.slice(0, bytes.indexOf(10) + 1))))
  await assert.rejects(readOracleStream(stream(bytes.slice(bytes.indexOf(10) + 1))))
})

test('cinema pages preserve long clauses, quotes and the original ending', () => {
  const sentences = [
    '她举起灯，等着回答。',
    '「条件讲清了吗？」',
    '先把那封信里最想确认的一件事写下来，再问对方能不能见一面。',
  ]
  const text = sentences.join('')
  assert.deepEqual(subtitlePages(text, 10), sentences)
  assert.equal(subtitlePages(text + '余下的原文', 12).join(''), text + '余下的原文')
})
