import { effectDefaults, graphics } from './graphics.js'

const groups = [
  [
    'Lighting',
    [
      ['hdr', 'Auto HDR'],
      ['glow', 'Gate and torch glow'],
      ['vignette', 'Vignette'],
    ],
  ],
  [
    'Atmosphere',
    [
      ['mist', 'Mist'],
      ['particles', 'Pollen and dust', 'Snow and ice'],
      ['canopy', 'Canopy shadows', null],
      ['foliage', 'Wind in leaves', null],
    ],
  ],
  [
    'Surfaces',
    [
      ['floorReflections', 'Floor reflections'],
      ['reflections', 'Marble reflections'],
      ['layers', 'Wet stone and patina', 'Rail frost'],
      ['caustics', 'Rail caustics'],
      ['contacts', 'Contact shadows'],
    ],
  ],
]

export function effectsPanel(dialog, store, changed) {
  const controls = new Map()
  const groupsNode = dialog.querySelector('.groups')
  function apply(key, value) {
    graphics[key] = value
    controls.get(key).input.checked = value
    store.set('graphics.' + key, +value)
  }
  function toggle(key) {
    apply(key, !graphics[key])
    changed(key)
  }
  for (const [name, rows] of groups) {
    const field = document.createElement('fieldset')
    const legend = document.createElement('legend')
    legend.textContent = name
    field.append(legend)
    for (const [key, temple, ice = temple] of rows) {
      const label = document.createElement('label')
      const title = document.createElement('span')
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.name = key
      graphics[key] = !!store.read('graphics.' + key, +effectDefaults[key])
      input.checked = graphics[key]
      input.onchange = () => toggle(key)
      label.append(title, input)
      field.append(label)
      controls.set(key, { label, title, input, temple, ice })
    }
    groupsNode.append(field)
  }
  dialog.querySelector('.reset').onclick = () => {
    for (const [key, value] of Object.entries(effectDefaults)) apply(key, value)
    changed('hdr')
  }
  dialog.querySelector('.side').onclick = () => dialog.classList.toggle('left')
  dialog.querySelector('.close').onclick = () => dialog.close()
  dialog.onclick = (event) => {
    if (event.target !== dialog) return
    const { left, right, top, bottom } = dialog.getBoundingClientRect()
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom)
      dialog.close()
  }
  return {
    toggleHDR: () => toggle('hdr'),
    show(glacier) {
      for (const { label, title, temple, ice } of controls.values()) {
        const text = glacier ? ice : temple
        label.hidden = !text
        title.textContent = text
      }
      dialog.showModal()
    },
  }
}
