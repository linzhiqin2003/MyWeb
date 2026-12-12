import assert from 'node:assert/strict'
import test from 'node:test'
import { createAtelierAudio } from './audio.js'

function fixture(t) {
  const nodes = [], sources = []
  const parameter = () => ({
    events: [],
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
    currentTime = 10
    sampleRate = 8000
    destination = destination
    createGain() { return Object.assign(node(), { gain: parameter() }) }
    createBuffer() { return { getChannelData: () => new Float32Array(10) } }
    createBiquadFilter() { return Object.assign(node(), { Q: {}, frequency: parameter() }) }
    createOscillator() { return source() }
    createBufferSource() { return source() }
    async close() { closed = true }
    async suspend() { this.state = 'suspended' }
    async resume() { this.state = 'running' }
  } }
  t.after(() => { delete globalThis.window })
  const audio = createAtelierAudio()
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
