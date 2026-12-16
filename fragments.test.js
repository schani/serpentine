import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Fragments, physicsReady } from './fragments.js'
import { DebrisWorld } from './debris.js'
import { Marbles } from './marbles.js'
import { cutMarble } from './fracture.js'
import { track } from './materials.js'

await physicsReady
const size = 50
const floor = new T.Mesh(new T.PlaneGeometry(1500, 1500, 50, 50))
const marbles = new Marbles(null)
const parts = cutMarble(marbles.orb, marbles.coil)
const vec = (x, y, z) => new T.Vector3(x, y, z)

function volume(geometry) {
  const pos = geometry.attributes.position
  const index = geometry.index
  const point = (i) => vec().fromBufferAttribute(pos, index ? index.getX(i) : i)
  let sum = 0
  for (let i = 0; i < (index?.count ?? pos.count); i += 3)
    sum += point(i).dot(point(i + 1).cross(point(i + 2))) / 6
  return sum
}

test('five marble breaks eject fourteen full-size shards, including during blasts', (t) => {
  const f = new Fragments(new T.Scene(), size, floor, [], marbles, null)
  t.after(() => f.dispose())
  for (let i = 0; i < 10; i++) {
    f.burst(i * 80, 0, 25, 0x11ee55, { blast: i % 2 === 0 })
    assert.equal(f.physics.chunks.size, Math.round((i + 1) * 2.8))
  }
  f.update(0.0001)
  for (const part of f.parts) {
    assert.equal(part.mesh.count, 7)
    for (const piece of part.pool) {
      assert.equal(piece.r, 25)
      assert.ok(Math.abs(piece.body.mass() - part.volume * 0.5 ** 3 * 14) < 1e-5)
    }
  }
})

test('the original sphere and inner serpent partition into closed solids in the rolling frame', (t) => {
  const f = new Fragments(new T.Scene(), size, floor, [], marbles, null)
  t.after(() => f.dispose())
  const q = new T.Quaternion().setFromEuler(new T.Euler(1.8, 0.63, -1.26))
  const origin = vec(100, 200, 60)
  f.burst(100, 200, size / 2, 0x11ee55, { z: 60 }, q, 0)
  f.burst(100, 200, size / 2, 0x11ee55, { z: 60 }, q, 0)
  f.update(0.0001)
  assert.equal(f.physics.chunks.size, 6)
  const center = vec()
  let total = 0,
    detail = 0
  const expected = new T.Matrix4().compose(origin, q, vec(25, 25, 25))
  for (const part of f.parts) {
    assert.ok(part.mesh.count > 0)
    const matrix = new T.Matrix4()
    part.mesh.getMatrixAt(0, matrix)
    assert.ok(matrix.elements.every((n, i) => Math.abs(n - expected.elements[i]) < 1e-4))
    assert.ok(part.volume > 0.01)
    assert.ok(Math.abs(volume(part.geometry) - part.volume) < 1e-6)
    total += part.volume
    center.addScaledVector(part.center, part.volume)
    if (part.carving) {
      assert.equal(part.carving.count, part.mesh.count)
      detail += volume(part.carving.geometry)
    }
  }
  assert.ok(Math.abs(total - volume(marbles.orb)) < 1e-6)
  assert.ok(Math.abs(detail - volume(marbles.coil)) < 1e-6)
  assert.ok(center.length() < 1e-6)
})

test('Glacier breaks each rolling inclusion along the same planes as its shell', (t) => {
  const gems = new Marbles(null)
  gems.setBiome(true)
  const f = new Fragments(new T.Scene(), size, floor, [], gems, null)
  t.after(() => f.dispose())
  for (let i = 0; i < 6; i++)
    for (const y of [100, 200]) f.burst(150 * i, y, size / 2, 0x3399ff, { z: 100 }, new T.Quaternion(), i)
  f.update(0.0001)
  assert.equal(f.physics.chunks.size, 34)
  for (const [i, sculpture] of gems.crystals.entries()) {
    let pieces = 0
    for (const part of f.parts) {
      assert.equal(part.glass.count, part.mesh.count)
      const cut = part.carvings[i]
      if (!cut) continue
      assert.ok(cut.count > 0)
      assert.equal(cut.count, part.pool.filter((piece) => piece.style === i).length)
      assert.equal(cut.geometry.attributes.finish.getX(0), i)
      pieces += volume(cut.geometry)
    }
    assert.ok(Math.abs(volume(sculpture) - pieces) < 1e-6)
  }
})

function lab(t, rails = []) {
  const world = new DebrisWorld(size, floor, rails)
  t.after(() => world.dispose())
  const spawn = (pos, v) => world.spawn(parts[2], 0.5, pos, new T.Quaternion(), v, vec())
  return { world, spawn }
}

test('an edge impact turns downward motion into a bounce and tumble, then settles', (t) => {
  const { world, spawn } = lab(t)
  const body = spawn(vec(0, 0, 2), vec(1, 0, -4))
  let bounced = false,
    hit = false,
    spun = false
  for (let i = 0; i < 720; i++) {
    for (const contact of world.advance(1 / 120)) {
      assert.equal(contact.surface, 'floor')
      assert.ok(contact.mass > 0 && contact.strength > 0 && contact.strength <= 1)
      hit = true
    }
    assert.ok(body.translation().z > 0)
    if (body.linvel().z > 0.35) bounced = true
    if (vec().copy(body.angvel()).length() > 3) spun = true
  }
  assert.ok(hit && bounced && spun)
  assert.ok(vec().copy(body.linvel()).length() < 0.1)
  assert.ok(body.translation().z < 0.45)
})

test('an elevated ice slab catches a fragment above the glacier floor', (t) => {
  const shelf = new T.Mesh(floor.geometry)
  shelf.position.set(0, 0, -2 * size)
  const block = new T.Mesh(new T.BoxGeometry(3 * size, 3 * size, size))
  block.position.set(4 * size, 0, 2.5 * size)
  shelf.add(block)
  const world = new DebrisWorld(size, shelf)
  t.after(() => world.dispose())
  const body = world.spawn(parts[2], 0.5, vec(4, 0, 2), new T.Quaternion(), vec(0, 0, -4), vec())
  for (let i = 0; i < 60; i++) {
    const contacts = world.advance(1 / 120)
    assert.ok(body.translation().z > 1)
    if (contacts.some((c) => c.surface === 'floor')) return
  }
  assert.fail('fragment missed the slab')
})

test('two airborne fragments exchange momentum before either can reach the floor', (t) => {
  const { world, spawn } = lab(t)
  const a = spawn(vec(-0.75, 0, 3), vec(6, 0, 0))
  const b = spawn(vec(0.75, 0, 3), vec(-6, 0, 0))
  const impacts = world.advance(20 / 120)
  assert.ok(impacts.some((p) => p.surface === 'shard'))
  assert.ok(a.linvel().x < 0 && b.linvel().x > 0)
  assert.ok(Math.abs(a.linvel().x + b.linvel().x) < 1e-4)
})

test('a rolling marble deflects solid debris', (t) => {
  const { world, spawn } = lab(t)
  const body = spawn(vec(-1.3, 0, 3), vec(6, 0, 0))
  const impacts = []
  for (let i = 0; i < 18; i++) {
    world.marble(1, vec(-i * 1.2, 0, 150), 25)
    impacts.push(...world.advance(1 / 120))
  }
  assert.ok(impacts.some((p) => p.surface === 'marble'))
  assert.ok(body.linvel().x < 0)
})

const rail = track({ length: 500, at: (d) => ({ x: d - 250, y: 850, angle: 0 }) }, size)

test('a chip launched across the rail contacts the lip before reaching the outside', (t) => {
  const { world, spawn } = lab(t, [rail])
  const body = spawn(vec(0, 0, 0.396), vec(0, 4, 0))
  let struck = false
  for (let i = 0; i < 18; i++) if (world.advance(1 / 120).some((p) => p.surface === 'rail')) struck = true
  assert.ok(struck)
  assert.ok(body.translation().y < 0.32)
})

test('secondary cuts preserve the volume, mass center and carved interior of each fragment', () => {
  for (const part of parts) {
    const center = vec()
    let stone = 0,
      dragon = 0
    for (const chip of part.chips) {
      assert.ok(chip.volume > 0 && chip.volume < part.volume)
      center.addScaledVector(chip.center, chip.volume)
      stone += volume(chip.geometry)
      if (chip.carving) dragon += volume(chip.carving)
    }
    assert.ok(Math.abs(stone - part.volume) < 1e-6)
    assert.ok(center.divideScalar(stone).distanceTo(part.center) < 1e-6)
    assert.ok(Math.abs(dragon - (part.carving ? volume(part.carving) : 0)) < 1e-6)
  }
})

test('rolling over a fragment on the rail splits it into two moving chips with the same finish', (t) => {
  for (const speed of [0.46, -3, 15]) {
    const f = new Fragments(new T.Scene(), size, floor, [rail], marbles, null)
    t.after(() => f.dispose())
    const part = f.parts[2],
      tint = new T.Color(0x22ccff)
    f.spawn(part, { r: 25, tint, style: 0 }, vec(0, 0, 0.67), new T.Quaternion(), vec(), vec())
    f.update(3)
    const parent = part.pool[0].body
    const mass = parent.mass()
    let impact
    for (let x = -1.65; x < 1 && !impact; x += Math.abs(speed) / 120) {
      f.marble(1, vec(Math.sign(speed) * x * size, 0, 33), 25)
      impact = f.update(1 / 120).find((p) => p.surface === 'crush')
    }
    assert.ok(impact?.strength > 0)
    assert.equal(part.mesh.count, 0)
    assert.ok(!parent.isValid())
    const chips = part.chips.map((c) => c.pool[0])
    assert.equal(chips.length, 2)
    assert.ok(chips.every((c) => c.tint === tint && c.style === 0))
    assert.ok(Math.abs(chips.reduce((m, c) => m + c.body.mass(), 0) - mass) < 1e-5)
    assert.ok(chips.some((c) => c.body.linvel().z > 1))
    assert.ok(new Set(chips.map((c) => c.body.linvel().y)).size > 1)
  }
})

test('a wedged chip transmits pressure through a pile but not across a gap', (t) => {
  const f = new Fragments(new T.Scene(), size, floor, [rail], marbles, null)
  t.after(() => f.dispose())
  const place = (part, x, z) =>
    f.spawn(part, { r: 25, tint: new T.Color(), style: 1 }, vec(x, 0, z), new T.Quaternion(), vec(), vec())
  place(f.parts[2].chips[0], -0.77, 0.4)
  place(f.parts[3], 0, 0.55)
  place(f.parts[0], 3, 0.55)
  f.update(3.4)
  for (let x = -2.3; x < -1.2; x += 1 / 120) {
    f.marble(1, vec(x * size, 0, 33), 25)
    if (f.update(1 / 120).some((p) => p.surface === 'crush')) break
  }
  assert.equal(f.parts[3].pool[0], null)
  assert.ok(f.parts[0].pool[0].body.isValid())
})

test('a marble striking an airborne fragment above the groove cannot crush it', (t) => {
  const { world } = lab(t, [rail])
  const body = world.spawn(parts[2], 0.5, vec(-1.3, 0, 2.8), new T.Quaternion(), vec(6, 0, 0), vec(), () =>
    assert.fail('no rail contact'),
  )
  for (let i = 0; i < 18; i++) {
    world.marble(1, vec(-i * 1.2, 0, 150), 25)
    world.advance(1 / 120)
  }
  assert.ok(body.linvel().x < 0)
})

test('the pressure front reaches sleeping stones in order, spins them and falls off with distance', (t) => {
  const { world, spawn } = lab(t)
  const [near, far, outside] = [1.3, -3.2, 7].map((x) => spawn(vec(x, 0, 0.5), vec()))
  world.advance(4)
  assert.ok(near.isSleeping() && far.isSleeping() && outside.isSleeping())
  world.shockwave(vec(0, 0, 0.66), 1)
  world.advance(2 / 120)
  assert.ok(near.isSleeping())
  world.advance(6 / 120)
  const kick = near.linvel().x
  assert.ok(kick > 0 && vec().copy(near.angvel()).length() > 0.1)
  assert.ok(far.isSleeping())
  world.advance(8 / 120)
  assert.ok(far.linvel().x < 0 && Math.abs(far.linvel().x) < kick)
  world.advance(0.25)
  assert.ok(outside.isSleeping())
  assert.equal(world.waves.length, 0)
})

test('recycling a body in front of a wave cannot transfer its impulse to new debris', (t) => {
  const { world, spawn } = lab(t)
  const old = spawn(vec(2, 0, 0.5), vec())
  world.advance(3)
  world.shockwave(vec(0, 0, 0.66), 1)
  world.remove(old)
  const fresh = spawn(vec(2, 0, 2), vec())
  world.advance(0.2)
  assert.equal(fresh.linvel().x, 0)
})

test('settled debris is capped at eleven pieces across shards and chips', (t) => {
  const f = new Fragments(new T.Scene(), size, floor, [], marbles, null)
  t.after(() => f.dispose())
  for (const [j, part] of f.batches.entries()) {
    for (let i = 0; i < 3; i++)
      f.spawn(
        part,
        { r: 25, tint: new T.Color(), style: 1 },
        vec(2 * j - 11, 2 * i, 0.7),
        new T.Quaternion(),
        vec(),
        vec(),
      )
  }
  f.update(5)
  assert.equal(f.physics.chunks.size, 11)
  assert.ok(f.batches.every((part) => part.mesh.count === part.retained))
})

test('the oldest bodies are released when reusing the render pool', (t) => {
  const f = new Fragments(new T.Scene(), size, floor, [], marbles, null)
  t.after(() => f.dispose())
  const slots = f.parts[0].mesh.instanceMatrix.count
  for (let i = 0; i < slots * 2; i++) f.burst(i * size, 0, size / 2, 0xff0033)
  assert.equal(f.physics.world.bodies.len(), f.parts.length * slots)
  assert.ok(f.parts.every((part) => part.pool.length === slots))
})
