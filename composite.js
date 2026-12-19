import * as T from 'three'

const vertexShader = `
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`

const finish = `
varying vec2 coord;
uniform sampler2D image;
uniform bool hdr,extended;
void main(){
  vec3 c=max(vec3(0.),texture2D(image,coord).rgb);
  if(hdr){
    float range=extended?3.45:.45;
    vec3 shoulder=max(c-.55,vec3(0.));
    c=min(c,vec3(.55))+range*shoulder/(shoulder+range);
  }
  gl_FragColor=linearToOutputTexel(vec4(max(vec3(0.),c),1.));
}`

export class Composite {
  constructor(renderer) {
    const gl = renderer.getContext()
    const hdr = renderer.extensions.has('EXT_color_buffer_float')
    const type = hdr ? T.HalfFloatType : T.UnsignedByteType
    const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES)
    this.frame = new T.WebGLRenderTarget(1, 1, { type, samples: samples.find((n) => n <= 4) ?? 0 })
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.scene = new T.Scene()
    this.finish = new T.ShaderMaterial({
      vertexShader,
      fragmentShader: finish,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        image: { value: this.frame.texture },
        hdr: { value: hdr },
        extended: { value: false },
      },
    })
    const panel = new T.Mesh(new T.PlaneGeometry(2, 2), this.finish)
    panel.frustumCulled = false
    this.scene.add(panel)
  }
  precompile(gl) {
    gl.setRenderTarget(null)
    return gl.compileAsync(this.scene, this.camera)
  }
  resize(width, height) {
    this.frame.setSize(width, height)
  }
  draw(gl, extended) {
    this.finish.uniforms.extended.value = extended
    gl.setRenderTarget(null)
    gl.render(this.scene, this.camera)
  }
}
