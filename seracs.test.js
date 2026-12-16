import test from 'node:test'
import assert from 'node:assert/strict'
import { Round } from './game.js'
import { glacierStart, levels } from './campaign.js'
import { seracs } from './seracs.js'

test('Glacier blocks fit their optical boundaries and leave both pools open', () => {
  for (const width of [540, 1440])
    for (let level = glacierStart; level < levels.length; level++) {
      let seed = level
      const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
      const game = new Round(level, width, () => {})
      const { rail, size, basin } = game
      const { geometry, boundaries } = seracs(game, () => 3, random)
      const { position: p, color: cell } = geometry.attributes
      const { data, width: stride } = boundaries.image
      const entry = rail.at(0),
        exit = rail.at(rail.length)
      assert.ok(p.count > 0)
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i)
        if (z > -1.2 * size) {
          assert.ok(Math.hypot(x - entry.x, 850 - y - entry.y) > size)
          assert.ok(Math.hypot((x - exit.x) / basin.x, (850 - y - exit.y) / basin.y) > 1)
        }
        if (cell.getZ(i) === 2) continue // Snow can overhang its supporting block.
        if (!cell.getZ(i)) assert.ok(z < 0.15 * size)
        const start = 4 * stride * cell.getX(i)
        let farthest = -Infinity
        for (let j = start; j < start + stride * 4; j += 4) {
          if (!data[j] && !data[j + 1] && !data[j + 2]) break
          farthest = Math.max(farthest, data[j] * x + data[j + 1] * y + data[j + 2] * z + data[j + 3])
        }
        assert.ok(Math.abs(farthest) < 0.001)
      }
      geometry.dispose()
    }
})
