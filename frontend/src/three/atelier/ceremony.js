import { MathUtils } from 'three'

const { smootherstep } = MathUtils
export const ORBIT_START = 0.95
export const SHUFFLE_END = ORBIT_START + 1.85
export const FLIP_TIME = 0.92
export const CROSS_SLIDE = 0.16

export function orbitPhase(time, portrait) {
  return smootherstep(time, 0.42, 1.3) * (portrait ? 76 : 82) * Math.PI / 180
}

// All times are seconds on the engine's visible-frame clock. Completion is
// consumed once, after the deck and the physical station have stepped.
export function createCeremony(events) {
  let phase = '', elapsed = 0, afterLanding = -1, cue = '', disposed = false
  let beat = '', beatTime = 0, omitNarrative = false, closing = 0
  const fx = { sync: 0, swell: 1, draw: 0, rotation: 0, intensity: 0, echo: 0, curl: 0, ensemble: 0 }
  function start(next) {
    phase = next
    elapsed = 0
    afterLanding = -1
    if (next === 'shuffle' || !next) {
      cue = ''
      closing = 0
      setBeat('')
    }
    if (next === 'shuffle') {
      cue = 'consecrate'
      events.ceremonyCue(cue)
    }
  }
  function setBeat(kind, offline = false) {
    beat = kind
    beatTime = 0
    omitNarrative = offline
  }
  function tick(dt, reduced) {
    if (disposed) return
    elapsed = reduced ? 10 : elapsed + dt
    beatTime = reduced ? 10 : beatTime + dt
    const shuffle = phase === 'shuffle'
    if (shuffle && elapsed >= ORBIT_START && cue !== 'orbit') {
      cue = 'orbit'
      events.ceremonyCue(cue)
    }
    if (afterLanding >= 0) afterLanding = reduced ? 1 : afterLanding + dt
    const active = shuffle || phase === 'pick' || phase === 'dealing' || phase === 'reveal' || phase === 'reading'
    const t = shuffle ? elapsed : active ? SHUFFLE_END : 0
    const finale = beat === 'advice'
    closing = reduced ? Number(finale) : MathUtils.clamp(closing + dt * (finale ? 1 / 1.15 : -3), 0, 1)
    const end = smootherstep(closing, 0, 1)
    const calm = smootherstep(t, 0, 0.16)
    fx.sync = calm * (1 - end)
    fx.swell = 1 + 0.38 * smootherstep(t, 0.28, 0.65) * (1 - smootherstep(t, 0.75, 1.55))
    fx.curl = smootherstep(t, 0.65, 1.10) * (1 - end)
    fx.draw = smootherstep(t, 0.38, 1.10) * (1 - end)
    fx.rotation = reduced ? 0 : -0.32 * smootherstep(t, ORBIT_START, SHUFFLE_END)
    fx.intensity = phase === 'reading' ? 0.10 : 0.42 - 0.24 * smootherstep(t, 1.2, SHUFFLE_END)
    const resonance = beat === 'narrative' ? 1 : beat === 'opening' && omitNarrative
      ? 1 - smootherstep(beatTime, 1.30, 1.90) : 0
    fx.ensemble = resonance
    fx.echo = reduced ? 0 : resonance * (0.5 - 0.5 * Math.cos(beatTime * 2 * Math.PI / 3.6))
  }
  function finishFrame(deck, stations, reduced) {
    if (disposed) return
    let done = ''
    if (phase === 'shuffle' && elapsed >= SHUFFLE_END) done = phase
    if (phase === 'dealing' && deck.dealt) {
      if (afterLanding < 0) afterLanding = reduced ? 1 : 0
      deck.setTrace(smootherstep(afterLanding, 0.18, 0.70))
      if (afterLanding >= 0.70) done = phase
    }
    if (phase === 'reveal' && deck.unveiled) done = phase
    if (phase === 'daily' && stations.aligned) done = phase
    if (phase === 'yesno' && stations.settled) done = phase
    if (done) {
      phase = ''
      events.ceremonyDone(done)
    }
  }
  return {
    fx, tick, finishFrame, setBeat, start,
    get time() { return elapsed },
    get phase() { return phase },
    dispose() { disposed = true; phase = '' },
  }
}
