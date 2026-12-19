import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { art, railDistance } from './world.js'
import { iceSurface, iceSlabs, MarbleMirror } from './ice.js'
import { seracs } from './seracs.js'
import { moulin } from './moulin.js'
import { driftClock } from './atmosphere.js'

const smooth = T.MathUtils.smoothstep
function solid(parent, geo, mat, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(geo, mat)
  obj.position.set(x, y, z)
  obj.receiveShadow = obj.castShadow = true
  parent.add(obj)
  return obj
}

function snow(scene, time, w, random) {
  const points = []
  for (let i = 0; i < 1100; i++) points.push(random() * w, random() * 1270 - 520, random() * 640)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const mat = new T.ShaderMaterial({
    uniforms: { clock: driftClock(time) },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float clock;
      varying float light;
      void main(){
        vec3 p=position;
        float f=fract(p.x*.123);
        p.z=mod(p.z-clock*(24.+45.*f),640.);
        p.x+=sin(clock*.73+p.y)*18.+sin(.013*p.z)*34.;
        p.y+=cos(clock*.57+position.z)*14.;
        vec4 v=modelViewMatrix*vec4(p,1.);
        light=smoothstep(10.,60.,p.z)*(.59+.28*sin(clock*2.+p.x));
        gl_PointSize=clamp((2100.+f*f*5600.)/(-v.z),1.,11.);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      varying float light;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.9,.98,1.,light*(1.-smoothstep(.08,.51,r)));
      }`,
  })
  const flakes = new T.Points(g, mat)
  flakes.renderOrder = 4
  scene.add(flakes)
  return flakes
}

// The base joins the elevated plateaus under the gates and the spires.
function sheet(scene, game, uniforms, random) {
  const { width: w, size: s, rail, mission } = game
  const W = 252,
    H = 165,
    span = w * 0.942,
    depth = 877,
    center = 477
  const geo = new T.PlaneGeometry(span, depth, W, H)
  const dist = railDistance(geo, w, center, rail, s, mission)
  const pos = geo.attributes.position
  const tint = [],
    rim = []
  const pit = rail.at(rail.length)
  const source = rail.at(0)
  const supports = [...(mission?.generators ?? [])]
  if (mission?.rack) supports.push(mission.rack.at(0), mission.rack.at(mission.rack.length))
  const basin = game.basin
  const base = -s * 1.95

  for (let j = 0; j <= H; j++)
    for (let i = 0; i <= W; i++) {
      const k = j * (W + 1) + i,
        x = pos.getX(k),
        y = pos.getY(k)
      const dx = Math.min(i, W - i) / W,
        dy = Math.min(j, H - j) / H
      const edge = Math.min(dx * span, dy * depth)
      const a =
        Math.sin(0.027 * x + 0.015 * y) +
        Math.cos(0.039 * y - 0.008 * x) +
        0.45 * Math.sin(0.077 * x - 0.034 * y)
      const corner = smooth(Math.hypot(x / span, y / depth), 0.52, 0.74)
      const loose = smooth(dist[k], 0.8, 1.45)
      const dent = (15 + 7 * a + random() * 5 + corner * span * 0.139) * loose
      const X = x - Math.sign(x) * dent * (1 - smooth(dx, 0, 0.2))
      const Y = y - Math.sign(y) * dent * (1 - smooth(dy, 0, 0.25))
      const d =
        Math.hypot((X + w / 2 - pit.x) / basin.x, (center - Y - pit.y) / basin.y) +
        a * 0.026 +
        0.023 * (random() - 0.5)
      const foot = smooth(dist[k], 0.79, 1.17)
      const crown = 1 - smooth(edge, 1, 15)
      let height = s * (-1.72 + 0.123 * a + 0.21 * foot - 0.13 * crown)
      for (const p of supports) {
        const distance = Math.hypot(X + w / 2 - p.x, center - Y - p.y) / s
        height = T.MathUtils.lerp(0.018 * s, height, smooth(distance, 1, 1.36 + 0.07 * a))
      }
      const lip = (0.24 + 0.043 * a + random() * 0.047 + (0.16 * (Y - center + pit.y)) / basin.y) * s
      const inlet = Math.hypot(X + w / 2 - source.x, center - Y - source.y) / s
      const ledge = T.MathUtils.lerp(
        s * (-1.18 + 1.195 * smooth(inlet, 0.2, 1.03)),
        height,
        smooth(inlet, 1.14, 1.82 + 0.12 * a),
      )
      const Z = T.MathUtils.lerp(
        base,
        T.MathUtils.lerp(lip, ledge, smooth(d, 1.06, 1.29)),
        smooth(d, 0.72, 0.993),
      )
      pos.setXYZ(k, X, Y, Z - base)
      const shade = (0.34 + 0.26 * foot + 0.07 * a) * (0.72 + smooth(Z / s, -1.25, 0))
      const snow =
        crown * (0.6 + random() * 0.62) + (1 - smooth(Math.abs(d - 1.01), 0.01, 0.13)) * (0.5 + random())
      tint.push(shade + snow * 2.9, shade + snow * 1.32, shade + snow * 0.84)
    }
  geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  geo.computeVertexNormals()
  const floor = solid(scene, geo, iceSurface(art.floe, uniforms), w / 2, 850 - center, base)
  for (let i = 0; i < W; i++) rim.push(i)
  for (let j = 0; j < H; j++) rim.push(j * (W + 1) + W)
  for (let i = W; i > 0; i--) rim.push(H * (W + 1) + i)
  for (let j = H; j > 0; j--) rim.push(j * (W + 1))
  const shell = new T.PlaneGeometry(1, 1, rim.length, 4)
  const colors = []
  for (let i = 0; i <= rim.length; i++) {
    const k = rim[i % rim.length]
    const x = pos.getX(k),
      y = pos.getY(k),
      z = pos.getZ(k) + base
    const a = 0.5 + 0.4 * Math.sin(0.156 * i) + 0.1 * random()
    for (let j = 0; j <= 4; j++) {
      const n = j * (rim.length + 1) + i
      const scale = [1, 1.013, 0.964 + a * 0.05, 0.83 + 0.07 * a, 0][j]
      shell.attributes.position.setXYZ(
        n,
        x * scale,
        y * scale,
        [z, z - 11, -98 - 45 * a, -178 - 75 * a, -255][j],
      )
      shell.attributes.uv.setXY(n, 0.5 + 0.48 * Math.sin(i * 0.019), 1 - j * 0.23)
    }
  }
  for (const c of [2.1, 1.32, 1, 0.51, 0.22]) for (let i = 0; i <= rim.length; i++) colors.push(c, c, c)
  shell.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  shell.computeVertexNormals()
  solid(scene, shell, iceSurface(art.floe, uniforms, true), w / 2, 850 - center)
  const clearance = (x, y) => {
    const i = T.MathUtils.clamp(Math.round((0.5 + (x - w / 2) / span) * W), 0, W)
    const j = T.MathUtils.clamp(Math.round((0.5 + (850 - center - y) / depth) * H), 0, H)
    const pool = Math.hypot((x - pit.x) / basin.x, (850 - y - pit.y) / basin.y)
    return Math.min(dist[i + j * (W + 1)], pool, Math.hypot(x - source.x, 850 - y - source.y) / s)
  }
  const { geometry, boundaries, drips } = seracs(game, clearance, random)
  const slabs = solid(scene, geometry, iceSlabs(uniforms, boundaries))
  floor.attach(slabs)
  return { floor, drips }
}

function icicleBanks(scene, game, drips, random) {
  const { size: s, rail } = game
  const icicles = []
  function icicle(x, y, z, r, h, dx, dy) {
    const taper = [
      new T.Vector2(0.004 * s, -h),
      new T.Vector2(r * 0.26, -h * 0.71),
      new T.Vector2(r * 0.45, -h * 0.4),
      new T.Vector2(r * 0.61, -h * 0.19),
      new T.Vector2(r * 0.83, -h * 0.066),
      new T.Vector2(r * 1.34, 0),
      new T.Vector2(0, r * 0.56),
    ]
    const drop = new T.LatheGeometry(taper, 8).rotateX(Math.PI / 2)
    const { position, uv } = drop.attributes
    for (let i = 0; i < position.count; i++) {
      const v = uv.getY(i)
      const curl = smooth(v, 0.57, 1) * r * 2.22
      const scale = 0.92 + 0.14 * Math.sin(6 * Math.PI * uv.getX(i) + z + v * 9)
      position.setXYZ(
        i,
        position.getX(i) * scale + dx * curl,
        position.getY(i) * scale + dy * curl,
        position.getZ(i),
      )
    }
    drop.computeVertexNormals()
    icicles.push(drop.translate(x, y, z))
  }
  for (const {
    point: { x, y, z },
    inward,
  } of drips) {
    const radius = s * (0.04 + 0.107 * random())
    icicle(x, y, z + 2, radius, 5 + radius * (4 + 19 * random() ** 2), inward.x, inward.y)
  }
  const pit = rail.at(rail.length)
  for (const path of [rail, rail.fork?.lower, game.mission?.rack]) {
    if (!path) continue
    for (let d = s * 1.2; d < path.length - s * 1.5; d += s * (1.3 + random() * 2.8)) {
      const side = random() < 0.5 ? -1 : 1
      const count = 4 + Math.floor(9 * random())
      for (let i = 0; i < count; i++) {
        const along = d + (0.108 * i + 0.036 * random()) * s
        const { x, y, angle } = path.at(along)
        const offset = side * s * (0.965 + random() * 0.046)
        const h = s * (0.29 + random() ** 2 * 1.76)
        const r = s * (0.048 + random() * 0.096)
        const X = x - Math.sin(angle) * offset,
          Y = y + Math.cos(angle) * offset
        if (
          Math.hypot((X - pit.x) / game.basin.x, (Y - pit.y) / game.basin.y) < 1.21 ||
          along > path.length - (path === rail ? game.basin.x : 0) - s
        )
          continue
        icicle(
          X,
          850 - Y,
          s * (0.24 + 0.12 * random()),
          r,
          h,
          side * Math.sin(angle),
          side * Math.cos(angle),
        )
      }
    }
  }
  const drops = new T.MeshStandardMaterial({
    map: art.prism,
    roughness: 0.14,
    envMapIntensity: 1.8,
  })
  drops.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec3 vein=texture2D(map,vMapUv*vec2(.061,.56)).rgb;
      vec3 refracted=texture2D(map,vec2(.18*vMapUv.x,.62*vMapUv.y)+.052*normalize(vNormal).xy).rgb;
      float rim=pow(max(0.,1.-abs(dot(normalize(vNormal),normalize(vViewPosition)))),2.);
      float root=smoothstep(.58,.92,vMapUv.y);
      diffuseColor.rgb=vec3(.038,.086,.14)+vein*.66+refracted*.4+vec3(.27,.34,.36)*root;
      totalEmissiveRadiance=(vec3(.021,.057,.092)+refracted*.25+rim*vec3(.43,.62,.74))*(.8+.58*vein.b);
    `,
    )
  }
  solid(scene, mergeGeometries(icicles), drops)
}

export function glacier(scene, game, time, sky) {
  let seed = 342 + game.stage
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const w = game.width
  const night = [0, 0.16, 0.04, 0.34, 0.76, 1][game.stage]
  sky.repeat.x = Math.min(1, Math.max(0.47, w / 1480))
  sky.offset.x = (1 - sky.repeat.x) / 2
  scene.background = sky
  const sun = new T.DirectionalLight(night > 0.5 ? 0x93ccff : 0xfff6ec, 2.8 - night * 1.6)
  sun.position.set(w / 2 + (night > 0.5 ? 740 : -740), 1110, 829)
  sun.target.position.set(w / 2, 425, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const span = Math.max(630, w * 0.605)
  Object.assign(sun.shadow.camera, {
    near: 65,
    far: 3000,
    left: -span,
    right: span,
    top: span,
    bottom: -span,
  })
  sun.shadow.normalBias = 0.89
  sun.shadow.bias = -0.00013
  sun.shadow.radius = 2
  const rim = new T.DirectionalLight(night > 0.5 ? 0xb894ff : 0x77defe, 1.18)
  rim.position.set(846, 249, 156)
  scene.add(sun, sun.target, rim, new T.HemisphereLight(0xcdedff, 0x287fb2, 1.15))
  const mirror = new MarbleMirror(game.size, sky, art.prism, time, night)
  const { floor, drips } = sheet(scene, game, mirror.uniforms, random)
  icicleBanks(scene, game, drips, random)
  const flakes = snow(scene, time, w, random)
  return { floor, lamps: [], mirror, flakes }
}

export function iceGate(m, end, game, optics) {
  const { rail, size: s, stage } = game
  const group = new T.Group()
  const p = rail.at(end ? rail.length : 0)
  group.position.set(p.x, 850 - p.y, 0)
  const R = s * 1.02
  const advance = moulin(group, end ? game.basin : new T.Vector2(R, R), s, optics, end)
  const light = new T.PointLight(end ? 0x149eff : 0x5dfcf9, 3600, s * 3.7, 1.72)
  light.position.set(0, 0, s * 0.76)
  group.add(light)
  if (end) return { group, light, advance }
  group.rotation.z = Math.PI / 2 - p.angle
  const gap = Math.asin((0.46 * s) / R)
  const arc = (r, h, z, mat) => {
    const band = new T.TorusGeometry(r, h, 10, 104, 2 * Math.PI - 2 * gap)
    band.rotateZ(-Math.PI / 2 + gap)
    const v = band.attributes.position
    for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) + 0.16 * v.getY(i))
    band.computeVertexNormals()
    solid(group, band, mat, 0, 0, z)
  }
  const ice = new T.MeshPhysicalMaterial({
    map: art.floe,
    clearcoat: 1,
    roughness: 0.16,
    emissive: 0x1b547b,
    metalness: 0.12,
    color: 0xb1edff,
    envMapIntensity: 1.42,
  })
  arc(R, s * 0.18, s * 0.025, ice)
  arc(R + s * 0.14, s * 0.05, s * 0.11, m.bronze)
  arc(R + s * 0.11, s * 0.022, s * 0.166, m.gold)
  arc(R - s * 0.08, s * 0.026, s * 0.186, m.gold)
  const blades = []
  for (let i = 0; i < 39; i++) {
    const a = gap + 0.07 + (i * (2 * Math.PI - 2 * gap - 0.14)) / 38
    const h = s * (0.08 + 0.055 * Math.sin(3.1 * i) + 0.13 * Math.cos(1.63 * i) ** 2)
    const g = new T.OctahedronGeometry(1).scale(0.076 * s, 0.152 * s, h)
    g.rotateX(0.58)
      .translate(0, -R - 0.02 * s, 0.12 * s - 0.15 * R * Math.cos(a))
      .rotateZ(a)
    blades.push(g)
  }
  solid(group, mergeGeometries(blades), m.gold)
  if (!stage) return { group, light, advance }
  const arch = new T.TorusGeometry(0.82 * s, 0.235 * s, 10, 52, Math.PI).rotateX(1.27)
  solid(group, arch, ice, 0, 0.18 * s, 0.11 * s)
  for (const r of [0.61, 0.95])
    solid(
      group,
      new T.TorusGeometry(s * r, s * 0.042, 9, 48, Math.PI).rotateX(1.27),
      m.gold,
      0,
      0.03 * s,
      0.11 * s,
    )
  const peaks = []
  for (let i = 0; i < 21; i++) {
    const x = (i - 10) / 10
    const h = s * (1.25 - 0.42 * x * x + 0.65 * Math.cos(7.5 * i) ** 4)
    peaks.push(
      new T.ConeGeometry(s * 0.24, h, 5)
        .rotateX(1.57)
        .translate(0, 0, h / 2)
        .rotateY(0.32 * x)
        .translate(0.93 * s * x, s * (0.55 - 0.32 * x * x), 0),
    )
  }
  solid(group, mergeGeometries(peaks), ice)
  return { group, light, advance }
}
