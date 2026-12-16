import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { vortex } from './materials.js'

// Local -Y follows the rail out of either mouth. The lip slopes into the trough.
export function gate(m, end, time, rail, size) {
  const group = new T.Group(),
    frame = new T.Group()
  const p = rail.at(end ? rail.length : 0)
  group.position.set(p.x, 850 - p.y, 0)
  group.rotation.z = Math.PI / 2 - p.angle + (end ? Math.PI : 0)
  group.scale.setScalar(size / 52)
  group.add(frame)
  const { gold, bronze, jade, dark } = m
  const batches = new Map()
  function piece(geo, material, x = 0, y = 0, z = 0, a = 0) {
    geo.rotateZ(a).translate(x, y, z)
    if (!batches.has(material)) batches.set(material, [])
    batches.get(material).push(geo.index ? geo.toNonIndexed() : geo)
  }
  function band(r, z, radius, material) {
    const arc = 2 * Math.PI - 2 * Math.asin(31 / r)
    piece(new T.TorusGeometry(r, radius, 12, 84, arc), material, 0, 0, z, -Math.PI / 2 + Math.asin(31 / r))
  }
  const radius = end ? 64 : 60
  const arc = Math.PI * 1.66
  const start = -arc / 2
  for (const [r, h, z, mat] of [
    [radius + 16, 100, -28, dark],
    [radius + 13, 16, 9, bronze],
    [radius + 11, 8, 18, gold],
  ]) {
    const ring = new T.Shape()
    ring.absarc(0, 0, r, Math.PI / 2 + start, Math.PI / 2 - start, false)
    ring.absarc(0, 0, radius - 15, Math.PI / 2 - start, Math.PI / 2 + start, true)
    ring.closePath()
    piece(
      new T.ExtrudeGeometry(ring, {
        depth: h,
        bevelSize: 1,
        bevelThickness: 1,
        bevelSegments: 2,
        curveSegments: 48,
      }),
      mat,
      0,
      0,
      z - h / 2,
    )
  }
  band(radius - 15, 21, 4.3, bronze)
  band(radius - 17, 24, 1.9, gold)
  band(radius + 11, 24, 2.1, gold)
  band(radius + 15, 7, 2.5, gold)
  band(radius + 16, -6, 2, bronze)
  band(radius - 9, 22, 2.2, gold)
  band(radius + 16, -17, 2, gold)
  band(radius + 16, -33, 3, bronze)
  const count = 17
  for (let i = 0; i < count; i++) {
    const a = start + (arc * (i + 0.5)) / count,
      c = Math.cos(a),
      s = -Math.sin(a)
    const block = (r, z, w, h, d, mat, off = 0, turn = 0) => {
      piece(
        new RoundedBoxGeometry(w, h, d, 1, Math.min(1.5, d * 0.4)),
        mat,
        s * r + off * c,
        c * r - off * s,
        z,
        a + turn,
      )
    }
    const r = radius + 1
    // Side plates follow the lower skirt around the back of the portal.
    block(r + 15, -5, 20, 4, 24, bronze)
    block(r + 18, -4, 15, 3, 17, gold)
    block(r + 20, -4, 12, 2, 14, dark)
    block(r + 21, -4, 8, 2, 10, jade)
    if (c > 0) {
      block(r + 15, -31, 20, 6, 21, bronze)
      block(r + 19, -31, 15, 3, 17, dark)
      block(r + 21, -31, 10, 2, 12, gold)
    }
    block(r, 24, 17.4, 19, 7, bronze)
    block(r, 28, 14, 15, 3, i % 3 === 2 ? jade : dark)
    block(r, 30, 11, 11, 2, gold)
    block(r, 31, 7.6, 7.6, 1.2, i % 3 === 2 ? dark : jade)
    block(r + 1, 32, 3.9, 4.3, 1.5, gold)
    if (!end && i % 4 === 0) {
      block(r + 12, 18, 22, 25, 22, bronze)
      block(r + 14, 30, 17, 19, 5, gold)
      block(r + 14, 34, 12, 14, 5, jade)
    }
    if (end && i > 0 && i < count - 1) {
      const len = i % 2 ? 32 : 47
      const shape = new T.Shape()
      shape.moveTo(-8, 0)
      shape.bezierCurveTo(-11, len * 0.45, 6, len * 0.57, 6, len)
      shape.bezierCurveTo(14, len * 0.65, 5, len * 0.47, 10, 0)
      shape.closePath()
      const blade = new T.ExtrudeGeometry(shape, {
        depth: 5,
        bevelSize: 2.2,
        bevelThickness: 2.5,
        bevelSegments: 3,
      })
      blade.rotateX(0.32)
      piece(blade, gold, s * (r + 10), c * (r + 10), 13, a)
      block(r + 13, 23, 12, 10, 8, bronze, 0, Math.PI * 0.25)
      block(r + 13, 28, 6, 6, 4, gold, 0, Math.PI * 0.25)
    }
  }
  for (const [mat, geos] of batches) {
    const geometry = mergeGeometries(geos)
    const pos = geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i),
        z = pos.getZ(i)
      pos.setZ(i, Math.max(-3, z + 15 + 0.47 * y + 0.15 * Math.abs(y)))
    }
    geometry.computeVertexNormals()
    const obj = new T.Mesh(geometry, mat)
    obj.castShadow = obj.receiveShadow = true
    frame.add(obj)
  }
  const bowl = new T.RingGeometry(0.01, radius - 12, 96, 22)
  const v = bowl.attributes.position
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      y = v.getY(i),
      r = Math.hypot(x, y) / (radius - 12)
    v.setZ(i, 7 + 28 * r ** 2.5 + 0.5 * y * r + 0.11 * Math.abs(y) * r)
  }
  bowl.computeVertexNormals()
  group.add(new T.Mesh(bowl, vortex(end, time)))
  const foot = new T.Mesh(new T.CylinderGeometry(radius + 16, radius + 23, 9, 72), bronze)
  foot.rotation.x = Math.PI / 2
  foot.position.z = 0.4
  foot.receiveShadow = true
  group.add(foot)
  const light = new T.PointLight(end ? 0xff5a05 : 0x04fff3, 5000, 184, 1.62)
  light.position.set(0, -10, 43)
  group.add(light)
  return { group, light }
}
