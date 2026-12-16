import * as T from 'three'
import { cutMarble } from './fracture.js'
import { DebrisWorld } from './debris.js'
export { physicsReady } from './debris.js'
import { shardMaterials } from './marbles.js'

const slots = 24
const chipSlots = 3
const shardCount = (total) => Math.round(total * 0.7)

function batch(scene, geometry, material, capacity) {
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.setColorAt(0, new T.Color())
  mesh.count = 0
  scene.add(mesh)
  return mesh
}

function instance(mesh, matrix, color) {
  mesh.setColorAt(mesh.count, color)
  mesh.setMatrixAt(mesh.count++, matrix)
}

export class Fragments {
  constructor(scene, size, floor, tracks, marbles, environment) {
    this.size = size
    this.physics = new DebrisWorld(size, floor, tracks)
    this.dummy = new T.Object3D()
    this.offset = new T.Vector3()
    this.glacier = marbles.glacier
    const materials = shardMaterials(environment, this.glacier)
    const pieces = this.glacier
      ? (marbles.icePieces ??= cutMarble(marbles.orb, marbles.crystals))
      : (marbles.pieces ??= cutMarble(marbles.orb, marbles.coil))
    this.batches = []
    this.broken = 0
    let floorSlots = 0
    const prepare = (part) => {
      const capacity = part.chips ? slots : chipSlots
      const finish = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
      part.geometry.setAttribute('finish', finish)
      const mesh = batch(scene, part.geometry, materials.body, capacity)
      mesh.castShadow = true
      const glass = batch(scene, part.geometry, materials.glass, capacity)
      const carvings = part.carvings.map((geometry) => {
        if (!geometry) return null
        geometry.setAttribute('finish', new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3))
        return batch(scene, geometry, materials.carving, capacity)
      })
      const previous = shardCount(floorSlots)
      floorSlots += part.chips ? 2 : 1
      const item = {
        ...part,
        finish,
        mesh,
        glass,
        carving: carvings[0],
        carvings,
        pool: [],
        capacity,
        next: 0,
        retained: shardCount(floorSlots) - previous,
        chips: part.chips?.map(prepare),
      }
      this.batches.push(item)
      return item
    }
    this.parts = pieces.map(prepare)
  }
  dispose() {
    this.physics.dispose()
  }
  marble(key, center, radius) {
    if (this.physics.chunks.size && radius > 0) this.physics.marble(key, center, radius)
  }
  marbleParts() {
    // Round the running total and cycle through the original cuts at full size.
    const n = this.parts.length
    const first = shardCount(this.broken * n)
    this.broken++
    const count = shardCount(this.broken * n) - first
    return Array.from({ length: count }, (_, i) => this.parts[(first + i) % n])
  }
  burst(x, y, r, color, p = {}, rotation = new T.Quaternion(), style = 1) {
    const s = this.size
    const origin = new T.Vector3(x, y, p.z ?? s * 0.16 + r + (p.height || 0)).divideScalar(s)
    const tint = new T.Color(color).convertLinearToSRGB()
    const energy =
      (p.blast ? 1.38 : p.core ? 1.16 : 1) * Math.sqrt(T.MathUtils.clamp(p.strength ?? 1, 0.58, 1.32))
    const speed = T.MathUtils.clamp((p.ball?.v ?? 0) / s, -4, 4)
    const angle = p.angle || 0
    const drift = new T.Vector3(
      Math.cos(angle) * speed + T.MathUtils.clamp((p.dx || 0) / s, -1, 1) * 1.65,
      -Math.sin(angle) * speed - T.MathUtils.clamp((p.dy || 0) / s, -1, 1) * 1.65,
      (4.7 + Math.random() * 0.85) * energy,
    )
    const roll = new T.Vector3(Math.sin(angle), Math.cos(angle), 0).multiplyScalar((speed * s) / r)
    this.physics.shockwave(origin, ((energy * r * 2) / s) ** 2)
    // Remove the net impulse of the fracture. The whole mass carries the
    // original roll, the kick from the break, and the reaction of the bed.
    const mean = new T.Vector3()
    let volume = 0
    const parts = p.structure ? this.parts : this.marbleParts()
    const pieces = parts.map((part) => {
      const offset = part.center
        .clone()
        .applyQuaternion(rotation)
        .multiplyScalar(r / s)
      const direction = offset.clone().normalize()
      const impulse = (3.55 + Math.random() * 1.25) * energy * Math.pow(0.5 / part.volume, 0.32)
      const velocity = direction.multiplyScalar(impulse)
      velocity.z *= 0.86
      mean.addScaledVector(velocity, part.volume)
      volume += part.volume
      return { part, offset, velocity }
    })
    drift.addScaledVector(mean, -1 / volume)
    for (const { part, offset, velocity } of pieces) {
      velocity.add(drift).add(roll.clone().cross(offset))
      const spin = new T.Vector3()
        .randomDirection()
        .multiplyScalar(energy * (2.4 + Math.random() * 4.6))
        .add(roll)
      this.spawn(part, { r, tint, style }, origin.clone().add(offset), rotation, velocity, spin)
    }
  }
  spawn(part, { r, tint, style }, position, rotation, velocity, spin) {
    const slot = part.next++ % part.capacity
    const old = part.pool[slot]
    if (old) this.physics.remove(old.body)
    const crush = part.chips && ((drive, strength) => this.crush(part, slot, drive, strength))
    const body = this.physics.spawn(part, r / this.size, position, rotation, velocity, spin, crush)
    part.pool[slot] = { body, tint, r, style, age: 0 }
  }
  crush(part, slot, drive, strength) {
    const piece = part.pool[slot],
      { body, r } = piece
    const rotation = new T.Quaternion().copy(body.rotation())
    const side = new T.Vector3(-drive.y, drive.x, 0).normalize()
    const spin = new T.Vector3().copy(body.angvel())
    for (const chip of part.chips) {
      const offset = chip.center
        .clone()
        .sub(part.center)
        .applyQuaternion(rotation)
        .multiplyScalar(r / this.size)
      const position = offset.clone().add(body.translation())
      // The rail redirects the load up and across the groove. Each chip
      // keeps its point velocity, including the parent's tumbling motion.
      const velocity = new T.Vector3().copy(body.velocityAtPoint(position))
      const lateral = side.dot(offset)
      velocity.addScaledVector(offset, 6 + 5 * strength)
      velocity.addScaledVector(side, lateral * (9 + 8 * strength) + Math.tanh(24 * lateral))
      velocity.z += 3.9 + 2.1 * strength
      const tumble = offset
        .clone()
        .cross(side)
        .multiplyScalar(48 * strength)
        .add(spin)
      this.spawn(chip, piece, position, rotation, velocity, tumble)
    }
    this.physics.remove(body)
    part.pool[slot] = null
  }
  settled(body) {
    // A curved fragment can keep rocking just enough to stay awake.
    return (
      body.isSleeping() ||
      (this.offset.copy(body.linvel()).lengthSq() < 0.04 && this.offset.copy(body.angvel()).lengthSq() < 1)
    )
  }
  update(dt) {
    if (!dt || (!this.physics.chunks.size && !this.physics.train.size)) return []
    const impacts = this.physics.advance(dt)
    for (const part of this.batches) {
      const { mesh, glass, carvings, pool, finish, capacity, retained } = part
      mesh.count = glass.count = 0
      for (const carving of carvings) if (carving) carving.count = 0
      let settled = 0
      for (let i = 0; i < pool.length; i++) {
        const slot = (part.next - 1 - i) % capacity
        const piece = pool[slot]
        if (!piece) continue
        const { body, r, tint, style } = piece
        piece.age += dt
        const o = this.dummy
        o.position.copy(body.translation()).multiplyScalar(this.size)
        if (
          o.position.z < -3 * this.size ||
          (piece.age > 1.8 && this.settled(body) && ++settled > retained)
        ) {
          this.physics.remove(body)
          pool[slot] = null
          continue
        }
        o.quaternion.copy(body.rotation())
        // Mesh coordinates stay in the original stone's frame. The rigid
        // body rotates about the fragment's own center of mass.
        o.position.sub(this.offset.copy(part.center).applyQuaternion(o.quaternion).multiplyScalar(r))
        o.scale.setScalar(r)
        o.updateMatrix()
        const light = 1 - 0.44 * T.MathUtils.smoothstep(piece.age, 0.58, 1.64)
        const lens = part.chips ? 1 - T.MathUtils.smoothstep(piece.age, 0, 0.12) : 0
        finish.setXYZ(mesh.count, style, light, lens)
        instance(mesh, o.matrix, tint)
        if (this.glacier || style === 0) {
          instance(glass, o.matrix, tint)
          const carving = carvings[style]
          if (carving) {
            carving.geometry.attributes.finish.setXYZ(carving.count, style, light, lens)
            instance(carving, o.matrix, tint)
          }
        }
      }
      for (const batch of [mesh, glass, ...carvings]) {
        if (!batch?.count) continue
        batch.geometry.attributes.finish.needsUpdate = true
        batch.instanceColor.needsUpdate = true
        batch.instanceMatrix.needsUpdate = true
      }
    }
    return impacts
  }
}
