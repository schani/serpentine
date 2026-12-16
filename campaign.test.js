import test from 'node:test'
import assert from 'node:assert/strict'
import { colorNames, crystals, finishes, glacierStart, levels, relicNames } from './campaign.js'
import { Round } from './game.js'
import { seeded } from './headless.js'
import { Marbles } from './marbles.js'

test('each biome has nine boards with at most one new mechanic and one new color or finish each', () => {
  assert.equal(glacierStart, 9)
  assert.equal(levels.length, 18)
  const appearances = new Set([...colorNames, ...finishes, ...crystals])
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

    // Exercise every slot in the drop table through actual clears.
    game.placeTrain(game.opening)
    for (const i of chapter.drops.keys()) {
      game.random = () => (i + 0.5) / chapter.drops.length
      game.lastDrop = 'flame'
      game.matchesToDrop = 1
      game.relicCooldown = 0
      game.clear(game.balls.length - 3, game.balls.length - 1)
      const drop = game.drops.pop()
      assert.equal(drop.type, chapter.drops[i])
      elements.add(relicNames[drop.type])
    }
    assert.ok(chapter.hint)
    const added = [...elements].filter((element) => !seen.has(element))
    assert.deepEqual(new Set(added), new Set([chapter.intro, chapter.appearance].filter(Boolean)), game.name)
    assert.ok(added.filter((e) => !appearances.has(e)).length <= 1, game.name)
    assert.ok(added.filter((e) => appearances.has(e)).length <= 1, game.name)
    for (const element of elements) seen.add(element)
  }
  for (const style of [...finishes, ...crystals]) assert.ok(seen.has(style), style)
  assert.ok(seen.has('Chains'))
  assert.ok(seen.has('Split tracks'))
  for (const item of Object.values(relicNames)) assert.ok(seen.has(item), item)
})

test('a mixed drop table never gives Reverse twice in succession', () => {
  const game = new Round(levels.length - 1, 1440, () => {}, seeded(4196))
  game.placeTrain(game.opening)
  const pool = game.chapter.drops
  game.random = () => (pool.indexOf('reverse') + 0.5) / pool.length
  for (let i = 0; i < 2; i++) {
    game.matchesToDrop = 1
    game.relicCooldown = 0
    game.clear(game.balls.length - 3, game.balls.length - 1)
    assert.equal(game.drops.pop().type === 'reverse', i === 0)
  }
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
