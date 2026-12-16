import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MarbleSound, splitImpacts } from './resonance.js'
import { Sound } from './audio.js'

test('one continuous rolling source follows speed and goes silent at rest', () => {
  const starts = []
  const param = () => ({
    setTargetAtTime(value) {
      this.value = value
    },
  })
  const node = () => ({
    gain: param(),
    pan: param(),
    playbackRate: param(),
    connect(other) {
      return other
    },
    start() {
      starts.push(this)
    },
  })
  const ctx = {
    sampleRate: 48000,
    currentTime: 0,
    createGain: node,
    createStereoPanner: node,
    createBufferSource: node,
    createBuffer: () => ({ copyToChannel() {} }),
  }
  const sound = new MarbleSound(ctx, node())
  const game = {
    width: 1440,
    size: 50,
    rail: { at: (d) => ({ x: d }) },
    balls: Array.from({ length: 25 }, (_, i) => ({ d: 50 * i })),
  }
  function move(step, active = true) {
    ctx.currentTime += 1 / 60
    for (const b of game.balls) b.d += step
    sound.update(game, active, 1 / 60)
    return sound.level.gain.value
  }
  assert.equal(move(0), 0)
  const slow = move(0.5)
  assert.ok(slow > 0 && move(16) > slow)
  for (let i = 0; i < 120; i++) move(2)
  assert.equal(move(0), 0)
  assert.equal(move(3, false), 0)
  assert.deepEqual(starts, [sound.roll])
})

test('the impact bank has clean boundaries, short glass strikes and longer crunches', () => {
  const wav = readFileSync(new URL('./impacts.wav', import.meta.url))
  assert.equal(wav.toString('ascii', 36, 40), 'data')
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt16LE(34), 16)
  const rate = wav.readUInt32LE(24)
  const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2)
  assert.equal(rate, 48000)
  const samples = splitImpacts(pcm, rate)
  const all = Object.values(samples).flat()
  assert.equal(
    all.reduce((total, clip) => total + clip.length, 0),
    pcm.length,
  )
  for (const clip of all) {
    assert.equal(clip[0], 0)
    assert.equal(clip.at(-1), 0)
    assert.ok(clip.some((x) => Math.abs(x) > 8192))
  }
  function brightness(data) {
    let energy = 0,
      change = 0
    for (let i = 1; i < data.length; i++) {
      energy += data[i] ** 2
      change += (data[i] - data[i - 1]) ** 2
    }
    return change / energy
  }
  const floor = Math.max(...samples.floor.map(brightness))
  for (const hit of [...samples.clacks, ...samples.bursts, ...samples.shard]) {
    assert.ok(brightness(hit) > floor)
    assert.ok(hit.subarray(0, rate * 0.005).some((x) => Math.abs(x) > 2500))
  }
  function tailEnergy(clip) {
    const energy = (data) => data.reduce((s, x) => s + x * x, 0)
    return energy(clip.subarray(rate * 0.05)) / energy(clip)
  }
  assert.ok(samples.clacks.every((c) => tailEnergy(c) < 0.05))
  assert.ok(samples.bursts.every((c) => tailEnergy(c) > 0.5))
  assert.ok(samples.crunch.every((c) => tailEnergy(c) > 0.15))
})

test('a loaded train transfers a quieter second contact after the initial strike', () => {
  const sound = new Sound()
  sound.ctx = { currentTime: 0 }
  sound.position = () => null
  const hits = []
  sound.marble = {
    clacks: 'glass',
    play(_, time, bank, level) {
      if (bank === 'glass') hits.push({ time, level })
    },
  }
  sound.play('hit', { strength: 0.4, mass: 1 })
  assert.equal(hits.length, 1)
  sound.play('hit', { strength: 1, mass: 6 })
  assert.equal(hits.length, 3)
  assert.ok(hits[2].level < hits[1].level / 3)
  assert.ok(hits[2].time > hits[1].time && hits[2].time - hits[1].time < 0.035)
})

test('dry collisions bypass the room, while a group of breaking shells produces one spatial burst', () => {
  const sound = new Sound()
  sound.ctx = { currentTime: 0 }
  sound.master = 'dry'
  sound.fx = 'room'
  sound.position = (_, bus) => bus
  const events = []
  sound.marble = {
    clacks: 'click',
    bursts: 'burst',
    crunch: 'crunch',
    play(bus, time, sample, level, pitch) {
      if (sample) events.push({ bus, time, sample, level, pitch })
    },
  }
  sound.play('hit', { strength: 0.8, mass: 1 })
  for (const delay of [0, 0.023, 0.023, 0.046]) {
    sound.ctx.currentTime = 0.25 + delay
    sound.play('shatter', { delay, depth: 1 })
  }
  sound.ctx.currentTime = 0.55
  sound.play('shatter', { depth: 2 })
  assert.deepEqual(
    events.map(({ bus, sample }) => [bus, sample]),
    [
      ['dry', 'click'],
      ['room', 'burst'],
      ['dry', 'crunch'],
      ['room', 'burst'],
      ['dry', 'crunch'],
    ],
  )
  assert.ok(events[2].time > events[1].time && events[2].time < events[1].time + 0.2)
  assert.ok(events[3].pitch < events[1].pitch && events[3].level > events[1].level)
})

test('wheel pressure produces a clear crunch above the accompanying thud', () => {
  const sound = new Sound()
  sound.ctx = { currentTime: 0 }
  sound.position = () => null
  const heard = []
  sound.marble = {
    crunch: 'crunch',
    thud: 'thud',
    play(_, time, bank, level, pitch) {
      heard.push({ bank, time, level, pitch })
    },
  }
  sound.debris([{ surface: 'crush', mass: 1.2, strength: 0.6 }])
  assert.deepEqual(
    heard.map((hit) => hit.bank),
    ['crunch', 'thud'],
  )
  assert.equal(heard[0].time, heard[1].time)
  assert.ok(heard[0].level > 3 * heard[1].level && heard[0].pitch > 0)
})

test('music keeps its level through danger, victory and the next round', () => {
  const sound = new Sound()
  const param = { setTargetAtTime() {}, cancelScheduledValues() {} }
  const gain = { gain: param }
  sound.ctx = { currentTime: 0 }
  sound.music = { gain: param }
  sound.master = gain
  sound.pan = { pan: param }
  sound.slide = { gain, filter: { frequency: param } }
  sound.burn = { gain }
  sound.marble = { update() {} }
  const game = { width: 1440, x: 720, level: 2, state: 'playing' }
  function volume(changes, paused = false) {
    sound.ctx.currentTime += 2
    sound.update(Object.assign(game, changes), paused)
    return sound.music.target
  }
  const active = volume({})
  assert.ok(active > 0)
  assert.equal(volume({ danger: true }), active)
  assert.equal(volume({ state: 'won' }, true), active)
  assert.equal(volume({ state: 'arriving', level: 3, danger: false }), active)
  assert.equal(volume({}, true), 0)
  assert.equal(volume({}), active)
})

test('biome changes replace music at the fade boundary, ignoring late decodes', async (t) => {
  const s = new Sound()
  const played = [],
    pending = []
  t.mock.method(globalThis, 'fetch', async (url) => ({
    arrayBuffer: async () => url.pathname.split('/').pop(),
  }))
  s.ctx = {
    currentTime: 2,
    decodeAudioData: (name) => new Promise((resolve) => pending.push(() => resolve(name))),
    createBufferSource() {
      return {
        connect() {},
        start(at) {
          played.push(this)
          this.at = at
        },
        stop(at) {
          this.end = at
        },
      }
    },
  }
  s.music = { gain: { cancelScheduledValues() {}, setTargetAtTime() {} } }
  const flush = () => new Promise((resolve) => setImmediate(resolve))
  const initial = s.loadMusic()
  await flush()
  pending[0]()
  await initial
  s.setBiome(true)
  s.setBiome(false)
  s.setBiome(true)
  s.setBiome(true)
  await flush()
  assert.equal(pending.length, 4)
  pending[3]()
  pending[2]()
  pending[1]()
  await flush()
  assert.deepEqual(
    played.map((p) => p.buffer),
    ['temple.mp3', 'cathedral.mp3'],
  )
  assert.equal(played[0].end, played[1].at)
  assert.equal(played[1].loop, true)
})

test('a pile of debris produces one strong impact at a time and always gives way to a crush', () => {
  const sound = new Sound()
  sound.ctx = { currentTime: 0 }
  const heard = []
  sound.play = (_, p) => heard.push(p.surface)
  const floor = { surface: 'floor', strength: 0.65 }
  const chip = { surface: 'shard', strength: 0.45 }
  sound.debris([{ ...chip, strength: 0.1 }])
  sound.debris([chip, floor])
  sound.ctx.currentTime = 0.02
  sound.debris([chip])
  const crush = { surface: 'crush', strength: 0.47 }
  sound.debris([floor, crush])
  sound.ctx.currentTime = 0.09
  sound.debris([floor, chip])
  sound.ctx.currentTime = 0.15
  sound.debris([crush])
  sound.ctx.currentTime = 0.24
  sound.debris([crush])
  assert.deepEqual(heard, ['floor', 'crush', 'shard', 'crush'])
})
