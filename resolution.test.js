import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameTimes } from './resolution.js'

test('p99 includes uncapped stalls and extends through consecutive cascades', () => {
  const times = new FrameTimes()
  times.match({ depth: 1 })
  assert.equal(times.sample(80), undefined)
  times.match({ blast: true })
  for (let i = 0; i < 98; i++) times.sample(16)
  times.sample(120)
  times.match({ depth: 2 })
  times.sample(200)
  for (let i = 0; i < 89; i++) times.sample(20)
  assert.equal(times.sample(20), 'Cascade ×2 · p99 120.0 ms · 190 frames')
  times.match({ blast: true })
  for (let i = 0; i < 99; i++) times.sample(20)
  assert.equal(times.sample(20), 'Blast · p99 20.0 ms · 100 frames')
})
