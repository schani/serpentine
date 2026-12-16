import * as T from 'three'

// A repeating volume of smooth noise. Interpolation is done by the GPU.
function turbulence() {
  const n = 64,
    data = new Uint8Array(n ** 3)
  let seed = 123456
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  const volume = new T.Data3DTexture(data, n, n, n)
  volume.format = T.RedFormat
  volume.magFilter = volume.minFilter = T.LinearFilter
  volume.wrapS = volume.wrapT = volume.wrapR = T.RepeatWrapping
  volume.needsUpdate = true
  return volume
}
export const wind = turbulence()
export const noise = `
 uniform highp sampler3D wind;
 uniform float clock;
 float noise(vec3 p) { return texture(wind,p/64.).r-.5; }
 float fbm(vec3 p){
   return noise(p)+.49*noise(p*2.17)+.24*noise(p*4.43)+.135*noise(p*9.1);
 }
`
export function flame(clock, seed = 0, front = null) {
  const mat = new T.ShaderMaterial({
    defines: front ? { BLAST: 1 } : {},
    uniforms: { clock, seed: { value: seed }, wind: { value: wind }, ...(front && { front }) },
    depthWrite: false,
    transparent: true,
    side: T.FrontSide,
    premultipliedAlpha: true,
    vertexShader: `
    varying vec3 eye,p;
    void main(){
     eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
     p=position;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:
      noise +
      `
   varying vec3 eye,p;
   uniform float seed;
   #ifdef BLAST
   uniform float front;
   #endif
   void main(){
    // March from the box entrance to its back face, accumulating radiance.
    vec3 ray=normalize(p-eye);
    vec3 dist=(sign(ray)*vec3(1.25,1.25,1.5)+vec3(0.,0.,1.5)-p)/ray;
    float path=min(dist.x,min(dist.y,dist.z));
    float ds=path/56.;
    float t=clock+seed;
    float jitter=.35+.3*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
    vec3 q=p+ray*(ds*jitter);
    vec4 sum=vec4(0.);
    #ifdef BLAST
    float spread=clamp(front,0.,1.);
    float fade=smoothstep(.6,2.9,front);
    float radius=.10+.68*spread+.12*fade;
    #endif
    for(int i=0;i<56;i++){
      float h=q.z/3.;
      #ifdef BLAST
      // Advect the turbulence outwards with the fracture wave and let it rise as it cools.
      vec3 uv=q*vec3(9.-3.*spread,9.-3.*spread,2.8)+vec3(seed,0.,-t*5.);
      vec2 curl=vec2(noise(uv*.56+33.),noise(uv*.58-7.));
      float r=length(q.xy+curl*.23);
      float f=fbm(uv+vec3(curl*1.2,0.));
      float d=length(vec2(r-radius, (h-.17-.21*fade)*.85));
      float heat=.24-d+.61*f-.64*fade+.16*(1.-spread);
      heat+=.13*sin(52.*d+f*7.-t*8.);
      heat*=1.-smoothstep(.94,1.22,length(q.xy));
      #else
      vec2 drift=vec2(.18*sin(q.z*3.-t*4.)+.15*sin(t*3.),.17*cos(4.*q.z-t*3.))*h;
      vec3 u=vec3(q.xy-drift,q.z);
      vec3 uv=u*vec3(3.65,3.65,1.74)+vec3(seed,t*.48,-t*3.85);
      vec2 curl=vec2(noise(uv*.76+33.),noise(uv*.78-7.));
      float r=length(u.xy+curl*(.2+.74*h));
      float f=fbm(uv+vec3(curl*.8,0.));
      float heat=.75-r-.89*h+f*1.11;
      heat+=.115*sin(23.*r+f*5.+4.*u.z-t*6.);
      #endif
      heat*=1.-smoothstep(.78,1.,h);
      float flame=smoothstep(.03,.25,heat)*smoothstep(.0,.07,q.z);
      float sheet=1.-smoothstep(.0,.08,abs(heat-.18));
      vec3 c=mix(vec3(1.,.085,.002),vec3(1.16,.51,.015),smoothstep(.06,.38,heat));
      c+=vec3(.32,.77,.79)*smoothstep(.31,.74,heat)+vec3(.32,.17,.022)*sheet;
      float alpha=1.-exp(-flame*ds*(1.7+sheet*5.));
      #ifdef BLAST
      float hot=smoothstep(.13,.46,heat);
      c+=vec3(.7,1.1,.55)*hot;
      alpha*=.28+.58*hot;
      #endif
      sum+=(1.-sum.a)*vec4(c*alpha,alpha);
      if(sum.a>.993)break;
      q+=ray*ds;
    }
    sum.rgb+=vec3(.26,.15,.012)*sum.a*sum.a; gl_FragColor=sum;
   }`,
  })
  const fire = new T.Mesh(new T.BoxGeometry(2.5, 2.5, 3).translate(0, 0, 1.5), mat)
  fire.renderOrder = 1
  return fire
}

export function molten(clock) {
  return new T.ShaderMaterial({
    uniforms: { clock, wind: { value: wind } },
    vertexShader: `
    varying vec3 p,n,eye;
    void main(){
      p=position;n=normalMatrix*normal;
      vec4 pos=modelViewMatrix*vec4(position,1.);
      eye=-pos.xyz;
      gl_Position=projectionMatrix*pos;
    }`,
    fragmentShader:
      noise +
      `
    varying vec3 p,n,eye;
    void main(){
      vec3 q=p*3.6+vec3(clock*1.2,0.,-clock*1.55);
      float f=fbm(q+noise(q*.7)*2.);
      float h=1.-smoothstep(.02,.46,abs(f));
      float rim=1.-abs(dot(normalize(n),normalize(eye)));
      vec3 c=mix(vec3(.51,.025,.005),vec3(1.,.28,.005),h);
      c+=vec3(.55,.69,.29)*(pow(h,4.)+.9*smoothstep(.16,.72,rim));
      gl_FragColor=vec4(c,1.);
    }`,
  })
}
