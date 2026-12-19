import * as T from 'three'
import { wind } from './fire.js'
import { effect } from './graphics.js'

export function driftClock(clock) {
  return {
    get value() {
      return clock.value * 0.4
    },
  }
}

// Dust and ice drift at different depths. The largest sprites are soft
// wisps near the edges, leaving the launch path clear.
export function atmosphere(scene, width, clock, icy) {
  let seed = 71
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const points = []
  for (let i = 0; i < 340; i++) points.push(random() * width, random() * 1100 - 210, random() * 380)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const dust = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms: {
        clock: driftClock(clock),
        mist: effect('mist'),
        particles: effect('particles'),
        width: { value: width },
        icy: { value: icy },
        wind: { value: wind },
      },
      vertexShader: `
      uniform float clock,width;
      uniform bool icy,mist,particles;
      varying vec3 state;
      void main(){
        float seed=fract(position.z*1.71);
        float fog=step(.935,seed);
        if(fog>.5?!mist:!particles){
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;
          return;
        }
        float speed=icy?-32.:16.;
        vec3 p=position;
        p.z=mod(p.z+speed*(.63+seed)*clock,380.);
        p.x+=sin(clock*.86+position.y)*23.+cos(p.z*.018)*39.;
        p.y+=sin(clock*.58+position.z)*19.;
        float edge=smoothstep(.25,.48,abs(p.x/width-.5));
        float fade=smoothstep(0.,65.,p.z)*(1.-smoothstep(290.,380.,p.z));
        float pulse=pow(.5+.5*sin(clock*2.2+position.x),4.);
        state=vec3(fog,fade*mix(.19+.78*pulse,.115*edge,fog),position.x);
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp(mix(3900.+8500.*seed,380000.,fog)/(-view.z),1.,300.);
        gl_Position=projectionMatrix*view;
      }`,
      fragmentShader: `
      uniform highp sampler3D wind;
      uniform float clock;
      uniform bool icy;
      varying vec3 state;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float d=length(p);
        vec3 hue=icy?vec3(.54,.86,1.):vec3(1.,.69,.19);
        float glow=.34*exp(-22.*d*d)+1.5*exp(-146.*d*d);
        if(state.x>.5){
          float mist=texture(wind,vec3(p*vec2(.07,.17),state.z+.022*clock)).r;
          glow=mist*(1.-smoothstep(.08,.5,length(p*vec2(1.,1.82))));
          hue=mix(hue,vec3(1.),.52);
        }else if(icy){
          float ray=abs(sin(atan(p.y,p.x)*3.+clock+state.z));
          glow+=exp(-ray*6.-d*4.);
        }
        gl_FragColor=vec4(hue,glow*state.y*(1.-smoothstep(.38,.5,d)));
      }`,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  dust.renderOrder = 3
  scene.add(dust)
  return dust
}
