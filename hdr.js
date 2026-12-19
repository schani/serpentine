// Keep the board shaders in WebGL and present their extended sRGB output
// directly on a WebGPU canvas. Both sides of the copy must be float16.
export class HDRDisplay {
  active = false
  enabled = false
  revision = 0

  constructor(gl, report) {
    this.gl = gl
    this.report = report
    this.high = matchMedia('(dynamic-range: high)')
    this.high.onchange = () => this.sync()
    gl.canvas.addEventListener('webglcontextlost', () => {
      this.revision++
      this.stop('HDR unavailable')
    })
    gl.canvas.addEventListener('webglcontextrestored', () => this.sync())
  }

  setEnabled(enabled) {
    this.enabled = enabled
    return this.sync()
  }

  async sync() {
    const revision = ++this.revision
    const gl = this.gl
    if (!this.enabled) return this.stop('SDR')
    if (!this.high.matches) return this.stop('SDR display')
    if (this.active) return
    if (!navigator.gpu || !gl.drawingBufferStorage || !gl.getExtension('EXT_color_buffer_float'))
      return this.report('HDR unavailable')

    this.report('Starting HDR')
    try {
      const adapter = await navigator.gpu.requestAdapter()
      if (revision !== this.revision) return
      if (!adapter) return this.report('HDR unavailable')
      const device = await adapter.requestDevice()
      if (revision !== this.revision) return device.destroy()
      this.device = device
      const canvas = document.createElement('canvas')
      canvas.className = 'hdr'
      canvas.hidden = true
      const context = canvas.getContext('webgpu')
      if (!context?.getConfiguration) return this.stop('HDR unavailable')
      context.configure({
        device,
        format: 'rgba16float',
        colorSpace: 'srgb',
        usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        toneMapping: { mode: 'extended' },
      })
      if (context.getConfiguration()?.toneMapping?.mode !== 'extended' || !this.high.matches)
        return this.stop('HDR unavailable')

      this.context = context
      if (!this.resize()) return
      gl.canvas.after(canvas)
      const lost = () => {
        if (this.device === device) this.stop('HDR unavailable')
      }
      device.lost.then(lost)
      device.onuncapturederror = lost
      this.active = true
      this.report('HDR')
    } catch (error) {
      if (revision !== this.revision) return
      console.warn('HDR unavailable', error)
      this.stop('HDR unavailable')
    }
  }

  resize() {
    const { gl, context } = this
    const { width, height } = gl.canvas
    if (context.canvas.width !== width) context.canvas.width = width
    if (context.canvas.height !== height) context.canvas.height = height
    if (gl.getParameter(gl.RED_BITS) !== 16) gl.drawingBufferStorage(gl.RGBA16F, width, height)
    if (gl.getParameter(gl.RED_BITS) === 16) return true
    this.stop('HDR unavailable')
    return false
  }

  hide() {
    if (this.context && !this.context.canvas.hidden) this.context.canvas.hidden = true
  }

  present() {
    const { context, device, gl } = this
    try {
      device.queue.copyExternalImageToTexture(
        { source: gl.canvas },
        { texture: context.getCurrentTexture() },
        [gl.canvas.width, gl.canvas.height],
      )
      if (context.canvas.hidden) context.canvas.hidden = false
      return true
    } catch (error) {
      console.warn('HDR presentation failed', error)
      this.stop('HDR unavailable')
      return false
    }
  }

  stop(status = 'SDR') {
    this.active = false
    if (this.context) {
      this.context.canvas.remove()
      this.context.unconfigure()
      this.context = null
      const gl = this.gl
      if (!gl.isContextLost()) gl.drawingBufferStorage(gl.RGBA8, gl.canvas.width, gl.canvas.height)
    }
    this.device?.destroy()
    this.device = null
    this.report(status)
  }
}
