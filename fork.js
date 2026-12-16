// Each pass through the solver has two continuous, disjoint lists. Only the
// branch taking the next marble owns the inlet. The leading branch owns the exit.
export function paths(balls, fork, size, reverse = false) {
  const inlet = [],
    arms = [[], []],
    exit = []
  for (const b of balls) {
    if (b.d < fork.start + (reverse ? 0 : size)) inlet.push(b)
    else if (b.d >= fork.end) exit.push(b)
    else arms[b.lane || 0].push(b)
  }
  // On the way back the inlet is a merge. Let the nearest tail through first.
  let supply = inlet.at(-1)?.lane || 0
  if (reverse && (arms[0].length || arms[1].length)) {
    const upper = arms[0][0]?.d ?? Infinity
    const lower = arms[1][0]?.d ?? Infinity
    const queued = Math.min(upper, lower) >= fork.start + 0.9 * size && Math.abs(upper - lower) < 0.1 * size
    supply = queued ? 1 - supply : Number(lower < upper)
  }
  const top = arms[0].at(-1),
    bottom = arms[1].at(-1)
  let lead = top ? 0 : bottom ? 1 : supply
  if (reverse) {
    // Finish crossing a junction before switching to the arm with more room.
    const a = top?.d ?? fork.start
    const b = bottom?.d ?? fork.start
    lead = Math.max(a, b) > fork.end - size ? Number(b > a) : Number(b < a)
  } else if (top && bottom) {
    const delta = bottom.d - top.d
    lead = delta > 0 ? 1 : 0
    if (
      exit.length &&
      Math.min(top.d, bottom.d) > fork.end - size * 1.32 &&
      Math.abs(delta) < size * 0.28
    ) {
      lead = 1 - (exit[0].lane || 0)
    } else if (Math.abs(delta) < size * 0.06) {
      const speed = (bottom.v || 0) - (top.v || 0)
      lead = Math.abs(speed) > size * 0.2 ? Number(speed > 0) : 1 - (exit[0]?.lane ?? 1)
    }
  }
  const lines = [arms[0].slice(), arms[1].slice()]
  lines[supply].unshift(...inlet)
  lines[lead].push(...exit)
  return { inlet, arms, exit, lead, supply, lines }
}

// A narrower board can put two formerly parallel marbles on a single rail.
// Pack from the front so excess length queues at the entrance.
export function fitFork(balls, fork, size, spacing) {
  const next = [null, null]
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i],
      lane = b.lane || 0
    const follow = (other) => {
      if (other) b.d = Math.min(b.d, other.d - spacing(b, other))
    }
    follow(next[lane])
    if (b.d < fork.start + size || b.d >= fork.end) {
      follow(next[1 - lane])
      next[0] = next[1] = b
    } else next[lane] = b
  }
  balls.sort((a, b) => a.d - b.d)
}

// Feed the open inlet faster while the other arm is carrying part of the flow.
// Never close a gap left by a clear farther down the branch.
export function feed(split, size, travel, step, spacing) {
  const { inlet, arms, supply } = split
  // Only pack individual marbles during rollout. Once coupled, pulling
  // one marble out of a run retriggers the magnetic join every other tick.
  if (travel) {
    for (const arm of arms) {
      for (let i = arm.length - 2; i >= 0; i--) {
        const b = arm[i],
          next = arm[i + 1]
        if (!b.original || !next.original || next.depth || b.contact || next.contact) continue
        const slack = next.d - b.d - spacing(b, next)
        if (slack > 0) b.d += Math.min(slack, travel * 2.4)
      }
    }
  }
  const next = inlet.at(-1)
  if (!next || !arms[1 - supply].length || !(travel + step)) return
  // Never push a reversing train or transmit drive across a gap.
  if (!travel) {
    if (next.v <= 0 || next.contact) return
    for (let i = 1; i < inlet.length; i++) {
      const a = inlet[i - 1],
        b = inlet[i]
      if (a.contact || b.d - a.d > spacing(a, b) + 0.1) return
    }
  }
  const [tail, ahead] = arms[supply]
  let room = tail ? tail.d - next.d - spacing(next, tail) : size
  // A pair straddling the split advances as one body.
  const coupled = !travel && room <= 0.1 && tail?.original && ahead?.original && !ahead.depth
  if (coupled) room = ahead.d - tail.d - spacing(tail, ahead)
  const catchUp = Math.min((travel + step) * 2.4, Math.max(0, room))
  if (coupled) tail.d += catchUp
  for (const b of inlet) b.d += catchUp
}

// Transfer a stop through touching marbles. A real gap absorbs the remaining
// displacement. The rest of the lane keeps its own momentum.
function limit(line, index, step, edge, speed, spacing) {
  for (let i = index; line[i]; i += step) {
    const b = line[i]
    if ((b.d - edge) * step >= 0) break
    b.d = edge
    if ((b.v - speed) * step < 0) b.v = speed
    const next = line[i + step]
    if (!next) break
    edge += step * (step < 0 ? spacing(next, b) : spacing(b, next))
  }
}

export function resolve(split, fork, size, feedSpeed, spacing, collide) {
  const { arms, lead, lines, supply, exit } = split
  const winner = arms[lead].at(-1)
  const waiting = arms[1 - lead].at(-1)
  // Reversing traffic follows the connected arm, even if it originally
  // arrived from the other one. Keep the waiting arm out of that collision.
  for (const b of exit) {
    if (b.d >= fork.end) break
    b.lane = lead
  }
  if (waiting && winner) {
    const line = lines[1 - lead]
    const stop = fork.end - size
    if (waiting.d >= stop) {
      const speed = Math.max(0, waiting.v || 0)
      const recoil = waiting.held ? 0 : -Math.min(size * 1.25, speed * 0.29)
      if (!waiting.held) {
        const speedGain = speed / size
        const load = Math.min(1, arms[1 - lead].length / 8)
        const strength = Math.min(1.12, 0.42 + speedGain * 0.15 + load * 0.19)
        // The rollout moves both arms together. Only relative motion transfers.
        winner.v += Math.min(1.8 * size, Math.max(0, speed - feedSpeed) * (1 + load))
        collide(winner, waiting, strength)
        waiting.held = true
      }
      limit(line, line.length - 1, -1, stop, feedSpeed || recoil, spacing)
    }
    if (waiting.d < stop - size * 0.4) waiting.held = false
  }
  if (winner) {
    winner.held = false
    const tail = exit[0]
    if (
      !waiting?.held &&
      winner.d >= fork.end &&
      tail &&
      winner.lane !== tail.lane &&
      tail.d - winner.d <= size * 1.04
    ) {
      collide(tail, winner, Math.min(1, 0.38 + (Math.abs(winner.v) / size) * 0.11))
    }
  }
  const other = arms[1 - supply]
  if (other.length) limit(lines[1 - supply], 0, 1, fork.start + size, 0, spacing)
}
