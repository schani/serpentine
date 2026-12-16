export const biomes = ['Sun Temple', 'Glacier Cathedral']
export const colorNames = ['Red', 'Blue', 'Green', 'Gold', 'Violet', 'Cyan']
export const palette = ['#ff0917', '#035aff', '#10ed37', '#ffad07', '#ac18ff', '#03edfb']
export const finishes = ['Serpent Glass', 'Riftstone', 'Jaguar Eyes']
export const crystals = ['Snowflake', 'Aurora', 'Quartz', 'Bubbles', 'Falcon', 'Polaris']

// Name, curve, introduction, drive speed, train length, free rail, pair probability, layout, new color or finish.
const adventure = [
  ['Jaguar Gate', 0, 'Fireball', 24, 54, 29, 0.75, null, 'Riftstone'],
  ['River of Jade', 1, 'Chains', 42, 62, 27, 0.65],
  ['Broken Steps', 4, 'Gap shots', 53, 68, 24, 0.62, null, 'Violet'],
  ['Moonwell', 14, 'Reverse', 50, 69, 23.5, 0.61, null, 'Jaguar Eyes'],
  ['Twin Peaks', 2, 'Split tracks', 42, 70, 23, 0.6, 'fork'],
  ['Still Waters', 13, 'Time freeze', 56, 72, 22, 0.59],
  ['Serpent Bend', 3, 'Rear pairs', 60, 74, 21, 0.57, 'pairs', 'Serpent Glass'],
  ['Obsidian Falls', 4, 'Sun forges', 67, 82, 20, 0.55, 'forges'],
  ['Solar Eclipse', 5, 'Quicksilver', 38, 88, 19.5, 0.54, 'final', 'Cyan'],
  ['The Moulin', 6, 'Whirlpool', 96, 92, 19, 0.46, null, 'Snowflake'],
  ['Blue Hollow', 8, 'Lodestone', 89, 94, 18.5, 0.44],
  ['Serac Steps', 7, 'Frost shells', 80, 96, 18, 0.41],
  ['Fracture Sound', 8, 'Lightning', 84, 98, 17.5, 0.4, 'fork', 'Aurora'],
  ['Crystal Vault', 11, 'Quartz', 102, 100, 17, 0.39],
  ['Choir Loft', 9, 'Bubbles', 95, 102, 16.5, 0.38, 'pairs'],
  ['Icefall', 10, 'Ice spires', 86, 104, 16, 0.36, 'forges'],
  ['White Wings', 12, 'Meteor', 102, 106, 15, 0.35, null, 'Falcon'],
  ['Polar Night', 11, 'Polaris', 88, 108, 14, 0.34, 'final'],
]

const lessons = {
  Riftstone: 'Match three marbles of one color before they reach the gate.',
  Fireball: 'Catch a fireball to blast every marble near your next hit.',
  Chains: 'Match a chained marble once to free it, then again to clear it.',
  Violet: 'Violet is the fifth color. Swap to reach a matching pair.',
  'Jaguar Eyes': 'Jaguar Eyes match Riftstone of the same color.',
  'Gap shots': 'After rollout, fire twice down the same line. Wait for the first pair to break. A gap shot pushes the train back.',
  Reverse: 'Catch the jade vortex to pull the train back into the source.',
  Quicksilver: 'Quicksilver takes the color of the marble it hits.',
  Lodestone: 'Pull up to two nearby marbles of the same color. With one, Lodestone completes the trio.',
  Lightning: 'Lightning shatters up to seven marbles of one color across tracks.',
  Meteor: 'A meteor smashes through every marble and obstacle in its path.',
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
  return rows.map(([name, route, intro, speed, count, room, pairChance, layout, appearance]) => {
    seen.add(intro)
    if (appearance) seen.add(appearance)
    const glacier = seen.has('Whirlpool')
    const iceGlass = seen.has('Snowflake')
    const styles = (iceGlass ? crystals : finishes).filter((style) => seen.has(style))
    const debut = Object.keys(relicNames).find((type) => relicNames[type] === intro)
    const drops = Object.keys(relicNames).filter((type) =>
      debut && layout !== 'final' ? relicNames[type] === intro : seen.has(relicNames[type]),
    )
    let hint = [appearance, intro]
      .filter(Boolean)
      .map((key) => lessons[key])
      .join(' ')
    if (layout === 'pairs' && glacier) hint += ' Match the rear pairs to win.'
    if (layout === 'final')
      hint += glacier
        ? ' Break the spires, match the rear pairs and clear the track.'
        : ' Break the forges, match the rear pairs and clear the track.'
    return {
      name,
      route,
      intro,
      appearance,
      debut,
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
      featuredColor: (iceGlass ? crystals : colorNames).indexOf(appearance ?? intro),
      colors: 4 + Number(seen.has('Violet')) + Number(seen.has('Cyan')),
      gaps: seen.has('Gap shots'),
      openingChoice: ['Moonwell', 'Still Waters'].includes(name),
      armor: glacier ? seen.has('Frost shells') : seen.has('Chains'),
    }
  })
}

export const relicNames = {
  ice: 'Time freeze',
  flame: 'Fireball',
  reverse: 'Reverse',
  quicksilver: 'Quicksilver',
  lodestone: 'Lodestone',
  lightning: 'Lightning',
  meteor: 'Meteor',
}
export const relicColors = {
  ice: '#44eaff',
  flame: '#ff5408',
  reverse: '#28efbd',
  quicksilver: '#e2f4ff',
  lodestone: '#18ffca',
  lightning: '#629cff',
  meteor: '#ff4815',
}
export const levels = campaign(adventure)
export const glacierStart = levels.findIndex((chapter) => chapter.glacier)
