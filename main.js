import './ornaments.css'
import './style.css'
import './picker.css'
import './tablet.css'
import './effects.css'
import { SteeringPad, ViewGesture } from './touch.js'
import { levelPicker } from './picker.js'
import { effectsPanel } from './effects.js'
import { graphics } from './graphics.js'
import { theme } from './theme.js'
import { colorNames, glacierStart, levels, palette, relicColors, relicNames } from './campaign.js'
import { Round, clamp } from './game.js'
import { Sound } from './audio.js'
import { FrameTimes } from './resolution.js'

const el = (id) => document.getElementById(id)
const canvas = el('game'),
  overlay = el('overlay'),
  effects = el('effects')
const sound = new Sound()
const options = new URLSearchParams(location.search)
const profile = options.has('perf')
let timings
const loading = el('loading')
const cheats = el('cheats')
loading.oncancel = (e) => e.preventDefault()
el('retry').onclick = () => location.reload()
const store = {
  read(key, fallback) {
    try {
      return Number(localStorage.getItem('suncoil.' + key) ?? fallback)
    } catch {
      return fallback
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('suncoil.' + key, value)
    } catch {}
  },
}
const pad = (n) => String(n).padStart(2, '0')
let renderer,
  game,
  lives = 3,
  paused = false,
  last = performance.now()
let impactTime = 0
const steer = el('steer')
const touch = matchMedia('(any-pointer: coarse)')
const steering = new SteeringPad()
const view = new ViewGesture()
let fireOnRelease = false
let pointer = null,
  axis = 0
sound.enabled = !!store.read('audio', 1)
const heart = (i) => `<svg viewBox="0 0 32 30" aria-hidden="true"><defs>
<linearGradient id="ruby${i}" x2=".24" y2="1"><stop stop-color="#ff8564"/><stop offset=".41" stop-color="#ff2333"/><stop offset=".78" stop-color="#af0615"/><stop offset="1" stop-color="#ff6645"/></linearGradient></defs>
<path fill="url(#ruby${i})" stroke="#ffce71" stroke-width="1.45" d="M16 27.5C13 24 2 18 2 10 2 2 11 .1 16 6 21 .1 30 2 30 10 30 18 19 24 16 27.5Z"/>
<path fill="#ffb69c" d="M5 10Q6 4 12 6L7 10 6 14Z"/><path fill="#910822" opacity=".55" d="M16 8 11 16 16 24 22 16Z"/></svg>`

function showLives(target, offset) {
  target.innerHTML = Array.from({ length: 3 }, (_, i) => heart(offset + i)).join('')
  Array.from(target.children).forEach((h, i) => h.classList.toggle('lost', i >= lives))
  const count = lives === 1 ? '1 life' : lives + ' lives'
  target.setAttribute('aria-label', target.id === 'hearts' ? 'Pause · ' + count : count)
}
function boardWidth() {
  return clamp((850 * canvas.clientWidth) / canvas.clientHeight, 540, 2050)
}
function layout() {
  if (loading.open) return
  const w = boardWidth()
  if (w !== game.width) {
    game.resize(w)
    renderer.build(game)
  } else renderer.resize()
  renderer.draw(game, 0)
}
function audioLabel() {
  el('sound').querySelector('span').textContent = sound.enabled ? 'Mute' : 'Unmute'
}
const panel = el('graphics')
let repaint = false
const controls = effectsPanel(panel, store, (key) => {
  el('stage').classList.toggle('no-vignette', !graphics.vignette)
  if (key === 'hdr') renderer.setHDR(graphics.hdr)
  repaint = true
})
function reportOutput(status) {
  el('range').textContent = status === 'HDR' ? 'HDR' : 'SDR'
  el('output-mode').textContent = status
  repaint = true
}
function openEffects() {
  if (!game || game.drain || renderer.preview || (paused && overlay.dataset.outcome !== 'paused')) return
  if (paused) showDialog(false)
  controls.show(game.glacier)
  cancelAim()
}
el('open-effects').onclick = openEffects
panel.onclose = () => {
  if (paused) showDialog(true)
  else captureMouse()
  last = performance.now()
}
async function start(level, begin = true) {
  const next = new Round(level, boardWidth(), handle)
  sound.setBiome(next.glacier)
  if (begin && navigator.userActivation?.hasBeenActive !== false) sound.start()
  theme(loading, next.glacier)
  el('load-title').textContent = 'Loading ' + next.name + '…'
  loading.showModal()
  try {
    if (!renderer) {
      const { Renderer } = await import('./scene.js')
      renderer = new Renderer(canvas, profile, reportOutput)
      el('stage').classList.toggle('no-vignette', !graphics.vignette)
      renderer.setHDR(graphics.hdr)
    }
    await renderer.prepare(next)
    if (next.width !== boardWidth()) next.resize(boardWidth())
    renderer.build(next)
    await renderer.precompile()
  } catch (error) {
    console.error(error)
    el('load-title').textContent = 'Could not load the level'
    el('retry').hidden = false
    return
  }
  if (!game) {
    store.set('played', 1)
    requestAnimationFrame(frame)
  }
  impactTime = 0
  game = next
  if (profile) {
    timings = new FrameTimes()
    el('timings').dataset.last = ''
  }

  theme(el('stage'), game.glacier)
  paused = false
  showDialog(false)
  effects.replaceChildren()
  el('level').textContent = 'Level ' + pad(level + 1) + ' · ' + game.name
  showLives(el('hearts'), 0)
  collection()
  loading.close()
  layout()
  if (begin) game.begin()
  last = performance.now()
  refresh()
}
function refresh() {
  if (touch.matches) {
    steer.style.setProperty('--aim', (100 * game.x) / game.width + '%')
    el('shoot').style.setProperty('--orb', palette[game.loaded] ?? relicColors[game.loaded])
    el('swap').style.setProperty('--orb', palette[game.reserve] ?? relicColors[game.reserve])
  }
  el('stage').classList.toggle('near-left', game.x < game.width * 0.24)
  el('stage').classList.toggle('alarm', game.danger)
  el('level').parentElement.style.setProperty('--progress', game.progress * 100 + '%')
  if (game.drain) return
  const m = game.mission
  const objectives = []
  const active = m.forges.filter((f) => f.hp)
  if (active.length)
    objectives.push(
      (game.glacier ? 'Spires ×' : 'Forges ×') +
        active.length +
        ' · Wave in ' +
        Math.ceil(Math.min(...active.map((f) => f.left))) +
        's',
    )
  if (m.twins.length) objectives.push('Rear pairs ×' + m.twins.length)
  if (!objectives.length && m.forges.length) objectives.push('Clear the track')
  const status = [
    game.state === 'ready' ? 'Tap or press Enter to begin' : '',
    game.state === 'playing' && game.gapLesson ? 'Shoot twice here · Wait for the gap' : '',
    ...(game.state === 'ready' ? [] : objectives),
    game.danger ? (game.glacier ? 'Near the whirlpool' : 'Gate in danger') : '',
    game.freeze ? '❄  ' + game.freeze.toFixed(1) + 's' : '',
    game.reverse ? 'Reverse ' + game.reverse.toFixed(1) + 's' : '',
    game.special ? relicNames[game.special] + (game.held ? ' held' : '') : '',
  ]
    .filter(Boolean)
    .join('  ·  ')
  if (el('effectLabel').textContent !== status) el('effectLabel').textContent = status
}
function place(node, p) {
  const { x, y } = renderer.screen(p)
  node.style.left = x + '%'
  node.style.top = y + '%'
}
function label(p, title, sub = '') {
  const b = document.createElement('b')
  b.textContent = title
  if (sub) {
    const em = document.createElement('em')
    em.textContent = sub
    b.append(em)
  }
  place(b, { x: clamp(p.x, 66, game.width - 66), y: p.y - 29 })
  effects.append(b)
  b.onanimationend = () => b.remove()
}
function handle(type, p) {
  sound.play(type, p, game)
  renderer.fx(type, p)
  if (type === 'open' && navigator.userActivation?.isActive !== false) captureMouse()
  if (type === 'breach') {
    impactTime = 0
    cancelAim()
    el('stage').classList.add('draining')
    el('effectLabel').textContent = ''
    effects.replaceChildren()
  }
  if (type === 'lost') el('stage').classList.remove('draining')
  if (type === 'hit' || type === 'join') impactTime = Math.max(impactTime, 0.033 * p.strength)
  if (type === 'seat') impactTime = Math.max(impactTime, 0.019 * p.strength)
  if (type === 'match') {
    timings?.match(p)
    impactTime = p.blast || p.depth > 1 ? 0.075 : 0.039
    const text = p.depth > 1 ? 'Chain ×' + p.depth : p.combo >= 3 ? 'Combo ×' + p.combo : ''
    if (text) label(p, text)
  } else if (type === 'bonus') label(p, relicNames[p.type])
  else if (type === 'trick') {
    const title = p.gaps > 1 ? 'Gap ×' + p.gaps : p.tight ? 'Tight gap' : 'Gap shot'
    label({ ...p, y: p.y + 91 }, title, 'Knockback')
    impactTime = Math.max(impactTime, 0.057)
  } else if (type === 'deflect') label(p, 'Match the color')
  else if (type === 'spawn') label(p, '+6 marbles')
  else if (type === 'destroy' || type === 'pair') {
    impactTime = 0.08
    label(
      p,
      type === 'destroy'
        ? game.glacier
          ? 'Spire shattered'
          : 'Forge broken'
        : p.count > 1
          ? 'Pairs cleared ×' + p.count
          : 'Pair cleared',
    )
  }
}
function showDialog(open) {
  document.querySelector('header').inert = open
  document.querySelector('.foot').inert = open
  overlay.hidden = !open
}
const styles = el('finishes')
const samples = el('swatches')
function finish(index) {
  renderer.marbles.style = index
  if (game.chapter.iceGlass) sample(index)

  for (const [i, button] of [...styles.children].entries())
    button.setAttribute('aria-pressed', String(i === index))
}
function sample(index) {
  renderer.showcase.color = index
  for (const [i, button] of [...samples.children].entries())
    button.setAttribute('aria-pressed', String(i === index))
}
function collection() {
  styles.replaceChildren()
  const { finishes } = renderer.marbles
  for (const [i, name] of finishes.entries()) {
    const button = document.createElement('button')
    button.textContent = name
    button.hidden = !game.chapter.styles.includes(name)
    button.onclick = () => {
      finish(i)
      if (!renderer.marbles.mixed) playStyle(false)
    }
    styles.append(button)
  }
  const { iceGlass, intro, colors } = game.chapter
  el('mix').textContent = iceGlass ? 'By color' : 'Level mix'
  for (const [i, button] of [...samples.children].entries()) button.hidden = i >= colors
  const choice = store.read(iceGlass ? 'iceStyle' : 'levelStyle', -1)
  const available = game.chapter.styles.includes(finishes[choice])
  const featured = finishes.indexOf(game.chapter.appearance ?? intro)
  finish(available ? choice : featured >= 0 ? featured : iceGlass ? 0 : 1)
  playStyle(!available, false)
  sample(renderer.showcase.color % colors)
}
for (const [i, color] of palette.entries()) {
  const button = document.createElement('button')
  button.style.setProperty('--pigment', color)
  button.setAttribute('aria-label', colorNames[i])
  button.onclick = () => {
    if (game.chapter.iceGlass && renderer.marbles.mixed) finish(renderer.marbles.finish(game.chapter, 0, i))
    sample(i)
  }
  samples.append(button)
}
function playStyle(mixed, save = true) {
  const { finishes } = renderer.marbles
  renderer.marbles.mixed = mixed
  if (game.chapter.iceGlass && mixed) sample(renderer.marbles.style)
  el('jewels').title =
    (mixed ? el('mix').textContent : finishes[renderer.marbles.style]) + ' · Choose marbles (G)'
  if (save)
    store.set(game.chapter.iceGlass ? 'iceStyle' : 'levelStyle', mixed ? -1 : renderer.marbles.style)
  el('mix').setAttribute('aria-pressed', String(mixed))
  el('single').setAttribute('aria-pressed', String(!mixed))
}
el('mix').onclick = () => playStyle(true)
el('single').onclick = () => playStyle(false)
let usingMouse = matchMedia('(pointer: fine)').matches
let requestingLock = false
let releasingLock = false
document.addEventListener('pointerdown', (e) => (usingMouse = e.pointerType === 'mouse'), true)
function playing() {
  return (
    !paused &&
    !picker.open &&
    !cheats.open &&
    !panel.open &&
    !loading.open &&
    !renderer.orbit &&
    !renderer.preview &&
    (game?.state === 'arriving' || game?.state === 'playing')
  )
}
async function captureMouse() {
  if (!usingMouse || !playing() || requestingLock || document.pointerLockElement) return
  if (!canvas.requestPointerLock) return
  requestingLock = true
  try {
    await canvas.requestPointerLock()
  } catch {
    // Absolute aiming stays available when the browser denies capture.
  } finally {
    requestingLock = false
  }
}
document.onpointerlockchange = () => {
  const locked = document.pointerLockElement === canvas
  canvas.style.cursor = locked ? 'none' : ''
  if (!locked && playing()) {
    if (releasingLock) captureMouse()
    else dialog()
  }
  releasingLock = false
  if (locked && !playing()) cancelAim()
}
function cancelAim() {
  if (game) game.buffered = false
  pointer = null
  steering.id = null
  view.points.clear()
  fireOnRelease = false
  axis = 0
  if (document.pointerLockElement === canvas) {
    releasingLock = true
    document.exitPointerLock()
  }
}
function toggleView(mode, active) {
  el('stage').classList.toggle(mode, active)
  if (paused) {
    showDialog(!active)
    if (!active) el('resume').focus({ preventScroll: true })
  } else if (!active) captureMouse()
}
function showcase() {
  if (!game || renderer.orbit || game.drain || (paused && overlay.dataset.outcome !== 'paused')) return
  cancelAim()
  renderer.preview = !renderer.preview
  toggleView('preview', renderer.preview)
  el('collection').hidden = !renderer.preview
  if (renderer.preview) {
    renderer.showcase.reset()
    styles.children[renderer.marbles.style].focus({ preventScroll: true })
  }
}
el('jewels').onclick = showcase
el('done').onclick = showcase
el('resetSpin').onclick = () => renderer.showcase.reset()

function inspect() {
  if (!game || game.drain || (paused && overlay.dataset.outcome !== 'paused')) return
  cancelAim()
  renderer.inspect(!renderer.orbit)
  toggleView('inspecting', !!renderer.orbit)
}
el('view').onclick = inspect
el('back').onclick = inspect
function dialog() {
  if (!game || game.state === 'draining') return
  if (renderer.preview) showcase()
  if (renderer.orbit) inspect()
  const lost = game.state === 'lost',
    won = game.state === 'won',
    complete = won && game.level === levels.length - 1,
    templeComplete = won && game.level === glacierStart - 1
  paused = true
  cancelAim()
  el('status').textContent = lost
    ? lives
      ? game.glacier
        ? 'Swept away'
        : 'Gate breached'
      : 'Game over'
    : won
      ? complete
        ? 'Cathedral restored'
        : templeComplete
          ? 'Temple restored'
          : 'Level clear'
      : 'Paused'
  el('location').textContent = 'Level ' + pad(game.level + 1) + ' · ' + game.name
  overlay.dataset.outcome = lost ? 'lost' : won ? 'won' : 'paused'
  el('detail').hidden = !lost && !won
  el('lifeCount').textContent = lives === 1 ? '1 life left' : lives + ' lives left'
  showLives(el('lifeGems'), 3)
  el('gaps').hidden = !game.chapter.gaps
  el('gapCount').textContent = game.mission.gaps
  el('armor').hidden = !game.chapter.armor
  el('armorCount').textContent = game.mission.broken
  el('armorName').textContent = game.glacier ? 'Frost shells' : 'Chains'
  el('mission').textContent = game.chapter.hint
  el('resume').textContent = lost
    ? lives
      ? 'Try again'
      : 'Play again'
    : won
      ? complete
        ? 'Play again'
        : templeComplete
          ? 'Enter Glacier Cathedral'
          : 'Next level'
      : 'Resume'
  el('restart').hidden = won || !lives
  overlay.querySelector('.help').hidden = won || lost
  showDialog(true)
  el('resume').focus({ preventScroll: true })
}
function restart(level = game.glacier ? glacierStart : 0) {
  lives = 3
  start(level)
}
const picker = el('picker')
const initialLevel = location.hash === '#glacier' ? glacierStart : 0
const openPicker = levelPicker(picker, restart)
function chooseLevel() {
  if (!game || game.state === 'draining' || renderer.preview || renderer.orbit) return
  cancelAim()
  openPicker(game.level, game.state === 'ready')
}
picker.onclose = () => {
  if (loading.open) return
  if (!game) return start(initialLevel, false)
  if (!paused) el('level').blur()
  captureMouse()
  last = performance.now()
}
el('level').onclick = el('choose').onclick = chooseLevel
function resume() {
  sound.start()
  if (!lives) return restart()
  if (game.state === 'lost') return start(game.level)
  if (game.state === 'won') {
    if (game.level === levels.length - 1) return restart()
    return start(game.level + 1)
  }
  paused = false
  showDialog(false)
  captureMouse()
}
function control(action) {
  sound.start()
  if (!game || paused || renderer.orbit) return
  game[action]()
}
function mute() {
  sound.enabled = !sound.enabled
  store.set('audio', +sound.enabled)
  audioLabel()
  sound.start()
  sound.play('swap')
}
el('restart').onclick = () => restart()
el('resume').onclick = resume
el('hearts').onclick = dialog
el('sound').onclick = mute
function handedness(left) {
  document.querySelector('.foot').classList.toggle('left-handed', left)
  el('hand').setAttribute('aria-pressed', String(left))
}
handedness(!!store.read('leftHanded', 0))
el('hand').onclick = () => {
  const left = el('hand').getAttribute('aria-pressed') !== 'true'
  handedness(left)
  store.set('leftHanded', +left)
}
for (const action of ['shoot', 'swap']) {
  const button = el(action)
  button.onpointerdown = (e) => {
    if (e.button !== 0 || e.pointerType === 'mouse') return
    if (action === 'shoot') fireOnRelease = false
    control(action)
  }
  button.onclick = (e) => {
    if (!e.detail || usingMouse) control(action)
  }
}
steer.onpointerdown = (e) => {
  if (!game || paused || game.drain || pointer !== null || steering.id != null) return
  steering.start(e)
  steer.setPointerCapture(e.pointerId)
}
steer.onpointermove = (e) => {
  const dx = steering.move(e, canvas.clientWidth)
  if (dx) game.move(game.x + dx * game.width)
}
steer.onpointerup = steer.onpointercancel = steer.onlostpointercapture = (e) => steering.end(e.pointerId)
function aim(e) {
  if (!game || document.pointerLockElement === canvas) return
  const r = canvas.getBoundingClientRect()
  game.move(((e.clientX - r.left) / r.width) * game.width)
}
canvas.onmousemove = (e) => {
  if (document.pointerLockElement === canvas && playing())
    game.move(game.x + (e.movementX * game.width) / canvas.clientWidth)
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onwheel = (e) => {
  if (!renderer.orbit) return
  e.preventDefault()
  renderer.rotate(0, 0, Math.exp(-e.deltaY * 0.0018))
}
canvas.onpointermove = (e) => {
  if (renderer.orbit || renderer.preview) {
    const motion = view.move(e)
    if (!motion) return
    if (renderer.preview) {
      const k = 5 / Math.min(innerWidth, innerHeight)
      renderer.showcase.rotate(motion[0] * k, motion[1] * k)
    } else renderer.rotate(...motion)
    return
  }
  if (!paused && (e.pointerType === 'mouse' || e.pointerId === pointer)) aim(e)
}
canvas.onpointerdown = (e) => {
  if (renderer.orbit || renderer.preview) {
    view.start(e)
    canvas.setPointerCapture(e.pointerId)
    return
  }
  if (paused || !game || game.drain || steering.id != null) return
  if (e.pointerType === 'mouse') captureMouse()
  if (e.button === 2) return control('swap')
  if (e.button !== 0 || pointer !== null) return
  aim(e)
  if (e.pointerType === 'mouse') return control('shoot')
  sound.start()
  pointer = e.pointerId
  fireOnRelease = true
  canvas.setPointerCapture(pointer)
}
canvas.onpointerup = (e) => {
  view.points.delete(e.pointerId)
  if (e.pointerId === pointer) {
    pointer = null
    aim(e)
    if (fireOnRelease) control('shoot')
  }
}
canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
  view.points.delete(e.pointerId)
  if (pointer === e.pointerId) cancelAim()
}
const items = levels.map((level) => level.debut).filter(Boolean)
function closeCheats(type) {
  cheats.close()
  if (type) {
    sound.start()
    game.collect(type)
    refresh()
  }
  last = performance.now()
  captureMouse()
}
for (const [i, type] of items.entries()) {
  const button = document.createElement('button')
  button.style.setProperty('--orb', relicColors[type])
  button.innerHTML = `<kbd>${i + 1}</kbd><i class="${type}"></i>${relicNames[type]}
    <span>${type === 'reverse' || type === 'ice' ? 'Instant' : 'Next shot'}</span>`
  button.onclick = () => closeCheats(type)
  el('items').append(button)
}
el('cancel-cheat').onclick = () => closeCheats()
cheats.oncancel = (e) => {
  e.preventDefault()
  closeCheats()
}
let swapPressed = false
window.onkeydown = (e) => {
  if (!game || e.metaKey || e.ctrlKey || e.altKey || picker.open || loading.open) return
  if (panel.open) {
    if (e.code === 'KeyE' && !e.repeat) panel.close()
    if (e.code === 'KeyH' && !e.repeat) controls.toggleHDR()
    return
  }
  if (game.state === 'draining' && e.code !== 'KeyM') return
  if (cheats.open) {
    if (e.repeat) return
    if (e.code === 'KeyC' || e.key === 'Escape') {
      e.preventDefault()
      closeCheats()
    } else if (/^(Digit|Numpad)[1-9]$/.test(e.code)) {
      const type = items[Number(e.code.slice(-1)) - 1]
      if (type) closeCheats(type)
    }
    return
  }
  if (e.code === 'KeyC' && !e.repeat && playing() && !game.wait) {
    cheats.showModal()
    cancelAim()
    return
  }
  if (e.code === 'KeyL' && !e.repeat) return chooseLevel()
  if (e.code === 'KeyE' && !e.repeat) return openEffects()
  if (e.code === 'KeyH' && !e.repeat && !renderer.preview && !paused) return controls.toggleHDR()
  if (e.code === 'KeyG' || (renderer.preview && e.key === 'Escape')) {
    if (!e.repeat) showcase()
    return
  }
  if (!paused && !e.repeat && e.code === 'Digit0') playStyle(true)
  if (
    !paused &&
    !e.repeat &&
    /^Digit[1-6]$/.test(e.code) &&
    styles.children[Number(e.code.slice(-1)) - 1]?.hidden === false
  ) {
    finish(Number(e.code.slice(-1)) - 1)
    if (!renderer.preview || !renderer.marbles.mixed) playStyle(false)
  }
  if (renderer.preview) {
    const arrows = {
      ArrowLeft: [-0.16, 0],
      ArrowRight: [0.16, 0],
      ArrowUp: [0, -0.16],
      ArrowDown: [0, 0.16],
    }
    if (arrows[e.code]) {
      e.preventDefault()
      renderer.showcase.rotate(...arrows[e.code])
    }
    return
  }
  if (e.code === 'KeyV' || (renderer.orbit && e.key === 'Escape')) {
    if (!e.repeat) inspect()
    return
  }
  if (renderer.orbit) return
  if (e.code === 'KeyM' && !e.repeat) mute()
  if (e.key === 'Escape' || e.code === 'KeyP') {
    if (!e.repeat) {
      if (!paused) dialog()
      else if (['ready', 'arriving', 'playing'].includes(game.state)) resume()
    }
    return
  }
  if (paused || (e.target.tagName === 'BUTTON' && e.code === 'Enter')) return
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') axis = e.code === 'ArrowLeft' ? -1 : 1
  if (e.repeat) return
  if ((e.code === 'KeyX' || e.code === 'KeyS') && !swapPressed) {
    swapPressed = true
    control('swap')
  }
  if ((e.code === 'Enter' || e.code === 'ArrowUp') && pointer === null) {
    e.preventDefault()
    control('shoot')
  }
}
window.onkeyup = (e) => {
  if (e.code === 'KeyX' || e.code === 'KeyS') swapPressed = false
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') axis = 0
}
let resizeTimer
new ResizeObserver(() => {
  if (!game || loading.open || !canvas.clientHeight || !canvas.clientWidth) return
  if (!touch.matches) return layout()
  cancelAim()
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(layout, 100)
}).observe(el('field'))
window.onblur = () => {
  swapPressed = false
  cancelAim()
}
document.onvisibilitychange = () => {
  if (
    document.hidden &&
    !picker.open &&
    !cheats.open &&
    !panel.open &&
    !paused &&
    ['arriving', 'playing'].includes(game?.state)
  )
    dialog()
  last = performance.now()
}
function frame(now) {
  const frameMs = now - last
  const dt = clamp(frameMs / 1000, 0, 0.075)
  last = now
  if (loading.open) return requestAnimationFrame(frame)
  if (repaint) {
    repaint = false
    if (!renderer.preview && (panel.open || paused || picker.open || cheats.open)) renderer.render()
  }
  if (panel.open) {
    sound.update(game, true, document.hidden)
    return requestAnimationFrame(frame)
  }
  if (renderer.orbit || renderer.preview) {
    renderer.draw(game, dt)
  } else if (!paused && !picker.open && !cheats.open) {
    const report = timings?.sample(frameMs)
    if (report) el('timings').dataset.last = report
    if (axis) game.move(game.x + axis * dt * game.width * 0.7)
    const hold = Math.min(impactTime, dt)
    impactTime -= hold
    const elapsed = dt - hold * 0.83
    let remain = elapsed
    while (remain > 0) {
      const step = Math.min(remain, 1 / 120)
      game.tick(step, step * (dt / elapsed))
      remain -= step
    }
    const impacts = renderer.draw(game, dt, elapsed)
    if (profile && (report || renderer.profile.frame % 15 === 1)) {
      const output = el('timings')
      output.textContent = (output.dataset.last || 'p99 · Waiting for blast or cascade') +
        '\n' + renderer.profile.report()
    }
    sound.debris(impacts, game)
    refresh()
    if (game.state === 'won' || game.state === 'lost') {
      if (game.state === 'lost') lives--
      dialog()
    }
  }
  sound.update(
    game,
    picker.open || cheats.open || paused || !!renderer.orbit || renderer.preview,
    document.hidden,
  )
  requestAnimationFrame(frame)
}
audioLabel()
if (initialLevel === 0 && !store.read('played', 0)) start(0)
else openPicker(initialLevel, true)
