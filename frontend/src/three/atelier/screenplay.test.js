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

test('tied elements are deterministic yet vary with question and deck, offline dialogue is playable', async t => {
  const choose = data.dominantElement
  assert.equal(choose(cards, '一'), choose([...cards], '一'))
  assert.equal(new Set(Array.from({ length: 40 }, (_, i) => choose(cards, '问题' + i))).size, 3)
  assert.ok(new Set(cards.map(c => choose([{ ...cards[0], name: c.name }, ...cards.slice(1)], '问题'))).size > 1)
  assert.equal(choose([...cards, cards[1]], '二'), 'Water')
  t.mock.method(api, 'divine', async () => { throw Error('unavailable') })
  const result = await data.consultTarotOracle({ question: '要出发吗？', cards })
  assert.equal(result.schema, 2)
  assert.equal(result.source, 'offline')
  assert.ok(result.offline)
  assert.equal(new Set(result.beats.map(b => b.emotion)).size, 3)
  assert.ok(result.beats.every(b => b.text.length >= 30 && b.text.length <= 75))
})

test('final pick prefetch, Undo, stale transports, slow/fast reveal, restart, navigation and journal', async t => {
  const storage = new Map(), requests = [], commits = [], drama = []
  let events, state, onEngine
  const engineBooted = new Promise(resolve => { onEngine = resolve })
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.localStorage = { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) }
  globalThis.makeEngine = (_, __, handlers) => {
    events = handlers
    onEngine()
    return new Proxy({ placeCard: () => true, setDrama: mode => drama.push(mode) }, { get: (o, k) => o[k] || (() => {}) })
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
  assert.equal(state.phase, 'question')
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
  assert.equal(drama.length, 0)
  state.undo()
  assert.ok(requests[0].signal.aborted)
  state.pick(2)
  respond(0, 'server_fallback')
  await flush()
  reveal()
  assert.equal(state.busy, true)
  assert.deepEqual(drama, ['divine'])
  assert.equal(commits.length, 0)
  respond(1, 'ai')
  await flush()
  assert.equal(commits.length, 1)
  assert.equal(state.result.source, 'ai')
  assert.equal(state.journal[0].reading_id, 123)
  assert.deepEqual(state.journal[0].beats, state.result.beats)
  assert.equal(state.storyBeats.length, 6)
  state.restart()
  deal()
  respond(2, 'server_fallback')
  await flush()
  assert.equal(commits.length, 1)
  reveal()
  assert.equal(state.expanded, true)
  assert.equal(state.result.source, 'server_fallback')
  assert.equal(commits.length, 2)
  assert.equal(requests.length, 3)
  assert.equal(drama.length, 1)
  state.restart()
  deal()
  reveal()
  state.restart()
  assert.ok(requests[3].signal.aborted)
  deal()
  props.initialStation = 'journal'
  await flush()
  assert.ok(requests[4].signal.aborted)
  respond(3, 'ai')
  respond(4, 'ai')
  await flush()
  assert.equal(commits.length, 2)
  assert.equal(state.result, null)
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
