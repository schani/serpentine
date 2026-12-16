import * as T from 'three'

// Split the original meshes in marble coordinates. Each new cut is a closed
// pair of faces. The carving inside the glass follows the same planes.
function slice(faces, plane, solid) {
  const sides = [[], []],
    seam = []
  // A shallow irregular fault crosses the crust and its inclusion together.
  const distance = (p) =>
    plane.distanceToPoint(p) +
    0.039 * Math.sin(12 * p.x - 9 * p.y + 3 * p.z) +
    0.025 * Math.cos(13 * p.z + 17 * p.y)
  for (const face of faces) {
    const halves = [[], []]
    let a = face.at(-1),
      da = distance(a)
    for (const b of face) {
      const db = distance(b)
      if (da < 0 !== db < 0) {
        const t = da / (da - db)
        const p = a.clone().lerp(b, t)
        if (solid) {
          if (!seam.some((q) => q.distanceToSquared(p) < 1e-12)) seam.push(p)
        } else {
          p.detail = a.detail.clone().lerp(b.detail, t)
          p.normal = a.normal.clone().lerp(b.normal, t).normalize()
        }
        halves[0].push(p)
        halves[1].push(p)
      }
      halves[db < 0 ? 0 : 1].push(b)
      a = b
      da = db
    }
    halves.forEach((half, i) => {
      if (half.length >= 3) {
        half.cut = face.cut
        sides[i].push(half)
      }
    })
  }
  if (solid) {
    const mid = average(seam)
    const u = seam[0].clone().sub(mid),
      v = plane.normal.clone().cross(u)
    const angle = (p) => Math.atan2(v.dot(p) - v.dot(mid), u.dot(p) - u.dot(mid))
    seam.sort((a, b) => angle(a) - angle(b))
    // Triangulate before the next split to keep both sides coincident.
    for (let i = 0; i < seam.length; i++) {
      const a = seam[i],
        b = seam[(i + 1) % seam.length]
      const f = [a, b, mid],
        mate = [b, a, mid]
      f.cut = b.clone().sub(a).cross(mid.clone().sub(a)).normalize()
      mate.cut = f.cut.clone().negate()
      sides[0].push(f)
      sides[1].push(mate)
    }
  }
  return sides
}
const average = (points) => points.reduce((a, b) => a.add(b), new T.Vector3()).divideScalar(points.length)

function triangles(g) {
  const { position, normal, detail } = g.attributes
  const points = Array.from({ length: position.count }, (_, i) => {
    const p = new T.Vector3().fromBufferAttribute(position, i)
    if (detail) {
      p.detail = new T.Vector3().fromBufferAttribute(detail, i)
      p.normal = new T.Vector3().fromBufferAttribute(normal, i)
    }
    return p
  })
  const index = g.index.array,
    faces = []
  for (let i = 0; i < index.length; i += 3)
    faces.push([points[index[i]], points[index[i + 1]], points[index[i + 2]]])
  return faces
}

function mesh(faces, carving = false) {
  const positions = [],
    normals = [],
    detail = [],
    cuts = []
  function vertex(p, n, cut = 0) {
    positions.push(p.x, p.y, p.z)
    normals.push(n.x, n.y, n.z)
    if (carving) detail.push(...p.detail.toArray())
    else cuts.push(cut)
  }
  for (const f of faces) {
    if (!f.cut) {
      for (let j = 2; j < f.length; j++) for (const v of [f[0], f[j - 1], f[j]]) vertex(v, v.normal ?? v)
      continue
    }
    for (let i = 2; i < f.length; i++) for (const v of [f[0], f[i - 1], f[i]]) vertex(v, f.cut, 1)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  if (carving) geometry.setAttribute('detail', new T.Float32BufferAttribute(detail, 3))
  else geometry.setAttribute('cut', new T.Float32BufferAttribute(cuts, 1))
  return geometry
}

function piece(faces, sculptures) {
  let volume = 0
  const center = new T.Vector3()
  for (const face of faces) {
    const a = face[0]
    for (let i = 2; i < face.length; i++) {
      const b = face[i - 1],
        c = face[i]
      const d = a.dot(b.clone().cross(c)) / 6
      volume += d
      center.addScaledVector(a, d).addScaledVector(b, d).addScaledVector(c, d)
    }
  }
  center.divideScalar(4 * volume)
  const hull = []
  for (const p of new Set(faces.flat())) {
    if (!hull.some((q) => q.distanceToSquared(p) < 0.0144)) hull.push(p)
  }
  const vertices = new Float32Array(hull.flatMap((p) => p.clone().sub(center).toArray()))
  const carvings = sculptures.map((faces) => (faces.length ? mesh(faces, true) : null))
  return { geometry: mesh(faces), carving: carvings[0], carvings, center, volume, vertices }
}

export function cutMarble(orb, coil) {
  let cut = 0
  function divide(faces, sculpture, depth) {
    const angle = ++cut * 2.4
    const normal = new T.Vector3(Math.cos(angle), Math.sin(angle), Math.sin(1.72 * angle)).normalize()
    const depths = faces.flat().map((p) => p.dot(normal))
    const fraction = 0.5 + 0.045 * Math.sin(angle * 3.6)
    const distance = T.MathUtils.lerp(Math.min(...depths), Math.max(...depths), fraction)
    const plane = new T.Plane(normal, -distance)
    const [a, b] = slice(faces, plane, true)
    const halves = sculpture.map((faces) => slice(faces, plane, false))
    const c = halves.map((pair) => pair[0]),
      d = halves.map((pair) => pair[1])
    if (depth === 1)
      return [
        [a, c],
        [b, d],
      ]
    return [...divide(a, c, depth - 1), ...divide(b, d, depth - 1)]
  }
  return divide(triangles(orb), [coil].flat().filter(Boolean).map(triangles), 2).map(
    ([faces, sculpture]) => ({
      ...piece(faces, sculpture),
      chips: divide(faces, sculpture, 1).map(([f, c]) => piece(f, c)),
    }),
  )
}
