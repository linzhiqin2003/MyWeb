import assert from 'node:assert/strict'
import test from 'node:test'
import { createAtelierAudio } from './audio.js'

function fixture(t, options) {
  const nodes = [], sources = []
  const parameter = () => ({
    events: [],
    cancelScheduledValues() {},
    setValueAtTime(value, time) { this.events.push([value, time]) },
    linearRampToValueAtTime(value, time) { this.events.push([value, time]) },
    exponentialRampToValueAtTime(value, time) { this.events.push([value, time]) },
  })
  function node() {
    const result = {
      connect(target) { this.output = target; return target },
      disconnect() { this.output = null },
    }
    nodes.push(result)
    return result
  }
  function source() {
    const item = Object.assign(node(), {
      frequency: parameter(),
      start(time) { this.when = time },
      stop(time) { this.stopAt = time ?? 0 },
    })
    sources.push(item)
    return item
  }
  const destination = {}
  let ctx, closed = false
  globalThis.window = { AudioContext: class {
    constructor() { ctx = this }
    state = 'suspended'
    currentTime = 10
    sampleRate = 8000
    destination = destination
    createGain() { return Object.assign(node(), { gain: parameter() }) }
    createBuffer() { return { getChannelData: () => new Float32Array(10) } }
    createBiquadFilter() { return Object.assign(node(), { Q: {}, frequency: parameter() }) }
    createMediaElementSource(media) { return this.music = Object.assign(node(), { media }) }
    createOscillator() { return source() }
    createBufferSource() { return source() }
    async close() { closed = true }
    async suspend() { this.state = 'suspended' }
    async resume() { this.state = 'running' }
  } }
  t.after(() => { delete globalThis.window })
  const audio = createAtelierAudio(options)
  return { nodes, sources, audio, destination, closed: () => closed, context: () => ctx }
}

test('bowl, cascade, bell and reveal use the audio clock and one immediately mutable master gain', t => {
  const { nodes, sources, audio, destination, closed } = fixture(t)
  audio.playConsecrationBowl()
  assert.deepEqual(sources.map(s => s.frequency.events[0][0]), [110, 221.1, 329.6, 552.5])
  assert.deepEqual(sources.map(s => s.output.gain.events[1][0]), [0.045, 0.018, 0.011, 0.006])
  assert.equal(sources[0].output.gain.events[1][1], 10.18)
  audio.playShuffleBurst()
  assert.equal(sources.length, 16)
  assert.equal(sources.at(-1).when, 10 + 1.30 + 5 * 0.082)
  audio.playShuffleResonance()
  audio.playVerdictBell()
  assert.deepEqual(sources.slice(-4).map(s => s.frequency.events[0][0]), [98, 196.8, 294, 491])
  audio.playRevealChime(true)
  assert.deepEqual(sources.slice(-3).map(s => s.frequency.events[0][0]), [392, 466.16, 587.33])
  const outputs = nodes.filter(n => n.output === destination)
  assert.equal(outputs.length, 1)
  audio.setMuted(true)
  assert.deepEqual(outputs[0].gain.events.at(-1), [0, 10])
  assert.ok(sources.every(s => s.stopAt === 0))
  audio.setMuted(false)
  audio.playRevealChime(false)
  assert.ok(sources.at(-1).stopAt > 11.35)
  audio.setPaused(true)
  assert.equal(sources.at(-1).stopAt, 0)
  audio.dispose()
  audio.dispose()
  assert.equal(closed(), true)
  assert.equal(audio.unlock(), false)
})

test('room tone starts once on unlock, suspends with the page, mutes immediately and disconnects', t => {
  const { sources, audio, context } = fixture(t)
  audio.prepare()
  assert.equal(sources.length, 0)
  audio.unlock()
  audio.unlock()
  assert.equal(sources.length, 1)
  const room = sources[0], level = room.output.output
  assert.ok(room.loop)
  assert.equal(room.output.type, 'bandpass')
  assert.deepEqual(level.gain.events, [[0, 10], [0.008, 11.8]])
  const master = level.output
  audio.stop()
  assert.equal(room.stopAt, undefined)
  audio.setPaused(true)
  assert.equal(context().state, 'suspended')
  assert.equal(audio.unlock(), false)
  audio.setPaused(false)
  assert.equal(context().state, 'running')
  assert.equal(sources.length, 1)
  audio.setMuted(true)
  assert.deepEqual(master.gain.events.at(-1), [0, 10])
  assert.equal(room.stopAt, 0)
  assert.equal(room.output, null)
  assert.equal(audio.unlock(), false)
  audio.setMuted(false)
  assert.ok(sources[1].loop)
  audio.dispose()
  assert.equal(sources[1].output, null)
  assert.equal(master.output, null)
})

test('opening motif resolves in reverse, quiet release is silent and brush strength tracks speed', t => {
  const { sources, audio, context } = fixture(t)
  audio.playConsecrationBowl()
  const notes = sources.slice(1)
  assert.ok(notes[2].when > notes[1].when && notes[1].when > notes[0].when)
  audio.playFinaleResolution(true)
  assert.equal(sources.length, 4)
  audio.playFinaleResolution(false)
  assert.deepEqual(sources.slice(-3).map(n => n.frequency.events[0][0]),
    notes.reverse().map(n => n.frequency.events[0][0]))
  audio.playCardMotion(0.15)
  audio.playCardMotion(0.8)
  assert.equal(sources.length, 8)
  context().currentTime += 0.2
  audio.playCardMotion(1)
  const [soft, fast] = sources.slice(-2).map(n => n.output)
  assert.ok(soft.frequency.events[0][0] < fast.frequency.events[0][0])
  assert.ok(soft.output.gain.events[1][0] < fast.output.gain.events[1][0])
  audio.dispose()
})

test('ten staggered reveals cannot exceed two simultaneous four-voice chimes', t => {
  const { sources, audio, context } = fixture(t)
  audio.prepare()
  for (let i = 0; i < 10; i++) {
    context().currentTime += 0.26
    audio.playRevealChime(i % 2 !== 0)
    assert.ok(sources.filter(node => node.stopAt > context().currentTime).length <= 8)
  }
  assert.ok(sources.length > 8)
  audio.dispose()
})

function musicFixture(t, fixed = false) {
  let now = 0, next = 0
  const queue = new Map(), storage = new Map()
  t.mock.method(performance, 'now', () => now)
  globalThis.requestAnimationFrame = callback => { queue.set(++next, callback); return next }
  globalThis.cancelAnimationFrame = id => queue.delete(id)
  globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
  t.after(() => {
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
    delete globalThis.localStorage
  })
  const media = {
    plays: 0, paused: true, currentTime: 24, volume: 1,
    async play() { this.plays++; this.paused = false },
    pause() { this.paused = true },
    removeAttribute(name) { delete this[name] },
  }
  if (fixed) Object.defineProperty(media, 'volume', { writable: false })
  const result = fixture(t, { bgmUrl: '/song.mp3', createMedia: () => media })
  function step(ms) {
    now += ms
    for (const [id, fn] of [...queue]) { queue.delete(id); fn(now) }
  }
  return { ...result, media, step, queue, storage }
}

test('native loop and context start in the gesture, overlap ducks, mute, pause and dispose without rewinding', async t => {
  const { audio, context, media, step, queue, storage } = musicFixture(t)
  audio.setPaused(true)
  audio.setPaused(false)
  assert.equal(media.plays, 0)
  audio.unlock()
  audio.unlock()
  assert.equal(context().state, 'running')
  assert.equal(media.plays, 1)
  assert.equal(media.loop, true)
  assert.equal(media.volume, 0)
  await Promise.resolve()
  audio.stop()
  audio.unlock()
  assert.equal(media.plays, 1)
  step(1100)
  assert.equal(media.volume, 0.21)
  step(1100)
  assert.equal(media.volume, 0.42)
  audio.duck('shuffle', true)
  audio.duck('busy', true)
  audio.duck('shuffle', false)
  step(400)
  assert.ok(Math.abs(media.volume - 0.16) < 1e-6)
  audio.duck('reading', true)
  audio.duck('busy', false)
  assert.equal(audio.state(), 'ducked')
  audio.duck('reading', false)
  step(1700)
  assert.equal(media.volume, 0.42)
  audio.setMuted(true)
  assert.equal(storage.get('arcana_atelier_muted_v1'), '1')
  assert.ok(media.paused)
  assert.equal(media.currentTime, 24)
  audio.setMuted(false)
  await Promise.resolve()
  assert.equal(media.plays, 2)
  audio.setPaused(true)
  assert.ok(media.paused)
  assert.equal(queue.size, 0)
  audio.setPaused(false)
  await Promise.resolve()
  assert.equal(media.plays, 3)
  audio.dispose()
  assert.equal(queue.size, 0)
  assert.equal(media.src, undefined)
  assert.ok(media.paused)
})

test('fixed-volume playback session routes exactly one media source to gain and restores prior mode', async t => {
  const { audio, context, media, destination } = musicFixture(t, true)
  const session = { type: 'ambient' }
  window.navigator = { audioSession: session }
  audio.unlock()
  await Promise.resolve()
  const source = context().music
  assert.equal(source.media, media)
  assert.equal(source.output.output.output, destination)
  assert.equal(session.type, 'playback')
  assert.deepEqual(source.output.gain.events.at(-1), [0.42, 12.2])
  audio.duck('busy', true)
  assert.deepEqual(source.output.gain.events.at(-1), [0.16, 10.4])
  audio.setPaused(true)
  audio.setPaused(false)
  await Promise.resolve()
  assert.equal(context().music, source)
  audio.dispose()
  assert.equal(source.output, null)
  assert.equal(session.type, 'ambient')
})

test('legacy fixed-volume media retries rejected activation and ignores late play promises', async t => {
  const { audio, context, media } = musicFixture(t, true)
  media.play = () => Promise.reject(new Error('touchstart'))
  audio.unlock()
  await Promise.resolve()
  assert.equal(audio.state(), 'locked')
  let resolve
  media.play = () => new Promise(done => { resolve = done })
  audio.unlock()
  audio.setMuted(true)
  resolve()
  await Promise.resolve()
  assert.equal(audio.state(), 'muted')
  assert.equal(context().music, undefined)
  assert.ok(media.paused)
  assert.equal(media.volume, 1)
  media.play = async () => { media.paused = false }
  audio.setMuted(false)
  await Promise.resolve()
  audio.duck('shuffle', true)
  assert.ok(!media.paused && media.loop)
  assert.equal(media.volume, 1)
  audio.dispose()
})

test('invocation cancellation leaves room tone, character cues and BGM alone', async t => {
  const { audio, sources, media } = musicFixture(t)
  audio.unlock()
  await Promise.resolve()
  audio.playBrassTick()
  const [room, character] = sources
  audio.invocationCue('lock', 'Water')
  assert.equal(sources.length, 5)
  audio.stopInvocation()
  assert.ok(sources.slice(2).every(node => node.stopAt === 0))
  assert.equal(room.stopAt, undefined)
  assert.ok(character.stopAt > 10)
  assert.equal(media.paused, false)
  audio.dispose()
})

test('parchment has three quiet strokes on the audio clock and obeys mute, pause and reduced motion', t => {
  const { audio, sources } = fixture(t)
  globalThis.matchMedia = () => ({ matches: true })
  t.after(() => { delete globalThis.matchMedia })
  audio.playPageTurn()
  assert.equal(sources.length, 0)
  globalThis.matchMedia = () => ({ matches: false })
  audio.playPageTurn()
  assert.deepEqual(sources.map(s => s.when), [10, 10.12, 10.43])
  assert.ok(sources.at(-1).stopAt < 10.57)
  audio.setPaused(true)
  audio.playPageTurn()
  assert.ok(sources.every(s => s.stopAt === 0))
  audio.setMuted(true)
  audio.setPaused(false)
  audio.playPageTurn()
  assert.equal(sources.length, 3)
  audio.dispose()
})
