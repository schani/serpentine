import test from 'node:test'
import assert from 'node:assert/strict'
import { colorNames, crystals, finishes, levels } from './campaign.js'
import { Round } from './game.js'
import { seeded } from './headless.js'
import { Marbles } from './marbles.js'

test('each board introduces exactly one new element in campaign order', () => {
  const marbles = new Marbles(null)
  const seen = new Set(['Red', 'Blue', 'Green', 'Gold'])
  for (const [index, chapter] of levels.entries()) {
    const game = new Round(index, 1440, () => {}, seeded(4196))
    const elements = new Set()
    marbles.setBiome(chapter.iceGlass)
    const styles = new Set()
    for (const { serial, color } of game.balls) {
      elements.add(colorNames[color])
      const style = marbles.finish(chapter, serial, color)
      styles.add(marbles.finishes[style])
    }
    assert.deepEqual(styles, new Set(chapter.styles), game.name)
    for (const style of styles) elements.add(style)
    for (const target of game.mission.twins) elements.add(colorNames[target.color])
    if (game.glacier) elements.add('Whirlpool')
    if (game.rail.fork) elements.add('Split tracks')
    if (game.mission.twins.length) elements.add('Rear pairs')
    if (game.mission.forges.length) elements.add(game.glacier ? 'Ice spires' : 'Sun forges')
    if (game.balls.some((b) => b.bound)) elements.add(game.glacier ? 'Frost shells' : 'Chains')
    game.trick({ passes: [{ width: 2 }] }, {})
    if (game.mission.gaps) elements.add('Gap shots')

    // Exercise both ends of the drop table through actual clears.
    game.placeTrain(game.opening)
    for (const draw of [0, 0.999]) {
      game.random = () => draw
      game.directMatches = 7
      game.relicCooldown = 0
      game.clear(game.balls.length - 3, game.balls.length - 1)
      const drop = game.drops.pop()
      if (drop) elements.add({ flame: 'Fireball', ice: 'Time freeze' }[drop.type])
    }
    assert.ok(chapter.hint)
    assert.deepEqual(
      [...elements].filter((element) => !seen.has(element)),
      [chapter.intro],
      game.name,
    )
    for (const element of elements) seen.add(element)
  }
  for (const style of [...finishes, ...crystals]) assert.ok(seen.has(style), style)
  assert.ok(seen.has('Chains'))
  assert.ok(seen.has('Split tracks'))
})

test('new colors and carvings appear during the opening rollout', () => {
  for (const [index, chapter] of levels.entries()) {
    const { featuredColor } = chapter
    if (featuredColor < 0) continue
    for (const seed of [4, 8, 102, 106]) {
      const game = new Round(index, 540, () => {}, seeded(seed))
      assert.ok(game.balls.slice(-24).some((b) => b.color === featuredColor), chapter.name)
      game.begin()
      while (game.state === 'arriving') game.tick(1 / 120)
      assert.ok(game.balls.some((b) => b.d >= 0 && b.color === featuredColor), chapter.name)
    }
  }
})
