import * as T from 'three'
import { wind, noise } from './fire.js'

const surface = `
uniform vec2 span;
uniform float size, flow, pulse;
float height(vec2 p){
  float r=length(p);
  float a=atan(p.y,p.x);
  float turn=a+flow-3.6*log(.25+r);
  float crest=sin(3.*turn+1.25*sin(2.*a-flow*.71)+r*7.);
  float chop=sin(8.*turn+r*5.2+1.8*sin(a*3.+flow));
  float z=.148-1.12*pow(max(0.,1.-r),4.35);
  z+=(.068*crest+.034*chop+.017*sin(19.*turn-flow*2.)) * smoothstep(.04,.6,r);
  z+=.17*p.y+.083*pulse*sin(16.*r-6.*flow);
  return size*z;
}
`

const current = `
varying vec2 p;
varying vec3 eye;
varying vec3 waterNormal;
uniform sampler2D sky,mirrorMap;
uniform mat4 reflected;
uniform float flow,pulse;
void main(){
  float r=length(p),a=atan(p.y,p.x);
  float bend=3.4*log(.24+r);
  float theta=a-bend+flow;
  vec2 arm=vec2(cos(theta),sin(theta));
  vec3 q=vec3(arm*4.7,r*14.+clock*1.3);
  float swell=fbm(q*.74);
  float curl=sin(theta*3.+2.9*swell+1.5*sin(2.*a+flow*.31));
  float stream=fbm(q*vec3(4.4,4.4,.62)+1.33*swell);
  float froth=fbm(vec3(p*68.,clock*2.)+3.6*stream);
  float streak=sin(16.*theta+1.82*stream+3.9*swell);
  float nearBank=smoothstep(.62,1.,r);
  float light=smoothstep(.07,.87,r);
  float crest=.17*curl+.78*stream+.49*swell+.44*froth+.14*streak;
  float foam=smoothstep(.38,.67,crest+.25*nearBank+.21*sin(2.*theta));
  float air=smoothstep(.38,.56,froth+.164*curl+.095*stream);
  vec3 N=normalize(waterNormal);
  vec3 V=normalize(eye);
  N=normalize(N+vec3(stream*1.32+.11*streak,swell+.56*froth,0.));
  vec3 ray=reflect(-V,N);
  vec3 env=texture2D(sky,.5+.48*ray.xy).rgb;
  float fresnel=pow(1.-max(0.,dot(N,V)),2.);
  float sun=pow(max(0.,dot(ray,normalize(vec3(-.66,.53,.54)))),27.);
  float brilliance=pow(max(0.,dot(ray,normalize(vec3(.41,.78,-.23)))),35.);
  float deep=smoothstep(.046,.51,r);
  vec3 abyss=vec3(.009,.078,.172);
  vec3 pool=mix(vec3(.004,.142,.267),vec3(.028,.47,.605),light);
  float arc=pow(max(0.,curl),3.);
  pool+=vec3(.045,.27,.31)*(.71*swell+.55*stream+.26*curl+.17*streak+.28*froth);
  pool+=vec3(.035,.35,.43)*arc*(.49+.83*stream)*(1.-nearBank);
  pool=mix(pool,.47*sqrt(env)+vec3(.14,.34,.41),.53*nearBank);
  pool+=env*(.065+.37*fresnel)+vec3(.72,.92,1.)*(.55*sun+.65*brilliance);
  pool=mix(pool,vec3(.86,.98,1.),clamp(foam+.65*air+.09*pulse,0.,1.)*smoothstep(.2,.58,r));
  vec3 water=mix(abyss,pool,deep);
  vec3 world=cameraPosition-(vec4(eye,0.)*viewMatrix).xyz;
  vec4 uv=reflected*vec4(world,1.);
  vec4 gem=texture2D(mirrorMap,.5+.5*uv.xy/uv.w+.008*N.xy);
  water=mix(water,gem.rgb,.46*gem.a*deep);
  water+=vec3(.017,.13,.19)*smoothstep(.056,.18,r)*arc*(.6+swell);
  gl_FragColor=vec4(water,1.);
}
`

// Detached droplets conserve their tangential motion while falling back
// through the crest. The same height function anchors foam to the waves.
function spray(uniforms, count) {
  const points = new T.BufferGeometry()
  const seed = new Float32Array(count * 3)
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
  points.setAttribute('position', new T.BufferAttribute(seed, 3))
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader:
      surface +
      `
      varying float alpha;
      void main(){
        float u=fract(position.x+flow*(.17+.09*position.y));
        float r=1.-u*(.29+.49*position.z);
        float a=position.y*6.283185+3.6*log(r+.25)-flow;
        vec2 p=r*vec2(cos(a),sin(a));
        float f=fract(position.z+flow*.78);
        float spray=pow(fract(position.x*17.43),4.)*(.49+.61*pulse);
        float h=spray*4.*f*(1.-f);
        vec4 pos=modelViewMatrix*vec4(span*p,height(p)+size*(.012+h),1.);
        alpha=(.42+.53*position.z)*smoothstep(.0,.07,u)*(1.-smoothstep(.56,1.,u));
        gl_PointSize=clamp(size*(36.+74.*position.y)/(-pos.z),1.,7.);
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader: `
      varying float alpha;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(.89,.99,1.,alpha*(1.-smoothstep(.21,.48,r)));
      }`,
  })
  const drops = new T.Points(points, material)
  drops.frustumCulled = false
  return drops
}

export function moulin(parent, span, s, optics, end) {
  const uniforms = {
    clock: optics.clock,
    sky: optics.scenery,
    mirrorMap: optics.mirrorMap,
    reflected: optics.reflected,
    size: { value: s },
    span: { value: span },
    wind: { value: wind },
    pulse: { value: 0 },
    flow: { value: 0 },
  }
  const basin = new T.RingGeometry(0.00001, 1.07, 164, 54)
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader:
      surface +
      `
      varying vec2 p;
      varying vec3 eye;
      varying vec3 waterNormal;
      void main(){
        p=position.xy;
        float h=height(p);
        vec2 rise=vec2(height(p+vec2(.003,0.)),height(p+vec2(0.,.003)))-h;
        waterNormal=normalMatrix*normalize(vec3(-rise/(span*.003),1.));
        vec4 v=modelViewMatrix*vec4(span*p,h,1.);
        eye=-v.xyz;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: noise + current,
  })
  const pool = new T.Mesh(basin, material)
  pool.frustumCulled = false
  parent.add(pool, spray(uniforms, end ? 660 : 130))
  return (dt, danger, pulse) => {
    uniforms.flow.value += dt * (end ? (danger ? 1.85 : 1.04) : -0.68)
    uniforms.pulse.value = pulse + (danger ? 0.45 : 0)
  }
}
