import { MarbleSound } from './resonance.js'
const skin = [
  [1, 1, 0.39],
  [1.594, 0.48, 0.25],
  [2.136, 0.36, 0.18],
  [2.65, 0.21, 0.095],
  [2.92, 0.19, 0.086],
]
const rand = () => Math.random() * 2 - 1
const dryContacts = new Set([
  'hit',
  'join',
  'merge',
  'couple',
  'feed',
  'swallow',
  'seat',
  'brake',
  'land',
  'debris',
  'shoot',
  'swap',
])

export class Sound {
  enabled = true
  glacier = false
  setBiome(glacier) {
    if (this.glacier === glacier) return
    this.glacier = glacier
    if (this.ctx) this.loadMusic().catch((err) => console.warn('Music unavailable', err))
  }
  start() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.ctx) this.init()
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') this.ctx.resume()
    this.setGain(this.master, 0.74, 0.025)
  }
  init(context = new AudioContext({ latencyHint: 'interactive' })) {
    const c = (this.ctx = context)
    const limiter = c.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.knee.value = 9
    limiter.ratio.value = 5
    limiter.attack.value = 0.003
    limiter.release.value = 0.16
    limiter.connect(c.destination)
    this.master = c.createGain()
    this.master.connect(limiter)
    this.master.gain.value = 0.74
    this.fx = c.createGain()
    this.body = c.createBiquadFilter()
    this.body.type = 'peaking'
    this.body.frequency.value = 205
    this.body.Q.value = 0.8
    this.body.gain.value = 2.8
    const soften = c.createBiquadFilter()
    soften.type = 'highshelf'
    soften.frequency.value = 3100
    soften.gain.value = -2.6
    this.fx.connect(this.body).connect(soften).connect(this.master)
    this.music = c.createGain()
    this.music.gain.value = 0
    this.music.connect(this.master)
    // Short early reflections and a diffuse tail model the stone courtyard.
    const impulse = c.createBuffer(2, Math.floor(c.sampleRate * 1.7), c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch)
      let k = 0
      for (let i = 0; i < data.length; i++) {
        const time = i / c.sampleRate
        k = 0.72 * k + 0.28 * rand()
        if (time > 0.044) data[i] = k * 0.15 * Math.exp(-4.25 * time)
      }
      for (const delay of [0.021, 0.031, 0.042, 0.065, 0.089])
        data[Math.floor((delay + rand() * 0.002) * c.sampleRate)] = rand() * 0.64
    }
    this.reverb = c.createConvolver()
    this.reverb.buffer = impulse
    const wet = c.createGain()
    wet.gain.value = 0.105
    this.reverb.connect(wet).connect(this.master)
    soften.connect(this.reverb)
    this.noise = c.createBuffer(1, 2 * c.sampleRate, c.sampleRate)
    const n = this.noise.getChannelData(0)
    for (let i = 0; i < n.length; i++) n[i] = rand()
    this.marble = new MarbleSound(c, this.fx)
    this.pan = this.position(0, this.fx)
    this.slide = this.roller(640, this.pan)
    this.burn = this.roller(220, this.pan)
    return Promise.all([
      this.marble.load().catch((err) => console.warn('Marble samples unavailable', err)),
      this.loadMusic().catch((err) => console.warn('Music unavailable', err)),
    ])
  }
  async loadMusic() {
    const c = this.ctx
    const request = Symbol()
    this.musicRequest = request
    const url = this.glacier
      ? new URL('./cathedral.mp3', import.meta.url)
      : new URL('./temple.mp3', import.meta.url)
    const response = await fetch(url)
    const buffer = await c.decodeAudioData(await response.arrayBuffer())
    if (request !== this.musicRequest) return
    const now = c.currentTime
    const start = now + (this.track ? 0.12 : 0)
    if (this.track) {
      this.track.stop(start)
      this.music.gain.cancelScheduledValues(now)
      this.music.gain.setTargetAtTime(0, now, 0.02)
      this.music.gain.setTargetAtTime(this.music.target ?? 0, start, 0.18)
    }
    const track = c.createBufferSource()
    track.buffer = buffer
    track.loop = true
    track.connect(this.music)
    track.start(start)
    this.track = track
  }
  roller(frequency, pan) {
    const c = this.ctx,
      src = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      gain = c.createGain()
    src.buffer = this.noise
    src.loop = true
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = 1.8
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(pan)
    src.start(0, Math.random())
    return { gain, filter }
  }
  position(pan, out) {
    const p = this.ctx.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan))
    p.connect(out)
    return p
  }
  note(out, t, f, end, volume, decay, attack = 0.003, wave = 'sine') {
    if (f > 15000) return
    const c = this.ctx,
      src = c.createOscillator(),
      env = c.createGain()
    src.type = wave
    src.frequency.setValueAtTime(f, t)
    src.frequency.exponentialRampToValueAtTime(end, t + decay * 0.72)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(volume, t + attack)
    env.gain.exponentialRampToValueAtTime(0.00001, t + attack + decay)
    src.connect(env).connect(out)
    src.start(t)
    src.stop(t + attack + decay + 0.01)
  }
  strike(out, t, bank, f, amp, ring = 1) {
    for (const [r, a, d] of bank) {
      const freq = f * r
      this.note(out, t, freq * (bank === skin ? 1.17 : 1), freq, a * amp, d * ring, 0.0017)
    }
  }
  air(out, t, f, end, amp, duration, q = 0.7) {
    const c = this.ctx,
      src = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      gain = c.createGain()
    src.buffer = this.noise
    filter.type = 'bandpass'
    filter.Q.value = q
    filter.frequency.setValueAtTime(f, t)
    filter.frequency.exponentialRampToValueAtTime(end, t + duration)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(amp, t + Math.min(0.016, duration * 0.1))
    gain.gain.exponentialRampToValueAtTime(0.00001, t + duration)
    src.connect(filter).connect(gain).connect(out)
    src.start(t, Math.random())
    src.stop(t + duration + 0.01)
  }
  setGain(bus, value, time) {
    if (bus.target === value) return
    bus.target = value
    const t = this.ctx.currentTime
    bus.gain.cancelScheduledValues(t)
    bus.gain.setTargetAtTime(value, t, time)
  }
  update(game, paused, hidden = false) {
    if (!this.ctx) return
    this.width = game.width
    const c = this.ctx,
      t = c.currentTime
    const active =
      this.enabled &&
      !paused &&
      !hidden &&
      (game.state === 'playing' || game.state === 'arriving' || game.state === 'draining')
    const musicOn = active || (this.enabled && !hidden && game.state === 'won')
    this.setGain(this.master, this.enabled ? 0.74 : 0, 0.02)
    this.setGain(this.music, musicOn ? (game.drain ? 0.18 : 0.39) : 0, 0.18)
    const dx = game.x - (this.lastX ?? game.x)
    const elapsed = Math.max(0.008, t - (this.previous ?? t))
    this.marble.update(game, active, elapsed)
    const speed = Math.min(1, Math.abs(dx) / (game.width * elapsed * 1.6))
    this.pan.pan.setTargetAtTime((game.x / game.width - 0.5) * 1.45, t, 0.02)
    this.setGain(this.slide.gain, active ? speed * 0.064 : 0, dx ? 0.012 : 0.054)
    this.slide.filter.frequency.setTargetAtTime(340 + speed * 1200, t, 0.032)
    this.setGain(this.burn.gain, active && !game.drain && game.loaded === 'fire' ? 0.18 : 0, 0.045)
    this.lastX = game.x
    this.previous = t
  }
  // A chain reaction can generate many contacts within one audible attack.
  deadlines = new Map()
  ready(kind, time, interval) {
    if (time < this.deadlines.get(kind)) return false
    this.deadlines.set(kind, time + interval)
    return true
  }
  debris(impacts) {
    if (!this.ctx || !this.enabled || !impacts.length) return
    const t = this.ctx.currentTime
    let best
    for (const hit of impacts) {
      if (t < this.deadlines.get(hit.surface)) continue
      if (hit.surface === 'crush') {
        best = hit
        break
      }
      if (hit.strength < 0.2 || t < this.deadlines.get('debris')) continue
      if (!best || hit.strength > best.strength) best = hit
    }
    if (!best) return
    this.deadlines.set('debris', t + 0.054)
    this.deadlines.set(best.surface, t + (best.surface === 'crush' ? 0.21 : 0.098))
    this.play('debris', best)
  }
  play(type, p = {}) {
    if (!this.ctx || !this.enabled) return
    const t = this.ctx.currentTime + 0.004
    const width = this.width || 1440
    const pan = ((p.x ?? width / 2) / width - 0.5) * 1.45
    if (['join', 'merge', 'couple'].includes(type) && !this.ready('contact', t, 0.064)) return
    if (type === 'match' && !p.blast) return
    if (type === 'land' && !this.ready(type, t, 0.075)) return
    if (type === 'feed' && !this.ready(type, t, 0.047)) return
    if (type === 'swallow' && !p.last && !this.ready(type, t, 0.029)) return
    if (type === 'shatter' && !this.ready(type, t, 0.16)) return
    const out = this.position(pan, dryContacts.has(type) ? this.master : this.fx)
    const m = this.marble
    if (type === 'breach') {
      m.play(out, t, m.thud, 0.84, 0.58)
      this.strike(out, t, skin, 75, 0.22, 2)
      this.air(out, t, 1250, 102, 0.42, 0.84)
      return
    }
    if (type === 'swallow') {
      const speed = Math.min(1, p.speed / 38)
      if (this.glacier && this.ready('spray', t, 0.105)) {
        this.air(out, t, 710 + 440 * rand(), 1850, 0.16 + 0.15 * speed, 0.22, 1.1)
      }
      m.play(out, t, m.clacks, 0.25 - 0.14 * speed, 0.88 + 0.15 * speed)
      if (p.last) {
        m.play(out, t, m.thud, 0.83, 0.59)
        this.air(out, t, 970, 72, 0.44, 0.55)
      }
      return
    }
    if (type === 'hit' || type === 'join' || type === 'merge' || type === 'couple') {
      const direct = type === 'hit'
      const force = Math.sqrt(p.strength)
      const load = Math.min(1, Math.sqrt((p.mass ?? 2) / 5))
      const level = direct ? 0.98 : type === 'couple' ? 0.24 : 0.69
      m.play(out, t, m.clacks, level * force, 0.96 + 0.052 * force - 0.054 * load)
      if (direct) m.play(out, t + 0.001, m.rail, 0.3 * force, 1.7 - 0.45 * load)
      m.play(out, t + 0.002, m.thud, (direct ? 0.3 : 0.18) * force, 1.18 - load * 0.25)
      if (direct && load * force > 0.5) m.play(out, t + 0.008 / force, m.clacks, 0.18 * load * force, 1.02)
      return
    }
    if (type === 'deflect') {
      m.play(out, t, m.clacks, 0.52, 0.85 + 0.06 * rand())
      m.play(out, t, m.thud, 0.53, 0.73)
      this.strike(out, t + 0.008, skin, 84, 0.24, 1.42)
      return
    }
    if (this.glacier && type === 'unlock') {
      if (!this.ready('ice', t, 0.09)) return
      m.play(out, t, m.crunch, 0.58, 0.87)
      m.play(out, t + 0.046, m.chips, 0.41, 0.76)
      this.air(out, t, 2100, 320, 0.14, 0.44)
      return
    }
    if (type === 'unlock' || type === 'pair') {
      for (let j = 0; j < 5; j++) {
        m.play(
          out,
          t + j * 0.026 + 0.004 * rand(),
          j % 2 ? m.clacks : m.chips,
          0.32 * 0.82 ** j,
          0.82 + 0.21 * rand(),
        )
      }
      this.strike(out, t, skin, type === 'unlock' ? 192 : 220, 0.23, 1.53)
      if (type === 'pair') this.strike(out, t + 0.092, skin, 330, 0.18, 2.1)
      return
    }
    if (type === 'trick') {
      for (let j = 0; j <= Math.max(1, Math.min(3, p.gaps)); j++) {
        const when = t + j * 0.09
        m.play(out, when, m.thud, 0.6, 0.76 - j * 0.084)
        m.play(out, when + 0.004, m.chips, 0.32, 0.64 + j * 0.09)
        this.strike(out, when, skin, 110 * 1.5 ** j, 0.17, 1.62)
      }
      this.air(out, t, 520, 72, 0.44, 0.73)
      return
    }
    if (type === 'spawn' || type === 'destroy') {
      const broken = type === 'destroy'
      m.play(out, t, m.thud, 0.85, 0.57)
      this.air(out, t, broken ? 1170 : 94, broken ? 74 : 625, 0.69, 1.23)
      this.strike(out, t + 0.04, skin, broken ? 64 : 84, 0.28, 2.25)
      for (let j = 0; j < 6; j++)
        m.play(out, t + 0.048 * j, broken ? m.chips : m.clacks, 0.29, 0.63 + 0.14 * rand())
      return
    }
    if (type === 'open') {
      m.play(out, t, m.thud, 0.68, 0.65)
      this.air(out, t, 99, 690, 0.66, 1.46)
      this.strike(out, t + 0.035, skin, 74, 0.23, 1.9)
      return
    }
    if (type === 'feed') {
      const speed = Math.min(1, p.speed / 22)
      m.play(out, t, m.clacks, p.index % 4 === 0 ? 0.12 : 0.067, 0.9 + speed * 0.086)
      return
    }
    if (type === 'land') {
      m.play(out, t, m.rail, 0.21 * p.strength, 0.74)
      return
    }
    if (type === 'brake') {
      m.play(out, t, m.thud, 0.36, 0.59)
      m.play(out, t, m.clacks, 0.36, 0.84)
      return
    }
    if (type === 'seat') {
      const f = 0.93 / (1 + 0.058 * Math.min(7, p.mass))
      m.play(out, t, m.clacks, 0.46 * p.strength, 0.9 + 0.065 * p.strength)
      m.play(out, t + 0.001, m.rail, 0.14 * p.strength, f * 1.8)
      m.play(out, t + 0.002, m.thud, 0.21 * p.strength, f)
      return
    }
    if (type === 'shatter') {
      const force = Math.sqrt(p.strength ?? 1)
      const depth = Math.min(3, (p.depth ?? 1) - 1)
      const pitch = p.blast ? 0.78 : 1 - 0.055 * depth
      m.play(out, t, m.bursts, (0.42 + 0.2 * force) * (1 + 0.07 * depth), pitch)
      m.play(this.position(pan, this.master), t + 0.125, m.crunch, 0.36 * force, 1.09 * pitch)
      if (p.core) this.air(out, t + 0.02, 210, 1010, 0.29, 0.36)
      return
    }
    if (type === 'debris') {
      const { strength, surface, mass } = p
      const pitch = Math.min(1.1, Math.max(0.74, 0.89 * mass ** -0.12))
      if (surface === 'crush') {
        m.play(out, t, m.crunch, 0.38 + 0.26 * strength, pitch * (0.91 + 0.12 * strength))
        m.play(out, t, m.thud, 0.15 * strength, 0.83)
      } else if (surface === 'floor') m.play(out, t, m.floor, 0.18 * strength, 0.95 * pitch)
      else if (surface === 'rail') m.play(out, t, m.rail, 0.15 * strength, pitch)
      else if (surface === 'marble') m.play(out, t, m.clacks, 0.29 * strength, pitch)
      else m.play(out, t, m.shard, 0.19 * strength, pitch)
      return
    }
    if (type === 'shoot') {
      m.play(out, t, m.thud, 0.32, 0.91)
      m.play(out, t, m.clacks, 0.28, 0.66)
      this.air(out, t, 980, 146, 0.25, 0.2)
      if (p.fire) {
        this.air(out, t, 450, 87, 0.83, 0.84)
        this.air(out, t + 0.025, 1650, 154, 0.61, 0.57)
        m.play(out, t, m.thud, 0.54, 0.65)
      }
    } else if (type === 'swap') {
      m.play(out, t, m.clacks, 0.19, 0.76)
      this.air(out, t, 520, 1220, 0.17, 0.158)
      m.play(out, t + 0.129, m.clacks, 0.35, 0.86)
      m.play(out, t + 0.135, m.thud, 0.19, 1.15)
    }
    if (p.blast || p.type === 'flame') {
      this.air(out, t, 182, 80, 0.95, 1.25)
      this.air(out, t + 0.04, 1400, 170, 0.62, 0.69)
      m.play(out, t, m.thud, 0.63, 0.56)
      for (let i = 0; i < 11; i++)
        this.air(out, t + Math.random() * 0.42, 1750 + Math.random() * 2000, 270, 0.12, 0.079)
    }
    if (type === 'won' || type === 'bonus') {
      const big = type !== 'bonus'
      this.air(out, t, 280, 3800, big ? 0.57 : 0.17, big ? 1.26 : 0.34)
      if (big) m.play(out, t + 0.056, m.thud, 0.46, 0.52)
      m.play(out, t, m.thud, big ? 0.51 : 0.27, big ? 0.72 : 1.23)
      m.play(out, t + 0.025, m.clacks, 0.19, 0.68)
      if (p.type === 'ice') {
        this.air(out, t, 3200, 480, 0.32, 1.36)
        for (let i = 0; i < 4; i++) m.play(out, t + 0.052 * i, m.chips, 0.13, 0.67 + i * 0.09)
      }
      if (big) this.strike(out, t + 0.13, skin, 112, 0.22, 2.3)
    } else if (type === 'lost') {
      this.strike(out, t, skin, 98, 0.33, 2)
      this.note(out, t, 225, 46, 0.18, 1.6, 0.047, 'triangle')
      this.air(out, t, 900, 60, 0.31, 1.2)
    }
  }
}
