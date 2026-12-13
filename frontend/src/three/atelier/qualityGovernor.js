// Frame times outside a visible rendering session never enter the sample window.
export class QualityGovernor {
  level = 'high'
  samples = new Float64Array(60)
  index = 0
  count = 0
  total = 0
  slow = 0
  verySlow = 0
  fast = 0

  get fps() { return this.total ? Math.round(this.count * 1000 / this.total) : 0 }

  headroom = 0
  frames = 0
  startDraw() { this.frames = this.headroom = 0 }
  measureDraw(ms) {
    this.frames++
    this.headroom += Math.min(60, ms)
  }
  lockTier() {
    const mean = this.headroom / this.frames
    const next = mean > 29 ? 'low' : mean > 18.9 && this.level === 'high' ? 'medium' : this.level
    if (this.frames < 10 || next === this.level) return false
    this.level = next
    this.fast = 0
    return true
  }

  sample(ms) {
    this.total += ms - this.samples[this.index]
    this.samples[this.index] = ms
    this.index = (this.index + 1) % 60
    this.count = Math.min(60, this.count + 1)
    if (this.count < 60) return false
    const avg = this.total / 60
    // A single stalled frame must not supply two seconds of sustained load.
    const duration = Math.min(100, ms)
    this.slow = avg > 20.5 ? this.slow + duration : 0
    this.verySlow = avg > 34 ? this.verySlow + duration : 0
    this.fast = avg < 18.5 ? this.fast + ms : 0
    let next = this.level
    if (this.verySlow >= 2000) next = 'low'
    else if (this.slow >= 2000 && this.level === 'high') next = 'medium'
    else if (this.fast >= 6000) next = this.level === 'low' ? 'medium' : 'high'
    if (next === this.level) return false
    this.level = next
    this.fast = 0
    return true
  }
}
