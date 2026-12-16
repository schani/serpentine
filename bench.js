import { availableParallelism } from 'node:os'
import { once } from 'node:events'
import { parentPort, Worker } from 'node:worker_threads'
import { parseArgs } from 'node:util'
import { levels } from './campaign.js'
import { play } from './headless.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: 'boolean' },
    seed: { type: 'string' },
    seeds: { type: 'string' },
    width: { type: 'string' },
    interval: { type: 'string' },
    check: { type: 'boolean' },
  },
})
if (values.help) {
  console.log(`npm run bench -- [levels...] [--width N] [--interval ticks] [--seed N] [--seeds count] [--check]

Run the campaign with npm run bench
Compare levels with npm run bench -- 12 13
Replay one run with npm run bench -- 12 --width 540 --interval 108 --seed 1

The campaign checks that every level has fewer clears than its predecessor.
Use --check for the same check on a custom sample. Sustained jitter always fails.
The bot starts after rollout and targets objectives and pairs with up to 0.3 diameters of aim error.
Both board widths (540 and 1440) use the same shot intervals at 120 Hz and the same seeds.
Seeds start at 1. Each setting runs eight seeds, or one with --seed alone.
An eight-minute timeout counts as a failed attempt. Shots and exit margin average wins only.`)
  process.exit(0)
}

function number(value, min, max) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw Error(`Expected ${min}–${max}, got ${value}`)
  return n
}
const selected = positionals.length
  ? positionals.map((n) => number(n, 1, levels.length) - 1)
  : [...levels.keys()]
const first = number(values.seed ?? 1, 0, 0xffffffff)
const count = number(values.seeds ?? (values.seed ? 1 : 8), 1, Math.min(10000, 2 ** 32 - first))
const widths = values.width ? [number(values.width, 540, 2050)] : [540, 1440]
const intervals = values.interval
  ? [number(values.interval, 16, 36000)]
  : [66, 78, 90, 102, 114, 132, 148, 168, 192, 228, 276, 336, 408, 492, 600, 720]
const check = values.check || (!positionals.length && !values.interval && !values.seed && !values.width)
const total = count * widths.length * intervals.length

async function benchmark(level, workers) {
  let cursor = 0,
    wins = 0,
    shots = 0,
    margin = 0,
    timeouts = 0
  await Promise.all(
    workers.map(async (worker) => {
      while (cursor < total) {
        const index = cursor++
        const seed = first + (index % count)
        const width = widths[Math.floor(index / count) % widths.length]
        const interval = intervals[Math.floor(index / (count * widths.length))]
        worker.postMessage({ level, width, seed, interval, seconds: 480 })
        const [r] = await once(worker, 'message')
        if (r.result === 'won') {
          wins++
          shots += r.shots
          margin += r.closest
        }
        if (r.result === 'timeout') timeouts++
        if (r.jitter || r.result === 'timeout') {
          const replay = `npm run bench -- ${level + 1} --seed ${seed} --width ${width} --interval ${interval}`
          console.error(r.jitter ?? 'timeout', replay)
          if (r.jitter) process.exitCode = 1
        }
      }
    }),
  )
  const mean = (sum) => (wins ? (sum / wins).toFixed(1) : '—')
  const rate = ((100 * wins) / total).toFixed(1)
  console.log(
    `${level + 1} ${levels[level].name}  ${wins}/${total} won (${rate}%)  timeouts ${timeouts}  shots ${mean(shots)}  margin ${mean(margin)}`,
  )
  return wins
}

if (parentPort) {
  parentPort.on('message', (job) => parentPort.postMessage(play(job)))
} else {
  console.log(`Seeds ${first}–${first + count - 1}, widths ${widths}`)
  console.log(`Ticks per shot at 120 Hz  ${intervals.join(' ')}`)
  const size = Math.min(total, 8, availableParallelism())
  const workers = Array.from({ length: size }, () => new Worker(import.meta.filename))
  try {
    let previous
    for (const level of selected) {
      const wins = await benchmark(level, workers)
      if (check && previous && wins >= previous.wins) {
        console.error(`${levels[level].name} must clear less often than ${levels[previous.level].name}`)
        process.exitCode = 1
      }
      previous = { level, wins }
    }
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()))
  }
}
