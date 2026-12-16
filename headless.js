import { Round } from './game.js'
import { obstacle } from './mechanics.js'

export function seeded(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
}

function aim(g) {
  const { width, size: s, mission: m, projection: cam } = g
  let priority = -Infinity,
    action = null
  for (let x = width * 0.077; x <= width * 0.924; x += s * 0.33) {
    const at = (y) => ({ x: cam.worldX(x, y, s * 0.66), y })
    const hit = g.target(x)
    const fixture = obstacle(m, g.twins, s, at(g.base), hit || at(0))
    const objective = fixture?.kind === 'pair'
    if (!fixture && !hit) continue
    const i = hit?.i
    const target = fixture?.p || hit.p
    const color = objective ? fixture.index.color : g.balls[i]?.color
    const aligned = Math.abs(at(target.y).x - target.x) / s
    let weight,
      swap = false
    if (fixture?.kind === 'forge') weight = 265
    else {
      const pair = !objective && (g.same(i - 1, i) || g.same(i, i + 1))
      if (typeof g.loaded === 'string' || g.loaded === color || g.reserve === color) {
        swap = typeof g.loaded !== 'string' && g.loaded !== color
        weight = objective ? 230 : (pair ? 126 : 25) + i * 0.18
      } else continue
    }
    weight -= aligned * 4 + Number(swap)
    if (weight > priority) {
      priority = weight
      action = { x, swap }
    }
  }
  return action
}

// Eight reversals in half a second along the rail, ignoring motion under 1% of a diameter.
export function watchMotion() {
  const tracks = new WeakMap()
  return (g, tick) => {
    for (const b of g.balls) {
      if (b.d < 0 || b.contact) continue
      let track = tracks.get(b)
      if (!track) {
        tracks.set(b, { d: b.d, direction: 0, turns: [] })
        continue
      }
      const delta = b.d - track.d
      if (Math.abs(delta) < 0.01 * g.size) continue
      if (delta * track.direction < 0) {
        track.turns.push(tick)
        if (track.turns.length > 8) track.turns.shift()
        if (track.turns.length === 8 && tick - track.turns[0] < 60) return { tick, serial: b.serial }
      }
      track.direction = Math.sign(delta)
      track.d = b.d
    }
  }
}

export function play({ level, width, seed, interval, error = 0.3, seconds = 300 }) {
  // A change in aim must not consume a draw from the train or ammunition stream.
  const aimRandom = seeded(seed ^ 0xbf384126)
  let motion = watchMotion()
  function onEvent(type) {
    // A clear splits the train and applies fresh recoil on both sides.
    if (type === 'match') motion = watchMotion()
  }
  const g = new Round(level, width, onEvent, seeded(seed))
  let shots = 0,
    tick = 0,
    next = 0,
    closest = Infinity,
    jitter
  g.begin()
  while (tick < seconds * 120 && (g.state === 'playing' || g.state === 'arriving')) {
    if (g.state === 'playing' && !g.wait && tick >= next) {
      const action = aim(g)
      if (action?.swap) g.swap()
      g.move(action ? action.x + (2 * aimRandom() - 1) * error * g.size : width * 0.08)
      g.shoot()
      shots++
      next = tick + interval
    }
    g.tick(1 / 120)
    tick++
    if (g.state === 'playing') {
      jitter ??= motion(g, tick)
      const head = g.balls.at(-1)
      if (head) closest = Math.min(closest, (g.rail.length - head.d) / g.size)
    }
  }
  const result = g.state === 'won' ? 'won' : g.state === 'draining' ? 'lost' : 'timeout'
  return { result, shots, tick, closest: result === 'lost' ? 0 : closest, jitter }
}
