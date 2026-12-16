import { makePath } from './game.js'
import { boardPieces } from './mechanics.js'
import { biomes, glacierStart, levels, palette } from './campaign.js'
import { theme } from './theme.js'

function preview(chapter, level) {
  const { glacier: icy, colors } = chapter
  const map = document.createElement('canvas')
  map.width = 720
  map.height = 400
  map.setAttribute('aria-hidden', 'true')
  const ctx = map.getContext('2d')
  ctx.scale(map.width / 1440, map.height / 800)
  const rail = makePath(chapter, 1440)
  const pieces = chapter.layout ? boardPieces(chapter, 1440) : null
  const line = new Path2D()
  for (const path of [rail, rail.fork?.lower, pieces?.rack]) {
    if (!path) continue
    const start = path.at(0)
    line.moveTo(start.x, start.y)
    for (let d = 6; d <= path.length; d += 6) {
      const p = path.at(d)
      line.lineTo(p.x, p.y)
    }
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const edge = ctx.createLinearGradient(0, 0, 1200, 800)
  const sheen = icy ? ['#528bc6', '#ddffff', '#5999d7'] : ['#b06422', '#fff2ad', '#c28731']
  for (let i = 0; i < 7; i++) edge.addColorStop(i / 6, sheen[i % 3])
  for (const [width, color] of [
    [81, '#010905'],
    [70, edge],
    [52, icy ? '#185180' : '#573014'],
    [42, icy ? '#132d4c' : '#080f10'],
  ]) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke(line)
  }
  function orb(d, r, color, gate = false) {
    const { x, y } = typeof d === 'number' ? rail.at(d) : d
    if (gate) {
      ctx.save()
      ctx.translate(x, y)
      ctx.fillStyle = edge
      ctx.shadowColor = color
      ctx.shadowBlur = 21
      ctx.beginPath()
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12,
          length = i % 2 ? 60 : 82
        ctx.lineTo(Math.cos(a) * length, Math.sin(a) * length)
      }
      ctx.fill()
      ctx.restore()
    }
    const glass = ctx.createRadialGradient(x - r * 0.33, y - r * 0.4, 0, x, y, r)
    glass.addColorStop(0, 'white')
    glass.addColorStop(0.26, color)
    glass.addColorStop(0.74, '#050d1b')
    glass.addColorStop(1, color)
    ctx.fillStyle = glass
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  for (let i = 0; i < 16; i++) orb(105 + i * 62, 32, palette[(level + Math.floor(i / 2)) % colors])
  orb(0, 49, '#18fff2', true)
  orb(rail.length, 49, icy ? '#248dff' : '#ff6a11', true)
  if (pieces) {
    for (const p of pieces.generators) orb(p, 53, icy ? '#24dfff' : '#ff4e08', true)
    if (pieces.rack) {
      const n = pieces.generators.length ? 3 : 4
      for (let i = 0; i < n; i++)
        for (const sign of [-1, 1]) {
          const p = pieces.rack.at(pieces.rack.length / 2 + (i - (n - 1) / 2) * 150 + sign * 30)
          orb(p, 27, palette[(i * 3 + 1) % 5])
        }
    }
  }
  return map
}

export function levelPicker(dialog, select) {
  const grid = dialog.querySelector('.tracks')
  dialog.addEventListener('close', () => grid.replaceChildren())
  let level, ready, biome
  const tabs = biomes.map((name, i) => {
    const b = document.createElement('button')
    const symbol = i
      ? '<path d="M12 1v22M2 6l20 12M2 18 22 6M8 3l4 4 4-4m0 18-4-4-4 4M2 11l5-2-1-5m12 16-1-5 5-2M2 13l5 2-1 5M18 4l-1 5 5 2"/>'
      : '<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>'
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${symbol}</svg>${name}`
    b.onclick = () => show(i)
    dialog.querySelector('.biomes').append(b)
    return b
  })
  function show(indexOfBiome) {
    biome = indexOfBiome
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === biome)))
    theme(dialog, biome === 1)
    grid.replaceChildren()
    for (const [index, chapter] of levels.entries()) {
      if (Number(chapter.glacier) !== biome) continue
      const { name, intro, colors, count } = chapter
      const button = document.createElement('button')
      const number = String(index + 1).padStart(2, '0')
      if (grid.childElementCount < 9)
        button.setAttribute('aria-keyshortcuts', String(grid.childElementCount + 1))
      button.innerHTML = `<div><span>${number}</span><b>${name}</b><small>${intro}</small></div>`
      button.title = [chapter.appearance, `${count} marbles`, `${colors} colors`].filter(Boolean).join(' · ')
      button.setAttribute('aria-current', String(!ready && index === level))
      button.prepend(preview(chapter, index))
      button.onclick = () => {
        dialog.close()
        select(index)
      }
      grid.append(button)
    }
  }
  dialog.querySelector('.round').onclick = () => dialog.close()
  dialog.onkeydown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'KeyL') {
      if (!e.repeat) dialog.close()
    } else if (/^[1-9]$/.test(e.key)) {
      if (!e.repeat) grid.children[Number(e.key) - 1]?.click()
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && tabs.includes(document.activeElement)) {
      const b = tabs[(biome + 1) % tabs.length]
      b.click()
      b.focus()
    } else if (e.key.startsWith('Arrow')) {
      const stages = grid.childElementCount
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key]
      const i = Array.from(grid.children).indexOf(document.activeElement)
      grid.children[(Math.max(0, i) + step + stages) % stages].focus()
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (index, start) => {
    level = index
    ready = start
    dialog.querySelector('p').hidden = ready
    show(Number(index >= glacierStart))
    dialog.showModal()
    grid.children[index >= glacierStart ? index - glacierStart : index].focus()
  }
}
