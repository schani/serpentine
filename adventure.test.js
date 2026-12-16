import test from 'node:test'
import assert from 'node:assert/strict'
import { Round, reverseTime } from './game.js'
import { levels } from './campaign.js'
import { obstacle } from './mechanics.js'
import { play, seeded, watchMotion } from './headless.js'

function run(g, seconds) {
  for (let i = 0; i < Math.round(seconds * 120); i++) g.tick(1 / 120)
}
const chapter = (name) => levels.findIndex((l) => l.name === name)
const split = chapter('Twin Peaks')
const pairs = chapter('Serpent Bend')
const forges = chapter('Obsidian Falls')
const eclipse = chapter('Solar Eclipse')
const chains = chapter('River of Jade')
const polar = chapter('Polar Night')
function setup(level = chapter('Broken Steps'), width = 1440) {
  const events = []
  const g = new Round(level, width, (type, p) => events.push({ type, ...p }))
  g.state = 'playing'
  g.balls = []
  return { g, events }
}
const marble = (d, color, serial, extra = {}) => ({ d, color, serial, depth: 0, lane: 0, ...extra })
const column = (g, p) => g.projection.screenX(p.x, p.y, g.size * 0.66)

test('the first pair opens a shot for the reserve on the same line', () => {
  for (const level of ['Broken Steps', 'Moonwell', 'Still Waters']) {
    for (const width of [540, 565, 768, 850, 960, 1440, 2050]) {
      let cleared = false
      const g = new Round(chapter(level), width, (type) => {
        if (type === 'match') cleared = true
      }, seeded(width))
      g.begin()
      while (g.state === 'arriving') g.tick(1 / 120)
      if (level === 'Broken Steps') run(g, 1.5)
      g.shoot()
      for (let i = 0; i < 120 && !cleared; i++) g.tick(1 / 120)
      assert.ok(cleared)
      run(g, 0.2)
      g.shoot()
      run(g, 1)
      assert.equal(g.mission.gaps, 1, level + ' at ' + width)
    }
  }
})

test('Moonwell and Still Waters offer a one-shot cascade instead', () => {
  for (const level of ['Moonwell', 'Still Waters']) {
    let depth = 0
    const g = new Round(chapter(level), 1440, (type, p) => {
      if (type === 'match') depth = p.depth
    }, seeded(2))
    g.begin()
    while (g.state === 'arriving') g.tick(1 / 120)
    const line = g.balls
    const i = line.findIndex((b, j) => b.color === g.loaded && g.same(j, j + 1) &&
      g.same(j - 2, j - 1) && line[j - 1].color === line[j + 2]?.color)
    assert.ok(i >= 0)
    const x = column(g, g.rail.at(line[i].d + 0.9 * g.size))
    assert.ok(Math.abs(x - g.x) > 2 * g.size)
    g.move(x)
    g.shoot()
    run(g, 1.6)
    assert.ok(depth >= 2, level)
    assert.equal(g.mission.gaps, 0)
  }
})

test('a shot must cross a gap and actually clear before it earns recoil', () => {
  for (const [x, color, success] of [
    [720, 1, true],
    [720, 2, false],
    [520, 1, false],
  ]) {
    const { g, events } = setup()
    g.rail = {
      length: 2400,
      at(d) {
        return d <= 840 ? { x: d, y: 510, angle: 0 } : { x: x + 26 - (d - 1200), y: 230, angle: Math.PI }
      },
    }
    g.speed = 0
    g.balls = [marble(630, 2, 1), marble(810, 3, 2), marble(1200, 1, 3), marble(1252, 1, 4)]
    g.current = color
    g.move(x)
    g.shoot()
    run(g, 0.27)
    assert.equal(g.mission.gaps, 0)
    run(g, 0.45)
    assert.equal(
      events.some((e) => e.type === 'match'),
      color === 1,
    )
    assert.equal(g.mission.gaps, Number(success))
    assert.equal(
      events.some((e) => e.type === 'trick'),
      success,
    )
    if (success) assert.ok(g.balls.at(-1).v < 0)
  }
})

test('narrow and consecutive openings increase recoil', () => {
  const recoil = (widths) => {
    const { g } = setup()
    g.balls = [marble(500, 0, 1)]
    g.trick({ passes: widths.map((width) => ({ width })) }, {})
    return -g.balls[0].v
  }
  assert.ok(recoil([2]) > recoil([4]))
  assert.ok(recoil([2, 2]) > recoil([2]))
})

test('chains shield exactly one match, fire breaks through', () => {
  const { g } = setup(chains)
  g.rail.at = (d) => ({ x: d, y: 400, angle: 0 })
  const group = () => [marble(668, 1, 1), marble(720, 1, 2, { bound: true }), marble(772, 1, 3)]
  g.balls = group()
  assert.ok(g.match(1, 1))
  assert.equal(g.balls.length, 1)
  assert.equal(g.mission.broken, 1)
  assert.equal(g.balls[0].bound, false)
  g.balls.push(marble(772, 1, 4), marble(824, 1, 5))
  assert.ok(g.match(1, 1))
  assert.equal(g.balls.length, 0)
  g.balls = group()
  g.impact({ fire: true }, { p: g.position(g.balls[1]), i: 1 })
  assert.equal(g.balls.length, 0)
})

test('a center shot passes through the fork and hits the back rail', () => {
  for (const level of [split, eclipse]) {
    const { g, events } = setup(level)
    const { start, end } = g.rail.fork
    g.speed = 0
    g.balls = [marble(start - 180, 2, 0), marble((start + end) / 2, 1, 1)]
    const target = g.position(g.balls[1])
    g.move(column(g, target))
    g.shoot()
    run(g, 0.4)
    assert.ok(events.some((e) => e.type === 'hit'))
    assert.equal(g.balls[0].lane, 0)
  }
})

test('separated colors reunite at the merge', () => {
  const { g, events } = setup(split)
  const { end } = g.rail.fork
  g.balls = [marble(end - 35, 2, 0, { lane: 1 }), marble(end + 17, 2, 1), marble(end + 69, 2, 2)]
  assert.equal(g.match(1, 1), false)
  run(g, 0.5)
  assert.equal(g.balls.length, 3)
  run(g, 0.65)
  assert.ok(events.some((e) => e.type === 'merge'))
  assert.equal(g.balls.length, 0)
})

test('both fork arms pack independently during rollout', () => {
  for (const width of [540, 1440, 2050])
    for (const level of [split, eclipse]) {
      const g = new Round(level, width, () => {})
      const { start, end } = g.rail.fork
      g.begin()
      run(g, g.rollTime + 1.5)
      for (const lane of [0, 1]) {
        const arm = g.balls.filter((b) => b.d >= start + g.size && b.d < end && b.lane === lane)
        assert.ok(arm.length >= ((end - start) / g.size) * 0.5)
        for (let j = 1; j < arm.length; j++) {
          const gap = arm[j].d - arm[j - 1].d - g.size
          if (j === 1 && gap > 0.1) {
            assert.ok(
              gap < g.size * 0.5 && arm[0].v > arm[1].v,
              'incoming marble must be catching the tail',
            )
          } else assert.ok(Math.abs(gap) < 0.1, 'each lane must close its own gaps')
        }
      }
    }
})

test('a resize queues overflow behind the fork without stacking marbles', () => {
  const g = new Round(eclipse, 1440, () => {})
  g.begin()
  run(g, 8)
  const count = g.balls.length
  for (const width of [540, 2050, 1440]) {
    g.resize(width)
    assert.equal(g.balls.length, count)
    for (const line of g.lines())
      for (let i = 1; i < line.length; i++) assert.ok(line[i].d - line[i - 1].d >= g.size - 0.1)
    g.tick(1 / 120)
  }
})

test('a shot into one branch leaves the parallel branch alone', () => {
  for (const lane of [0, 1]) {
    const { g } = setup(split)
    const d = g.rail.fork.start + 5 * g.size
    g.speed = 0
    g.balls = [0, 1].flatMap((j) =>
      [0, 1].map((arm) => marble(d + g.size * j, 2, j * 2 + arm, { lane: arm })),
    )
    const other = g.balls.filter((b) => b.lane !== lane)
    const p = g.position(g.balls[lane])
    g.impact({ ...p, color: 2, y: p.y + g.size * 0.98, serial: 18 }, { p, i: lane })
    run(g, 0.1)
    assert.deepEqual(
      other.map((b) => [b.d, b.v, g.position(b).height]),
      [
        [d, 0, 0],
        [d + g.size, 0, 0],
      ],
    )
    run(g, 0.35)
    assert.deepEqual(g.balls, other)
  }
})

test('a fireball crosses the fork once, with radial fractures and recoil on both tracks', () => {
  const { g, events } = setup(split)
  const { start, end } = g.rail.fork
  const mid = (start + end) / 2
  g.speed = 0
  g.balls = Array.from({ length: 9 }, (_, i) =>
    [0, 1].map((lane) => marble(mid + (i - 4) * g.size, i % 3, i * 2 + lane, { lane, bound: !lane })),
  ).flat()
  const p = g.position(g.balls[9])
  g.special = 'flame'
  g.move(column(g, p))
  g.shoot()
  run(g, 0.18)
  assert.deepEqual(new Set(g.balls.map((b) => b.serial)), new Set([0, 1, 2, 4, 12, 14, 16, 17]))
  assert.ok(g.balls.every((b) => (b.d - mid) * b.v > 0))
  assert.equal(events.filter((e) => e.type === 'match').length, 1)
  assert.equal(g.combo, 1)
  assert.equal(g.fractures.length, 10)
  for (const f of g.fractures) {
    assert.ok(f.blast)
    assert.ok(Math.abs(f.dx - (f.x - p.x)) < 1e-6 && Math.abs(f.dy - (f.y - p.y)) < 1e-6)
  }
  assert.ok(g.fractures.find((f) => f.ball.serial === 8).delay > 0.08)
  run(g, 0.18)
  assert.equal(events.filter((e) => e.type === 'shatter').length, 10)
})

test('a blast reaches distant bends on the same rail but skips gaps and marbles still inside the gate', () => {
  const { g } = setup()
  g.rail.at = (d) => ({ x: d < 900 ? Math.max(0, d) + 340 : 400, y: d < 900 ? 500 : 330, angle: 0 })
  g.balls = [-10, 60, 350, 430, 1000].map((d, i) => marble(d, i, i))
  g.impact({ fire: true, passes: [{ width: 2 }] }, { p: g.position(g.balls[1]), i: 1 })
  assert.deepEqual(
    g.balls.map((b) => b.serial),
    [0, 2, 3],
  )
  assert.equal(g.mission.gaps, 1)
})

test('simultaneous arrivals recoil, take turns and leave a solid single train', () => {
  const { g, events } = setup(split)
  const { end } = g.rail.fork,
    s = g.size
  g.balls = Array.from({ length: 6 }, (_, i) =>
    [0, 1].map((lane) => marble(end - (6.2 - i) * s, (i % 2) + lane * 2, i * 2 + lane, { lane, v: s * 2 })),
  ).flat()
  run(g, 0.18)
  assert.equal(events.filter((e) => e.type === 'merge').length, 1)
  assert.ok(g.balls.some((b) => b.v < 0 && b.flight?.height > 0))
  assert.ok(g.balls.some((b) => b.v > 0 && b.flight?.height > 0))
  run(g, 8)
  const exit = g.balls.filter((b) => b.d >= end)
  assert.ok(exit.length >= 4)
  for (let i = 1; i < exit.length; i++) {
    assert.notEqual(exit[i].lane, exit[i - 1].lane)
    assert.ok(Math.abs(exit[i].d - exit[i - 1].d - s) < 0.1)
  }
  assert.equal(new Set(g.balls.map((b) => b.serial)).size, 12)
})

test('a detached run rolls back through the split without repeated feed kicks', () => {
  const { g } = setup(eclipse, 540)
  const s = g.size
  const { start } = g.rail.fork
  g.balls = [-7, -0.01, 0.99, 6, 8].map((d, i) =>
    marble(start + d * s, i, i, { lane: Number(i === 3), v: -0.44 * s }),
  )
  const motion = watchMotion()
  const tail = g.balls[1]
  const from = tail.d
  for (let i = 0; i < 120; i++) {
    g.tick(1 / 120)
    assert.equal(motion(g, i), undefined)
  }
  assert.ok(Math.abs(tail.d - (from - 0.44 * s)) < 0.001)
})

test('feeding a branch keeps an original marble coupled to a player shot', () => {
  const { g, events } = setup(eclipse, 2050)
  const { start } = g.rail.fork
  g.balls = [0.1, 1.1, 2.1, 7].map((d, i) =>
    marble(start + d * g.size, [0, 1, 1, 2][i], i, { original: i !== 1, v: g.speed }),
  )
  run(g, 0.5)
  assert.ok(!events.some((e) => e.type === 'join'))
  assert.ok(g.touching(1))
})

test('recoil through the merge stays on the open arm and hits the waiting train once', () => {
  const { g, events } = setup(eclipse, 540)
  const s = g.size
  const { start, end } = g.rail.fork
  g.balls = [start - 10 * s, end - 1.05 * s, end - s, end, end + s].map((d, i) =>
    marble(d, i, i, { lane: Number(i === 2 || i === 3), v: i === 2 || i === 3 ? 0 : -0.44 * s }),
  )
  const reversing = g.balls[3]
  run(g, 1)
  assert.equal(events.filter((e) => e.type === 'merge').length, 1)
  assert.equal(reversing.lane, 0)
  assert.ok(reversing.d < end - 0.25 * s)
})

test('side shots fly straight across the open board', () => {
  for (const width of [540, 1440, 2050])
    for (const level of [split, forges, eclipse]) {
      const { g } = setup(level, width)
      for (const side of [-1, 1]) {
        const p = {
          x: width * (0.5 + side * (level === forges ? 0.247 : 0.266)),
          y: level === forges ? 527 : 501,
        }
        g.move(column(g, p))
        g.shoot()
        const shot = g.shots[0]
        for (let i = 0; i < 45; i++) assert.ok(g.fly(shot, 1 / 120))
        assert.ok(shot.y < 250)
        assert.equal(shot.x, g.x)
        g.shots = []
        g.cooldown = 0
      }
    }
})

test('one ordinary shot breaks each Sun Forge and stops its waves', () => {
  for (const level of [forges, eclipse]) {
    const { g, events } = setup(level)
    for (const p of g.mission.generators) {
      g.move(column(g, p))
      g.shoot()
      run(g, 0.5)
      assert.equal(obstacle(g.mission, [], g.size, { x: p.x, y: g.base }, p), undefined)
    }
    assert.equal(events.filter((e) => e.type === 'destroy').length, 2)
    g.missionStep(20)
    assert.equal(g.mission.waves, 0)
  }
})

test('a fireball hitting a forge reaches nearby marbles and rear pairs before the rack moves', () => {
  const { g, events } = setup(eclipse, 540)
  g.missionStep(2)
  const p = g.mission.generators[0]
  g.rail.at = () => ({ x: p.x + 90, y: p.y + 100, angle: 0 })
  g.balls = [marble(300, 0, 1)]
  g.strikePiece({ fire: true }, { kind: 'forge', index: 0, p })
  assert.equal(g.balls.length, 0)
  assert.deepEqual(
    g.mission.forges.map((f) => f.hp),
    [0, 1],
  )
  assert.deepEqual(
    g.mission.twins.map((t) => t.id),
    [2],
  )
  assert.equal(g.fractures.length, 5)
  assert.equal(events.filter((e) => e.type === 'match').length, 1)
})

test('live forges prevent victory and spawn waves until destroyed', () => {
  const { g } = setup(forges)
  const m = g.mission
  m.forges[0].left = 0.08
  g.freeze = 0.3
  run(g, 0.2)
  assert.equal(m.waves, 0)
  run(g, 0.2)
  assert.equal(m.waves, 1)
  assert.equal(g.balls.length, 6)
  assert.equal(g.balls.filter((b) => b.bound).length, 1)
  for (const [i, p] of m.generators.entries())
    g.strikePiece(i ? { fire: true } : { passes: [{ width: 2 }] }, { kind: 'forge', index: i, p })
  g.missionStep(20)
  assert.equal(m.waves, 1)
  assert.equal(g.state, 'playing')
  g.balls = []
  run(g, 1.1)
  assert.equal(g.state, 'won')
})

test('rear pairs move behind the train, reject wrong colors, and gate the win', () => {
  const { g, events } = setup(pairs)
  run(g, 2)
  const x = g.twins[0].x
  run(g, 0.5)
  assert.notEqual(g.twins[0].x, x)
  const p = g.twins[0]
  g.balls = [marble(0, p.pair.color, 0)]
  g.rail.at = () => ({ x: p.x, y: 450, angle: 0 })
  g.current = p.pair.color
  g.move(column(g, p))
  g.shoot()
  run(g, 0.47)
  assert.ok(events.some((e) => e.type === 'hit'))
  assert.equal(g.mission.twins.length, 4)
  g.balls = []
  const strike = (color) =>
    g.strikePiece({ color }, { kind: 'pair', p: g.twins[0], index: g.twins[0].pair })
  strike((p.pair.color + 1) % 5)
  assert.equal(events.at(-1).type, 'deflect')
  while (g.twins.length) strike(g.twins[0].pair.color)
  run(g, 1.1)
  assert.equal(g.state, 'won')
})

test('a clear cracks touching ice without crossing a gap or stripping temple chains', () => {
  for (const level of [chains, chapter('Serac Steps')]) {
    const { g, events } = setup(level)
    g.balls = [1, 0, 0, 0, 2].map((color, i) =>
      marble(g.size * (5 + i + Number(i === 4)), color, i, { bound: [0, 2, 4].includes(i) }),
    )
    g.clear(1, 3)
    assert.deepEqual(
      g.balls.map((b) => b.serial),
      [0, 2, 4],
    )
    assert.deepEqual(
      g.balls.map((b) => b.bound),
      [level === chains, false, true],
    )
    assert.equal(events.filter((e) => e.type === 'unlock').length, level === chains ? 1 : 2)
  }
})

test('glacier forks rejoin on the rail, and a single hit stops each ice spire', () => {
  for (const width of [540, 1440, 2050]) {
    for (const level of [chapter('Fracture Sound'), polar]) {
      const { g } = setup(level, width)
      const { start, end } = g.rail.fork
      for (const d of [start, end]) {
        const a = g.rail.at(d),
          b = g.rail.at(d, 1)
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01)
      }
      const mid = (start + end) * 0.5
      assert.ok(g.rail.at(mid, 1).y - g.rail.at(mid).y > g.size * 3)
    }
    for (const level of [chapter('Icefall'), polar]) {
      const { g } = setup(level, width)
      for (const p of g.mission.generators) {
        g.move(column(g, p))
        g.shoot()
        run(g, 0.6)
      }
      assert.deepEqual(
        g.mission.forges.map((f) => f.hp),
        [0, 0],
      )
    }
  }
})

test('complete each adventure on narrow and wide boards using only player controls', () => {
  for (const width of [540, 1440])
    for (const level of levels.keys()) {
      const r = play({ level, width, seed: 4196, interval: 84, error: 0, seconds: 172 })
      assert.equal(r.result, 'won', levels[level].name + ' at ' + width)
      assert.ok(r.shots <= 240)
      assert.equal(r.jitter, undefined)
    }
})

test('the first direct match on Moonwell releases a catchable Reverse orb', () => {
  for (const width of [540, 1440]) {
    const g = new Round(chapter('Moonwell'), width, () => {}, seeded(4196))
    g.begin()
    run(g, g.rollTime + 0.01)
    g.shoot()
    run(g, 1)
    assert.equal(g.drops[0].type, 'reverse')
    g.move(g.drops[0].x)
    run(g, 1.5)
    assert.ok(g.reverse > 0)
  }
})

test('both arms feed back into the inlet without overlapping or jumping a marble', () => {
  for (const level of [split, eclipse, chapter('Fracture Sound'), polar]) {
    for (const width of [540, 1440, 2050]) {
      const g = new Round(level, width, () => {}, seeded(4196))
      g.begin()
      while (g.state === 'arriving') g.tick(1 / 120)
      const { start, end } = g.rail.fork
      const arms = g.balls.filter((b) => b.d > start && b.d < end)
      const before = new Map(g.balls.map((b) => [b, b.d]))
      const motion = watchMotion()
      g.reverse = reverseTime
      for (let tick = 0; tick < (reverseTime + 1) * 120; tick++) {
        g.tick(1 / 120)
        assert.equal(motion(g, tick), undefined)
        for (const line of g.lines()) {
          for (const [i, b] of line.entries()) {
            assert.ok(Math.abs(b.d - before.get(b)) < g.size * 0.15)
            before.set(b, b.d)
            if (i) assert.ok(b.d - line[i - 1].d >= g.spacing(line[i - 1], b) - 0.1)
          }
        }
      }
      assert.deepEqual(new Set(arms.filter((b) => b.d < start).map((b) => b.lane)), new Set([0, 1]))
    }
  }
})

test('Solar Eclipse replays stay free of sustained reversals', () => {
  for (const [seed, width, interval] of [
    [1, 540, 108],
    [102, 2050, 168],
  ]) {
    const replay = { level: eclipse, seed, width, interval, seconds: 50 }
    const result = play(replay)
    assert.equal(result.jitter, undefined)
    assert.deepEqual(play(replay), result)
  }
})

test('each level adds marbles and leaves less rail after rollout', () => {
  for (const width of [540, 1440]) {
    let count = 0,
      room = Infinity
    for (const level of levels.keys()) {
      const g = new Round(level, width, () => {}, seeded(4196))
      g.begin()
      while (g.state === 'arriving') g.tick(1 / 120)
      const remaining = (g.rail.length - g.balls.at(-1).d) / g.size
      assert.ok(g.total > count && remaining < room && remaining > 0, g.name + ' at ' + width)
      count = g.total
      room = remaining
    }
  }
})
