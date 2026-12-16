import { levels } from './campaign.js'
import { BoardProjection } from './projection.js'
import { paths, feed, resolve, fitFork } from './fork.js'
import { adventurePath, boardPieces, newMission, obstacle, traceGaps, twinPositions } from './mechanics.js'

export const breakTime = 0.065
export const blastTravel = 0.09
export const reverseTime = 3.92
export const reloadTime = 0.13
const smooth = (t) => {
  const u = clamp(t, 0, 1)
  return u * u * (3 - 2 * u)
}
const gravity = 82
const shotSpeeds = { flame: 1320, lodestone: 1270, lightning: 1800, meteor: 1080 }
// The parallel tracks are 192 board units apart, independent of viewport width.
const blastRadius = 200

// Bézier controls in a 1440 × 850 design space. Keep the bends clear of the launcher.
const routes = [
  [
    193, 178, 415, 281, 520, 132, 791, 131, 966, 132, 1232, 164, 1230, 296, 1229, 421, 1120, 404, 948, 463,
    714, 561, 507, 356, 338, 369, 109, 380, 142, 647, 404, 592, 595, 558, 727, 635, 980, 593, 1070, 578,
    1100, 553, 1202, 603,
  ],
  [
    180, 180, 472, 156, 420, 425, 648, 310, 811, 229, 853, 126, 1114, 193, 1355, 256, 1253, 499, 1020, 399,
    831, 318, 867, 580, 624, 470, 494, 412, 170, 266, 171, 491, 171, 704, 400, 572, 591, 601, 840, 639, 907,
    660, 1222, 575,
  ],
  [
    1250, 209, 1000, 323, 1007, 136, 759, 184, 531, 229, 464, 155, 280, 178, 53, 210, 163, 559, 420, 376,
    778, 121, 660, 626, 973, 406, 1208, 243, 1376, 587, 1130, 618, 941, 639, 811, 491, 633, 558, 439, 629,
    301, 680, 181, 608,
  ],
  [
    175, 215, 387, 91, 799, 395, 1067, 213, 1328, 36, 1366, 527, 1051, 420, 809, 337, 844, 627, 649, 493,
    473, 372, 194, 232, 171, 463, 148, 694, 390, 671, 458, 557, 526, 443, 720, 767, 947, 607, 1076, 515,
    1159, 559, 1242, 614,
  ],
  [
    1225, 168, 943, 151, 987, 484, 731, 281, 483, 85, 167, 148, 178, 339, 187, 504, 476, 253, 552, 412, 660,
    636, 843, 482, 959, 393, 1214, 197, 1404, 626, 1110, 614, 890, 604, 783, 687, 550, 594, 360, 518, 287,
    636, 194, 586,
  ],
  [
    196, 186, 448, 124, 496, 466, 715, 272, 942, 71, 1329, 165, 1236, 320, 1166, 436, 965, 215, 894, 412,
    825, 604, 566, 392, 347, 351, 137, 312, 72, 645, 327, 617, 502, 598, 449, 476, 644, 561, 877, 663, 972,
    516, 1226, 609,
  ],
  [
    1202, 600, 1215, 311, 1075, 131, 703, 131, 361, 131, 136, 245, 136, 417, 136, 586, 350, 649, 574, 649,
    841, 649, 1034, 571, 1034, 425, 1034, 312, 899, 251, 652, 251, 440, 251, 325, 308, 325, 402, 325, 500,
    479, 534, 665, 534, 884, 534, 917, 388, 723, 388, 666, 388, 605, 395, 563, 400,
  ],
  [
    203, 165, 452, 165, 480, 333, 720, 333, 940, 333, 955, 141, 1132, 141, 1340, 141, 1315, 398, 1153, 398,
    926, 398, 1006, 509, 704, 509, 422, 509, 549, 342, 295, 342, 95, 342, 130, 638, 357, 638, 692, 638, 953,
    672, 1190, 587,
  ],
  [
    1241, 177, 891, 270, 585, 70, 256, 176, 62, 239, 142, 544, 315, 460, 512, 364, 563, 255, 779, 345, 996,
    436, 930, 512, 1119, 411, 1287, 321, 1320, 583, 1159, 616, 865, 675, 783, 502, 617, 569, 500, 616, 426,
    667, 223, 626,
  ],
  [
    176, 297, 317, 183, 459, 244, 545, 351, 656, 492, 803, 488, 907, 335, 1040, 144, 1287, 225, 1287, 379,
    1287, 538, 1115, 467, 1025, 487, 895, 515, 875, 647, 709, 647, 535, 647, 475, 475, 327, 475, 128, 475,
    137, 643, 299, 651,
  ],
  [
    1212, 232, 1083, 487, 913, 158, 683, 229, 421, 310, 266, 169, 175, 296, 68, 444, 271, 564, 422, 464,
    549, 380, 600, 343, 703, 403, 837, 480, 803, 541, 973, 485, 1185, 414, 1318, 501, 1216, 604, 1108, 713,
    837, 570, 707, 609, 475, 680, 383, 585, 220, 632,
  ],
  [
    210, 212, 398, 300, 529, 124, 719, 124, 973, 124, 1261, 176, 1261, 356, 1261, 542, 1089, 651, 831, 651,
    521, 651, 154, 617, 154, 439, 154, 320, 362, 312, 474, 382, 609, 466, 686, 546, 860, 520, 1094, 485,
    1178, 259, 870, 259, 791, 259, 721, 305, 651, 333,
  ],
  [
    202, 192, 522, 96, 534, 283, 799, 203, 1105, 111, 1271, 162, 1263, 320, 1256, 452, 1008, 529, 794, 405,
    594, 289, 221, 322, 172, 477, 110, 672, 420, 685, 586, 595, 794, 483, 980, 650, 1215, 602,
  ],
  [
    1221, 184, 950, 251, 835, 138, 602, 153, 253, 176, 98, 237, 184, 389, 263, 529, 558, 291, 711, 383, 943,
    523, 1050, 205, 1227, 376, 1355, 500, 1175, 682, 895, 610, 575, 528, 486, 697, 215, 601,
  ],
  [
    182, 214, 396, 22, 550, 261, 720, 261, 890, 261, 1056, 38, 1222, 197, 1385, 353, 1197, 543, 1012, 422,
    904, 351, 846, 475, 720, 475, 594, 475, 532, 368, 386, 368, 108, 368, 91, 649, 365, 649, 516, 649, 567,
    612, 720, 612, 928, 612, 1044, 678, 1230, 596,
  ],
]

export function makePath(chapter, width) {
  return adventurePath(chapter, width, curve) || curve(routes[chapter.route], width)
}
function curve([x, y, ...ctrl], width) {
  const pts = [[(x * width) / 1440, y, 0]]
  let a = x,
    b = y,
    length = 0
  for (let k = 0; k < ctrl.length; k += 6) {
    const [u, v, s, t, h, j] = ctrl.slice(k, k + 6)
    for (let n = 1; n <= 100; n++) {
      const f = n / 100,
        g = 1 - f
      const X = ((g * g * g * a + 3 * g * g * f * u + 3 * g * f * f * s + f * f * f * h) * width) / 1440
      const Y = g * g * g * b + 3 * g * g * f * v + 3 * g * f * f * t + f * f * f * j
      const p = pts.at(-1)
      length += Math.hypot(X - p[0], Y - p[1])
      pts.push([X, Y, length])
    }
    a = h
    b = j
  }
  function at(d) {
    let l = 0,
      r = pts.length - 1
    while (r - l > 1) {
      const m = (l + r) >> 1
      if (pts[m][2] < d) l = m
      else r = m
    }
    const [x, y, z] = pts[l],
      [u, v, w] = pts[r],
      f = Math.min(1, Math.max(0, (d - z) / (w - z)))
    return { x: x + (u - x) * f, y: y + (v - y) * f, angle: Math.atan2(v - y, u - x) }
  }
  return { length, at }
}

export const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
export class Round {
  constructor(level, width, emit, random = Math.random) {
    this.random = random
    this.level = level
    const chapter = levels[level]
    this.chapter = chapter
    this.glacier = chapter.glacier
    this.stage = chapter.route === 12 && this.glacier ? 4 : chapter.route % 6
    this.emit = emit
    this.geometry(width)
    this.mission = newMission(chapter, width)
    this.twins = []
    this.base = 774
    this.matchesToDrop = chapter.debut && !['flame', 'ice'].includes(chapter.debut) ? 1 : 8
    this.relicCooldown = 0
    this.special = null
    this.held = false
    const { name, colors, count, pairChance } = chapter
    this.name = name
    this.balls = []
    this.shots = []
    this.drops = []
    this.fractures = []
    this.magnets = []
    this.combo = this.cooldown = this.freeze = this.reverse = this.wait = 0
    this.state = 'ready'
    const end = this.opening
    let prev = -1,
      previousPack = -1,
      partner = 0
    const palette = Array.from({ length: colors }, (_, i) => i)
    for (let i = 0; i < count; ) {
      const color = this.pick(palette.filter((c) => c !== prev && c !== previousPack))
      let run = partner || (random() < pairChance ? 2 : 1)
      if (this.rail.fork) {
        if (!partner) run = Math.min(run, (count - i) / 2)
        partner = partner ? 0 : run
      }
      for (let j = 0; j < run && i < count; j++, i++) {
        this.balls.push({
          serial: i,
          color,
          original: true,
          d: end - (count - 1 - i) * this.size,
          depth: 0,
        })
      }
      if (this.rail.fork) previousPack = prev
      prev = color
    }
    // Swap whole colors so the introduction reaches the board during rollout without changing runs.
    const { featuredColor } = chapter
    if (featuredColor >= 0 && !this.balls.slice(-24).some((b) => b.color === featuredColor)) {
      const first = this.balls.at(-1).color
      for (const ball of this.balls) {
        if (ball.color === first) ball.color = featuredColor
        else if (ball.color === featuredColor) ball.color = first
      }
    }
    const final = chapter.layout === 'final'
    const interval = this.glacier ? (final ? 5 : 7) : final ? 8 : 11
    let pack = 0
    for (let j = count - 1; j >= 0; j--) {
      const rank = count - 1 - j
      const b = this.balls[j]
      if (rank && b.color !== this.balls[j + 1].color) pack++
      b.lane = this.rail.fork ? pack % 2 : 0
      b.bound = chapter.armor && rank % interval === 4
    }
    this.total = count
    this.currentId = count
    this.nextId = count + 1
    this.serial = count + 2
    this.x = width / 2
    this.chooseOpening()
    this.next = this.ammo(this.current)
    this.gapLesson = chapter.intro === 'Gap shots' ? 2.5 : 0
    if (this.gapLesson || chapter.openingChoice) this.arrangeOpening()
    this.fed = 0
    this.feedSpeed = 0
    this.rollTime = 3.45 + this.stage * 0.11
    this.roll = 0
    this.placeTrain(-this.size * 0.5)
  }
  placeTrain(front) {
    this.balls.forEach((b, i) => {
      b.d = front - (this.balls.length - 1 - i) * this.size
    })
  }
  begin() {
    if (this.state !== 'ready') return
    this.state = 'arriving'
    this.emit('open', this.rail.at(0))
  }
  rollout(dt) {
    const previous = this.roll
    const start = this.rollFront()
    if (!this.freeze && !this.reverse) this.roll = Math.min(1, previous + dt / this.rollTime)
    const travel = this.rollFront() - start
    // Solve impacts in the moving frame of the feed. Closing the running
    // clearance shifts only the tail behind each coupling.
    for (const line of this.lines()) {
      let shift = travel
      for (let i = line.length - 1; i >= 0; i--) {
        const b = line[i]
        b.v = (b.v ?? 0) - this.feedSpeed
        if (b.original) {
          const rank = this.total - 1 - b.serial
          const lag = rank / this.total
          const stop = 0.54 + 0.43 * lag
          const slack = clamp((stop - this.roll) / 0.25, 0, 1)
          const clearance = 0.054 * slack * slack * (3 - 2 * slack)
          if (i < line.length - 1) shift += this.size * ((b.clearance ?? 0) - clearance)
          b.clearance = clearance
          if (previous < stop && this.roll >= stop && b.d > 0 && rank % 5 === 0)
            this.emit('couple', { ...this.rail.at(b.d, b.lane), strength: 1 - 0.52 * lag })
        }
        b.d += shift
      }
    }
    if (this.rail.fork) this.balls.sort((a, b) => a.d - b.d)
    this.feedSpeed = this.roll === 1 ? this.speed : travel / dt
    this.advance(dt, this.feedSpeed, travel)
    for (const b of this.balls) {
      if (b.original && !b.entered && b.d >= 0) {
        b.entered = true
        this.emit('feed', { ...this.rail.at(0), speed: b.v / this.size, index: this.fed++ })
      }
    }
    if (this.roll === 1) {
      this.state = 'playing'
      const head = this.balls.at(-1)
      this.emit('brake', this.rail.at(head?.d ?? 0, head?.lane))
    }
  }
  rollFront() {
    // Integrate a hard launch and a long braking ramp down to the drive
    // velocity. There is no stop or velocity jump at the handoff.
    const u = this.roll,
      ramp = 0.085,
      brake = 0.71
    const cruise = this.speed * this.rollTime
    const distance = this.opening + 0.5 * this.size - cruise
    const area = 1 - ramp / 2 - (brake * 2) / 3
    const travel =
      u < ramp
        ? (u * u) / (2 * ramp)
        : u < 1 - brake
          ? u - ramp / 2
          : area - (1 - u) ** 3 / (3 * brake * brake)
    return -0.5 * this.size + cruise * u + (distance * travel) / area
  }
  geometry(width) {
    this.width = width
    this.projection = new BoardProjection(width)
    this.rail = makePath(this.chapter, width)
    this.size = clamp(width / 27.7, 32, 52)
    // Leave the same number of marble spaces on a phone and a wide board.
    const { speed, room, layout } = this.chapter
    this.opening = this.rail.length - room * this.size
    if (this.glacier)
      this.basin =
        this.stage === 0
          ? { x: Math.min(width * 0.121, 3.34 * this.size), y: Math.min(98, 2.65 * this.size) }
          : { x: 1.57 * this.size, y: 1.59 * this.size }
    this.speed = speed * (this.size / 52)
    // Wider boards leave larger openings for shots at the generators.
    if (layout === 'forges' || layout === 'final')
      this.speed *= clamp(1 + (width / this.size - 27.7) * 0.017, 0.9, 1.2)
  }
  resize(width) {
    const scale = width / this.width
    const old = this.size
    const oldFork = this.rail.fork
    const left = (this.rail.length - (this.balls.at(-1)?.d || 0)) / old
    const offset = ((this.balls.at(-1)?.d ?? 0) - this.rollFront()) / old
    this.geometry(width)
    Object.assign(this.mission, boardPieces(this.chapter, width))
    this.twins = twinPositions(this.mission, this.size)
    this.feedSpeed *= this.size / old
    // Preserve the front's distance from the exit and gaps in marble units.
    if (this.balls.length) {
      const ahead = this.balls.at(-1).d
      let front =
        this.state === 'ready' || this.state === 'arriving'
          ? this.rollFront() + offset * this.size
          : Math.max(this.size * 2, this.rail.length - left * this.size)
      if (oldFork && ahead > oldFork.start && this.state === 'playing') {
        const atMerge = this.rail.fork.end + ((ahead - oldFork.end) * this.size) / old
        front = Math.min(atMerge, this.rail.length - Math.min(left, 4) * this.size)
      }
      for (const b of this.balls) {
        b.d = front - ((ahead - b.d) * this.size) / old
        if (b.v !== undefined) b.v *= this.size / old
      }
      if (oldFork) fitFork(this.balls, this.rail.fork, this.size, this.spacing.bind(this))
    }
    this.x *= scale
    for (const p of [...this.shots, ...this.drops, ...this.fractures]) p.x *= scale
  }
  get progress() {
    return this.drain?.progress ?? 1 - this.balls.filter((b) => b.original).length / this.total
  }
  get danger() {
    return this.state === 'draining' || (this.balls.at(-1)?.d || 0) > this.rail.length - 6 * this.size
  }
  get tension() {
    const remaining = (this.rail.length - (this.balls.at(-1)?.d ?? 0)) / this.size
    return smooth(1 - remaining / 12)
  }
  arrangeOpening() {
    const a = this.balls
    const s = this.size
    const pairs = []
    for (let i = 2; i < a.length - 3; i++) {
      if (a[i].d < 0) continue
      // Lead the pair by nearly one diameter to allow for both shots in flight.
      const p = this.rail.at(a[i].d + 1.42 * s)
      const x = this.projection.screenX(p.x, p.y, 0.66 * s)
      const offset = Math.abs(x - this.width / 2)
      if (offset > this.width * 0.36) continue
      const hit = this.target(x)
      if (!hit || (hit.i !== i && hit.i !== i + 1)) continue
      const rear = this.target(x, p.y - 1.6 * s)
      // Favor a horizontal crossing so neither edge clips the follow-up.
      pairs.push({ i, x, rear, score: offset / s + 8 * Math.abs(Math.sin(p.angle)) })
    }
    pairs.sort((a, b) => a.score - b.score)
    const gap = pairs.find(({ i, rear }) => rear && rear.i >= 2 && rear.i < i - 5)
    if (!gap) return
    const { i, x, rear } = gap
    this.x = x
    const colors = Array.from({ length: this.chapter.colors }, (_, k) => k)
    const other = (...except) => this.pick(colors.filter((c) => !except.includes(c)))
    const clear = new Set()
    // Different neighbors keep the gap open instead of pulling it shut.
    for (const [j, color] of [[i, this.current], [rear.i - 1, this.next]]) {
      a[j].color = a[j + 1].color = color
      a[j - 1].color = other(color, a[j - 2].color)
      a[j + 2].color = other(color, a[j - 1].color, a[j + 3].color)
      clear.add(j).add(j + 1)
    }
    if (this.chapter.openingChoice) {
      const cascade = pairs.find(
        (p) => Math.abs(p.x - x) > 3 * s && Math.abs(p.i - i) >= 6 && Math.abs(p.i - rear.i) >= 7,
      )
      if (cascade) {
        const j = cascade.i
        const join = other(this.current, a[j - 3]?.color, a[j + 3].color)
        a[j].color = a[j + 1].color = this.current
        a[j - 2].color = a[j - 1].color = a[j + 2].color = join
        for (let k = j - 2; k <= j + 2; k++) clear.add(k)
      }
    }
    const { featuredColor } = this.chapter
    if (featuredColor >= 0 && !a.slice(-24).some((b) => b.color === featuredColor))
      a.at(-1).color = featuredColor
    // Move chains out of the two combinations without changing the level's quota.
    for (const k of clear) {
      if (!a[k].bound) continue
      const free = a.find((b, j) => !b.bound && !clear.has(j) && !a[j + 1]?.bound && !a[j - 1]?.bound)
      free.bound = true
      a[k].bound = false
    }
  }
  chooseOpening() {
    // Start over a playable pair, even on narrow screens.
    for (let n = 0; n < this.width / this.size; n++) {
      const x = this.width / 2 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * this.size * 0.45
      const hit = this.target(x)
      if (!hit) continue
      const start = { x: this.projection.worldX(x, this.base, this.size * 0.66), y: this.base }
      if (obstacle(this.mission, [], this.size, start, hit)) continue
      if (this.same(hit.i, hit.i + 1) || this.same(hit.i - 1, hit.i)) {
        this.x = x
        this.current = this.balls[hit.i].color
        return
      }
    }
    this.current = this.ammo()
  }
  pick(items) {
    return items[Math.floor(this.random() * items.length)]
  }
  ammo(avoid) {
    const visible = this.balls.filter((b) => b.d >= 0)
    if (
      this.mission.twins.length &&
      (!visible.length || (this.state === 'playing' && this.random() < 0.24))
    ) {
      const candidates = this.mission.twins.filter((t) => t.color !== avoid)
      return this.pick(candidates.length ? candidates : this.mission.twins).color
    }
    const pool = visible.length ? visible : this.balls
    const alternatives = pool.filter((b) => b.color !== avoid)
    const choices = alternatives.length ? alternatives : pool
    if (!choices.length) return 0
    const pairs = this.lines().flatMap((line) =>
      line.filter((b, i) => choices.includes(b) && this.same(i - 1, i, line)),
    )
    return this.pick(pairs.length && this.random() < 0.52 ? pairs : choices).color
  }
  lines() {
    return this.rail.fork ? paths(this.balls, this.rail.fork, this.size, this.reverse).lines : [this.balls]
  }
  lineFor(b) {
    return this.rail.fork ? this.lines().find((line) => line.includes(b)) : this.balls
  }
  same(i, j, line) {
    if (!line && this.rail.fork) {
      const a = this.balls[i],
        b = this.balls[j]
      if (!a || !b) return false
      line = this.lineFor(a)
      i = line.indexOf(a)
      j = line.indexOf(b)
      if (j !== i + 1) return false
    }
    line ??= this.balls
    const a = line[i],
      b = line[j]
    const end = this.rail.fork?.end
    return (
      a &&
      b &&
      a.color === b.color &&
      !(a.lane !== b.lane && a.d < end && b.d >= end) &&
      this.touching(i, line)
    )
  }
  target(x, from = this.base, to = 0, previous, slope = this.projection.slope(x), reach = 0.98) {
    // Sweep both centers over this step. At rollout speed a moving seam
    // can cross the shot column before the end of a single frame.
    const start = this.projection.worldX(x, from, this.size * 0.66)
    let best = null
    this.balls.forEach((b, i) => {
      if (b.d < 0) return
      const end = this.position(b)
      const p = previous?.get(b) ?? end
      const dx = start - p.x,
        dy = from - p.y,
        dz = -(p.height ?? 0)
      const vx = slope * (to - from) - (end.x - p.x)
      const vy = to - from - (end.y - p.y)
      const vz = (p.height ?? 0) - (end.height ?? 0)
      const a = vx * vx + vy * vy + vz * vz
      const dot = dx * vx + dy * vy + dz * vz
      const c = dx * dx + dy * dy + dz * dz - (this.size * reach) ** 2
      const discriminant = dot * dot - a * c
      if (discriminant < 0 || (c > 0 && dot >= 0)) return
      const t = c <= 0 ? 0 : c / (Math.sqrt(discriminant) - dot)
      if (t > 1 || (best && t >= best.t)) return
      const y = from + t * (to - from)
      const center = { x: p.x + t * (end.x - p.x), y: p.y + t * (end.y - p.y), angle: end.angle }
      best = { i, y, p: center, x: start + slope * (y - from), slope, t }
    })
    return best
  }
  move(x) {
    if (this.drain) return
    this.x = clamp(x, this.width * 0.076, this.width * 0.924)
  }
  get loaded() {
    return this.special && !this.held ? this.special : this.current
  }
  get reserve() {
    if (this.held) return this.special
    return this.special ? this.current : this.next
  }
  swap() {
    if (this.drain) return
    this.buffered = false
    if (this.special) this.held = !this.held
    else {
      ;[this.current, this.next, this.currentId, this.nextId] = [
        this.next,
        this.current,
        this.nextId,
        this.currentId,
      ]
    }
    this.emit('swap', { x: this.x, y: this.base })
  }
  shoot() {
    if (this.state === 'ready') return this.begin()
    if ((this.state !== 'playing' && this.state !== 'arriving') || this.wait > 0) return
    if (this.cooldown > 0) {
      if (this.cooldown <= 0.07) this.buffered = true
      return
    }
    this.buffered = false
    this.gapLesson = 0
    this.cooldown = reloadTime
    const special = this.special && !this.held
    const shot = {
      serial: special ? this.serial++ : this.currentId,
      color: this.loaded,
      x: this.x,
      y: this.base,
      fire: this.loaded === 'flame',
      speed: shotSpeeds[this.loaded] ?? 1450,
    }
    if (special) this.special = null
    else {
      this.currentId = this.nextId
      this.nextId = this.serial++
      this.current = this.next
      this.next = this.ammo(this.current)
    }
    this.held = false
    this.shots.push(shot)
    this.emit('shoot', shot)
  }

  trick(shot, p) {
    if (!this.chapter.gaps || !shot) return
    const gaps = shot.passes || []
    if (!gaps.length) return
    const precision = gaps.reduce((sum, gap) => sum + 10 / Math.max(1, gap.width), 0)
    this.mission.gaps += gaps.length
    if (this.balls.length) {
      const line = this.lineFor(this.balls.at(-1))
      const head = line.length - 1
      const { lo } = this.runBounds(head, line)
      const mass = head - lo + 1
      const kick = Math.min(15, 6 + precision + 2 * (gaps.length - 1))
      this.impulse(head, -this.size * kick * mass, line)
      for (let i = head; i >= lo && i > head - 16; i--) {
        const b = line[i]
        if (!b.contact) this.lift(b, 6.8 * Math.exp((i - head) * 0.085), (head - i) * 0.019)
      }
    }
    this.emit('trick', {
      ...p,
      gaps: gaps.length,
      tight: gaps.some((g) => g.width < 1.75),
    })
  }

  missionStep(dt) {
    const m = this.mission
    if (this.freeze) return
    m.time += dt
    for (const pair of m.twins) if (pair.slide) pair.slide *= Math.exp(-7 * dt)
    this.twins = twinPositions(m, this.size)
    if (this.state !== 'playing') return
    this.surge = Math.max(0, (this.surge || 0) - dt)
    m.forges.forEach((forge, i) => {
      if (!forge.hp || (forge.left -= dt) > 0) return
      forge.left = 18
      const count = 6
      let d = Math.min(this.balls[0]?.d ?? 0, 0)
      let color = this.balls[0]?.color
      for (let j = 0; j < count; j++) {
        if (j % 2 === 0)
          color =
            ((color ?? 0) + 1 + Math.floor(this.random() * (this.chapter.colors - 1))) % this.chapter.colors
        this.balls.unshift({
          d: (d -= this.size),
          serial: this.serial++,
          depth: 0,
          color,
          lane: m.waves % 2,
          bound: this.chapter.armor && j === 3,
        })
      }
      this.surge = 1.5
      m.waves++
      this.emit('spawn', m.generators[i])
    })
  }

  breakForge(i) {
    const m = this.mission
    m.forges[i].hp = 0
    this.emit('destroy', m.generators[i])
  }

  breakPairs(hits, center) {
    const m = this.mission
    const pairs = new Set(hits.map((t) => t.pair))
    for (const t of this.twins) {
      if (!pairs.has(t.pair)) continue
      this.fracture(
        {
          x: t.x,
          y: t.y,
          radius: t.r,
          height: this.size * 0.03,
          color: t.pair.color,
          serial: t.pair.id + 7,
          rotation: t.d / t.r,
          blast: !!center,
          delay: t === hits[0] ? 0 : 0.057,
        },
        center,
      )
    }
    m.twins = m.twins.filter((pair) => !pairs.has(pair))
    const destinations = twinPositions(m, this.size)
    for (const pair of m.twins) {
      const left = this.twins.find((t) => t.pair === pair)
      const dest = destinations.find((t) => t.pair === pair)
      if (left && dest) pair.slide = (pair.slide || 0) + left.x - dest.x
    }
    this.twins = twinPositions(m, this.size)
    this.emit('pair', { ...hits[0], color: hits[0].pair.color, count: pairs.size, blast: !!center })
    if (!m.twins.length && this.chapter.layout === 'pairs') {
      for (const b of this.balls)
        if (b.d >= 0)
          this.fracture({
            ...this.position(b),
            ball: b,
            color: b.color,
            delay: Math.max(0, b.d / this.rail.length) * 0.42,
          })
      this.balls = []
    }
  }

  strikePiece(shot, { kind, p, index }) {
    if (shot.fire) return this.detonate(shot, p)
    if (kind === 'forge') this.breakForge(index)
    else if (index.color === shot.color || typeof shot.color === 'string') this.breakPairs([p])
    else {
      this.combo = 0
      this.emit('deflect', p)
      return false
    }
    this.trick(shot, p)
    return false
  }

  fly(shot, dt, previous) {
    const from = shot.y
    const slope = this.projection.slope(shot.x)
    const z = this.size * 0.66
    const a = { x: this.projection.worldX(shot.x, from, z), y: from }
    const y = from - dt * shot.speed
    const end = { x: a.x + slope * (y - from), y }
    const meteor = shot.color === 'meteor'
    const radius = meteor ? 0.74 : 0.48
    // A meteor keeps flying. Re-sweep after each removal so its wider
    // body can clip two neighbors within one physics step.
    for (;;) {
      const hit = this.target(shot.x, from, y, previous, slope, radius + 0.5)
      const piece = obstacle(this.mission, this.twins, this.size, a, end, radius)
      const first = piece && (!hit || piece.t < hit.t) ? piece : hit
      if (this.chapter.gaps && !shot.struck)
        for (const line of this.lines()) traceGaps(this.rail, line, this.size, shot, a, first || end)
      if (!first) break
      if (!meteor) {
        if (first.kind) return this.strikePiece(shot, first)
        this.impact({ ...shot, x: hit.x, y: hit.y }, hit)
        return false
      }
      this.plow(shot, first)
    }
    shot.y = y
    if (y >= 0 && shot.x >= 0 && shot.x <= this.width) return true
    if (!shot.struck) this.combo = 0
    return false
  }
  plow(shot, { kind, index, i, x, p }) {
    if (kind === 'forge') this.breakForge(index)
    else if (kind === 'pair') this.breakPairs([p])
    else {
      const b = this.balls[i]
      const line = this.lineFor(b)
      const j = line.indexOf(b)
      for (const side of [-1, 1]) {
        for (let n = 1; n <= 3; n++) {
          const neighbor = line[j + side * n]
          if (!neighbor || Math.abs(neighbor.d - b.d) > this.size * (n + 0.25)) break
          this.lift(neighbor, 12 / Math.sqrt(n), n * 0.016)
        }
      }
      this.smash(b, { dx: p.x - x, dy: -this.size, strength: 1.3 })
      this.emit('meteor', p)
    }
    if (!shot.struck) this.powerMatch(shot, p)
    shot.speed = Math.max(670, shot.speed * 0.93)
  }
  powerMatch(shot, p) {
    shot.struck = true
    this.combo++
    this.emit('match', { ...p, depth: 1, combo: this.combo, color: shot.color, strength: 1 })
    this.trick(shot, p)
  }
  smash(b, force) {
    const p = this.position(b)
    const line = this.lineFor(b)
    const index = line.indexOf(b)
    line.splice(index, 1)
    if (line !== this.balls) this.balls.splice(this.balls.indexOf(b), 1)
    if (line[index]) line[index].depth = 2
    const recoil = force.strength * 5 * this.size
    this.impulse(index - 1, -recoil, line)
    this.impulse(index, recoil, line)
    this.fracture({ ...p, ...force, ball: b, color: b.color })
    return p
  }
  zap(b, from, jumps = 0) {
    const p = this.smash(b, { strength: 0.9 })
    this.emit('lightning', { ...p, from, jumps })
    this.bolt = jumps < 6 ? { from: p, color: b.color, jumps: jumps + 1, delay: 0.075 } : null
  }
  advanceBolt(dt) {
    const bolt = this.bolt
    if (!bolt || (bolt.delay -= dt) > 0) return
    this.bolt = null
    // Reacquire a live target for each hop. A joining train or a shot can
    // change the nearest conductor while the last one is still breaking.
    let nearest,
      distance = Infinity
    for (const b of this.balls) {
      if (b.d < 0 || b.color !== bolt.color) continue
      const p = this.position(b)
      const d = Math.hypot(bolt.from.x - p.x, bolt.from.y - p.y, bolt.from.height - p.height)
      if (d < distance) {
        distance = d
        nearest = b
      }
    }
    if (nearest) this.zap(nearest, bolt.from, bolt.jumps)
  }
  magnetize(shot, hit, line, index) {
    const { lo, hi } = this.runBounds(index, line)
    const candidates = []
    const fork = this.rail.fork
    const section = (b) => (!fork || b.d < fork.start ? -1 : b.d >= fork.end ? 2 : b.lane)
    for (let step = 1; step <= 8 && candidates.length < 2; step++) {
      for (const side of [-1, 1]) {
        const j = index + side * step
        if (j < lo || j > hi || line[j].color !== hit.color || line[j].d < 0) continue
        if (section(line[j]) === section(hit)) candidates.push(j)
        if (candidates.length === 2) break
      }
    }
    if (!candidates.length) return false
    const start = Math.min(index, ...candidates)
    const span = line.slice(start, Math.max(index, ...candidates) + 1)
    if (span.some((b) => b.contact || b.pull)) return false
    const attracted = candidates.map((j) => line[j])
    const group = { age: 0, duration: 0.4, hit, shot, span, attracted }
    // The train transports the slots. Motion relative to each slot is in
    // diameters, so the same impulses work on every track and screen size.
    const slots = span.map(({ d, v, lane, clearance }) => ({ d, v, lane, clearance }))
    const order = span.filter((b) => !attracted.includes(b))
    const anchor = order.indexOf(hit)
    const selected = span.filter((b) => b === hit || attracted.includes(b))
    order.splice(anchor, 1, ...selected)
    const { angle, x, y } = this.position(hit)
    group.dx = (shot.x - x) / this.size
    group.dy = (shot.y - y) / this.size
    const bias = clamp(group.dx * Math.cos(angle) + group.dy * Math.sin(angle), -0.5, 0.5)
    order.forEach((b, i) => {
      const offset = (b.d - slots[i].d) / this.size
      b.pull = { offset, v: 0, side: Math.sign(offset), delay: 0 }
      Object.assign(b, slots[i])
    })
    for (const [i, b] of attracted.entries()) {
      const p = b.pull
      const distance = Math.abs(p.offset)
      if (distance < 0.1) continue
      const kick = 14.6 + 0.65 * distance + p.side * bias
      const flight = (2 * kick) / gravity
      p.delay = 0.047 + 0.011 * Math.min(3, distance) + i * 0.063 - 0.04 * p.side * bias
      p.neighbor = order[order.indexOf(b) - p.side]
      p.spin = (b.v ?? this.speed) / this.size - p.side * (1.8 + 0.22 * distance)
      p.acceleration = (2 * distance) / (0.88 * flight) ** 2
      this.lift(b, kick, p.delay)
      p.jump = true
      group.duration = Math.max(group.duration, p.delay + flight + 0.079)
      // The displaced marbles can only roll out once the opening reaches them.
      const end = span.indexOf(b)
      for (let j = end - p.side; span[j] !== hit; j -= p.side) {
        const other = span[j].pull
        if (other.side !== -p.side) continue
        other.delay = Math.max(other.delay, p.delay + 0.047 + 0.005 * Math.abs(j - end))
        other.acceleration = 84 + 18 * Math.abs(other.offset)
      }
    }
    line.splice(start, span.length, ...order)
    if (line !== this.balls) this.balls.sort((a, b) => a.d - b.d)
    this.magnets.push(group)
    this.emit('lodestone', { ...this.position(hit), duration: group.duration })
    // With just one neighbor, let the incoming stone seat as the third.
    return attracted.length === 2
  }
  magnetContact(b) {
    const p = b.pull
    p.struck = true
    const strength = clamp(Math.hypot(p.v, b.flight?.velocity ?? 0) / 22, 0.26, 1.12)
    this.emit(p.jump ? 'seat' : 'couple', { ...this.position(b), strength, mass: 2 })
    if (!p.jump) return
    const line = this.lineFor(b)
    const index = line.indexOf(b)
    this.impulse(index, p.v * this.size * 0.52, line)
    for (let k = 1; k <= 4; k++) {
      const next = line[index - k * p.side]
      if (!next || Math.abs(next.d - b.d) > (k + 0.15) * this.size) break
      if (!next.pull?.jump && !next.contact) this.lift(next, (7.7 * strength) / Math.sqrt(k), 0.014 * k)
    }
  }
  advanceMagnet(dt) {
    for (const group of this.magnets) {
      group.age += dt
      for (const b of group.span) {
        const p = b.pull
        if (!p.acceleration || group.age <= p.delay) continue
        const step = Math.min(dt, group.age - p.delay)
        p.offset += (p.v - 0.5 * p.side * p.acceleration * step) * step
        p.v -= p.side * p.acceleration * step
        // A falling sphere meets the curved shoulder of its neighbor before
        // it hits the rail. Project onto that contact as it drops into place.
        const h = p.jump ? Math.max(0, (b.flight?.height ?? 0) - (p.neighbor.flight?.height ?? 0)) : 0
        if (h >= 1) continue
        const limit = Math.sqrt(1 - h * h) - 1
        if (p.jump && p.struck && p.side * p.offset >= -limit) {
          p.offset = -p.side * limit
          p.v = 0
          if (!h) p.acceleration = 0
          continue
        }
        if (p.side * p.offset > limit) continue
        const speed = -p.side * p.v
        p.offset = p.side * limit
        if (!p.struck && !this.drain && this.balls.includes(b)) this.magnetContact(b)
        p.v *= p.jump ? -0.16 : -0.09
        if (speed < 2 && !h) p.v = p.acceleration = 0
      }
      if (group.age < group.duration) continue
      for (const b of group.span) delete b.pull
      if (this.drain) continue
      const i = this.balls.indexOf(group.hit)
      if (i < 0) continue
      const p = this.position(group.hit)
      if (this.match(i, 1, 1.18)) this.trick(group.shot, p)
    }
    if (this.magnets.length) this.magnets = this.magnets.filter((m) => m.age < m.duration)
  }
  detonate(shot, center) {
    const { x, y } = center
    const inside = (p) => Math.hypot(p.x - x, p.y - y) <= blastRadius
    // A single rail can curve through the blast several times. Cut from the
    // front of each train so every opening keeps its own recoil and cascade.
    for (const line of this.lines()) {
      let end = -1
      for (let i = line.length - 1; i >= -1; i--) {
        if (i >= 0 && line[i].d >= 0 && inside(this.position(line[i]))) {
          if (end < 0) end = i
        } else if (end >= 0) {
          this.clear(i + 1, end, 1, { center, line })
          end = -1
        }
      }
    }
    this.mission.generators.forEach((p, i) => {
      if (this.mission.forges[i].hp && inside(p)) this.breakForge(i)
    })
    const hits = this.twins.filter(inside)
    if (hits.length) this.breakPairs(hits, center)
    this.combo++
    this.emit('match', {
      x,
      y,
      depth: 1,
      combo: this.combo,
      blast: true,
      blastRadius,
      strength: 1,
      color: 'fire',
    })
    this.trick(shot, center)
    return false
  }
  fracture(p, center) {
    if (center) {
      p.dx = p.x - center.x
      p.dy = p.y - center.y
      if (p.blast) p.delay = (Math.hypot(p.dx, p.dy) / blastRadius) * blastTravel
    }
    p.age = -(p.delay || 0) - breakTime
    this.fractures.push(p)
  }
  advanceFractures(dt) {
    if (!this.fractures.length) return
    this.fractures = this.fractures.filter((p) => {
      p.age += dt
      if (p.age < 0) return true
      this.emit('shatter', p)
      return false
    })
  }
  clear(l, r, depth = 1, { center, strength = 1, line = this.balls } = {}) {
    const blast = !!center
    const group = line.splice(l, r - l + 1)
    const cut = blast ? group : group.filter((b) => !b.bound)
    const freed = blast ? [] : group.filter((b) => b.bound)
    const p = center ?? this.position(group[Math.floor(group.length / 2)])
    line.splice(l, 0, ...freed)
    if (line !== this.balls) this.balls = this.balls.filter((b) => !cut.includes(b))
    const thaw =
      this.glacier && !blast
        ? [line[l - 1], line[l + freed.length]].filter(
            (b) =>
              b?.bound && b.d >= 0 && group.some((a) => a.d >= 0 && Math.abs(a.d - b.d) < this.size * 1.15),
          )
        : []
    for (const b of [...freed, ...thaw]) {
      b.bound = false
      this.lift(b, 6)
      this.mission.broken++
      this.emit('unlock', this.position(b))
    }
    for (let j = l; j <= l + freed.length; j++) if (line[j]) line[j].depth = depth + 1
    if (!blast)
      this.emit('match', { ...p, depth, combo: this.combo, blast, strength, color: group[0].color })
    const direct = !blast && depth === 1
    if (direct) this.matchesToDrop--
    const middle = Math.floor(cut.length / 2)
    const host =
      direct &&
      this.chapter.drops.length &&
      this.matchesToDrop <= 0 &&
      this.relicCooldown === 0 &&
      !this.special &&
      this.balls.length &&
      !this.drops.length &&
      (cut[middle]?.d >= 0 ? cut[middle] : cut.find((b) => b.d >= 0))
    cut.forEach((b, i) => {
      const delay = Math.abs(i - middle) * 0.023
      const origin = this.position(b)
      if (b === host) {
        this.matchesToDrop = 8
        this.relicCooldown = 8
        const pool = !this.lastDrop && this.chapter.debut ? [this.chapter.debut] : this.chapter.drops
        const repeat = this.lastDrop === 'reverse' && pool.length > 1
        const type = this.pick(repeat ? pool.filter((t) => t !== 'reverse') : pool)
        this.lastDrop = type
        const z = 0.66 + origin.height / this.size
        const x = this.projection.screenX(origin.x, origin.y, z * this.size)
        const duration = Math.sqrt(Math.max(0.25, (this.base - origin.y) / 200))
        const arc = 1.65 + Math.min(1.25, strength) * 0.7
        this.drops.push({
          x,
          y: origin.y,
          z,
          type,
          age: -delay - breakTime,
          v: 0,
          vz: (0.946 - z + 4 * arc) / duration,
          gravity: (8 * arc) / (duration * duration),
        })
      }
      if (b.d >= 0)
        this.fracture(
          {
            ...origin,
            ball: b,
            color: b.color,
            blast,
            strength,
            depth,
            delay,
            core: b === host,
          },
          p,
        )
    })
    const recoil = this.size * (blast ? 11 : 5.4 * strength)
    this.impulse(l + freed.length, recoil, line)
    this.impulse(l - 1, -recoil, line)
  }
  match(i, depth, strength = 1) {
    const line = this.lineFor(this.balls[i])
    let l = line.indexOf(this.balls[i]),
      r = l
    while (this.same(l - 1, l, line)) l--
    while (this.same(r, r + 1, line)) r++
    if (r - l < 2 || line.slice(l, r + 1).some((b) => b.contact || b.pull)) return false
    this.combo++
    this.clear(l, r, depth, { strength, line })
    return true
  }
  // A touching run acts as a single mass along the track. Each marble
  // contributes one unit of mass. A gap stops the impulse.
  runBounds(index, line = this.balls) {
    let lo = index,
      hi = index
    while (lo > 0 && this.touching(lo - 1, line)) lo--
    while (hi + 1 < line.length && this.touching(hi, line)) hi++
    return { lo, hi }
  }
  impulse(index, momentum, a) {
    if (!a) {
      const b = this.balls[index]
      if (!b) return
      a = this.lineFor(b)
      index = a.indexOf(b)
    }
    if (!a[index]) return
    const { lo, hi } = this.runBounds(index, a)
    const dv = momentum / (hi - lo + 1)
    for (let i = lo; i <= hi; i++) a[i].v = (a[i].v ?? this.speed) + dv
  }
  // Heights and velocities use marble diameters, so phone and desktop
  // share the same gravity. A hard landing loses most of its energy.
  lift(ball, velocity, delay = 0) {
    if (ball.pull?.jump && !ball.pull.struck) return
    ball.flight = { delay, height: ball.flight?.height ?? 0, velocity }
  }
  fall(ball, dt) {
    const f = ball.flight
    if (!f) return
    if (f.delay > 0) {
      f.delay -= dt
      if (f.delay > 0) return
      dt = -f.delay
    }
    f.height += f.velocity * dt - 0.5 * gravity * dt * dt
    f.velocity -= gravity * dt
    if (f.height > 0) return
    const speed = -f.velocity
    if (speed > 4 && ball.d >= 0 && !ball.contact)
      this.emit('land', { ...this.position(ball), strength: speed / 11 })
    if (speed > 6) {
      f.height = 0
      f.velocity = speed * 0.17
    } else delete ball.flight
  }
  impact(shot, { p, i, slope = 0 }) {
    if (shot.fire) return this.detonate(shot, p)
    const hit = this.balls[i]
    const a = this.lineFor(hit)
    i = a.indexOf(hit)
    if (shot.color === 'lightning') {
      this.zap(hit, { x: shot.x, y: shot.y, height: 0 })
      return this.powerMatch(shot, p)
    }
    const magnetic = shot.color === 'lodestone'
    const silver = shot.color === 'quicksilver'
    if (silver) this.emit('quicksilver', { ...p, color: hit.color })
    const { lo, hi } = this.runBounds(i, a)
    const tx = Math.cos(p.angle),
      ty = Math.sin(p.angle)
    const dx = shot.x - p.x,
      dy = shot.y - p.y
    const tangent = -ty - slope * tx
    const incoming = shot.speed ?? 1450
    const along = dx * tx + dy * ty
    const closing = (incoming * (dy + slope * dx) + (a[i].v ?? 0) * along) / (0.98 * this.size)
    const strength = clamp((dx || dy ? closing : incoming) / 1450, 0.32, 1.3)
    const after = along > 0
    const at = i + Number(after)
    // Project onto the chord between the two contacted balls. Equal
    // distances drive the two runs apart. A center strike drives lift.
    const other = after ? i + 1 : i - 1
    const paired = other >= lo && other <= hi
    let split = Math.abs(along) / this.size
    if (paired) {
      const q = this.position(a[other])
      const center = this.position(a[i])
      const x = q.x - center.x,
        y = q.y - center.y
      split = (2 * (dx * x + dy * y)) / Math.max(1, x * x + y * y)
    }
    split = clamp(split, 0, 1)
    const direct = 1 - split * split * (3 - 2 * split)
    const lateral = ((slope * ty - tx) * incoming) / 1450
    for (let j = Math.max(lo, i - 5); j <= Math.min(hi, i + 5); j++) {
      if (a[j].contact || a[j].pull?.jump) continue
      const distance = Math.abs(j - i) - (paired && (j - i) * (other - i) > 0 ? split : 0)
      const impulse = Math.sqrt(strength) * Math.exp(-distance * 0.29)
      const delay = (distance * 0.022) / Math.sqrt(strength)
      if (direct > 0.01) this.lift(a[j], 10.7 * impulse * direct, delay)
      a[j].rock = {
        age: -delay,
        amplitude: lateral * impulse * direct * 0.36,
      }
    }
    const rear = at - lo,
      front = hi - at + 1
    const mass = ((rear + 0.5) * (front + 0.5)) / (rear + front + 1)
    this.emit('hit', {
      x: (shot.x + p.x) / 2,
      y: (shot.y + p.y) / 2,
      strength,
      mass,
      angle: Math.atan2(shot.y - p.y, shot.x - p.x),
    })
    if (magnetic && this.magnetize(shot, hit, a, i)) {
      this.impulse(i, incoming * tangent * 0.6, a)
      return
    }
    // The projectile starts outside the trough, halfway between two centers.
    // Its effective width on the rail grows as it drops into the groove.
    const radius = (a[i].contact?.width ?? 1) * 0.5
    const d = a[i].d + this.size * (after ? radius + (a[i].clearance ?? 0) : -radius)
    const center = this.rail.at(d, a[i].lane)
    const load = Math.min(3, Math.sqrt(mass))
    const kick = (11.9 + 0.46 * load) * Math.sqrt(strength) * direct
    const slideTime = (0.14 + 0.026 * load) / Math.sqrt(strength)
    const contact = {
      silver,
      magnetic,
      entryX: shot.x,
      route: shot.passes ? shot : null,
      entryY: shot.y,
      dx: (shot.x - center.x) / this.size,
      dy: (shot.y - center.y) / this.size,
      age: 0,
      width: 0,
      strength,
      mass,
      direct,
      spread: 5 + (1 - direct) * 8 * strength,
      duration: Math.max((2 * kick) / gravity, slideTime + 0.06 * direct),
    }
    const ball = {
      serial: shot.serial,
      lane: a[i].lane,
      color: silver || magnetic ? hit.color : shot.color,
      d,
      depth: 0,
      v: incoming * tangent,
      contact,
    }
    if (direct > 0.01) this.lift(ball, kick)
    if (a === this.balls) a.splice(at, 0, ball)
    else {
      this.balls.push(ball)
      this.balls.sort((a, b) => a.d - b.d)
    }
  }
  spacing(a, b) {
    return this.size * (0.5 * ((a.contact?.width ?? 1) + (b.contact?.width ?? 1)) + (a.clearance ?? 0))
  }
  touching(i, line = this.balls) {
    const a = line[i],
      b = line[i + 1]
    return b.d - a.d <= this.spacing(a, b) + 0.1
  }
  position(b) {
    const c = b.contact
    const height = b.flight?.height ?? 0
    const d = b.d + this.size * (b.pull?.offset ?? 0)
    const p = this.rail.at(d, b.lane)
    if (b.pull) p.travel = d
    if (c) {
      const u = c.age / c.duration
      const h = (1 - u) ** 2 * (1 + (1.1 + 1.6 * c.direct) * u)
      const along = c.dx * Math.cos(p.angle) + c.dy * Math.sin(p.angle)
      const slide = along * (Math.max(0, 1 - (c.age / c.duration) * 2.4) ** 2 - h)
      p.x += this.size * (c.dx * h + slide * Math.cos(p.angle))
      p.y += this.size * (c.dy * h + slide * Math.sin(p.angle))
    }
    if (b.rock?.age > 0) {
      const { age, amplitude } = b.rock
      const offset = this.size * amplitude * Math.exp(-10 * age) * Math.sin(29 * age)
      p.x -= Math.sin(p.angle) * offset
      p.y += Math.cos(p.angle) * offset
    }
    p.height = height * this.size
    if (this.basin && b.d > this.rail.length - this.basin.x) {
      const wet = clamp(1 + (b.d - this.rail.length) / this.basin.x, 0, 1)
      p.height -= this.size * (0.25 * wet * (2 - wet) + 0.34 * wet ** 4)
    }
    return p
  }
  advance(dt, feedSpeed = 0, travel = 0) {
    const a = this.balls,
      s = this.size
    if (!a.length) return
    const left = this.rail.length - a.at(-1).d
    let drive =
      this.state === 'arriving'
        ? 0
        : this.surge > 0
          ? 3.2 * s
          : a.at(-1).d < 4 * s
            ? 4.6 * s
            : this.speed * clamp(left / (6 * s), 0.4, 1)
    // Pull every loose run toward the source, easing off before the drive takes over.
    if (this.reverse) {
      const age = reverseTime - this.reverse
      drive = -3 * s * smooth((age - 0.32) / 0.8) * smooth(this.reverse)
    }
    const joins = [],
      seated = []
    const fork = this.rail.fork
    if (fork) {
      const split = paths(a, fork, s, this.reverse)
      const spacing = this.spacing.bind(this)
      if (!this.reverse) feed(split, s, travel, !this.freeze ? drive * dt : 0, spacing)
      for (const line of split.lines) this.moveLine(line, dt, drive, feedSpeed, joins, seated)
      resolve(split, fork, s, feedSpeed, spacing, (front, rear, strength) => {
        const sign = rear.lane ? 1 : -1
        if (!front.contact) {
          this.lift(front, 6.4 * strength)
          front.rock = { age: 0, amplitude: sign * 0.32 * strength }
        }
        if (!rear.contact) {
          this.lift(rear, 8.6 * strength, 0.014)
          rear.rock = { age: 0, amplitude: -sign * 0.47 * strength }
        }
        const contact = this.position(front),
          other = this.position(rear)
        this.emit('merge', { x: (contact.x + other.x) / 2, y: (contact.y + other.y) / 2, strength })
      })
      a.sort((a, b) => a.d - b.d)
      const head = split.arms[split.lead].at(-1)
      const tail = split.exit[0]
      if (head && tail && head.d >= fork.end && head.lane !== tail.lane)
        joins.push({ ball: tail, rear: head, strength: 0.75 })
    } else this.moveLine(a, dt, drive, feedSpeed, joins, seated)
    for (const b of seated) {
      const i = this.balls.indexOf(b)
      if (i < 0) continue
      const { strength, mass, route } = b.contact
      delete b.contact
      const p = this.position(b)
      this.emit('seat', { ...p, strength, mass })
      if (this.magnets.some((m) => m.shot.serial === b.serial)) continue
      if (!this.match(i, 1, strength)) this.combo = 0
      else this.trick(route, p)
    }
    for (const { ball, rear, strength } of joins) {
      const i = this.balls.indexOf(ball)
      if (i < 0) continue
      const line = this.lineFor(ball)
      const j = line.indexOf(ball)
      if (line[j - 1] === rear && this.same(j - 1, j, line) && this.match(i, ball.depth || 2, strength))
        continue
      ball.depth = 0
    }
  }
  moveLine(a, dt, drive, feedSpeed, joins, seated) {
    const s = this.size,
      runs = []
    for (let i = 0; i < a.length; ) {
      const first = i
      while (i + 1 < a.length && this.touching(i, a)) i++
      i++
      const mass = i - first
      let momentum = 0,
        span = 0,
        correction = 0
      for (let j = first; j < i; j++) {
        const b = a[j],
          c = b.contact
        this.fall(b, dt)
        if (b.rock && (b.rock.age += dt) > 0.45) delete b.rock
        momentum += b.v ?? (first ? 0 : drive)
        if (c) {
          c.age += dt
          const u = Math.min(1, c.age / c.duration)
          // The slot opens under load, then springs back as the ball seats.
          c.width = 1 - (1 - u) ** 2 * (1 + 2 * u - c.spread * u * u)
          if (u === 1) seated.push(b)
        }
        if (j > first) span += this.spacing(a[j - 1], b)
        correction += b.d - a[first].d - span
      }
      // Preserve the center of mass. The shorter side gives more ground.
      const origin = a[first].d + correction / mass
      const pull = first > 0 && a[first].color === a[first - 1].color
      let v = momentum / mass
      // Magnetic attraction accelerates a separated run. Rolling resistance
      // takes time to bring a rebounding train back to its drive speed.
      if (pull) v = Math.max(-20 * s, v - 112 * s * dt)
      else if (this.freeze > 0) v = 0
      else {
        const target = first && !this.reverse ? -0.44 * s : drive
        v = target + (v - target) * Math.exp(-(this.reverse ? 7 : 3.2) * dt)
      }
      const run = { first, mass, span, v, d: origin + dt * v }
      runs.push(run)
      // Integrate a moving contact as an inelastic collision, including
      // any earlier run the merged mass reaches during this substep.
      while (runs.length > 1) {
        const rear = runs.at(-2)
        const separation = rear.span + this.spacing(a[run.first - 1], a[run.first])
        const gap = run.d - rear.d - separation
        if (gap > 0.1) break
        const relative = Math.max(0, rear.v - run.v)
        const total = run.mass + rear.mass
        const reduced = (run.mass * rear.mass) / total
        const strength = clamp(relative / (s * 17), 0.21, 1.25)
        joins.push({ ball: a[run.first], rear: a[run.first - 1], strength })
        const contact = this.rail.at(run.d - 0.5 * s, a[run.first].lane)
        this.emit('join', { ...contact, strength, mass: reduced })
        if (strength > 0.4) {
          for (let k = rear.first; k < run.first + run.mass; k++) {
            const dist = Math.abs(k - run.first + 0.5) - 0.5
            if (dist <= 3 && !a[k].contact)
              this.lift(a[k], 8.3 * strength * Math.exp(-dist * 0.35), dist * 0.022)
          }
        }
        run.v = (run.v * run.mass + rear.v * rear.mass) / total
        run.d = rear.d + (gap * run.mass) / total
        run.span += separation
        run.mass = total
        run.first = rear.first
        runs.splice(-2, 1)
      }
    }
    for (const run of runs) {
      for (let j = 0; j < run.mass; j++) {
        const b = a[run.first + j]
        if (j) run.d += this.spacing(a[run.first + j - 1], b)
        if (this.reverse && b.d >= 0 && run.d < 0 && run.v < 0)
          this.emit('return', { ...this.rail.at(0), speed: -run.v / s })
        b.d = run.d
        b.v = run.v + feedSpeed
      }
    }
  }
  breach() {
    const distance = Math.max(this.balls.length, (this.rail.length - this.balls[0].d) / this.size)
    this.drain = { progress: this.progress, speed: 1.5, acceleration: 7 + distance * 0.085, settle: 0.32 }
    this.state = 'draining'
    this.freeze = this.reverse = 0
    this.emit('breach', this.rail.at(this.rail.length))
  }
  drainStep(dt) {
    const { drain, balls, rail, size } = this
    this.advanceFractures(dt)
    this.advanceDrops(dt)
    this.advanceMagnet(dt)
    this.shots = this.shots.filter((shot) => (shot.y -= dt * shot.speed) >= 0)
    if (!balls.length) {
      drain.settle -= dt
      if (drain.settle <= 0) {
        this.state = 'lost'
        this.emit('lost', rail.at(rail.length))
      }
      return
    }
    const travel = size * dt * (drain.speed + 0.5 * drain.acceleration * dt)
    drain.speed += drain.acceleration * dt
    // Only the leading arm can enter the shared rail. The other queues at the lip.
    const fork = rail.fork
    const split = fork && paths(balls, fork, size)
    let waiting = split?.arms[1 - split.lead].at(-1)
    if (waiting && waiting.d > fork.end - size + 0.01) waiting = split.arms[split.lead].at(-1)
    for (const b of balls) {
      this.fall(b, dt)
      if (b.rock && (b.rock.age += dt) > 0.45) delete b.rock
      if (b.contact) {
        b.contact.age += dt
        b.contact.width = Math.min(1, b.contact.age / b.contact.duration)
        if (b.contact.width === 1) delete b.contact
      }
      const limit = b === waiting ? Math.max(b.d, fork.end - size) : Infinity
      b.d = Math.min(limit, b.d + travel)
      b.v = size * drain.speed
    }
    if (fork) {
      balls.sort((a, b) => a.d - b.d)
      fitFork(balls, fork, size, this.spacing.bind(this))
    }
    while (balls.length && balls.at(-1).d >= rail.length + 0.65 * size) {
      balls.pop()
      this.emit('swallow', { ...rail.at(rail.length), speed: drain.speed, last: !balls.length })
    }
  }
  tick(dt, inputTime = dt) {
    if (dt <= 0) return
    if (this.state === 'draining') return this.drainStep(dt)
    if (this.state !== 'playing' && this.state !== 'arriving') return
    if (this.wait > 0) {
      this.advanceFractures(dt)
      this.wait -= dt
      if (this.wait <= 0) this.state = 'won'
      return
    }
    this.cooldown = Math.max(0, this.cooldown - inputTime)
    if (this.buffered && !this.cooldown) this.shoot()
    this.relicCooldown = Math.max(0, this.relicCooldown - dt)
    this.freeze = Math.max(0, this.freeze - dt)
    this.missionStep(dt)
    const previous = this.shots.length
      ? new Map(this.balls.filter((b) => b.d >= 0).map((b) => [b, this.position(b)]))
      : null
    if (this.state === 'arriving') this.rollout(dt)
    else if (this.gapLesson > 0) this.gapLesson = Math.max(0, this.gapLesson - dt)
    else this.advance(dt)
    if (this.reverse && !this.freeze) {
      this.reverse = this.balls.at(-1)?.d >= 0 ? Math.max(0, this.reverse - dt) : 0
    }
    this.advanceMagnet(dt)
    this.advanceBolt(dt)
    this.shots = this.shots.filter((shot) => this.fly(shot, dt, previous))
    this.advanceFractures(dt)
    this.advanceDrops(dt)
    if (!this.balls.length && !this.mission.twins.length && !this.mission.forges.some((f) => f.hp)) {
      this.shots = []
      this.wait = 0.95
      this.emit('won', { x: this.width / 2, y: 400 })
    } else if (this.balls.at(-1)?.d >= this.rail.length) {
      this.breach()
    } else if (!this.balls.some((b) => b.d < 0)) {
      for (const key of ['current', 'next'])
        if (
          !this.balls.some((b) => b.color === this[key]) &&
          !this.mission.twins.some((t) => t.color === this[key])
        )
          this[key] = this.ammo()
    }
  }
  collect(type, drop = { x: this.x, y: this.base }) {
    if (type === 'ice') this.freeze = 5
    else if (type === 'reverse') this.reverse = reverseTime
    else {
      this.special = type
      this.held = false
    }
    this.emit('bonus', { ...drop, type, x: this.projection.worldX(drop.x, drop.y, this.size * 0.946) })
  }
  advanceDrops(dt) {
    this.drops = this.drops.filter((drop) => {
      drop.age = (drop.age ?? 0) + dt
      if (drop.age < 0) return true
      const step = Math.min(dt, drop.age)
      drop.y += (drop.v + 200 * step) * step
      drop.v += 400 * step
      drop.z = (drop.z ?? 0.946) + ((drop.vz ?? 0) - 0.5 * (drop.gravity ?? 0) * step) * step
      drop.vz = (drop.vz ?? 0) - (drop.gravity ?? 0) * step
      if (
        !this.drain &&
        Math.abs(drop.y - this.base) < 40 &&
        drop.z < 1.25 &&
        drop.vz <= 0 &&
        Math.abs(drop.x - this.x) < this.size * 1.8
      ) {
        this.collect(drop.type, drop)
        return false
      }
      if (drop.z < 0.42 && drop.vz < 0) {
        drop.z = 0.42
        drop.vz *= -0.26
      }
      return drop.y < 850
    })
  }
}
