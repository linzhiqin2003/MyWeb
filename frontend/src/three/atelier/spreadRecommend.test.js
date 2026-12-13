import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { createRenderer } from 'vue'
import { routerKey } from 'vue-router'
import { recommendSpread, spreadWhisper } from './spreadRecommend.js'
import { loadAtelierFixture } from './atelierFixture.js'

const { spreads, cards } = JSON.parse(readFileSync(new URL('../../data/tarotFallback.json', import.meta.url)))
const examples = {
  decision: '二选一 A或B 两个选项 两份Offer 去留 换工作 还是 选哪个 抉择 取舍',
  relationship: '感情 爱情 恋爱 复合 前任 伴侣 婚姻 吵架 彼此 关系',
  situation_action_outcome: '怎么做 怎么办 下一步 行动 突破 卡住',
  year_ahead: '一年 今年 明年 流年 四季 运势',
  horseshoe: '半年 接下来三个月',
  shadow: '内耗 焦虑 迷茫 自我 阴影 恐惧 旧伤',
  celtic_cross: '复杂 全局 深度 彻底看清 人生方向',
  yes_no: '只问是非 是或否 只需要是或否 只要一个答案 是不是',
}
test('local intent routing is deterministic across topics, mixed case and catalog order', () => {
  for (const [name, list] of Object.entries(examples))
    for (const q of list.split(' ')) {
      const spread = recommendSpread(q, spreads)
      assert.equal(spread.name, name, q)
      assert.equal(recommendSpread(q, spreads.slice().reverse()), spread)
    }
  assert.equal(recommendSpread('我该留下，还是接受那份新的工作？', spreads).name, 'decision')
  assert.equal(recommendSpread('两份 OFFER 怎么办', spreads).name, 'decision')
})

test('only explicit binary requests get a verdict, 吗 alone does not imply one card', () => {
  for (const q of ['', '该合伙开店吗', '要搬家吗？', '我想知道是否合适']) {
    assert.equal(recommendSpread(q, spreads).name, 'three_card')
  }
  assert.equal(recommendSpread('要和前任复合吗？', spreads).name, 'relationship')
  assert.equal(recommendSpread('要和前任复合吗？只需要是或否', spreads).name, 'yes_no')
})

test('the twelve whispers are distinct, single sentences without product jargon', () => {
  const lines = spreads.map(spreadWhisper)
  assert.equal(new Set(lines).size, 12)
  for (const line of lines) {
    assert.match(line, /^[^。？！]+。$/)
    assert.doesNotMatch(line, /最小可验证|局势反馈|底层逻辑|复盘|闭环|维度|赋能/)
  }
})

test('manual cycle and index survive editing, IME guards, blank launch and ritual verdict commit', async (t) => {
  const { api, useTarotAtelier, data, close } = await loadAtelierFixture()
  const storage = new Map(),
    handlers = {}
  let events, s, draw, commit, onEngine, invocationId
  const engineBooted = new Promise((resolve) => {
    onEngine = resolve
  })
  globalThis.window = {
    addEventListener(key, fn) {
      handlers[key] = fn
    },
    removeEventListener() {},
  }
  globalThis.localStorage = { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) }
  globalThis.makeEngine = (_, __, callbacks) => {
    events = callbacks
    onEngine()
    return new Proxy({ placeCard: () => true, beginInvocation: (_, id) => { invocationId = id } }, { get: (o, key) => o[key] || (() => {}) })
  }
  t.mock.method(api, 'getCards', async () => ({ data: cards }))
  t.mock.method(api, 'getSpreads', async () => ({ data: spreads }))
  t.mock.method(api, 'divine', async (question, drawn, spreadType, mode, options) => {
    draw = { question, cards: drawn, spreadType, mode, ...options }
    return { data: { ...data.offlineScreenplay(draw), source: 'server_fallback', verdict: 'lean_yes' } }
  })
  t.mock.method(api, 'intake', async (question) => ({
    data: {
      recommended_spread: recommendSpread(question, spreads).name,
      needs_clarification: false,
      reframes: [],
    },
  }))
  t.mock.method(api, 'commitReading', async (payload) => {
    commit = payload
    return { data: { reading_id: 15 } }
  })
  const renderer = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
    parentNode() {},
    nextSibling() {},
  })
  const app = renderer.createApp({
    setup() {
      s = useTarotAtelier({ initialStation: 'ritual' }, {}, {})
      return () => null
    },
  })
  app.provide(routerKey, {})
  app.mount({})
  t.after(async () => {
    app.unmount()
    delete globalThis.window
    delete globalThis.localStorage
    delete globalThis.makeEngine
    await close()
  })
  await engineBooted
  events.ready(false)
  await flush()
  assert.equal(s.phase, 'listen')
  s.submitQuestion(true)
  assert.equal(s.spread.name, 'three_card')
  s.shuffle()
  assert.equal(s.phase, 'listen')
  s.question = '去留'
  assert.equal(s.spread.name, 'three_card')
  await s.submitQuestion()
  assert.equal(s.spread.name, 'decision')
  for (const guard of [{ isComposing: true }, { keyCode: 229 }, { target: { matches: () => true } }]) {
    handlers.keydown({ key: 'ArrowRight', ...guard })
    assert.equal(s.spread.name, 'decision')
  }
  s.cycleSpread(1)
  assert.equal(s.spread.name, 'relationship')
  events.select('preview', 1)
  assert.equal(s.whisper, '第 2 位 · 对方')
  s.allow = false
  s.editQuestion()
  s.question = '明年运势'
  await s.submitQuestion()
  assert.equal(s.spread.name, 'relationship')
  assert.equal(s.allow, false)
  s.choose(spreads.find((item) => item.name === 'yes_no'))
  s.editQuestion()
  s.question = '该合伙开店吗'
  await s.submitQuestion()
  assert.equal(s.spread.name, 'yes_no')
  assert.equal(draw, undefined)
  s.shuffle()
  events.ceremonyDone('shuffle')
  s.pick(0)
  await flush()
  assert.equal(draw.mode, 'yesno')
  assert.equal(draw.persist, false)
  assert.equal(commit, undefined)
  events.ceremonyDone('dealing')
  events.revealed(0)
  events.ceremonyDone('reveal')
  assert.equal(s.phase, 'invoke')
  events.ceremonyDone('invoke', invocationId)
  await flush()
  assert.equal(s.station, 'ritual')
  assert.equal(s.verdict, '倾向是')
  assert.match(s.currentBeat.badge, /倾向是/)
  assert.equal(s.journal[0].verdict, 'lean_yes')
  assert.equal(commit.mode, 'yesno')
  assert.equal(commit.result.verdict, 'lean_yes')
  s.restart()
  s.question = '明年运势'
  await s.submitQuestion()
  assert.equal(s.spread.name, 'year_ahead')
})

test('messy Chinese questions cover every spread, even when subject and intent disagree', () => {
  const cases = {
    relationship: ['他还是没回我', '他还是没回我，我该怎么办？', '他最近回复变慢，该不该主动问？'],
    shadow: ['我是不是太敏感了', '我是不是太敏感了，他又三天没回我', '关系一变近就想逃跑，是不是太敏感太作'],
    situation_action_outcome: ['offer 怎么谈入职', '我收到offer了，怎么谈入职时间？', '下一步怎么做才好？'],
    decision: ['降薪20% AI创业 offer vs 稳定但内耗大厂', 'A 多四千，B 能按时接孩子，选谁', '留下还是去外地？'],
    celtic_cross: ['三十岁工作/催婚/副业全面卡住，半年破局', '复杂的局面想彻底看清'],
    elemental: ['赚够花但毫无热情的倦怠，到底缺了什么', '四元素看看现在的状态'],
    horseshoe: ['接下来三个月在新团队的处境变化', '能看看我这半年吗'],
    cross: ['这事卡在哪？根基和阻力是什么', '想看十字牌阵'],
    single_card: ['今天见难缠合作方的提醒', '只抽一张牌看看'],
    yes_no: ['下个月适不适合主动提涨薪', '感情的事，只问是非'],
    three_card: ['做了半年独立产品没人买单，方向错还是太急', '过去的事情会如何发展'],
    year_ahead: ['明年的运势', '流年四季看看工作'],
  }
  assert.equal(Object.keys(cases).length, 12)
  for (const [key, questions] of Object.entries(cases))
    for (const q of questions) {
      assert.equal(recommendSpread(q, spreads).name, key, q)
    }
})
