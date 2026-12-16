import * as T from 'three'
import { wind, noise } from './fire.js'

export const tints = { flame: 0xff5408, ice: 0x44eaff }

function core(clock) {
  return new T.ShaderMaterial({
    uniforms: { clock, wind: { value: wind } },
    vertexShader: `
     varying vec3 p,n,eye;
     void main(){
       p=position;
       n=normalMatrix*normal;
       vec4 v=modelViewMatrix*vec4(p,1.);
       eye=-v.xyz;
       gl_Position=projectionMatrix*v;
     }`,
    fragmentShader:
      noise +
      `
     varying vec3 p,n,eye;
     void main(){
       vec3 N=normalize(n), V=normalize(eye);
       vec3 q=p*2.4+vec3(0.,0.,clock*.36);
       float vein=abs(fbm(q+noise(q*.53)*.77));
       float line=1.-smoothstep(.012,.072,vein);
       float rim=1.-max(0.,dot(N,V));
       float glow=pow(1.-min(1.,vein),3.);
       vec3 pigment=vec3(.012,.15,.44);
       vec3 light=vec3(.16,.83,1.);
       vec3 c=mix(pigment,light, .64*glow+.32*N.y+.12);
       c+=light*(.49*line+1.3*pow(rim,1.8))+.47*line*glow;
       float spec=max(0.,dot(reflect(-V,N),normalize(vec3(-.55,.62,.51))));
       c+=vec3(1.2)*pow(spec,25.)+.34*pow(spec,4.);
       gl_FragColor=vec4(c,1.);
     }`,
  })
}

export function relic(scene, type, clock, halo) {
  const group = new T.Group(),
    cage = new T.Group()
  scene.add(group)
  group.add(cage)
  const ice = type === 'ice',
    color = tints[type]
  const jewel = new T.MeshStandardMaterial({
    color: ice ? 0xc6fcff : 0xffcf46,
    emissive: ice ? 0x1374bb : 0xab4500,
    metalness: 0.38,
    roughness: 0.15,
    flatShading: true,
  })
  const shard = new T.OctahedronGeometry(1)
  const add = (parent, geo, mat) => {
    const obj = new T.Mesh(geo, mat)
    obj.castShadow = true
    parent.add(obj)
    return obj
  }
  let sphere
  if (ice) {
    sphere = add(group, new T.SphereGeometry(1, 40, 28), core(clock))
    for (let i = 0; i < 12; i++) {
      const crystal = add(cage, shard, jewel)
      const a = (i * Math.PI) / 6
      crystal.position.set(Math.cos(a), Math.sin(a), 0.23 * Math.cos(3 * a))
      crystal.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), crystal.position.clone().normalize())
      crystal.scale.set(0.21, 0.26, i % 2 ? 0.27 : 0.63)
    }
  }
  const glow = halo(group, color, 5.8)
  const spark = new T.MeshBasicMaterial({ color: 0xfff9df })
  const dust = Array.from({ length: 22 }, (_, i) => add(group, shard, i % 3 ? jewel : spark))
  group.visible = false
  return {
    group,
    update(x, y, z, r, t, opening) {
      group.visible = true
      group.scale.setScalar(r)
      group.position.set(x, 850 - y, z)
      if (sphere) sphere.rotation.set(t * 1.4, t * 0.79, t * 0.54)
      cage.rotation.set(0.83 + 0.47 * Math.sin(t * 2), 0.56 * Math.cos(t * 1.8), t * 1.65)
      cage.scale.setScalar(0.68 + 0.32 * opening)
      glow.material.opacity = opening * (0.37 + 0.1 * Math.sin(t * 7))

      for (const [i, bit] of dust.entries()) {
        const u = (t * (1.03 + 0.024 * i) + i * 0.618) % 1,
          a = i * 3.88 + t * 2.35
        const radius = 1.18 + Math.sin(u * 5 + i) * 0.37
        bit.position.set(radius * Math.cos(a), u * 3.7 + 0.57 * Math.sin(a), radius * Math.sin(a) * 0.86)
        bit.rotation.set(t * 4, a, t * 2)
        bit.scale.set(0.086, 0.17, 0.085).multiplyScalar((1 - u) * 1.5 * opening)
      }
    },
  }
}
