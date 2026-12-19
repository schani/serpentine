import * as T from 'three'
import { palette } from './campaign.js'
import { iceRail } from './ice.js'
import { effect, painted } from './graphics.js'

const vertex = `
#include <common>
#include <shadowmap_pars_vertex>
#ifdef GLACIER
attribute vec2 across;
varying vec2 axis;
#endif
varying vec3 n, localN,eye;
varying vec2 v;
void main(){
  v=uv;
  #ifdef GLACIER
  axis=across;
  #endif
  n=normalize(normalMatrix*normal);
  localN=normal;
  vec3 transformedNormal=n;
  vec4 worldPosition=modelMatrix*vec4(position,1.);
  #include <shadowmap_vertex>
  eye=-(modelViewMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
}`
// Three supplies the same view-space point lights and falloff to the custom
// glass and metal shaders as it does to the stone and foliage materials.
export const directLight = `
#include <common>
#include <lights_pars_begin>
vec3 lit(vec3 base,vec3 N,vec3 eye,float roughness,float metalness){
  vec3 V=normalize(eye);
  float nv=max(dot(N,V),.001);
  vec3 albedo=pow(max(base,vec3(0.)),vec3(2.2));
  vec3 F0=mix(vec3(.04),min(albedo,vec3(1.)),metalness);
  float a2=pow(roughness,4.);
  vec3 radiance=vec3(0.);
  for(int i=0;i<NUM_POINT_LIGHTS;i++){
    IncidentLight source;
    getPointLightInfo(pointLights[i],-eye,source);
    vec3 L=source.direction;
    float nl=max(0.,dot(N,L));
    if(nl<=0.||!source.visible)continue;
    vec3 H=normalize(L+V);
    float nh=max(0.,dot(N,H));
    // GGX distribution, correlated Smith visibility, Schlick Fresnel.
    float D=a2/(PI*pow2(nh*nh*(a2-1.)+1.));
    float vis=.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
    vec3 F=F0+(1.-F0)*pow(1.-clamp(dot(H,V),0.,1.),5.);
    vec3 diffuse=(1.-F)*(1.-metalness)*albedo/PI;
    radiance+=source.color*nl*(diffuse+D*vis*F);
  }
  return pow(albedo+radiance,vec3(1./2.2));
}
`
export function alloy(hex, stone) {
  const mat = new T.MeshStandardMaterial({
    color: hex,
    metalness: 0.62,
    roughness: 0.32,
    envMapIntensity: 1.34,
    bumpMap: stone,
    bumpScale: 0.36,
  })
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    float wear=texture2D(bumpMap,vBumpMapUv).g;
    diffuseColor.rgb*=.6+min(.64,wear*4.);
   `,
    )
  }
  return mat
}

export function track(rail, size, stone, ice, mouth = 0) {
  const positions = [],
    across = [],
    uv = [],
    indices = []
  const steps = Math.ceil(rail.length / 3)
  const half = [
    [0, 0.15],
    [0.275, 0.16],
    [0.414, 0.224],
    [0.477, 0.318],
    [0.49, 0.422],
    [0.492, 0.48],
    [0.5, 0.526],
    [0.522, 0.56],
    [0.548, 0.571],
    [0.578, 0.565],
    [0.605, 0.538],
    [0.616, 0.499],
    [0.618, 0.464],
    [0.631, 0.445],
    [0.643, 0.445],
    [0.662, 0.136],
    [0.688, 0.13],
    [0.714, 0.085],
    [0.72, -0.06],
  ]
  if (ice)
    half.splice(
      2,
      17,
      [0.415, 0.174],
      [0.472, 0.211],
      [0.505, 0.292],
      [0.513, 0.376],
      [0.544, 0.457],
      [0.57, 0.469],
      [0.603, 0.477],
      [0.694, 0.482],
      [0.785, 0.478],
      [0.85, 0.468],
      [0.883, 0.451],
      [0.919, 0.415],
      [0.933, 0.366],
      [0.944, 0.233],
      [0.909, -0.12],
      [0.874, -0.77],
      [0.944, -2.08],
    )
  const profile = half
    .slice(1)
    .reverse()
    .map(([k, h]) => [-k, h])
    .concat(half)
  const stride = profile.length
  const pixels = new Uint8Array((steps + 1) * 4)
  const stain = new T.DataTexture(pixels, steps + 1, 1)
  stain.magFilter = stain.minFilter = T.LinearFilter
  for (let i = 0; i <= steps; i++) {
    const d = (rail.length * i) / steps
    const { x, y, angle } = rail.at(d)
    const left = rail.length - d
    const rise = mouth
      ? Math.min(
          T.MathUtils.smoothstep(d / size, 0.24, 0.88),
          T.MathUtils.smoothstep((left - mouth) / size, -0.48, 0.25),
        )
      : T.MathUtils.smoothstep(Math.min(d, left) / size, 0.56, 1.3)
    profile.forEach(([k, z], j) => {
      const roughness = ice ? T.MathUtils.smoothstep(Math.abs(k), 0.72, 0.89) : 0
      const edge = roughness
        ? roughness *
          (0.017 * Math.sin(0.21 * d + k * 42) + 0.016 * Math.sin(0.072 * d) + 0.009 * Math.sin(0.65 * d))
        : 0
      const width = (k + edge * (0.56 + Math.abs(z))) * size
      if (ice) across.push(-Math.sin(angle), -Math.cos(angle))
      positions.push(
        x - Math.sin(angle) * width,
        850 - y - Math.cos(angle) * width,
        (z + edge * 0.54) * size - (1 - rise) * size * (mouth ? 0.84 : 0.54),
      )
      uv.push(k, d / size)
      const a = i * stride + j
      if (i < steps && left >= mouth * 0.83 && j + 1 < stride)
        indices.push(a, a + 1, a + stride, a + stride, a + 1, a + stride + 1)
    })
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (ice) g.setAttribute('across', new T.Float32BufferAttribute(across, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mat = new T.ShaderMaterial({
    lights: true,
    side: T.DoubleSide,
    vertexShader: vertex,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      stone: { value: stone },
      ...ice,
      diameter: { value: size },
      stain: { value: stain },
      contacts: effect('contacts'),
      caustics: effect('caustics'),
      layers: effect('layers'),
      lengthInBalls: { value: rail.length / size },
    },
    fragmentShader: painted(`
    ${directLight}
    #include <packing>
    #include <shadowmap_pars_fragment>
    #include <shadowmask_pars_fragment>
    varying vec2 v;
    varying vec3 n,eye;
    uniform sampler2D stone,stain;
    uniform float lengthInBalls;
    uniform bool contacts,caustics,layers;
    vec3 railLight(vec3 surface,vec4 light,float x){
      // Alpha stores signed distance along the rail to the closest marble.
      float along=(light.a-.5)*1.26;
      float density=max(light.r,max(light.g,light.b));
      if(contacts){
        float foot=1.-smoothstep(.075,.56,length(vec2(x,along)));
        surface*=1.-.82*foot*smoothstep(.0,.1,density);
        surface*=.99-.29*exp(-abs(x-.414)*20.);
      }
      if(caustics){
        float bend=sin(v.y*5.+v.x*7.);
        float u=along+.093*bend;
        float edge=x-.50-.061*cos(9.*along+v.y*2.7);
        float arc=abs(edge+1.26*u*u);
        float focus=exp(-arc*29.)+.47*exp(-abs(edge-.17+u*u)*20.);
        vec3 dye=pow(light.rgb,vec3(.54));
        surface+=(dye+.22*light.rgb)*focus*(.66+.37*bend);
      }
      return surface;
    }
    #ifdef GLACIER
    ${iceRail}
    #else
    void main(){
      float x=abs(v.x);
      vec3 N=normalize(n);
      vec3 r=reflect(-normalize(eye),N);
      vec3 light=normalize(vec3(-.66,.73,.29));
      float spec=pow(max(0.,dot(r,light)),12.);
      float grain=texture2D(stone,vec2(.54+.16*v.x,.35+.17*sin(v.y*.41))).g;
      float diffuse=.55+.34*dot(light,N)+.15*sin(r.y*10.)+min(.24,grain);
      float joint=smoothstep(.0,.048,abs(fract(v.y*.91)-.5));
      vec3 gold=vec3(.96,.68,.325);
      vec3 bed=vec3(.078,.073,.061)*(.89+grain)*(.86+.3*cos(x*11.));
      bed+=vec3(.44,.302,.18)*exp(-abs(x-.46)*34.)*(.4+spec*2.+.42*sin(r.y*13.));
      bed+=vec3(.29,.25,.24)*pow(max(0.,r.y),6.)+vec3(.094,.092,.095)*smoothstep(.05,.22,grain);
      float patina=texture2D(stone,vec2(.49+x*.45,.43+.25*sin(v.y*1.37))).g;
      float glint=pow(max(.0,dot(r,normalize(vec3(.35,.77,.37)))),12.);
      bed+=vec3(.29,.245,.19)*glint*(.4+patina*3.);
      vec3 rim=gold*diffuse+vec3(1.,.93,.78)*(1.63*spec+pow(max(0.,sin(r.z*16.)),10.)*.22);
      rim*=.47+.53*joint;
      if(x>.64 && x<.664){
        vec2 block=vec2(fract(v.y*1.82+.5),clamp((x-.643)/.019,0.,1.));
        vec2 q=floor(block*7.)-3.;
        float edge=max(abs(q.x),abs(q.y));
        float glyph=step(.5,mod(edge,2.));
        if(q.y==0. && q.x>0.)glyph=1.-glyph;
        vec3 jade=vec3(.032,.52,.445);
        float tile=step(.5,fract(v.y*.91+.25));
        vec3 base=mix(jade,gold,tile);
        float grout=smoothstep(.0,.066,min(block.x,1.-block.x));
        rim=base*mix(.63+.3*glyph,.19+.81*glyph,tile)*grout*(.62+grain*2.+spec);
      }
      rim*=.81+min(.32,patina*1.65);
      rim+=vec3(.91,.81,.51)*glint*.67;
      vec3 col=mix(bed,rim,smoothstep(.481,.51,x));
      col*=mix(.63,1.,getShadowMask());
      if(layers){
        float cut=v.y*.92+v.x*.021;
        float scratch=abs(fract(v.x*61.+.18*sin(cut*4.))-.5);
        float wear=smoothstep(.001,.13,patina+.022*sin(cut*13.));
        float groove=1.-smoothstep(.0,.052,abs(x-.532));
        float etch=(1.-smoothstep(.03,.1,scratch))*(1.-smoothstep(.1,.64,fwidth(v.x)*61.));
        col=mix(col,col*vec3(.41,.74,.74)+vec3(.015,.078,.049),
          smoothstep(.57,.64,x)*(.79-.64*wear));
        col+=vec3(.52,.34,.14)*(groove*(.48+.51*spec)+etch*wear*.46);
        col*=.88+.2*wear;
      }
      vec4 stainAt=texture2D(stain,vec2(v.y/lengthInBalls,.5));
      col+=stainAt.rgb*(.42*exp(-abs(x-.479)*12.)+.26*exp(-x*5.));
      col=railLight(col,stainAt,x);
      gl_FragColor=vec4(lit(col,N,eye,.32,x>.49?.69:.22),1.);
    }
    #endif`),
    defines: ice ? { GLACIER: 1 } : {},
  })
  const mesh = new T.Mesh(g, mat)
  mesh.castShadow = mesh.receiveShadow = true
  mat.addEventListener('dispose', () => stain.dispose())
  const colors = palette.map((c) => new T.Color(c))
  function reflect(balls) {
    pixels.fill(0)
    const scale = steps / rail.length
    for (const b of balls) {
      if (b.pull?.jump && b.flight?.height > 0.5) continue
      const d = (b.d + (b.pull?.offset ?? 0) * size) * scale,
        r = size * scale * 0.63,
        c = colors[b.color]
      for (let i = Math.max(0, Math.ceil(d - r)); i <= d + r && i <= steps; i++) {
        const strength = 255 * (1 - ((i - d) / r) ** 2) ** 2
        const index = i * 4
        if (strength < Math.max(pixels[index], pixels[index + 1], pixels[index + 2])) continue
        pixels[index + 3] = Math.round(127.5 * (1 + (i - d) / r))
        pixels[i * 4] = strength * c.r
        pixels[i * 4 + 1] = strength * c.g
        pixels[i * 4 + 2] = strength * c.b
      }
    }
    stain.needsUpdate = true
  }
  return { mesh, reflect, stride }
}

export function vortex(end, time) {
  return new T.ShaderMaterial({
    uniforms: {
      clock: time,
      base: { value: end ? new T.Vector3(1, 0.295, 0.013) : new T.Vector3(0.025, 0.85, 0.83) },
    },
    vertexShader: vertex,
    side: T.DoubleSide,
    fragmentShader: painted(`
    varying vec2 v;
    uniform float clock;
    uniform vec3 base;
    void main(){
      vec2 p=v*2.-1.;
      float d=length(p);
      float a=atan(p.y,p.x)+clock*1.34+5.2*d;
      float t=sin(a*5.+sin(a*3.-clock*1.4+d*9.)*.94);
      float s=sin(39.*d+sin(a*4.)+clock*3.);
      float f=(.81+.21*t+.14*s)*smoothstep(.05,.62,d);
      f+=.32*pow(d,7.)+pow(max(.0,t),12.)*d*.7;
      f+=.29*pow(max(0.,cos(a*13.+d*15.+s*.65)),9.)+.64*pow(d,16.);
      gl_FragColor=vec4(base*f+vec3(.99,.89,.59)*max(0.,f-1.0),1.);
    }`),
  })
}
