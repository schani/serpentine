import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { track } from './materials.js'

function add(parent, obj, x = 0, y = 0, z = 0) {
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}
const mesh = (parent, geo, material, ...xyz) => add(parent, new T.Mesh(geo, material), ...xyz)
const ring = (parent, r, w, z, mat) => mesh(parent, new T.TorusGeometry(r, w, 8, 48), mat, 0, 0, z)
const seat = (parent, r, z, mat) =>
  mesh(parent, new T.CylinderGeometry(r, r * 1.04, z, 40).rotateX(Math.PI / 2), mat, 0, 0, z / 2)
const box = (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.22)
const glow = (color) => new T.MeshBasicMaterial({ color })
function wheel(parent, count, r, geo, mat, z) {
  const spokes = []
  for (let i = 0; i < count; i++)
    spokes.push(
      geo
        .clone()
        .translate(0, r, 0)
        .rotateZ((i * 2 * Math.PI) / count),
    )
  return mesh(parent, mergeGeometries(spokes), mat, 0, 0, z)
}
function binding() {
  const links = []
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const link = new T.TorusGeometry(0.197, 0.077, 6, 14)
      link.scale(1.38, 0.74, 1)
      link.rotateX(i % 2 ? 0.68 : -0.68)
      link.translate(0, 1.047, 0)
      link.rotateZ((i * Math.PI) / 8)
      link.rotateY(sign * 0.79)
      links.push(link)
    }
  }
  return mergeGeometries(links)
}

export function machinery(scene, game, metals, stone, lava, halo, scenery) {
  const { size: s, mission: m, rail } = game
  const { dark, gold, jade, bronze } = metals
  const hot = glow(game.glacier ? 0xaffbff : 0xffd367)
  const coreMaterial = game.glacier
    ? new T.MeshPhysicalMaterial({
        map: stone,
        emissive: 0x1adfff,
        emissiveMap: stone,
        clearcoat: 1,
        metalness: 0.21,
        roughness: 0.16,
        flatShading: true,
        envMapIntensity: 2.3,
      })
    : lava
  const mount = (p, z = 0) => {
    const g = add(scene, new T.Group(), p.x, 850 - p.y, z)
    g.scale.setScalar(s)
    return g
  }
  const extra = rail.fork ? track(rail.fork.lower, s, stone, scenery) : null
  const tracks = extra ? [extra] : []
  if (extra) scene.add(extra.mesh)
  if (m.rack) {
    const rack = track(m.rack, s, stone, scenery)
    tracks.push(rack)
    scene.add(rack.mesh)
    for (const d of [0, m.rack.length]) {
      const end = mount(m.rack.at(d))
      seat(end, 0.38, 0.25, bronze)
      ring(end, 0.32, 0.06, 0.26, gold)
      mesh(end, new T.OctahedronGeometry(0.27), jade, 0, 0, 0.32)
    }
  }
  const forges = m.generators.map((p) => {
    const base = mount(p)
    seat(base, 0.94, 0.28, dark)
    ring(base, 0.92, 0.055, 0.26, bronze)
    const top = add(base, new T.Group())
    const rotor = add(top, new T.Group())
    if (game.glacier) {
      wheel(
        rotor,
        12,
        0.76,
        new T.OctahedronGeometry(0.42).scale(0.46, 1.02, 1.56).rotateX(0.81),
        coreMaterial,
        0.63,
      )
    } else {
      wheel(rotor, 16, 0.9, box(0.2, 0.46, 0.25), gold, 0.32)
      wheel(rotor, 16, 0.84, box(0.105, 0.26, 0.065), jade, 0.46)
    }
    ring(top, 0.73, 0.12, 0.38, bronze)
    ring(top, 0.69, 0.045, 0.5, hot)
    ring(top, 0.55, 0.068, 0.55, gold)
    const core = mesh(
      top,
      game.glacier
        ? new T.OctahedronGeometry(0.72).scale(0.82, 0.82, 1.68)
        : new T.SphereGeometry(0.5, 32, 20),
      coreMaterial,
      0,
      0,
      game.glacier ? 0.89 : 0.56,
    )
    const light = add(
      scene,
      new T.PointLight(game.glacier ? 0x3fdcff : 0xff6c0e, 0, s * 4, 2),
      p.x,
      850 - p.y,
      1.48 * s,
    )
    const aura = halo(game.glacier ? 0x3fdcff : 0xff7925)
    aura.position.copy(light.position)
    return { top, core, rotor, light, aura }
  })
  const chains = []
  const ice = game.glacier
    ? new T.MeshPhysicalMaterial({
        color: 0xc4f2ff,
        clearcoat: 1,
        roughness: 0.18,
        metalness: 0.14,
        envMapIntensity: 2.4,
        transparent: true,
        depthWrite: false,
        opacity: 0.34,
        flatShading: true,
        bumpMap: stone,
        bumpScale: 0.13,
      })
    : null
  const silver = new T.MeshStandardMaterial({
    color: 0xffdf9b,
    roughness: 0.28,
    metalness: 0.69,
    emissive: 0x351500,
    envMapIntensity: 2.6,
  })
  const pieces = []
  let link, seed
  function burst(type, p) {
    const wave = type === 'spawn'
    if (wave) seed ??= new T.SphereGeometry(0.17, 16, 10)
    else
      link ??= game.glacier
        ? new T.OctahedronGeometry(0.15).scale(0.68, 1.42, 0.45)
        : new T.TorusGeometry(0.105, 0.043, 6, 14).scale(1.35, 0.8, 1)
    for (let i = 0; i < (wave ? 6 : 12); i++) {
      const geo = wave ? seed : link
      let body = pieces.find((b) => b.geometry === geo && !b.visible)
      if (!body) {
        body = mesh(scene, geo, wave || game.glacier ? coreMaterial : silver)
        if (wave) body.aura = halo(game.glacier ? 0x54e7ff : 0xff9220)
        pieces.push(body)
      }
      body.visible = true
      const a = ((i + Math.random() * 0.5) * Math.PI) / 6
      const v = 2 + Math.random() * 3
      body.position.set(p.x, 850 - p.y, s * 0.94)
      body.userData = {
        age: wave ? -i * 0.064 : 0,
        x: p.x,
        y: p.y,
        vx: v * Math.cos(a),
        vy: v * Math.sin(a),
        vz: 5 + Math.random() * 5,
      }
    }
  }
  function scatter(dt) {
    const gate = rail.at(0)
    for (const b of pieces) {
      if (!b.visible) continue
      const data = b.userData
      data.age += dt
      if (b.aura) {
        const u = T.MathUtils.clamp(data.age / 0.56, 0, 1)
        b.visible = b.aura.visible = u < 1
        b.position.set(
          T.MathUtils.lerp(data.x, gate.x, u),
          850 - T.MathUtils.lerp(data.y, gate.y, u),
          s * (0.86 + 8.4 * u * (1 - u)),
        )
        b.scale.setScalar(s)
        b.aura.position.copy(b.position)
        b.aura.material.opacity = 0.76
        b.aura.scale.setScalar(s * 1.64)
      } else {
        const pos = b.position
        data.vz -= 34 * dt
        pos.x += s * dt * data.vx
        pos.y += s * dt * data.vy
        pos.z += s * dt * data.vz
        if (pos.z < s * 0.14) {
          data.vz *= -0.38
          pos.z = s * 0.14
        }
        b.rotation.set(data.age * 23, data.age * 17, data.age * data.vx * 4)
        b.scale.setScalar(s * T.MathUtils.clamp((0.89 - data.age) * 4, 0, 1))
        b.visible = data.age < 0.89
      }
    }
  }
  let chain, used
  function bind(body) {
    let armor = chains[used]
    if (!armor) {
      chain ??= game.glacier ? new T.IcosahedronGeometry(1.18, 1) : binding()
      armor = add(scene, new T.Group())
      if (game.glacier) {
        mesh(armor, chain, ice).renderOrder = 1
        wheel(armor, 9, 1.04, new T.OctahedronGeometry(0.24).scale(0.7, 1.28, 0.61), coreMaterial, 0)
        for (const side of [-1, 1]) {
          const crystals = wheel(
            armor,
            7,
            0.73,
            new T.OctahedronGeometry(0.185).scale(0.73, 1.42, 1),
            hot,
            side * 0.83,
          )
          crystals.rotation.x = side * 0.28
        }
      } else {
        mesh(armor, chain, silver)
        for (const side of [-1, 1]) {
          mesh(armor, new T.OctahedronGeometry(0.29), gold, 0, side * 1.04, 0)
          mesh(armor, new T.OctahedronGeometry(0.18), dark, 0, side * 1.2, 0)
        }
      }
      chains.push(armor)
    }
    armor.visible = true
    armor.position.copy(body.position)
    armor.scale.copy(body.scale)
    armor.quaternion.copy(body.quaternion)
    used++
  }
  function begin(balls) {
    used = 0
    if (extra)
      extra.reflect(balls.filter((b) => b.lane).map((b) => ({ color: b.color, d: b.d - rail.fork.start })))
  }
  function update(g, t, dt, renderBall) {
    scatter(dt)
    for (let j = used; j < chains.length; j++) chains[j].visible = false
    forges.forEach(({ top, core, rotor, light, aura }, i) => {
      const f = m.forges[i]
      const warning = f.left < 3
      top.visible = aura.visible = f.hp > 0
      rotor.rotation.z = m.time * 0.38 + Math.max(0, 3 - f.left) ** 2 * 0.9
      core.rotation.z = -t
      core.scale.setScalar(0.99 + 0.06 * Math.sin(t * 7))
      light.intensity = f.hp ? s * s * ((warning ? 14 : 7) + 2.2 * Math.sin(t * (warning ? 20 : 5))) : 0
      aura.scale.setScalar(s * (warning ? 4.3 : 2.7))
      aura.material.opacity = warning ? 0.63 + 0.25 * Math.sin(t * 21) : 0.46
    })
    for (const { x, y, r, d, pair } of g.twins) {
      const ball = renderBall(x, y, s * 0.19 + r, r, pair.color, 0, pair.id + 7)
      ball.rotation.y = d / r
    }
  }
  return { begin, bind, update, burst, tracks }
}
