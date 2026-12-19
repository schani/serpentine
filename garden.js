import * as T from 'three'
import { effect } from './graphics.js'

const step = 1 / 120

function gust(x) {
  const i = Math.floor(x)
  const t = x - i
  return T.MathUtils.lerp(noise(i), noise(i + 1), t * t * (3 - 2 * t))
}

function noise(i) {
  const h = Math.imul(i ^ 0x5bd1e995, 0x45d9f3b)
  return Math.imul(h ^ (h >>> 16), 0x45d9f3b) / 2147483648
}

// Two damped angular springs per blade. Wind travels across the board,
// loading neighboring blades together, with shorter blades responding first.
export class Foliage {
  constructor(blades) {
    this.blades = blades.map(({ x, y, c, s, length, width, petal }) => ({
      c,
      s,
      delay: (x + length * c * 0.65 + 0.28 * y) / 520,
      offset: (y + length * s * 0.65) / 92,
      flex: (petal ? 0.025 : 0.09) * Math.min(1.25, length / 88) * (0.54 + (3 * width) / length),
      rate: (petal ? 24 : 6) + 260 / (length + 12),
      pitch: 0,
      yaw: 0,
      pitchSpeed: 0,
      yawSpeed: 0,
    }))
    this.time = this.remaining = 0
    this.motion = new T.DataTexture(
      new Float32Array(4 * blades.length),
      blades.length,
      1,
      T.RGBAFormat,
      T.FloatType,
    )
    this.motion.needsUpdate = true
  }
  update(dt) {
    this.remaining += Math.min(dt, 0.1)
    if (this.remaining < step) return
    while (this.remaining >= step) {
      this.remaining -= step
      this.time += step
      for (const b of this.blades) {
        const t = this.time - b.delay
        const flow = 0.32 + 0.78 * gust(t * 1.2) + 0.3 * gust(t * 4.2 + b.offset)
        const cross = 0.52 * gust(t * 1.7 + 43) + 0.24 * gust(t * 5.6 - b.offset)
        const load = b.flex * Math.hypot(flow, cross)
        const lift = load * (b.c * flow + b.s * cross) * 0.63
        const sway = load * (b.c * cross - b.s * flow)
        const k = b.rate * b.rate
        const damping = 0.86 * b.rate
        b.pitchSpeed += (k * (lift - b.pitch) - damping * b.pitchSpeed) * step
        b.yawSpeed += (k * (sway - b.yaw) - damping * b.yawSpeed) * step
        b.pitch += step * b.pitchSpeed
        b.yaw += step * b.yawSpeed
      }
    }
    const data = this.motion.image.data
    let i = 0
    for (const b of this.blades) {
      data[i++] = b.s * b.pitch
      data[i++] = -b.c * b.pitch
      data[i++] = b.yaw
      i++
    }
    this.motion.needsUpdate = true
  }
}

function animate(leaves, blades, roots, reach) {
  const foliage = new Foliage(blades)
  leaves.geometry.setAttribute('root', new T.Float32BufferAttribute(roots, 4))
  leaves.geometry.setAttribute('reach', new T.Float32BufferAttribute(reach, 1))
  leaves.geometry.addEventListener('dispose', () => foliage.motion.dispose())
  const bend = (shader) => {
    shader.uniforms.motion = { value: foliage.motion }
    shader.uniforms.moving = effect('foliage')
    shader.vertexShader =
      `
      attribute vec4 root;
      attribute float reach;
      uniform highp sampler2D motion;
      uniform bool moving;
      vec3 bend(vec3 v, float weight) {
        if(!moving)return v;
        vec3 q=texelFetch(motion,ivec2(int(root.w),0),0).xyz*weight*.5;
        return v+2.*cross(q,v+cross(q,v))/(1.+dot(q,q));
      }
    ` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
        #include <beginnormal_vertex>
        objectNormal=bend(objectNormal,1.65*reach);
      `,
        )
        .replace(
          '#include <begin_vertex>',
          `
        vec3 transformed=root.xyz+bend(position-root.xyz,reach);
      `,
        )
  }
  leaves.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  leaves.material.onBeforeCompile = leaves.customDepthMaterial.onBeforeCompile = bend
  return foliage
}

// Folded blades with a sunlit rib and alternating lateral veins.
export function garden(scene, w) {
  let seed = 254
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pos = [],
    colors = [],
    roots = [],
    reach = [],
    blades = [],
    indices = []
  function blade(x, y, z, a, length, width, up, curve, tint, petal) {
    const c = Math.cos(a),
      s = Math.sin(a),
      base = pos.length / 3
    blades.push({ x, y, c, s, length, width, petal })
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
        roots.push(x, y, z, blades.length - 1)
        reach.push(u)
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
  return animate(leaves, blades, roots, reach)
}
