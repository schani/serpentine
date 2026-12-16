import test from 'node:test'
import assert from 'node:assert/strict'
import { Round, reverseTime } from './game.js'
import { levels } from './campaign.js'

const fireball = levels.findIndex((l) => l.intro === 'Fireball')
function setup(colors, level = 0) {
  const game = new Round(level, 1440, () => {})
  game.state = 'playing'
  game.balls = colors.map((color, i) => ({ color, original: true, d: 600 + i * game.size, depth: 0 }))
  return game
}
function run(game, seconds) {
  for (let i = 0; i < seconds * 120; i++) game.tick(1 / 120)
}

test('a shot into a pair starts a two-step cascade', () => {
  const game = setup([0, 0, 1, 1, 0])
  const p = game.rail.at(game.balls[2].d)
  game.impact({ ...p, color: 1 }, { i: 2, p })
  assert.equal(game.balls.length, 6)
  run(game, 0.2)
  assert.equal(game.balls.length, 6)
  run(game, 0.16)
  assert.equal(game.balls.length, 3)
  run(game, 0.45)
  assert.equal(game.balls.length, 0)
  assert.equal(game.drops.length, 0)
  run(game, 1)
  assert.equal(game.state, 'won')
})

test('the third uninterrupted match builds a combo without a pickup', () => {
  const game = setup([0, 0, 1, 1, 2, 2, 3, 3])
  for (const color of [0, 1, 2]) {
    const p = game.rail.at(game.balls[0].d)
    game.impact({ ...p, color }, { i: 0, p })
    run(game, 0.38)
  }
  assert.equal(game.drops.length, 0)
  assert.equal(game.combo, 3)
  const p = game.rail.at(game.balls[0].d)
  game.impact({ ...p, color: 0 }, { i: 0, p })
  run(game, 0.38)
  assert.equal(game.combo, 0)
  assert.equal(game.balls.length, 3)
})

test('catching ice and flame freezes the train and loads one fireball', () => {
  const game = setup([0, 1, 2])
  game.drops = ['ice', 'flame'].map((type) => ({ type, x: game.x, y: game.base, v: 100 }))
  game.tick(0.005)
  assert.equal(game.freeze, 5)
  assert.equal(game.special, 'flame')
  const d = game.balls[0].d
  run(game, 1)
  assert.equal(game.balls[0].d, d)
  game.move(game.rail.at(d).x)
  game.shoot()
  run(game, 2)
  assert.equal(game.special, null)
  assert.equal(game.state, 'won')
})

test('Reverse pulls the same marbles into the source, brakes, then feeds them back in order', () => {
  const g = setup(Array.from({ length: 28 }, (_, i) => i % 4))
  g.placeTrain(25 * g.size)
  const original = g.balls.slice()
  const front = original.at(-1)
  let returns = 0
  g.emit = (type, p) => {
    if (type !== 'return') return
    assert.equal(p.x, g.rail.at(0).x)
    assert.ok(p.speed > 0)
    returns++
  }
  g.drops = [{ type: 'reverse', x: g.x, y: g.base, v: 10 }]
  g.tick(1 / 120)
  assert.equal(g.reverse, reverseTime)
  const progress = g.progress
  run(g, 0.71)
  const start = front.v
  run(g, 1)
  const peak = front.v
  run(g, reverseTime - 1.71)
  assert.ok(peak < start && start < 0 && front.v > peak && front.v < 0)
  assert.ok(Math.abs(peak / g.size + 3) < 0.06)
  assert.ok(returns >= 7 && returns <= 9)
  assert.ok(Math.abs(front.d / g.size - 17) < 0.24)
  run(g, 1)
  assert.equal(g.reverse, 0)
  assert.ok(front.v > 0)
  run(g, 35)
  assert.ok(original[0].d >= 0)
  assert.equal(g.progress, progress)
  assert.deepEqual(g.balls, original)
})

test('a short train can disappear entirely into the source without ending the level', () => {
  const g = setup([2, 0, 1])
  g.placeTrain(3 * g.size)
  g.reverse = reverseTime
  run(g, 1.96)
  assert.equal(g.state, 'playing')
  assert.ok(g.balls.every((b) => b.d < 0))
  assert.equal(g.target(g.x), null)
  run(g, 2)
  assert.ok(g.balls.every((b) => b.d > 0))
})

test('shots still hit and clear pairs while the train is reversing', () => {
  const g = setup([0, 0, 2, 3])
  g.rail.at = (d) => ({ x: 720, y: 1200 - d, angle: -Math.PI / 2 })
  g.reverse = reverseTime
  g.current = 0
  g.move(720)
  g.shoot()
  run(g, 1)
  assert.ok(g.reverse > 0)
  assert.deepEqual(g.balls.map((b) => b.color), [2, 3])
})

test('the gate swallows the final marble before a retry waits for input', () => {
  const game = setup([1])
  game.balls[0].d = game.rail.length - 0.5
  run(game, 0.2)
  assert.equal(game.state, 'draining')
  assert.equal(game.balls.length, 1)
  run(game, 1)
  assert.equal(game.state, 'lost')
  assert.equal(game.balls.length, 0)
  const retry = new Round(game.level, 1440, () => {})
  run(retry, 10)
  assert.equal(retry.state, 'ready')
})

test('the gate takes the whole chain at an increasing speed and cannot be interrupted', () => {
  const g = setup(Array.from({ length: 50 }, (_, i) => i % 3))
  g.placeTrain(g.rail.length)
  const progress = g.progress,
    x = g.x,
    current = g.currentId
  const sounds = [],
    speeds = []
  g.emit = (event, p) => {
    sounds.push(event)
    if (event === 'swallow') speeds.push(p.speed)
  }
  g.tick(1 / 120)
  assert.equal(g.state, 'draining')
  g.drops = [{ x, y: g.base, v: 100, type: 'ice' }]
  for (let i = 0; i < 600; i++) {
    g.shoot()
    g.swap()
    g.move(x + 105)
    g.tick(1 / 120)
    assert.equal(g.progress, progress)
    assert.equal(g.freeze, 0)
  }
  assert.equal(g.x, x)
  assert.equal(g.currentId, current)
  assert.equal(g.shots.length, 0)
  assert.deepEqual(sounds, ['breach', ...Array(50).fill('swallow'), 'lost'])
  assert.ok(speeds.every((v, i) => !i || v > speeds[i - 1]))
  assert.equal(g.state, 'lost')
})

test('both fork arms and the marbles behind the entrance drain even across a resize', () => {
  let taken = 0
  const g = new Round(
    levels.findIndex((l) => l.name === 'Solar Eclipse'),
    1440,
    (event) => {
      if (event === 'swallow') taken++
    },
  )
  g.begin()
  while (g.state === 'arriving') g.tick(1 / 120)
  const count = g.balls.length
  assert.ok(g.balls.some((b) => b.d < 0))
  for (const lane of [0, 1])
    assert.ok(g.balls.some((b) => b.lane === lane && b.d > g.rail.fork.start && b.d < g.rail.fork.end))
  const head = g.balls.at(-1)
  head.d = g.rail.length - 0.1
  head.v = 2 * g.size
  g.tick(1 / 120)
  assert.equal(g.state, 'draining')
  run(g, 1.25)
  g.resize(540)
  run(g, 5)
  assert.equal(g.state, 'lost')
  assert.equal(taken, count)
  assert.equal(g.balls.length, 0)
})

test('the board can resize during a round without losing progress', () => {
  const game = setup([1, 1, 2, 0])
  const progress = game.progress
  game.resize(540)
  game.resize(1700)
  assert.equal(game.progress, progress)
  assert.ok(game.balls.every((b, i) => !i || b.d - game.balls[i - 1].d >= game.size - 0.001))
})

test('fire replaces the loaded marble and survives swaps until spent', () => {
  const game = setup([0, 1, 2, 3])
  game.current = 0
  game.next = 1
  game.drops = [{ type: 'flame', x: game.x, y: game.base, v: 10 }]
  game.tick(0.001)
  assert.equal(game.loaded, 'flame')
  game.swap()
  assert.equal(game.loaded, 0)
  assert.equal(game.reserve, 'flame')
  game.swap()
  game.shoot()
  assert.equal(game.shots[0].color, 'flame')
  assert.equal(game.shots[0].fire, true)
  assert.equal(game.loaded, 0)
  assert.equal(game.reserve, 1)
  assert.equal(game.special, null)
})

test('a normal shot with fire held advances the color queue and reloads fire', () => {
  const game = setup([0, 1, 2])
  game.current = 0
  game.next = 2
  game.special = 'flame'
  game.swap()
  game.shoot()
  assert.equal(game.shots[0].color, 0)
  assert.equal(game.shots[0].fire, false)
  assert.equal(game.loaded, 'flame')
  assert.equal(game.reserve, 2)
})

test('a miss pushes the train from contact and settles without changing the spacing', () => {
  const game = setup([0, 1, 2])
  const p = game.rail.at(game.balls[1].d)
  game.impact({ ...p, color: 3 }, { p, i: 1 })
  assert.equal(game.balls.length, 4)
  assert.equal(game.balls[1].contact.age, 0)
  const left = game.balls[0].d,
    right = game.balls[2].d
  run(game, 0.08)
  assert.ok(game.balls[0].d < left && game.balls[2].d > right)
  assert.ok(game.balls[1].contact.width > 0 && game.balls[1].contact.width < 1)
  run(game, 0.3)
  for (const [i, b] of game.balls.entries()) {
    assert.ok(!b.contact)
    if (i > 0) assert.ok(Math.abs(b.d - game.balls[i - 1].d - game.size) < 0.01)
  }
})

test('only direct clears earn pickups, with at least eight seconds between drops', () => {
  const g = setup(
    Array.from({ length: 60 }, (_, i) => i % 4),
    fireball,
  )
  g.balls.forEach((b, i) => (b.d = 80 + i * g.size))
  const clear = (depth = 1) => g.clear(0, 2, depth)
  for (let i = 0; i < 7; i++) clear()
  clear(2)
  g.impact({ fire: true }, { p: g.position(g.balls[0]), i: 0 })
  assert.equal(g.drops.length, 0)
  clear()
  assert.equal(g.drops.length, 1)
  g.drops = []
  for (let i = 0; i < 8; i++) clear()
  assert.equal(g.drops.length, 0)
  run(g, 8.1)
  clear()
  assert.equal(g.drops.length, 1)
})

test('a matching shot clicks at contact and the returning train clicks on closing', () => {
  const g = setup([0, 0, 1, 1, 0])
  const events = []
  g.emit = (type) => events.push(type)
  const p = g.rail.at(g.balls[2].d)
  g.impact({ ...p, color: 1 }, { p, i: 2 })
  run(g, 0.7)
  assert.deepEqual(
    events.filter((t) => ['hit', 'seat', 'join', 'match'].includes(t)),
    ['hit', 'seat', 'match', 'join', 'match'],
  )
})

test('joining runs retain mass-weighted momentum and coast after contact', () => {
  const g = setup([0, 1, 2, 3])
  g.balls[3].d += 0.25
  for (const b of g.balls) b.v = 100
  g.balls[3].v = -700
  const dt = 0.001
  const rear = g.speed + (100 - g.speed) * Math.exp(-3.2 * dt)
  const front = -0.44 * g.size + (-700 + 0.44 * g.size) * Math.exp(-3.2 * dt)
  g.advance(dt)
  for (const b of g.balls) assert.ok(Math.abs(b.v - (3 * rear + front) / 4) < 0.001)
  const x = g.balls[0].d
  g.advance(0.01)
  assert.ok(g.balls[0].d < x)
})
test('a gap stops an impulse and doubling the moving mass halves its velocity change', () => {
  const g = setup([0, 1, 0])
  g.balls[2].d += 80
  for (const b of g.balls) b.v = 0
  g.impulse(0, 400)
  assert.deepEqual(
    g.balls.map((b) => b.v),
    [200, 200, 0],
  )
  g.impulse(2, 400)
  assert.equal(g.balls[2].v, 400)
})

test('shots stay on the launch column up to contact at both limits', () => {
  for (const width of [540, 1440, 2050]) {
    for (const side of [-1, 1]) {
      const g = new Round(0, width, () => {})
      g.begin()
      run(g, g.rollTime)
      g.move(width * side * 2)
      const x = g.x
      g.shoot()
      g.move(width / 2)
      assert.equal(g.shots[0].x, x)
      const y = 475,
        z = g.size * 0.66
      const p = { x: g.projection.worldX(x, y, z), y, angle: 0 }
      g.rail.at = () => p
      const hit = g.target(g.shots[0].x)
      assert.ok(Math.abs(g.projection.screenX(hit.x, hit.y, z) - x) < 1e-6)
      assert.ok(Math.abs(Math.hypot(hit.x - p.x, hit.y - y) - 0.98 * g.size) < 1e-6)
    }
  }
})

test('a bonus stays inside a breaking marble until the shell separates, then arcs down', () => {
  const g = setup([1, 1, 1, 1, 2], fireball)
  const armored = g.balls[2]
  armored.bound = true
  g.matchesToDrop = 1
  g.clear(0, 3)
  const drop = g.drops[0]
  const shell = g.fractures.find((p) => p.core)
  assert.notEqual(shell.ball, armored)
  assert.equal(g.fractures.length, 3)
  assert.equal(drop.age, shell.age)
  assert.equal(drop.y, shell.y)
  assert.equal(g.projection.worldX(drop.x, drop.y, drop.z * g.size), shell.x)
  const start = drop.z
  const breaks = []
  g.emit = (type, p) => {
    if (type === 'shatter') breaks.push(p)
  }
  run(g, 0.05)
  assert.equal(breaks.length, 0)
  assert.equal(drop.z, start)
  assert.equal(drop.y, shell.y)
  run(g, 2 / 120)
  assert.equal(breaks[0], shell)
  assert.equal(shell.age, drop.age)
  assert.ok(drop.z > start && drop.vz > 0)
  g.move(drop.x)
  run(g, 1)
  assert.equal(g.drops.length, 1)
  assert.ok(drop.z > 2 && drop.vz < 0)
  run(g, 1.2)
  assert.equal(g.drops.length, 0)
})

test('an off-center pickup falls straight from the match into the launcher', () => {
  const g = setup([1, 1, 1, 2], fireball)
  const p = g.rail.at(g.balls[1].d)
  g.matchesToDrop = 1
  g.clear(0, 2)
  const drop = g.drops[0]
  g.move(g.projection.screenX(p.x, p.y, g.size * 0.66))
  assert.equal(g.x, drop.x)
  let caught
  g.emit = (type, data) => {
    if (type === 'bonus') caught = data
  }
  run(g, 2.2)
  assert.equal(caught.type, drop.type)
  assert.ok(Math.abs(g.projection.screenX(caught.x, caught.y, g.size * 0.946) - g.x) < 1e-6)
})

test('every round starts empty and feeds one continuous train through the entry', () => {
  for (const level of levels.keys()) {
    const events = []
    const g = new Round(level, 1440, (type) => events.push(type))
    g.resize(1360)
    assert.ok(g.balls.every((b) => b.d < 0))
    g.shoot()
    run(g, 0.48)
    assert.equal(g.state, 'arriving')
    assert.ok(g.balls.at(-1).d > 0 && g.balls.at(-1).d < g.opening * 0.5)
    g.resize(1440)
    let last = g.balls.at(-1).d
    while (g.state === 'arriving') {
      g.tick(1 / 120)
      const step = g.balls.at(-1).d - last
      assert.ok(step >= (g.rail.fork ? -g.size * 0.05 : 0) && step < g.size)
      last = g.balls.at(-1).d
    }
    assert.equal(g.state, 'playing')
    assert.ok(Math.abs(last - g.opening) < (g.rail.fork ? 1.5 * g.size : 0.001))
    assert.equal(events[0], 'open')
    assert.equal(events.at(-1), 'brake')
    assert.equal(events.filter((e) => e === 'feed').length, g.balls.filter((b) => b.d >= 0).length)
  }
})

test('a wedged marble moves the lighter side farther and the trough damps sideways motion', () => {
  const g = setup([0, 1, 2, 3, 1, 3])
  g.rail.at = (d) => ({ x: d, y: 400, angle: 0 })
  g.speed = 0
  const p = g.rail.at(g.balls[1].d)
  const left = g.balls[0],
    right = g.balls[1]
  const x0 = left.d,
    x1 = right.d
  g.impact({ x: p.x - 0.4 * g.size, y: p.y + 0.9 * g.size, color: 2 }, { p, i: 1 })
  run(g, 0.05)
  assert.ok(g.position(right).y < 400)
  assert.ok(x0 - left.d > right.d - x1)
  const center = g.balls.reduce((sum, b) => sum + b.d, 0)
  run(g, 0.46)
  assert.equal(g.position(right).y, 400)
  assert.ok(Math.abs(center - g.balls.reduce((sum, b) => sum + b.d, 0)) < 0.001)
  assert.ok(Math.abs(right.d - left.d - 2 * g.size) < 0.001)
})

test('braking closes running clearance and hands off at normal drive speed', () => {
  const g = new Round(0, 1440, () => {})
  g.begin()
  const front = g.balls.at(-1)
  const speeds = []
  let previous = front.d
  for (let i = 1; g.state === 'arriving'; i++) {
    g.tick(1 / 120)
    if (i === 110) assert.ok(front.d - g.balls.at(-2).d > g.size * 1.04)
    if (i % 60 === 0) speeds.push(front.v)
    if (g.state === 'playing') assert.ok(Math.abs(120 * (front.d - previous) - g.speed) < 0.1)
    previous = front.d
  }
  assert.ok(
    speeds[1] > speeds[2] && speeds[2] > speeds[3] && speeds[3] > speeds[4] && speeds[4] > speeds[5],
  )
  assert.ok(Math.abs(front.d - g.balls.at(-2).d - g.size) < 0.01)
})
test('impact lifts the shot and neighbors, stops at a gap, and lands before matching', () => {
  const g = setup([0, 1, 1, 2, 3])
  const hit = g.balls[2],
    neighbor = g.balls[1],
    isolated = g.balls[4]
  isolated.d += 150
  const p = g.rail.at(hit.d)
  const events = []
  g.emit = (t) => events.push(t)
  g.impact({ ...p, y: p.y + g.size * 0.98, color: 1 }, { p, i: 2 })
  const shot = g.balls.find((b) => b.contact)
  run(g, 0.12)
  assert.ok(g.position(shot).height > 0.75 * g.size)
  assert.ok(g.position(hit).height > g.position(neighbor).height)
  assert.equal(g.position(isolated).height, 0)
  assert.equal(events.includes('match'), false)
  run(g, 0.29)
  assert.ok(events.indexOf('land') > 0 && events.indexOf('land') < events.indexOf('seat'))
  assert.ok(events.indexOf('match') > events.indexOf('seat'))
})
test('swaps and insertion preserve the identity of a marble', () => {
  const g = setup([0, 1, 2])
  const reserve = g.nextId
  g.swap()
  g.shoot()
  const shot = g.shots.pop()
  assert.equal(shot.serial, reserve)
  const p = g.rail.at(g.balls[0].d)
  g.impact({ ...shot, ...p }, { p, i: 0 })
  assert.equal(g.balls.find((b) => b.contact).serial, reserve)
})

test('shots can hit, seat and clear before the train finishes arriving', () => {
  const events = []
  const g = new Round(0, 1440, (type) => events.push(type))
  g.begin()
  g.move(405)
  g.current = 3
  for (const b of g.balls) b.color = b.serial % 2
  g.shoot()
  g.shoot()
  assert.equal(g.shots.length, 1)
  run(g, 0.16)
  g.move(560)
  g.current = 2
  g.shoot()
  assert.equal(g.shots.length, 2)
  run(g, 0.9)
  assert.equal(g.state, 'arriving')
  assert.equal(events.filter((e) => e === 'seat').length, 2)
  assert.equal(g.balls.length, g.total + 2)
  const seated = g.balls.filter((b) => !b.original)
  const before = seated.map((b) => b.d)
  run(g, 2.5)
  assert.equal(g.state, 'playing')
  assert.ok(seated.every((b, i) => g.balls.includes(b) && b.d > before[i]))
  assert.equal(events.filter((e) => e === 'brake').length, 1)
  assert.equal(
    events.filter((e) => e === 'feed').length,
    g.balls.filter((b) => b.original && b.d >= 0).length,
  )

  const match = new Round(0, 1440, () => {})
  match.begin()
  match.move(405)
  match.current = 0
  for (const b of match.balls) b.color = b.serial >= match.total - 8 ? 0 : 1
  match.shoot()
  run(match, 1)
  assert.equal(match.state, 'arriving')
  assert.equal(match.balls.length, match.total - 8)
  run(match, 2.6)
  assert.equal(match.balls.length, match.total - 8)
  assert.equal(match.state, 'playing')
})

test('moving marbles can intercept a shot even when both endpoints miss', () => {
  const g = setup([1])
  g.rail.at = () => ({ x: 780, y: 400, angle: 0 })
  const previous = new Map([[g.balls[0], { x: 660, y: 400, angle: 0 }]])
  assert.equal(g.target(720, 410, 390), null)
  const hit = g.target(720, 410, 390, previous)
  assert.ok(hit.y < 410 && hit.y > 400)
  assert.ok(Math.abs(Math.hypot(hit.x - hit.p.x, hit.y - hit.p.y) - 0.98 * g.size) < 1e-6)
})

test('moving aim from center to seam trades lift for separation on either side', () => {
  function strike(offset) {
    const g = setup([0, 1, 2, 1, 0])
    g.speed = 0
    const ball = g.balls[2]
    const neighbor = g.balls[offset <= 0 ? 1 : 3]
    const d = ball.d
    g.rail.at = (x) => ({ x: 720 + (x - d) - offset * g.size, y: 400, angle: 0 })
    const hit = g.target(720)
    g.impact({ x: hit.x, y: hit.y, color: 3 }, hit)
    const shot = g.balls.find((b) => b.contact)
    let height = 0,
      lift = 0,
      spread = 0
    const duration = shot.contact.duration
    for (let i = 0; i < 60; i++) {
      g.tick(1 / 120)
      height = Math.max(height, g.position(shot).height)
      lift = Math.max(lift, g.position(ball).height)
      spread = Math.max(spread, Math.abs(ball.d - neighbor.d))
    }
    assert.ok(Math.abs(Math.abs(ball.d - neighbor.d) / g.size - 2) < 0.001)
    assert.ok(!shot.contact)
    return { height, lift, spread, duration }
  }
  const center = strike(0)
  for (const side of [-1, 1]) {
    const blend = strike(side * 0.25)
    const seam = strike(side * 0.5)
    assert.equal(seam.height, 0)
    assert.equal(seam.lift, 0)
    assert.ok(center.height > blend.height && blend.height > 0)
    assert.ok(center.lift > blend.lift && blend.lift > 0)
    assert.ok(center.spread < blend.spread && blend.spread < seam.spread)
    assert.ok(center.duration > blend.duration && blend.duration > seam.duration)
  }
})

test('shooting immediately launches the loaded marble and respects the cooldown', () => {
  const g = setup([1, 2, 3])
  const id = g.currentId
  g.shoot()
  g.shoot()
  assert.equal(g.shots.length, 1)
  assert.equal(g.shots[0].serial, id)
  assert.equal(g.shots[0].speed, 1450)
  run(g, 0.15)
  g.special = 'flame'
  g.shoot()
  assert.equal(g.shots.at(-1).speed, 1320)
  assert.equal(g.special, null)
})

test('one late tap survives impact slowdown, early taps and swaps do not queue shots', () => {
  for (const action of ['early', 'swap', 'late']) {
    const g = setup([1, 2, 3])
    const fired = []
    g.emit = (type, p) => { if (type === 'shoot') fired.push(p.serial) }
    g.shoot()
    for (let i = 0; i < 36; i++) {
      if (i === (action === 'early' ? 6 : 10)) {
        g.shoot()
        g.shoot()
        if (action === 'swap') g.swap()
      }
      g.tick(0.17 / 120, 1 / 120)
      assert.equal(fired.length, action === 'late' && i >= 15 ? 2 : 1)
    }
  }
})

test('the music follows the distance to the exit in either direction', () => {
  const g = setup([1])
  for (const [distance, tension] of [[14, 0], [6, 0.5], [0, 1], [12, 0]]) {
    g.placeTrain(g.rail.length - distance * g.size)
    assert.ok(Math.abs(g.tension - tension) < 1e-6)
  }
})
