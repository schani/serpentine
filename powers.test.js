import test from 'node:test'
import assert from 'node:assert/strict'
import { levels, relicNames } from './campaign.js'
import { Round, reverseTime } from './game.js'
import { seeded } from './headless.js'

const step = (game, ticks) => {
  for (let i = 0; i < ticks; i++) game.tick(1 / 120)
}

function setup(type, colors) {
  const events = []
  const level = levels.findIndex((l) => l.debut === type)
  const game = new Round(level, 1440, (name, p) => events.push({ name, ...p }), seeded(4196))
  game.begin()
  if (colors) {
    game.state = 'playing'
    game.speed = 0
    game.rail = { length: 1800, at: (d) => ({ x: d, y: 480, angle: 0 }) }
    game.balls = colors.map((color, serial) => ({
      serial,
      color,
      d: 720 + (serial - (colors.length - 1) / 2) * game.size,
      original: true,
    }))
    game.move(720)
    game.special = type
  }
  return { game, events }
}

test('granting every item on level one uses the usual pickup effects without spending a drop', () => {
  const events = []
  const game = new Round(0, 1440, (name, p) => events.push({ name, ...p }), seeded(12))
  game.begin()
  const { current, next, matchesToDrop } = game
  for (const type of Object.keys(relicNames)) {
    game.collect(type)
    const bonus = events.at(-1)
    assert.equal(bonus.name, 'bonus')
    assert.equal(bonus.type, type)
    assert.equal(bonus.x, game.projection.worldX(game.x, game.base, game.size * 0.946))
    if (type === 'ice') assert.equal(game.freeze, 5)
    else if (type === 'reverse') assert.equal(game.reverse, reverseTime)
    else {
      assert.equal(game.loaded, type)
      assert.equal(game.reserve, current)
      game.swap()
    }
  }
  assert.equal(game.current, current)
  assert.equal(game.next, next)
  assert.equal(game.matchesToDrop, matchesToDrop)
  assert.deepEqual(game.chapter.drops, ['flame'])
})

for (const type of ['lodestone', 'lightning', 'meteor', 'quicksilver']) {
  test(relicNames[type] + ' emerges from the first direct clear, can be held and fires once', () => {
    const { game } = setup(type)
    while (game.state === 'arriving') game.tick(1 / 120)
    game.clear(game.balls.length - 3, game.balls.length - 1, 2)
    assert.equal(game.drops.length, 0)
    game.clear(game.balls.length - 3, game.balls.length - 1)
    const drop = game.drops[0]
    assert.equal(drop.type, type)
    assert.ok(drop.age < 0)
    game.move(drop.x)
    step(game, 240)
    assert.equal(game.loaded, type)
    const { current, next } = game
    game.swap()
    assert.equal(game.loaded, current)
    assert.equal(game.reserve, type)
    game.shoot()
    assert.equal(game.loaded, type)
    assert.equal(game.reserve, next)
    step(game, 18)
    game.shoot()
    assert.equal(game.shots.at(-1).color, type)
    assert.equal(game.loaded, next)
    assert.equal(game.special, null)
  })
}

test('Lodestone lifts two reds over two blue pairs and clears seven in a cascade', () => {
  const { game, events } = setup('lodestone', [3, 0, 1, 1, 0, 1, 1, 0, 3])
  const original = game.balls.slice()
  game.shoot()
  step(game, 55)
  assert.deepEqual(
    game.balls.map((b) => b.color),
    [3, 1, 1, 0, 0, 0, 1, 1, 3],
  )
  assert.equal(game.balls[3], original[1])
  assert.equal(game.balls[5], original[7])
  assert.ok(game.position(original[1]).height > game.size)
  assert.equal(game.position(original[2]).height, 0)
  assert.equal(game.progress, 1 - 9 / game.total)
  step(game, 140)
  assert.deepEqual(
    game.balls.map((b) => b.color),
    [3, 3],
  )
  assert.deepEqual(
    events.filter((p) => p.name === 'match').map((p) => p.depth),
    [1, 2],
  )
  assert.equal(events.filter((p) => p.name === 'shatter').length, 7)
})

test('Lodestone staggers launches, transfers momentum on contact and rebounds before clearing', () => {
  const { game, events } = setup('lodestone', [0, 1, 2, 0, 1, 2, 0])
  const [left, , , hit, , , right] = game.balls
  const p = game.position(hit)
  game.impact({ ...p, color: 'lodestone', y: p.y + game.size }, { i: 3, p })
  const contacts = []
  let rebound = false
  for (let tick = 0; tick < 120 && game.magnets.length; tick++) {
    step(game, 1)
    if (tick === 12) {
      assert.ok(game.position(left).height > 0)
      assert.equal(game.position(right).height, 0)
    }
    if (events.filter((e) => e.name === 'seat').length > contacts.length) {
      contacts.push(tick)
      if (contacts.length === 1) assert.ok(hit.v > 0)
    }
    if (left.pull?.struck && left.flight?.velocity > 0) rebound = true
  }
  assert.equal(contacts.length, 2)
  assert.ok(contacts[1] - contacts[0] >= 4)
  assert.ok(rebound)
  assert.equal(events.filter((e) => e.name === 'match').length, 1)
})

test('long and one-sided pulls clear their neighbors and settle without a position jump', () => {
  for (const targets of [
    [-8, 6],
    [-6, 4],
    [2, 8],
    [-5, -4],
  ]) {
    const colors = Array.from({ length: 17 }, (_, i) =>
      i === 8 || targets.includes(i - 8) ? 0 : 1 + (i % 2),
    )
    const { game } = setup('lodestone', colors)
    const p = game.position(game.balls[8])
    const s = game.size
    game.impact({ color: 'lodestone', x: p.x + 0.4 * s, y: p.y + 0.89 * s }, { i: 8, p })
    let remaining
    for (let i = 0; i < 120 && game.magnets.length; i++) {
      const centers = game.balls.map((b) => game.position(b))
      for (const [j, a] of centers.entries())
        for (const b of centers.slice(j + 1))
          assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.height - b.height) >= 0.98 * s)
      remaining = Math.max(...game.balls.map((b) => Math.abs(b.pull?.offset ?? 0)))
      step(game, 1)
    }
    assert.ok(remaining < 0.01)
    assert.ok(!game.balls.some((b) => b.pull || b.color === 0))
  }
})

test('Lodestone draws both matches from one side without crossing an open gap', () => {
  const { game } = setup('lodestone', [0, 1, 0, 1, 0, 3, 4, 0, 3])
  for (const b of game.balls.slice(6)) b.d += game.size * 2
  game.shoot()
  step(game, 120)
  assert.equal(game.balls.filter((b) => b.color === 0).length, 1)
  assert.equal(game.balls.find((b) => b.color === 0).serial, 7)
})

test('a single nearby match is drawn in and the Lodestone completes the triple', () => {
  const { game, events } = setup('lodestone', [2, 0, 1, 0, 3, 4, 1])
  game.shoot()
  step(game, 48)
  assert.equal(game.magnets[0].attracted.length, 1)
  step(game, 94)
  assert.equal(events.filter((p) => p.name === 'match').length, 1)
  assert.equal(events.filter((p) => p.name === 'shatter').length, 3)
  assert.ok(!game.balls.some((b) => b.color === 0 || b.pull))
})

test('Lightning crosses branches one hop at a time, capped at seven visible matching targets', () => {
  const { game, events } = setup('lightning')
  const { start, end } = game.rail.fork
  game.state = 'playing'
  game.balls = Array.from({ length: 12 }, (_, serial) => ({
    serial,
    d: (start + end) / 2 + (Math.floor(serial / 2) - 3) * game.size,
    color: serial === 1 ? 3 : 2,
    lane: serial % 2,
  }))
  const hidden = { serial: 99, color: 2, d: -500, lane: 0 }
  game.balls.unshift(hidden)
  const p = game.position(game.balls[1])
  game.impact({ ...p, color: 'lightning' }, { i: 1, p })
  assert.equal(game.balls.length, 12)
  step(game, 88)
  assert.equal(game.balls.length, 6)
  assert.ok(game.balls.includes(hidden))
  assert.ok(game.balls.some((b) => b.color === 3))
  const bolts = events.filter((p) => p.name === 'lightning')
  assert.equal(bolts.length, 7)
  assert.ok(bolts.some((p) => Math.abs(p.from.y - p.y) > game.size * 2))
  assert.equal(new Set(events.filter((p) => p.name === 'shatter').map((p) => p.ball.serial)).size, 7)
})

test('Quicksilver takes the contacted color, seats normally and breaks a rear pair of any color', () => {
  const { game, events } = setup('quicksilver', [3, 1, 1, 2, 2])
  game.shoot()
  step(game, 26)
  const ball = game.balls.find((b) => b.contact)
  assert.equal(ball.color, 1)
  assert.ok(ball.contact.silver)
  step(game, 75)
  assert.equal(events.filter((e) => e.name === 'shatter').length, 3)
  const p = game.twins[0]
  game.strikePiece({ color: 'quicksilver' }, { kind: 'pair', index: p.pair, p })
  assert.equal(game.mission.twins.length, 2)
})

test('Meteor smashes successive rows, bypasses armor and reaches the generator behind them', () => {
  const { game, events } = setup('meteor', [1, 2, 0, 3])
  game.balls.forEach((b, i) => {
    b.d = 400 + i * 400
  })
  game.rail.at = (d) => {
    const row = Math.round(d / 400)
    return { x: (row === 4 ? 990 : 720) + d - 400 * row, y: 750 - 150 * row, angle: 0 }
  }
  game.balls[1].bound = true
  game.mission.generators = [{ x: 720, y: 113 }]
  game.mission.forges = [{ hp: 1, left: 12 }]
  game.shoot()
  step(game, 140)
  assert.deepEqual(
    game.balls.map((b) => b.serial),
    [3],
  )
  assert.equal(events.filter((p) => p.name === 'meteor').length, 3)
  assert.equal(events.filter((p) => p.name === 'match').length, 1)
  assert.equal(game.mission.forges[0].hp, 0)
  assert.equal(game.shots.length, 0)
})
