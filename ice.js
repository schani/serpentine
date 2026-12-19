import * as T from 'three'
import { wind } from './fire.js'
import { effect } from './graphics.js'

// The wet altar uses a low-resolution reflection of just the outer bodies.
export class MarbleMirror {
  constructor(size, sky, prism, time, night) {
    this.height = sky ? 0.16 * size : -3
    this.camera = new T.PerspectiveCamera()
    this.camera.layers.set(sky ? 1 : 2)
    if (!sky) this.silhouette = new T.ShaderMaterial({
      vertexShader: `
        varying vec3 pigment, eye, surface;
        void main(){
          mat4 mv=modelViewMatrix*instanceMatrix;
          vec4 pos=mv*vec4(position,1.);
          surface=mat3(mv)*normal;
          pigment=instanceColor;
          eye=-pos.xyz;
          gl_Position=projectionMatrix*pos;
        }`,
      fragmentShader: `
        varying vec3 pigment, eye, surface;
        void main(){
          vec3 n=normalize(surface);
          float rim=pow(1.-max(0.,dot(n,normalize(eye))),2.);
          float spec=pow(max(0.,dot(n,normalize(vec3(-.4,.52,.8)))),22.);
          gl_FragColor=vec4(pigment*pigment*(.19+.65*rim+.21*n.y)+spec*.8,1.);
        }`,
    })
    this.target = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1) })
    this.uniforms = {
      mirrorMap: { value: this.target.texture },
      floorReflections: effect('floorReflections'),
      reflected: { value: new T.Matrix4() },
      mirrorDepth: { value: this.target.depthTexture },
      clipRange: { value: new T.Vector2() },
      diameter: { value: size },
      scenery: { value: sky },
      prism: { value: prism },
      clock: time,
      fade: { value: night },
      wind: { value: wind },
    }
    this.direction = new T.Vector3()
  }
  draw(gl, scene, view) {
    const { camera, target, direction } = this
    const { width, height } = gl.domElement
    const scale = this.silhouette ? Math.min(.32, 640 / width) : Math.min(.64, 1200 / width)
    target.setSize(Math.round(width * scale), Math.round(height * scale))
    camera.projectionMatrix.copy(view.projectionMatrix)
    camera.projectionMatrixInverse.copy(view.projectionMatrixInverse)
    this.uniforms.clipRange.value.set(view.near, view.far)
    camera.position.copy(view.position)
    camera.position.z = 2 * this.height - view.position.z
    view.getWorldDirection(direction)
    direction.z *= -1
    camera.up.set(0, 0, -1)
    camera.lookAt(direction.add(camera.position))
    camera.updateMatrixWorld()
    this.uniforms.reflected.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const sky = scene.background,
      shadows = gl.shadowMap.autoUpdate
    scene.background = null
    gl.shadowMap.autoUpdate = false
    gl.setRenderTarget(target)
    gl.setClearColor(0, 0)
    if (this.silhouette) scene.overrideMaterial = this.silhouette
    gl.render(scene, camera)
    scene.overrideMaterial = null
    gl.setRenderTarget(null)
    gl.setClearColor(0x07191b)
    gl.shadowMap.autoUpdate = shadows
    scene.background = sky
  }
  dispose() {
    this.target.dispose()
    this.silhouette?.dispose()
  }
}

const optics = `
uniform sampler2D prism,mirrorMap,mirrorDepth;
uniform vec2 clipRange;
uniform float diameter;
uniform mat4 reflected;
uniform bool floorReflections;
uniform float clock,fade;
vec4 reflection(vec3 point,vec2 ripple){
  if(!floorReflections)return vec4(0.);
  vec4 clip=reflected*vec4(point,1.);
  vec2 p=.5+.5*clip.xy/clip.w+ripple;
  if(any(lessThan(p,vec2(0.))) || any(greaterThan(p,vec2(1.))))return vec4(0.);
  vec4 gem=texture2D(mirrorMap,p);
  float z=texture2D(mirrorDepth,p).r;
  float depth=clipRange.x*clipRange.y/mix(clipRange.y,clipRange.x,z);
  gem.a*=1.-smoothstep(1.2,2.7,abs(depth-clip.w)/diameter);
  return gem;
}
vec3 worldRay(vec3 ray){
  return (vec4(ray,0.)*viewMatrix).xyz;
}
// Internal fractures are sampled at different depths along the view ray.
// The channels separate slightly at the edges of thick crystal.
vec3 stratum(vec2 uv,vec2 bend){
  vec3 layer=texture2D(prism,uv+bend).rgb;
  layer.r=texture2D(prism,uv+.983*bend).r;
  layer.b=texture2D(prism,uv+1.018*bend).b;
  return layer;
}

// Stable world-space detail. Cracks and air pockets sit at separate depths.
uniform highp sampler3D wind;
uniform sampler2D scenery;
float grain(vec3 p){return texture(wind,p/64.).r;}
vec2 planeCoord(vec3 p,vec3 N) {
  vec3 w=abs(N);
  if(w.z>max(w.x,w.y))return p.xy;
  return vec2(w.x>w.y?p.y:p.x,p.z);
}
vec3 skyIce(vec3 r){
  return texture2D(scenery,clamp(vec2(.5+.46*r.x,.58+.39*r.z+.17*r.y),.01,.99)).rgb;
}
float pockets(vec2 p) {
  vec3 t=fract(floor(p).xyx*vec3(.1031,.103,.0973));
  t+=dot(t,t.yxz+33.33);
  vec3 h=fract((t.xxy+t.yzz)*t.zyx);
  vec2 q=fract(p)-.5+(h.xy-.5)*.46;
  float radius=.035+.17*pow(h.z,4.);
  float d=length(q);
  float aa=max(.015,length(fwidth(p))*.39);
  float disk=1.-smoothstep(radius-aa,radius+aa,d);
  float edge=smoothstep(radius*.33,radius,d);
  return disk*(edge+.69*smoothstep(.3,.95,-q.y/radius))*min(1.,radius/aa);
}
vec3 faults(vec3 point,vec3 N,vec3 ray,float path,float frost){
  vec2 surface=planeCoord(point,N);
  vec2 shift=planeCoord(ray,N);
  vec2 uv=surface/vec2(642.,226.);
  vec3 skin=texture2D(prism,uv).rgb;
  vec3 cracks=texture2D(prism,uv+shift*min(path,17.)/vec2(642.,226.)).rgb;
  vec3 core=texture2D(prism,.26+uv*.71+shift*path/vec2(781.,264.)).rgb;
  vec2 air=surface+shift*min(22.,path*.46);
  float bubbles=pockets(air*.104)+.61*pockets(air*.216+74.);
  bubbles*=smoothstep(.41,.79,grain((point+ray*13.)*.052));
  float fissure=smoothstep(.12,.49,skin.r)+.58*smoothstep(.09,.57,cracks.r);
  float flake=grain(point*.62);
  float dust=frost*(.36+.88*flake)+smoothstep(.79,.98,flake)*.17;
  vec3 color=.14*skin+.13*cracks+.39*core*core;
  color+=vec3(.23,.49,.54)*smoothstep(.23,.61,cracks.g)*core.b;
  return color+vec3(.69,.91,1.)*(1.24*bubbles+.92*fissure+.76*dust);
}
// Optical path in board units. Red light is lost first in deep glacier ice.
vec3 throughIce(vec3 point, vec3 ray, vec3 exitN, float path){
  vec3 transmission=exp(-path*vec3(.023,.0095,.0074));
  vec3 sun=normalize(vec3(mix(-.94,.94,step(.5,fade)),.78,1.));
  float back=max(dot(exitN,sun),0.);
  vec3 internal=reflect(ray,exitN);
  float tir=1.-smoothstep(.605,.675,dot(ray,exitN));
  vec3 inner=mix(skyIce(ray),skyIce(internal),tir);
  vec3 caustic=vec3(.092,.58,.71)*(.21+.79*max(internal.z,0.));
  vec3 deep=vec3(.002,.045,.096);
  vec3 hit=point+ray*path;
  float shaft=grain(hit*vec3(.041,.039,.016));
  float lens=grain((hit-sun*hit.z)*.017);
  float beam=smoothstep(.47,.88,lens+.14*shaft);
  deep+=beam*vec3(.006,.15,.17);
  vec3 farLight=vec3(.21,.52,.59)*(.13+back)+.47*inner*inner+1.16*caustic*tir;
  return mix(deep,farLight,transmission)*(.26+.97*shaft)+beam*vec3(.017,.27,.31)*(.28+.72*tir);
}
`

export function iceSlabs(uniforms, boundaries) {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.19, envMapIntensity: 1.12 })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { planes: { value: boundaries } })
    shader.fragmentShader =
      optics +
      `
      uniform highp sampler2D planes;
      // Distance to the nearest back face along the refracted ray, and
      // distance to the second nearest plane at the entry point (rime).
      float traceSlab(float slab,vec3 P,vec3 ray,out vec3 farN,out float rim) {
        float path=420., nearest=500.;
        farN=-vec3(0.,0.,1.);
        rim=500.;
        for(int i=0;i<${boundaries.image.width};i++){
          vec4 eq=texelFetch(planes,ivec2(i,int(slab+.5)),0);
          if(dot(eq.xyz,eq.xyz)<.5)break;
          float d=max(0.,-dot(eq,vec4(P,1.)));
          rim=min(rim,max(d,nearest));
          nearest=min(nearest,d);
          float approach=dot(ray,eq.xyz);
          if(approach>0.0001 && d<path*approach){
            path=d/approach;
            farN=eq.xyz;
          }
        }
        return path;
      }
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        vec3 P=cameraPosition-worldRay(vViewPosition);
        vec3 V=normalize(worldRay(vViewPosition));
        vec3 N=normalize(worldRay(vNormal));
        float density=grain(P*.073)+.49*grain(P*.19)+.28*grain(P*.53);
        float graininess=grain(P*.34);
        vec3 perturb=vec3(grain(P*.082),grain(P*.064+5.),graininess)-.5;
        vec3 face=normalize(N+perturb*.047);
        vec3 ray=refract(-V,face,.763);
        vec3 farN;
        float rim;
        float path=traceSlab(vColor.x,P,ray,farN,rim);
        float height=smoothstep(-117.,8.,P.z);
        float frost=exp(-rim*.35)*(.47+.67*density)+.48*vColor.y;
        float snow=step(1.5,vColor.z);
        float cliff=step(.5,vColor.z)*(1.-snow);
        float ridges=grain(P*vec3(.13,.14,.017))*.73+.47*grain(P*.056);
        frost+=cliff*smoothstep(.67,.96,ridges);
        vec3 interior=throughIce(P,ray,farN,path);
        vec3 faultsInIce=faults(P,N,ray,path,frost);
        vec3 env=skyIce(reflect(-V,face));
        float grazing=pow(1.-clamp(dot(face,V),0.,1.),4.);
        vec3 base=(interior*.71+faultsInIce*.79)*(.16+.84*height);
        base+=env*env*(.11+.61*grazing)+vec3(.009,.021,.034);
        base*=mix(1.,.23+.76*ridges*ridges,cliff);
        base*=mix(vec3(1.),vec3(.48,.57,.91),fade);
        diffuseColor.rgb=mix(base*.61,vec3(.78,.83,.91)*(.44+.54*density),snow);
        totalEmissiveRadiance=base*.32*(1.-snow)+snow*.048;
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        float roughnessFactor=mix(.13+.14*graininess,.71,clamp(snow+.21*frost,0.,1.));
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 up=mat3(viewMatrix)*vec3(0.,0.,1.);
        normal=mix(normal,up,snow*(1.-smoothstep(.71,1.,vColor.y)));
        normal=normalize(normal+mat3(viewMatrix)*perturb*(.11+snow*.74+cliff*.42));
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        outgoingLight=outgoingLight/(vec3(.81)+outgoingLight*.38);
        #include <opaque_fragment>
      `,
        )
  }
  return mat
}

export function iceSurface(texture, uniforms, cliff = false) {
  const mat = new T.MeshStandardMaterial({
    map: texture,
    vertexColors: true,
    roughness: cliff ? 0.21 : 0.23,
    metalness: 0.055,
    envMapIntensity: 0.7,
    side: T.DoubleSide,
    bumpMap: texture,
    bumpScale: cliff ? 0.77 : 0.34,
  })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader =
      optics +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 p=vMapUv;
        vec3 V=normalize(vViewPosition),N=normalize(vNormal);
        vec3 point=cameraPosition-worldRay(vViewPosition);
        vec3 ray=worldRay(refract(-V,N,.763));
        vec2 shift=ray.xy*.45;
        vec3 skin=texture2D(map,p).rgb;
        vec3 surface=texture2D(map,p+.018*shift).rgb;
        vec3 deep=stratum(vec2(.14,.17)+p*vec2(1.19,1.56),.086*shift);
        vec2 iceUV=planeCoord(point,worldRay(N))/vec2(573.,209.);
        vec3 cracks=texture2D(prism,iceUV+.026*shift).rgb;
        float ridge=smoothstep(.34,.92,cracks.r+skin.r*.6);
        float light=.5+.5*sin(24.*p.x+18.*p.y+surface.b*2.3+clock*.32);
        vec3 ice=.39*surface+.43*deep+.15*cracks+vec3(.062,.042,.046);
        ice+=vec3(.27,.26,.23)*skin.r+ridge*vec3(.4,.43,.41);
        ice+=vec3(.06,.064,.072)*light*deep.b;
        ice=mix(ice,vec3(.031,.111,.15)+cracks*.66+.42*faults(point,worldRay(N),ray,53.,.01),
          1.-smoothstep(.34,.94,abs(worldRay(N).z)));
        diffuseColor.rgb*=ice*vec3(.93,.89,.95)*mix(vec3(1.),vec3(.57,.58,.97),fade);
      `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
        vec4 gem=reflection(point,.004*(cracks.rg-.4));
        totalEmissiveRadiance+=ice*vec3(.123,.178,.208)*(.8+.2*light)+gem.rgb*gem.a*.13;
      `,
        )
  }
  return mat
}

export const iceRail = `
    ${optics}
    float stroke(float x,float w){
      float aa=max(.001,.53*fwidth(x));
      return (1.-smoothstep(max(w-aa,0.),w+aa,abs(x)))*min(1.,w/aa);
    }
    float engraving(float x,float y){
      float t=3.14159*y;
      float a=x-.685;
      float side=abs(a);
      float vine=stroke(a-.063*sin(t),.012);
      float leaf=stroke(side-.069*abs(sin(t*2.)),.009)*(1.-smoothstep(.2,.56,abs(cos(t))));
      float braid=stroke(a+.086*sin(t),.011);
      float bud=stroke(side+.28*abs(fract(y+.5)-.5),.038);
      float border=stroke(side-.118,.012);
      return clamp(max(max(vine,braid),leaf)+border+bud,0.,1.);
    }
    varying vec2 axis;
    // Intersect the bent ray with the local cross section of the ice.
    float crossSection(vec3 ray,float h,out vec3 exitN){
      vec3 side=vec3(normalize(axis),0.);
      float across=dot(ray,side);
      float dx=(.924-sign(across)*v.x)/max(.001,abs(across));
      float dz=ray.z<0.?(2.08+h)/-ray.z:(.478-h)/max(.001,ray.z);
      exitN=dx<dz?side*sign(across):vec3(0.,0.,sign(ray.z));
      return diameter*clamp(min(dx,dz),.01,3.3);
    }
    void main(){
      float x=abs(v.x);
      vec3 point=cameraPosition-worldRay(eye);
      vec3 N=normalize(n),V=normalize(eye);
      if(dot(V,N)<0.)N=-N;
      float h=point.z/diameter;
      float bed=1.-smoothstep(.395,.534,x);
      float wall=smoothstep(.872,.941,x);
      float dust=grain(point*.31);
      vec3 perturb=vec3(grain(point*.075),grain(point*.053+5.),dust)-.5;
      vec3 normalW=normalize(worldRay(N)+perturb*(.024+.13*wall));
      vec3 r=reflect(-worldRay(V),normalW);
      vec3 ray=refract(-worldRay(V),normalW,.763);
      float fresnel=pow(1.-clamp(dot(V,N),0.,1.),3.);
      vec3 sky=skyIce(r);
      vec3 farN;
      float path=crossSection(ray,h,farN);
      vec3 inside=throughIce(point,ray,farN,path);
      float rime=exp(-abs(h-.377)*20.)*wall*(.34+1.37*dust);
      float seam=exp(-abs(x-.855)*39.)*grain(point*.18);
      vec3 flakes=faults(point,normalW,ray,path,rime+seam);
      vec3 striations=texture2D(prism,vec2(v.y*.064,h*.29)+.026*ray.xz).rgb;
      vec3 rock=texture2D(stone,point.xy/vec2(1470.,870.)+.04*ray.xy).rgb;
      vec3 body=inside*.7+flakes*.58+.34*rock;
      body+=vec3(.016,.061,.094)+wall*(.39*striations+.12*flakes);
      float shadow=getShadowMask();
      float depth=smoothstep(-1.89,.17,h);
      body*=mix(vec3(.19,.35,.55),vec3(1.),depth);
      body*=.58+.42*shadow;
      float spec=pow(max(0.,dot(r,normalize(vec3(-.65,.66,.39)))),53.);
      float hill=pow(max(0.,dot(r,normalize(vec3(.57,.69,.45)))),14.);
      vec3 surface=body+sky*(.14+.55*fresnel);
      surface+=vec3(.87,.95,1.)*(.54*spec+.17*hill)*(.21+.79*shadow);
      vec3 groove=(body*.39+sky*.25+.15*rock+.039)*(.68+.2*cos(7.4*x));
      vec3 c=sqrt(mix(surface,groove,bed));
      c*=mix(vec3(1.),vec3(.54,.62,.94),fade);
      vec4 gem=reflection(point,.0027*perturb.xy+.002*normalW.xy);
      c=mix(c,sqrt(gem.rgb),gem.a*(.17+.49*bed)*(1.-wall));
      vec4 stainAt=texture2D(stain,vec2(v.y/lengthInBalls,.5));
      vec3 glow=stainAt.rgb;
      float focus=exp(-abs(x-.36)*9.);
      c+=glow*(.24*exp(-x*2.)+.68*focus+.24*exp(-abs(x-.61)*12.)+.14*wall*exp(-abs(h)*3.));
      if(layers){
        float drift=smoothstep(.37,.8,grain(point*.042)+dust*.22);
        float frost=drift*smoothstep(.68,.89,x)*smoothstep(.04,.44,h);
        c=mix(c,vec3(.69,.87,.98)+.24*dust,frost*.87);
      }
      c=railLight(c,stainAt,x);
      vec3 silver=vec3(.79,.89,.97)+.21*sky+spec*.39;
      float line=engraving(x-.012,v.y*.84);
      c=mix(c,silver,line*.85);
      c+=vec3(.74,.93,1.)*(.24*stroke(x-.537,.012)+.34*stroke(x-.849,.009)+.26*stroke(x-.452,.007));
      gl_FragColor=vec4(lit(c,N,eye,.203,.034),1.);
    }`
