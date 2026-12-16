import * as T from 'three'

// Build each stroke from small tapered solids so the forks retain depth in orbit
// and in ice reflections. Share the batches across all live discharges.
export class Fields {
  constructor(scene, size) {
    this.size = size
    this.bolts = []
    this.segment = new T.Object3D()
    this.axis = new T.Vector3(0, 1, 0)
    this.vector = new T.Vector3()
    const batch = (geometry, color, opacity, count) => {
      const mat = new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: T.AdditiveBlending,
        depthWrite: false,
      })
      const mesh = new T.InstancedMesh(geometry, mat, count)
      mesh.layers.enable(1)
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.count = 0
      scene.add(mesh)
      return mesh
    }
    const line = new T.CylinderGeometry(0.88, 1, 1, 5)
    this.core = batch(line, 0xbcfaff, 1, 512)
    this.glow = batch(line, 0x227aff, 0.35, 512)
    this.filings = batch(new T.OctahedronGeometry(1), 0xffcd57, 0.93, 120)
  }
  point(p) {
    return new T.Vector3(p.x, 850 - p.y, this.size * 0.92 + (p.height ?? 0))
  }
  zap({ from, ...p }) {
    this.bolts.push({ start: this.point(from), end: this.point(p), age: 0 })
  }
  stroke(a, b, r) {
    const o = this.segment
    const axis = this.vector.subVectors(b, a)
    const length = axis.length()
    if (length < 0.001 || this.core.count >= this.core.instanceMatrix.count) return
    o.position.lerpVectors(a, b, 0.5)
    o.quaternion.setFromUnitVectors(this.axis, axis.normalize())
    for (const mesh of [this.core, this.glow]) {
      o.scale.set(r, length + r, r)
      o.updateMatrix()
      mesh.setMatrixAt(mesh.count++, o.matrix)
      r *= 4.3
    }
  }
  arc(start, end, age, radius, fork) {
    const s = this.size
    const length = start.distanceTo(end)
    const n = Math.min(49, Math.max(6, Math.ceil(length / (0.32 * s))))
    const frame = Math.floor(age * 24)
    const spread = Math.min(length * 0.12, s * 0.37)
    let last = start
    for (let i = 1; i <= n; i++) {
      const u = i / n
      const k = i * 37.7 + frame * 74.2
      const jitter = spread * Math.sin(Math.PI * u)
      const v = start.clone().lerp(end, u)
      v.x += jitter * Math.sin(k * 4.34)
      v.y += jitter * Math.cos(k * 9.3)
      v.z += jitter * ((fork ? 2.9 : 0.55) + Math.sin(k * 6.1))
      this.stroke(last, v, radius)
      if (fork && i % 5 === 3 && i < n - 1) {
        const off = new T.Vector3(Math.sin(k), Math.cos(k * 1.4), -0.38).multiplyScalar(s * 0.94)
        this.arc(v, off.add(v), age, radius * 0.48, false)
      }
      last = v
    }
  }
  draw(game, t, dt, relics) {
    const s = this.size
    this.core.count = this.glow.count = this.filings.count = 0
    for (const { type, group: storm } of relics) {
      if (type !== 'lightning' || !storm.visible) continue
      const start = storm.position
      for (let i = 0; i < 4; i++) {
        const a = t * 4 + i * 1.57
        const tip = new T.Vector3(Math.cos(a), Math.sin(a), Math.sin(a * 3) * 0.59)
        this.arc(
          start,
          tip.multiplyScalar(storm.scale.x * 1.46).add(start),
          t,
          storm.scale.x * 0.038,
          false,
        )
      }
    }
    this.bolts = this.bolts.filter((b) => {
      if (b.age > 0.245) return false
      this.arc(b.start, b.end, b.age, s * 0.042 * (1 - b.age / 0.25), true)
      b.age += dt
      return true
    })
    for (const m of game.magnets) {
      if (!game.balls.includes(m.hit)) continue
      const end = this.point(game.position(m.hit))
      const strength = Math.sin((Math.PI * m.age) / m.duration)
      for (const b of m.attracted) {
        if (b.pull.struck || !game.balls.includes(b)) continue
        if (this.filings.count >= this.filings.instanceMatrix.count) break
        const start = this.point(game.position(b))
        const o = this.segment
        for (let i = 0; i < 60; i++) {
          const u = (m.age * 2.4 + i * 0.618) % 1
          const a = i * 3.9 + m.age * 5.7
          const offset = s * Math.sin(u * Math.PI)
          o.position.lerpVectors(start, end, u)
          o.position.y += Math.cos(a) * 0.39 * offset
          o.position.z += (0.72 + 0.44 * Math.sin(a)) * offset
          o.quaternion.setFromUnitVectors(this.axis, this.vector.subVectors(end, start).normalize())
          const r = strength * (0.015 + 0.012 * Math.cos(a)) * s
          o.scale.set(r, r * 3.3, r)
          o.updateMatrix()
          this.filings.setMatrixAt(this.filings.count++, o.matrix)
        }
      }
    }
    for (const mesh of [this.core, this.glow, this.filings]) {
      mesh.visible = mesh.count > 0
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
    }
  }
}
