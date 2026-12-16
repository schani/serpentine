import valley from './valley.webp'
import temple from './temple.webp'
import quetzal from './quetzal.webp'
import cathedral from './cathedral.webp'
import floe from './floe.webp'
import owl from './owl.webp'

export function theme(element, glacier) {
  element.classList.toggle('glacier', glacier)
  element.style.setProperty('--valley', `url("${glacier ? cathedral : valley}")`)
  element.style.setProperty('--stone', `url("${glacier ? floe : temple}")`)
  element.style.setProperty('--wings', `url("${glacier ? owl : quetzal}")`)
}
