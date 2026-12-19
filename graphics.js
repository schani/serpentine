export const effectDefaults = {
  hdr: true,
  mist: true,
  particles: true,
  glow: true,
  canopy: true,
  foliage: true,
  floorReflections: true,
  reflections: true,
  layers: true,
  caustics: true,
  contacts: true,
  vignette: true,
}

export const graphics = {
  ...effectDefaults,
  batching: true,
  lod: true,
  precompile: true,
}

export function effect(key) {
  return {
    get value() {
      return graphics[key]
    },
  }
}

// The hand-painted material functions return display colors. Keep radiance
// above white when converting them for linear blending in the render target.
export function painted(fragment) {
  return `
#define main paintSurface
${fragment}
#undef main
void main(){
  paintSurface();
  gl_FragColor=linearToOutputTexel(vec4(pow(max(gl_FragColor.rgb,vec3(0.)),vec3(2.2)),gl_FragColor.a));
}`
}
