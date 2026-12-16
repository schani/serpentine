// Each mode is a damped oscillator driven by a common contact force.
// T60 is the time for a free oscillation to decay by 60 dB.
function resonate(force, rate, modes) {
  const response = new Float32Array(force.length)
  for (const [hz, weight, t60] of modes) {
    const decay = Math.exp(-6.908 / (rate * t60))
    const phase = (2 * Math.PI * hz) / rate
    const gain = weight * Math.sin(phase),
      a = 2 * decay * Math.cos(phase),
      b = decay * decay
    let prev = 0,
      older = 0
    for (let i = 0; i < response.length; i++) {
      const value = gain * force[i] + a * prev - b * older
      response[i] += value
      older = prev
      prev = value
    }
  }
  return response
}
const stone = [
  [108, 0.84, 0.137],
  [181, 0.91, 0.109],
  [284, 0.75, 0.083],
  [392, 0.49, 0.062],
  [698, 0.32, 0.042],
  [1080, 0.21, 0.028],
  [1630, 0.1, 0.017],
]
const noise = () => Math.random() * 2 - 1

// impacts.wav mixes ElevenLabs foley with CC0 field recordings from Freesound.
// Anthousai: 448318, 448321, 448324. bsumusictech: 62331.
// Each group contains equal-length cuts padded to the duration in milliseconds.
export function splitImpacts(pcm, rate) {
  let ms = 0
  function cuts(count, length) {
    return Array.from({ length: count }, () => {
      const start = Math.round((ms * rate) / 1000)
      ms += length
      return pcm.subarray(start, Math.round((ms * rate) / 1000))
    })
  }
  return {
    clacks: cuts(6, 60),
    bursts: cuts(4, 580),
    crunch: cuts(4, 360),
    chips: cuts(3, 280),
    shard: cuts(4, 80),
    floor: cuts(3, 80),
  }
}

function sample(rate, length, modes, excite) {
  const force = new Float32Array(Math.floor(length * rate))
  excite(force, rate)
  const response = resonate(force, rate, modes)
  let peak = 0.0001
  for (const v of response) peak = Math.max(peak, Math.abs(v))
  for (let i = 0; i < response.length; i++) response[i] /= peak
  return response
}
function contact(force, rate, at, width, amplitude) {
  const start = Math.floor(rate * at),
    duration = Math.max(3, width * rate)
  for (let i = 0; i < duration; i++) {
    force[start + i] += (amplitude * Math.sin((Math.PI * i) / duration) ** 1.5) / duration
  }
}
export function synthesize(rate) {
  // An irregular sequence of asperities excites the trough as a ball rolls.
  const roll = sample(rate, 2.83, stone, (force, hz) => {
    for (let t = 0; t < 2.8; t += 0.00032 + Math.random() * 0.0032) {
      const load = 0.7 + 0.21 * Math.sin(29 * t) + 0.14 * Math.sin(81 * t) + noise() * 0.15
      contact(
        force,
        hz,
        t,
        0.00052 + Math.random() * 0.0007,
        noise() * load * (Math.random() < 0.07 ? 2.2 : 1),
      )
    }
  })
  // Crossfade the settling tail into the beginning for gapless looping.
  const n = Math.floor(0.09 * rate)
  for (let i = 0; i < n; i++) roll[i] = (roll[i] * i) / n + roll[roll.length - n + i] * (1 - i / n)
  const thud = sample(
    rate,
    0.31,
    [[65, 1.25, 0.49], [97, 0.65, 0.31], [137, 1.02, 0.24], [223, 0.7, 0.19], ...stone],
    (force, hz) => {
      contact(force, hz, 0, 0.0027, 1)
      for (let i = 0; i < 90; i++) contact(force, hz, Math.random() ** 3 * 0.042, 0.00064, noise() * 0.11)
    },
  )
  const rail = sample(
    rate,
    0.11,
    [...stone, [460, 0.54, 0.042], [938, 0.64, 0.028], [1680, 0.46, 0.018]],
    (force, hz) => {
      contact(force, hz, 0, 0.00024, 1)
      contact(force, hz, 0.0036, 0.00041, 0.38)
    },
  )
  return { roll: roll.subarray(0, roll.length - n), rail, thud }
}

// Spread the middle of the board while keeping a little sound in the far ear.
export function stereoPan(x, width) {
  const offset = Math.max(-0.5, Math.min(0.5, x / width - 0.5))
  return 0.96 * Math.sin(Math.PI * offset)
}

export class MarbleSound {
  constructor(ctx, out) {
    this.ctx = ctx
    this.previous = new WeakMap()
    const samples = synthesize(ctx.sampleRate)
    this.lastCut = new WeakMap()
    this.rail = this.buffer(samples.rail)
    this.thud = this.buffer(samples.thud)
    this.swell = this.buffer(samples.thud.slice().reverse())
    this.roll = ctx.createBufferSource()
    this.roll.buffer = this.buffer(samples.roll)
    this.roll.loop = true
    this.level = ctx.createGain()
    this.level.gain.value = 0
    this.pan = ctx.createStereoPanner()
    this.roll.connect(this.level).connect(this.pan).connect(out)
    this.roll.start()
  }
  buffer(data) {
    const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate)
    b.copyToChannel(data, 0)
    return b
  }
  async load() {
    const response = await fetch(new URL('./impacts.wav', import.meta.url))
    const data = await this.ctx.decodeAudioData(await response.arrayBuffer())
    const cuts = splitImpacts(data.getChannelData(0), data.sampleRate)
    for (const [name, clips] of Object.entries(cuts)) this[name] = clips.map((clip) => this.buffer(clip))
  }
  play(out, time, bank = this.rail, level, pitch = 1) {
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain()
    if (Array.isArray(bank)) {
      const last = this.lastCut.get(bank)
      const count = last === undefined ? bank.length : bank.length - 1
      let i = Math.floor(Math.random() * count)
      if (last !== undefined && i >= last) i++
      this.lastCut.set(bank, i)
      source.buffer = bank[i]
    } else source.buffer = bank
    source.playbackRate.value = pitch * (1 + (bank === this.clacks ? 0.014 : 0.044) * noise())
    gain.gain.value = level
    source.connect(gain).connect(out)
    source.start(time)
  }
  update(game, active, dt) {
    const t = this.ctx.currentTime
    let travel = 0,
      center = 0,
      count = 0
    for (const ball of game.balls) {
      const last = this.previous.get(ball)
      this.previous.set(ball, ball.d)
      if (!active || ball.d < 0 || last === undefined || ball.contact || ball.pull) continue
      const d = Math.abs(ball.d - last) / game.size
      if (d > dt * 85) continue
      const p = game.rail.at(ball.d, ball.lane)
      center += d * game.projection.screenX(p.x, p.y, game.size * 0.66)
      travel += d
      count++
    }
    // One continuous contact patch follows the moving mass across both rails.
    const speed = count ? travel / (dt * count) : 0
    const rate = Math.min(1, Math.sqrt(speed / 28))
    const level = Math.min(1, 0.4 + count * 0.085) * rate * 0.21
    this.level.gain.setTargetAtTime(level, t, active ? 0.065 : 0.025)
    this.roll.playbackRate.setTargetAtTime(0.57 + rate * 0.89, t, 0.08)
    if (travel) this.pan.pan.setTargetAtTime(stereoPan(center / travel, game.width), t, 0.065)
  }
}
