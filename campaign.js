export const biomes = ['Sun Temple', 'Glacier Cathedral']
export const colorNames = ['Red', 'Blue', 'Green', 'Gold', 'Violet', 'Cyan']
export const palette = ['#ff0917', '#035aff', '#10ed37', '#ffad07', '#ac18ff', '#03edfb']
export const finishes = ['Serpent Glass', 'Riftstone', 'Jaguar Eyes']
export const crystals = ['Snowflake', 'Aurora', 'Quartz', 'Bubbles', 'Falcon', 'Polaris']

// Name, curve, introduction, drive speed, train length, free rail, pair probability, special layout.
const adventure = [
  ['Jaguar Gate', 0, 'Riftstone', 24, 54, 29, 0.75],
  ['Ember Arch', 12, 'Fireball', 40, 58, 28, 0.7],
  ['River of Jade', 1, 'Chains', 42, 62, 27, 0.65],
  ['Amethyst Run', 2, 'Violet', 44, 64, 26, 0.64],
  ['Night Hunt', 3, 'Jaguar Eyes', 48, 66, 25, 0.63],
  ['Broken Steps', 4, 'Gap shots', 53, 68, 24, 0.62],
  ['Twin Peaks', 2, 'Split tracks', 42, 70, 23, 0.6, 'fork'],
  ['Still Waters', 13, 'Time freeze', 56, 72, 22, 0.59],
  ['Serpent Bend', 3, 'Rear pairs', 60, 74, 21, 0.57, 'pairs'],
  ['Feathered Sky', 5, 'Serpent Glass', 64, 78, 20.5, 0.56],
  ['Obsidian Falls', 4, 'Sun forges', 67, 82, 20, 0.55, 'forges'],
  ['Solar Eclipse', 5, 'Cyan', 40, 90, 19.5, 0.54, 'final'],
  ['The Moulin', 6, 'Whirlpool', 96, 92, 19, 0.46],
  ['Blue Hollow', 8, 'Snowflake', 89, 94, 18.5, 0.44],
  ['Serac Steps', 7, 'Frost shells', 80, 96, 18, 0.41],
  ['Fracture Sound', 8, 'Aurora', 77, 98, 17.5, 0.4, 'fork'],
  ['Crystal Vault', 11, 'Quartz', 102, 100, 17, 0.39],
  ['Choir Loft', 9, 'Bubbles', 95, 102, 16.5, 0.38, 'pairs'],
  ['Icefall', 10, 'Ice spires', 86, 104, 16, 0.36, 'forges'],
  ['White Wings', 12, 'Falcon', 102, 106, 15, 0.35],
  ['Polar Night', 11, 'Polaris', 88, 108, 14, 0.34, 'final'],
]

const lessons = {
  Riftstone: 'Match three marbles of one color before they reach the gate.',
  Fireball: 'Catch a fireball to blast every marble near your next hit.',
  Chains: 'Match a chained marble once to free it, then again to clear it.',
  Violet: 'Violet is the fifth color. Swap to reach a matching pair.',
  'Jaguar Eyes': 'Jaguar Eyes match Riftstone of the same color.',
  'Gap shots': 'Clear through a gap to push the train back.',
  'Split tracks': 'Line up matching colors where the tracks rejoin.',
  'Time freeze': 'Catch an ice orb to stop the train for five seconds.',
  'Rear pairs': 'Match all four pairs on the back rail to win.',
  'Serpent Glass': 'Match the glass serpents by color.',
  'Sun forges': 'Hit each forge once to stop new waves, then clear the track.',
  Cyan: 'Cyan and blue match separately.',
  Whirlpool: 'Clear the spiral before the train reaches the whirlpool.',
  Snowflake: 'Snowflakes come in all six colors. Match by color.',
  'Frost shells': 'Match a frozen marble or clear its neighbor to crack the ice.',
  Aurora: 'Look for the aurora inside blue marbles.',
  Quartz: 'Green marbles now hold quartz crystals.',
  Bubbles: 'Look for bubbles inside gold marbles.',
  'Ice spires': 'Hit each spire once to stop new waves, then clear the track.',
  Falcon: 'Look for the falcon inside violet marbles.',
  Polaris: 'Cyan marbles now hold the North Star.',
}

function campaign(rows) {
  const seen = new Set()
  return rows.map(([name, route, intro, speed, count, room, pairChance, layout]) => {
    seen.add(intro)
    const glacier = seen.has('Whirlpool')
    const iceGlass = seen.has('Snowflake')
    const styles = (iceGlass ? crystals : finishes).filter((style) => seen.has(style))
    const drops = []
    if (seen.has('Time freeze')) drops.push('ice')
    if (seen.has('Fireball') && intro !== 'Time freeze') drops.push('flame')
    let hint = lessons[intro]
    if (layout === 'pairs' && glacier) hint += ' Match the rear pairs to win.'
    if (layout === 'final')
      hint += glacier
        ? ' Break the spires, match the rear pairs and clear the track.'
        : ' Break the forges, match the rear pairs and clear the track.'
    return {
      name,
      route,
      intro,
      speed,
      count,
      room,
      pairChance,
      layout,
      glacier,
      iceGlass,
      styles,
      drops,
      hint,
      featuredColor: (iceGlass ? crystals : colorNames).indexOf(intro),
      colors: 4 + Number(seen.has('Violet')) + Number(seen.has('Cyan')),
      gaps: seen.has('Gap shots'),
      armor: glacier ? seen.has('Frost shells') : seen.has('Chains'),
    }
  })
}

export const levels = campaign(adventure)
export const glacierStart = levels.findIndex((chapter) => chapter.glacier)
