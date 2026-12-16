import * as T from 'three'

// Folded blades with a sunlit rib and alternating lateral veins.
export function garden(scene, w) {
  let seed = 254
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pos = [],
    colors = [],
    indices = []
  function blade(x, y, z, a, length, width, up, curve, tint, petal) {
    const c = Math.cos(a),
      s = Math.sin(a),
      base = pos.length / 3
    const n = petal ? 10 : 16
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        half = width * Math.sin(u * Math.PI) ** (petal ? 0.46 : 0.76) * (petal ? u * 1.5 : 1)
      const d = length * (u + curve * Math.sin(u * Math.PI) * 0.12)
      const height = z + length * (u * up + Math.sin(u * Math.PI) * curve)
      for (let j = -3; j <= 3; j++) {
        const f = j / 3,
          across = half * f
        pos.push(
          x + d * c - across * s,
          y + d * s + across * c,
          height -
            half * (0.39 * Math.abs(f) + 0.12 * f * Math.sin(5 * u + a) + 0.035 * Math.cos(i * Math.PI)),
        )
        const col = tint
          .clone()
          .multiplyScalar((0.34 + u * 0.8) * (j === 0 ? 1.52 : 0.96) * (i % 2 ? 0.84 : 1.08))
        colors.push(col.r, col.g, col.b)
        if (i === n || j === 3) continue
        const k = base + i * 7 + j + 3
        indices.push(k, k + 7, k + 1, k + 1, k + 7, k + 8)
      }
    }
  }
  function rosette(x, y, z, r, flower = false) {
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4 + random() * 0.38
      const length = r * (0.56 + random() * 0.57)
      const tint = new T.Color().setHSL(
        0.2 + random() * 0.084,
        0.54 + random() * 0.37,
        0.042 + 0.096 * random(),
      )
      blade(
        x,
        y,
        z,
        a,
        length,
        0.09 * length + random() * 0.12 * length,
        random() * 0.56 - 0.17,
        0.24 + random() * 0.25,
        tint,
      )
    }
    if (flower) {
      for (let i = 0; i < 13; i++) {
        const red = new T.Color(i % 2 ? 0xe5101b : 0x9f0618)
        blade(
          x,
          y,
          z + r * 0.32,
          i * 2.4,
          r * (0.22 + random() * 0.26),
          r * 0.116,
          0.5 + i * 0.1,
          0.32,
          red,
          true,
        )
      }
    }
  }
  for (const side of [-1, 1]) {
    const edge = w * (0.5 + side * 0.469)
    for (let k = 0; k < 35; k++) {
      const y = random() * 935 - 80
      rosette(edge + random() * 19 * side, y, 18, 5 + random() * 18)
    }
    for (let k = 0; k < 11; k++) rosette(random() * w * 0.87 + w * 0.06, 848, 13, 16 + random() * 45)
    if (w < 810) continue
    for (const [x, y, z, r, bloom] of [
      [0.416, 60, 20, 78, true],
      [0.412, -22, 18, 115, false],
      [0.47, 747, 23, 103, false],
      [0.46, 586, 26, 81, true],
      [0.445, 319, 15, 55, false],
      [0.41, 809, 20, 64, false],
    ]) {
      rosette(w * (0.5 + side * x), y + random() * 28, z, r, bloom)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const leaves = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.32,
      envMapIntensity: 0.36,
    }),
  )
  leaves.castShadow = leaves.receiveShadow = true
  scene.add(leaves)
}
