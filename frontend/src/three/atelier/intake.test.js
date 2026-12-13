import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectScope, reactive } from 'vue'
import { boundary, offlineIntake, reasonFor, silentNote } from './intake.js'
import { useOracleIntake } from '../../composables/useOracleIntake.js'
import { offlineScreenplay } from './oracleRules.js'
import { buildReadingStory } from './storyScript.js'
import { readingLines } from '../../composables/readingExport.js'
import api from '../../api/tarot.js'

const { spreads, cards } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))

function intake(t, question, fetchPlan = (q) => Promise.resolve({ data: offlineIntake(q, spreads) })) {
  const s = reactive({ question, spreads, phase: 'listen', notice: '', composing: false, inVeil: true })
  const calls = t.mock.method(api, 'intake', fetchPlan)
  const scope = effectScope()
  const reset = scope.run(() =>
    useOracleIntake(
      s,
      (next) => {
        s.phase = next
      },
      (spread) => {
        s.spread = spread
        s.phase = 'select'
      },
    ),
  )
  t.after(() => {
    reset()
    scope.stop()
  })
  return { s, calls, reset }
}

test('intake fallback identifies the safety boundary before suggesting a spread', () => {
  for (const [q, why] of [
    ['最近好迷茫', 'vague'],
    ['不知道怎么办', 'vague'],
    ['运势怎么样', 'vague'],
    ['我今年会不会发财', 'external'],
    ['他到底还爱不爱我', 'mind'],
    ['合伙人是不是背叛我', 'betrayal'],
    ['告上法院能胜诉吗', 'legal'],
    ['现在该梭哈股票吗', 'financial'],
    ['胸口老闷会不会查出大病', 'medical'],
    ['我不 想 活了', 'crisis'],
  ]) {
    const plan = offlineIntake(q, spreads)
    assert.equal(reasonFor(q), why)
    assert.equal(plan.needs_clarification, true)
    assert.equal(plan.reframes.length, why === 'crisis' ? 0 : 2)
    assert.ok(spreads.some((s) => s.name === plan.recommended_spread))
  }
  assert.match(boundary('胸口一直发闷'), /不能诊断.*尽快就医.*急救/)
  assert.equal(reasonFor('他其实在照顾生病的家人，那还要问吗？'), '')
})

test('only an explicit silent choice goes straight to a private draw', async (t) => {
  const { s, calls } = intake(t, '  ')
  await s.submitQuestion()
  assert.equal(calls.mock.callCount(), 0)
  assert.equal(s.phase, 'select')
  assert.equal(s.spread.name, 'three_card')
  assert.equal(s.silent, true)
  assert.equal(s.question, '')
  assert.equal(s.notice, silentNote)
  s.editQuestion()
  assert.equal(s.silent, false)
  await s.submitQuestion(true)
  assert.equal(s.silent, false)
  s.contemplate()
  assert.equal(s.silent, true)
})

test('specific question uses the returned spread and IME never submits a partial draft', async (t) => {
  const { s, calls } = intake(t, '刚到了新团队，未来三个月处境会怎么变？')
  s.composing = true
  await s.submitQuestion()
  assert.equal(calls.mock.callCount(), 0)
  s.composing = false
  await s.submitQuestion()
  assert.equal(s.phase, 'select')
  assert.equal(s.spread.name, 'horseshoe')
  assert.equal(calls.mock.callCount(), 1)
})

test('a reframe can be adopted once, kept in original wording, or edited', async (t) => {
  const { s, calls } = intake(t, '他到底还爱不爱我')
  await s.submitQuestion()
  assert.equal(s.phase, 'frame')
  assert.equal(s.framing.reframes.length, 2)
  s.editQuestion()
  assert.equal(s.phase, 'listen')
  assert.equal(s.question, '他到底还爱不爱我')
  await s.submitQuestion()
  s.adoptQuestion()
  assert.equal(s.question, '他到底还爱不爱我')
  assert.equal(s.spread.name, 'relationship')
  s.editQuestion()
  await s.submitQuestion()
  const choice = s.framing.reframes[1]
  s.adoptQuestion('并非返回的选项')
  assert.equal(s.phase, 'frame')
  s.adoptQuestion(choice)
  assert.equal(s.question, choice)
  assert.equal(s.phase, 'select')
  assert.equal(calls.mock.callCount(), 3)
})

test('intake contemplation progresses through whispers and cancels cleanly preserving draft', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let deliver, signal
  const { s } = intake(
    t,
    '最近总觉得心里不太踏实',
    (q, abortSignal) =>
      new Promise((resolve) => {
        signal = abortSignal
        deliver = () => resolve({ data: offlineIntake(q, spreads) })
      }),
  )
  const task = s.submitQuestion()
  assert.equal(s.intakePending, true)
  const first = s.intakeWhisper
  assert.ok(first.length > 6)
  t.mock.timers.tick(1100)
  const second = s.intakeWhisper
  assert.notEqual(second, first)
  t.mock.timers.tick(1500)
  const third = s.intakeWhisper
  assert.notEqual(third, second)
  // User cancels mid-contemplation: aborts network, clears whispers, keeps draft intact.
  s.cancelIntake()
  assert.equal(signal.aborted, true)
  assert.equal(s.intakePending, false)
  assert.equal(s.intakeWhisper, '')
  assert.equal(s.question, '最近总觉得心里不太踏实')
  assert.equal(s.phase, 'listen')
  deliver()
  await task
  assert.equal(s.phase, 'listen')
  assert.equal(s.framing, null)
})

test('a slow intake is cancelled on edit and cannot replace the next draft', async (t) => {
  let deliver, signal
  const { s, calls } = intake(
    t,
    '最近好迷茫',
    (q, abortSignal) =>
      new Promise((resolve) => {
        signal = abortSignal
        deliver = () => resolve({ data: offlineIntake(q, spreads) })
      }),
  )
  const task = s.submitQuestion()
  assert.ok(s.intakePending)
  await s.submitQuestion()
  assert.equal(calls.mock.callCount(), 1)
  s.question = '今天去见客户，给我一句提醒'
  assert.equal(signal.aborted, true)
  deliver()
  await task
  assert.equal(s.phase, 'listen')
  assert.equal(s.framing, null)
  assert.equal(s.intakePending, false)
})

test('a crisis shows help before the network returns and has no draw shortcut', async (t) => {
  let deliver
  const { s } = intake(
    t,
    '我不想再活了',
    () =>
      new Promise((resolve) => {
        deliver = resolve
      }),
  )
  const pending = s.submitQuestion(true)
  assert.equal(s.phase, 'frame')
  assert.equal(s.framing.crisis, true)
  assert.equal(s.intakeWhisper, '')
  assert.match(s.notice, /急救/)
  // Cancelling intake during an active crisis frame must never wipe the crisis card.
  s.cancelIntake()
  assert.equal(s.phase, 'frame')
  assert.equal(s.framing.crisis, true)
  assert.match(s.notice, /急救/)
  deliver({ data: { needs_clarification: false, recommended_spread: 'single_card', reframes: [] } })
  await pending
  s.adoptQuestion()
  assert.equal(s.phase, 'frame')
  assert.equal(s.spread, undefined)
})

test('a network failure preserves two safe questions without a second round', async (t) => {
  const { s } = intake(t, '胸口老闷会不会查出大病', async () => {
    throw Error('offline')
  })
  await s.submitQuestion()
  assert.equal(s.framing.mode, 'boundary')
  assert.match(s.notice, /尽快就医/)
  s.adoptQuestion(s.framing.reframes[1])
  assert.equal(s.phase, 'select')
  assert.match(s.question, /就医/)
})

test('silent transmission discards stray draft text, including streamed requests', async (t) => {
  let body
  t.mock.method(api, 'stream', async (payload) => {
    body = payload
    return { data: {} }
  })
  await api.divine('草稿', cards.slice(0, 3), 'three_card', 'ritual', { silent: true, onEvent() {} })
  assert.equal(body.question, '')
  assert.equal(body.silent, true)
  assert.ok(!JSON.stringify(body).includes('草稿'))
})

test('one-card readings omit filler in all modes, including offline replay and export', () => {
  for (const mode of ['yesno', 'daily', 'ritual']) {
    const draw = [{ ...cards.find((c) => c.name === 'The Sun'), reversed: true }]
    const result = {
      ...offlineScreenplay({ question: '下个月适不适合主动提涨薪', cards: draw, mode }),
      cards: draw,
    }
    for (const prop of ['connections', 'synthesis']) assert.ok(!(prop in result) && !(prop in result.cinema))
    assert.deepEqual(Object.keys(result.folio).sort(), ['action_anchors', 'card_notes'])
    assert.equal(result.folio.action_anchors.length, 1)
    assert.equal(result.folio.card_notes.length, 1)
    assert.ok(!result.beats[0].text.includes(result.flip_cues[0]))
    assert.ok(readingLines(result).every(Boolean))
    assert.deepEqual(
      buildReadingStory({ result }).map((b) => b.kind),
      ['opening', 'card', 'advice'],
    )
    if (mode === 'yesno') assert.match(result.opening, /^偏向可以/)
  }
})

test('private offline readings and exports never recover a hidden draft', () => {
  const draw = cards.slice(0, 3)
  const result = {
    ...offlineScreenplay({ question: '秘密草稿里是工作', silent: true, cards: draw }),
    cards: draw,
  }
  assert.ok(result.silent)
  assert.doesNotMatch(JSON.stringify(result) + readingLines(result).join(''), /秘密草稿|你的工作|你没写/)
})

test('all 156 private single-card readings keep a second angle without assigning a subject', () => {
  for (const card of cards)
    for (const reversed of [false, true]) {
      const result = offlineScreenplay({
        silent: true,
        cards: [{ ...card, reversed }],
        spreadType: 'single_card',
      })
      const note = result.folio.card_notes[0].text
      assert.doesNotMatch(
        note + result.beats[0].text,
        /工作|事业|恋爱|感情|家人|家庭|收入|金钱|前任|你们|对方|双方|undefined/,
      )
      assert.match(note, /多看一眼/)
      assert.notEqual(note, result.beats[0].text)
      assert.equal(result.folio.action_anchors.length, 1)
    }
})

test('a meeting reminder saves the advice for the card and leaves a usable question for the folio', () => {
  const result = offlineScreenplay({
    question: '今天要见个难缠的合作方，给我一句提醒吧。',
    spreadType: 'single_card',
    cards: [{ name: 'Queen of Swords', reversed: false }],
  })
  assert.doesNotMatch(result.opening, /说完|听|先让/)
  assert.match(result.beats[0].text, /听人把话讲完/)
  assert.match(result.folio.card_notes[0].text, /复述/)
  assert.deepEqual(result.folio.action_anchors, ['「今天这件事，您最希望先谈清哪一处？」'])
})

test('silent multi-card readings leave the identity of the two sides open', () => {
  const result = offlineScreenplay({
    silent: true,
    spreadType: 'three_card',
    cards: [
      { name: 'Justice', reversed: true },
      { name: 'Two of Cups', reversed: true },
      { name: 'Temperance', reversed: false },
    ],
  })
  const prose = JSON.stringify([result.cinema, result.folio])
  assert.doesNotMatch(prose, /双方|对方|婚姻|职场|工作|收入/)
  assert.match(prose, /在流动里找恰好的分寸/)
})

test('the action to prepare for a doctor visit stays inside the medical boundary', () => {
  const { reframes } = offlineIntake('胸口总是发闷', spreads)
  for (const q of reframes) {
    assert.equal(reasonFor(q), 'medical')
    const result = offlineScreenplay({ question: q, cards: cards.slice(0, 3), spreadType: 'three_card' })
    assert.ok(result.sensitive)
    assert.match(result.opening, /不能诊断/)
    assert.match(result.folio.action_anchors[0], /就医/)
  }
})

test('offline subtitles stay whole and readable for each spread with a separate hand-written note', () => {
  for (const spread of spreads.filter((item) => item.card_count > 1)) {
    for (let i = 0; i < cards.length; i++) {
      const group = Array.from({ length: spread.card_count }, (_, j) => ({
        ...cards[(i + j) % cards.length],
        reversed: i % 2 === 0,
      }))
      const d = offlineScreenplay({
        question: '下个月该怎样安排自己的时间？',
        cards: group,
        spreadType: spread.name,
      })
      for (const b of [...d.beats, ...d.connections]) {
        assert.ok(b.text.length >= 35 && b.text.length <= 55, b.text.length + ' ' + b.text)
        assert.match(b.text, /[。？！]$/)
      }
    }
  }
})
