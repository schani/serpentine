import * as T from 'three'
import { flame, wind, noise } from './fire.js'
import { relicColors } from './campaign.js'

// Look through the curved glass into a spiral of light around a dark core.
function moonstone(clock) {
  return new T.ShaderMaterial({
    uniforms: { clock, wind: { value: wind } },
    vertexShader: `
      varying vec3 p, ray, n, eye;
      void main(){
        p=position;
        vec4 view=modelViewMatrix*vec4(p,1.);
        eye=-view.xyz;
        ray=p-inverse(modelViewMatrix)[3].xyz;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:
      noise +
      `
      varying vec3 p, ray, n, eye;
      void main(){
        vec3 V=normalize(eye),N=normalize(n);
        vec3 dir=refract(normalize(ray),normalize(p),.72);
        vec3 q=p-dir*dot(p,dir);
        float r=length(q);
        float a=atan(q.y,q.x)+3.2*clock+4.1*log(.07+r);
        float dust=fbm(vec3(3.*cos(a),3.*sin(a),r*14.-clock));
        float strand=pow(.5+.5*cos(3.*a+2.2*dust),3.);
        float ring=exp(-abs(r-.224)*38.);
        float rim=1.-clamp(dot(N,V),0.,1.);
        vec3 light=vec3(.015,.86,.54)*(.62+strand+1.1*dust)+vec3(1.,.76,.38)*ring;
        vec3 c=mix(vec3(.002,.055,.051),light,smoothstep(.16,.225,r));
        c+=vec3(.71,1.,.84)*(1.6*pow(rim,2.)+pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.55,.62,.51)))),30.));
        gl_FragColor=vec4(c,1.);
      }`,
  })
}

// Silver flows over the incoming sphere. On contact the film recedes from
// the impact pole, revealing the actual rotating marble and its inclusion.
function quicksilver(clock, environment) {
  return new T.ShaderMaterial({
    uniforms: { clock, wind: { value: wind }, environment: { value: environment }, absorb: { value: 0 } },
    vertexShader: `
      varying vec3 p, v;
      uniform float clock, absorb;
      void main(){
        p=position;
        float wave=sin(p.x*5.+clock*5.)*cos(p.z*4.-clock*2.)+.6*sin(p.y*8.+clock*4.);
        vec4 q=modelViewMatrix*vec4(p*(1.02+.042*wave*(1.-absorb)),1.);
        v=q.xyz;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:
      noise +
      `
      varying vec3 p,v;
      uniform sampler2D environment;
      uniform float absorb;
      void main(){
        vec3 N=normalize(cross(dFdx(v),dFdy(v)));
        vec3 dir=reflect(normalize(v),N);
        float front=.5-.47*p.y+.24*fbm(p*6.+clock)-1.32*absorb;
        if(absorb>0. && front<-.14)discard;
        vec3 sky=texture2D(environment,.5+dir.xy*.47).rgb;
        float h=.5+.5*dir.y;
        float band=smoothstep(.43,.55,h)+.73*exp(-abs(h-.23)*18.);
        float rim=1.-abs(dot(N,normalize(v)));
        vec3 c=vec3(.15,.21,.29)+sqrt(sky)*.42+vec3(.75,.81,.91)*band;
        c+=pow(rim,3.)+.66*exp(-abs(h-.6)*58.)+.85*pow(max(dir.x,0.),14.);
        if(absorb>0.)c+=.6*exp(-abs(front+.14)*22.);
        gl_FragColor=vec4(c,1.);
      }`,
  })
}

function meteor(clock) {
  const rock = new T.IcosahedronGeometry(1, 13)
  const pos = rock.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(pos, i)
    v.multiplyScalar(1 + 0.074 * Math.sin(9 * v.x + 3 * v.y) * Math.sin(8 * v.z - 4 * v.x))
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  rock.computeVertexNormals()
  const crust = new T.ShaderMaterial({
    uniforms: { clock, wind: { value: wind } },
    vertexShader: `
      varying vec3 p,n,v;
      void main(){
        p=position;
        n=normalMatrix*normal;
        vec4 q=modelViewMatrix*vec4(p,1.);
        v=-q.xyz;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:
      noise +
      `
      varying vec3 p,n,v;
      void main(){
        float fault=abs(fbm(p*2.7+noise(p*4.)*.7));
        float grit=fbm(p*23.);
        float heat=1.-smoothstep(.012,.095,fault+.025*grit);
        vec3 N=normalize(n);
        float edge=1.-abs(dot(N,normalize(v)));
        float l=max(0.,dot(N,normalize(vec3(-.56,.7,.35))));
        vec3 c=vec3(.22,.197,.21)*(.3+l+grit);
        c+=vec3(1.,.17,.012)*(heat+.65*exp(-9.*fault)+.92*pow(edge,1.7));
        c+=vec3(1.,.72,.25)*pow(heat,5.)*(.78+.2*sin(clock*7.+p.z*5.));
        gl_FragColor=vec4(c,1.);
      }`,
  })
  return new T.Mesh(rock, crust)
}

function storm(clock) {
  return new T.ShaderMaterial({
    uniforms: { clock, wind: { value: wind } },
    vertexShader: `
      varying vec3 p,ray,n,eye;
      void main(){
        p=position;
        ray=p-(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        n=normalMatrix*normal;
        vec4 q=modelViewMatrix*vec4(p,1.);
        eye=-q.xyz;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:
      noise +
      `
      varying vec3 p,ray,n,eye;
      void main(){
        vec3 D=refract(normalize(ray),normalize(p),.72);
        vec3 q=p-D*dot(p,D);
        float r=length(q);
        float bolt=0.;
        float t=floor(clock*14.)*.47;
        for(int i=0;i<9;i++){
          vec3 x=q+D*(float(i)-4.)*.129;
          float a=atan(x.y,x.x)*3.+x.z*4.+fbm(x*7.+t)*1.95;
          float d=abs(sin(a))+.83*abs(x.z-.21*sin(3.*a+x.x*7.));
          bolt=max(bolt,exp(-9.*d));
        }
        float rim=1.-abs(dot(normalize(n),normalize(eye)));
        vec3 c=vec3(.031,.063,.31)+vec3(.2,.51,1.)*(.5+3.*bolt+2.*pow(rim,1.8));
        c+=vec3(.73,.94,1.)*(bolt*2.5+1.95*exp(-r*8.)+pow(rim,4.));
        gl_FragColor=vec4(c,1.);
      }`,
  })
}

export function specialOrb(scene, type, clock, halo, environment) {
  const group = new T.Group()
  const rotor = new T.Group()
  group.add(rotor)
  const magnetic = type === 'lodestone'
  const silver = type === 'quicksilver'
  const hot = type === 'meteor'
  const tint = relicColors[type]
  const sphere = new T.SphereGeometry(1, 56, 40)
  let core
  if (hot) core = meteor(clock)
  else if (silver) core = new T.Mesh(sphere, quicksilver(clock, environment))
  else if (magnetic) {
    const dark = new T.MeshStandardMaterial({ color: 0x17363e, metalness: 0.86, roughness: 0.19 })
    core = new T.Mesh(sphere, dark)
    const gold = new T.MeshStandardMaterial({
      color: 0xffc45d,
      emissive: 0x693100,
      metalness: 0.73,
      roughness: 0.22,
    })
    for (const a of [-0.77, 0.77]) {
      const band = new T.Mesh(new T.TorusGeometry(1, 0.067, 10, 48), gold)
      band.rotation.y = a
      rotor.add(band)
    }
    const gem = new T.Mesh(
      new T.IcosahedronGeometry(0.35, 1),
      new T.MeshStandardMaterial({ color: 0x93ffde, emissive: 0x05bba3, flatShading: true }),
    )
    const rim = new T.Mesh(new T.TorusGeometry(0.36, 0.086, 10, 32), gold)
    rim.position.z = gem.position.z = 0.94
    rotor.add(gem, rim)
  } else core = new T.Mesh(sphere, storm(clock))
  core.castShadow = true
  rotor.add(core)
  const glow = halo(group, tint, 5.4)
  const bits = new T.InstancedMesh(
    silver ? new T.SphereGeometry(1, 9, 7) : new T.OctahedronGeometry(1),
    silver
      ? new T.MeshStandardMaterial({ metalness: 0.89, roughness: 0.09 })
      : new T.MeshBasicMaterial({ color: magnetic ? 0xffdd7e : hot ? 0xff9329 : 0xc4f5ff }),
    28,
  )
  bits.frustumCulled = false
  group.add(bits)
  const plume = hot && flame(clock, 5.2)
  if (plume) {
    plume.rotation.x = 1.34
    plume.scale.set(1.13, 1.13, 2.18)
    group.add(plume)
  }
  const bit = new T.Object3D()
  group.visible = false
  group.traverse((o) => {
    if (o.isMesh) o.layers.enable(1)
  })
  scene.add(group)
  return {
    group,
    update(x, y, z, r, t, opening = 1, mode = 'drop', absorb = 0) {
      const flying = mode === 'shot'
      group.visible = true
      group.scale.setScalar(r)
      group.position.set(x, 850 - y, z)
      if (silver) core.material.uniforms.absorb.value = absorb
      if (plume) plume.visible = flying
      if (magnetic) {
        core.scale.setScalar(1 - 0.8 * T.MathUtils.smoothstep(absorb, 0.05, 0.38))
        rotor.scale.setScalar(1 - 0.48 * T.MathUtils.smoothstep(absorb, 0.78, 1))
        rotor.rotation.set(0.65, 0.24 * Math.sin(t * 3), t * 2.5 + absorb * Math.PI)
      } else rotor.rotation.set(flying ? t * 13 : 0.44 * Math.sin(t * 2), t * 0.72, t * 0.9)
      glow.material.opacity = opening * (1 - absorb) * (silver ? 0.14 : 0.29 + 0.085 * Math.sin(t * 9))
      bits.visible = mode !== 'absorb' && mode !== 'reserve'
      for (let i = 0; bits.visible && i < bits.count; i++) {
        const u = (t * (flying ? 2.8 : 0.85) + i * 0.618) % 1
        const a = t * 3.4 + 2.4 * i
        const radius = (1.07 + 0.39 * Math.sin(u * Math.PI)) * opening
        const tail = mode === 'drop' ? u * 3 : flying ? -u * (hot ? 5 : 3) : 0
        bit.position.set(Math.cos(a) * radius, tail + Math.sin(a) * radius, Math.cos(a * 2) * 0.46)
        bit.rotation.set(t * 2, a, a + 1.57)
        const scale = Math.sin(u * Math.PI) * opening
        bit.scale.setScalar((silver ? 0.104 : 0.063) * scale)
        if (!silver) bit.scale.x *= magnetic ? 2.5 : 1.7
        bit.updateMatrix()
        bits.setMatrixAt(i, bit.matrix)
      }
      bits.instanceMatrix.needsUpdate = true
    },
  }
}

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
    reverse = type === 'reverse',
    color = relicColors[type]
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
  if (reverse) {
    sphere = add(group, new T.SphereGeometry(1, 40, 28), moonstone(clock))
    // Twin tapered gold crescents wrap around the glass in opposite planes.
    const crescent = new T.TorusGeometry(1.29, 0.145, 10, 48, Math.PI * 0.88)
    const v = crescent.attributes.position
    for (let i = 0; i < v.count; i++) {
      const u = crescent.attributes.uv.getX(i)
      const a = u * Math.PI * 0.88
      const taper = Math.min(1, u * 16) * (1 - u) * 1.7
      const radius = 1.16 + 0.43 * u ** 2 + (Math.hypot(v.getX(i), v.getY(i)) - 1.29) * taper
      v.setXYZ(i, Math.cos(a) * radius, Math.sin(a) * radius, v.getZ(i) * taper + 0.34 * Math.sin(2 * a))
    }
    crescent.computeVertexNormals()
    for (const a of [0, Math.PI]) add(cage, crescent, jewel).rotation.z = a
  }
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
  const spark = new T.MeshBasicMaterial({ color: reverse ? 0xb9ffdc : 0xfff9df })
  const dust = Array.from({ length: 22 }, (_, i) => add(group, shard, i % 3 ? jewel : spark))
  group.visible = false
  return {
    group,
    update(x, y, z, r, t, opening) {
      group.visible = true
      group.scale.setScalar(r)
      group.position.set(x, 850 - y, z)
      if (reverse) {
        sphere.rotation.set(0.7, Math.sin(t * 4) * 0.3, 0)
        cage.rotation.set(0.72 + 0.35 * Math.sin(t * 6), Math.cos(t * 5) * 0.32, t * 5)
      } else {
        if (sphere) sphere.rotation.set(t * 1.4, t * 0.79, t * 0.54)
        cage.rotation.set(0.83 + 0.47 * Math.sin(t * 2), 0.56 * Math.cos(t * 1.8), t * 1.65)
      }
      cage.scale.setScalar(0.68 + 0.32 * opening)
      glow.material.opacity = opening * (0.37 + 0.1 * Math.sin(t * 7))

      for (const [i, bit] of dust.entries()) {
        const u = (t * (1.03 + 0.024 * i) + i * 0.618) % 1,
          a = i * 3.88 + t * 2.35
        const radius = reverse ? 0.64 + 1.44 * u : 1.18 + Math.sin(u * 5 + i) * 0.37
        bit.position.set(radius * Math.cos(a), u * 3.7 + 0.57 * Math.sin(a), radius * Math.sin(a) * 0.86)
        bit.rotation.set(t * 4, a, t * 2)
        bit.scale.set(0.086, 0.17, 0.085).multiplyScalar((1 - u) * 1.5 * opening)
      }
    },
  }
}
