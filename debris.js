import R from '@dimforge/rapier3d-compat'
import * as T from 'three'

export const physicsReady = R.init()
const step = 1 / 120
const frontSpeed = 28 // marble diameters per second
const debris = 0x10003
const scenery = 0x20001

// Integrate pressure over the windward hull in body space. Its projected
// area sets the impulse and the center of pressure gives the moment arm.
function push(body, collider, direction, pressure) {
  const rotation = new T.Quaternion().copy(body.rotation())
  const local = direction.clone().applyQuaternion(rotation.clone().invert())
  const vertices = collider.vertices(),
    indices = collider.indices()
  const a = new T.Vector3(),
    b = a.clone(),
    c = a.clone(),
    normal = a.clone(),
    edge = a.clone(),
    center = a.clone()
  let area = 0
  for (let i = 0; i < indices.length; i += 3) {
    a.fromArray(vertices, 3 * indices[i])
    b.fromArray(vertices, 3 * indices[i + 1])
    c.fromArray(vertices, 3 * indices[i + 2])
    normal.subVectors(b, a).cross(edge.subVectors(c, a))
    const projection = -0.5 * normal.dot(local)
    if (projection <= 0) continue
    area += projection
    center.addScaledVector(a.add(b).add(c), projection)
  }
  if (!area) return
  center
    .divideScalar(3 * area)
    .applyQuaternion(rotation)
    .add(body.translation())
  // A finite mass of air transfers less momentum to a chip already moving
  // with the flow. Overlapping fronts cannot accelerate it past that flow.
  const flow = frontSpeed * 0.5
  const closing = flow - direction.dot(body.velocityAtPoint(center))
  if (closing <= 0) return
  const airMass = (pressure * area) / flow
  const impulse = closing / (1 / airMass + 1 / body.mass())
  body.applyImpulseAtPoint(direction.multiplyScalar(impulse), center, true)
}

// Use the render meshes' vertices, retaining the rail lips and bed but
// skipping intermediate rows along the track and across the floor.
function surface(mesh, width, columns, stride, size) {
  const points = [],
    faces = []
  const pos = mesh.geometry.attributes.position
  const end = pos.count / width - 1
  const w = columns.length
  for (let y = 0; ; y = Math.min(end, y + stride)) {
    for (const x of columns) {
      const i = y * width + x,
        k = points.length / 3
      points.push(
        (pos.getX(i) + mesh.position.x) / size,
        (pos.getY(i) + mesh.position.y) / size,
        (pos.getZ(i) + mesh.position.z) / size,
      )
      if (y && k % w) faces.push(k - w - 1, k - 1, k - w, k - w, k - 1, k)
    }
    if (y === end) break
  }
  return R.ColliderDesc.trimesh(
    new Float32Array(points),
    new Uint32Array(faces),
    R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
  )
}

export class DebrisWorld {
  constructor(size, floor, tracks = []) {
    this.size = size
    this.world = new R.World({ x: 0, y: 0, z: -23 })
    this.world.timestep = step
    this.world.lengthUnit = 1.6
    this.events = new R.EventQueue(true)
    this.time = 0
    this.train = new Map()
    this.chunks = new Map()
    this.waves = []
    this.elapsed = 0
    this.pressed = new Map()
    this.rails = new Set()
    const width = floor.geometry.parameters.widthSegments + 1
    const cols = []
    for (let i = 0; i < width - 1; i += 3) cols.push(i)
    cols.push(width - 1)
    this.addSurface(surface(floor, width, cols, 3, size), false)
    for (const slab of floor.children) {
      const vertices = slab.geometry.attributes.position.clone()
      slab.updateWorldMatrix(true, false)
      vertices.applyMatrix4(
        new T.Matrix4().makeScale(1 / size, 1 / size, 1 / size).multiply(slab.matrixWorld),
      )
      this.addSurface(
        R.ColliderDesc.trimesh(
          vertices.array,
          new Uint32Array(slab.geometry.index.array),
          R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
        ),
        false,
      )
    }
    // Give the relief a solid foundation under the triangles.
    const base = floor.geometry.parameters
    const { x, y, z } = floor.position
    this.addSurface(
      R.ColliderDesc.cuboid(base.width / (2 * size), base.height / (2 * size), 0.25).setTranslation(
        x / size,
        y / size,
        z / size - 0.275,
      ),
      false,
    )
    for (const { mesh, stride } of tracks) {
      const mid = (stride - 1) / 2
      const cols = [-18, -15, -9, -4, -2, -1, 0, 1, 2, 4, 9, 15, 18].map((i) => mid + i)
      this.addSurface(surface(mesh, stride, cols, Math.max(1, Math.round(size / 11)), size), true)
    }
  }
  addSurface(desc, rail) {
    const collider = this.world.createCollider(
      desc
        .setCollisionGroups(scenery)
        .setFriction(rail ? 0.36 : 0.54)
        .setRestitution(rail ? 0.63 : 0.49),
    )
    if (rail) this.rails.add(collider.handle)
    return collider
  }
  dispose() {
    this.events.free()
    this.world.free()
  }
  spawn(part, r, position, rotation, velocity, spin, crush) {
    const points = part.vertices.map((x) => x * r * 0.993)
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(rotation)
        .setLinvel(velocity.x, velocity.y, velocity.z)
        .setAngvel(spin)
        .setCcdEnabled(true)
        .setLinearDamping(0.08)
        .setAngularDamping(0.86),
    )
    const shape = R.ColliderDesc.convexHull(points)
      .setMass(part.volume * r ** 3 * 14)
      .setCollisionGroups(debris)
      .setRestitution(0.57)
      .setFriction(0.43)
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(18)
    const collider = this.world.createCollider(
      shape.setRestitutionCombineRule(R.CoefficientCombineRule.Min),
      body,
    )
    this.chunks.set(body, { collider, quiet: false, crush, born: this.elapsed })
    return body
  }
  shockwave(origin, energy) {
    const range = 5.5 * Math.sqrt(energy)
    const targets = new Set()
    for (const [body, chunk] of this.chunks) {
      // Fragments still separating from a single match share its launch impulse.
      if (this.elapsed - chunk.born < 0.1) continue
      if (origin.distanceToSquared(body.translation()) <= range * range) targets.add(body)
    }
    if (targets.size) this.waves.push({ origin, energy, range, targets, radius: 0 })
  }
  propagate() {
    const delta = new T.Vector3()
    for (const wave of this.waves) {
      wave.radius += frontSpeed * step
      const { origin, energy, range, targets } = wave
      for (const body of targets) {
        const d = delta.subVectors(body.translation(), origin).length()
        if (d > wave.radius || d > range) continue
        targets.delete(body)
        // The incident pulse and its floor reflection add above the stone.
        delta.z += origin.z
        const falloff = (1 - T.MathUtils.smoothstep(d, range * 0.65, range)) / (1 + 0.42 * d * d)
        push(body, this.chunks.get(body).collider, delta.normalize(), 30 * energy * falloff)
      }
    }
    this.waves = this.waves.filter((w) => w.targets.size && w.radius < w.range)
  }
  remove(body) {
    for (const wave of this.waves) wave.targets.delete(body)
    this.chunks.delete(body)
    this.world.removeRigidBody(body)
  }
  // The train drives these kinematic contacts. Shards cannot change a match.
  marble(key, center, radius) {
    let m = this.train.get(key)
    const to = new T.Vector3().copy(center).divideScalar(this.size)
    const r = radius / this.size
    if (!m) {
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.kinematicPositionBased().setTranslation(to.x, to.y, to.z),
      )
      const shape = this.world.createCollider(
        R.ColliderDesc.ball(r)
          .setCollisionGroups(scenery)
          .setFriction(0.36)
          .setRestitution(0.53)
          .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS),
        body,
      )
      m = { body, shape, from: to.clone() }
      this.train.set(key, m)
    }
    m.to = to
    if (Math.abs(m.shape.radius() - r) > 0.01) m.shape.setRadius(r)
  }
  touching(a, b) {
    let hit = false
    this.world.contactPair(a, b, (contact) => {
      for (let i = 0; !hit && i < contact.numContacts(); i++) if (contact.contactDist(i) < 0.004) hit = true
    })
    return hit
  }
  press(body, marble, impulse) {
    const drive = new T.Vector3().copy(marble.linvel())
    const offset = new T.Vector3().subVectors(body.translation(), marble.translation())
    if (offset.z >= 0 || drive.dot(offset) <= 0.001) return
    // A wedged chip can transmit the load to the next stone in the pile.
    const pile = new Set([body])
    for (const stone of pile) {
      const { collider, crush } = this.chunks.get(stone)
      if (crush && !this.pressed.has(stone) && stone.translation().z < marble.translation().z) {
        for (const rail of this.rails) {
          if (!this.touching(collider, this.world.getCollider(rail))) continue
          const strength = Math.min(
            1,
            0.4 + 0.16 * Math.sqrt(impulse / stone.mass()) + 0.05 * drive.length(),
          )
          this.pressed.set(stone, { crush, drive, strength })
          break
        }
      }
      const adjacent = []
      this.world.contactPairsWith(collider, (other) => {
        if (other.parent()?.isDynamic() && !pile.has(other.parent())) adjacent.push(other)
      })
      for (const other of adjacent) {
        offset.subVectors(other.translation(), stone.translation())
        if (drive.dot(offset) > 0 && this.touching(collider, other)) pile.add(other.parent())
      }
    }
  }
  advance(dt) {
    this.time += dt
    const n = Math.floor(this.time / step)
    this.time -= n * step
    for (const [key, m] of this.train)
      if (!m.to) {
        this.world.removeRigidBody(m.body)
        this.train.delete(key)
      }
    const impacts = new Map()
    const keep = (surface, body, strength) => {
      if (impacts.get(surface)?.strength >= strength) return
      const p = body.translation()
      impacts.set(surface, {
        surface,
        strength,
        mass: body.mass(),
        x: p.x * this.size,
        y: 850 - p.y * this.size,
        z: p.z * this.size,
      })
    }
    const target = new T.Vector3()
    for (let i = 1; i <= n; i++) {
      this.elapsed += step
      if (this.waves.length) this.propagate()
      for (const m of this.train.values()) {
        target.lerpVectors(m.from, m.to, i / n)
        m.body.setNextKinematicTranslation(target)
      }
      // Suppress restitution on resting contacts. A new strike by another
      // piece or the moving train can put the fragment back in flight.
      for (const [body, chunk] of this.chunks) {
        if (body.isSleeping()) {
          chunk.velocity = null
          continue
        }
        const v = body.linvel()
        chunk.velocity = v
        const speedSq = v.x * v.x + v.y * v.y + v.z * v.z
        const quiet = speedSq < 1.6
        if (chunk.quiet !== quiet) {
          chunk.quiet = quiet
          chunk.collider.setRestitution(quiet ? 0.025 : 0.57)
          body.setAngularDamping(quiet ? 5 : 0.86)
        }
      }
      this.world.step(this.events)
      this.events.drainContactForceEvents((event) => {
        const impulse = event.totalForceMagnitude() * step
        const a = this.world.getCollider(event.collider1()),
          b = this.world.getCollider(event.collider2())
        const first = a.parent(),
          second = b.parent()
        if (first?.isKinematic()) this.press(second, first, impulse)
        if (second?.isKinematic()) this.press(first, second, impulse)
        if (impulse < 0.15) return
        const body = first?.isDynamic() ? first : second
        const other = body === first ? second : first
        const surface = other?.isDynamic()
          ? 'shard'
          : other?.isKinematic()
            ? 'marble'
            : this.rails.has(a.handle) || this.rails.has(b.handle)
              ? 'rail'
              : 'floor'
        // Estimate impact work from normal impulse and incoming relative
        // speed. Sustained loads and sliding do not excite a new strike.
        const normal = event.maxForceDirection()
        const along = (b) => {
          const v = b?.isKinematic() ? b.linvel() : this.chunks.get(b)?.velocity
          return v ? v.x * normal.x + v.y * normal.y + v.z * normal.z : 0
        }
        const speed = Math.abs(along(body) - along(other))
        if (speed < 0.75) return
        keep(surface, body, Math.min(1, ((impulse * speed) / 48) ** 0.38))
      })
      // Change the rigid bodies only after Rapier releases the contact queue.
      for (const [body, { crush, drive, strength }] of this.pressed) {
        keep('crush', body, strength)
        crush(drive, strength)
      }
      this.pressed.clear()
    }
    for (const m of this.train.values()) {
      if (n) m.from.copy(m.to)
      m.to = null
    }
    return [...impacts.values()]
  }
}
