import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { flame, wind } from './fire.js'
import { effect } from './graphics.js'
import { MarbleMirror } from './ice.js'
import { garden } from './garden.js'
import altar from './altar.webp'
import stone from './temple.webp'
import valley from './valley.webp'
import wings from './quetzal.webp'
import cathedral from './cathedral.webp'
import aurora from './aurora.webp'
import floe from './floe.webp'
import prism from './prism.webp'
import owl from './owl.webp'

const images = { altar, stone, valley, wings, cathedral, aurora, floe, prism, owl }
function texture() {
  const tex = new T.Texture()
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
export const art = Object.fromEntries(Object.keys(images).map((name) => [name, texture()]))
art.prism.wrapS = art.prism.wrapT = T.MirroredRepeatWrapping

async function load(name) {
  if (art[name].image) return
  const img = new Image()
  img.src = images[name]
  await img.decode()
  art[name].image = img
  art[name].needsUpdate = true
}
export function loadArt(game) {
  const names = game.glacier
    ? ['floe', 'prism', 'owl', game.stage >= 4 ? 'aurora' : 'cathedral']
    : ['altar', 'stone', 'valley', 'wings']
  return Promise.all(names.map(load))
}

function solid(parent, geo, mat, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(geo, mat)
  obj.position.set(x, y, z)
  obj.castShadow = obj.receiveShadow = true
  parent.add(obj)
  return obj
}

function sample(texture, w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(texture.image, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}

// Join the two reliefs around their silhouette, including gaps between feathers.
function carving(bird) {
  const owl = bird === art.owl
  const W = owl ? 400 : 320,
    H = owl ? 134 : 106,
    tex = sample(bird, W + 1, H + 1)
  const points = [],
    uv = [],
    faces = [],
    edges = new Map(),
    count = (W + 1) * (H + 1)
  for (let side = 0; side < 2; side++) {
    for (let j = 0; j <= H; j++) {
      for (let i = 0; i <= W; i++) {
        const x = (i / W - 0.5) * 530,
          y = ((owl ? 0.153 : 0.38) - j / H) * 174
        const k = j * (W + 1) + i,
          a = Math.abs(x) / 265
        const light = (tex[k * 4] + tex[k * 4 + 1]) / 510
        const crest = 13 * Math.exp(-a * 9) + a * a * 27 - 5 * Math.cos(y / 25)
        const ridge = 6 * Math.cos(0.064 * x - 0.062 * y * Math.sign(x)) * Math.sin(a * 3.14)
        const face = owl ? 24 * Math.exp(-((x / 28) ** 2 + ((y + 60) / 35) ** 2)) : 0
        points.push(x, y, crest + ridge + (side ? -9 : light * 6 + 2 + face))
        uv.push(i / W, 1 - j / H)
      }
    }
  }
  function edge(a, b) {
    const id = Math.min(a, b) * count + Math.max(a, b)
    if (edges.has(id)) edges.delete(id)
    else edges.set(id, [a, b])
  }
  function face(a, b, c) {
    if (tex[a * 4 + 3] + tex[b * 4 + 3] + tex[c * 4 + 3] < 405) return
    faces.push(a, b, c, c + count, b + count, a + count)
    edge(a, b)
    edge(b, c)
    edge(c, a)
  }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * (W + 1) + i
      face(k, k + W + 1, k + 1)
      face(k + 1, k + W + 1, k + W + 2)
    }
  const cap = faces.length
  for (const [a, b] of edges.values()) faces.push(b, a, a + count, b, a + count, b + count)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  g.addGroup(0, cap, 0)
  g.addGroup(cap, faces.length - cap, 1)
  g.computeVertexNormals()
  return g
}
export function launcher(m, owl) {
  const bird = owl ? art.owl : art.wings
  const group = new T.Group()
  const mat = new T.MeshStandardMaterial({
    map: bird,
    bumpMap: bird,
    bumpScale: 1.65,
    roughness: 0.4,
    metalness: 0.26,
    emissiveMap: bird,
    emissive: owl ? 0x959595 : 0x939393,
  })
  solid(group, carving(bird), [mat, m.bronze])
  if (owl) {
    solid(
      group,
      new T.TorusGeometry(32, 2.5, 12, 60, Math.PI * 1.3).rotateZ(-Math.PI * 1.15),
      m.gold,
      0,
      0,
      15,
    )
    solid(group, new T.TorusGeometry(14, 2, 12, 44), m.gold, 0, -117, 12)
    return group
  }
  for (const [y, r, z] of [
    [0, 32, 18],
    [-54, 12, 16],
  ]) {
    solid(group, new T.TorusGeometry(r, 3.2, 12, 64), m.bronze, 0, y, z)
    solid(group, new T.TorusGeometry(r - 0.9, 1.5, 10, 64), m.gold, 0, y, z + 2.8)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      const prong = solid(
        group,
        new RoundedBoxGeometry(4, 5, 5, 1, 1),
        i % 3 ? m.gold : m.jade,
        Math.cos(a) * r,
        y + Math.sin(a) * r,
        z + 3.6,
      )
      prong.rotation.z = a
    }
  }
  return group
}

export function railDistance(floor, w, centerY, rail, size, mission) {
  const { width, height, widthSegments: W, heightSegments: H } = floor.parameters
  // Distance from the nearest section of rail, in marble diameters.
  const spacing = new Float32Array(floor.attributes.position.count).fill(4)
  const sx = W / width,
    sy = H / height
  function clearFloor(p) {
    const x = W * 0.5 + (p.x - w / 2) * sx,
      y = H * 0.5 + (p.y - centerY) * sy
    for (let j = Math.max(0, Math.floor(y - size * 1.5 * sy)); j <= Math.min(H, y + size * 1.5 * sy); j++)
      for (
        let i = Math.max(0, Math.floor(x - size * 1.5 * sx));
        i <= Math.min(W, x + size * 1.5 * sx);
        i++
      ) {
        const k = j * (W + 1) + i
        spacing[k] = Math.min(spacing[k], Math.hypot((i - x) / sx, (j - y) / sy) / size)
      }
  }
  for (const path of [rail, rail.fork?.lower, mission?.rack]) {
    if (path) for (let d = 0; d < path.length; d += size * 0.15) clearFloor(path.at(d))
  }
  return spacing
}

function floorMesh(w, coverage, rail, size, mission) {
  const W = 242,
    H = 165
  const tex = sample(art.altar, W + 1, H + 1)
  const floor = new T.PlaneGeometry(w * 0.924, 993, W, H)
  const pos = floor.attributes.position
  const spacing = railDistance(floor, w, 481, rail, size, mission)
  const shades = []

  for (let j = 0; j <= H; j++)
    for (let i = 0; i <= W; i++) {
      const k = j * (W + 1) + i
      const u = (i / W - 0.5) * coverage + 0.5,
        v = j / H
      const sample = (j * (W + 1) + Math.round(u * W)) * 4
      const r = Math.hypot((u - 0.5) * 1.777, v - 0.38)
      const value = tex[sample] / 255
      const rim = 1 - T.MathUtils.smoothstep(r, 0.299, 0.316)
      const head = 1 - T.MathUtils.smoothstep(r, 0.12, 0.198)
      const snout = 7 * Math.exp(-((u - 0.5) ** 2 * 660 + (v - 0.4) ** 2 * 145))
      const z = rim * (3 + value * 2 + head * (6 + value * 1.3) + snout) + value * 0.95
      const clear = T.MathUtils.smoothstep(spacing[k], 0.63, 1.21)
      pos.setZ(k, z * clear)
      const edge = Math.min(i, W - i, j, H - j)
      const shade =
        (0.23 + 0.77 * T.MathUtils.smoothstep(spacing[k], 0.65, 1.05)) *
        (0.35 + 0.65 * T.MathUtils.smoothstep(edge, 1, 7))
      shades.push(shade, shade, shade)
    }
  floor.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
  floor.computeVertexNormals()
  return floor
}

export function world(scene, w, time, metals, rail, size, mission) {
  const coverage = Math.min(1, Math.max(0.47, w / 1480))
  art.valley.repeat.x = art.altar.repeat.x = coverage
  art.valley.offset.x = art.altar.offset.x = (1 - coverage) / 2
  scene.background = art.valley
  const light = new T.DirectionalLight(0xffe1af, 3.5)
  light.position.set(w * 0.5 - 825, 1080, 740)
  light.target.position.set(w * 0.5, 425, 0)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  const span = Math.max(w * 0.61, 640)
  Object.assign(light.shadow.camera, {
    near: 100,
    far: 3000,
    left: -span,
    right: span,
    top: span,
    bottom: -span,
  })
  light.shadow.normalBias = 0.94
  light.shadow.bias = -0.00012
  light.shadow.radius = 2
  scene.add(light, light.target, new T.HemisphereLight(0xfff4df, 0x9cbfdb, 0.72))
  const edge = new T.DirectionalLight(0xb4eaff, 1.45)
  edge.position.set(350, 500, 210)
  scene.add(edge)
  const altarMat = new T.MeshStandardMaterial({
    vertexColors: true,
    map: art.altar,
    bumpMap: art.altar,
    bumpScale: 1.6,
    metalness: 0.19,
    roughness: 0.38,
    color: 0xcad8cf,
    envMapIntensity: 0.52,
  })
  const mirror = new MarbleMirror(size)
  altarMat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, mirror.uniforms, {
      breeze: time, canopy: { value: wind }, dapple: effect('canopy'), wetStone: effect('layers'),
    })
    shader.fragmentShader = `
      uniform float breeze;
      uniform bool dapple,wetStone,floorReflections;
      uniform highp sampler3D canopy;
      uniform sampler2D mirrorMap;
      uniform mat4 reflected;
    ` + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec3 ground=cameraPosition-vViewPosition*mat3(viewMatrix);
        float patina=texture(canopy,vec3(ground.xy*.00062,.3)).r;
        float wet=smoothstep(.26,.71,patina+.19*texture2D(map,vMapUv).g);
        if(wetStone){
          roughnessFactor=mix(.57,.135,wet);
          diffuseColor.rgb*=1.14-.43*wet;
        }
      `)
      .replace('#include <opaque_fragment>', `
        if(dapple){
          vec2 uv=ground.xy*.00035+.003*vec2(sin(.54*breeze),cos(.86*breeze));
          float leaves=texture(canopy,vec3(uv,.2+.009*sin(.43*breeze))).r;
          leaves+=.42*texture(canopy,vec3(2.1*uv,.1+.014*sin(.81*breeze))).r;
          outgoingLight*=.61+.54*smoothstep(.39,.88,leaves);
        }
        if(floorReflections){
          vec4 clip=reflected*vec4(ground,1.);
          vec2 sampleAt=.5+.5*clip.xy/clip.w+.022*normal.xy;
          vec2 blur=vec2(.0013,.0036)*(2.-wet);
          vec3 glass=.4*texture2D(mirrorMap,sampleAt).rgb;
          glass+=.15*(texture2D(mirrorMap,sampleAt+blur).rgb+texture2D(mirrorMap,sampleAt-blur).rgb);
          blur.x*=-1.;
          glass+=.15*(texture2D(mirrorMap,sampleAt+blur).rgb+texture2D(mirrorMap,sampleAt-blur).rgb);
          outgoingLight+=glass*(.05+.26*wet)*smoothstep(.0,.14,texture2D(map,vMapUv).g);
        }
        #include <opaque_fragment>
      `)
  }
  const geometry = floorMesh(w, coverage, rail, size, mission)
  const floor = solid(scene, geometry, altarMat, w / 2, 369, -3)
  floor.castShadow = false
  art.stone.repeat.set(0.32, 0.32)
  art.stone.offset.set(0.45, 0.21)
  const blockMat = new T.MeshStandardMaterial({
    map: art.stone,
    bumpMap: art.stone,
    bumpScale: 4.8,
    roughness: 0.61,
    color: 0xd6cab3,
  })
  const stones = new T.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.06), blockMat, 160)
  stones.castShadow = stones.receiveShadow = true
  const dummy = new T.Object3D()
  let count = 0
  const place = (x, y, z, a, b, h, r = 0) => {
    dummy.position.set(x, y, z)
    dummy.scale.set(a, b, h)
    dummy.rotation.set(0, 0, r)
    dummy.updateMatrix()
    stones.setMatrixAt(count++, dummy.matrix)
  }
  // Leave clearance below the lowest part of the carved floor at z = -3.
  place(w * 0.5, 370, -71, w * 0.94, 984, 132)
  place(w * 0.5, 370, -145, w * 0.96, 1000, 38)
  place(w * 0.5, 370, -186, w * 0.92, 956, 70)
  const rows = Math.ceil(w / 85)
  for (let i = 0; i < rows; i++) {
    const x = w * (0.04 + ((i + 0.5) * 0.92) / rows),
      width = (w * 0.92) / rows
    place(x, 851, 1, width - 1, 44, 25 + 9 * Math.sin(i * 13), 0.014 * Math.sin(i))
    place(x, -109, 0, width - 1, 45, 27)
    place(x, -123, -58, width - 1, 60, 94)
    place(x, 858, -58, width - 1, 60, 94)
  }
  const lamps = []
  for (const side of [-1, 1]) {
    const x = w * (0.5 + side * (w < 1200 ? 0.449 : 0.425))
    for (let i = 0; i < 13; i++) {
      place(
        w * (0.5 + side * 0.466),
        820 - i * 76,
        0,
        w * 0.046,
        75,
        43 + 13 * Math.sin(i * 8),
        0.034 * Math.sin(i * 5),
      )
      place(w * (0.5 + side * 0.47), 820 - i * 76, -59, w * 0.053, 75, 85, 0.01 * Math.sin(i * 5))
    }
    if (w < 920) continue
    const y = 480
    place(x, y, 22, 94, 94, 58)
    place(x, y, 56, 83, 86, 24, 0.04)
    place(x, y, 72, 94, 94, 16)
    for (const [a, b, h, z, m] of [
      [37, 42, 8, 84, metals.bronze],
      [39, 36, 4, 90, metals.gold],
      [26, 36, 10, 97, blockMat],
      [26, 25, 34, 116, blockMat],
      [34, 27, 6, 133, metals.gold],
      [42, 32, 11, 140, metals.bronze],
      [44, 42, 12, 151, blockMat],
      [46, 44, 4, 159, metals.gold],
      [42, 42, 3, 161, metals.dark],
    ]) {
      solid(scene, new T.CylinderGeometry(a, b, h, 36), m, x, y, z).rotation.x = Math.PI / 2
    }
    for (const [r, z] of [
      [43, 157],
      [43, 145],
      [25, 106],
      [34, 91],
    ]) {
      solid(scene, new T.TorusGeometry(r, 2.25, 8, 56), metals.gold, x, y, z)
    }
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8
      for (const [r, z, m, h] of [
        [44, 151, metals.gold, 8],
        [26, 117, k % 2 ? metals.bronze : metals.gold, 22],
      ]) {
        solid(
          scene,
          new RoundedBoxGeometry(4, 10, h, 1, 1.2),
          m,
          x + r * Math.cos(a),
          y + r * Math.sin(a),
          z,
        ).rotation.z = a
      }
    }
    const coals = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 1),
      new T.MeshStandardMaterial({ color: 0x290904, roughness: 0.94, emissive: 0x671300 }),
      48,
    )
    for (let k = 0; k < 48; k++) {
      const a = k * 2.39996,
        r = 5.2 * Math.sqrt(k)
      dummy.position.set(x + Math.cos(a) * r, y + Math.sin(a) * r, 163 + 4 * Math.cos(k * 4.7))
      dummy.rotation.set(k * 0.6, k * 0.8, a)
      dummy.scale.set(7, 6, 6)
      dummy.updateMatrix()
      coals.setMatrixAt(k, dummy.matrix)
    }
    const fire = flame(time, side * 4)
    fire.position.set(x, y, 160)
    fire.scale.set(43, 43, 54)
    const lamp = new T.PointLight(0xff6409, 7500, 312, 1.72)
    lamp.position.set(x, y, 192)
    scene.add(fire, lamp, coals)
    lamps.push(lamp)
  }
  stones.count = count
  scene.add(stones)
  const foliage = garden(scene, w)
  return { lamps, floor, mirror, foliage }
}
