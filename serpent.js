import * as T from 'three'

// Sweep elliptical sections along a spatial spine. The sections taper to a
// point at feather tips and the two sides of the head have mirrored details.
export function serpent() {
  const positions = [],
    details = [],
    index = []
  const V = T.Vector3
  function sweep(points, radii, tone = 1, depth = 1, segments = 10, sides = 8) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new V(...p)))
    const first = positions.length / 3
    const front = new V(0, 0, 1)
    for (let i = 0; i <= segments; i++) {
      const t = i / segments,
        center = curve.getPoint(t),
        tangent = curve.getTangent(t)
      const up = new V().crossVectors(front, tangent).normalize()
      front.crossVectors(tangent, up).normalize()
      const k = t * (radii.length - 1),
        l = Math.min(Math.floor(k), radii.length - 2)
      const r = Math.max(0.0003, T.MathUtils.lerp(radii[l], radii[l + 1], k - l))
      for (let j = 0; j < sides; j++) {
        const a = (j * 2 * Math.PI) / sides
        const v = center
          .clone()
          .addScaledVector(up, r * Math.cos(a))
          .addScaledVector(front, r * depth * Math.sin(a))
        positions.push(v.x, v.y, v.z)
        details.push(tone, t, Math.sin(a))
        if (i) {
          const b = first + i * sides,
            u = b + j,
            w = b + ((j + 1) % sides)
          index.push(u - sides, w - sides, w, w, u, u - sides)
        }
      }
    }
  }
  // The neck turns toward the viewer, the body dives behind it and the
  // narrowing tail returns through the lower loop.
  const spine = [
    [0.14, 0.34, 0.19],
    [-0.03, 0.365, 0.135],
    [-0.245, 0.305, 0.04],
    [-0.395, 0.16, -0.105],
    [-0.415, 0.025, -0.21],
    [-0.34, -0.07, -0.26],
    [-0.145, -0.09, -0.225],
    [0.12, -0.075, -0.075],
    [0.32, -0.12, 0.13],
    [0.392, -0.27, 0.2],
    [0.296, -0.43, 0.16],
    [0.095, -0.525, 0.04],
    [-0.13, -0.505, -0.115],
    [-0.26, -0.394, -0.19],
    [-0.21, -0.293, -0.12],
    [-0.066, -0.29, 0.005],
    [-0.012, -0.369, 0.11],
    [-0.082, -0.41, 0.16],
    [-0.145, -0.374, 0.15],
  ]
  const widths = [
    0.035, 0.103, 0.121, 0.143, 0.142, 0.138, 0.13, 0.124, 0.102, 0.088, 0.075, 0.062, 0.052, 0.05, 0.045,
    0.038, 0.027, 0.016, 0,
  ]
  sweep(spine, widths, 0.89, 1, 74, 14)
  const path = new T.CatmullRomCurve3(spine.map((p) => new V(...p)))
  for (let k = 1; k <= 26; k++) {
    const u = 0.045 + k * 0.027
    const p = path.getPoint(u),
      tangent = path.getTangent(u),
      out = new V(-tangent.y, tangent.x, 0).normalize()
    if (u < 0.295) out.negate()
    const radius = widths[Math.round(u * (widths.length - 1))] * 0.92
    const point = (a, b, c) =>
      p
        .clone()
        .addScaledVector(tangent, radius * a)
        .addScaledVector(out, radius * b)
        .add(new V(0, 0, radius * c))
        .toArray()
    const h = k % 3 === 0 ? 2.04 : 1.83
    sweep(
      [point(-0.4, 0.44, 0), point(0.18, 1.19, 0), point(1, h - 0.28, 0), point(1.62, h, 0)],
      [0, radius * 0.34, radius * 0.19, 0],
      1.35,
      0.47,
      7,
      6,
    )
    for (const sign of [-1, 1]) {
      sweep(
        [
          point(-0.54, 0.14, sign * 0.44),
          point(0.18, 0.42, sign * 0.92),
          point(0.94, 0.76, sign * 0.87),
          point(1.64, 1.02, sign * 0.61),
        ],
        [0, radius * 0.39, radius * 0.27, 0],
        k % 2 ? 1.08 : 1.28,
        0.36,
        7,
        6,
      )
    }
  }
  // Skull, snout, nostrils, open jaw and a pair of swept horns.
  sweep(
    [
      [-0.077, 0.36, 0.16],
      [0.089, 0.356, 0.21],
      [0.22, 0.34, 0.22],
      [0.339, 0.302, 0.225],
      [0.416, 0.307, 0.225],
      [0.45, 0.275, 0.225],
    ],
    [0, 0.128, 0.113, 0.059, 0.055, 0],
    1,
    1,
    24,
    14,
  )
  sweep(
    [
      [0.094, 0.3, 0.204],
      [0.19, 0.249, 0.224],
      [0.26, 0.163, 0.225],
      [0.335, 0.147, 0.225],
      [0.378, 0.183, 0.225],
    ],
    [0, 0.058, 0.031, 0.021, 0],
    1.24,
    1.66,
  )
  for (const s of [-1, 1]) {
    const z = (a) => 0.22 + s * a
    sweep(
      [
        [0.097, 0.389, z(0.041)],
        [0.024, 0.499, z(0.105)],
        [-0.098, 0.541, z(0.156)],
        [-0.173, 0.605, z(0.184)],
      ],
      [0, 0.044, 0.021, 0],
      1.65,
      0.8,
    )
    for (let j = 0; j < 4; j++) {
      const y = 0.48 - 0.066 * j
      sweep(
        [
          [0.155, 0.376 - 0.038 * j, z(0.049)],
          [0.026, y - 0.047, z(0.086)],
          [-0.065, y, z(0.138)],
          [-0.19 - 0.021 * j, y + 0.022, z(0.17)],
        ],
        [0, 0.057, 0.033, 0],
        1.22 + j * 0.095,
        0.45,
        9,
      )
    }
    sweep(
      [
        [0.116, 0.38, z(0.086)],
        [0.198, 0.367, z(0.107)],
        [0.254, 0.348, z(0.092)],
        [0.301, 0.356, z(0.061)],
      ],
      [0, 0.025, 0.019, 0],
      1.65,
    )
    sweep(
      [
        [0.155, 0.353, z(0.107)],
        [0.21, 0.337, z(0.113)],
        [0.269, 0.343, z(0.093)],
      ],
      [0, 0.03, 0],
      0.035,
      0.62,
    )
    sweep(
      [
        [0.183, 0.341, z(0.13)],
        [0.215, 0.339, z(0.13)],
        [0.247, 0.34, z(0.114)],
      ],
      [0, 0.014, 0],
      3,
    )
    sweep(
      [
        [0.38, 0.311, z(0.051)],
        [0.399, 0.313, z(0.054)],
        [0.416, 0.308, z(0.046)],
      ],
      [0, 0.013, 0],
      0.03,
    )
    for (const x of [0.287, 0.332, 0.388]) {
      sweep(
        [
          [x, 0.28, z(0.027)],
          [x, 0.248, z(0.031)],
          [x - 0.017, x > 0.38 ? 0.185 : 0.209, z(0.034)],
        ],
        [0, 0.014, 0],
        2.4,
        1,
        5,
        6,
      )
    }
  }
  // Tiny suspended bubbles give a second depth cue when the coil turns.
  for (let i = 1; i <= 32; i++) {
    const a = i * 2.39996,
      z = 0.65 * (i / 16.5 - 1),
      r = Math.sqrt(0.45 - z * z)
    const x = Math.cos(a) * r,
      y = Math.sin(a) * r,
      b = i % 5 ? 0.009 : 0.022
    sweep(
      [
        [x - b, y, z],
        [x, y, z],
        [x + b, y, z],
      ],
      [0, 0.86 * b, b, 0.86 * b, 0],
      4,
      1,
      6,
      8,
    )
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('detail', new T.Float32BufferAttribute(details, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
