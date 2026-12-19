import * as T from 'three'
import { painted } from './graphics.js'
import { directLight } from './materials.js'
import { wind, noise } from './fire.js'
import { serpent } from './serpent.js'
import { sculptures, crystalBack, crystalShell, inclusion } from './crystals.js'
import { crystals, finishes, palette } from './campaign.js'

// A stable sequence keeps a ball's finish through the chamber and the rail.
export function levelFinish(chapter, serial = 0) {
  const fraction = ((serial + 1) * 0.61803398875) % 1
  const serpent = !chapter.styles.includes('Serpent Glass') ? 0 : chapter.colors === 6 ? 0.55 : 0.25
  const eyes = !chapter.styles.includes('Jaguar Eyes') ? 0 : serpent ? 0.3 : 0.44
  return fraction < serpent ? 0 : fraction < serpent + eyes ? 2 : 1
}

const vertex = `
#ifdef USE_INSTANCING
 attribute vec4 previousBall,nextBall;
 varying vec4 beforeBall,afterBall;
 varying vec3 tint;
#endif
varying vec3 N,eye,p,incident;
#ifdef SERPENT
 attribute vec3 detail;
 varying vec3 carving;
#endif
void main(){
 mat4 mv=modelViewMatrix;
 #ifdef USE_INSTANCING
   mv*=instanceMatrix;
   tint=instanceColor;
   beforeBall=vec4(mat3(viewMatrix)*previousBall.xyz,previousBall.w);
   afterBall=vec4(mat3(viewMatrix)*nextBall.xyz,nextBall.w);
 #endif
 vec3 center=mv[3].xyz;
 vec3 pos=mat3(mv)*position;
 p=position;
 N=mat3(mv)*normal;
 incident=(vec4(center+pos,0.)*mv).xyz;
 #ifdef SERPENT
   carving=detail;
   // Approximate the front spherical lens in view space. Deeper parts are
   // magnified more, while their Z order and actual normals are retained.
   vec3 axis=normalize(-center);
   float radius=length(mv[0].xyz);
   float z=dot(pos,axis);
   vec3 lateral=pos-axis*z;
   float k=clamp(.201*(1.-z/radius),0.,.43);
   pos+=lateral*k/(1.-k);
 #endif
 eye=-center-pos;
 gl_Position=projectionMatrix*vec4(-eye,1.);
}`

const common = `
varying vec3 N,eye,p,incident;
#if defined(SHARD) || defined(BATCH)
 varying vec3 tint;
#else
 uniform vec3 tint;
#endif
uniform sampler2D environment;
vec3 gleam(vec3 n,vec3 v){
 vec3 r=reflect(-v,n);
 float rim=pow(1.-abs(dot(n,v)),3.);
 vec3 env=texture2D(environment,r.xy*.46+.5).rgb;
 float sun=max(0.,dot(r,normalize(vec3(-.64,.72,.37))));
 float strip=max(0.,dot(r,normalize(vec3(.31,.93,-.13))));
 vec3 result=sqrt(env)*(.09+.43*rim+.25*max(n.y,0.));
 result+=vec3(1.,.98,.88)*(1.28*pow(sun,96.)+.23*pow(sun,11.));
 result+=vec3(.69,.87,1.)*(.44*pow(strip,18.)+.39*rim);
 return result;
}
vec3 glassLight(vec3 n,vec3 v){
 float a=1.-abs(dot(n,v));
 float l=max(0.,dot(n,normalize(vec3(.2,-.81,.54))));
 return tint*(.024+.52*pow(l,8.)+.51*pow(a,1.7))+
       pow(tint,vec3(.46))*(.55*pow(l,29.)+.26*pow(a,5.));
}
`

const back = `
void main(){
 vec3 n=normalize(N),v=normalize(eye);
 vec3 c=tint*(.19+.32*pow(1.-abs(dot(n,v)),1.5)+.13*fbm(p*6.));
 c+=tint*.63*pow(max(0.,dot(n,normalize(vec3(-.4,-.74,-.51)))),6.);
 gl_FragColor=vec4(c,1.);
}`
const shell = `
void main(){
 vec3 n=normalize(N),v=normalize(eye);
 vec3 c=glassLight(n,v)+gleam(n,v);
 gl_FragColor=vec4(lit(c,n,eye,.18,.07),1.);
}`

const dragon = `
varying vec3 carving;
void main(){
 vec3 n=normalize(N),v=normalize(eye);
 float f=abs(dot(n,v));
 float facing=dot(n,normalize(vec3(-.43,.79,.42)));
 float fade=.93-.65*dot(p,normalize(incident));
 float rib=pow(1.-abs(carving.z),4.);
 float strength=carving.x*(.4+.36*facing+.8*pow(1.-f,2.)+.23*carving.y+.07*rib);
 vec3 c=tint*strength+pow(tint,vec3(.4))*smoothstep(.72,1.8,strength)*.77;
 c+=.41*gleam(n,v)+vec3(.29)*pow(1.-f,5.);
 if(abs(carving.x-.89)<.01){
   float scales=cos(carving.y*235.-3.8*abs(carving.z));
   c+=tint*(.14*scales+.38*pow(max(scales,0.),9.))*(1.-smoothstep(.38,.99,abs(carving.z)));
   c+=pow(tint,vec3(.55))*.36*pow(1.-abs(carving.z),4.);
 }
 if(carving.x<.1)c=tint*.035;
 if(carving.x>2.8)c=vec3(1.,.98,.78);
 if(carving.x>3.8)c=tint*.085+gleam(n,v)+pow(tint,vec3(.4))*pow(1.-f,2.);
 gl_FragColor=vec4(c*fade,1.);
}`

const iris = `
// Two concave iris bowls inside the stone. The raised rim surrounds a
// tunnel whose slit narrows toward the center of the marble.
float bowl(vec3 q) {
  float r=length(q.xy);
  return abs(q.z)-(.042+1.41*r*r);
}
float aperture(vec3 q){
  return abs(q.x)*7.4+pow(abs(q.y)*2.82,1.7);
}
void main(){
 vec3 n=normalize(N),v=normalize(eye),o=normalize(p);
 vec3 ray=refract(normalize(incident),o,1./1.47);
 float b=dot(o,ray);
 float entry=-b-sqrt(max(0.,b*b-.36));
 vec3 rim=o+ray*entry;
 // Find the inner wall along the refracted line. Both the side view
 // and the rim can occlude the fine threads on the floor.
 float lo=entry,hi=-b;
 for(int i=0;i<10;i++){
   float mid=(lo+hi)*.5;
   if(bowl(o+ray*mid)>0.)lo=mid;
   else hi=mid;
 }
 vec3 q=o+ray*hi;
 float r=length(q.xy);
 float pupil=aperture(q);
 vec2 a=normalize(q.xy+vec2(.0001));
 float stria=fbm(vec3(a*44.+noise(q*9.)*2.,r*6.));
 float fleck=fbm(q*24.);
 float ring=1.-smoothstep(.50,.632,r);
 float ridge=exp(-abs(pupil-1.)*2.9);
 float scallops=fbm(vec3(a*13.,r*6.));
 float band=exp(-abs(r-.456-.035*scallops)*47.);
 float shade=clamp(.54+.46*q.z*sign(rim.z)+.43*a.y,.1,1.2);
 vec3 c=tint*(.29+.26*shade+.13*fleck+.1*scallops);
 c+=tint*ring*(.17+.87*stria+.22*shade+.35*band);
 c+=pow(tint,vec3(.49))*max(0.,stria+.18)*(.23+.31*band)*ring;
 c*=.53+.47*smoothstep(.99,2.7,pupil);
 c+=pow(tint,vec3(.64))*ridge*(.52+.46*stria);
 // Ray hits on the deep edge of the aperture expose the striated sidewall.
 vec3 deep=q+ray*.175;
 float wall=smoothstep(.87,1.45,aperture(deep));
 vec3 inner=tint*(.007+.18*wall*(.5+.57*scallops)*min(1.,pupil));
 c=mix(inner,c,smoothstep(.965,1.045,pupil));
 // Translucent filaments extend up from the bowl into the glass.
 for(int i=0;i<7;i++){
   float k=(float(i)+.5)/7.;
   vec3 s=mix(q,rim,k);
   float len=length(s.xy);
   vec2 radial=normalize(s.xy+vec2(.0001));
   float strand=fbm(vec3(radial*(29.+k*23.)+noise(s*6.)*1.6,len*4.+k*21.));
   float visible=smoothstep(.99,1.38,aperture(s))*smoothstep(.1,.36,r);
   c+=pow(tint,vec3(.61))*visible*max(0.,strand-.15)*(.46-.34*k);
 }
 // Only the pupil visible through the near opening can be seen.
 float cap=abs(rim.z);
 float lip=exp(-abs(cap-.547)*64.);
 float chisel=fbm(rim*9.);
 float silk=fbm(vec3(normalize(rim.xy+vec2(.0001))*45.,rim.z*4.));
 float grainBand=sin(cap*54.+chisel*5.);
 vec3 casing=tint*(.25+.26*chisel+.35*silk+.074*grainBand+.15*abs(n.y));
 casing*=.42+.58*smoothstep(.005,.09,abs(cap-.54));
 c*=.65+.16*smoothstep(.09,.45,r);
 c=mix(casing,c,smoothstep(.534,.561,cap));
 c+=pow(tint,vec3(.57))*(lip*.39+.036*max(0.,grainBand));
 c+=glassLight(n,v)*.85+gleam(n,v);
 gl_FragColor=vec4(lit(max(c,vec3(0.)),n,eye,.17,.06),1.);
}`

// Voronoi fracture planes extend through the rock to an incandescent core.
const rift = `
const vec3 sites[18]=vec3[18](${Array.from({ length: 18 }, (_, i) => {
  const y = (i + 0.5) / 9 - 1,
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996 + 0.39 * Math.cos(i * 13.66)
  return 'vec3(' + [r * Math.cos(a), y, r * Math.sin(a)].map((v) => v.toFixed(5)).join(',') + ')'
}).join(',')});
vec3 warp(vec3 q){
 return q+.168*vec3(fbm(q*6.),fbm(q*6.+12.),fbm(q*6.+39.));
}
float fault(vec3 q,out vec3 side){
 vec3 p1=sites[0],p2=sites[1];
 float best=-2.,second=-2.;
 for(int i=0;i<18;i++){
    float s=dot(q,sites[i]);
    if(s>best){second=best;p2=p1;best=s;p1=sites[i];}
    else if(s>second){second=s;p2=sites[i];}
 }
 side=normalize(p1-p2);
 return (best-second)/length(p1-p2);
}
void main(){
 vec3 n=normalize(N),v=normalize(eye),o=normalize(p),plane;
 vec3 ray=normalize(incident);
 float dist=fault(warp(o),plane);
 float grain=fbm(o*25.);
 float seam=.019+.011*grain+.011*noise(o*8.);
 float aa=clamp(fwidth(dist)*.52,.001,.018);
 // Walk through the broken lip toward a smaller, luminous sphere.
 // Ray depth determines whether we see basalt, the hot wall or the core.
 float b=dot(o,ray);
 float floorDepth=-b-sqrt(max(0.,b*b-.36));
 float depth=0.;
 float wall=0.;
 float crust=0.;
 float exposure=0.;
 vec3 q=o;
 if(dist<.14){
   for(int i=0;i<11;i++){
     float t=float(i)/10.;
     depth=t*t*floorDepth;
     q=o+ray*depth;
     float split=abs(dot(warp(q),plane));
     float cut=.052*(1.-smoothstep(seam,seam+.063,split));
     if(split>seam && (1.-length(q))>=cut)break;
   }
   wall=smoothstep(.017,.14,depth);
   exposure=smoothstep(.115,.2,depth);
   crust=1.-smoothstep(seam-aa,seam+.023+aa,dist);
 }
 float chips=fbm(q*10.);
 float grit=fbm(q*47.);
 float flakes=abs(fbm(q*18.+chips*1.7));
 float pits=smoothstep(.31,.54,grit+.32*chips);
 float layer=sin(dot(q,vec3(43.,62.,-37.))+chips*7.);
 float mineral=smoothstep(.16,.32,flakes+.13*layer);
 float h=.025*chips+.009*grain+.012*min(flakes,.21)+.004*min(grit,.22)-.004*pits+.004*mineral-min(.06,depth);
 vec3 dx=dFdx(-eye),dy=dFdy(-eye);
 float scale=1./max(.0001,length(dFdx(o))+length(dFdy(o)));
 vec3 rock=normalize(n-1.74*scale*(normalize(dx)*dFdx(h)+normalize(dy)*dFdy(h)));
 float light=max(.0,dot(rock,normalize(vec3(-.53,.82,.37))));
 float vein=smoothstep(.01,.065,abs(chips+.035*grit));
 float stone=(.24+.63*light+.23*grain+.24*chips+.09*grit-.14*pits+.16*mineral)*(.65+.35*vein);
 vec3 c=tint*max(.07,stone)*(.28+.72*smoothstep(.012,.105,dist));
 c+=(.49*gleam(rock,v)+.31*gleam(n,v))*(.55+.65*mineral)*(1.-pits);
 float glow=exp(-dist*20.);
 c*=1.-wall*.72;
 c*=.54+.46*smoothstep(.04,.106,dist);
 c+=tint*(.57*glow+.41*crust+.41*wall+.2*pow(1.-abs(dot(n,v)),2.));
 c+=pow(tint,vec3(.39))*(.18*crust+.23*wall+.51*exposure);
 c+=vec3(.85,.77,.59)*exposure;
 gl_FragColor=vec4(lit(c,rock,eye,.39,.17),1.);
}`

const pieceVertex = `
attribute float cut;
attribute vec3 finish;
varying vec3 N,eye,p,incident,tint,state;
varying float facet;
#ifdef SERPENT
 attribute vec3 detail;
 varying vec3 carving;
#endif
void main(){
 mat4 mv=modelViewMatrix*instanceMatrix;
 vec3 center=mv[3].xyz;
 vec3 pos=mat3(mv)*position;
 p=position;
 N=mat3(mv)*normal;
 incident=(vec4(center+pos,0.)*mv).xyz;
 tint=instanceColor;
 state=finish;
 facet=cut;
 #ifdef SERPENT
   carving=detail;
   vec3 axis=normalize(-center);
   float z=dot(pos,axis);
   float k=clamp(.201*(1.-z/length(mv[0].xyz)),0.,.43)*finish.z;
   pos+=(pos-axis*z)*k/(1.-k);
 #endif
 eye=-center-pos;
 gl_Position=projectionMatrix*vec4(-eye,1.);
}`

const broken = `
varying float facet;
varying vec3 state;
${rift.replace('void main()', 'void riftSurface()')}
${iris.replace('void main()', 'void irisSurface()')}
${back.replace('void main()', 'void innerGlass()')}
void main(){
 if(state.x<.5){
   if(gl_FrontFacing)discard;
   innerGlass();
 }else{
   if(!gl_FrontFacing)discard;
   if(facet<.5){
     if(state.x<1.5)riftSurface();else irisSurface();
   }else{
     vec3 n=normalize(N),v=normalize(eye);
     float grain=fbm(p*32.);
     float layer=fbm(p*8.);
     vec3 side;
     float seam=fault(warp(p),side);
     float mineral=exp(-abs(layer+.26*grain)*12.);
     float light=max(0.,dot(n,normalize(vec3(-.53,.82,.37))));
     vec3 base=tint*(.22+.47*light+.14*layer+.12*grain+.1*mineral);
     if(state.x<1.5){
       float heat=.22*exp(-seam*18.)+.17*(1.-length(p));
       base+=pow(tint,vec3(.56))*heat;
     }else{
       float slit=smoothstep(.92,1.12,aperture(p));
       float threads=noise(vec3(normalize(p.xy+vec2(.0001))*43.,p.z*7.));
       base*=mix(.07,1.1+.44*threads,max(slit,smoothstep(.5,.6,abs(p.z))));
     }
     float lip=smoothstep(.943,.995,length(p)+.02*grain);
     float ridges=sin(53.*length(p)+layer*8.);
     vec3 c=base*(.94+.06*ridges)+gleam(n,v)*(.48+.22*mineral+.64*lip)+lip*pow(tint,vec3(.48))*.33;
     gl_FragColor=vec4(lit(c,n,eye,mix(.33,.14,lip),.09),1.);
   }
 }
 gl_FragColor.rgb*=state.y;
}`

export function shardMaterials(environment, glacier) {
  function material(fragment, options = {}) {
    return new T.ShaderMaterial({
      lights: true,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.lights),
        environment: { value: environment },
        wind: { value: wind },
      },
      vertexShader: pieceVertex,
      fragmentShader: painted(directLight + noise + common + fragment),
      defines: { SHARD: 1 },
      ...options,
    })
  }
  return {
    body: material(
      glacier
        ? `
      varying vec3 state;
      ${crystalBack.replace('void main()', 'void iceBody()')}
      void main(){iceBody();gl_FragColor.rgb*=state.y;}
    `
        : broken,
      { side: glacier ? T.BackSide : T.DoubleSide },
    ),
    carving: material(glacier ? 'varying vec3 state;\n' + inclusion : dragon, {
      defines: { SHARD: 1, SERPENT: 1 },
      side: T.DoubleSide,
    }),
    glass: material(
      `
      varying float facet;
      void main(){
        vec3 n=normalize(N),v=normalize(eye);
        float edge=smoothstep(.92,1.,length(p));
        float fleck=fbm(p*24.);
        vec3 cutLight=tint*(.06+.09*fleck)+gleam(n,v)*.53+pow(tint,vec3(.55))*.2*edge;
        vec3 c=mix(glassLight(n,v)+gleam(n,v),cutLight,facet);
        gl_FragColor=vec4(lit(c,n,eye,.18+.11*facet,.07),1.);
      }
    `,
      { transparent: true, depthWrite: false, blending: T.AdditiveBlending },
    ),
  }
}

// Project the neighboring spheres into the reflection ray and darken
// the narrow wedges where they occlude light reaching the glass.
const surroundings = `
#ifdef BATCH
 varying vec4 beforeBall,afterBall;
 uniform vec3 pigments[6];
 uniform bool reflections,contacts;
 void neighborLight(inout vec3 c,vec4 ball,vec3 n,vec3 r){
   float distance2=dot(ball.xyz,ball.xyz);
   if(ball.w<0. || distance2<.01 || distance2>16.)return;
   vec3 delta=ball.xyz-n;
   float axis=dot(r,delta);
   float miss=dot(delta,delta)-axis*axis;
   if(reflections){
     float disk=1.-smoothstep(.68,1.22,miss);
     vec3 dye=pigments[int(ball.w+.5)];
     float rim=.32+.5*smoothstep(.45,1.,miss);
     c=mix(c,dye*rim+.08,disk*smoothstep(0.,.36,axis)*.68);
   }
   if(contacts){
     c*=1.-.62*(1.-smoothstep(.85,2.54,dot(delta,delta)));
   }
 }
#endif
void main(){
 marbleSurface();
 #if defined(BATCH) && !defined(SERPENT)
   vec3 n=normalize(N),r=reflect(-normalize(eye),n);
   if(reflections){
     vec3 world=r*mat3(viewMatrix);
     float band=1.-smoothstep(.025,.125,abs(world.z+.46));
     gl_FragColor.rgb+=railColor*band*(.15+.27*abs(world.x));
   }
   neighborLight(gl_FragColor.rgb,beforeBall,n,r);
   neighborLight(gl_FragColor.rgb,afterBall,n,r);
   if(contacts){
     float down=(n*mat3(viewMatrix)).z;
     gl_FragColor.rgb*=.68+.32*smoothstep(-.88,-.18,down);
   }
 #endif
}`

export class Marbles {
  constructor(environment) {
    this.orb = new T.SphereGeometry(1, 48, 32)
    this.spheres = [new T.SphereGeometry(1, 20, 14), new T.SphereGeometry(1, 32, 22), this.orb]
    this.coil = serpent()
    const pigments = palette.map(hex => new T.Color(hex).convertLinearToSRGB())
    this.railColor = new T.Color()
    this.geometries = [this.orb, this.coil]
    this.sets = palette.map((hex) => {
      const tint = new T.Color(hex).convertLinearToSRGB()
      const material = (fragment, extra = {}) =>
        new T.ShaderMaterial({
          lights: true,
          uniforms: {
            ...T.UniformsUtils.clone(T.UniformsLib.lights),
            tint: { value: tint },
            pigments: { value: pigments },
            railColor: { value: this.railColor },
            environment: { value: environment },
            wind: { value: wind },
          },
          vertexShader: vertex,
          fragmentShader: painted(directLight + noise + common +
            'uniform vec3 railColor;\n' +
            fragment.replace('void main()', 'void marbleSurface()') + surroundings),
          ...extra,
        })
      return [
        material(back, { side: T.BackSide }),
        material(rift),
        material(iris),
        material(dragon, { defines: { SERPENT: 1 }, side: T.DoubleSide }),
        material(shell, { transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
        material(crystalBack, { side: T.BackSide }),
        material(inclusion, { defines: { SERPENT: 1 }, side: T.DoubleSide }),
        material(crystalShell, { transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
      ]
    })
    this.style = 1
    this.mixed = true
  }
  setBiome(glacier) {
    this.glacier = glacier
    this.railColor.set(glacier ? '#91ecff' : '#ffbd5a')
    if (glacier && !this.crystals) {
      this.crystals = sculptures()
      this.geometries.push(...this.crystals)
    }
  }
  get finishes() {
    return this.glacier ? crystals : finishes
  }
  finish(chapter, serial, color) {
    if (!this.mixed) return this.style
    if (this.glacier) return color < chapter.styles.length ? color : 0
    return levelFinish(chapter, serial)
  }
  create() {
    const body = new T.Mesh(this.orb, this.sets[0][0])
    body.castShadow = true
    body.add(new T.Mesh(this.coil, this.sets[0][3]), new T.Mesh(this.orb, this.sets[0][4]))
    return body
  }
  apply(body, color, lava, style = this.style) {
    const set = this.sets[color]
    const [sculpture, glass] = body.children
    body.material = set ? set[this.glacier ? 5 : style] : lava
    sculpture.visible = glass.visible = Boolean(set) && (this.glacier || style === 0)
    if (sculpture.visible) {
      sculpture.geometry = this.glacier ? this.crystals[style] : this.coil
      sculpture.material = set[this.glacier ? 6 : 3]
      glass.material = set[this.glacier ? 7 : 4]
    }
  }
}
// A second camera gives a close view of the same game mesh and materials.
export class Showcase {
  constructor(marbles) {
    this.marbles = marbles
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(34, 1, 0.1, 40)
    this.camera.position.z = 6
    this.model = marbles.create()
    this.model.castShadow = false
    this.scene.add(this.model)
    const key = new T.PointLight(0xffe1aa, 3.2)
    key.position.set(-2, 2, 3)
    this.scene.add(key)
    const backdrop = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        vertexShader: `void main(){gl_Position=vec4(position.xy,.9999,1.);}`,
        fragmentShader: `
      uniform vec2 size;
      uniform vec3 tint;
      void main(){
         vec2 p=(gl_FragCoord.xy-size*.5)/size.y;
         float radius=length(p);
         float v=1.-smoothstep(.1,.77,radius);
         vec3 c=vec3(.006,.039,.047)+vec3(.02,.082,.075)*v;
         c+=tint*.112*exp(-abs(radius-.23)*12.);
         float dust=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
         c+=(dust-.5)*.024;
         gl_FragColor=vec4(c,1.);
      }`,
        uniforms: { size: { value: new T.Vector2() }, tint: { value: new T.Color() } },
      }),
    )
    this.background = backdrop.material.uniforms
    this.scene.add(backdrop)
    this.color = 1
    this.reset()
  }
  reset() {
    this.model.rotation.set(0, 0, 0)
    this.auto = true
    this.elapsed = 0
  }
  rotate(dx, dy) {
    this.auto = false
    const movement = new T.Quaternion().setFromEuler(new T.Euler(dy, dx, 0))
    this.model.quaternion.premultiply(movement).normalize()
  }
  draw(gl, dt) {
    const { width, height } = gl.domElement
    this.background.size.value.set(width, height)
    this.background.tint.value.set(palette[this.color])
    this.camera.aspect = width / height
    this.camera.position.z = Math.max(5.95, 4.35 / this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.marbles.apply(this.model, this.color)
    if (this.auto) {
      this.elapsed += dt
      this.model.rotation.set(
        0.21 * Math.sin(this.elapsed * 0.75),
        0.64 * Math.sin(this.elapsed * 0.55),
        -0.07 * Math.sin(this.elapsed * 0.9),
      )
    }
    gl.render(this.scene, this.camera)
  }
}
