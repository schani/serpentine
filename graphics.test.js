import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { detail, MarbleBatches } from './batches.js'
import { Marbles } from './marbles.js'
import { RenderProfile } from './profile.js'
import { track } from './materials.js'
import { Foliage } from './garden.js'
import { driftClock } from './atmosphere.js'
import { graphics } from './graphics.js'
import { HDRDisplay } from './hdr.js'

test('a pending HDR request cannot activate after switching displays or selecting SDR', async (t) => {
  const high = { matches: true }
  const adapter = Promise.withResolvers()
  const statuses = []
  let requested = false
  const gpu = { requestAdapter: () => adapter.promise }
  const gl = { canvas: new EventTarget(), drawingBufferStorage() {}, getExtension: () => true }
  t.after(() => {
    delete globalThis.matchMedia
    delete navigator.gpu
  })
  globalThis.matchMedia = () => high
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: gpu })
  const display = new HDRDisplay(gl, (status) => statuses.push(status))
  const pending = display.setEnabled(true)
  high.matches = false
  await high.onchange()
  adapter.resolve({
    requestDevice() {
      requested = true
    },
  })
  await pending
  assert.equal(requested, false)
  assert.equal(statuses.at(-1), 'SDR display')
  await display.setEnabled(false)
  high.matches = true
  await high.onchange()
  assert.equal(requested, false)
  assert.equal(statuses.at(-1), 'SDR')
})

test('rail effects change without rebuilding the material', () => {
  const rail = { length: 300, at: (x) => ({ x, y: 100, angle: 0 }) }
  const { uniforms } = track(rail, 50, null).mesh.material
  for (const name of ['contacts', 'caustics', 'layers']) {
    const initial = graphics[name]
    try {
      graphics[name] = !initial
      assert.equal(uniforms[name].value, !initial)
    } finally {
      graphics[name] = initial
    }
    assert.equal(uniforms[name].value, initial)
  }
})

test('foliage integrates the same gusts at different frame rates and settles after the wind stops', () => {
  const leaf = { x: 70, y: 750, c: 0, s: 1, length: 100, width: 16 }
  const slow = new Foliage([leaf])
  const fast = new Foliage([leaf])
  for (let i = 0; i < 18; i++) slow.update(1 / 30)
  for (let i = 0; i < 72; i++) fast.update(1 / 120)
  assert.deepEqual(slow.motion.image.data, fast.motion.image.data)
  const blade = slow.blades[0]
  assert.ok(Math.abs(blade.yaw) > 0.01)
  blade.flex = 0
  slow.update(1 / 60)
  assert.ok(Math.abs(blade.yaw) > 0.01)
  for (let i = 0; i < 180; i++) slow.update(1 / 60)
  assert.ok(Math.hypot(blade.pitch, blade.yaw, blade.pitchSpeed, blade.yawSpeed) < 0.001)
})

test('atmospheric motion tracks the scene clock at reduced speed', () => {
  const clock = { value: 0 }
  const drift = driftClock(clock)
  clock.value = 5
  assert.equal(drift.value, 2)
  assert.equal(clock.value, 5)
})

test('projected size changes sphere detail with hysteresis', () => {
  assert.equal(detail(35), 0)
  assert.equal(detail(50, 0), 0)
  assert.equal(detail(50, 1), 1)
  assert.equal(detail(90, 1), 1)
  assert.equal(detail(90, 2), 2)
  assert.equal(detail(135), 2)
})

test('batch overflow preserves colors and transforms, and unused batches disappear', () => {
  const scene = new T.Scene()
  const marbles = new Marbles(null)
  const batches = new MarbleBatches(scene, marbles)
  const camera = new T.PerspectiveCamera(40, 1, 1, 1200)
  const pool = Array.from({ length: batches.capacity + 1 }, (_, i) => {
    const body = marbles.create()
    const color = i % 5
    marbles.apply(body, color, null, 1)
    body.position.set(i * 2, 0, -100)
    return { body, color, style: 1, shadow: { visible: false } }
  })
  batches.update(pool, pool.length, pool.length - 1, camera, 850)
  const [a, b] = scene.children
  const preview = marbles.sets[0][1].uniforms
  assert.notEqual(a.material.uniforms.pointLights, preview.pointLights)
  assert.equal(a.material.uniforms.environment, preview.environment)
  assert.equal(a.count, batches.capacity)
  assert.equal(b.count, 1)
  const matrix = new T.Matrix4()
  b.getMatrixAt(0, matrix)
  assert.deepEqual(matrix, pool.at(-1).body.matrix)
  const dye = new T.Color()
  b.getColorAt(0, dye)
  assert.ok(Math.abs(dye.g - pool.at(-1).body.material.uniforms.tint.value.g) < 1e-6)
  assert.equal(a.geometry.attributes.nextBall.getW(0), 1)
  assert.equal(a.geometry.attributes.nextBall.getW(a.count - 1), -1)
  assert.equal(b.geometry.attributes.previousBall.getW(0), -1)
  batches.update(pool, 1, 1, camera, 850)
  assert.equal(a.count, 1)
  assert.equal(a.geometry.attributes.nextBall.getW(0), -1)
  assert.equal(b.visible, false)
})

test('the rail records distance on both sides of each marble and clears departed light', () => {
  const rail = { length: 300, at: (x) => ({ x, y: 100, angle: 0 }) }
  const ribbon = track(rail, 50, null)
  const data = ribbon.mesh.material.uniforms.stain.value.image.data
  ribbon.reflect([{ color: 0, d: 150 }])
  assert.ok(data[50 * 4] > 240)
  assert.ok(data[49 * 4 + 3] < 128)
  assert.ok(data[51 * 4 + 3] > 128)
  ribbon.reflect([])
  assert.ok(data.every((n) => n === 0))
})

test('GPU profiling never reads a pending or disjoint timer as a valid duration', () => {
  const ext = { GPU_DISJOINT_EXT: 1, TIME_ELAPSED_EXT: 2 }
  let disjoint = false,
    ready = false,
    reads = 0,
    deleted = 0
  const gl = {
    getExtension: () => ext,
    getParameter: () => disjoint,
    createQuery: () => ({}),
    beginQuery() {},
    endQuery() {},
    deleteQuery() {
      deleted++
    },
    QUERY_RESULT_AVAILABLE: 3,
    QUERY_RESULT: 4,
    getQueryParameter(query, kind) {
      if (kind === 3) return ready
      reads++
      return 2500000
    },
  }
  const info = { reset() {}, render: { calls: 8, triangles: 12000 } }
  const profile = new RenderProfile({ getContext: () => gl, info })
  profile.begin()
  profile.start('board')
  profile.end()
  profile.begin()
  assert.equal(reads, 0)
  ready = true
  profile.begin()
  assert.match(profile.report(), /GPU ms · board 2.50/)
  profile.begin()
  profile.begin()
  profile.start('mirror')
  profile.end()
  disjoint = true
  profile.begin()
  assert.equal(reads, 1)
  assert.equal(deleted, 2)
  assert.match(profile.report(), /CPU submit/)
  const fallback = new RenderProfile({ getContext: () => ({ getExtension: () => null }), info })
  fallback.begin()
  fallback.start('board')
  fallback.end()
  assert.match(fallback.report(), /CPU submit ms · board/)
})
