const STORAGE_KEY = 'arcana_atelier_muted_v1'
// Three rising partials above the deep A bowl; the farewell answers in reverse.
const motif = [221.1, 329.6, 552.5]
const resolution = [...motif].reverse()
const bowl = [110, ...motif], bowlGain = [0.045, 0.018, 0.011, 0.006]
const chord = [146.83, 220, 293.66], brass = [98, 196.8, 294, 491]
const upright = [440, 554.37, 659.25], inverse = [392, 466.16, 587.33]
const harmonics = [0.032, 0.016, 0.010, 0.005]

export function createAtelierAudio() {
  let ctx, master, noise, muted = false, paused = false, disposed = false
  const active = new Set()
  let room, air, lastBrush = -1, lastChime = -1
  const voices = new Float64Array(2)
  try { muted = localStorage.getItem(STORAGE_KEY) === '1' } catch { /* private browsing */ }

  function prepare() {
    if (disposed || paused || muted || typeof window === 'undefined') return false
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) return false
    if (!ctx) {
      try { ctx = new Context() } catch { return false }
      master = ctx.createGain()
      master.connect(ctx.destination)
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate)
      const samples = noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      const rate = Math.min(12000, ctx.sampleRate)
      air = ctx.createBuffer(1, rate * 12, rate)
      const wind = air.getChannelData(0)
      for (let i = 0; i < wind.length; i++) wind[i] = Math.random() * 2 - 1
    }
    return true
  }
  function ready() {
    if (!prepare()) return false
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    return true
  }
  // Only a real unlock starts ambience. Station resets stop one-shots but
  // preserve this single continuous filtered noise stream and its filter state.
  function unlock() {
    if (!ready()) return false
    if (room) return true
    const source = ctx.createBufferSource()
    const filter = ctx.createBiquadFilter()
    const level = ctx.createGain()
    source.loop = true
    source.buffer = air
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(265, ctx.currentTime)
    filter.Q.value = 0.72
    level.gain.setValueAtTime(0, ctx.currentTime)
    level.gain.linearRampToValueAtTime(0.008, ctx.currentTime + 1.8)
    source.connect(filter).connect(level).connect(master)
    source.start(ctx.currentTime)
    room = { source, filter, level }
    return true
  }
  function stopRoom() {
    if (!room) return
    room.source.stop()
    room.source.disconnect()
    room.filter.disconnect()
    room.level.disconnect()
    room = null
  }
  function stop() {
    voices.fill(0)
    lastBrush = lastChime = -1
    for (const node of active) node.stop()
    active.clear()
  }
  function setMuted(value) {
    muted = Boolean(value)
    if (master) master.gain.setValueAtTime(muted ? 0 : 1, ctx.currentTime)
    if (muted) { stop(); stopRoom() }
    else unlock()
    try { localStorage.setItem(STORAGE_KEY, muted ? '1' : '0') } catch { /* private browsing */ }
  }

  function envelope(source, output, when, volume, attack, decay) {
    const gain = ctx.createGain()
    const end = when + attack + decay
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.linearRampToValueAtTime(volume, when + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    output.connect(gain).connect(master)
    active.add(source)
    source.onended = () => {
      active.delete(source)
      source.disconnect()
      if (output !== source) output.disconnect()
      gain.disconnect()
    }
    source.start(when)
    source.stop(end + 0.01)
  }
  function tone(when, hz, volume, attack, decay, to = 0) {
    const osc = ctx.createOscillator()
    osc.frequency.setValueAtTime(hz, when)
    if (to) osc.frequency.exponentialRampToValueAtTime(to, when + decay * 0.75)
    envelope(osc, osc, when, volume, attack, decay)
  }
  function play(notes, gains, attack, decay, spacing = 0) {
    if (!ready()) return
    const now = ctx.currentTime
    for (let i = 0; i < notes.length; i++) tone(now + i * spacing, notes[i], gains[i], attack, decay)
  }
  function paper(when, deal = false) {
    const src = ctx.createBufferSource()
    src.buffer = noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(deal ? 1100 : 1650 + Math.random() * 280, when)
    if (deal) filter.frequency.exponentialRampToValueAtTime(520, when + 0.11)
    filter.Q.value = deal ? 1.5 : 2.6
    envelope(src, src.connect(filter), when, deal ? 0.06 : 0.028, deal ? 0.015 : 0.008, deal ? 0.105 : 0.04)
  }

  return {
    prepare, unlock, stop, setMuted, isMuted: () => muted,
    setPaused(value) {
      if (paused === value) return
      paused = value
      if (!ctx) return
      if (value) { stop(); ctx.suspend().catch(() => {}) }
      else if (!muted) ctx.resume().catch(() => {})
    },
    playHoverTick() { if (ready()) paper(ctx.currentTime) },
    playDealCard() { if (ready()) paper(ctx.currentTime, true) },
    playCardMotion(intensity) {
      if (!(intensity > 0.06) || !ready() || ctx.currentTime - lastBrush < 0.105) return
      const speed = Math.min(1, intensity)
      const when = lastBrush = ctx.currentTime
      const src = ctx.createBufferSource()
      src.buffer = noise
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(550 + speed * 1350, when)
      filter.frequency.exponentialRampToValueAtTime(420 + speed * 320, when + 0.10)
      filter.Q.value = 1.1
      envelope(src, src.connect(filter), when, 0.009 + speed * 0.026, 0.014, 0.07 + speed * 0.04)
    },
    playLanding() { if (ready()) tone(ctx.currentTime, 135, 0.045, 0.012, 0.15, 58) },
    playShuffleBurst() {
      if (!ready()) return
      const now = ctx.currentTime
      for (let i = 0; i < 6; i++) {
        paper(now + i * 0.068)
        paper(now + 1.30 + i * 0.082)
      }
    },
    playConsecrationBowl() { play(bowl, bowlGain, 0.18, 3.8, 0.165) },
    playFinaleResolution(quiet = false) {
      if (!quiet) play(resolution, [0.008, 0.012, 0.018], 0.13, 2.7, 0.235)
    },
    playShuffleResonance() { play(chord, harmonics, 0.24, 2.4) },
    playVerdictBell() { play(brass, bowlGain, 0.012, 2.8) },
    playUndertone() { if (ready()) tone(ctx.currentTime, 146.83, 0.014, 0.08, 0.62) },
    playRevealChime(reversed) {
      if (!ready()) return
      const now = ctx.currentTime
      // At most two four-voice chords, even across rapid manual taps or dropped frames.
      const voice = voices[0] <= now ? 0 : voices[1] <= now ? 1 : -1
      if (voice < 0 || now - lastChime < 0.23) return
      lastChime = now
      voices[voice] = now + (reversed ? 1.70 : 1.48)
      tone(now, reversed ? 98 : 110, 0.009, 0.05, 0.85)
      play(reversed ? inverse : upright, harmonics, reversed ? 0.042 : 0.028, reversed ? 1.55 : 1.35, 0.045)
    },
    playBrassTick() { if (ready()) tone(ctx.currentTime, 980, 0.026, 0.01, 0.18, 640) },
    playZenithChime() { if (ready()) tone(ctx.currentTime, 880, 0.024, 0.042, 1.32) },
    dispose() {
      if (disposed) return
      disposed = true
      stop()
      stopRoom()
      master?.disconnect()
      ctx?.close().catch(() => {})
      ctx = master = noise = air = null
    },
  }
}
