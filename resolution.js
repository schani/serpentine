// Change only the drawing buffer. Projection and input stay in CSS pixels.
export class Resolution {
  scale = 1
  elapsed = 0
  frames = 0
  stable = 0

  sample(dt) {
    if (dt <= 0 || dt > 0.075) return false
    this.elapsed += dt
    this.frames++
    if (this.elapsed < 1.25) return false
    const fps = this.frames / this.elapsed
    this.frames = this.elapsed = 0
    this.stable = fps >= 57 ? this.stable + 1 : 0
    const previous = this.scale
    if (fps < 48) this.scale = Math.max(0.5, this.scale - 0.125)
    if (this.stable >= 6) {
      this.scale = Math.min(1, this.scale + 0.125)
      this.stable = 0
    }
    return previous !== this.scale
  }

  ratio(w, h, dpr) {
    const max = Math.min(Math.max(dpr, 1.2), 2, Math.sqrt(3600000 / (w * h)))
    return Math.min(max, Math.max(1, this.scale * max))
  }
}

// Measure the frames presented after a match, including stalls longer than
// the simulation's time cap. A later cascade extends the sampling window.
export class FrameTimes {
  samples = []
  remaining = 0
  match({ blast, depth }) {
    if (!blast && depth < 2) return
    if (!this.remaining) this.samples.length = 0
    this.kind = blast ? 'Blast' : 'Cascade ×' + depth
    this.remaining = 2000
  }
  sample(ms) {
    if (!this.remaining || ms <= 0) return
    this.samples.push(ms)
    this.remaining = Math.max(0, this.remaining - ms)
    if (this.remaining && this.samples.length % 15) return
    const sorted = this.samples.slice().sort((a, b) => a - b)
    const p99 = sorted[Math.ceil(sorted.length * 0.99) - 1]
    return this.kind + ' · p99 ' + p99.toFixed(1) + ' ms · ' + sorted.length + ' frames'
  }
}
