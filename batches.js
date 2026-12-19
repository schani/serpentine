import * as T from 'three'
import { effect, graphics } from './graphics.js'

// Select by projected diameter. Keep a small overlap so a slowly moving
// marble doesn't switch meshes on every frame near a threshold.
export function detail(pixels, previous) {
  if (pixels >= (previous === 2 ? 88 : 96)) return 2
  if (pixels >= (previous === 1 ? 46 : 52)) return 1
  return 0
}

function neighbor(data, index, current, other) {
  if (other?.color == null) return data.setXYZW(index, 0, 0, 0, -1)
  const a = current.body.position,
    b = other.body.position
  const scale = 1 / Math.max(0.001, current.body.scale.x)
  data.setXYZW(index, (b.x - a.x) * scale, (b.y - a.y) * scale, (b.z - a.z) * scale, other.color)
}

export class MarbleBatches {
  constructor(scene, marbles) {
    this.scene = scene
    this.marbles = marbles
    this.batches = new Map()
    this.levels = new WeakMap()
    this.materials = new Map()
    this.capacity = graphics.batching ? 128 : 1
  }
  make(source, material, shadow, cast) {
    // Share static vertex buffers. Only the per-instance attributes differ.
    const geometry = new T.BufferGeometry()
    geometry.index = source.index
    geometry.attributes = { ...source.attributes }
    if (!shadow) {
      if (!this.materials.has(material)) {
        const variant = material.clone()
        // The preview and board have different light lists.
        variant.uniforms.environment = material.uniforms.environment
        variant.uniforms.wind = material.uniforms.wind
        variant.uniforms.contacts = effect('contacts')
        variant.uniforms.reflections = effect('reflections')
        variant.defines.BATCH = 1
        this.materials.set(material, variant)
      }
      material = this.materials.get(material)
    }
    const mesh = new T.InstancedMesh(geometry, material, this.capacity)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    if (!shadow) {
      for (const name of ['previousBall', 'nextBall']) {
        const data = new T.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4)
        geometry.setAttribute(name, data.setUsage(T.DynamicDrawUsage))
      }
      mesh.setColorAt(0, new T.Color())
      mesh.instanceColor.setUsage(T.DynamicDrawUsage)
      mesh.layers.enable(1)
      if (cast) mesh.layers.enable(2)
    } else mesh.renderOrder = -4
    mesh.castShadow = cast
    mesh.frustumCulled = false
    mesh.count = 0
    this.scene.add(mesh)
    return mesh
  }
  prepare() {
    const { sets, glacier, spheres, coil, crystals } = this.marbles
    const [orb] = spheres
    for (const id of glacier ? [5, 6, 7] : [0, 1, 2, 3, 4]) {
      const geometry = id === 3 ? coil : id === 6 ? crystals[0] : orb
      this.group(geometry, sets[0][id], false, [0, 1, 2, 5].includes(id))
    }
  }
  group(geometry, material, shadow, cast) {
    const key = geometry.id + '/' + material.id
    let group = this.batches.get(key)
    if (!group) {
      group = { meshes: [this.make(geometry, material, shadow, cast)], used: 0 }
      this.batches.set(key, group)
    }
    return group
  }
  add(geometry, material, owner, prev, next, cast = false, shadow = false) {
    const group = this.group(geometry, material, shadow, cast)
    const slot = Math.floor(group.used++ / this.capacity)
    const mesh = (group.meshes[slot] ??= this.make(geometry, material, shadow, cast))
    const i = mesh.count++
    mesh.setMatrixAt(i, shadow ? owner.shadow.matrix : owner.body.matrix)
    if (shadow) return
    mesh.setColorAt(i, owner.body.material.uniforms.tint.value)
    neighbor(mesh.geometry.attributes.previousBall, i, owner, prev)
    neighbor(mesh.geometry.attributes.nextBall, i, owner, next)
  }
  update(pool, used, train, camera, height) {
    for (const group of this.batches.values()) {
      group.used = 0
      for (const mesh of group.meshes) mesh.count = 0
    }
    const { spheres, sets, glacier } = this.marbles
    const v = camera.matrixWorldInverse.elements
    const focal = height * camera.projectionMatrix.elements[5]
    for (let i = 0; i < used; i++) {
      const item = pool[i]
      const { body, shadow, color, style } = item
      if (shadow.visible) {
        shadow.updateMatrix()
        this.add(shadow.geometry, shadow.material, item, null, null, false, true)
        shadow.visible = false
      }
      if (color == null) continue
      body.updateMatrix()
      body.visible = false
      const { x, y, z } = body.position
      const depth = -(v[2] * x + v[6] * y + v[10] * z + v[14])
      const pixels = (body.scale.x * focal) / Math.max(1, depth)
      const level = graphics.lod ? detail(pixels, this.levels.get(body)) : 2
      this.levels.set(body, level)
      const geometry = spheres[level]
      const prev = i > 0 && i < train ? pool[i - 1] : null
      const next = i + 1 < train ? pool[i + 1] : null
      this.add(geometry, sets[0][glacier ? 5 : style], item, prev, next, true)
      const [inside] = body.children
      if (inside.visible) {
        this.add(inside.geometry, sets[0][glacier ? 6 : 3], item, prev, next)
        this.add(geometry, sets[0][glacier ? 7 : 4], item, prev, next)
      }
    }
    for (const { meshes } of this.batches.values()) {
      for (const mesh of meshes) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        mesh.instanceMatrix.needsUpdate = true
        if (!mesh.instanceColor) continue
        mesh.instanceColor.needsUpdate = true
        mesh.geometry.attributes.previousBall.needsUpdate = true
        mesh.geometry.attributes.nextBall.needsUpdate = true
      }
    }
  }
}
