import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'


const V = T.Vector3
const up = new V(0, 1, 0)
const tau = 2 * Math.PI
function polar(a, r, z = 0) {
  return new V(Math.cos(a) * r, Math.sin(a) * r, z)
}

// Every inclusion has a separate material code and local coordinates, retained
// when the sphere and its contents split along the same fracture planes.
function combine(parts) {
  const geometry = mergeGeometries(parts)
  geometry.computeBoundingSphere()
  return geometry
}
function detail(g, code) {
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
  const uv = g.attributes.uv
  const data = []
  for (let i = 0; i < uv.count; i++) data.push(code, uv.getX(i), uv.getY(i))
  g.deleteAttribute('uv')
  g.setAttribute('detail', new T.Float32BufferAttribute(data, 3))
  return g
}
function lance(a, b, w, depth = w, code = 0) {
  const axis = b.clone().sub(a)
  const center = a.clone().lerp(b, 0.5)
  const g = new T.OctahedronGeometry(1).scale(w, 0.5 * axis.length(), depth)
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, axis.normalize()))
  return detail(g.translate(...center), code)
}
function bead(p, r, code = 0) {
  return detail(new T.SphereGeometry(r, 12, 8).translate(...p), code)
}

function snowflake() {
  const parts = [detail(new T.IcosahedronGeometry(0.144, 0), 3)]
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * tau) / 6
    const z = 0.158 * Math.cos(3 * a + 1.57)
    parts.push(lance(new V(), polar(a, 0.742, z), 0.057, 0.041))
    parts.push(lance(polar(a, 0.12), polar(a + tau / 6, 0.12), 0.028))
    for (const side of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const r = 0.175 + j * 0.107
        const base = polar(a, r, z * r * 1.35)
        const tip = base.clone().add(polar(a + side * 1.02, 0.244 - j * 0.036, 0.059 * side))
        parts.push(lance(base, tip, 0.033 - j * 0.0035))
        for (let k = 1; k <= 4 - j; k++) {
          const point = base.clone().lerp(tip, k / 5)
          parts.push(lance(point, point.clone().add(polar(a, 0.069 - 0.006 * j, 0.015 * side)), 0.011))
        }
      }
      parts.push(lance(polar(a, 0.236, z * 0.35), polar(a + (side * tau) / 12, 0.296, -z * 0.38), 0.022))
    }
  }
  return combine(parts)
}
function aurora() {
  const parts = []
  for (let j = 0; j < 2; j++) {
    const g = new T.PlaneGeometry(1, 1, 132, 8)
    const { position, uv } = g.attributes
    for (let i = 0; i < position.count; i++) {
      const t = uv.getX(i),
        h = uv.getY(i)
      const a = t * 8.2 + 2.7 + j * Math.PI
      const width = Math.sin(t * Math.PI) ** 0.55
      const radius = (0.46 + 0.061 * Math.cos(a * 3)) * width
      const p = polar(a, radius)
      position.setXYZ(i, p.x, 1.37 * (t - 0.5) + (h - 0.42) * 0.24 * width + 0.042 * Math.sin(a * 2), p.y)
    }
    g.computeVertexNormals()
    parts.push(detail(g, 1 + j))
  }
  for (let i = 0; i < 88; i++)
    parts.push(
      detail(
        new T.OctahedronGeometry(0.005 + 0.009 * Math.cos(i) ** 6).translate(
          ...polar(i * 2.4, 0.51 * Math.sin(i * 0.89), Math.sin(i * 5.417) * 0.47),
        ),
        0,
      ),
    )
  return combine(parts)
}

function quartz() {
  const parts = []
  for (let i = 0; i < 19; i++) {
    const a = i * 2.39996,
      r = 0.535 * Math.sqrt(i / 18)
    const h = 0.71 - r * 1.64 + 0.12 * Math.sin(i * 4.6)
    const tip = new V(Math.cos(a) * r, h, Math.sin(a) * r)
    const root = new V(-0.19, -0.62, 0.04).lerp(tip, 0.07)
    const v = tip.clone().sub(root)
    const w = i ? 0.045 + 0.06 * Math.cos(i * 3.34) ** 2 : 0.124
    const g = new T.CylinderGeometry(w, w * 0.6, v.length(), 6, 3)
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / v.length() + 0.5
      if (t > 0.99) p.setXYZ(k, 0, p.getY(k), 0)
      else if (t > 0.6) p.setY(k, v.length() * 0.5 - w * 1.6)
    }
    const q = new T.Quaternion().setFromUnitVectors(up, v.normalize())
    const spike = g
      .toNonIndexed()
      .applyQuaternion(q)
      .translate(...root.lerp(tip, 0.5))
    spike.computeVertexNormals()
    parts.push(detail(spike, 3))
  }
  return combine(parts)
}
function bubbles() {
  const parts = []
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 12; i++) {
      const t = i / 11,
        a = j * 1.57 + t * 5.2
      const p = polar(a, (0.19 + 0.061 * j) * Math.sin(Math.PI * t) ** 0.6)
      const size = 0.022 + (0.112 - 0.021 * j) * (0.5 + 0.5 * Math.sin(i * 2.5 + j)) ** 2
      parts.push(bead(new V(p.x, t * 1.22 - 0.61, p.y), size, 4))
    }
    for (let k = 0; k < 6; k++) {
      const p = polar(k * 2.4 + j, 0.32 + 0.25 * Math.cos(k + j) ** 2)
      parts.push(lance(new V(0, -0.69, 0), new V(p.x, -0.23 + 0.21 * Math.sin(k * 3.56 + j), p.y), 0.017))
    }
  }
  return combine(parts)
}

function falcon() {
  const parts = []
  const plumage = (a, b, w, d) => {
    const v = b.clone().sub(a)
    const g = new T.SphereGeometry(1, 10, 8).scale(w, v.length() / 2, d)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const t = g.attributes.uv.getY(i)
      pos.setX(i, pos.getX(i) * (1.26 - 0.63 * t))
    }
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, v.normalize()))
    parts.push(detail(g.translate(...a.clone().lerp(b, 0.5)), 5))
  }
  const neck = new V(0.318, 0.146, 0.081)
  plumage(new V(0.246, 0.106, 0.07), new V(-0.32, -0.144, -0.06), 0.112, 0.113)
  plumage(new V(0.032, 0.019, 0.016), neck, 0.091, 0.082)
  parts.push(
    bead(neck, 0.074, 5),
    lance(new V(0.336, 0.156, 0.085), new V(0.468, 0.125, 0.085), 0.033, 0.035, 3),
    lance(new V(0.423, 0.157, 0.085), new V(0.457, 0.086, 0.085), 0.021, 0.019, 3),
  )
  for (const side of [-1, 1]) {
    parts.push(bead(new V(0.344, 0.162, 0.081 + 0.065 * side), 0.012, 6))
    plumage(
      new V(0.286, 0.184, 0.084 + 0.042 * side),
      new V(0.39, 0.168, 0.084 + 0.061 * side),
      0.013,
      0.012,
    )
  }
  for (let i = -3; i <= 3; i++)
    plumage(
      new V(-0.165, -0.071, -0.027),
      new V(-0.592 - i * 0.019, -0.264 + i * 0.047, -0.115 + i * 0.022),
      0.037,
      0.016,
    )
  for (const side of [-1, 1]) {
    const shoulder = new V(0.1, 0.04, 0)
    const joint = new V(0.105 - 0.22 * side, 0.306 * side + 0.06, -0.197 * side)
    plumage(shoulder, joint, 0.079, 0.063)
    for (let i = 0; i < 15; i++) {
      const t = i / 14
      const span = 0.16 + 0.47 * t
      const sweep = -0.314 - 0.099 * Math.sin(t * 3.14) + 0.205 * t * t * t
      const tip = new V(
        0.894 * sweep - 0.448 * span * side,
        0.448 * sweep + 0.894 * span * side,
        side * (-0.16 + 0.19 * t),
      )
      const root = shoulder.clone().lerp(joint, 0.014 + 0.96 * t)
      plumage(root, tip, 0.043 - 0.012 * t, 0.017)
      for (const z of [-1, 1]) {
        const layer = new V(0, 0, 0.024 * z)
        plumage(root.clone().add(layer), tip.clone().lerp(root, 0.44).add(layer), 0.039, 0.014)
      }
    }
  }
  return combine(parts)
}
function polaris() {
  const parts = [detail(new T.OctahedronGeometry(0.21), 3)]
  for (const r of [0.475, 0.54]) parts.push(detail(new T.TorusGeometry(r, 0.011, 5, 72), 0))
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32
    parts.push(lance(polar(a, 0.42), polar(a, i % 4 ? 0.496 : 0.59), 0.012))
    if (i % 4) continue
    const tall = i % 8 === 0
    const v = polar(a, tall ? 0.755 : 0.484)
    parts.push(lance(polar(a + Math.PI, 0.122), v, tall ? 0.111 : 0.067, tall ? 0.187 : 0.088, 3))
    if (!tall) parts.push(lance(polar(a, 0.51), polar(a, 0.664), 0.052, 0.055))
  }
  return combine(parts)
}

export function sculptures() {
  return [snowflake(), aurora(), quartz(), bubbles(), falcon(), polaris()]
}

export const crystalBack = `
void main(){
  vec3 n=normalize(N),v=normalize(eye);
  float nv=abs(dot(n,v));
  vec3 ray=refract(-v,-n,.68);
  vec3 cave=texture2D(environment,.5+.46*ray.xy).rgb;
  float caustic=pow(max(0.,dot(n,normalize(vec3(-.31,-.73,-.62)))),6.);
  float veil=.5+fbm(p*4.);
  float crystal=abs(noise(p*8.+veil*.26));
  float glint=smoothstep(.39,.49,crystal);
  vec3 c=tint*(.125+.13*veil+.38*caustic+.09*(1.-nv)+.16*cave.b);
  c+=pow(tint,vec3(.46))*(.12*glint+.19*caustic*veil);
  gl_FragColor=vec4(c,1.);
}`

export const crystalShell = `
void main(){
  vec3 n=normalize(N),v=normalize(eye);
  vec3 r=reflect(-v,n);
  float rim=1.-abs(dot(n,v));
  vec3 env=texture2D(environment,.5+.48*r.xy).rgb;
  vec3 ray=refract(normalize(incident),normalize(p),.68);
  vec3 q=p+ray*.42;
  float veil=fbm(q*9.);
  float frost=smoothstep(.41,.5,noise(q*47.+veil));
  float shine=dot(r,normalize(vec3(.48,.82,-.13)));
  float glow=pow(max(0.,dot(n,normalize(vec3(-.25,-.9,.35)))),22.);
  vec3 c=tint*(.043+.29*pow(rim,1.55)+.51*glow+.042*veil);
  c+=pow(tint,vec3(.48))*(.08*pow(rim,4.)+.7*glow*glow+.11*frost);
  c+=vec3(.86,.94,1.)*(.76*smoothstep(.95,.977,shine)+.16*pow(rim,5.));
  c+=env*(.037+.13*max(0.,n.y)+rim*.21);
  c+=.14*gleam(n,v);
  float arc=dot(r,normalize(vec3(-.63,.76,-.26)));
  c+=vec3(.47,.67,.98)*pow(max(0.,arc),12.)*(.34+.46*env.b);
  float dust=smoothstep(.24,.48,noise(q*38.))*smoothstep(.033,.39,noise(q*13.));
  c+=vec3(.84,.92,1.)*dust;
  c+=pow(tint,vec3(.39))*(.17+.86*glow)*smoothstep(.18,.47,noise(q*16.))*rim;
  c+=pow(tint,vec3(1.2))*(.19+.13*rim);
  gl_FragColor=vec4(lit(c,n,eye,.113,.03),1.);
}`

export const inclusion = `
varying vec3 carving;
void main(){
  vec3 n=normalize(N),v=normalize(eye);
  float depth=dot(p,normalize(incident));
  if(dot(n,v)<0.)n=-n;
  float rim=1.-max(0.,dot(n,v));
  float key=dot(n,normalize(vec3(-.43,.78,.47)));
  float facet=.51+.39*key+.45*rim*rim;
  vec3 frost=mix(vec3(.84,.97,1.),tint,.32);
  vec3 facetSky=texture2D(environment,.5+.46*reflect(-v,n).xy).rgb;
  vec3 c=frost*(facet*.78+facetSky*.39)+.68*gleam(n,v);
  float kind=carving.x;
  if(kind>.5 && kind<2.5){
    float u=carving.y,h=carving.z;
    float strand=.47+noise(vec3(u*255.,h*1.3,kind));
    float power=(.45+.55*strand)*sin(3.14159*h)*exp(-h*1.6);
    vec3 aurora=mix(vec3(.61,.21,1.),vec3(.07,1.,.89),.5+.5*sin(19.*u+kind*4.));
    c=mix(tint*.44,aurora,power*1.64)+vec3(.33)*exp(-abs(h-.21)*16.);
  }else if(kind>2.5 && kind<3.5){
    c=mix(tint*.29,frost*1.16,smoothstep(.28,.92,facet))+.54*gleam(n,v)+facetSky*.29;
  }else if(kind>3.5 && kind<4.5){
    vec3 air=texture2D(environment,.5+.46*reflect(-v,n).xy).rgb;
    c=tint*(.41+.18*key)+air*.52+frost*(.67*rim+.55*pow(max(-key,0.),4.))+gleam(n,v);
  }else if(kind>4.5)c=kind>5.5?vec3(.04):frost*(.49+.34*key+.49*rim+.025*sin(139.*carving.z)) + gleam(n,v)*.55;
  c=mix(c,tint*.27,clamp(.19+.57*depth,0.,.76));
  #ifdef SHARD
    c*=state.y;
  #endif
  gl_FragColor=vec4(c,1.);
}`
