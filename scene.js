import * as T from 'three'
import { relic, specialOrb } from './relics.js'
import { Fields } from './fields.js'
import { Fragments, physicsReady } from './fragments.js'
import { blastTravel, breakTime, reloadTime } from './game.js'
import { gate } from './gates.js'
import { machinery } from './machinery.js'
import { flame, molten } from './fire.js'
import { art, world, launcher, loadArt } from './world.js'
import { glacier, iceGate } from './glacier.js'
import { Marbles, Showcase } from './marbles.js'
import { alloy, track } from './materials.js'
import { palette, relicColors as tints } from './campaign.js'
import { Resolution } from './resolution.js'
import { MarbleBatches } from './batches.js'
import { Composite } from './composite.js'
import { HDRDisplay } from './hdr.js'
import { graphics } from './graphics.js'
import { RenderProfile } from './profile.js'
import { atmosphere } from './atmosphere.js'

const put = (parent, obj, x = 0, y = 0, z = 0) => {
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}
function mesh(parent, geo, mat, ...pos) {
  return put(parent, new T.Mesh(geo, mat), ...pos)
}
function gradientTexture(stops) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d'),
    g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  stops.forEach(([n, a]) => g.addColorStop(n, 'rgba(255,255,255,' + a + ')'))
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}
function halo(parent, tex, color, size, opacity, x, y, z) {
  const mat = new T.SpriteMaterial({
    map: tex,
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: color === 0 ? T.NormalBlending : T.AdditiveBlending,
  })
  const obj = put(parent, new T.Sprite(mat), x, y, z)
  obj.scale.set(size, size, 1)
  obj.renderOrder = color === 0 ? -6 : 2
  return obj
}
export class Renderer {
  prepare(game) {
    return Promise.all([loadArt(game), physicsReady])
  }
  async precompile() {
    if (!graphics.precompile) return
    this.batches.prepare()
    const { gl, composite } = this
    gl.setRenderTarget(composite.frame)
    try {
      const board = gl.compileAsync(this.scene, this.camera)
      const passes = composite.precompile(gl)
      await Promise.all([board, passes])
    } finally {
      gl.setRenderTarget(null)
    }
  }
  constructor(canvas, profile = false, report = () => {}) {
    this.orbit = null
    this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.camera = new T.PerspectiveCamera(30, 1, 5, 8800)
    this.resolution = new Resolution()
    this.touch = matchMedia('(any-pointer: coarse)')
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = T.PCFShadowMap
    this.time = { value: 0 }
    this.composite = new Composite(this.gl)
    this.display = new HDRDisplay(this.gl.getContext(), report)
    if (profile) this.profile = new RenderProfile(this.gl)
    this.env = art.valley
    this.jade = new T.Color(tints.reverse)
    this.soft = gradientTexture([
      [0, 1],
      [0.1, 0.78],
      [0.3, 0.36],
      [0.65, 0.065],
      [1, 0],
    ])
    this.shade = gradientTexture([
      [0, 1],
      [0.55, 0.92],
      [0.72, 0.55],
      [1, 0],
    ])
    this.metals = {
      gold: alloy('#ffcb64', art.stone),
      jade: alloy('#19cfbd', art.stone),
      bronze: alloy('#ad6a29', art.stone),
      dark: alloy('#122326', art.stone),
    }
    this.silver = {
      gold: alloy('#e5f7ff', art.floe),
      jade: alloy('#74edff', art.floe),
      bronze: alloy('#486b88', art.floe),
      dark: alloy('#0e2343', art.floe),
    }
    this.marbles = new Marbles(this.env)
    this.showcase = new Showcase(this.marbles)
    this.lava = molten(this.time)
    this.sky = art.valley.clone()
    this.sky.mapping = T.EquirectangularReflectionMapping
    this.iceSky = art.cathedral.clone()
    this.iceSky.mapping = T.EquirectangularReflectionMapping
    this.nightSky = art.aurora.clone()
    this.nightSky.mapping = T.EquirectangularReflectionMapping
    this.spark = new T.OctahedronGeometry(1)
    this.gl.setClearColor(0x07191b)
  }
  setHDR(enabled) {
    return this.display.setEnabled(enabled)
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.gl.domElement
    const worldHeight = (this.width * h) / w
    this.distance = this.projection.distance
    this.camera.fov =
      (2 * Math.atan((worldHeight * this.projection.span * 0.5) / this.distance) * 180) / Math.PI
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.positionCamera()
    this.resizeBuffer(w, h)
  }
  resizeBuffer(w, h) {
    const ratio = this.resolution.ratio(w, h, devicePixelRatio)
    this.gl.setDrawingBufferSize(w, h, ratio)
    this.composite.resize(this.gl.domElement.width, this.gl.domElement.height)
    if (this.display.active) this.display.resize()
  }
  positionCamera() {
    const { tilt, yaw, zoom, x, y } = this.orbit || {
      tilt: this.projection.tilt,
      yaw: 0,
      zoom: 1,
      x: this.width / 2,
      y: 390,
    }
    const d = this.distance / zoom
    this.eye = new T.Vector3(
      x + d * Math.sin(tilt) * Math.sin(yaw),
      y - d * Math.sin(tilt) * Math.cos(yaw),
      43 + d * Math.cos(tilt),
    )
    this.camera.position.copy(this.eye)
    this.camera.up.set(0, 0, 1)
    this.camera.lookAt(x, y, 43)
    this.camera.updateMatrixWorld()
  }
  inspect(on) {
    this.orbit = on ? { tilt: 0.96, yaw: 0.5, zoom: 0.76, x: this.width / 2, y: 382 } : null
    this.positionCamera()
  }
  rotate(dx, dy, zoom = 1, pan = false) {
    const view = this.orbit
    if (pan) {
      const c = Math.cos(view.yaw),
        s = Math.sin(view.yaw)
      view.x = T.MathUtils.clamp(view.x - (dx * c + dy * s) / view.zoom, 0, this.width)
      view.y = T.MathUtils.clamp(view.y + (dy * c - dx * s) / view.zoom, 0, 850)
    } else {
      view.yaw -= dx * 0.006
      view.tilt = T.MathUtils.clamp(view.tilt - dy * 0.005, 0.04, 1.42)
    }
    view.zoom = T.MathUtils.clamp(view.zoom * zoom, 0.44, 3.8)
    this.positionCamera()
  }
  screen(p) {
    const v = new T.Vector3(p.x, 850 - p.y, 46).project(this.camera)
    return { x: (1 + v.x) * 50, y: (1 - v.y) * 50 }
  }
  build(game) {
    this.fragments?.dispose()
    this.mirror?.dispose()
    const persistent = new Set([
      ...Object.values(this.metals),
      ...Object.values(this.silver),
      ...this.marbles.sets.flat(),
      this.lava,
    ])
    this.scene?.traverse((o) => {
      o.shadow?.dispose()
      o.customDepthMaterial?.dispose()
      if (o.isInstancedMesh) o.dispose()
      if ((o.isMesh || o.isPoints) && ![...this.marbles.geometries, this.spark].includes(o.geometry))
        o.geometry.dispose()
      for (const mat of [o.material].flat()) if (mat && !persistent.has(mat)) mat.dispose()
    })
    this.scene = new T.Scene()
    const scene = this.scene,
      w = game.width,
      s = game.size
    this.projection = game.projection
    this.chapter = game.chapter
    this.width = w
    this.size = s
    this.kick = this.recoil = 0
    this.swap = 0
    this.reload = 0
    this.bank = 0
    this.previousX = game.x
    this.spins ??= new WeakMap()
    this.axis = new T.Vector3()
    this.turn = new T.Quaternion()
    this.shake = 0
    this.gatePulse = 0
    this.sourcePulse = 0
    this.pool = []
    this.batches = new MarbleBatches(scene, this.marbles)
    this.glimmers = []
    this.icy = game.glacier
    this.marbles.setBiome(game.chapter.iceGlass)
    const metals = this.icy ? this.silver : this.metals
    const surface = this.icy ? art.floe : art.stone
    const night = this.icy && game.stage >= 4
    const scenery = this.icy ? (night ? art.aurora : art.cathedral) : null
    this.env = scenery || art.valley
    for (const mat of this.marbles.sets.flat()) mat.uniforms.environment.value = this.env
    scene.environment = this.icy ? (night ? this.nightSky : this.iceSky) : this.sky
    if (!scene.environment.version) scene.environment.needsUpdate = true
    scene.environmentIntensity = 0.85
    const { lamps, floor, mirror, foliage, flakes } = this.icy
      ? glacier(scene, game, this.time, scenery)
      : world(scene, w, this.time, metals, game.rail, s, game.mission)
    this.dust = atmosphere(scene, w, this.time, this.icy)
    this.flakes = flakes
    this.foliage = foliage
    this.lamps = lamps
    this.mirror = mirror
    this.resize()
    const ice = this.icy ? mirror.uniforms : null
    this.rail = track(game.rail, s, surface, ice, game.basin?.x)
    scene.add(this.rail.mesh)
    this.machines = machinery(
      scene,
      game,
      metals,
      surface,
      this.lava,
      (color) => halo(scene, this.soft, color, 1, 0, 0, 0, 0),
      ice,
    )
    this.fragments = new Fragments(
      scene,
      s,
      floor,
      [this.rail, ...this.machines.tracks],
      this.marbles,
      this.env,
    )
    this.sourceTime = { value: this.time.value }
    this.reverseGlow = 0
    this.gates = [false, true].map((end) => {
      const { group, light, advance } = this.icy
        ? iceGate(metals, end, game, mirror.uniforms)
        : gate(metals, end, end ? this.time : this.sourceTime, game.rail, s)
      scene.add(group)
      const shadow = mesh(
        group,
        new T.PlaneGeometry(207, 207),
        new T.MeshBasicMaterial({
          color: 0,
          map: this.shade,
          depthWrite: false,
          transparent: true,
          opacity: 0.89,
        }),
        0,
        0,
        1,
      )
      shadow.renderOrder = -5
      shadow.visible = !this.icy
      const glow = halo(
        group,
        this.soft,
        end ? (this.icy ? 0x2385ff : 0xff5b0c) : 0x10eadb,
        171,
        0.5,
        0,
        0,
        41,
      )
      return { glow, light, advance, original: light.color.clone(), haloColor: glow.material.color.clone() }
    })
    this.weapon = put(scene, launcher(metals, this.icy), 0, 0, 54)
    this.weapon.scale.setScalar((s / 52) * (this.icy ? 0.68 : 0.635))
    this.under = mesh(
      scene,
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: this.shade,
        color: 0,
        opacity: 0.88,
        transparent: true,
        depthWrite: false,
      }),
    )
    this.under.scale.x = s * 6.9
    this.under.scale.y = s * 1.9
    this.shadow = new T.MeshBasicMaterial({
      map: this.shade,
      transparent: true,
      depthWrite: false,
      color: 0x000000,
      opacity: 0.95,
    })
    this.shadowQuad = new T.PlaneGeometry(1, 1)
    for (let i = 0; !this.icy && i < 60; i++) {
      const glow = halo(
        scene,
        this.soft,
        i % 4 ? 0xffbd49 : 0xfdf8aa,
        4 + Math.random() * 12,
        0.8,
        Math.random() * w,
        Math.random() * 850,
        29,
      )
      this.glimmers.push(glow)
    }
    this.torches = this.lamps.map((lamp) => {
      const { x, y, z } = lamp.position
      return halo(scene, this.soft, 0xff5a06, 234, 0.68, x, y, z + 12)
    })
    this.cinders = []
    for (const torch of this.torches) {
      for (let j = 0; j < 33; j++) {
        const glow = halo(scene, this.soft, 0xffad32, 10, 0.88, 0, 0, 200)
        this.cinders.push({ glow, source: torch.position, phase: j * 0.723, index: j })
      }
    }
    this.lights = Array.from({ length: 16 }, () => halo(scene, this.soft, 0xffcd51, 1, 0, 0, 0, 99))
    this.lightIndex = 0
    this.bits = Array.from({ length: 200 }, () => {
      const bit = mesh(scene, this.spark, new T.MeshBasicMaterial(), 0, 0, 108)
      bit.visible = false
      return bit
    })
    this.bitIndex = 0
    this.traces = Array.from({ length: 6 }, () => halo(scene, this.soft, 0xffd955, 1, 0, 0, 0, 50))
    this.flames = Array.from({ length: 6 }, (_, i) => put(scene, flame(this.time, i * 2.49)))
    this.front = { value: 0 }
    this.explosion = put(scene, flame(this.time, 0, this.front))
    this.explosion.visible = false
    this.ember = put(scene, new T.PointLight(0xff770f, 0, s * 4, 2))
    this.projectile = put(scene, new T.PointLight(0xff811b, 0, s * 7, 2))
    this.splash = put(scene, new T.PointLight(0xff8b1c, 0, s * 8, 2))
    this.strike = put(scene, new T.PointLight(0xffedbf, 0, s * 3, 2))
    this.relicLight = put(scene, new T.PointLight(0xff811b, 0, 5 * s, 2))
    this.fields = new Fields(scene, s)
    this.relics = []
    this.loaded = halo(scene, this.soft, 0xff7b11, 160, 0, 0, 0, 119)
    if (this.icy)
      scene.traverse((o) => {
        if (o.isLight) o.layers.enable(1)
      })
  }
  orb(type) {
    const free = this.relics.find((o) => o.type === type && !o.group.visible)
    if (free) return free
    const glow = (parent, color, size) => halo(parent, this.soft, color, size, 0.72, 0, 0, 0)
    const item = ['flame', 'reverse', 'ice'].includes(type)
      ? relic(this.scene, type, this.time, glow)
      : specialOrb(this.scene, type, this.time, glow, this.env)
    item.type = type
    this.relics.push(item)
    return item
  }
  flash(x, y, color, radius) {
    const f = this.lights[this.lightIndex++ % this.lights.length]
    f.position.set(x, 850 - y, this.size * 1.12)
    f.scale.set(radius, radius, 1)
    f.material.color.set(color)
    f.material.opacity = 1.18
  }
  fx(type, p) {
    if (type === 'lightning' || type === 'meteor' || type === 'lodestone' || type === 'quicksilver') {
      const s = this.size
      const heavy = type === 'meteor'
      const color = type === 'quicksilver' ? palette[p.color] : tints[type]
      if (type === 'lightning') this.fields.zap(p)
      this.flash(p.x, p.y, color, s * (heavy ? 4.2 : 2.7))
      this.splash.position.set(p.x, 850 - p.y, s * 1.58 + (p.height || 0))
      this.splash.color.set(color)
      this.splash.intensity = (heavy ? 76 : 38) * s * s
      this.shake = heavy ? 7 : type === 'lightning' ? 1.5 : 3.2
      this.fx('bonus', { ...p, tint: color })
      return
    }
    if (type === 'return') {
      this.sourcePulse = Math.min(1, p.speed / 3)
      return
    }
    if (type === 'breach' || type === 'swallow') {
      const heavy = type === 'breach' || p.last
      this.gatePulse = heavy ? 1.6 : 0.65
      this.shake = Math.max(this.shake, heavy ? 5 : 0.6)
      if (this.icy) {
        for (let i = 0; i < (heavy ? 34 : 5); i++) {
          const drop = this.bits[this.bitIndex++ % this.bits.length]
          const a = Math.random() * Math.PI * 2,
            speed = this.size * (0.75 + 2.2 * Math.random())
          drop.position.set(p.x, 850 - p.y, this.size * 0.2)
          drop.visible = true
          drop.material.color.set(i % 2 ? 0xc4faff : 0x51baff)
          drop.userData = {
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            vz: 185 + Math.random() * 210,
            t: 0.19 + Math.random() * 0.22,
            r: 1 + Math.random() * 2,
          }
        }
      }
      return
    }
    if (['unlock', 'pair', 'destroy', 'trick', 'spawn', 'deflect', 'merge'].includes(type)) {
      const heavy = type === 'destroy' || type === 'pair' || type === 'spawn'
      const color =
        type === 'merge'
          ? '#61fff3'
          : type === 'destroy' || type === 'spawn'
            ? this.icy
              ? '#64cdff'
              : '#ff6a19'
            : type === 'unlock' && this.icy
              ? '#b2f3ff'
              : palette[p.color] || '#ffdf79'
      if (type === 'spawn' || type === 'unlock') this.machines.burst(type, p)
      else if (type === 'destroy')
        this.fragments.burst(p.x, 850 - p.y, this.size * 0.54, color, { blast: true, structure: true })
      if (heavy || type === 'trick' || type === 'unlock') {
        this.shake = heavy ? 6 : 3
        this.splash.position.set(p.x, 850 - p.y, this.size * 1.52)
        this.splash.color.set(color)
        this.splash.intensity = (heavy ? 81 : 40) * this.size ** 2
      }
      if (type === 'pair') return
      this.flash(p.x, p.y, color, this.size * (heavy ? 5 : 2.3))
      if (type !== 'merge') this.fx('bonus', { ...p, tint: color })
      return
    }
    if (type === 'couple' || type === 'land') this.shake = Math.max(this.shake, p.strength * 2)
    if (type === 'open' || type === 'brake' || type === 'seat') {
      this.shake = type === 'seat' ? 3.8 * p.strength : type === 'open' ? 3 : 1.1
      this.flash(p.x, p.y, type === 'open' ? 0x64ffea : 0xffdd8a, this.size * (type === 'seat' ? 1.6 : 3))
    }
    if (type === 'swap') {
      this.swap = 0.18
      this.reload = 0
    }
    if (type === 'shoot') {
      this.swap = 0
      this.reload = reloadTime
      this.kick += p.color === 'meteor' ? 124 : p.fire ? 88 : 61
    }
    if (type === 'hit' || type === 'join') {
      const s = this.size
      this.flash(p.x, p.y, 0xfff1dc, s * 2.7 * p.strength)
      this.strike.color.set(0xffedbf)
      this.strike.position.set(p.x, 850 - p.y, s * 1.37)
      this.strike.intensity = 27 * s * s * p.strength
      for (let i = 0; i < 11; i++) {
        const b = this.bits[this.bitIndex++ % this.bits.length]
        const a = -p.angle + (i % 2 ? 1 : -1) * Math.PI * 0.5 + (Math.random() - 0.5) * 0.63
        const speed = (180 + Math.random() * 380) * p.strength
        b.position.set(p.x, 850 - p.y, s * 0.94)
        b.material.color.set(i % 2 ? 0xffdf89 : 0xfffceb)
        b.visible = true
        b.userData = {
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          vz: 120 + Math.random() * 170,
          t: 0.14 + Math.random() * 0.12,
          r: 2 + Math.random() * 4,
        }
      }
      this.shake = p.strength * 3.4
    }
    if (type === 'match' && p.blast) {
      this.splash.color.set(0xff7414)
      this.front.value = -breakTime / blastTravel
      this.explosion.visible = true
      this.explosion.position.set(p.x, 850 - p.y, this.size * 0.16)
      this.explosion.scale.set(p.blastRadius, p.blastRadius, p.blastRadius * 0.28)
      this.splash.position.set(p.x, 850 - p.y, this.size * 1.62)
      this.splash.intensity = 167 * this.size ** 2
    }
    if (type === 'shatter') {
      const s = this.size
      const rotation =
        this.spins.get(p.ball)?.q ??
        new T.Quaternion().setFromAxisAngle(this.axis.set(0, 1, 0), p.rotation ?? 0)
      this.fragments.burst(
        p.x,
        850 - p.y,
        p.radius ?? s * 0.5,
        palette[p.color],
        p,
        rotation,
        this.marbles.finish(this.chapter, p.ball?.serial ?? p.serial, p.color),
      )
      if (!p.blast) {
        this.strike.position.set(p.x, 850 - p.y, s * 1.3)
        this.strike.color.set(palette[p.color]).lerp(new T.Color(0xffe2bb), 0.2)
        this.strike.intensity = 21 * s * s
      }
      return
    }
    if (type === 'bonus' && p.type) {
      this.splash.position.set(p.x, 850 - p.y, this.size * 1.62)
      this.splash.color.set(tints[p.type] ?? 0xffc360)
      this.splash.intensity = 40 * this.size ** 2
    }

    if (type === 'match') this.shake = p.blast || p.depth > 1 ? 6 : 2
    if (type === 'won') this.shake = 10
    if (type === 'shoot' || type === 'bonus' || type === 'won') {
      const color =
        p.fire || p.blast
          ? '#ff5800'
          : p.tint || tints[p.type] || tints[p.color] || palette[p.color] || '#ffca54'
      const start = type === 'shoot' ? this.projection.worldX(p.x, p.y, this.size * 0.946) : p.x
      this.flash(start, p.y, color, type === 'shoot' ? this.size * 1.8 : 220)
      for (let i = 0; i < (type === 'won' ? 120 : type === 'shoot' ? 7 : 18); i++) {
        const b = this.bits[this.bitIndex++ % this.bits.length]
        const angle = Math.random() * Math.PI * 2
        const v = (type === 'won' ? 1000 : 340) * (0.25 + 0.75 * Math.random())
        b.position.set(start, 850 - p.y, type === 'shoot' ? this.size : this.size * 0.85)
        b.material.color.set(i % 3 === 0 ? '#fff2ac' : color)
        b.visible = true
        b.userData = {
          vx: v * Math.cos(angle),
          vy: v * Math.sin(angle),
          vz: 95 + Math.random() * 270,
          t: 0.18 + 0.45 * Math.random(),
          r: 1 + Math.random() * (type === 'shoot' ? 2 : 5),
        }
      }
    }
  }
  ball(x, y, z, r, c, rotation = 0, serial, height = 0) {
    let obj = this.pool[this.used]
    if (!obj) {
      const body = put(this.scene, this.marbles.create())
      if (this.icy) body.traverse((mesh) => mesh.layers.enable(1))
      const shadow = mesh(this.scene, this.shadowQuad, this.shadow)
      shadow.renderOrder = -4
      obj = { body, shadow }
      this.pool.push(obj)
    }
    this.used++
    const { body, shadow } = obj
    body.visible = true
    shadow.visible = !this.icy
    body.position.set(x, 850 - y, z)
    body.rotation.set(rotation, rotation * 0.63, rotation * 0.25)
    body.scale.setScalar(r)
    obj.color = palette[c] ? c : null
    obj.style = this.marbles.finish(this.chapter, serial, c)
    this.marbles.apply(body, c, this.lava, obj.style)
    shadow.position.set(x + r * 0.13, 850 - y - r * 0.22, z - height - r - 0.1)
    const footprint = r * 3.02 + height * 0.63
    shadow.scale.set(footprint, footprint, 1)
    return body
  }
  fireball(x, y, z, r, flying = false, height = 0, opening = 1) {
    this.ball(x, y, z, r, 'fire', -y / 56, undefined, height)
    if (this.fireCount === this.flames.length) return
    const f = this.flames[this.fireCount++]
    f.visible = true
    f.position.set(x, 850 - y, z - 0.45 * r)
    f.scale.set(r * 1.55, r * 1.42, r * (flying ? 2.3 : 1.55)).multiplyScalar(0.24 + 0.76 * opening)
    f.rotation.x = flying ? 1.35 : -0.34
  }
  // Match the apparent diameter at the middle of the near rail. In orbit
  // mode the actual world-space radius is shared by all playable marbles.
  ammoRadius(s, y, z) {
    if (this.orbit) return 0.5 * s
    return (0.5 * s * this.projection.scale(y, z)) / this.projection.scale(490, s * 0.66)
  }
  chamber(game, x, y, s, t, dt) {
    const color = tints[game.loaded]
    this.swap = Math.max(0, this.swap - dt)
    if (this.reload) this.reload = game.cooldown
    const u = this.swap / 0.18,
      load = this.reload / reloadTime
    const from = T.MathUtils.smootherstep(u, 0, 1)
    const shift = from + load * load
    const offset = this.icy ? 1.53 : 0.66
    const arc = Math.sin(from * Math.PI) * s * 0.34
    const z = s * 0.946
    const radius = this.ammoRadius(s, game.base, z)
    const ammo = (x, y, z, r, color, angle, id) => {
      if (color === 'flame') this.fireball(x, y, z, r)
      else if (tints[color]) this.orb(color).update(x, y, z, r, t, 1, r < s * 0.22 ? 'reserve' : 'loaded')
      else this.ball(x, y, z, r, color, 0, id).rotation.set(this.projection.tilt + 0.12, angle, 0)
    }
    ammo(
      x + arc,
      y + s * offset * shift,
      z - s * 0.242 * shift + arc,
      T.MathUtils.lerp(radius, s * 0.149, shift),
      game.loaded,
      shift * 2,
      game.currentId,
    )
    if (load < 0.97)
      ammo(
        x - arc,
        y + s * offset * (1 - from),
        s * (0.704 + 0.242 * from) + arc,
        T.MathUtils.lerp(s * 0.149, radius, from) * (1 - load ** 3),
        game.reserve,
        (1 - from) * 2,
        game.special ? game.currentId : game.nextId,
      )
    this.ember.position.set(x, 850 - y, z + 21)
    this.ember.color.set(color ?? 0xff770f)
    this.ember.intensity = color ? s * s * (7 + 1.25 * Math.sin(t * 17)) : 0
    this.loaded.position.set(x, 850 - y, z + 30)
    this.loaded.material.color.set(color ?? 0xff7b11)
    this.loaded.material.opacity = color
      ? (game.loaded === 'flame' ? 0.77 : 0.18) + 0.1 * Math.sin(t * 15)
      : 0.025
    this.loaded.scale.set(2.5 * s, 2.5 * s, 1)
  }
  draw(game, dt, elapsed = dt) {
    if (this.preview) {
      this.display.hide()
      return this.showcase.draw(this.gl, dt)
    }
    if (this.touch.matches && this.resolution.sample(dt)) {
      const canvas = this.gl.domElement
      this.resizeBuffer(canvas.clientWidth, canvas.clientHeight)
    }
    if (graphics.foliage) this.foliage?.update(dt)
    const t = (this.time.value += dt)
    const { size: s, x, base, rail } = game
    this.used = 0
    this.fireCount = 0
    const fork = rail.fork
    this.reverseGlow = T.MathUtils.damp(this.reverseGlow, game.reverse ? 1 : 0, 8, dt)
    for (const item of this.relics) item.group.visible = false
    const power = this.reverseGlow
    const flow = dt * (1 - 1.78 * power)
    this.sourceTime.value += flow
    this.rail.reflect(
      fork ? game.balls.filter((b) => !b.lane || b.d < fork.start || b.d > fork.end) : game.balls,
    )
    this.machines.begin(game.balls)
    for (const b of game.balls) {
      if (b.d < 0) continue
      const d = b.d,
        p = game.position(b)
      const rise = T.MathUtils.smoothstep(d / s, -0.18, 0.89)
      const r = s * 0.501 * T.MathUtils.lerp(rise, 1, power)
      p.height -= power * s * 1.54 * (1 - rise)
      if (game.drain && this.icy) {
        const u = T.MathUtils.smoothstep(d - rail.length, -game.basin.x, 0.65 * s)
        if (u > 0) {
          const center = rail.at(rail.length)
          const a = center.angle + Math.PI + u * 4.4
          const pull = T.MathUtils.smoothstep(game.drain.speed, 1.5, 5)
          const blend = T.MathUtils.smoothstep(u, 0, 0.32) * pull
          p.x = T.MathUtils.lerp(p.x, center.x + game.basin.x * Math.cos(a) * (1 - u), blend)
          p.y = T.MathUtils.lerp(p.y, center.y + game.basin.y * Math.sin(a) * (1 - u), blend)
          p.height -= s * 1.72 * u ** 5 * pull
        }
      } else if (game.drain) {
        // Continue over the lip, then fall behind the opaque vortex surface.
        const u = (d - rail.length) / s
        const over = s * Math.max(0, u) * (1 - 0.76 * u)
        p.x += over * Math.cos(p.angle)
        p.y += over * Math.sin(p.angle)
        p.height -= 1.45 * s * Math.max(0, u + 0.32) ** 2
      }
      const body = this.ball(p.x, p.y, s * 0.16 + r + p.height, r, b.color, 0, b.serial, p.height)
      if (p.height < 0) this.pool[this.used - 1].shadow.visible = false
      let spin = this.spins.get(b)
      if (!spin) {
        const tilt = this.projection.tilt
        const start = b.contact ? tilt + 0.12 + (b.contact.entryY - base) / (s * 0.5) : tilt
        spin = {
          d: b.contact ? d : 0,
          entry: b.contact && { x: b.contact.entryX, y: b.contact.entryY },
          q: new T.Quaternion().setFromEuler(new T.Euler(start, 0, 0)),
          rail,
        }
        this.spins.set(b, spin)
      }
      if (spin.rail !== rail) {
        spin.rail = rail
        spin.entry = null
        spin.d = d
      }
      const displayed = p.travel ?? d
      let travel = displayed - spin.d
      this.axis.set(Math.sin(p.angle), Math.cos(p.angle), 0)
      if (spin.entry) {
        const dx = p.x - spin.entry.x,
          dy = p.y - spin.entry.y
        travel = Math.hypot(dx, dy)
        this.axis.set(dy, dx, 0).normalize()
        spin.entry = b.contact ? p : null
      }
      if (b.pull?.jump && b.flight?.delay <= 0 && !b.pull.struck)
        travel = this.orbit ? 0 : b.pull.spin * s * elapsed
      if (travel) {
        this.turn.setFromAxisAngle(this.axis, travel / (s * 0.5))
        spin.q.premultiply(this.turn).normalize()
      }
      spin.d = displayed
      body.quaternion.copy(spin.q)
      if (b.contact?.silver || b.contact?.magnetic) {
        const u = b.contact.age / b.contact.duration
        const type = b.contact.silver ? 'quicksilver' : 'lodestone'
        this.orb(type).update(p.x, p.y, body.position.z, r, t, 1, 'absorb', u)
      }
      this.fragments.marble(b, body.position, r)
      if (b.bound) this.machines.bind(body)
    }
    const train = this.used
    for (const m of game.magnets) {
      if (m.attracted.length < 2 || !game.balls.includes(m.hit)) continue
      const p = game.position(m.hit)
      const close = Math.max(0, 1 - m.age / 0.14) ** 2
      const x = p.x + s * close * m.dx
      const y = p.y + s * close * m.dy
      const z = s * 0.66 + p.height
      this.orb('lodestone').update(x, y, z, s * 0.51, t, 1, 'absorb', m.age / m.duration)
    }
    for (const p of game.fractures) {
      const radius = p.radius ?? s * 0.5
      const body = this.ball(
        p.x,
        p.y,
        s * 0.16 + radius + (p.height ?? 0),
        radius,
        p.color,
        0,
        p.ball?.serial ?? p.serial,
        p.height ?? 0,
      )
      this.fragments.marble(p.ball ?? p, body.position, radius)
      const spin = this.spins.get(p.ball)
      if (spin) body.quaternion.copy(spin.q)
      else if (p.rotation) body.rotation.y = p.rotation
    }
    const delta = x - this.previousX
    this.bank = T.MathUtils.clamp(this.bank * Math.exp(-16 * dt) + (delta / s) * 0.047, -0.115, 0.115)
    this.previousX = x
    // Damped recoil with a small return stroke.
    const decay = Math.exp(-17 * dt),
      c = Math.cos(24 * dt),
      sn = Math.sin(24 * dt)
    const displacement = this.recoil
    this.recoil = decay * (displacement * c + ((this.kick + 17 * displacement) * sn) / 24)
    this.kick = decay * (this.kick * c - ((865 * displacement + 17 * this.kick) * sn) / 24)
    const y = base + s * 0.24 * this.recoil
    const holder = this.projection.worldX(x, y, s * 0.946)
    this.weapon.position.set(holder, 850 - y, s * 0.52)
    this.weapon.rotation.x = 0.09 + 0.14 * this.recoil
    this.weapon.rotation.y = this.bank
    this.under.position.set(holder, (this.icy ? 850 - s * 0.84 : 842) - y, 7)
    this.chamber(game, holder, y, s, t, dt)
    const rearStart = this.used
    this.machines.update(game, t, dt, this.ball.bind(this))
    game.twins.forEach(({ pair, side, r }, i) =>
      this.fragments.marble(2 * pair.id + (side > 0 ? 1 : 0), this.pool[rearStart + i].body.position, r),
    )
    for (const [i, trace] of this.traces.entries()) {
      const shot = game.shots[i]
      trace.visible = !!shot
      if (!shot) continue
      trace.material.color.set(tints[shot.color] ?? palette[shot.color])
      trace.material.opacity = 0.93
      trace.position.set(this.projection.worldX(shot.x, shot.y + 40, 49), 850 - shot.y - 40, 49)
      trace.scale.set(s * 1.45, s * 4.2, 1)
    }
    this.projectile.intensity *= Math.exp(-dt * 17)
    this.strike.intensity *= Math.exp(-dt * 17)
    this.splash.intensity *= Math.exp(-dt * 6.8)
    for (const a of game.shots) {
      // Reach rail height before the nearest possible contact.
      const f = Math.max(0, (a.y - 705) / (base - 705))
      const z = s * (0.66 + f * 0.286)
      const px = this.projection.worldX(a.x, a.y, z)
      const radius = T.MathUtils.lerp(s * 0.5, this.ammoRadius(s, base, 0.946 * s), f)
      if (tints[a.color]) {
        const hot = a.fire || a.color === 'meteor'
        if (a.fire) this.fireball(px, a.y, z, radius, true)
        else {
          const r = a.color === 'meteor' ? radius * (1.48 - 0.48 * f) : radius
          this.orb(a.color).update(px, a.y, z + r - radius, r, t, 1, 'shot')
        }
        this.projectile.color.set(tints[a.color])
        this.projectile.position.set(px, 850 - a.y, z + s * 0.58)
        this.projectile.intensity = s * s * ((hot ? 87 : 32) + 9 * Math.sin(t * 33))
      } else
        this.ball(px, a.y, z, radius, a.color, 0, a.serial).rotation.set(
          this.projection.tilt + 0.12 + (a.y - base) / (s * 0.5),
          0,
          0,
        )
    }
    this.relicLight.intensity = 0
    for (const drop of game.drops) {
      const z = drop.z * s
      const px = this.projection.worldX(drop.x, drop.y, z)
      const reveal = T.MathUtils.smoothstep(drop.age, -breakTime, 0)
      const opening = T.MathUtils.smoothstep(drop.age, 0, 0.2)
      this.relicLight.position.set(px, 850 - drop.y, z + s * 0.48)
      this.relicLight.color.set(tints[drop.type])
      this.relicLight.intensity = s * s * reveal * (9 + 2 * Math.sin(drop.age * 12) + 17 * (1 - opening))
      if (drop.age < 0) continue
      const r = s * (0.33 + 0.09 * opening)
      this.orb(drop.type).update(px, drop.y, z, r, drop.age, opening)
      if (drop.type === 'flame') this.fireball(px, drop.y, z, r, false, z - r, opening)
    }
    this.fields.draw(game, t, dt, this.relics)
    for (let i = this.fireCount; i < this.flames.length; i++) this.flames[i].visible = false
    for (let i = this.used; i < this.pool.length; i++) {
      const { body, shadow } = this.pool[i]
      body.visible = shadow.visible = false
    }
    if (this.explosion.visible) {
      this.front.value += elapsed / blastTravel
      if (this.front.value >= 3) this.explosion.visible = false
    }
    this.shake *= Math.exp(-14 * dt)
    this.camera.position.copy(this.eye)
    this.camera.position.x += this.shake * Math.sin(t * 103) * 0.55
    this.camera.position.y += this.shake * Math.cos(t * 81) * 0.54
    this.gatePulse *= Math.exp(-12 * dt)
    this.sourcePulse *= Math.exp(-13 * dt)
    this.gates.forEach(({ glow: g, light, advance, original, haloColor }, i) => {
      const danger = i && game.danger
      g.material.opacity =
        !i && game.state === 'arriving'
          ? 1.4 + 0.26 * Math.sin(t * 38)
          : danger
            ? 1.65 + 0.72 * Math.sin(t * 10)
            : 0.63 + 0.16 * Math.sin(t * 4 + i)
      const pulse = i ? this.gatePulse : this.sourcePulse
      if (!i) {
        light.color.copy(original).lerp(this.jade, power)
        g.material.color.copy(haloColor).lerp(this.jade, power)
        g.material.opacity += power * 0.15 + pulse * 0.35
      }
      advance?.(i ? dt : flow, danger, pulse)
      if (danger && game.drain) g.material.opacity = 1.1 + pulse * 0.8
      if (this.icy) g.material.opacity *= i ? 0.28 : 0.54
      g.scale.setScalar(52 * (danger ? 4.3 : 3.1))
      light.intensity = (s / 52) ** 2 * (5500 + 3300 * g.material.opacity + pulse * 14500)
    })
    this.torches.forEach((g, i) => {
      const f = 0.88 + 0.12 * Math.sin(t * 12 + i) + 0.08 * Math.sin(t * 24)
      this.lamps[i].intensity = 6100 * f
      g.material.opacity = f * 0.97
    })
    for (const { glow, source, phase, index } of this.cinders) {
      const age = (t * (0.46 + index * 0.016) + phase) % 1
      glow.position.set(
        source.x + 17 * Math.sin(phase * 15) + 16 * Math.sin(t * 3 + phase) * age,
        source.y + 21 * Math.cos(phase * 33) + age * 11,
        source.z - 34 + age * 177,
      )
      glow.material.opacity = 2.55 * (1 - age)
      glow.scale.set(5 + (index % 7), 9 + (index % 8), 1)
    }
    this.glimmers.forEach((g, i) => {
      g.position.y = (g.position.y + dt * (7 + (i % 21))) % 855
      g.position.x += dt * 8 * Math.sin(t + i)
      g.material.opacity = 0.48 + 0.45 * Math.sin(i + t * 1.8)
    })
    for (const f of this.lights) f.material.opacity *= Math.exp(-8 * dt)
    for (const bit of this.bits) {
      if (!bit.visible) continue
      const b = bit.userData
      b.t -= dt
      b.vz -= dt * 1470
      bit.position.z += b.vz * dt
      if (bit.position.z < 9) {
        bit.position.z = 9
        b.vz *= -0.48
      }
      bit.rotation.x += dt * 17
      bit.position.x += dt * b.vx
      bit.position.y += dt * b.vy
      bit.rotation.z += dt * 11
      bit.scale.set(b.r * 0.75, b.r * 1.6, b.r).multiplyScalar(Math.min(1, b.t * 4))
      bit.visible = b.t > 0
    }
    const impacts = this.fragments.update(this.orbit ? 0 : elapsed)
    this.batches.update(this.pool, this.used, train, this.camera, this.gl.domElement.height)
    this.render()
    return impacts
  }
  render() {
    const { profile, gl, composite } = this
    this.dust.visible = graphics.particles || graphics.mist
    if (this.flakes) this.flakes.visible = graphics.particles
    for (const sparkle of this.glimmers) sparkle.visible = graphics.particles
    for (const torch of this.torches) torch.visible = graphics.glow
    for (const gate of this.gates) gate.glow.visible = graphics.glow
    profile?.begin()
    if (graphics.floorReflections) {
      profile?.start('mirror')
      this.mirror.draw(gl, this.scene, this.camera)
      profile?.end()
    }
    profile?.start('board')
    gl.setRenderTarget(composite.frame)
    gl.render(this.scene, this.camera)
    profile?.end()
    profile?.start('finish')
    const extended = this.display.active
    composite.draw(gl, extended)
    if (extended && !this.display.present()) composite.draw(gl, false)
    profile?.end()
  }
}
