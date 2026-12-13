import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { loadAtelierFixture } from './atelierFixture.js'
import { createRenderer, reactive } from 'vue'
import { routerKey } from 'vue-router'
import { setImmediate as flush } from 'node:timers/promises'

let close, data, api, useTarotAtelier
before(async () => {
  ;({ close, data, api, useTarotAtelier } = await loadAtelierFixture())
})
after(() => close())

const cards = ['Fire', 'Water', 'Air'].map((element, i) => ({
  name: ['The Sun', 'The Star', 'The Fool'][i], name_cn: ['太阳', '星星', '愚者'][i], element,
  img: i + '.jpg', meanings_light: ['明天又是新的一天'], meanings_shadow: ['盲目乐观'],
}))
const spread = { name: 'three_card', card_count: 3, name_cn: '三牌阵', positions_cn: ['过去', '现在', '未来'] }

test('tied elements remain tied across questions and deck permutations, offline dialogue is playable', async t => {
  const choose = data.dominantElement
  assert.equal(choose(cards, '一'), choose([...cards], '一'))
  assert.equal(choose(cards, '问题一'), null)
  assert.equal(choose([...cards].reverse(), '问题二'), null)
  assert.equal(choose([...cards, cards[1]], '二'), 'Water')
  t.mock.method(api, 'divine', async () => { throw Error('unavailable') })
  const result = await data.consultTarotOracle({ question: '要出发吗？', cards })
  assert.equal(result.schema, 3)
  assert.equal(result.source, 'offline')
  assert.ok(result.offline)
  assert.equal(new Set(result.beats.map(b => b.emotion)).size, 3)
  assert.ok(result.beats.every(b => b.text.length >= 30 && b.text.length <= 75))
})

test('final pick prefetch, Undo, stale transports, slow/fast reveal, restart, navigation and journal', async t => {
  const storage = new Map(), requests = [], commits = [], invocations = []
  let events, state, onEngine
  const engineBooted = new Promise(resolve => { onEngine = resolve })
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.localStorage = { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) }
  globalThis.makeEngine = (_, __, handlers) => {
    events = handlers
    onEngine()
    return new Proxy({ placeCard: () => true,
      beginInvocation: (plan, id, ready) => { invocations.push({ plan, id, ready }); return false } }, { get: (o, k) => o[k] || (() => {}) })
  }
  t.mock.method(api, 'getCards', async () => ({ data: cards }))
  t.mock.method(api, 'getSpreads', async () => ({ data: [spread] }))
  t.mock.method(api, 'divine', (question, draw, type, mode, options) =>
    new Promise(resolve => requests.push({ ...options, resolve, draw, question })))
  t.mock.method(api, 'commitReading', async payload => {
    commits.push(payload)
    return { data: { reading_id: 123 } }
  })
  const props = reactive({ initialStation: 'ritual' })
  const renderer = createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode() {}, nextSibling() {} })
  const app = renderer.createApp({
    setup() { state = useTarotAtelier(props, {}, {}); return () => null },
  })
  app.provide(routerKey, {})
  app.mount({})
  t.after(() => {
    app.unmount()
    delete globalThis.window
    delete globalThis.localStorage
    delete globalThis.makeEngine
  })
  await engineBooted
  events.ready(false)
  await flush()
  assert.equal(state.phase, 'listen')
  state.submitQuestion(true)
  assert.equal(state.phase, 'select')
  const deal = () => {
    state.choose(spread)
    state.question = '明天出发吗？'
    state.shuffle()
    events.ceremonyDone('shuffle')
    for (let i = 0; i < 3; i++) state.pick(i)
  }
  const reveal = () => {
    events.ceremonyDone('dealing')
    state.revealAll()
    for (let i = 0; i < 3; i++) events.revealed(i)
    events.ceremonyDone('reveal')
    events.ceremonyDone('reveal')
  }
  const respond = (index, source) => requests[index].resolve({ data: {
    ...data.offlineScreenplay({ question: '明天出发吗？', cards }), source, offline: false, synthesis: '趁天还亮。',
  } })
  deal()
  assert.equal(requests[0].persist, false)
  assert.equal(state.busy, false)
  assert.equal(invocations.length, 0)
  state.undo()
  assert.ok(requests[0].signal.aborted)
  state.pick(2)
  respond(0, 'server_fallback')
  await flush()
  reveal()
  assert.equal(state.busy, true)
  assert.equal(state.phase, 'invoke')
  assert.equal(invocations.length, 1)
  const first = invocations[0].id
  assert.equal(invocations[0].ready, false)
  events.ceremonyDone('invoke',first)
  assert.equal(state.result, null)
  assert.equal(commits.length, 0)
  respond(1, 'ai')
  await flush()
  assert.equal(state.canSkip, true)
  assert.equal(commits.length, 0)
  events.ceremonyDone('invoke',first)
  events.ceremonyDone('invoke',first)
  await flush()
  assert.equal(commits.length, 1)
  assert.equal(state.result.source, 'ai')
  assert.equal(state.journal[0].reading_id, 123)
  assert.deepEqual(state.journal[0].beats, state.result.beats)
  assert.equal(state.storyBeats.length, 7)
  assert.equal(state.storyBeats[4].kind, "connection")
  state.restart()
  deal()
  respond(2, 'server_fallback')
  await flush()
  assert.equal(commits.length, 1)
  reveal()
  assert.equal(state.expanded,false)
  assert.ok(invocations[1].id > first)
  assert.equal(invocations[1].ready,true)
  events.ceremonyDone('invoke',first)
  assert.equal(state.expanded,false)
  state.skipInvocation()
  state.skipInvocation()
  events.ceremonyDone('invoke',invocations[1].id)
  assert.equal(state.expanded, true)
  assert.equal(state.result.source, 'server_fallback')
  assert.equal(commits.length, 2)
  assert.equal(requests.length, 3)
  assert.equal(invocations.length, 2)
  const saved = state.journal[0]
  state.replay(saved,{ invoke:true })
  assert.equal(state.phase, 'invoke')
  events.ceremonyDone('invoke',invocations.at(-1).id)
  assert.equal(state.result.id,saved.id)
  assert.equal(requests.length,3)
  assert.equal(commits.length,2)
  state.restart()
  deal()
  const partial = requests[3]
  partial.onEvent('opening','第一句话。')
  reveal()
  const latest = invocations.at(-1).id
  events.ceremonyDone('invoke',latest)
  assert.equal(state.result.streaming,true)
  assert.equal(state.currentBeat.text,'第一句话。')
  state.stepStory()
  state.stepStory()
  partial.onEvent('beats',{cardIndex:0,text:'第一张。'})
  partial.onEvent('beats',{cardIndex:1,text:'第二张。'})
  assert.equal(state.currentBeat.id,'card-0')
  assert.equal(state.awaitingBeat,false)
  respond(3,'ai')
  await flush()
  assert.equal(state.currentBeat.id,'card-0')
  assert.equal(state.currentBeat.text,'第一张。')
  assert.equal(commits.length,3)
  assert.ok(!state.result.streaming)
  events.ceremonyDone('invoke',latest)
  partial.onEvent('opening','迟来的首句')
  assert.equal(commits.length,3)
  state.restart()
  deal()
  reveal()
  state.restart()
  assert.ok(requests[4].signal.aborted)
  deal()
  props.initialStation = 'journal'
  await flush()
  assert.ok(requests[5].signal.aborted)
  respond(4, 'ai')
  respond(5, 'ai')
  await flush()
  assert.equal(commits.length, 3)
  assert.equal(state.result, null)

  // The first-sentence timeout must abort only its own transport. While the
  // context is unavailable a live response can still win the race.
  props.initialStation = 'ritual'
  await flush()
  const timers = new Map()
  const originalTimer = globalThis.setTimeout
  t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => {
    if (delay !== 4000 && delay !== 14000) return originalTimer(fn, delay, ...args)
    timers.set(delay, fn)
  })
  deal()
  reveal()
  const slow = invocations.at(-1)
  events.invocationCue(slow.id, 3)
  assert.equal(state.canSkip, false)
  assert.ok(timers.has(14000))
  timers.get(4000)()
  assert.ok(requests[6].signal.aborted)
  events.ceremonyDone('invoke', slow.id)
  assert.ok(state.result.offline)
  assert.equal(commits.length, 3)
  respond(6, 'ai')
  await flush()
  assert.ok(state.result.offline)
  state.restart()
  deal()
  reveal()
  events.contextLost(true)
  timers.get(14000)()
  assert.equal(requests[7].signal.aborted, false)
  respond(7, 'ai')
  await flush()
  assert.equal(state.phase, 'invoke')
  assert.equal(commits.length, 3)
  events.contextLost(false)
  events.ceremonyDone('invoke', invocations.at(-1).id)
  assert.equal(state.result.source, 'ai')
  assert.equal(commits.length, 4)
})

// Regression: 2026-12-12 mobile /tarot entry froze on homepage while three-vendor downloaded.
// Dynamic engine import must abort cleanly if unmounted before chunk resolves.
test('unmounting before async atelierEngine resolves never boots a WebGL engine', async t => {
  let booted = 0
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.localStorage = { getItem: () => null, setItem() {} }
  globalThis.makeEngine = () => { booted++; return new Proxy({}, { get: () => () => {} }) }
  t.mock.method(api, 'getCards', async () => ({ data: cards }))
  t.mock.method(api, 'getSpreads', async () => ({ data: [spread] }))
  const renderer = createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode() {}, nextSibling() {} })
  const app = renderer.createApp({
    setup() { useTarotAtelier({ initialStation: 'overview' }, {}, {}); return () => null },
  })
  app.provide(routerKey, {})
  app.mount({})
  app.unmount()
  await flush()
  delete globalThis.window
  delete globalThis.localStorage
  delete globalThis.makeEngine
  assert.equal(booted, 0)
})

test('capture unlock owns the route before the async engine and is torn down even on a cancelled mount', async t => {
  const handlers = new Map()
  let media, state, booted = false
  globalThis.window = {
    addEventListener(type, fn, options) {
      if (options?.capture) handlers.set(type, { fn, signal: options.signal })
    },
    removeEventListener() {},
  }
  globalThis.Audio = class {
    constructor() { media = this }
    get volume() { return 1 }
    async play() { this.played = true }
    pause() { this.paused = true }
  }
  globalThis.makeEngine = () => { booted = true }
  t.after(() => { delete globalThis.window; delete globalThis.Audio; delete globalThis.makeEngine })
  const renderer = createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode() {}, nextSibling() {} })
  const app = renderer.createApp({
    setup() { state = useTarotAtelier({ initialStation: 'overview' }, {}, {}); return () => null },
  })
  app.provide(routerKey, {})
  app.mount({})
  assert.deepEqual([...handlers.keys()], ['pointerdown', 'pointerup', 'click', 'keydown'])
  handlers.get('pointerup').fn()
  assert.equal(booted, false)
  assert.ok(media.played && media.loop)
  assert.match(media.src, /atelier-bgm\.mp3/)
  assert.equal(state.bgmState, 'starting')
  app.unmount()
  assert.ok(media.paused)
  assert.ok([...handlers.values()].every(h => h.signal.aborted))
  await flush()
  assert.equal(booted, false)
})

test('a rejected draw cannot be reinterpreted offline and an interrupted opening is never resubmitted', async t => {
  const draw = {question:'可以吗？',cards,spreadType:'three_card'}
  t.mock.method(api, 'stream', async (_body, _signal, onEvent) => {
    onEvent('opening','第一句已经送达。')
    throw Error('disconnect')
  })
  const received = []
  await assert.rejects(data.consultTarotOracle(draw, {onEvent: (k,v)=>received.push(v)}), {interrupted:true})
  assert.deepEqual(received,['第一句已经送达。'])
  t.mock.method(api, 'divine', async () => { throw Object.assign(Error('rejected'), {rejected:true}) })
  await assert.rejects(data.consultTarotOracle(draw), {rejected:true})
})
