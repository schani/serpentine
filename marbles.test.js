import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Marbles, levelFinish } from './marbles.js'
import { levels } from './campaign.js'

test('the coil has depth and stays inside the crystal under lens magnification', () => {
  const { coil } = new Marbles(null)
  coil.computeBoundingBox()
  const { min, max } = coil.boundingBox
  assert.ok(min.z < -0.3 && max.z > 0.3)
  const pos = coil.getAttribute('position'),
    vertex = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    // At an arbitrary angle the largest apparent radius for the lens
    // z scale is r / sqrt((1-k)^2 - (k*r)^2).
    const r = vertex.fromBufferAttribute(pos, i).length()
    assert.ok(r / Math.sqrt(0.799 ** 2 - (0.201 * r) ** 2) < 1)
  }
})

test('changing material and reusing a fireball keeps the rotation and correct interior', () => {
  const marbles = new Marbles(null),
    body = marbles.create()
  body.rotation.set(0.3, -0.8, 0.11)
  const q = body.quaternion.clone()
  for (const style of [0, 1, 2, 0]) {
    marbles.style = style
    marbles.apply(body, 2)
    assert.equal(body.material, marbles.sets[2][style])
    for (const child of body.children) {
      assert.equal(child.visible, style === 0)
      assert.ok(child.getWorldQuaternion(q.clone()).angleTo(q) < 1e-6)
    }
    marbles.apply(body, 'fire', null)
    assert.ok(body.children.every((child) => !child.visible))
    assert.ok(body.quaternion.equals(q))
  }
})

test('the temple finale favors serpents', () => {
  const finale = levels.find((l) => l.name === 'Solar Eclipse')
  const styles = Array.from({ length: 50 }, (_, j) => levelFinish(finale, j))
  assert.ok(styles.filter((f) => f === 0).length > 25)
})

test('Glacier pairs six colors with six sculptures that stay inside the rolling glass lens', () => {
  const marbles = new Marbles(null)
  marbles.setBiome(true)
  const body = marbles.create()
  const [inclusion, glass] = body.children
  const q = body.quaternion.clone()
  const shapes = new Set()
  for (let color = 0; color < 6; color++) {
    const style = marbles.finish(levels.at(-1), color * 33, color)
    assert.equal(style, color)
    assert.equal(marbles.finish(levels.at(-1), 0, color), style)
    marbles.apply(body, color, null, style)
    assert.ok(glass.visible && inclusion.visible && body.quaternion.equals(q))
    const g = inclusion.geometry
    shapes.add(g)
    const p = g.getAttribute('position')
    const point = new Vector3()
    g.computeBoundingBox()
    assert.ok(g.boundingBox.getSize(point).z > 0.27)
    assert.equal(g.getAttribute('detail').count, p.count)
    for (let i = 0; i < p.count; i++) {
      const r = point.fromBufferAttribute(p, i).length()
      assert.ok(r / Math.sqrt(0.799 ** 2 - (0.201 * r) ** 2) < 1)
    }
    marbles.apply(body, 'fire', null)
    assert.ok(!inclusion.visible && !glass.visible)
  }
  assert.equal(shapes.size, 6)
  marbles.mixed = false
  marbles.style = 4
  assert.equal(marbles.finish(levels.at(-1), 100, 2), 4)
  marbles.setBiome(false)
  marbles.apply(body, 1, null, 0)
  assert.equal(inclusion.geometry, marbles.coil)
})
