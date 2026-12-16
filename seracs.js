import * as T from 'three'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'

// Intersect a convex polygon with the half-plane nearer to its own seed.
function clip(poly, x, y, d) {
  const points = []
  let a = poly.at(-1)
  let u = a.x * x + a.y * y - d
  for (const b of poly) {
    const v = b.x * x + b.y * y - d
    if (u < 0 !== v < 0) points.push(a.clone().lerp(b, u / (u - v)))
    if (v < 0) points.push(b)
    a = b
    u = v
  }
  return points
}

const planeCount = 16

function centroid(outline) {
  const center = new T.Vector2()
  for (const p of outline) center.add(p)
  return center.divideScalar(outline.length)
}

export function seracs({ width, size, rail, basin }, clearance, random) {
  const pools = [
    [rail.at(0), { x: size, y: size }],
    [rail.at(rail.length), basin],
  ]
  const positions = [],
    indices = [],
    data = [],
    planes = []
  const seeds = []
  for (let y = -34; y < 854; y += 128) {
    for (let x = 0; x < width; x += 174) {
      seeds.push(new T.Vector2(x + 170 * random(), y + 126 * random()))
      if (random() < 0.35) seeds.push(new T.Vector2(x + 174 * random(), y + 128 * random()))
    }
  }

  const noise = new ImprovedNoise()
  const drips = []
  function cornice(surface, center, id) {
    const rim = []
    for (let i = 0; i < surface.length; i++) {
      const a = surface[i],
        b = surface[(i + 1) % surface.length]
      const n = Math.ceil(a.distanceTo(b) / 5)
      for (let j = 0; j < n; j++) rim.push(a.clone().lerp(b, j / n))
    }
    const start = positions.length / 3
    const scale = Math.min(size / 52, 0.68 + rim.length / 143)
    positions.push(center.x, center.y, center.z + 14 * scale)
    data.push(id, 0, 2)
    // A crown of wind-packed snow rolls over the edge, then breaks into fingers.
    const profile = [
      [0.32, 12],
      [0.63, 10],
      [0.84, 9],
      [0.98, 6],
      [1.07, 2],
      [1.09, -4],
      [1.04, -10],
      [0.87, -13],
    ]
    for (const [j, [radius, h]] of profile.entries()) {
      for (const [i, edge] of rim.entries()) {
        const n = noise.noise(edge.x * 0.059, edge.y * 0.059, 0.12 * j)
        const r = radius * (1 + n * 0.112 * radius)
        const p = center.clone().lerp(edge, r)
        const grain = noise.noise(p.x * 0.147, p.y * 0.147, j * 0.46)
        const relief = noise.noise(p.x * 0.033, p.y * 0.033, 1) * 6 + grain * 3.8 * radius ** 2
        p.z += scale * (h + relief - 23 * Math.max(0, n) * (j > 4 ? 1 : 0.18))
        if (j === 5 && n > 0.036 && i % 2 === 0)
          drips.push({ point: p, inward: new T.Vector2(center.x - p.x, center.y - p.y).normalize() })
        positions.push(p.x, p.y, p.z)
        data.push(id, Math.min(1, radius), 2)
        const a = start + 1 + j * rim.length + i
        const b = i + 1 === rim.length ? a + 1 - rim.length : a + 1
        if (!j) indices.push(start, a, b)
        else indices.push(a - rim.length, a, b, b, b - rim.length, a - rim.length)
      }
    }
  }

  // A slab is a skew prism. Retain its face equations so a refracted ray
  // can find the far surface of this particular block in the fragment shader.
  function block(outline, height, depth, slopeX, slopeY, lean, bevel, snow) {
    const id = planes.length / (4 * planeCount)
    // Cut the entire block back to a tangent of each pool. A high corner
    // or a leaning wall must not protrude through the whirlpool.
    for (const [p, r] of pools) {
      const center = centroid(outline)
      const cx = p.x,
        cy = 850 - p.y
      const rx = r.x + size * 0.39,
        ry = r.y + size * 0.39
      const dx = (cx - center.x) / rx,
        dy = (cy - center.y) / ry
      outline = clip(outline, dx / rx, dy / ry, (cx * dx) / rx + (cy * dy) / ry - Math.hypot(dx, dy))
      if (outline.length < 3 || outline.length > planeCount - 2 || T.ShapeUtils.area(outline) < 36) return
    }
    const center = centroid(outline)
    if (!snow) {
      const peak = Math.max(...outline.map((p) => (p.x - center.x) * slopeX + (p.y - center.y) * slopeY))
      height = Math.min(height, 0.056 * size - peak)
    }
    const surface = outline.map(
      (p) => new T.Vector3(p.x, p.y, height + (p.x - center.x) * slopeX + (p.y - center.y) * slopeY),
    )
    const down = new T.Vector3(lean.x, lean.y, -1)
    const foot = surface.map((p) => p.clone().addScaledVector(down, depth))
    const inset = surface.map((p) => p.clone().lerp(new T.Vector3(center.x, center.y, height), bevel))
    const lip = surface.map((p) => p.clone().addScaledVector(down, bevel * 27))

    function face(points, frost, trace = true) {
      const start = positions.length / 3
      for (const p of points) {
        positions.push(p.x, p.y, p.z)
        data.push(id, frost, snow)
      }
      for (let i = 2; i < points.length; i++) indices.push(start, start + i - 1, start + i)
      if (trace) {
        const plane = new T.Plane().setFromCoplanarPoints(points[0], points[1], points[2])
        planes.push(...plane.normal.toArray(), plane.constant)
      }
    }
    face(inset, 0)
    face([...foot].reverse(), 0)
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length
      face([inset[i], lip[i], lip[j], inset[j]], 1, false)
      face([lip[i], foot[i], foot[j], lip[j]], 0)
    }
    while (planes.length < (id + 1) * 4 * planeCount) planes.push(0, 0, 0, 0)
    if (snow) cornice(surface, new T.Vector3(center.x, center.y, height), id)
  }

  for (const seed of seeds) {
    let outline = [
      [0.046 * width, -35],
      [0.954 * width, -35],
      [0.954 * width, 798],
      [0.046 * width, 798],
    ].map(([x, y]) => new T.Vector2(x, y))
    for (const other of seeds) {
      if (other === seed || other.distanceToSquared(seed) > 455 ** 2) continue
      outline = clip(
        outline,
        other.x - seed.x,
        other.y - seed.y,
        (other.lengthSq() - seed.lengthSq()) * 0.5,
      )
      if (!outline.length) break
    }
    if (outline.length < 3 || outline.length > planeCount - 2) continue
    const center = centroid(outline)
    const bank = Math.abs(center.x / width - 0.5)
    const corner = Math.hypot(bank, (center.y - 383) / 913)
    if (corner > 0.577 || clearance(center.x, center.y) < 0.6) continue
    const split = 0.018 + random() ** 2 * 0.16
    for (const p of outline) p.lerp(center, split)
    outline = outline.filter((p, i) => p.distanceTo(outline[(i + 1) % outline.length]) > 3)
    if (outline.length < 3 || Math.abs(T.ShapeUtils.area(outline)) < 450) continue
    center.copy(centroid(outline))
    const sx = 0.76 * (random() - 0.5),
      sy = 0.75 * (random() - 0.5)
    const peak = Math.max(...outline.map((p) => (p.x - center.x) * sx + (p.y - center.y) * sy))
    const z = size * (0.056 - random() ** 2 * 0.85) - peak
    const lean = new T.Vector2(0.36 * random() - 0.18, 0.36 * random() - 0.18)
    block(outline, z, Math.max(69, z + 2.2 * size), sx, sy, lean, 0.023 + random() * 0.059, 0)
    if (random() < 0.28 && clearance(center.x, center.y) > 1.5) {
      const shrink = 0.15 + random() * 0.26
      const pivot = outline[0].clone().lerp(center, 0.41)
      const top = outline.map((p) => {
        const d = p.clone().sub(pivot)
        return new T.Vector2(
          pivot.x + (0.8 * d.x + d.y * 0.42) * (1 - shrink),
          pivot.y + (0.55 * d.y - 0.36 * d.x) * (1 - shrink),
        )
      })
      block(top, z + size * 0.38, 0.68 * size, -0.74 * sy, 0.84 * sx, lean, 0.062, 0)
    }
  }

  // Steep, snow-loaded faces at the edges, kept outside the shot corridor.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 27; i++) {
      const y = 22 + i * 27 + random() * 30
      const radius = Math.min(width * 0.042, 17 + random() * 52)
      const x = width * (0.5 + side * (0.441 + 0.035 * random()))
      const h = 5 + random() ** 2 * 74 + 27 * Math.sin(0.022 * y)
      const angle = random() * Math.PI
      const ring = []
      for (let j = 0; j < 6; j++) {
        const a = angle + ((j + 0.5 * random()) * Math.PI) / 3
        ring.push(new T.Vector2(x + radius * Math.cos(a), y + radius * 1.29 * Math.sin(a)))
      }
      const safe = Math.min(...ring.map((p) => clearance(p.x, p.y)))
      const z = T.MathUtils.lerp(
        -size,
        h,
        T.MathUtils.smoothstep(safe, 0.9, 1.73) * T.MathUtils.smoothstep(y, 90, 188),
      )
      block(
        ring,
        z,
        205 + z,
        0.23 * side,
        (random() - 0.5) * 0.7,
        new T.Vector2(-side * 0.15, 0.11 * random()),
        0.15,
        1,
      )
    }
  }

  for (let x = 0.106 * width; x < width * 0.91; x += 43 + random() * 42) {
    const ring = []
    const y = 7 + 23 * random()
    const widthScale = Math.min(1, width / 950)
    const r = 42 + 41 * random()
    const length = r * (0.93 + random() * 0.8) * widthScale
    for (let j = 0; j < 7; j++) {
      const a = ((j + 0.45 * random()) * Math.PI * 2) / 7
      ring.push(new T.Vector2(x + length * Math.cos(a), y + r * Math.sin(a)))
    }
    block(
      ring,
      -size * (0.62 + random() * 0.43),
      121,
      0.11 * (random() - 0.5),
      -0.11,
      new T.Vector2(0, 0.31),
      0.15,
      1,
    )
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(data, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const boundaries = new T.DataTexture(
    new Float32Array(planes),
    planeCount,
    planes.length / (4 * planeCount),
    T.RGBAFormat,
    T.FloatType,
  )
  boundaries.needsUpdate = true
  geometry.addEventListener('dispose', () => boundaries.dispose())
  return { geometry, boundaries, drips }
}
