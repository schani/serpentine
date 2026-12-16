export function adventurePath({ layout, glacier }, width, curve) {
  if (!layout) return null
  const final = layout === 'final'
  if (glacier) {
    if (layout !== 'fork' && !final) return null
    const x = final ? (v) => 1440 - v : (v) => v
    const y = final ? 229 : 153
    const inlet = curve(
      [x(1250), y, x(952), y + 53, x(647), y - 83, x(285), y, x(50), y + 54, x(127), 412, x(341), 412],
      width,
    )
    const split = curve(
      [x(341), 412, x(459), 324, x(506), 310, x(706), 310, x(905), 310, x(977), 315, x(1086), 412],
      width,
    )
    const outlet = curve(
      [x(1086), 412, x(1344), 412, x(1339), 645, x(1116), 648, x(835), 652, x(535), 611, x(245), 649],
      width,
    )
    return forkPath(inlet, split, outlet, 412)
  }
  if (layout === 'pairs')
    return curve(
      [
        205, 242, 490, 310, 880, 188, 1190, 251, 1360, 292, 1250, 462, 1055, 421, 795, 366, 635, 520, 367,
        424, 128, 338, 85, 631, 351, 616, 747, 591, 880, 525, 1216, 609,
      ],
      width,
    )
  if (layout === 'forges')
    return curve(
      [
        1190, 230, 935, 352, 650, 164, 301, 241, 126, 281, 177, 471, 396, 429, 557, 398, 680, 326, 874, 398,
        1165, 517, 1204, 347, 1213, 509, 1220, 657, 1064, 679, 797, 592, 531, 512, 372, 687, 192, 591,
      ],
      width,
    )
  const y = final ? 215 : 170
  const approach = curve(
    [201, y, 468, y + 65, 805, y - 49, 1135, y, 1360, y + 34, 1296, 405, 1114, 405],
    width,
  )
  const dx = 1440 / Math.max(1000, width)
  const upper = curve(
    [
      1114,
      405,
      1114 - 62 * dx,
      353,
      986,
      309,
      833,
      309,
      626,
      309,
      509,
      309,
      444,
      341,
      399,
      355,
      320 + 48 * dx,
      364,
      320,
      405,
    ],
    width,
  )
  const exit = curve([320, 405, 116, 405, 107, 678, 380, 615, 658, 551, 914, 688, 1204, 610], width)
  return forkPath(approach, upper, exit, 405)
}

function forkPath(approach, upper, exit, axis) {
  const start = approach.length,
    end = start + upper.length
  const lower = {
    length: upper.length,
    at(d) {
      const p = upper.at(d)
      return { x: p.x, y: 2 * axis - p.y, angle: -p.angle }
    },
  }
  return {
    length: end + exit.length,
    fork: { start, end, lower },
    at(d, lane = 0) {
      if (d < start) return approach.at(d)
      if (d > end) return exit.at(d - end)
      return (lane ? lower : upper).at(d - start)
    },
  }
}

export function boardPieces({ layout }, width) {
  const final = layout === 'final'
  const targets = layout === 'pairs' || final
  const generators =
    layout === 'forges' || final
      ? [-1, 1].map((side) => ({
          x: width * (0.5 + side * (final ? 0.316 : 0.24)),
          y: final ? 116 : 122,
          side,
        }))
      : []
  const rack = targets
    ? {
        length: width * (final ? 0.445 : 0.66),
        at(d) {
          return { x: width / 2 - this.length / 2 + d, y: final ? 111 : 126, angle: 0 }
        },
      }
    : null
  return { generators, rack }
}

export function newMission(chapter, width) {
  const pieces = boardPieces(chapter, width)
  const twins = pieces.rack ? (pieces.generators.length ? 3 : 4) : 0
  return {
    ...pieces,
    time: 0,
    gaps: 0,
    broken: 0,
    pairCount: twins,
    twins: Array.from({ length: twins }, (_, id) => ({ id, color: (id * 3 + 1) % 5 })),
    forges: pieces.generators.map((_, i) => ({ hp: 1, left: 12 + i * 6 })),
    waves: 0,
  }
}

export function twinPositions(m, size) {
  const n = m.twins.length
  if (!n) return []
  const space = Math.min(size * 2.67, (m.rack.length * 0.88) / m.pairCount)
  const r = Math.min(size * 0.5, space * 0.199)
  const travel = (m.rack.length - n * space) / 2
  const center =
    m.rack.length / 2 +
    travel * Math.sin(m.time * 0.94) -
    m.rack.length * Math.max(0, 1 - m.time / 1.55) ** 2
  return m.twins
    .flatMap((pair, i) =>
      [-1, 1].map((side) => {
        const d = center + (i - (n - 1) / 2) * space + side * r + (pair.slide || 0)
        return { ...m.rack.at(d), d, r, pair, side }
      }),
    )
    .filter((p) => p.d >= 0)
}

// Return the first crossing of the shot segment and a segment on the board.
function crossing(a, b, p, q) {
  const x = b.x - a.x,
    y = b.y - a.y,
    u = q.x - p.x,
    v = q.y - p.y
  const det = x * v - y * u
  if (Math.abs(det) < 1e-8) return
  const t = ((p.x - a.x) * v - (p.y - a.y) * u) / det
  const f = ((p.x - a.x) * y - (p.y - a.y) * x) / det
  if (t >= 0 && t <= 1 && f >= 0 && f <= 1) return { x: a.x + x * t, y: a.y + y * t, t }
}

export function obstacle(m, twins, size, a, b, radius = 0.48) {
  let best
  function circle(p, r, kind, index) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      x = p.x - a.x,
      y = p.y - a.y
    const len = dx * dx + dy * dy
    if (!len) return
    const near = (x * dx + y * dy) / len
    const miss = (x * dy - y * dx) ** 2 / len
    if (miss > r * r || near < 0) return
    const t = Math.max(0, near - Math.sqrt((r * r - miss) / len))
    if (t <= 1 && (!best || t < best.t)) best = { kind, index, p, t, x: a.x + dx * t, y: a.y + dy * t }
  }
  m.generators.forEach((p, i) => {
    if (m.forges[i].hp) circle(p, size * (0.74 + radius), 'forge', i)
  })
  for (const p of twins) circle(p, size * radius + p.r, 'pair', p.pair)
  return best
}

export function traceGaps(rail, balls, size, shot, a, b) {
  for (let i = 1; i < balls.length; i++) {
    const left = balls[i - 1],
      right = balls[i]
    if (left.d < 0 || right.d - left.d < size * 1.9 || shot.passes?.some((c) => c.id === left.serial))
      continue
    const lane = rail.fork && left.d < rail.fork.start ? right.lane : left.lane
    let prev = rail.at(left.d, lane)
    for (let d = left.d; d < right.d; d += size * 0.32) {
      const next = rail.at(Math.min(right.d, d + size * 0.32), lane)
      const hit = crossing(a, b, prev, next)
      if (hit) {
        const clearance = Math.min(
          ...[left, right].map((ball) => {
            const p = rail.at(ball.d, ball.lane)
            return Math.hypot(hit.x - p.x, hit.y - p.y)
          }),
        )
        if (clearance >= size * 0.95) {
          shot.passes ??= []
          shot.passes.push({ ...hit, id: left.serial, width: (right.d - left.d) / size - 1 })
        }
        break
      }
      prev = next
    }
  }
}
